/**
 * Per-conversation subagent permission for the Personal Agent bundle.
 *
 * A private identity conversation is allowed to spawn subagents only when that
 * conversation has an owner-confirmed choice in profile storage. The choice
 * survives restart and is scoped to the conversation and identity. Old live
 * conversations may still carry the legacy Session event.
 *
 * The gate is applied through `tools.restrict({ deny })` on the Agent's own
 * scope: restricting a tool is how the Host hides it from one agent without
 * touching what every other Session can use.
 */

import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { mkdir, rename, unlink, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

/** Legacy Session event, read but never written by current code. */
export const DELEGATION_EVENT = 'personal-agent/delegation';

/**
 * Tools a private identity conversation may use only with delegation on.
 *
 * `subagent` and `subagent_fork` start children, `subagent_control` drives
 * them, and `workflow` fans out a whole tree at once.
 */
export const DELEGATION_TOOLS = Object.freeze([
  'subagent',
  'subagent_fork',
  'subagent_control',
  'workflow',
]);

/**
 * Read one conversation's delegation choice.
 *
 * Reading the log backwards means a later selection always wins, including the
 * one written by the switch the user just flipped. A conversation that never
 * recorded a selection has delegation off.
 *
 * @param log - Session event log (`session.log`).
 * @returns whether this conversation may spawn subagents.
 */
export function readDelegationChoice(log) {
  if (!Array.isArray(log)) return false;
  for (let index = log.length - 1; index >= 0; index -= 1) {
    const event = log[index];
    if (event === null || typeof event !== 'object') continue;
    if (event.type !== DELEGATION_EVENT) continue;
    return event.data !== null && typeof event.data === 'object' && event.data.enabled === true;
  }
  return false;
}

/**
 * The restriction a conversation without delegation carries.
 * @returns a `tools.restrict` filter.
 */
export function delegationDenyFilter() {
  return { deny: [...DELEGATION_TOOLS] };
}

/** Owner settings are not custom Session events: current DSH readers reject those. */
export function createDelegationChoices(file) {
  let values = new Map();
  let error;
  let tail = Promise.resolve();
  try {
    const parsed = JSON.parse(readFileSync(file, 'utf8'));
    if (parsed?.version !== 1 || !Array.isArray(parsed.choices)) throw new Error('Invalid delegation settings.');
    for (const choice of parsed.choices) {
      if (typeof choice?.sessionId !== 'string' || typeof choice.identityId !== 'string' || typeof choice.enabled !== 'boolean') {
        throw new Error('Invalid delegation choice.');
      }
      values.set(choice.sessionId, choice);
    }
  } catch (cause) {
    if (cause?.code !== 'ENOENT') error = cause;
  }
  return {
    get(session, identityId, { legacy = true } = {}) {
      if (error || !identityId) return false;
      const choice = values.get(session.id);
      return choice === undefined ? legacy && readDelegationChoice(session.log) : choice.identityId === identityId && choice.enabled;
    },
    set(sessionId, identityId, enabled) {
      const run = tail.then(async () => {
        if (error) throw error;
        const next = new Map(values).set(sessionId, { sessionId, identityId, enabled });
        await mkdir(dirname(file), { recursive: true, mode: 0o700 });
        const temporary = `${file}.${randomUUID()}.tmp`;
        try {
          await writeFile(temporary, JSON.stringify({ version: 1, choices: [...next.values()] }), { mode: 0o600, flag: 'wx', flush: true });
          await rename(temporary, file);
        } catch (cause) {
          await unlink(temporary).catch(() => undefined);
          throw cause;
        }
        values = next;
      });
      tail = run.catch(() => undefined);
      return run;
    },
  };
}