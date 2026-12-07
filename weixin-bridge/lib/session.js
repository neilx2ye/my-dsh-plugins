import { createHash } from 'node:crypto';
import { mkdir } from 'node:fs/promises';

const MAX_REPLY = 12_000;
const TIMED_OUT = 'DSH 回复超时，请稍后再试。';
const FAILED = 'DSH 没能完成这次回复，请在 DSH 中检查模型或会话设置。';

function requestIdFor(sessionId, messageId) {
  const hex = createHash('sha256').update(JSON.stringify([sessionId, messageId])).digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

// Correlate the durable input receipt to the turn. Never forward a Web UI
// turn, nor the output of a turn that also admitted another human prompt.
export function waitForReply(ctx, sessionId, requestId, signal) {
  return new Promise((resolve) => {
    if (signal.aborted) return resolve(undefined);
    let matched = false;
    let otherHuman = false;
    let turn;
    let lastText = '';
    const finish = (reply) => {
      signal.removeEventListener('abort', aborted);
      off();
      resolve(reply);
    };
    const aborted = () => finish(undefined);
    const off = ctx.on('session/event', (session, event) => {
      if (session.id !== sessionId) return;
      const { type, data } = event;
      if (type === 'turn/start') {
        turn = data.turn;
        matched = otherHuman = false;
        lastText = '';
      } else if (type === 'user/message' && turn !== undefined && (data.source?.kind === 'user' || data.source?.kind === 'retry')) {
        if (data.source.rpcId === requestId) matched = true;
        else otherHuman = true;
      } else if (type === 'assistant/message' && matched && data.turn === turn && event.surfaceOp !== 'replace' && event.surfaceOp?.op !== 'replace') {
        const text = (data.message?.content ?? [])
          .filter((part) => part.type === 'text' && typeof part.text === 'string')
          .map((part) => part.text).join('').trim();
        if (text) lastText = text.slice(0, MAX_REPLY);
      } else if (type === 'turn/end' && matched && data.turn === turn) {
        finish(otherHuman ? undefined : lastText || FAILED);
      }
    });
    signal.addEventListener('abort', aborted, { once: true });
  });
}

export function createSessionHandler(ctx, cwd, protectedSessions, { replyMs = 180_000 } = {}) {
  const controller = ctx.sessionController;
  return async (message, state, persist, signal, identityService) => {
    async function create() {
      signal.throwIfAborted();
      let sessionId;
      if (state.identityId) {
        if (!identityService) throw new Error('Identity service unavailable');
        ({ sessionId } = await identityService.createSession({ identityId: state.identityId, channel: 'weixin', signal }));
      } else {
        await mkdir(cwd, { recursive: true, mode: 0o700 });
        signal.throwIfAborted();
        ({ sessionId } = await controller.create({ cwd }));
      }
      protectedSessions.add(sessionId);
      signal.throwIfAborted();
      state.sessionId = sessionId;
      await persist();
      // A cosmetic failure does not prevent the session from working.
      const name = state.identityId ? identityService.listIdentities().find(({ id }) => id === state.identityId)?.name : undefined;
      await controller.rename({ sessionId, title: name ? `微信 Bot · ${name}` : '微信 Bot' }).catch(() => undefined);
    }
    if (!state.sessionId) await create();
    for (let attempt = 0; attempt < 2; attempt++) {
      signal.throwIfAborted();
      const sessionId = state.sessionId;
      protectedSessions.add(sessionId);
      const requestId = requestIdFor(sessionId, message.id);
      const end = new AbortController();
      const deadline = AbortSignal.timeout(replyMs);
      const lifetime = AbortSignal.any([signal, end.signal, deadline]);
      const reply = waitForReply(ctx, sessionId, requestId, lifetime);
      try {
        await controller.prompt({
          sessionId, requestId, mode: 'queue',
          content: [{ type: 'text', text: message.text }],
        }, lifetime);
        const answer = await reply;
        if (signal.aborted || deadline.aborted) {
          await controller.cancel({ sessionId }).catch(() => undefined);
        }
        return signal.aborted ? undefined : deadline.aborted ? TIMED_OUT : answer;
      } catch (error) {
        if (signal.aborted || deadline.aborted) {
          await controller.cancel({ sessionId }).catch(() => undefined);
          return signal.aborted ? undefined : TIMED_OUT;
        }
        if (attempt === 0 && error?.code === 'session/not-found') {
          end.abort();
          await create();
          continue;
        }
        return FAILED;
      } finally {
        end.abort();
      }
    }
  };
}
