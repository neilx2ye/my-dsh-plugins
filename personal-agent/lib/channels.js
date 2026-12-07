import { mkdir, realpath } from 'node:fs/promises';
import { join, resolve, sep } from 'node:path';

import { inside, PERSONAL_PRESET_ID } from './presets.js';

export const CHANNEL_SERVICE = 'personalAgentChannels';

class ChannelError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'PersonalAgentChannelError';
    this.code = code;
  }
}

/**
 * The channel directory belongs to the profile, not the identity's web
 * workspace. Its canonical path is also a durable source of channel/identity
 * information when a Session reopens, without a second mapping file.
 */
export function createChannelRegistry({ dataDir, records, controller, lifetime }) {
  const channelsDir = join(resolve(dataDir), 'channels');
  const roots = new Map(['weixin', 'wecom'].map((channel) => [channel, join(channelsDir, channel)]));
  const byId = new Map(records.map((record) => [record.identity.id, record]));
  const channelForCwd = (cwd) => [...roots].find(([, root]) => inside(root, cwd))?.[0];
  const isChannelCwd = (cwd) => channelForCwd(cwd) !== undefined;
  const recordForCwd = (cwd) => {
    const root = roots.get(channelForCwd(cwd));
    if (!root || cwd === root) return undefined;
    const tail = cwd.slice(root.length + 1);
    const id = tail.split(sep, 1)[0];
    return byId.get(id);
  };

  const service = Object.freeze({
    supportsChannel(channel) { return roots.has(channel); },
    channelForCwd,
    listIdentities() {
      return records.map(({ identity: { id, name, role } }) => ({ id, name, role }));
    },
    async createSession({ identityId, channel, signal } = {}) {
      lifetime.throwIfAborted();
      signal?.throwIfAborted();
      const root = roots.get(channel);
      if (!root) throw new ChannelError('unsupported-channel', 'Unsupported Personal Agent chat channel.');
      if (!byId.has(identityId)) throw new ChannelError('unknown-identity', 'Choose a configured Personal Agent identity.');
      const sessions = controller();
      if (sessions === undefined) throw new ChannelError('channel-unavailable', 'This Host cannot create a Personal Agent channel session.');
      const cwd = join(root, identityId);
      for (const path of [channelsDir, root, cwd]) {
        lifetime.throwIfAborted();
        signal?.throwIfAborted();
        await mkdir(path, { recursive: true, mode: 0o700 });
        if (await realpath(path) !== path) {
          throw new ChannelError('channel-unavailable', 'The Personal Agent channel directory must not be redirected.');
        }
      }
      lifetime.throwIfAborted();
      signal?.throwIfAborted();
      // No workspace and no requested Session id: always mint a new conversation.
      // The Host create call itself is not cancellable; an abort during it can
      // leave an unused blank Session, never a web-workspace member or a prompt.
      const created = await sessions.create({ cwd, agentPreset: PERSONAL_PRESET_ID });
      lifetime.throwIfAborted();
      signal?.throwIfAborted();
      if (created.agentPreset !== PERSONAL_PRESET_ID || typeof created.sessionId !== 'string' || created.sessionId === '') {
        throw new ChannelError('channel-unavailable', 'The Host could not start a Session with the personal preset.');
      }
      return { sessionId: created.sessionId };
    },
  });
  return { service, channelForCwd, isChannelCwd, recordForCwd };
}
