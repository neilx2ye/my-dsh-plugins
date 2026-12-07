import assert from 'node:assert/strict';
import { mkdir, mkdtemp, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import test from 'node:test';

import { apply } from '../index.js';
import { createBotRuntimeStore } from '../lib/bot-runtime.js';
import { createChannelRegistry } from '../lib/channels.js';

const ada = { id: 'ada', name: 'Ada', role: 'Planner', persona: 'Plan with short lists.' };
const li = { id: 'li', name: 'Li', role: 'Restorer', persona: 'Ask about old paintings.' };
const records = [ada, li].map((identity) => ({ identity }));

async function temporary(t) {
  const dir = await realpath(await mkdtemp(join(tmpdir(), 'personal-agent-channels-')));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

function harness(dataDir, options = {}) {
  const calls = [];
  const abort = new AbortController();
  const registry = createChannelRegistry({
    dataDir, records, lifetime: abort.signal,
    controller: () => ({ create: async (request) => {
      calls.push(request);
      return { sessionId: `session-${calls.length}`, agentPreset: 'personal' };
    } }),
    ...options,
  });
  return { ...registry, calls, abort };
}

test('the Host seam keeps identity metadata narrow and mints detached personal Sessions', async (t) => {
  const dir = await temporary(t);
  const { service, calls, isChannelCwd, recordForCwd } = harness(dir);
  const first = service.listIdentities();
  assert.deepEqual(first, [{ id: 'ada', name: 'Ada', role: 'Planner' }, { id: 'li', name: 'Li', role: 'Restorer' }]);
  first[1].name = 'not mutable through service';
  assert.equal(service.listIdentities()[1].name, 'Li');
  assert.deepEqual(Object.keys(service).sort(), ['channelForCwd', 'createSession', 'listIdentities', 'supportsChannel']);
  assert.equal(service.supportsChannel('wecom'), true);
  assert.equal(service.supportsChannel('anything-else'), false);
  assert.deepEqual(await service.createSession({ identityId: 'li', channel: 'weixin' }), { sessionId: 'session-1' });
  assert.deepEqual(await service.createSession({ identityId: 'li', channel: 'weixin' }), { sessionId: 'session-2' });
  assert.deepEqual(await service.createSession({ identityId: 'ada', channel: 'weixin' }), { sessionId: 'session-3' });
  assert.deepEqual(await service.createSession({ identityId: 'li', channel: 'wecom' }), { sessionId: 'session-4' });
  const cwd = join(dir, 'channels', 'weixin', 'li');
  const wecomCwd = join(dir, 'channels', 'wecom', 'li');
  assert.equal(service.channelForCwd(wecomCwd), 'wecom');
  assert.equal(recordForCwd(wecomCwd), records[1]);
  assert.deepEqual(calls, [
    { cwd, agentPreset: 'personal' },
    { cwd, agentPreset: 'personal' },
    { cwd: join(dir, 'channels', 'weixin', 'ada'), agentPreset: 'personal' },
    { cwd: wecomCwd, agentPreset: 'personal' },
  ]);
  const reopened = harness(dir);
  assert.equal(reopened.recordForCwd(cwd), records[1]);
  assert.equal(recordForCwd(join(cwd, 'subdir')), records[1]);
  assert.equal(recordForCwd(join(dir, 'identities', 'li', 'home')), undefined);
  const removed = join(dir, 'channels', 'weixin', 'removed');
  assert.equal(isChannelCwd(removed), true);
  assert.equal(recordForCwd(removed), undefined);
  assert.equal(isChannelCwd(join(dir, 'channels', 'weixin-copy', 'li')), false);
});

test('rejects unknown identity, unsupported transport, missing preset, and cancelled callers', async (t) => {
  const dir = await temporary(t);
  const { service, calls, abort } = harness(dir);
  const request = { identityId: 'li', channel: 'weixin' };
  await assert.rejects(service.createSession({ ...request, identityId: '../li' }), { code: 'unknown-identity' });
  await assert.rejects(service.createSession({ ...request, channel: 'anything-else' }), { code: 'unsupported-channel' });
  await assert.rejects(service.createSession({ ...request, signal: AbortSignal.abort() }), { name: 'AbortError' });
  abort.abort();
  await assert.rejects(service.createSession(request), { name: 'AbortError' });
  assert.deepEqual(calls, []);
  const noHost = harness(dir, { controller: () => undefined });
  await assert.rejects(noHost.service.createSession(request), { code: 'channel-unavailable' });
  const noPreset = harness(dir, { controller: () => ({ create: async () => ({ sessionId: 'wrong' }) }) });
  await assert.rejects(noPreset.service.createSession(request), { code: 'channel-unavailable' });
});

test('does not descend into symlinked channel directories', { skip: process.platform === 'win32' }, async (t) => {
  const dir = await temporary(t);
  const other = await temporary(t);
  await symlink(other, join(dir, 'channels'));
  const { service, calls } = harness(dir);
  await assert.rejects(service.createSession({ identityId: 'li', channel: 'weixin' }), { code: 'channel-unavailable' });
  assert.deepEqual(calls, []);
  await assert.rejects(realpath(join(other, 'weixin')), { code: 'ENOENT' });
});

test('a real Cordis Host exposes the seam to siblings and reuses persona/model without importing web memory', {
  skip: process.env.DSH_INSTALL_DIR ? false : 'set DSH_INSTALL_DIR to exercise the installed Cordis runtime',
}, async (t) => {
  const profile = await temporary(t);
  const require = createRequire(join(process.env.DSH_INSTALL_DIR, 'package.json'));
  const { Context } = await import(pathToFileURL(require.resolve('@deepseek-ai/cordis')).href);
  const root = new Context();
  t.after(() => root.fiber.dispose());
  const tools = new Map();
  const sections = [];
  const modelSelections = [];
  const createRequests = [];
  const commandNames = [];
  let agent;
  root.provide('profileContext', { dir: profile });
  root.provide('agents', { list: () => [], get: (id) => agent?.id === id ? agent : undefined });
  root.provide('agentPresets', { presetForSession: (session) => session.preset });
  root.provide('systemPrompt', { section: (entry) => sections.push(entry) });
  root.provide('commands', { register: ({ name }) => commandNames.push(name) });
  root.provide('tools', { register: ({ name }, { when }) => tools.set(name, when), restrict: () => () => {} });
  root.provide('sessionController', new class {
    async create(request) {
      createRequests.push(request);
      agent = {
        id: 'session-only-for-weixin', ctx: root,
        session: { id: 'session-only-for-weixin', header: { cwd: request.cwd }, preset: request.agentPreset, snapshotEvents: () => [] },
        model: { select: (selection) => modelSelections.push(selection) },
      };
      await root.parallel('agent/created', { agent, source: 'startup', signal: new AbortController().signal });
      return { sessionId: agent.id, agentPreset: request.agentPreset };
    }
  }());
  const dataDir = join(profile, 'personal-agent');
  const route = { provider: 'configured-provider', model: 'configured-model', reasoningEffort: 'high' };
  await createBotRuntimeStore(join(dataDir, 'bot-runtime.json')).update('li', { model: route });
  await mkdir(join(dataDir, 'identities', 'li'), { recursive: true });
  await writeFile(join(dataDir, 'identities', 'li', 'memory.md'), '- 2026-01-01 — [notes] PRIVATE WEB MEMORY');
  const host = root.plugin(apply, { identities: [ada, li], memory: { includeInPrompt: true } });
  await host.await();

  let siblingService;
  const sibling = root.plugin((ctx) => { siblingService = ctx.get('personalAgentChannels'); });
  await sibling.await();
  const service = root.get('personalAgentChannels');
  assert.equal(siblingService, service);
  assert.ok(service);
  assert.deepEqual(await service.createSession({ identityId: 'li', channel: 'weixin' }), { sessionId: agent.id });
  assert.deepEqual(createRequests, [{ cwd: join(dataDir, 'channels', 'weixin', 'li'), agentPreset: 'personal' }]);
  assert.deepEqual(modelSelections, [route]);
  const persona = sections.find(({ name }) => name === 'personal-agent:identity')?.text();
  assert.match(persona, /You are Li.*Restorer/);
  assert.match(persona, /Ask about old paintings/);
  assert.match(persona, /private WeChat text conversation/);
  assert.doesNotMatch(persona, /PRIVATE WEB MEMORY|remember tool|todo_write tool/);
  assert.equal(sections.some(({ name }) => name === 'personal-agent:memory'), false);
  assert.deepEqual(commandNames, []);
  for (const name of ['remember', 'recall', 'new_conversation', 'bot_handoff', 'bot_handoff_report']) {
    assert.equal(tools.get(name)({ agent }), false, name);
  }

  const webAgent = { ...agent, id: 'web-session', session: { ...agent.session, id: 'web-session', header: { cwd: join(dataDir, 'identities', 'li', 'home') } } };
  await root.parallel('agent/created', { agent: webAgent, source: 'startup' });
  await new Promise((resolve) => setImmediate(resolve));
  assert.match(sections.find(({ name }) => name === 'personal-agent:memory')?.text(), /PRIVATE WEB MEMORY/);
  assert.ok(commandNames.includes('new'));
  assert.equal(tools.get('remember')({ agent: webAgent }), true);
  await host.dispose();
  assert.equal(root.get('personalAgentChannels'), undefined);
  await assert.rejects(service.createSession({ identityId: 'li', channel: 'weixin' }), { name: 'AbortError' });
});
