import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const FAILED = 'DSH 没能完成这次回复，请检查会话或模型设置。';
const TIMED_OUT = 'DSH 回复超时，请稍后再试。';
const digest = (parts) => createHash('sha256').update(JSON.stringify(parts)).digest('hex');

function requestIdFor(sessionId, messageId) {
  const hex = digest([sessionId, messageId]);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

async function readBinding(path) {
  try {
    const binding = JSON.parse(await readFile(path, 'utf8'));
    if (typeof binding?.sessionId !== 'string' || !binding.sessionId) throw new Error('Invalid chat binding');
    return binding.sessionId;
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error;
  }
}

async function writeBinding(path, sessionId) {
  const temp = `${path}.${randomUUID()}.tmp`;
  try {
    await writeFile(temp, JSON.stringify({ sessionId }), { flag: 'wx', mode: 0o600 });
    await rename(temp, path);
  } finally {
    await rm(temp, { force: true });
  }
}

// Use the committed input receipt, not the next turn started in the session.
// Also suppress replies to any turn that mixed the inbound message with a Web prompt.
export function waitForReply(ctx, sessionId, requestId, signal) {
  return new Promise((resolve) => {
    if (signal.aborted) return resolve(undefined);
    let turn;
    let matched = false;
    let otherHuman = false;
    let text = '';
    const finish = (reply) => {
      signal.removeEventListener('abort', aborted);
      off();
      resolve(reply);
    };
    const aborted = () => finish(undefined);
    const off = ctx.on('session/event', (session, { type, data, surfaceOp }) => {
      if (session.id !== sessionId) return;
      if (type === 'turn/start') {
        turn = data.turn;
        matched = otherHuman = false;
        text = '';
      } else if (type === 'user/message' && turn !== undefined && ['user', 'retry'].includes(data.source?.kind)) {
        if (data.source.rpcId === requestId) matched = true;
        else otherHuman = true;
      } else if (type === 'assistant/message' && matched && data.turn === turn && surfaceOp !== 'replace' && surfaceOp?.op !== 'replace') {
        const current = (data.message?.content ?? []).filter((part) => part.type === 'text' && typeof part.text === 'string')
          .map((part) => part.text).join('').trim();
        if (current) text = current.slice(0, 14_000);
      } else if (type === 'turn/end' && matched && data.turn === turn) {
        finish(otherHuman ? '这次对话同时收到网页消息，未将回复转发到企微。请重新发送。' : text || FAILED);
      }
    });
    signal.addEventListener('abort', aborted, { once: true });
  });
}

export function createInputGate(isProtected, requests) {
  return async ({ agent, messages, step, signal }, next) => {
    if (!isProtected(agent?.session)) return next();
    const requestId = requests.get(agent.session.id);
    const authorized = (message) => requestId !== undefined && ['user', 'retry'].includes(message.source?.kind) && message.source.rpcId === requestId;
    if (!requestId || (step === 1 && !messages.some(authorized))) return { kind: 'reject' };
    // Other queued inputs may be offered in the same step. Keep the bridge
    // receipt, not unrelated user messages, steers, or arbitrary inbox context.
    const rejected = new Set(messages.filter((message) => !authorized(message)).map(({ id }) => id));
    const decision = await next();
    if (decision.kind !== 'enter') return decision;
    if (signal.aborted || requests.get(agent.session.id) !== requestId) return { kind: 'reject' };
    const admitted = decision.messages.filter((message) => !rejected.has(message.id) &&
      (authorized(message) || !['user', 'retry'].includes(message.source?.kind)));
    if (step === 1 && !admitted.some(authorized)) return { kind: 'reject' };
    return { ...decision, messages: admitted };
  };
}

export function createSessionHandler(ctx, dir, protectedSessions, { timeoutMs = 120_000, requests = new Map() } = {}) {
  const controller = ctx.sessionController;
  const chats = join(dir, 'chats');
  const cwd = join(dir, 'home');
  return async (message, { botId, identityId }, service, signal) => {
    signal.throwIfAborted();
    const path = join(chats, `${digest([botId, message.from, identityId])}.json`);
    let sessionId = await readBinding(path);
    async function create() {
      signal.throwIfAborted();
      if (identityId) {
        if (!service) throw new Error('Identity service unavailable');
        ({ sessionId } = await service.createSession({ identityId, channel: 'wecom', signal }));
      } else {
        await mkdir(cwd, { recursive: true, mode: 0o700 });
        signal.throwIfAborted();
        ({ sessionId } = await controller.create({ cwd }));
      }
      protectedSessions.add(sessionId);
      signal.throwIfAborted();
      await mkdir(chats, { recursive: true, mode: 0o700 });
      await writeBinding(path, sessionId);
      const name = identityId ? service.listIdentities().find(({ id }) => id === identityId)?.name : undefined;
      await controller.rename({ sessionId, title: name ? `企微 Bot · ${name}` : '企微 Bot' }).catch(() => undefined);
    }
    if (!sessionId) await create();
    for (let attempt = 0; attempt < 2; attempt++) {
      signal.throwIfAborted();
      protectedSessions.add(sessionId);
      const requestId = requestIdFor(sessionId, message.id);
      const end = new AbortController();
      const deadline = AbortSignal.timeout(timeoutMs);
      const lifetime = AbortSignal.any([signal, end.signal, deadline]);
      const reply = waitForReply(ctx, sessionId, requestId, lifetime);
      requests.set(sessionId, requestId);
      try {
        await controller.prompt({ sessionId, requestId, mode: 'queue', content: [{ type: 'text', text: message.text }] }, lifetime);
        const answer = await reply;
        if (!signal.aborted && !deadline.aborted) return answer ?? FAILED;
      } catch (error) {
        if (!signal.aborted && !deadline.aborted) {
          if (attempt === 0 && error?.code === 'session/not-found') {
            end.abort();
            await create();
            continue;
          }
          return FAILED;
        }
      } finally {
        end.abort();
        if (requests.get(sessionId) === requestId) requests.delete(sessionId);
      }
      if (signal.aborted || deadline.aborted) {
        await controller.cancel({ sessionId }).catch(() => undefined);
        return signal.aborted ? undefined : TIMED_OUT;
      }
    }
  };
}
