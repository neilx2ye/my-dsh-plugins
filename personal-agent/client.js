/**
 * Browser half of the Personal Agent bundle.
 *
 * The profile is presented as a set of identities, not as workspaces and
 * sessions:
 *
 * - the sidebar lists identities where the Workspace browser used to be, and
 *   clicking one opens its newest conversation (the Host creates one only when
 *   none exists);
 * - a blank conversation the user asks for — `/new` in an identity chat, or the
 *   agent's `new_conversation` tool — is followed by the browser: the Host
 *   prepares the Session first and archives old chats only after it is open;
 * - the Personal agent page manages identities: create, edit, and per-identity
 *   memory, plus a "Talk to …" action.
 *
 * Everything is profile-scoped. The only host modifications are a string
 * stylesheet for this bundle's own classes and the narrow compatibility rules
 * that hide the shipped session rows of identity homes (see `STYLE`).
 */

window.__ModuleLoader__.load({
  id: '@local/personal-agent',
  factory(require) {
    const React = require('react');
    const ReactDOM = require('react-dom');
    const ReactDOMClient = require('react-dom/client');
    const h = React.createElement;

    /** Dictionary namespace owned by this plugin. */
    const NS = 'personalAgent';
    /** Identity state. */
    const STATE_URL = 'api/personal-agent/state';
    /** Create or update one identity. */
    const IDENTITY_URL = 'api/personal-agent/identity';
    /** Replace one identity's memory. */
    const MEMORY_NOTES_URL = 'api/personal-agent/memory-notes';
    /** Remove one identity and clean up its workspace. */
    const REMOVE_URL = 'api/personal-agent/identity/remove';
    /** Ensure one identity's home and return its newest conversation. */
    const OPEN_URL = 'api/personal-agent/open';
    /** Create a multi-agent group. */
    const GROUP_URL = 'api/personal-agent/group';
    /** Close a group and archive its conversations. */
    const GROUP_REMOVE_URL = 'api/personal-agent/group/remove';
    /** Rename one group. */
    const GROUP_RENAME_URL = 'api/personal-agent/group/rename';
    /** Read a multi-agent group feed and participant status. */
    const GROUP_STATE_URL = 'api/personal-agent/group/state';
    /** Post one message to a multi-agent group. */
    const GROUP_SEND_URL = 'api/personal-agent/group/send';
    const HANDOFFS_URL = 'api/personal-agent/handoffs';
    const BOT_RUNTIME_URL = 'api/personal-agent/bot-runtime';
    const BOT_NOTICES_URL = 'api/personal-agent/bot-notices';
    const HANDOFF_ANSWER_URL = 'api/personal-agent/handoffs/answer';
    const WORK_PANEL_ID = 'personal-agent-work';
    const HANDOFF_ANSWER_MAX = 4000;
    const HANDOFF_STATUSES = ['queued', 'working', 'needs_you', 'done', 'failed'];
    /** Image types the group composer accepts. */
    const GROUP_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
    /** Most images one group message may carry. */
    const GROUP_IMAGE_MAX_COUNT = 6;
    /** Largest encoded image the Host accepts. */
    const GROUP_IMAGE_MAX_BYTES = 4 * 1024 * 1024;
    /** Largest original file the composer will read before downscaling. */
    const GROUP_IMAGE_MAX_INPUT_BYTES = 20 * 1024 * 1024;
    /** Longest edge kept after downscaling. */
    const GROUP_IMAGE_MAX_EDGE = 4096;
    /** Main-panel key for the group feed. */
    const GROUP_PANEL_ID = 'personal-agent-group';
    /** Confirm the `/new` target is open before archiving the previous chats. */
    const FRESH_CONSUME_URL = 'api/personal-agent/fresh/consume';
    /** Clear unread assistant messages for an identity or group. */
    const READ_URL = 'api/personal-agent/read';

    /**
     * How long a running turn may stay silent before the working bubble adds a
     * line about it. Ordinary waits stay quiet; this is the "is it stuck?"
     * threshold, not a live timer.
     */
    const STALL_AFTER_MS = 120_000;

    /**
     * Whether the identity's running work has gone quiet long enough to warn
     * about. Activity, not elapsed time, decides: a turn that keeps streaming
     * tokens or moving between tools stays active however long it runs. The
     * Host publishes both the clock and each Session's last observed activity,
     * so this never compares the browser clock with the Host one, and a turn
     * with no observed activity is left alone instead of being accused.
     * @param options.now - Host wall-clock ms the state snapshot was built at.
     * @param options.activity - Session id -> last observed activity ms.
     * @param options.running - the identity's running Session rows.
     * @param options.quietMs - silence threshold.
     * @returns whether the bubble should say the turn may be stuck.
     */
    function isTurnQuiet(options) {
      const now = options?.now;
      if (typeof now !== 'number' || !Number.isFinite(now)) return false;
      const running = Array.isArray(options?.running) ? options.running : [];
      const activity = options?.activity ?? {};
      const quietMs = typeof options?.quietMs === 'number' ? options.quietMs : STALL_AFTER_MS;
      let last = 0;
      for (const session of running) {
        const at = session === null || session === undefined ? undefined : activity[session.id];
        if (typeof at === 'number' && at > last) last = at;
      }
      if (last === 0) return false;
      return now - last >= quietMs;
    }

    /** Per-conversation subagent permission. */
    const DELEGATION_URL = 'api/personal-agent/delegation';

    /** Local visibility preference for the identity chat work details. */
    const THINKING_KEY = 'personal-agent:show-thinking';
    let thinkingVisible = false;
    try {
      thinkingVisible = window.localStorage.getItem(THINKING_KEY) === 'true';
    } catch {
      thinkingVisible = false;
    }
    const thinkingListeners = new Set();
    /**
     * Persist and broadcast the reasoning visibility preference.
     * @param visible - whether reasoning content should be visible.
     */
    function setThinkingVisible(visible) {
      thinkingVisible = visible;
      try {
        window.localStorage.setItem(THINKING_KEY, visible ? 'true' : 'false');
      } catch {
        // A storage-restricted browser keeps the in-memory preference.
      }
      for (const listener of thinkingListeners) listener();
    }
    /** Subscribe one component to the reasoning visibility preference. */
    function useThinkingVisible() {
      const [visible, setVisible] = React.useState(thinkingVisible);
      React.useEffect(() => {
        const listener = () => setVisible(thinkingVisible);
        thinkingListeners.add(listener);
        listener();
        return () => thinkingListeners.delete(listener);
      }, []);
      return visible;
    }
    /** Sidebar panel id; also the main-panel key. */
    const PANEL_ID = 'personal-agent';
    /** Accent choices shared with the Host's palette. */
    const ACCENTS = ['#5b5bd6', '#0f766e', '#b45309', '#9d174d', '#1d4ed8', '#3f3f46'];
    /** Fallback identity until the first state response arrives. */
    const FALLBACK_IDENTITY = { id: 'fallback', name: 'Personal agent', role: '', userName: '', persona: '', accent: ACCENTS[0], avatar: '' };
    /** Blank editor defaults for a new identity. */
    const NEW_IDENTITY = { name: '', role: 'personal assistant', userName: '', persona: '', accent: ACCENTS[0], avatar: '' };

    /** English dictionary; also the fallback for unknown locales. */
    const EN = {
      panel: 'Personal agent',
      'brand.fallback': 'Personal agent',
      loading: 'Loading identities…',
      'error.load': 'Could not load identities: {message}',
      retry: 'Try again',
      'page.title': 'Personal agents',
      'page.description': 'Identities are an extra layer: each has its own name, home, and memory, while project workspaces and sessions keep their original sidebar and controls.',
      'bot.options': "Bot sidebar options",
      'bot.sort': "Sort by",
      'bot.sort.configured': "Configured order",
      'bot.sort.recent': "Recent conversation",
      'bot.sort.name': "Name",
      'bot.unreadOnly': "Unread only",
      'bot.noUnread': "No unread bots.",
      'bot.showAll': "Show all",
      'bot.resetOptions': "Reset options",
      'bot.settingsTitle': "Bot settings",
      'bot.settingsFor': "Settings for {name}",
      'bot.profile': "Profile",
      'bot.profileHint': "Name, role, and appearance",
      'bot.persona': "Instructions",
      'bot.personaHint': "How the Bot works and addresses you",
      'bot.memoryHint': "{count} saved notes",
      'bot.chat': "Chat",
      'bot.unsaved': "There are unsaved changes.",
      'bot.keep': "Keep editing",
      'bot.discard': "Discard",
      'bot.back': "Back",
      'bot.close': "Close",
      'bot.memoryConflict': "This memory changed elsewhere. Copy your draft if you need it, then load the latest notes before editing.",
      'bot.reloadMemory': "Load latest memory",
      'bot.notRefreshed': "The identity list did not refresh. Reopen settings before trying again.",
      'bot.unconfirmed': 'The change was not confirmed. Close settings and check the current values before trying again.',
      'bot.agent': "Agent",
      'bot.runtimeGroup': "Agent and profile",
      'bot.identityGroup': "Instructions and memory",
      'bot.loadingRuntime': "Loading Bot runtime settings…",
      'bot.runtimeSaved': "Bot settings saved.",
      'bot.paused': "Paused",
      'bot.acceptWork': "Accept new Bot tasks",
      'bot.pauseHint': "When paused, this Bot cannot send or receive new handoffs. Existing tasks and direct chats continue.",
      'bot.defaultModel': "Default model",
      'bot.inheritModel': "Use the DSH default",
      'bot.modelHint': "Used for new Bot conversations. Existing conversations keep their own selection.",
      'bot.modelUnavailable': "Unavailable: {model}",
      'bot.emptyCatalog': "No selectable models were returned. Configure a provider in DSH model settings.",
      'bot.partialCatalog': 'Some model providers could not be reached.',
      'bot.catalogOffline': 'The model catalog is temporarily unavailable.',
      'bot.viewTask': 'View task',
      'bot.effort': "Reasoning effort",
      'bot.inheritEffort': "Use the model default",
      'bot.effortHint': "No explicit effort options for this choice.",
      'bot.notifications': "Notifications",
      'bot.taskNotifications': "Task notifications",
      'bot.enabledCount': "{count} enabled",
      'bot.noticeHint': "In-app notices while DSH is open. This is separate from system push notifications.",
      'bot.notice.needsYou': "Needs you",
      'bot.notice.needsYou.hint': "The Bot sent a question for you to answer.",
      'bot.notice.done': "Task completed",
      'bot.notice.done.hint': "The Bot submitted the task result.",
      'bot.notice.failed': "Task failed",
      'bot.notice.failed.hint': "A Bot task could not continue or its delivery failed.",
      'work.title': 'Work',
      'work.description': 'Track work handed between identities and answer questions that need you.',
      'work.filters': 'Filter work',
      'work.identity': 'Identity',
      'work.allIdentities': 'All identities',
      'work.all': 'All work',
      'work.incoming': 'Incoming',
      'work.outgoing': 'Outgoing',
      'work.pickIdentity': 'Choose an identity to filter incoming or outgoing work.',
      'work.refresh': 'Refresh',
      'work.loading': 'Loading work…',
      'work.empty': 'No work matches this view.',
      'work.getStarted': 'No work yet. Open a private identity chat, enable delegation in the model menu, then ask that identity to hand a task to another one.',
      'work.loadFailed': 'Could not load work: {message}',
      'work.invalidResponse': 'Unexpected response from the host.',
      'work.route': 'From {from} to {to}',
      'work.updated': 'Updated {time}',
      'work.details': 'Task details',
      'work.instructions': 'Instructions',
      'work.result': 'Result',
      'work.error': 'Error',
      'work.deliveryError': 'Could not notify the original chat',
      'work.question': 'Question for you',
      'work.questionUnavailable': 'This question cannot be answered here. Refresh the work list.',
      'work.answerLimit': 'Answer is too long (maximum {max} characters).',
      'work.answer': 'Your answer',
      'work.sendAnswer': 'Send answer',
      'work.sendingAnswer': 'Sending…',
      'work.answerSent': 'Answer sent.',
      'work.answerFailed': 'Could not send answer: {message}',
      'work.openSender': 'Open sender chat',
      'work.openRecipient': 'Open recipient chat',
      'work.openFailed': 'Could not open chat: {message}',
      'work.navigationUnavailable': 'Chat navigation is unavailable.',
      'work.status.queued': 'Queued',
      'work.status.working': 'Working',
      'work.status.needs_you': 'Needs you',
      'work.status.done': 'Done',
      'work.status.failed': 'Failed',
      'work.status.unknown': 'Unknown status',
      'identities.title': 'Identities',
      'identities.manage': 'Manage identities',
      'identities.add': 'New identity',
      'identities.empty': 'No identities yet. Create one to start.',
      'identities.hint': 'Click an identity or project to continue your conversation.',
      'identities.count': '{count} identities',
      'identities.memoryCount': '{count} notes',
      'identities.none': 'No notes yet',
      'projects.title': 'Projects',
      'projects.count': '{count} conversations',
      'projects.history': 'All conversations',
      'projects.hideHistory': 'Hide conversations',
      'projects.untitled': 'Untitled',
      'projects.empty': 'No conversations yet.',
      'identity.newTitle': 'New identity',
      'identity.editTitle': 'Identity',
      'identity.description': 'How this identity introduces itself, speaks, and keeps notes.',
      'identity.name': 'Name',
      'identity.nameHint': 'How the agent introduces itself.',
      'identity.role': 'Role',
      'identity.roleHint': 'One short line, such as “personal assistant”.',
      'identity.userName': 'Your name',
      'identity.userNameHint': 'Optional. The name this identity uses for you.',
      'identity.avatar': 'Avatar',
      'identity.avatarHint': 'One emoji or letter. Empty draws the first letter of the name.',
      'identity.accent': 'Accent',
      'identity.persona': 'Persona notes',
      'identity.personaHint': 'Free text appended to the identity: tone, boundaries, habits, anything it should keep in mind.',
      'identity.save': 'Save identity',
      'identity.saving': 'Saving…',
      'identity.saved': 'Identity saved.',
      'identity.create': 'Create identity',
      'identity.creating': 'Creating…',
      'identity.created': 'Identity created.',
      'identity.saveFailed': 'Could not save the identity: {message}',
      'identity.createFailed': 'Could not create the identity: {message}',
      'identity.createCancel': 'Cancel',
      'identity.nameRequired': 'Enter a name.',
      'identity.notEditable': 'This profile has no configuration editor, so identities are read-only here.',
      'identity.unchanged': 'No changes to save.',
      'identity.remove': 'Remove identity',
      'identity.removeTitle': 'Remove {name}?',
      'identity.removeText': 'Its conversations will be archived and its home and memory moved to personal-agent/removed/. The identity disappears from the identity module and the workspace list.',
      'identity.removeNote': 'Files are retained under removed/; this cannot be undone from this page.',
      'identity.removeCancel': 'Cancel',
      'identity.removeConfirm': 'Remove identity',
      'identity.removing': 'Removing…',
      'identity.removed': 'Identity removed. Conversations archived; data moved to removed/.',
      'identity.removeFailed': 'Could not remove the identity: {message}',
      'identity.removeLast': 'At least one identity must remain.',
      'identity.home': 'Home',
      'identity.homeHint': 'Conversations with {name} open here.',
      'identity.homePending': 'The home is created when you save.',
      'identity.talk': 'Talk to {name}',
      'identity.talkStarting': 'Opening…',
      'identity.openFailed': 'Could not open the conversation: {message}',
      'memory.title': 'Memory',
      'memory.belongsTo': 'This memory belongs only to {name}.',
      'memory.description': 'This identity reads these notes in every conversation. It appends durable facts with remember, and you can edit or prune them here.',
      'memory.counter': '{notes} notes · {bytes} / {max} bytes',
      'memory.placeholder': 'Nothing remembered yet. The identity adds notes with remember; you can also write them here, one line per fact.',
      'memory.save': 'Save memory',
      'memory.saving': 'Saving…',
      'memory.views': "Memory sections",
      'memory.index': "Long-term index",
      'memory.topics': "Topics",
      'memory.history': "Change history",
      'memory.refresh': "Refresh",
      'memory.loading': "Loading memory…",
      'memory.loadFailed': "Could not load memory: {message}",
      'memory.indexHint': "Keep short, durable facts here, one per line. Put details in topic files and leave current task status in Work.",
      'memory.topicHint': "Save longer notes here. The Bot can look up this file when needed; it is not loaded into every chat.",
      'memory.noTopics': "No topic files yet.",
      'memory.topicName': "Topic name",
      'memory.topicStats': "{notes} notes · {bytes} bytes",
      'memory.topicNameHint': "Use letters or numbers separated by single hyphens. Up to 48 characters and 96 UTF-8 bytes. Reserved device names are not allowed.",
      'memory.openTopic': "Open or create topic",
      'memory.noHistory': "No recorded changes yet.",
      'memory.historyHint': "Review recent additions and removals. Undo is only available when the latest text still matches the recorded change.",
      'memory.changeStats': "{actor} · +{added} / −{removed} lines",
      'memory.undoStats': "{actor} · Undo · +{added} / −{removed} lines",
      'memory.actor.user': "You",
      'memory.actor.bot': "Bot",
      'memory.undo': "Undo",
      'memory.undoFor': "Undo the change to {topic}",
      'memory.confirmUndo': "Restore the previous memory text?",
      'memory.confirmUndoTopic': "Undo the creation of this topic? This removes the topic file.",
      'memory.committedRefreshing': "The change was applied. Fetching the latest memory snapshot…",
      'memory.cancelUndo': "Cancel",
      'memory.notUndoable': "Cannot undo",
      'memory.undoFailed': "Could not undo the change: {message}",
      'memory.undone': "Change undone.",
      'memory.undoConflict': "This change can no longer be undone. Refreshing history…",
      'memory.conflictTitle': "Conflicting changes",
      'memory.latest': "Latest saved text",
      'memory.conflictHint': "Your draft is still above. Compare it with the latest saved text and edit your draft to retain the changes you want. Then confirm you have reviewed it before saving.",
      'memory.rebase': "Use my reviewed draft",
      'memory.conflictRefreshing': "Memory changed elsewhere. Fetching the latest version; your draft is kept.",
      'memory.unconfirmed': "The operation was not confirmed. Fetching the latest version so you can review it without losing your draft.",
      'memory.saved': 'Memory saved.',
      'memory.saveFailed': 'Could not save memory: {message}',
      'memory.tooLarge': 'This memory is over the {max}-byte limit.',
      'how.title': 'How this profile works',
      'how.identity.title': 'One identity, one home',
      'how.identity.text': 'Every identity has its own home directory. Conversations with {name} open there, and the sidebar does not ask you to pick a workspace.',
      'how.memory.title': 'Separate memories',
      'how.memory.text': 'What one identity remembers, another does not see. Notes live in the profile, not in a session or a workspace.',
      'how.projects.title': 'Projects stay as they are',
      'how.projects.text': 'Your existing workspaces, session lists, search, drag, archive, and New Session keep working exactly as before. Identities are reached from the identity module directly above the workspace browser, or from this page.',
      'how.details': 'Details',
      'progress.working': 'Working',
      'progress.busy1': 'Working on it',
      'progress.busy2': 'Thinking it over',
      'progress.busy3': 'Digging around',
      'progress.tasks': 'Tasks',
      'progress.running': 'In progress…',
      'progress.idle': 'No active task',
      'progress.other': '+{count} other sessions',
      'delegation.label': 'Allow subagents and Bot handoffs',
      'delegation.saveFailed': 'Could not save delegation permission.',
      'progress.tool': 'Using {tool}',
      'progress.stalled': 'Nothing new for 2 minutes — it may be stuck',
      'progress.stalledTool': 'No activity for 2 minutes — stuck on {tool}',
      'progress.completed': '{done}/{total} done',
      'groups.title': 'Groups',
      'groups.create': 'Start a group chat',
      'groups.needTwo': 'Create at least two identities first.',
      'groups.memberCount': '{count} participants',
      'groups.pickTitle': 'Start a group chat',
      'groups.pickHint': 'Choose at least two identities. Each one is its own agent and replies to the group.',
      'groups.host': 'Host',
      'groups.name': 'Group name',
      'groups.namePlaceholder': 'Uses the selected names',
      'groups.start': 'Start',
      'groups.starting': 'Starting…',
      'groups.cancel': 'Cancel',
      'groups.close': 'Close group',
      'groups.closeTitle': 'Close {name}?',
      'groups.closeText': "The group leaves the list and its conversation is archived. Each identity's own conversations are untouched.",
      'groups.closeConfirm': 'Close group',
      'groups.closing': 'Closing…',
      'groups.closeFailed': 'Could not close the group: {message}',
      'groups.rename': 'Rename group',
      'groups.renameTitle': 'Rename {name}',
      'groups.renameLabel': 'Group name',
      'groups.renameSave': 'Save',
      'groups.renaming': 'Saving…',
      'groups.renameFailed': 'Could not rename the group: {message}',
      'groups.empty': 'Select a group from the identity module.',
      'groups.emptyFeed': 'No messages yet. Say something to the group.',
      'groups.composePlaceholder': 'Message the group… every participant replies unless you @mention one',
      'groups.mentionHint': 'Everyone answers by default — type @ to pick one member; paste or drop images',
      'groups.mentionPick': 'Pick a member to @',
      'groups.attachImage': 'Add images',
      'groups.imageHint': 'PNG, JPEG, WebP, or GIF · up to {count} per message',
      'groups.imageLimit': 'A message can include at most {count} images.',
      'groups.imageUnsupported': 'That file is not a supported image (PNG, JPEG, WebP, or GIF).',
      'groups.imageTooLarge': 'That image is too large (up to {size} MB).',
      'groups.imageFailed': 'Could not add the image: {message}',
      'groups.removeImage': 'Remove image',
      'groups.preparingImages': 'Preparing images…',
      'groups.send': 'Send',
      'groups.sending': 'Sending…',
      'groups.sendFailed': 'Could not send: {message}',
      'groups.sendPartial': '{count} participant(s) could not be prompted',
      'history.open': 'Conversation history',
      'history.title': 'Conversations with {name}',
      'history.empty': 'No earlier conversations yet.',
      'history.close': 'Close',
      'history.archiveFailed': '{count} earlier conversations could not be archived.',
      'thinking.show': 'Show process',
      'thinking.hide': 'Hide process',
      'unread.title': '{count} unread messages',
      'how.tools': 'Every identity can call remember and recall in any conversation.',
      footer: 'Personal Agent · scoped to this profile · no device-wide settings',
    };

    /** Simplified Chinese dictionary. */
    const ZH = {
      panel: '个人智能体',
      'brand.fallback': '个人智能体',
      loading: '正在读取身份…',
      'error.load': '无法读取身份：{message}',
      retry: '重试',
      'page.title': '个人智能体',
      'page.description': '身份是一层额外入口：每个身份有自己的名字、主页和记忆；项目工作区与会话保持原来的侧栏和操作。',
      'bot.options': "Bot 侧栏选项",
      'bot.sort': "排序方式",
      'bot.sort.configured': "配置顺序",
      'bot.sort.recent': "最近会话",
      'bot.sort.name': "名称",
      'bot.unreadOnly': "只看未读",
      'bot.noUnread': "没有未读的 Bot。",
      'bot.showAll': "显示全部",
      'bot.resetOptions': "恢复默认选项",
      'bot.settingsTitle': "Bot 设置",
      'bot.settingsFor': "{name} 的设置",
      'bot.profile': "基本资料",
      'bot.profileHint': "名称、职责与外观",
      'bot.persona': "角色指令",
      'bot.personaHint': "Bot 的工作方式，以及如何称呼你",
      'bot.memoryHint': "已保存 {count} 条笔记",
      'bot.chat': "聊天",
      'bot.unsaved': "还有未保存的修改。",
      'bot.keep': "继续编辑",
      'bot.discard': "放弃修改",
      'bot.back': "返回",
      'bot.close': "关闭",
      'bot.memoryConflict': "记忆在别处更新了。请先复制要保留的草稿，再加载最新记忆。",
      'bot.reloadMemory': "加载最新记忆",
      'bot.notRefreshed': "身份列表还没刷新。请重新打开设置后再确认。",
      'bot.unconfirmed': '尚未确认保存结果。请关闭设置，核对当前状态后再重试。',
      'bot.agent': "智能体",
      'bot.runtimeGroup': "智能体与资料",
      'bot.identityGroup': "角色与记忆",
      'bot.loadingRuntime': "正在载入 Bot 运行设置…",
      'bot.runtimeSaved': "Bot 运行设置已保存。",
      'bot.paused': "已暂停",
      'bot.acceptWork': "接收新任务",
      'bot.pauseHint': "暂停后不能发起或接收新的 Bot 交接。不停止已接收的任务，也不影响直接聊天。",
      'bot.defaultModel': "默认模型",
      'bot.inheritModel': "跟随 DSH 默认",
      'bot.modelHint': "用于新的 Bot 会话，已有会话保留原来的模型设置。",
      'bot.modelUnavailable': "当前不可用：{model}",
      'bot.emptyCatalog': "未读取到可选模型。可以先到 DSH 模型设置配置提供商。",
      'bot.partialCatalog': '部分模型提供商暂时无法访问。',
      'bot.catalogOffline': '模型目录暂时不可用。',
      'bot.viewTask': '查看任务',
      'bot.effort': "推理强度",
      'bot.inheritEffort': "跟随模型默认",
      'bot.effortHint': "当前选项没有可单独设置的推理等级。",
      'bot.notifications': "通知",
      'bot.taskNotifications': "任务通知",
      'bot.enabledCount': "已开启 {count} 项",
      'bot.noticeHint': "DSH 页面内提示，页面关闭后不会推送；不影响全局系统通知。",
      'bot.notice.needsYou': "需要你",
      'bot.notice.needsYou.hint': "Bot 提出需要你回答的问题。",
      'bot.notice.done': "任务完成",
      'bot.notice.done.hint': "Bot 交付了任务结果。",
      'bot.notice.failed': "任务失败",
      'bot.notice.failed.hint': "Bot 任务未能继续，或无法交给执行会话。",
      'work.title': '工作',
      'work.description': '跟踪身份之间交接的任务，并回答需要你决定的问题。',
      'work.filters': '筛选工作',
      'work.identity': '身份',
      'work.allIdentities': '所有身份',
      'work.all': '全部工作',
      'work.incoming': '收到的',
      'work.outgoing': '发出的',
      'work.pickIdentity': '先选择一个身份，再筛选收到或发出的工作。',
      'work.refresh': '刷新',
      'work.loading': '正在读取工作…',
      'work.empty': '没有符合筛选条件的工作。',
      'work.getStarted': '还没有工作。打开一个身份的私聊，在模型菜单开启「允许子代理与 Bot 交接」，再请该身份把任务交给另一个身份。',
      'work.loadFailed': '无法读取工作：{message}',
      'work.invalidResponse': '宿主返回了无法识别的响应。',
      'work.route': '从 {from} 交给 {to}',
      'work.updated': '更新于 {time}',
      'work.details': '任务详情',
      'work.instructions': '任务说明',
      'work.result': '结果',
      'work.error': '错误',
      'work.deliveryError': '未能通知原会话',
      'work.question': '需要你回答的问题',
      'work.questionUnavailable': '暂时无法在此回答，请刷新工作列表。',
      'work.answerLimit': '回答过长（最多 {max} 个字符）。',
      'work.answer': '你的回答',
      'work.sendAnswer': '发送回答',
      'work.sendingAnswer': '正在发送…',
      'work.answerSent': '已发送回答。',
      'work.answerFailed': '无法发送回答：{message}',
      'work.openSender': '打开发起方会话',
      'work.openRecipient': '打开接收方会话',
      'work.openFailed': '无法打开会话：{message}',
      'work.navigationUnavailable': '会话导航不可用。',
      'work.status.queued': '已排队',
      'work.status.working': '进行中',
      'work.status.needs_you': '等你决定',
      'work.status.done': '已完成',
      'work.status.failed': '失败',
      'work.status.unknown': '未知状态',
      'identities.title': '身份',
      'identities.manage': '管理身份',
      'identities.add': '新建身份',
      'identities.empty': '还没有身份。创建一个开始吧。',
      'identities.hint': '点击身份或项目，直接继续对话。',
      'identities.count': '{count} 个身份',
      'identities.memoryCount': '{count} 条记忆',
      'identities.none': '还没有记忆',
      'projects.title': '项目',
      'projects.count': '{count} 个对话',
      'projects.history': '全部对话',
      'projects.hideHistory': '收起对话',
      'projects.untitled': '未命名',
      'projects.empty': '还没有对话。',
      'identity.newTitle': '新建身份',
      'identity.editTitle': '身份',
      'identity.description': '这个身份如何自我介绍、说话和记录笔记。',
      'identity.name': '名称',
      'identity.nameHint': '智能体自我介绍时使用的名字。',
      'identity.role': '角色',
      'identity.roleHint': '一句话，例如「个人助理」。',
      'identity.userName': '你的称呼',
      'identity.userNameHint': '可选。这个身份对你的称呼。',
      'identity.avatar': '头像',
      'identity.avatarHint': '一个 emoji 或字母。留空时使用名称首字。',
      'identity.accent': '主色',
      'identity.persona': '人格备注',
      'identity.personaHint': '追加到身份描述的自由文本：语气、边界、习惯，或任何希望它记住的设定。',
      'identity.save': '保存身份',
      'identity.saving': '正在保存…',
      'identity.saved': '身份已保存。',
      'identity.create': '创建身份',
      'identity.creating': '正在创建…',
      'identity.created': '身份已创建。',
      'identity.saveFailed': '身份保存失败：{message}',
      'identity.createFailed': '身份创建失败：{message}',
      'identity.createCancel': '取消',
      'identity.nameRequired': '请填写名称。',
      'identity.notEditable': '当前 profile 没有配置编辑器，身份在此只读。',
      'identity.unchanged': '没有需要保存的更改。',
      'identity.remove': '移除身份',
      'identity.removeTitle': '移除 {name}？',
      'identity.removeText': '它的对话会被归档，主页和记忆会移到 personal-agent/removed/ 保留；这个身份会从身份模块和工作区列表消失。',
      'identity.removeNote': '文件会保留在 removed/ 下；此页面无法撤销。',
      'identity.removeCancel': '取消',
      'identity.removeConfirm': '确认移除',
      'identity.removing': '正在移除…',
      'identity.removed': '身份已移除。对话已归档，数据已移到 removed/。',
      'identity.removeFailed': '移除身份失败：{message}',
      'identity.removeLast': '至少保留一个身份。',
      'identity.home': '主页',
      'identity.homeHint': '与{name}的对话会在这里打开。',
      'identity.homePending': '保存后会自动建立主页。',
      'identity.talk': '和{name}聊聊',
      'identity.talkStarting': '正在打开…',
      'identity.openFailed': '无法打开对话：{message}',
      'memory.title': '记忆',
      'memory.belongsTo': '这份记忆只属于{name}。',
      'memory.description': '这个身份会在每次对话中读到这些笔记。它会用 remember 追加长期事实，你也可以在这里编辑或删减。',
      'memory.counter': '{notes} 条 · {bytes} / {max} 字节',
      'memory.placeholder': '还没有记忆。这个身份会用 remember 添加笔记；你也可以在这里按行写入事实。',
      'memory.save': '保存记忆',
      'memory.saving': '正在保存…',
      'memory.views': "记忆分区",
      'memory.index': "长期索引",
      'memory.topics': "专题文件",
      'memory.history': "变更历史",
      'memory.refresh': "刷新",
      'memory.loading': "正在加载记忆…",
      'memory.loadFailed': "无法加载记忆：{message}",
      'memory.indexHint': "每行记一条长期有用的事实。详细内容放进专题文件，当前任务状态留在「工作」。",
      'memory.topicHint': "把较长的笔记放在这里。Bot 会按需查阅，不会在每次对话中加载全文。",
      'memory.noTopics': "还没有专题文件。",
      'memory.topicName': "专题名称",
      'memory.topicStats': "{notes} 条 · {bytes} 字节",
      'memory.topicNameHint': "可用字母、数字和中文，词之间用单个连字符。最多 48 个字符且不超过 96 字节，不能使用设备保留名称。",
      'memory.openTopic': "打开或新建专题",
      'memory.noHistory': "还没有记忆变更记录。",
      'memory.historyHint': "查看最近增加和删除的内容行数。只有当前记忆仍与该次变更记录一致时，才可撤销。",
      'memory.changeStats': "{actor} · 新增 {added} 行 / 删除 {removed} 行",
      'memory.undoStats': "{actor} · 撤销 · 新增 {added} 行 / 删除 {removed} 行",
      'memory.actor.user': "你",
      'memory.actor.bot': "Bot",
      'memory.undo': "撤销",
      'memory.undoFor': "撤销对「{topic}」的修改",
      'memory.confirmUndo': "要恢复修改前的记忆内容吗？",
      'memory.confirmUndoTopic': "要撤销新建专题吗？这会移除该专题文件。",
      'memory.committedRefreshing': "修改已生效。正在读取最新记忆…",
      'memory.cancelUndo': "取消",
      'memory.notUndoable': "不可撤销",
      'memory.undoFailed': "无法撤销：{message}",
      'memory.undone': "已撤销此次修改。",
      'memory.undoConflict': "此变更已不能撤销。正在刷新历史…",
      'memory.conflictTitle': "变更冲突",
      'memory.latest': "最新已保存内容",
      'memory.conflictHint': "你的草稿仍保留在上方。请与最新内容对照，把需要保留的变更合并到草稿。核对后再确认并保存。",
      'memory.rebase': "已核对，继续使用草稿",
      'memory.conflictRefreshing': "记忆已在别处更新。正在读取最新版本，草稿不会丢失。",
      'memory.unconfirmed': "操作尚未确认。正在读取最新版本供你核对，草稿不会丢失。",
      'memory.saved': '记忆已保存。',
      'memory.saveFailed': '记忆保存失败：{message}',
      'memory.tooLarge': '记忆超过了 {max} 字节的上限。',
      'how.title': '这个 profile 如何工作',
      'how.identity.title': '一个身份，一个主页',
      'how.identity.text': '每个身份都有自己的主页目录。与{name}的对话会在这里打开，侧栏不再要求你选择工作区。',
      'how.memory.title': '各自的记忆',
      'how.memory.text': '一个身份记住的内容，另一个看不到。笔记保存在 profile 里，而不是某次会话或某个工作区里。',
      'how.projects.title': '项目保持原样',
      'how.projects.text': '你原有的工作区、会话列表、搜索、拖拽、归档和新建会话都按原样工作；身份从工作区上方的身份模块或这个页面进入。',
      'how.details': '说明',
      'progress.working': '正在处理',
      'progress.busy1': '正在忙活',
      'progress.busy2': '正在琢磨',
      'progress.busy3': '正在翻资料',
      'progress.tasks': '任务',
      'progress.running': '进行中…',
      'progress.idle': '暂无进行中的任务',
      'progress.other': '另外 {count} 个会话',
      'delegation.label': '允许子代理与 Bot 交接',
      'delegation.saveFailed': '未能保存委派权限。',
      'progress.tool': '正在使用 {tool}',
      'progress.stalled': '两分钟没有新动静了，可能卡住了',
      'progress.stalledTool': '两分钟没有新动静了 —— 停在 {tool}',
      'progress.completed': '{done}/{total} 完成',
      'groups.title': '群聊',
      'groups.create': '开始群聊',
      'groups.needTwo': '至少先创建两个身份。',
      'groups.memberCount': '{count} 位成员',
      'groups.pickTitle': '开始群聊',
      'groups.pickHint': '至少选两个身份。每个身份都是独立的智能体，会各自回复群聊。',
      'groups.host': '主持',
      'groups.name': '群聊名称',
      'groups.namePlaceholder': '留空则使用选中的名字',
      'groups.start': '开始',
      'groups.starting': '正在创建…',
      'groups.cancel': '取消',
      'groups.close': '关闭群聊',
      'groups.closeTitle': '关闭 {name}？',
      'groups.closeText': '群聊会从列表消失，群聊对话会被归档；各身份自己的对话不受影响。',
      'groups.closeConfirm': '确认关闭',
      'groups.closing': '正在关闭…',
      'groups.closeFailed': '关闭群聊失败：{message}',
      'groups.rename': '修改群名',
      'groups.renameTitle': '修改 {name} 的名称',
      'groups.renameLabel': '群聊名称',
      'groups.renameSave': '保存',
      'groups.renaming': '正在保存…',
      'groups.renameFailed': '修改群名失败：{message}',
      'groups.empty': '从身份模块选择一个群聊。',
      'groups.emptyFeed': '还没有消息，直接对群里说点什么。',
      'groups.composePlaceholder': '发到群里…默认所有身份都会回复，用 @名字 只叫某一位',
      'groups.mentionHint': '默认发给所有成员，输入 @ 可点名某一位；可粘贴或拖入图片',
      'groups.mentionPick': '选择要 @ 的成员',
      'groups.attachImage': '添加图片',
      'groups.imageHint': 'PNG、JPEG、WebP、GIF · 每条最多 {count} 张',
      'groups.imageLimit': '一条消息最多 {count} 张图片。',
      'groups.imageUnsupported': '不支持这种图片格式（PNG、JPEG、WebP、GIF）。',
      'groups.imageTooLarge': '这张图片太大了（最大 {size} MB）。',
      'groups.imageFailed': '添加图片失败：{message}',
      'groups.removeImage': '移除图片',
      'groups.preparingImages': '正在处理图片…',
      'groups.send': '发送',
      'groups.sending': '发送中…',
      'groups.sendFailed': '发送失败：{message}',
      'groups.sendPartial': '{count} 位成员未能收到消息',
      'history.open': '历史对话',
      'history.title': '与 {name} 的历史对话',
      'history.empty': '还没有更早的对话。',
      'history.close': '关闭',
      'history.archiveFailed': '有 {count} 段旧对话未能归档。',
      'thinking.show': '显示过程',
      'thinking.hide': '隐藏过程',
      'unread.title': '{count} 条未读消息',
      'how.tools': '每个身份都可以在任何对话中调用 remember 和 recall。',
      footer: 'Personal Agent · 仅作用于当前 profile · 不写入设备全局设置',
    };

    /** Page chrome. Only theme tokens are used, so light and dark both work. */
    const STYLE = `
.pagent-page{box-sizing:border-box;display:flex;flex:1;min-height:0;height:100%;overflow:auto;padding:28px clamp(20px,4vw,48px) 48px;color:var(--dsw-alias-label-primary);font-size:13px;line-height:1.55}
.pagent-page-inner{display:flex;flex-direction:column;gap:16px;width:100%;max-width:1040px;margin:0 auto}
.pagent-page-head{display:flex;align-items:flex-start;justify-content:space-between;gap:16px;min-width:0;flex-wrap:wrap}
.pagent-page-title{margin:0;font-size:20px;line-height:1.35;font-weight:600;letter-spacing:-.01em}
.pagent-page-desc{margin:4px 0 0;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:1.55;max-width:60em}
.pagent-work{max-width:760px}
.pagent-work-actions,.pagent-work-filters{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.pagent-work-filters{align-items:flex-end;justify-content:space-between;padding-bottom:12px;border-bottom:1px solid var(--dsw-alias-border-l1)}
.pagent-work-filter{min-width:148px;max-width:100%}
.pagent-work-actions .pagent-button[aria-pressed="true"]{border-color:var(--dsw-alias-brand-primary);background:var(--dsw-alias-bg-layer-2)}
.pagent-work-task{padding:14px 16px}
.pagent-work-task-title{margin:0;font-size:15px;font-weight:600;overflow-wrap:anywhere}
.pagent-work-meta{margin:3px 0 0;color:var(--dsw-alias-label-secondary);font-size:12px;overflow-wrap:anywhere}
.pagent-work-status{flex:none;border-radius:999px;padding:2px 9px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary);font-size:12px;white-space:nowrap}
.pagent-work-status[data-status="needs_you"],.pagent-work-status[data-status="working"]{color:var(--dsw-alias-brand-primary)}
.pagent-work-status[data-status="failed"]{color:var(--dsw-alias-state-error-primary)}
.pagent-work-status[data-status="done"]{color:var(--dsw-alias-state-success-primary)}
.pagent-work-details>summary{width:fit-content;cursor:pointer;color:var(--dsw-alias-label-secondary)}
.pagent-work-details>summary:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
.pagent-work-copy{margin-top:8px}
.pagent-work-copy>h4{margin:0;font:inherit;font-weight:600}
.pagent-work-copy>p{margin:2px 0 0;white-space:pre-wrap;overflow-wrap:anywhere}
.pagent-work-reply{display:flex;flex-direction:column;align-items:flex-start;gap:8px;border-top:1px solid var(--dsw-alias-border-l1);padding-top:8px}
.pagent-work-reply>.pagent-field{width:100%}
.pagent-work-empty{margin:0;padding:12px 0;color:var(--dsw-alias-label-secondary)}
.pagent-manager{display:grid;grid-template-columns:270px minmax(0,1fr);gap:16px;align-items:start}
.pagent-card{box-sizing:border-box;display:flex;flex-direction:column;gap:12px;padding:14px 15px;border:1px solid var(--dsw-alias-border-l1);border-radius:12px;background:var(--dsw-alias-bg-layer-1)}
.pagent-card-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;min-width:0}
.pagent-card-copy{min-width:0}
.pagent-card-title{margin:0;font-size:13.5px;line-height:1.5;font-weight:600}
.pagent-card-desc{margin:3px 0 0;color:var(--dsw-alias-label-secondary);font-size:11.5px;line-height:1.55}
.pagent-count{flex:none;color:var(--dsw-alias-label-tertiary);font:10.5px/1.5 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;white-space:nowrap}
.pagent-stack{display:flex;flex-direction:column;gap:12px;min-width:0}
.pagent-avatar{display:inline-flex;align-items:center;justify-content:center;flex:none;border-radius:50%;font-weight:600;line-height:1;text-transform:uppercase;box-shadow:inset 0 0 0 1px rgba(255,255,255,.14);user-select:none}
.pagent-button{appearance:none;display:inline-flex;align-items:center;justify-content:center;gap:5px;box-sizing:border-box;min-height:30px;padding:4px 12px;border:1px solid var(--dsw-alias-border-l2);border-radius:8px;background:transparent;color:var(--dsw-alias-label-primary);cursor:pointer;font:inherit;font-size:12px;line-height:1.5;white-space:nowrap;flex:none}
.pagent-button:hover:not(:disabled){background:var(--dsw-alias-bg-layer-2)}
.pagent-button:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.pagent-button:disabled{opacity:.5;cursor:default}
.pagent-button-primary{border-color:transparent;background:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-primary-foreground,#fff)}
.pagent-button-primary:hover:not(:disabled){background:var(--dsw-alias-brand-primary);filter:brightness(1.06)}
.pagent-identity-picker{display:flex;flex-direction:column;gap:2px;min-width:0}
.pagent-pick{display:flex;align-items:center;gap:9px;box-sizing:border-box;width:100%;padding:7px 8px;border:1px solid transparent;border-radius:9px;background:transparent;color:inherit;font:inherit;text-align:left;cursor:pointer}
.pagent-pick:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.12))}
.pagent-pick[data-selected="true"]{border-color:var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2)}
.pagent-pick:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:-2px}
.pagent-pick-copy{display:flex;flex-direction:column;gap:1px;min-width:0;flex:1}
.pagent-pick-name{font-size:12.5px;line-height:1.45;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pagent-pick-meta{font-size:10.5px;line-height:1.45;color:var(--dsw-alias-label-tertiary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pagent-pick-count{flex:none;color:var(--dsw-alias-label-tertiary);font:10px/1.5 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
.pagent-grid{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:10px 12px}
.pagent-grid-full{grid-column:1/-1}
.pagent-field{display:flex;flex-direction:column;gap:4px;min-width:0}
.pagent-label{color:var(--dsw-alias-label-primary);font-size:11.5px;line-height:1.5;font-weight:500}
.pagent-hint{margin:0;color:var(--dsw-alias-label-tertiary);font-size:10.5px;line-height:1.5}
.pagent-input,.pagent-textarea{box-sizing:border-box;width:100%;padding:5px 8px;border:1px solid var(--dsw-alias-border-l2);border-radius:7px;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;line-height:1.5}
.pagent-input{height:30px}
.pagent-textarea{min-height:72px;resize:vertical}
.pagent-mono{font:11px/1.6 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
.pagent-input:focus-visible,.pagent-textarea:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px;border-color:transparent}
.pagent-input[aria-invalid="true"],.pagent-textarea[aria-invalid="true"]{border-color:var(--dsw-alias-state-error-primary)}
.pagent-input:disabled,.pagent-textarea:disabled{opacity:.6;cursor:default}
.pagent-swatches{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.pagent-swatch{appearance:none;width:20px;height:20px;padding:0;border:2px solid transparent;border-radius:50%;background:var(--pagent-swatch);cursor:pointer;box-shadow:inset 0 0 0 1px rgba(0,0,0,.18)}
.pagent-swatch[aria-pressed="true"]{border-color:var(--dsw-alias-label-primary)}
.pagent-swatch:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
.pagent-swatch:disabled{cursor:default;opacity:.6}
.pagent-actions{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;padding-top:2px}
.pagent-actions-right{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.pagent-message{margin:0;font-size:11px;line-height:1.55;overflow-wrap:anywhere}
.pagent-message[data-tone="ok"]{color:var(--dsw-alias-state-success-primary)}
.pagent-message[data-tone="error"]{color:var(--dsw-alias-state-error-primary)}
.pagent-error{display:flex;align-items:flex-start;justify-content:space-between;gap:10px;padding:10px 12px;border:1px solid var(--dsw-alias-border-l1);border-left:2px solid var(--dsw-alias-state-error-primary);border-radius:9px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-state-error-primary);font-size:11.5px;line-height:1.55}
.pagent-home{display:flex;flex-direction:column;gap:2px;padding:8px 9px;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;background:var(--dsw-alias-bg-layer-2);min-width:0}
.pagent-home-label{color:var(--dsw-alias-label-tertiary);font-size:10px;line-height:1.5;text-transform:uppercase;letter-spacing:.04em}
.pagent-path{margin:0;color:var(--dsw-alias-label-secondary);font:10.5px/1.55 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;overflow-wrap:anywhere}
.pagent-list{display:flex;flex-direction:column;gap:9px;margin:0;padding:0;list-style:none}
.pagent-item{display:flex;gap:9px;min-width:0}
.pagent-item-dot{display:inline-flex;align-items:center;justify-content:center;flex:none;width:20px;height:20px;border-radius:6px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-brand-primary);font:10px/1 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
.pagent-item-copy{min-width:0}
.pagent-item-title{margin:0;font-size:11.5px;line-height:1.5;font-weight:600}
.pagent-item-text{margin:0;color:var(--dsw-alias-label-secondary);font-size:11px;line-height:1.55}
.pagent-skeleton{display:flex;flex-direction:column;gap:10px;padding:8px 0}
.pagent-sk{height:10px;border-radius:999px;background:var(--dsw-alias-bg-layer-2);animation:pagent-pulse 1.5s ease-in-out infinite}
.pagent-sk:nth-child(1){width:40%}
.pagent-sk:nth-child(2){width:72%}
.pagent-sk:nth-child(3){width:55%}
@keyframes pagent-pulse{0%,100%{opacity:.5}50%{opacity:1}}
.pagent-footer{margin:2px 0 0;color:var(--dsw-alias-label-tertiary);font-size:10.5px;line-height:1.5;text-align:center}
.pagent-brand-name{display:inline-block;max-width:150px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-primary);font-size:13px;font-weight:600;letter-spacing:-.01em;line-height:1.4}

/* Sidebar identity list replaces the Workspace/Session browser. */
.pagent-idlist{box-sizing:border-box;display:flex;flex-direction:column;gap:6px;height:100%;min-height:0;padding:0 4px 12px}
.pagent-idlist-head{display:flex;align-items:center;justify-content:space-between;gap:6px;min-height:28px;padding:0 8px 0 4px;color:var(--dsw-alias-label-tertiary);font-size:11px;line-height:1.4;flex:none}
.pagent-idlist-label{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;letter-spacing:.02em}
.pagent-idlist-manage{appearance:none;display:inline-flex;align-items:center;justify-content:center;flex:none;width:24px;height:24px;padding:0;border:0;border-radius:6px;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer;font:inherit;font-size:15px;line-height:1}
.pagent-idlist-manage:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.12));color:var(--dsw-alias-label-primary)}
.pagent-idlist-manage:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:-2px}
.pagent-idlist-rows{display:flex;flex-direction:column;gap:2px;min-height:0;overflow-y:auto;scrollbar-width:thin}
.pagent-idrow{appearance:none;display:flex;align-items:center;gap:8px;box-sizing:border-box;width:100%;min-height:40px;padding:6px 8px;border:1px solid transparent;border-radius:8px;background:transparent;color:var(--dsw-alias-label-primary);font:inherit;text-align:left;cursor:pointer;flex:none}
.pagent-idrow:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.12))}
.pagent-idrow[data-active="true"]{border-color:var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2)}
.pagent-idrow:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:-2px}
.pagent-idrow:disabled{cursor:default;opacity:.6}
.pagent-idrow-copy{display:flex;flex-direction:column;gap:1px;min-width:0;flex:1}
.pagent-idrow-name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12.5px;line-height:1.4;font-weight:500}
.pagent-idrow-role{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-tertiary);font-size:10.5px;line-height:1.4}
.pagent-idrow-busy{flex:none;color:var(--dsw-alias-label-tertiary);font-size:12px}
.pagent-idlist-hint{margin:0;padding:2px 8px 0 4px;color:var(--dsw-alias-label-tertiary);font-size:10px;line-height:1.5}
.pagent-idlist-empty{margin:0;padding:8px 6px;color:var(--dsw-alias-label-tertiary);font-size:11px;line-height:1.55}
.pagent-idlist-error{margin:0;padding:6px 6px 0;color:var(--dsw-alias-state-error-primary);font-size:10.5px;line-height:1.5;overflow-wrap:anywhere}
.pagent-idlist-projects{display:flex;flex-direction:column;gap:2px;flex:none;margin-top:4px}
.pagent-idlist-subhead{display:flex;align-items:center;justify-content:space-between;gap:6px;padding:4px 8px 2px 4px;color:var(--dsw-alias-label-tertiary);font-size:10.5px;line-height:1.5;letter-spacing:.02em}
.pagent-project{display:flex;flex-direction:column;gap:1px;min-width:0;flex:none}
.pagent-project-row{display:flex;align-items:center;gap:1px;min-width:0}
.pagent-project-main{flex:1;width:auto;min-width:0;color:var(--dsw-alias-label-secondary)}
.pagent-project-main:hover{color:var(--dsw-alias-label-primary)}
.pagent-project-toggle{appearance:none;display:inline-flex;align-items:center;justify-content:center;flex:none;width:22px;height:28px;padding:0;border:0;border-radius:6px;background:transparent;color:var(--dsw-alias-label-tertiary);cursor:pointer;font:11px/1 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
.pagent-project-toggle:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.12));color:var(--dsw-alias-label-primary)}
.pagent-project-toggle:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:-2px}
.pagent-history{display:flex;flex-direction:column;gap:1px;margin:0 6px 4px 18px;padding-left:7px;border-left:1px solid var(--dsw-alias-border-l1);min-width:0}
.pagent-history-row{appearance:none;display:flex;align-items:baseline;justify-content:space-between;gap:6px;width:100%;box-sizing:border-box;padding:4px 5px;border:0;border-radius:5px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:11px;line-height:1.45;text-align:left;cursor:pointer;min-width:0}
.pagent-history-row:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.12));color:var(--dsw-alias-label-primary)}
.pagent-history-row:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:-2px}
.pagent-history-title{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0;flex:1}
.pagent-history-time{flex:none;color:var(--dsw-alias-label-tertiary);font:9.5px/1.45 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
.pagent-history-empty{margin:0;padding:3px 5px;color:var(--dsw-alias-label-tertiary);font-size:10.5px;line-height:1.5}
.pagent-idlist-rail{padding:0 0 12px;align-items:center}
.pagent-idlist-rail .pagent-idlist-rows{align-items:center;gap:8px;overflow:visible}
.pagent-idlist-rail .pagent-idrow{justify-content:center;width:36px;min-height:36px;height:36px;padding:0}
.pagent-idlist-rail .pagent-idrow-busy{display:none}
.pagent-idlist-rail .pagent-idlist-projects{width:100%;align-items:center;margin-top:8px;padding-top:8px;border-top:1px solid var(--dsw-alias-border-l1)}
.pagent-idlist-rail .pagent-project-main{justify-content:center;width:36px;min-height:36px;height:36px;padding:0}


.pagent-identity-host{box-sizing:border-box;flex:none;min-width:0;max-height:42vh;overflow:auto;overscroll-behavior:contain;padding:2px 4px 6px;border-bottom:1px solid var(--dsw-alias-border-l1);margin-bottom:2px}
.pagent-identity-block{display:flex;flex-direction:column;gap:2px;min-width:0}
.pagent-identity-head{display:flex;align-items:center;justify-content:space-between;gap:6px;min-height:26px;padding:0 4px;color:var(--dsw-alias-label-tertiary);font-size:11px;line-height:1.4}
.pagent-identity-title{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;letter-spacing:.02em}
.pagent-identity-head-actions{display:flex;align-items:center;gap:2px}
.pagent-identity-thinking{appearance:none;display:inline-flex;align-items:center;justify-content:center;flex:none;width:22px;height:22px;padding:0;border:0;border-radius:6px;background:transparent;color:var(--dsw-alias-label-tertiary);font:inherit;font-size:13px;line-height:1;cursor:pointer}
.pagent-identity-thinking:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.12));color:var(--dsw-alias-label-primary)}
.pagent-identity-thinking:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:-2px}
.pagent-identity-thinking[data-hidden="true"]{color:var(--dsw-alias-label-caption)}
.pagent-identity-mode.pagent-hide-process [data-chat-flow-kind="tool-call"]:not(:has([data-tool="ask_user_question"])),
.pagent-identity-mode.pagent-hide-process [data-chat-flow-kind="turn-process"],
.pagent-identity-mode.pagent-hide-process [data-chat-flow-kind="model-retry"],
.pagent-identity-mode.pagent-hide-process [data-chat-flow-kind="command"],
.pagent-identity-mode.pagent-hide-process [data-chat-flow-kind="compaction"],
.pagent-identity-mode.pagent-hide-process [data-chat-flow-kind="context"],
.pagent-identity-mode.pagent-hide-process [data-chat-flow-kind="assistant-step"][data-chat-group-part="reasoning"],
.pagent-identity-mode.pagent-hide-process [data-step-process="true"],
.pagent-identity-mode.pagent-hide-process [data-variant="think"],
.pagent-identity-mode.pagent-hide-process [data-chat-running]{display:none!important}
/* PA identity chat: group-chat bubbles instead of the project transcript. */
.pagent-identity-mode [data-chat-flow-kind="user"] [class*="_userStack"]{width:100%;max-width:none}
.pagent-identity-mode [data-chat-flow-kind="user"] [class*="_bubble_"]{box-sizing:border-box;max-width:min(88%,max(60%,440px));margin-left:auto;padding:9px 12px;border:.5px solid color-mix(in srgb,var(--dsw-alias-state-business-primary) 30%,transparent);border-radius:12px;background:color-mix(in srgb,var(--dsw-alias-state-business-primary) 16%,var(--dsw-alias-bg-layer-2));color:var(--dsw-alias-label-primary);font-size:13px;line-height:1.6}
.pagent-identity-mode [data-chat-flow-kind="assistant-step"][data-chat-group-part="response"]{display:grid;grid-template-columns:24px minmax(0,1fr);grid-template-rows:auto auto;column-gap:8px;row-gap:3px;align-items:start;padding:2px 0;max-width:100%}
.pagent-identity-mode [data-chat-flow-kind="assistant-step"][data-chat-group-part="response"]::before{content:var(--pagent-avatar,"🙂");grid-column:1;grid-row:1 / span 2;display:inline-flex;align-items:center;justify-content:center;width:24px;height:24px;margin-top:1px;border-radius:50%;box-shadow:inset 0 0 0 1px rgba(255,255,255,.14);background:var(--pagent-avatar-bg,var(--dsw-alias-bg-layer-2));color:var(--pagent-avatar-color,var(--dsw-alias-label-secondary));font-size:12px;font-weight:600;line-height:1;text-transform:uppercase}
.pagent-identity-mode [data-chat-flow-kind="assistant-step"][data-chat-group-part="response"]::after{content:var(--pagent-name,"");grid-column:2;grid-row:1;padding-left:2px;color:var(--dsw-alias-label-secondary);font-size:12px;font-weight:600;line-height:1.4;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pagent-identity-mode header [data-conversation-tabs],.pagent-identity-mode header [class*="_viewsMore"]{display:none!important}
.pagent-identity-mode [data-chat-flow-kind="assistant-step"][data-chat-group-part="response"] > [data-slot] > div:first-child{grid-column:2;grid-row:2;box-sizing:border-box;justify-self:start;width:auto;max-width:min(100%,max(60%,480px));min-width:0;padding:9px 12px;border:.5px solid var(--dsw-alias-border-l2);border-radius:12px;background:var(--dsw-alias-bg-layer-2);font-size:13px;line-height:1.6}
.pagent-identity-mode [data-chat-flow-kind="assistant-step"][data-chat-group-part="response"] .md-table-wide{box-sizing:border-box;width:100%!important;max-width:100%!important;margin-left:0!important;padding-left:0!important;--dsh-table-spare:0px}
.pagent-identity-mode [data-chat-flow-kind="assistant-step"][data-chat-group-part="response"] [class*="_tableScroll"]{box-sizing:border-box;width:100%!important;max-width:100%!important;overflow-x:auto}
.pagent-identity-mode [data-chat-flow-kind="assistant-step"][data-chat-group-part="response"] > [data-slot] > div:first-child [class*="_markdown"]{overflow-wrap:break-word}
.pagent-guarded-math{white-space:normal;overflow-wrap:break-word}
.pagent-identity-mode [data-chat-flow-kind="turn-trigger"]{display:flex;justify-content:center;padding:4px 0 2px}
.pagent-identity-mode [data-chat-flow-kind="turn-trigger"] > [data-slot] > section{box-sizing:border-box;width:auto;max-width:min(700px,92%);padding:2px 10px;border:.5px solid var(--dsw-alias-border-l1);border-radius:999px;background:var(--dsw-alias-bg-layer-2)}
.pagent-identity-mode [data-chat-flow-kind="turn-trigger"] [class*="_header"]{gap:6px;padding:2px 0}
.pagent-identity-mode [data-chat-flow-kind="turn-trigger"] [class*="_title"]{color:var(--dsw-alias-label-tertiary);font-size:10.5px}
.pagent-identity-mode [data-chat-flow-kind="turn-trigger"] [class*="_time"]{color:var(--dsw-alias-label-tertiary);font-size:10px}
.pagent-identity-mode [data-chat-flow-kind="turn-trigger"] [class*="_body"]{margin-top:2px}
.pagent-identity-mode.pagent-hide-process [data-chat-flow-kind="turn-tail"]{display:flex;justify-content:center;padding:2px 0 10px}
.pagent-identity-mode.pagent-hide-process [data-chat-flow-kind="turn-tail"] > [data-slot] > div{display:flex;justify-content:center;background:transparent;border:0;padding:0}
.pagent-identity-mode.pagent-hide-process [data-chat-flow-kind="turn-tail"] [class*="_actions"],
.pagent-identity-mode.pagent-hide-process [data-chat-flow-kind="turn-tail"] [class*="_card"],
.pagent-identity-mode.pagent-hide-process [data-chat-flow-kind="turn-tail"] [class*="_endInfo"] > span:not([class*="_timeEnd"]){display:none!important}
.pagent-identity-mode.pagent-hide-process [data-chat-flow-kind="turn-tail"] [class*="_endInfo"]{background:transparent;border:0;padding:0;color:var(--dsw-alias-label-tertiary);font-size:10.5px}
.pagent-identity-mode [data-composer-stat="activity"],.pagent-identity-mode [data-composer-stat="usage"]{display:none!important}
/* PA identity chat: span the whole conversation like the group chat page.
   The shipped transcript centres a fixed column; here the column and the composer
   use the available width, so the feed starts at the pane edge instead of floating
   in the middle. Bubbles keep their own readable caps. */
.pagent-identity-mode [data-conversation-content]{--dsh-chat-content-width:100%;--dsh-composer-card-max-width:calc(100% - 32px)}
.pagent-identity-mode [data-conversation-content] > [class*="_widthHandle"]{display:none!important}
/* Working bubble above the composer. */
.pagent-working-host{display:block;min-width:0}
.pagent-working{box-sizing:border-box;display:flex;align-items:flex-start;gap:8px;width:100%;margin:0;padding:2px 0 8px}
.pagent-working-avatar{flex:none;display:inline-flex;align-items:center;justify-content:center;width:24px;height:24px;border-radius:50%;box-shadow:inset 0 0 0 1px rgba(255,255,255,.14);font-size:12px;font-weight:600;line-height:1;margin-top:1px;text-transform:uppercase}
.pagent-working-main{display:flex;flex-direction:column;gap:3px;min-width:0;max-width:min(100%,max(60%,480px))}
.pagent-working-name{color:var(--dsw-alias-label-secondary);font-size:12px;font-weight:600;line-height:1.4;padding-left:2px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pagent-working-bubble{box-sizing:border-box;display:flex;flex-direction:column;gap:3px;align-self:flex-start;max-width:100%;padding:9px 12px;border:.5px solid var(--dsw-alias-border-l2);border-radius:12px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary);font-size:13px;line-height:1.6}
.pagent-working-text{display:inline-flex;align-items:center;gap:1px}
.pagent-working-dots::after{content:'…';animation:pagent-working-dots 1.2s steps(3,end) infinite}
.pagent-delegation-row{display:flex;align-items:center;justify-content:space-between;gap:16px;min-height:34px;padding:0 8px;border-radius:var(--dsw-radius-md,8px);color:var(--dsw-alias-label-primary);font-size:13px;line-height:20px}
.pagent-delegation-label{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
/* Track and thumb match the shipped switch exactly: 36x20 pill, 2px inset,
   16px thumb, so this row sits beside the teamwork row without a visual seam. */
.pagent-delegation-switch{position:relative;flex:none;box-sizing:border-box;width:36px;height:20px;padding:2px;border:0;border-radius:999px;clip-path:inset(0 round 999px);background:rgba(255,255,255,.16);cursor:pointer;transition:all .12s ease}
.pagent-delegation-switch[data-on="true"]{background:rgb(249,250,251)}
.pagent-delegation-switch:disabled{opacity:.6;cursor:default}
.pagent-delegation-switch:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#1d4ed8);outline-offset:2px}
/* The thumb needs clip-path: this absolutely positioned span renders a
   border-radius as a rounded square in Chromium, while the shipped control's
   thumb stays a circle. */
.pagent-delegation-knob{position:absolute;top:2px;left:2px;width:16px;height:16px;border-radius:50%;clip-path:circle(50%);background:rgb(173,178,184);transition:transform .12s ease}
.pagent-delegation-switch[data-on="true"] .pagent-delegation-knob{transform:translateX(16px);background:rgb(15,17,21)}
.pagent-working-stalled{color:var(--dsw-alias-label-warning,var(--dsw-alias-label-secondary));font-weight:500}
.pagent-working-task{color:var(--dsw-alias-label-tertiary);font-size:11px;line-height:1.5;
overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:420px}
@keyframes pagent-working-dots{0%,20%{content:'.'}40%{content:'..'}60%,100%{content:'...'}}
.pagent-identity-group{appearance:none;display:inline-flex;align-items:center;justify-content:center;flex:none;width:22px;height:22px;padding:0;border:0;border-radius:6px;background:transparent;color:var(--dsw-alias-label-tertiary);cursor:pointer}
.pagent-identity-group:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.12));color:var(--dsw-alias-label-primary)}
.pagent-identity-group:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:-2px}
.pagent-identity-group:disabled{cursor:default;opacity:.4}
.pagent-group-section{display:flex;flex-direction:column;gap:2px;margin-top:4px;min-width:0}
.pagent-group-label{padding:2px 4px 0;color:var(--dsw-alias-label-tertiary);font-size:10.5px;line-height:1.4;letter-spacing:.02em}
.pagent-group-row-wrap{position:relative;display:flex;min-width:0}
.pagent-group-row-wrap .pagent-group-row{padding-right:56px;flex:1}
.pagent-group-rename,.pagent-group-delete{appearance:none;position:absolute;top:50%;transform:translateY(-50%);display:inline-flex;align-items:center;justify-content:center;width:22px;height:22px;padding:0;border:0;border-radius:6px;background:transparent;color:var(--dsw-alias-label-tertiary);font:inherit;font-size:13px;line-height:1;cursor:pointer;opacity:0;transition:opacity .12s ease}
.pagent-group-rename{right:27px}
.pagent-group-delete{right:3px}
.pagent-group-row-wrap:hover .pagent-group-rename,.pagent-group-row-wrap:hover .pagent-group-delete,.pagent-group-row-wrap:focus-within .pagent-group-rename,.pagent-group-row-wrap:focus-within .pagent-group-delete{opacity:1}
.pagent-group-rename:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.12));color:var(--dsw-alias-label-primary)}
.pagent-group-rename:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:-2px;opacity:1}
.pagent-group-delete:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.12));color:var(--dsw-alias-state-error-primary)}
.pagent-group-delete:focus-visible{outline:2px solid var(--dsw-alias-state-error-primary);outline-offset:-2px;opacity:1}
.pagent-group-page{display:flex;flex-direction:column;min-height:0;height:100%;box-sizing:border-box;padding:18px clamp(16px,4vw,40px) 14px;gap:12px}
.pagent-group-page-head{display:flex;align-items:center;justify-content:space-between;gap:12px;min-width:0;padding-bottom:10px;border-bottom:.5px solid var(--dsw-alias-border-l2)}
.pagent-group-page-title{display:flex;align-items:center;gap:8px;min-width:0}
.pagent-group-page-glyph{display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;border-radius:8px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary);flex:none}
.pagent-group-page-name{font-size:15px;font-weight:600;color:var(--dsw-alias-label-primary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pagent-group-page-people{display:flex;align-items:center;gap:4px;flex:none}
.pagent-group-page-person{display:inline-flex}
.pagent-group-feed{flex:1;min-height:120px;overflow-y:auto;display:flex;flex-direction:column;gap:14px;padding:4px 2px 10px;scrollbar-gutter:stable}
.pagent-group-feed-empty{color:var(--dsw-alias-label-tertiary);font-size:13px;text-align:center;margin:auto}
.pagent-group-message{display:flex;gap:8px;align-items:flex-start;max-width:100%}
.pagent-group-message[data-role=user]{flex-direction:column;align-items:flex-end}
.pagent-group-message-body{display:flex;flex-direction:column;gap:4px;min-width:0;max-width:min(680px,86%)}
.pagent-group-message-meta{display:flex;align-items:baseline;gap:8px;padding-left:2px}
.pagent-group-message-name{font-size:12px;font-weight:600;color:var(--dsw-alias-label-secondary)}
.pagent-group-bubble{background:var(--dsw-alias-bg-layer-2);border:.5px solid var(--dsw-alias-border-l2);border-radius:12px;padding:9px 12px;color:var(--dsw-alias-label-primary);font-size:13px;line-height:1.6;max-width:min(720px,90%);box-sizing:border-box}
.pagent-group-bubble-user{background:color-mix(in srgb,var(--dsw-alias-state-business-primary) 16%,var(--dsw-alias-bg-layer-2));border-color:color-mix(in srgb,var(--dsw-alias-state-business-primary) 30%,transparent)}
.pagent-group-message-text{white-space:pre-wrap;word-break:break-word;overflow-wrap:anywhere}
.pagent-group-message-text a{color:var(--dsw-alias-state-business-primary);text-decoration:underline;text-underline-offset:2px}
.pagent-group-inline-code{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:.92em;background:var(--dsw-alias-bg-layer-3,rgba(127,127,127,.16));border-radius:4px;padding:1px 4px}
.pagent-group-message-time{font-size:10.5px;color:var(--dsw-alias-label-tertiary);padding:0 2px}
.pagent-group-typing{display:flex;flex-wrap:wrap;gap:10px;color:var(--dsw-alias-label-tertiary);font-size:12px;padding:2px 4px}
.pagent-group-typing span::after{content:'…';animation:pagent-group-dots 1.2s steps(3,end) infinite}
@keyframes pagent-group-dots{0%,20%{content:'.'}40%{content:'..'}60%,100%{content:'...'}}
.pagent-group-page-error{color:var(--dsw-alias-state-error-primary);font-size:12px;margin:0}
.pagent-group-composer{position:relative;display:flex;flex-direction:column;gap:8px;border:.5px solid var(--dsw-alias-border-l2);border-radius:12px;background:var(--dsw-alias-bg-layer-1);padding:10px 12px}
.pagent-group-input{width:100%;resize:vertical;min-height:56px;max-height:220px;background:transparent;border:0;outline:0;color:var(--dsw-alias-label-primary);font:inherit;font-size:13px;line-height:1.6}
.pagent-group-input::placeholder{color:var(--dsw-alias-label-tertiary)}
.pagent-group-message-images{display:flex;flex-wrap:wrap;gap:6px;margin-top:6px}
.pagent-group-message-image-link{display:block;line-height:0;border-radius:10px;overflow:hidden;border:.5px solid var(--dsw-alias-border-l2)}
.pagent-group-message-image{display:block;max-width:220px;max-height:220px;width:auto;height:auto;object-fit:cover}
.pagent-group-attachments{display:flex;flex-wrap:wrap;gap:8px}
.pagent-group-attachment{position:relative;width:64px;height:64px;border-radius:10px;overflow:hidden;border:.5px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2)}
.pagent-group-attachment img{display:block;width:100%;height:100%;object-fit:cover}
.pagent-group-attachment-remove{position:absolute;top:3px;right:3px;display:grid;place-items:center;width:18px;height:18px;padding:0;border:0;border-radius:50%;background:rgba(0,0,0,.62);color:#fff;font-size:12px;line-height:1;cursor:pointer}
.pagent-group-attachment-remove:hover{background:rgba(0,0,0,.82)}
.pagent-group-file{display:none}
.pagent-group-composer[data-dragover="true"]{border-color:var(--dsw-alias-brand-primary);background:color-mix(in srgb,var(--dsw-alias-brand-primary) 8%,var(--dsw-alias-bg-layer-1))}
.pagent-group-composer-tools{display:flex;align-items:center;gap:8px;min-width:0}
.pagent-group-attach{appearance:none;display:inline-flex;align-items:center;justify-content:center;flex:none;width:28px;height:28px;padding:0;border:1px solid var(--dsw-alias-border-l2);border-radius:8px;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer;transition:background .12s ease,color .12s ease}
.pagent-group-attach:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.12));color:var(--dsw-alias-label-primary)}
.pagent-group-attach:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.pagent-group-attach:disabled{cursor:default;opacity:.5}
.pagent-group-composer-actions{display:flex;align-items:center;justify-content:space-between;gap:12px}
.pagent-group-composer-hint{font-size:11px;color:var(--dsw-alias-label-tertiary);min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pagent-group-mentions{position:absolute;left:8px;right:8px;bottom:calc(100% + 8px);z-index:30;display:flex;flex-direction:column;gap:2px;box-sizing:border-box;max-height:224px;overflow-y:auto;padding:4px;border:.5px solid var(--dsw-alias-border-l1);border-radius:11px;background:var(--dsw-alias-bg-layer-1);box-shadow:0 14px 38px rgba(0,0,0,.36);scrollbar-gutter:stable}
.pagent-group-mention{appearance:none;display:flex;align-items:center;gap:8px;box-sizing:border-box;width:100%;min-height:34px;padding:4px 8px;border:0;border-radius:7px;background:transparent;color:var(--dsw-alias-label-primary);font:inherit;text-align:left;cursor:pointer;min-width:0}
.pagent-group-mention:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.12))}
.pagent-group-mention[data-active="true"]{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.12))}
.pagent-group-mention[data-active="true"] .pagent-group-mention-name{color:var(--dsw-alias-brand-primary)}
.pagent-group-mention-copy{display:flex;flex-direction:column;gap:0;min-width:0;flex:1}
.pagent-group-mention-name{font-size:12.5px;line-height:1.4;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pagent-group-mention-role{font-size:10.5px;line-height:1.4;color:var(--dsw-alias-label-tertiary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
@media (max-width:640px){.pagent-group-page{padding:12px}.pagent-group-page-name{font-size:14px}.pagent-group-composer-hint{display:none}.pagent-group-message-image{max-width:min(220px,62vw)}}
@media (hover:none){.pagent-group-delete,.pagent-group-rename{opacity:.65}}
.pagent-group-row{appearance:none;display:flex;align-items:center;gap:8px;box-sizing:border-box;width:100%;min-height:36px;padding:4px 8px;border:1px solid transparent;border-radius:8px;background:transparent;color:var(--dsw-alias-label-primary);font:inherit;text-align:left;cursor:pointer;min-width:0}
.pagent-group-row:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.12))}
.pagent-group-row:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:-2px}
.pagent-group-row[data-active="true"]{border-color:var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2)}
.pagent-group-glyph{display:inline-flex;align-items:center;justify-content:center;flex:none;width:22px;height:22px;border-radius:50%;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary)}
.pagent-group-copy{display:flex;flex-direction:column;gap:0;min-width:0;flex:1}
.pagent-dialog-mask{position:fixed;inset:0;z-index:1000;display:flex;align-items:center;justify-content:center;padding:20px;background:rgba(0,0,0,.5)}
.pagent-dialog{box-sizing:border-box;width:min(430px,100%);max-height:min(78vh,720px);overflow:auto;padding:16px;border:1px solid var(--dsw-alias-border-l1);border-radius:14px;background:var(--dsw-alias-bg-layer-1);box-shadow:0 18px 48px rgba(0,0,0,.35)}
.pagent-dialog-head{display:flex;flex-direction:column;gap:4px;margin-bottom:10px}
.pagent-dialog-title{margin:0;color:var(--dsw-alias-label-primary);font-size:15px;line-height:1.5;font-weight:600}
.pagent-dialog-text{margin:0;color:var(--dsw-alias-label-tertiary);font-size:11.5px;line-height:1.55}
.pagent-group-options{display:flex;flex-direction:column;gap:2px;max-height:220px;overflow:auto;margin-bottom:8px;padding:3px;border:1px solid var(--dsw-alias-border-l1);border-radius:9px}
.pagent-group-option{display:flex;align-items:center;gap:8px;padding:6px 8px;border-radius:7px;cursor:pointer;min-width:0}
.pagent-group-option:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.12))}
.pagent-group-option[data-selected="true"]{background:var(--dsw-alias-bg-layer-2)}
.pagent-group-option input{accent-color:var(--dsw-alias-brand-primary);flex:none}
.pagent-group-option-copy{display:flex;flex-direction:column;gap:0;min-width:0}
.pagent-group-option-name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px;line-height:1.4;font-weight:600}
.pagent-group-option-role{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-tertiary);font-size:10px;line-height:1.4}
.pagent-dialog-field{display:flex;flex-direction:column;gap:4px;margin:8px 0}
.pagent-select{appearance:auto}
.pagent-dialog-actions{display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap;margin-top:12px}
.pagent-history-list{display:flex;flex-direction:column;gap:2px;max-height:320px;overflow:auto;padding:3px;border:1px solid var(--dsw-alias-border-l1);border-radius:9px}
.pagent-history-item{appearance:none;display:flex;flex-direction:column;align-items:flex-start;gap:1px;box-sizing:border-box;width:100%;padding:7px 9px;border:1px solid transparent;border-radius:7px;background:transparent;color:var(--dsw-alias-label-primary);font:inherit;text-align:left;cursor:pointer;min-width:0}
.pagent-history-item:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.12))}
.pagent-history-item:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:-2px}
.pagent-history-title{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px;line-height:1.4;font-weight:600}
.pagent-history-time{color:var(--dsw-alias-label-tertiary);font-size:10px;line-height:1.4}
.pagent-group-name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px;line-height:1.4;font-weight:600}
.pagent-group-members{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-tertiary);font-size:10px;line-height:1.4}
.pagent-identity-manage{appearance:none;display:inline-flex;align-items:center;justify-content:center;flex:none;width:22px;height:22px;padding:0;border:0;border-radius:6px;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer;font:inherit;font-size:14px;line-height:1}
.pagent-identity-manage:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.12));color:var(--dsw-alias-label-primary)}
.pagent-identity-manage:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:-2px}
.pagent-identity-rows{display:flex;flex-direction:column;gap:2px;min-width:0}
.pagent-identity-row-wrap{position:relative;display:flex;min-width:0}
.pagent-identity-row-wrap .pagent-identity-row{padding-right:30px;flex:1}
.pagent-identity-history{appearance:none;position:absolute;right:3px;top:50%;transform:translateY(-50%);display:inline-flex;align-items:center;justify-content:center;width:22px;height:22px;padding:0;border:0;border-radius:6px;background:transparent;color:var(--dsw-alias-label-tertiary);font:inherit;font-size:13px;line-height:1;cursor:pointer;opacity:0;transition:opacity .12s ease}
.pagent-identity-row-wrap:hover .pagent-identity-history,.pagent-identity-row-wrap:focus-within .pagent-identity-history{opacity:1}
.pagent-identity-history:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.12));color:var(--dsw-alias-label-primary)}
.pagent-identity-history:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:-2px;opacity:1}
@media (hover:none){.pagent-identity-history{opacity:.65}}
.pagent-identity-row{appearance:none;display:flex;align-items:center;gap:8px;box-sizing:border-box;width:100%;min-height:38px;padding:5px 8px;border:1px solid transparent;border-radius:8px;background:transparent;color:var(--dsw-alias-label-primary);font:inherit;text-align:left;cursor:pointer;flex:none}
.pagent-identity-row:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.12))}
.pagent-identity-row[data-active="true"]{border-color:var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2)}
.pagent-identity-row:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:-2px}
.pagent-identity-row:disabled{cursor:default;opacity:.6}
.pagent-identity-copy{display:flex;flex-direction:column;gap:1px;min-width:0;flex:1}
.pagent-identity-name-row,.pagent-group-name-row{display:flex;align-items:center;gap:6px;min-width:0}
.pagent-identity-name-row .pagent-identity-name,.pagent-group-name-row .pagent-group-name{min-width:0;flex:0 1 auto}
.pagent-unread{display:inline-flex;align-items:center;justify-content:center;flex:none;min-width:16px;height:16px;padding:0 4px;border-radius:999px;background:#e5484d;color:#fff;font-size:10px;line-height:1;font-weight:650;letter-spacing:0;box-shadow:0 0 0 1px var(--dsw-alias-bg-layer-1)}
.pagent-identity-name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12.5px;line-height:1.4;font-weight:600}
.pagent-identity-role{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-tertiary);font-size:10.5px;line-height:1.4}
.pagent-identity-busy{flex:none;color:var(--dsw-alias-label-tertiary);font-size:12px}
.pagent-identity-empty{margin:0;padding:2px 6px 4px;color:var(--dsw-alias-label-tertiary);font-size:11px;line-height:1.5}
.pagent-identity-error{margin:0;padding:4px 6px 2px;color:var(--dsw-alias-state-error-primary);font-size:10.5px;line-height:1.5;overflow-wrap:anywhere}
[class*="_collapsed"] .pagent-identity-host{padding:0 0 8px;max-height:none;overflow:visible}
[class*="_collapsed"] .pagent-identity-head{justify-content:center;padding:0}
[class*="_collapsed"] .pagent-identity-title{display:none}
[class*="_collapsed"] .pagent-identity-row{justify-content:center;width:36px;min-height:36px;height:36px;padding:0}
[class*="_collapsed"] .pagent-identity-copy{display:none}
[class*="_collapsed"] .pagent-identity-busy{display:none}
[class*="_collapsed"] .pagent-identity-history{display:none}
[class*="_collapsed"] .pagent-identity-row-wrap{justify-content:center}
[class*="_collapsed"] .pagent-group-label{display:none}
[class*="_collapsed"] .pagent-group-row{justify-content:center;width:36px;min-height:36px;height:36px;padding:0}
[class*="_collapsed"] .pagent-group-copy{display:none}
.pagent-button-danger{border-color:var(--dsw-alias-state-error-primary);color:var(--dsw-alias-state-error-primary)}
.pagent-button-danger:hover:not(:disabled){background:var(--dsw-alias-bg-layer-2)}
.pagent-remove{display:flex;flex-direction:column;gap:8px;padding:10px 11px;border:1px solid var(--dsw-alias-border-l1);border-left:2px solid var(--dsw-alias-state-error-primary);border-radius:9px;background:var(--dsw-alias-bg-layer-2)}
.pagent-remove-title{margin:0;font-size:12.5px;line-height:1.5;font-weight:600}
.pagent-remove-text{margin:0;color:var(--dsw-alias-label-secondary);font-size:11px;line-height:1.55}
.pagent-remove-actions{display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap}
.pagent-switcher{display:flex;flex-direction:column;gap:6px;min-width:0}
.pagent-switcher-head{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:0 2px}
.pagent-switcher-label{color:var(--dsw-alias-label-tertiary);font-size:11px;line-height:1.4;letter-spacing:.02em}
.pagent-switcher-rows{display:flex;align-items:stretch;flex-wrap:wrap;gap:8px;min-width:0}
.pagent-chip{appearance:none;display:flex;align-items:center;gap:8px;box-sizing:border-box;max-width:100%;min-width:0;padding:6px 11px 6px 7px;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font:inherit;text-align:left;cursor:pointer}
.pagent-chip:hover{background:var(--dsw-alias-bg-layer-2)}
.pagent-chip[data-selected="true"]{border-color:var(--dsw-alias-brand-primary);background:var(--dsw-alias-bg-layer-2)}
.pagent-chip:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
.pagent-chip-copy{display:flex;flex-direction:column;gap:0;min-width:0}
.pagent-chip-name{font-size:12px;line-height:1.4;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pagent-chip-role{font-size:10px;line-height:1.4;color:var(--dsw-alias-label-tertiary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pagent-chip-ghost{border-style:dashed;background:transparent;color:var(--dsw-alias-label-tertiary);cursor:default;font-size:11.5px;padding:6px 11px}
.pagent-home-inline{display:flex;align-items:baseline;gap:8px;min-width:0;padding:6px 9px;border:1px solid var(--dsw-alias-border-l1);border-radius:7px;background:var(--dsw-alias-bg-layer-2)}
.pagent-home-inline .pagent-home-label{flex:none}
.pagent-home-inline .pagent-path{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pagent-help{padding:0}
.pagent-help-summary{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:13px 15px;cursor:pointer;list-style:none;color:var(--dsw-alias-label-primary)}
.pagent-help-summary::-webkit-details-marker{display:none}
.pagent-help-summary:hover{background:var(--dsw-alias-bg-layer-2);border-radius:12px}
.pagent-help-summary:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:-2px;border-radius:12px}
.pagent-help-summary::after{content:'▸';color:var(--dsw-alias-label-tertiary);font-size:11px;flex:none}
.pagent-help[open] .pagent-help-summary::after{content:'▾'}
.pagent-help-hint{color:var(--dsw-alias-label-tertiary);font-size:10.5px;flex:none}
.pagent-help[open] .pagent-help-hint{display:none}
.pagent-help-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px 16px;padding:0 15px 15px;border-top:1px solid var(--dsw-alias-border-l1);margin-top:0;padding-top:12px}
.pagent-help-item{display:flex;flex-direction:column;gap:3px;min-width:0}
.pagent-empty-card{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;padding:34px 18px;text-align:center}
.pagent-empty-title{margin:0;color:var(--dsw-alias-label-secondary);font-size:12.5px;line-height:1.55}
.pagent-progress{box-sizing:border-box;display:flex;align-items:center;gap:8px;width:100%;min-width:0;max-width:100%;margin:0 auto;padding:5px 10px;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary);font-size:11px;line-height:1.5}
.pagent-progress-dot{flex:none;width:6px;height:6px;border-radius:50%;background:var(--dsw-alias-label-tertiary)}
.pagent-progress[data-running="true"] .pagent-progress-dot{background:var(--dsw-alias-brand-primary);animation:pagent-pulse 1.35s ease-in-out infinite}
@keyframes pagent-pulse{0%,100%{opacity:1;transform:scale(1)}50%{opacity:.45;transform:scale(.8)}}
.pagent-progress-label{flex:none;font-weight:600;color:var(--dsw-alias-label-secondary)}
.pagent-progress-task{min-width:0;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-tertiary)}
.pagent-progress-count{flex:none;color:var(--dsw-alias-label-tertiary);font-variant-numeric:tabular-nums}
.pagent-progress-other{flex:none;color:var(--dsw-alias-label-tertiary);font-size:10px}
.pagent-hero-mode [class*="_headline"]{display:none}
.pagent-hero-mode [class*="_heroWorkspaceRow"]{display:none}
.pagent-hero-host{display:flex;justify-content:center;align-items:center;width:100%;box-sizing:border-box;padding:8px 16px 18px}
.pagent-hero-identity{display:flex;align-items:center;gap:10px;min-width:0;max-width:min(92%,520px);padding:9px 14px;border:1px solid var(--dsw-alias-border-l1);border-radius:14px;background:var(--dsw-alias-bg-layer-2);box-shadow:0 6px 18px rgba(0,0,0,.12)}
.pagent-hero-name{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-primary);font-size:17px;line-height:1.4;font-weight:600;letter-spacing:.01em}
.pagent-hero-group-avatar{display:inline-flex;align-items:center;justify-content:center;flex:none;width:40px;height:40px;border-radius:50%;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-secondary)}
.pagent-hero-rename{appearance:none;display:inline-flex;align-items:center;justify-content:center;flex:none;width:26px;height:26px;padding:0;border:0;border-radius:7px;background:transparent;color:var(--dsw-alias-label-tertiary);font:inherit;font-size:13px;line-height:1;cursor:pointer}
.pagent-hero-rename:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.12));color:var(--dsw-alias-label-primary)}
.pagent-hero-rename:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:-2px}
.pagent-header-mode [class*="_crumbs"],.pagent-header-mode [class*="_headerActions"]{display:none}
.pagent-header-host{display:flex;align-items:center;min-width:0;flex:none}
.pagent-header-identity{display:flex;align-items:center;gap:8px;min-width:0;max-width:min(48vw,420px)}
.pagent-header-name{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-primary);font-size:14px;line-height:1.4;font-weight:600;letter-spacing:.01em}
.pagent-header-icon{display:inline-flex;align-items:center;justify-content:center;flex:none;width:24px;height:24px;border-radius:50%;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary)}
@media (max-width:820px){.pagent-manager{grid-template-columns:minmax(0,1fr)}.pagent-page{padding:20px 16px 40px}.pagent-help-grid{grid-template-columns:minmax(0,1fr)}}
@media (prefers-reduced-motion:reduce){.pagent-sk{animation:none}}
/* Bot sidebar and settings: native top layer, independent of sidebar scrolling. */
.pagent-identity-row-wrap .pagent-identity-row{padding-right:56px}
.pagent-identity-row-wrap .pagent-identity-history{right:28px}
.pagent-identity-settings,.pagent-settings-icon{appearance:none;display:grid;place-items:center;flex:none;width:30px;height:30px;padding:0;border:0;border-radius:7px;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer}
.pagent-identity-settings{position:absolute;right:3px;top:50%;transform:translateY(-50%);width:23px;height:23px;color:var(--dsw-alias-label-tertiary);transition:color .12s ease,background-color .12s ease}
.pagent-identity-settings:hover,.pagent-settings-icon:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.pagent-identity-settings:focus-visible,.pagent-settings-icon:focus-visible,.pagent-settings-row:focus-visible,.pagent-bot-popover select:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:-2px}
.pagent-settings-icon:disabled{opacity:.45;cursor:default}
.pagent-identity-group[data-filtered]{color:var(--dsw-alias-brand-primary);background:var(--dsw-alias-bg-layer-2)}
.pagent-bot-filter-empty{display:grid;justify-items:start;gap:3px;padding-inline:6px}
.pagent-bot-popover{display:none;position:fixed;inset:auto;box-sizing:border-box;margin:0;padding:12px;max-height:calc(100dvh - 16px);overflow:auto;border:1px solid var(--dsw-alias-border-l2);border-radius:12px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font:inherit}
.pagent-bot-popover:popover-open{display:grid;gap:11px;animation:pagent-settings-in .12s ease-out}
.pagent-bot-filter-row{display:flex;align-items:center;gap:8px;font-size:13px;cursor:pointer;min-height:24px}
.pagent-bot-filter-row input{accent-color:var(--dsw-alias-brand-primary)}
.pagent-settings-dialog{box-sizing:border-box;width:min(542px,calc(100vw - 32px));max-width:none;max-height:none;padding:0;overflow:hidden;margin:auto;border:1px solid var(--dsw-alias-border-l2);border-radius:16px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font:inherit}
.pagent-settings-dialog[open]{animation:pagent-settings-in .18s cubic-bezier(.2,.8,.2,1) both}
.pagent-settings-dialog::backdrop{background:var(--dsw-alias-bg-mask-1);animation:pagent-settings-fade .18s ease-out both}
.pagent-settings-dialog[data-closing]{animation:pagent-settings-out .15s ease-in both;pointer-events:none}
.pagent-settings-dialog[data-closing]::backdrop{animation:pagent-settings-fade .15s ease-in reverse both}
.pagent-settings-frame{display:flex;flex-direction:column;height:min(556px,calc(100vh - 32px));height:min(556px,calc(100dvh - 32px));min-height:0}
.pagent-settings-head,.pagent-settings-foot{display:flex;align-items:center;flex:none;gap:10px;padding:12px 18px}
.pagent-settings-head{border-bottom:1px solid var(--dsw-alias-border-l1)}
.pagent-settings-heading{min-width:0;flex:1;display:flex;align-items:baseline;gap:9px;flex-wrap:wrap}
.pagent-settings-heading h2,.pagent-settings-screen h3{margin:0;font-size:15px;font-weight:650;line-height:1.45}
.pagent-settings-heading span{min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;color:var(--dsw-alias-label-secondary);font-size:12px}
.pagent-settings-scroll{min-height:0;flex:1;overflow:auto;overscroll-behavior:contain;scrollbar-gutter:stable;padding:18px}
.pagent-settings-screen{display:grid;gap:14px;animation:pagent-settings-next .16s ease-out both}
.pagent-settings-screen[data-direction="back"]{--pagent-slide:-7px}
.pagent-settings-screen h3:focus{outline:none}
.pagent-settings-hero{display:flex;align-items:center;gap:12px;min-width:0;min-height:54px}
.pagent-settings-hero strong{color:var(--dsw-alias-label-primary);font-size:16px;font-weight:650;overflow-wrap:anywhere}
.pagent-settings-hero p{margin:3px 0 0;color:var(--dsw-alias-label-secondary);font-size:13px}
.pagent-settings-rows{display:grid;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;overflow:hidden}
.pagent-settings-row{appearance:none;display:grid;grid-template-columns:20px minmax(0,1fr) 16px;align-items:center;gap:11px;min-height:58px;padding:8px 12px;border:0;background:transparent;color:var(--dsw-alias-label-secondary);text-align:left;font:inherit;cursor:pointer;transition:background-color .12s ease}
.pagent-settings-row + .pagent-settings-row{border-top:1px solid var(--dsw-alias-border-l1)}
.pagent-settings-row:hover{background:var(--dsw-alias-interactive-bg-hover)}
.pagent-settings-row-copy{min-width:0;display:grid;gap:3px}
.pagent-settings-row-copy strong{color:var(--dsw-alias-label-primary);font-size:13px;overflow-wrap:anywhere}
.pagent-settings-row-copy small{color:var(--dsw-alias-label-secondary);font-size:12px;line-height:1.45;overflow-wrap:anywhere}
.pagent-settings-danger .pagent-settings-row-copy strong{color:var(--dsw-alias-state-error-primary)}
.pagent-settings-group{display:grid;gap:6px}.pagent-settings-group h3{font-size:12px;color:var(--dsw-alias-label-secondary);font-weight:600;padding-inline:2px}
.pagent-runtime-row{display:flex;align-items:center;justify-content:space-between;gap:14px;padding:10px 12px;min-height:44px}
.pagent-runtime-switch-wrap + .pagent-runtime-switch-wrap{border-top:1px solid var(--dsw-alias-border-l1)}
.pagent-runtime-switch{display:flex;align-items:center;flex:none;box-sizing:border-box;width:36px;height:22px;padding:3px;border:1px solid var(--dsw-alias-border-l2);border-radius:999px;background:var(--dsw-alias-bg-layer-2);cursor:pointer}
.pagent-runtime-switch>span{width:14px;height:14px;border-radius:50%;background:var(--dsw-alias-label-secondary);transition:transform .14s ease}
.pagent-runtime-switch[aria-checked="true"]{background:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary)}
.pagent-runtime-switch[aria-checked="true"]>span{transform:translateX(14px);background:var(--dsw-alias-bg-layer-1)}
.pagent-runtime-switch:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}.pagent-runtime-switch:disabled{opacity:.5;cursor:default}
.pagent-bot-paused{flex:none;font-size:10px;color:var(--dsw-alias-label-secondary);border:1px solid var(--dsw-alias-border-l1);border-radius:4px;padding:0 3px}
.pagent-task-notices{position:absolute;right:18px;bottom:18px;display:grid;gap:8px;width:min(360px,calc(100% - 36px));z-index:5;pointer-events:none}
.pagent-task-notice{display:grid;grid-template-columns:minmax(0,1fr) auto auto;align-items:center;gap:8px;border:1px solid var(--dsw-alias-border-l2);border-radius:12px;padding:10px 11px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);pointer-events:auto;animation:pagent-settings-in .16s ease-out}
.pagent-notice-sr{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.pagent-runtime-warning{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:12px;color:var(--dsw-alias-label-secondary)}
.pagent-work-task:focus{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:-2px}
@media (max-width:560px){.pagent-task-notices{right:12px;bottom:calc(106px + env(safe-area-inset-bottom,0px));width:calc(100% - 24px)}}
@media (prefers-reduced-motion:reduce){.pagent-runtime-switch>span{transition:none}.pagent-task-notice{animation:none}}
.pagent-memory-toolbar,.pagent-memory-nav,.pagent-memory-undo{display:flex;align-items:center;flex-wrap:wrap;gap:6px}
.pagent-memory-toolbar{justify-content:space-between;min-width:0}.pagent-memory-toolbar:has(.pagent-memory-name){align-items:flex-end}
.pagent-memory-nav [aria-pressed="true"]{background:var(--dsw-alias-bg-layer-2);border-color:var(--dsw-alias-brand-primary)}
.pagent-memory-heading{margin:0;color:var(--dsw-alias-label-primary);font-size:14px;font-weight:650;overflow-wrap:anywhere}
.pagent-memory-name{min-width:100px;flex:1}
.pagent-memory-list{list-style:none;margin:0;padding:0;display:grid;gap:6px}
.pagent-memory-topic{width:100%;display:flex;flex-wrap:wrap;justify-content:space-between;gap:6px;text-align:start;overflow-wrap:anywhere}
.pagent-memory-history-row{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;padding:9px 10px;border:1px solid var(--dsw-alias-border-l1);border-radius:8px}
.pagent-memory-conflict{display:grid;gap:8px;padding:10px;border:1px solid var(--dsw-alias-border-l2);border-radius:8px;background:var(--dsw-alias-bg-layer-2)}
.pagent-memory-conflict p{margin:0;color:var(--dsw-alias-label-primary);font-size:13px}
.pagent-memory-undo>span{color:var(--dsw-alias-label-secondary);font-size:12px}
.pagent-settings-foot{border-top:1px solid var(--dsw-alias-border-l1);justify-content:flex-end;flex-wrap:wrap}
.pagent-settings-foot>p,.pagent-settings-foot>span{flex:1 1 145px;min-width:0;margin:0;font-size:12px;overflow-wrap:anywhere}
.pagent-bot-manager-row{display:grid;grid-template-columns:auto minmax(0,1fr) auto auto;align-items:center;gap:10px}
@keyframes pagent-settings-in{from{opacity:0;transform:translateY(7px) scale(.985)}to{opacity:1;transform:translateY(0) scale(1)}}
@keyframes pagent-settings-out{to{opacity:0;transform:translateY(5px) scale(.985)}}
@keyframes pagent-settings-fade{from{opacity:0}to{opacity:1}}
@keyframes pagent-settings-next{from{opacity:0;transform:translateX(var(--pagent-slide,7px))}to{opacity:1;transform:translateX(0)}}
[class*="_collapsed"] .pagent-identity-row-wrap .pagent-identity-row{padding-right:0}
[class*="_collapsed"] .pagent-identity-settings{display:none}
[class*="_collapsed"] .pagent-identity-head-actions{max-width:37px;flex-wrap:wrap;justify-content:center}
@media (pointer:coarse){.pagent-identity-row-wrap .pagent-identity-row{min-height:44px;padding-right:92px}.pagent-identity-row-wrap .pagent-identity-history{right:46px;width:40px;height:40px;opacity:1}.pagent-identity-settings{width:40px;height:40px}[class*="_collapsed"] .pagent-identity-row-wrap .pagent-identity-row{padding-right:0}}
@media (max-width:520px){.pagent-settings-dialog{width:calc(100vw - 16px)}.pagent-settings-head,.pagent-settings-foot{padding-inline:12px}.pagent-settings-scroll{padding:12px}.pagent-bot-manager-row{grid-template-columns:auto minmax(0,1fr);}.pagent-bot-manager-row .pagent-button{justify-self:stretch}}
@media (prefers-reduced-motion:reduce){.pagent-bot-popover:popover-open,.pagent-settings-dialog[open],.pagent-settings-dialog::backdrop,.pagent-settings-screen{animation:none}.pagent-settings-row,.pagent-identity-settings{transition:none}}
`;

    /**
     * Fill `{name}` placeholders in one dictionary string.
     * @param text - dictionary value.
     * @param vars - replacement values.
     * @returns the filled string.
     */
    function interpolate(text, vars) {
      if (typeof text !== 'string' || vars === undefined || vars === null) return text;
      return text.replace(/\{(\w+)\}/g, (match, key) => (Object.hasOwn(vars, key) ? String(vars[key]) : match));
    }

    /**
     * Read one JSON route without throwing on a non-2xx status.
     * @param url - document-relative route.
     * @param init - fetch options.
     * @returns status plus parsed body.
     */
    async function requestJson(url, init) {
      const response = await fetch(url, { ...init, cache: 'no-store' });
      const data = await response.json().catch(() => null);
      return { ok: response.ok, status: response.status, data };
    }

    /**
     * Describe a thrown value as one line.
     * @param error - thrown value.
     * @returns message text.
     */
    function messageOf(error) {
      return error instanceof Error ? error.message : String(error);
    }

    /** Han characters: prose never shows up inside a real formula's TeX. */
    const CJK_IN_TEX = /[\u3400-\u9fff\uf900-\ufaff]/u;
    /** Any TeX command: a formula almost always carries at least one. */
    const TEX_COMMAND = /\\/u;

    /**
     * Recover the source text of a `$…$` pair that the markdown parsed as math
     * even though the author wrote prose between the two dollar signs.
     * @param tex - the annotation the math renderer kept.
     * @returns the original `$…$` source, or undefined when it is real math.
     */
    function proseMathSource(tex) {
      if (typeof tex !== 'string' || tex.length < 2) return undefined;
      if (TEX_COMMAND.test(tex)) return undefined;
      if (!CJK_IN_TEX.test(tex)) return undefined;
      return `$${tex}$`;
    }

    /**
     * Swap every prose-shaped math span inside one subtree back to plain text,
     * so the sentence wraps again instead of being clipped by the column.
     * @param node - subtree to walk.
     * @returns how many spans were restored.
     */
    function guardProseMath(node) {
      let fixed = 0;
      for (const span of node.querySelectorAll('.katex')) {
        const annotation = span.querySelector('annotation[encoding="application/x-tex"]');
        const text = proseMathSource(annotation?.textContent ?? '');
        if (text === undefined) continue;
        const replacement = document.createElement('span');
        replacement.className = 'pagent-guarded-math';
        replacement.textContent = text;
        span.replaceWith(replacement);
        fixed += 1;
      }
      return fixed;
    }

    /**
     * Count UTF-8 bytes of one text.
     * @param text - text to measure.
     * @returns byte length.
     */
    function utf8Bytes(text) {
      return new TextEncoder().encode(String(text ?? '')).length;
    }

    /**
     * Count note lines in a draft memory text.
     * @param text - draft memory.
     * @returns number of note lines.
     */
    function countNoteLines(text) {
      return String(text ?? '')
        .split('\n')
        .filter((line) => line.startsWith('- ')).length;
    }

    /**
     * Build the shared identity store. One fetch per plugin load is enough for
     * the brand, the sidebar list, and the manager page; edits patch it so all
     * three update without a page reload.
     * @returns the store.
     */
    function createStore() {
      const listeners = new Set();
      let state = null;
      let error = null;
      let loading = null;
      let activeId = null;
      let activeGroupId = null;
      let workTarget = null;
      try {
        activeId = window.localStorage.getItem('pagent-active-identity');
        activeGroupId = window.localStorage.getItem('pagent-active-group');
      } catch {
        activeId = null;
        activeGroupId = null;
      }

      const ensureActive = () => {
        if (state === null) return;
        if (activeId !== null && state.identities.some((identity) => identity.id === activeId)) return;
        activeId = state.identities[0]?.id ?? null;
      };
      const emit = () => {
        for (const listener of [...listeners]) listener();
      };
      return {
        snapshot: () => ({ state, error, activeId, activeGroupId, workTarget }),
        focusWork(id) {
          workTarget = id;
          emit();
        },
        subscribe(listener) {
          listeners.add(listener);
          return () => {
            listeners.delete(listener);
          };
        },
        load(force = false) {
          if (loading !== null && !force) return loading;
          const run = (async () => {
            try {
              const result = await requestJson(STATE_URL, { signal: AbortSignal.timeout(4500) });
              if (!result.ok || result.data === null) {
                throw new Error(result.data?.message ?? `HTTP ${result.status}`);
              }
              state = result.data;
              error = null;
              ensureActive();
            } catch (failure) {
              error = messageOf(failure);
            }
            emit();
          })();
          loading = run.finally(() => {
            loading = null;
          });
          return loading;
        },
        setActive(id) {
          if (activeId === id) return;
          activeId = id;
          try {
            window.localStorage.setItem('pagent-active-identity', id);
          } catch {
            // A blocked storage API only loses the remembered identity.
          }
          emit();
        },
        setActiveGroup(id) {
          if (activeGroupId === id) return;
          activeGroupId = id;
          try {
            if (id === null) window.localStorage.removeItem('pagent-active-group');
            else window.localStorage.setItem('pagent-active-group', id);
          } catch {
            // A blocked storage API only loses the remembered group.
          }
          emit();
        },
        setState(next) {
          state = next;
          ensureActive();
          emit();
        },
        patchMemory(identityId, memory) {
          if (state === null) return;
          state = {
            ...state,
            identities: state.identities.map((identity) => (identity.id === identityId ? { ...identity, memory: { ...identity.memory, ...memory } } : identity)),
          };
          emit();
        },
      };
    }

    /**
     * Subscribe one component to the shared identity store.
     * @returns the current store snapshot.
     */
    function useStoreSnapshot() {
      const [snapshot, setSnapshot] = React.useState(store.snapshot());
      React.useEffect(() => {
        const unsubscribe = store.subscribe(() => setSnapshot(store.snapshot()));
        if (store.snapshot().state === null) void store.load();
        return unsubscribe;
      }, []);
      return snapshot;
    }

    /**
     * Choose the glyph drawn inside an avatar.
     * @param identity - identity record.
     * @returns one letter or the configured emoji.
     */
    function avatarGlyph(identity) {
      if (typeof identity.avatar === 'string' && identity.avatar.trim() !== '') return identity.avatar.trim();
      const first = Array.from(String(identity.name ?? '').trim())[0];
      return first === undefined ? 'P' : first.toUpperCase();
    }

    /**
     * Render the small, safe subset of Markdown group replies commonly use:
     * bold, inline code, and http(s) links. Everything else stays literal text.
     * @param text - message text.
     * @returns React nodes with preserved line breaks.
     */
    function renderMessageText(text) {
      const lines = String(text ?? '').split('\n');
      const inline = (line, keyPrefix) => {
        const nodes = [];
        const pattern = /\*\*([^*]+)\*\*|`([^`]+)`|\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g;
        let last = 0;
        let match;
        while ((match = pattern.exec(line)) !== null) {
          if (match.index > last) nodes.push(line.slice(last, match.index));
          if (match[1] !== undefined) nodes.push(h('strong', { key: `${keyPrefix}-b-${match.index}` }, match[1]));
          else if (match[2] !== undefined) nodes.push(h('code', { key: `${keyPrefix}-c-${match.index}`, className: 'pagent-group-inline-code' }, match[2]));
          else if (match[3] !== undefined) {
            nodes.push(
              h('a', { key: `${keyPrefix}-a-${match.index}`, href: match[4], target: '_blank', rel: 'noreferrer' }, match[3]),
            );
          }
          last = match.index + match[0].length;
        }
        if (last < line.length) nodes.push(line.slice(last));
        return nodes;
      };
      return lines.map((line, index) =>
        h(
          'span',
          { key: index },
          inline(line, index),
          index < lines.length - 1 ? h('br', { key: `br-${index}` }) : null,
        ),
      );
    }

    /**
     * Pick readable text for one accent colour.
     * @param hex - `#rrggbb` colour.
     * @returns black or white.
     */
    function readableText(hex) {
      const match = /^#([0-9a-f]{6})$/i.exec(String(hex));
      if (match === null) return '#fff';
      const value = Number.parseInt(match[1], 16);
      const channels = [(value >> 16) & 255, (value >> 8) & 255, value & 255].map((channel) => {
        const unit = channel / 255;
        return unit <= 0.03928 ? unit / 12.92 : ((unit + 0.055) / 1.055) ** 2.4;
      });
      const luminance = 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
      return luminance > 0.55 ? '#111318' : '#fff';
    }

    /**
     * Render an identity avatar.
     * @param props.identity - identity record.
     * @param props.size - square edge in pixels.
     */
    function Avatar(props) {
      const identity = props.identity ?? FALLBACK_IDENTITY;
      const size = props.size ?? 20;
      return h(
        'span',
        {
          className: 'pagent-avatar',
          style: {
            width: `${size}px`,
            height: `${size}px`,
            fontSize: `${Math.max(9, Math.round(size * 0.44))}px`,
            background: identity.accent,
            color: readableText(identity.accent),
          },
          'aria-hidden': true,
        },
        avatarGlyph(identity),
      );
    }

    /**
     * Render the folder glyph used by project rows.
     * @param props.size - square edge in pixels.
     */
    function ProjectIcon(props) {
      const size = props.size ?? 16;
      return h(
        'svg',
        {
          viewBox: '0 0 24 24',
          width: size,
          height: size,
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: 1.7,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
          'aria-hidden': true,
          style: { flex: 'none' },
        },
        h('path', { d: 'M3.5 7.5A1.5 1.5 0 0 1 5 6h4l2 2h8a1.5 1.5 0 0 1 1.5 1.5v8A1.5 1.5 0 0 1 19 19H5a1.5 1.5 0 0 1-1.5-1.5z' }),
      );
    }

    /**
     * Read the slot translator with a key-echo fallback.
     * @param props - slot props.
     * @returns translate function.
     */
    function translatorOf(props) {
      const t = typeof props.t === 'function' ? props.t : (key) => '';
      return (key, vars) => {
        const text = t(key);
        return interpolate(typeof text === 'string' && text !== '' ? text : key, vars);
      };
    }

    /**
     * Find one identity in a state snapshot.
     * @param state - state payload.
     * @param id - identity id.
     * @returns the identity or null.
     */
    function identityOf(state, id) {
      return state?.identities.find((identity) => identity.id === id) ?? null;
    }

    /**
     * The identity shown by the brand and panel icon.
     * @param state - state payload.
     * @param activeId - active identity id.
     * @returns the identity or the fallback.
     */
    function activeIdentityOf(state, activeId) {
      return identityOf(state, activeId) ?? state?.identities[0] ?? FALLBACK_IDENTITY;
    }

    /**
     * Open one identity's newest conversation, or ask the Host for a fresh one
     * when the identity has no conversation yet.
     * @param ctx - client plugin context.
     * @param identityId - identity to open.
     * @returns when navigation was requested.
     */
    /**
     * Prefer a real conversation over a blank Session the shipped New Session
     * hero may have created in an identity workspace. The client catalog knows
     * which rows are blank; walk the workspace newest-first.
     * @param ctx - client plugin context.
     * @param workspaceId - identity workspace.
     * @param fallback - Session id returned by the Host.
     * @returns a private, non-blank Session id, or null when only group,
     *   archived, subagent, or blank Sessions are available.
     */
    function realSessionFor(ctx, workspaceId, fallback) {
      if (isWorkSession(fallback)) fallback = null;
      if (typeof workspaceId !== 'string') return fallback;
      const list = ctx.get('sessions')?.list.getSnapshot();
      const workspaceSnapshot = ctx.get('workspaces')?.list.getSnapshot();
      const workspace = workspaceSnapshot?.items?.find((item) => item.workspaceId === workspaceId);
      if (list === undefined || workspace === undefined) return fallback;
      const groupSessions = new Set((store.snapshot().state?.groups ?? []).map((group) => group.id ?? group.sessionId));
      const archived = new Set(workspaceSnapshot?.archivedSessionIds ?? []);
      // A group Session and a subagent turn are never an identity's private
      // conversation. An archived Session is never opened either: the shipped
      // sidebar holds a released reference and fails the navigation.
      const rejected = (id) =>
        groupSessions.has(id) ||
        archived.has(id) ||
        isWorkSession(id) ||
        list.byId[id]?.origin === 'subagent' ||
        list.byId[id]?.parentSessionId !== undefined;
      const identity = store.snapshot().state?.identities?.find((item) => item.home.workspaceId === workspaceId);
      if (identity?.freshSessionId === fallback && !rejected(fallback)) return fallback;
      const usable = workspace.sessionIds.find(
        (id) => !rejected(id) && list.byId[id] !== undefined && list.byId[id].blank === false,
      );
      if (usable !== undefined) return usable;
      if (typeof fallback === 'string' && fallback !== '' && !rejected(fallback)) return fallback;
      return null;
    }

    async function openIdentity(ctx, identityId) {
      const result = await requestJson(OPEN_URL, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ identityId }),
      });
      if (!result.ok || result.data?.ok !== true) {
        throw new Error(result.data?.message ?? `HTTP ${result.status}`);
      }
      const ui = ctx.get('uiWorkspace');
      if (ui === undefined) throw new Error('personal-agent: workspace navigation is unavailable');
      store.setActive(identityId);
      store.setActiveGroup(null);
      const sessionId = typeof result.data.sessionId === 'string' && result.data.sessionId !== ''
        ? result.data.preferFresh === true && !isWorkSession(result.data.sessionId)
          ? result.data.sessionId
          : realSessionFor(ctx, result.data.workspaceId, result.data.sessionId)
        : null;
      if (typeof sessionId === 'string' && sessionId !== '') {
        const sessions = ctx.get('sessions');
        if (result.data.preferFresh === true && sessions?.list.getSnapshot().byId[sessionId] === undefined) {
          await sessions?.refresh();
        }
        ui.openSession(sessionId);
      } else {
        ui.startSession(result.data.workspaceId, { agentPreset: 'personal' });
      }
    }

    /**
     * Open one existing project's newest conversation, or create a conversation
     * there when the project has none. Projects keep the profile's default
     * agent preset; only identities use the personal preset.
     * @param ctx - client plugin context.
     * @param workspaceId - project workspace id.
     * @returns when navigation was requested.
     */
    async function openProjectTarget(ctx, workspaceId) {
      const result = await requestJson(OPEN_URL, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ workspaceId }),
      });
      if (!result.ok || result.data?.ok !== true) {
        throw new Error(result.data?.message ?? `HTTP ${result.status}`);
      }
      const ui = ctx.get('uiWorkspace');
      if (ui === undefined) throw new Error('personal-agent: workspace navigation is unavailable');
      store.setActiveGroup(null);
      if (typeof result.data.sessionId === 'string' && result.data.sessionId !== '') {
        ui.openSession(result.data.sessionId);
      } else {
        ui.startSession(result.data.workspaceId);
      }
    }

    /**
     * Reload state until one identity id appears (the Host plugin restarts
     * after a configuration save).
     * @param identityId - identity id to wait for.
     * @returns when it appeared, or after the last attempt.
     */
    async function awaitIdentity(identityId, matches = () => true) {
      for (let attempt = 0; attempt < 12; attempt += 1) {
        await store.load(true);
        if (store.snapshot().state?.identities.some((identity) => identity.id === identityId && matches(identity))) return;
        await new Promise((resolve) => setTimeout(resolve, 220));
      }
    }

    /** The sidebar brand mark: the active identity avatar. */
    function BrandMark(props) {
      const { state, activeId } = useStoreSnapshot();
      return h(Avatar, { identity: activeIdentityOf(state, activeId), size: Math.max(16, props.size ?? 20) });
    }

    /** The sidebar brand name: the active identity name. */
    function BrandName(props) {
      const { state, activeId } = useStoreSnapshot();
      const tr = translatorOf(props);
      const name = activeIdentityOf(state, activeId).name;
      return h('span', { className: 'pagent-brand-name', title: name }, name);
    }

    /** The sidebar panel icon: the active identity avatar. */
    function PanelIcon(props) {
      const { state, activeId } = useStoreSnapshot();
      return h(Avatar, { identity: activeIdentityOf(state, activeId), size: props.size ?? 18 });
    }

    /**
     * Build the sidebar identity list that replaces the Workspace browser.
     * @param ctx - client plugin context.
     * @returns the list component.
     */
    function makeIdentityList(ctx) {
      return function IdentityList(props) {
        const tr = translatorOf(props);
        const { state, error, activeId } = useStoreSnapshot();
        const [busy, setBusy] = React.useState(null);
        const [projectBusy, setProjectBusy] = React.useState(null);
        const [failure, setFailure] = React.useState(null);
        const [expandedProject, setExpandedProject] = React.useState(null);
        const [history, setHistory] = React.useState(null);
        const wide = props.wide !== false;
        const disabled = busy !== null || projectBusy !== null;

        const openHistory = (identity) => {
        const workspace = workspaceList?.items?.find((item) => item.workspaceId === identity.home.workspaceId);
        const groupIds = new Set(groups.map((group) => group.id ?? group.sessionId));
        const archived = new Set(workspaceList?.archivedSessionIds ?? []);
        const sessions = (workspace?.sessionIds ?? [])
          .map((id) => sessionList?.byId?.[id])
          .filter(
            (session) =>
              session !== undefined &&
              session.blank !== true &&
              !groupIds.has(session.id) &&
              !isWorkSession(session.id) &&
              !archived.has(session.id) &&
              session.id !== conversationFocus.sessionId,
          )
          .sort((left, right) => (right.updatedAt ?? 0) - (left.updatedAt ?? 0));
        setHistoryIdentity(identity);
        setHistorySessions(sessions);
      };

      const openHistorySession = (sessionId) => {
        conversationFocus.historySessionId = sessionId;
        const ui = ctx.get('uiWorkspace');
        if (ui !== undefined) ui.openSession(sessionId);
        setHistoryIdentity(null);
      };

      const open = async (identityId) => {
          setBusy(identityId);
          setFailure(null);
          try {
            await openIdentity(ctx, identityId);
          } catch (error_) {
            setFailure(messageOf(error_));
          } finally {
            setBusy(null);
          }
        };

        const openProject = async (workspaceId) => {
          setProjectBusy(workspaceId);
          setFailure(null);
          try {
            await openProjectTarget(ctx, workspaceId);
          } catch (error_) {
            setFailure(messageOf(error_));
          } finally {
            setProjectBusy(null);
          }
        };

        const toggleHistory = (project) => {
          if (expandedProject === project.workspaceId) {
            setExpandedProject(null);
            setHistory(null);
            return;
          }
          const sessions = ctx.get('sessions');
          const workspaces = ctx.get('workspaces');
          const workspaceSnapshot = workspaces?.list.getSnapshot();
          const workspace = workspaceSnapshot?.items.find((item) => item.workspaceId === project.workspaceId);
          const byId = sessions?.list.getSnapshot().byId ?? {};
          const archived = new Set(workspaceSnapshot?.archivedSessionIds ?? []);
          const rows = (workspace?.sessionIds ?? [])
            .filter((id) => !archived.has(id))
            .slice(0, 50)
            .map((id) => ({
              id,
              title: byId[id]?.title ?? tr('projects.untitled'),
              updatedAt: byId[id]?.updatedAt ?? 0,
            }));
          setHistory({ workspaceId: project.workspaceId, rows });
          setExpandedProject(project.workspaceId);
        };

        const openHistoryRow = (sessionId) => {
          const ui = ctx.get('uiWorkspace');
          if (ui === undefined) {
            setFailure(tr('identity.openFailed', { message: tr('projects.untitled') }));
            return;
          }
          setExpandedProject(null);
          setHistory(null);
          ui.openSession(sessionId);
        };

        const manage = () => {
          const layout = ctx.get('layout');
          if (layout !== undefined) layout.selectPanel(PANEL_ID);
        };

        const timeOf = (updatedAt) => {
          if (typeof updatedAt !== 'number' || updatedAt <= 0) return '';
          return new Date(updatedAt).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
        };

        const projectRow = (project) => {
          const expanded = expandedProject === project.workspaceId;
          const rows = expanded && history !== null && history.workspaceId === project.workspaceId ? history.rows : [];
          return h(
            'div',
            { className: 'pagent-project', key: project.workspaceId },
            h(
              'div',
              { className: 'pagent-project-row' },
              h(
                'button',
                {
                  type: 'button',
                  className: 'pagent-idrow pagent-project-main',
                  title: wide ? undefined : project.title,
                  disabled,
                  onClick: () => void openProject(project.workspaceId),
                },
                h(ProjectIcon, { size: wide ? 17 : 15 }),
                wide
                  ? h(
                      'span',
                      { className: 'pagent-idrow-copy' },
                      h('span', { className: 'pagent-idrow-name' }, project.title),
                      h('span', { className: 'pagent-idrow-role' }, tr('projects.count', { count: project.sessionCount })),
                    )
                  : null,
                wide && projectBusy === project.workspaceId ? h('span', { className: 'pagent-idrow-busy' }, '…') : null,
              ),
              wide
                ? h(
                    'button',
                    {
                      type: 'button',
                      className: 'pagent-project-toggle',
                      title: expanded ? tr('projects.hideHistory') : tr('projects.history'),
                      'aria-label': expanded ? tr('projects.hideHistory') : tr('projects.history'),
                      'aria-expanded': expanded,
                      onClick: () => toggleHistory(project),
                    },
                    expanded ? '▾' : '▸',
                  )
                : null,
            ),
            expanded
              ? h(
                  'div',
                  { className: 'pagent-history' },
                  rows.length === 0
                    ? h('p', { className: 'pagent-history-empty' }, tr('projects.empty'))
                    : rows.map((row) =>
                        h(
                          'button',
                          {
                            key: row.id,
                            type: 'button',
                            className: 'pagent-history-row',
                            onClick: () => openHistoryRow(row.id),
                          },
                          h('span', { className: 'pagent-history-title' }, row.title === '' ? tr('projects.untitled') : row.title),
                          timeOf(row.updatedAt) === '' ? null : h('span', { className: 'pagent-history-time' }, timeOf(row.updatedAt)),
                        ),
                      ),
                )
              : null,
          );
        };

        if (state === null) {
          return h('div', { className: 'pagent-idlist' }, h('p', { className: 'pagent-idlist-empty' }, error === null ? tr('loading') : tr('error.load', { message: error })));
        }
        if (state.identities.length === 0) {
          return h(
            'div',
            { className: 'pagent-idlist' },
            h('p', { className: 'pagent-idlist-empty' }, tr('identities.empty')),
            h('button', { type: 'button', className: 'pagent-button', onClick: manage }, tr('identities.add')),
          );
        }

        const projects = Array.isArray(state.projects) ? state.projects : [];

        return h(
          'div',
          { className: `pagent-idlist${wide ? '' : ' pagent-idlist-rail'}` },
          wide
            ? h(
                'div',
                { className: 'pagent-idlist-head' },
                h('span', { className: 'pagent-idlist-label' }, tr('identities.title')),
                h(
                  'button',
                  { type: 'button', className: 'pagent-idlist-manage', title: tr('identities.manage'), 'aria-label': tr('identities.manage'), onClick: manage },
                  '＋',
                ),
              )
            : null,
          h(
            'div',
            { className: 'pagent-idlist-rows' },
            state.identities.map((identity) =>
              h(
                'button',
                {
                  key: identity.id,
                  type: 'button',
                  className: 'pagent-idrow',
                  'data-active': identity.id === activeId ? 'true' : 'false',
                  'aria-current': identity.id === activeId ? 'true' : undefined,
                  title: wide ? undefined : identity.name,
                  disabled,
                  onClick: () => void open(identity.id),
                },
                h(Avatar, { identity, size: wide ? 20 : 26 }),
                wide
                  ? h(
                      'span',
                      { className: 'pagent-idrow-copy' },
                      h('span', { className: 'pagent-idrow-name' }, identity.name),
                      h('span', { className: 'pagent-idrow-role' }, identity.role === '' ? tr('identity.editTitle') : identity.role),
                    )
                  : null,
                wide && busy === identity.id ? h('span', { className: 'pagent-idrow-busy' }, '…') : null,
              ),
            ),
            projects.length === 0
              ? null
              : h(
                  'div',
                  { className: 'pagent-idlist-projects' },
                  wide
                    ? h(
                        'div',
                        { className: 'pagent-idlist-subhead' },
                        h('span', null, tr('projects.title')),
                        h('span', null, String(projects.length)),
                      )
                    : null,
                  projects.map(projectRow),
                ),
          ),
          failure === null ? null : h('p', { className: 'pagent-idlist-error', role: 'alert' }, failure),
          wide ? h('p', { className: 'pagent-idlist-hint' }, tr('identities.hint')) : null,
        );
      };
    }

    /** Most participants the `@` menu lists at once. */
    const MENTION_LIMIT = 8;

    /**
     * Find the live `@mention` token under the caret of a composer draft. A
     * token starts at an `@` that does not continue a word (so `name@host`
     * stays an address) and runs to the caret without whitespace, so a closed
     * mention never reopens the picker.
     * @param {string} value - composer draft.
     * @param {number} caret - caret offset in the draft.
     * @returns {{ start: number, end: number, query: string } | null} token span, or null when no mention is live.
     */
    function mentionTokenAt(value, caret) {
      if (typeof value !== 'string' || !Number.isInteger(caret) || caret < 0 || caret > value.length) return null;
      const before = value.slice(0, caret);
      const at = before.lastIndexOf('@');
      if (at === -1) return null;
      const query = before.slice(at + 1);
      if (/[\s@]/.test(query)) return null;
      // Only an email-like preceding character suppresses the picker, so
      // CJK text can open it without a space: `请@成员` works.
      if (at > 0 && /[A-Za-z0-9._%+-]/.test(before[at - 1])) return null;
      return { start: at, end: caret, query };
    }

    /**
     * Filter a group's participants for the `@` menu by name, id, or role.
     * @param {readonly object[]} participants - group participants.
     * @param {string} query - text typed after `@`.
     * @returns {object[]} matching participants, capped at MENTION_LIMIT.
     */
    function mentionCandidates(participants, query) {
      const list = Array.isArray(participants) ? participants : [];
      const needle = typeof query === 'string' ? query.trim().toLowerCase() : '';
      const matched = needle === ''
        ? list
        : list.filter((participant) => {
            if (participant === null || participant === undefined) return false;
            return [participant.name, participant.id, participant.role].some((field) => typeof field === 'string' && field.toLowerCase().includes(needle));
          });
      return matched.slice(0, MENTION_LIMIT);
    }

    /**
     * Replace one mention token with `@name ` and report the caret to restore.
     * @param {string} value - composer draft.
     * @param {{ start: number, end: number }} token - span from mentionTokenAt.
     * @param {{ name: string }} participant - chosen participant.
     * @returns {{ text: string, caret: number }} rewritten draft and caret offset.
     */
    function applyMention(value, token, participant) {
      const insert = `@${participant.name} `;
      return { text: value.slice(0, token.start) + insert + value.slice(token.end), caret: token.start + insert.length };
    }

    /**
     * Normalize one browser-declared image MIME type to a type the Host accepts.
     * Browsers disagree about `image/jpg`, so it is folded into `image/jpeg`.
     * @param {unknown} value - `File.type` value.
     * @returns {string | null} supported media type, or null.
     */
    function groupImageMediaType(value) {
      if (typeof value !== 'string') return null;
      const normalized = value.trim().toLowerCase();
      const canonical = normalized === 'image/jpg' ? 'image/jpeg' : normalized;
      return GROUP_IMAGE_TYPES.includes(canonical) ? canonical : null;
    }

    /**
     * Strip the metadata prefix from one data URL.
     * @param {string} dataUrl - `data:<type>;base64,<bytes>`.
     * @returns {string} base64 payload.
     */
    function imageBase64Of(dataUrl) {
      if (typeof dataUrl !== 'string') return '';
      const comma = dataUrl.indexOf(',');
      return comma === -1 ? dataUrl : dataUrl.slice(comma + 1);
    }

    /**
     * Build one tagged composer error so the caller can localize it.
     * @param {string} code - stable error code.
     * @returns {Error} tagged error.
     */
    function groupImageError(code) {
      const error = new Error(code);
      error.code = code;
      return error;
    }

    /**
     * Mint a draft-local id for one composer image.
     * @returns {string} draft image id.
     */
    function groupImageId() {
      return `draft-image-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    }

    /**
     * Read one image File as a data URL.
     * @param {File} file - browser file.
     * @returns {Promise<string>} data URL.
     */
    function readFileAsDataUrl(file) {
      return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
        reader.onerror = () => reject(reader.error ?? groupImageError('unreadable'));
        reader.readAsDataURL(file);
      });
    }

    /**
     * Decode one data URL into an HTML image element.
     * @param {string} dataUrl - image data URL.
     * @returns {Promise<HTMLImageElement>} decoded image.
     */
    function decodeGroupImage(dataUrl) {
      return new Promise((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = () => reject(groupImageError('unreadable'));
        image.src = dataUrl;
      });
    }

    /**
     * Estimate the decoded byte length of a data URL payload.
     * @param {string} dataUrl - data URL.
     * @returns {number} approximate bytes.
     */
    function imageBytesOf(dataUrl) {
      const payload = imageBase64Of(dataUrl);
      const padding = payload.endsWith('==') ? 2 : payload.endsWith('=') ? 1 : 0;
      return Math.max(0, Math.floor((payload.length * 3) / 4) - padding);
    }

    /**
     * Draw one decoded image to a canvas at a scale, then encode it.
     * @param {HTMLImageElement} image - decoded image.
     * @param {string} mediaType - target media type.
     * @param {number} scale - scale factor.
     * @returns {{ dataUrl: string, width: number, height: number }} encoded image.
     */
    function renderGroupImage(image, mediaType, scale) {
      const sourceWidth = image.naturalWidth || image.width;
      const sourceHeight = image.naturalHeight || image.height;
      const width = Math.max(1, Math.round(sourceWidth * scale));
      const height = Math.max(1, Math.round(sourceHeight * scale));
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext('2d');
      if (context === null) throw groupImageError('encode-failed');
      if (mediaType === 'image/jpeg') {
        context.fillStyle = '#ffffff';
        context.fillRect(0, 0, width, height);
      }
      context.drawImage(image, 0, 0, width, height);
      // `toDataURL` uses 0.9 quality for lossy types and ignores it for PNG.
      return { dataUrl: canvas.toDataURL(mediaType, 0.9), width, height };
    }

    /**
     * Read, validate, and (only when necessary) downscale one image so it fits
     * the Host's per-image budget. GIFs are kept animated and never re-encoded.
     * @param {File} file - browser file.
     * @returns {Promise<{ mediaType: string, data: string, name: string, width: number, height: number, previewUrl: string }>} prepared image.
     */
    async function prepareGroupImage(file) {
      const mediaType = groupImageMediaType(file.type);
      if (mediaType === null) throw groupImageError('unsupported');
      if (file.size > GROUP_IMAGE_MAX_INPUT_BYTES) throw groupImageError('input-too-large');
      const dataUrl = await readFileAsDataUrl(file);
      if (dataUrl === '') throw groupImageError('unreadable');
      const image = await decodeGroupImage(dataUrl);
      const width = image.naturalWidth || image.width;
      const height = image.naturalHeight || image.height;
      if (!(width > 0) || !(height > 0)) throw groupImageError('unreadable');
      if (
        imageBytesOf(dataUrl) <= GROUP_IMAGE_MAX_BYTES
        && width <= GROUP_IMAGE_MAX_EDGE
        && height <= GROUP_IMAGE_MAX_EDGE
      ) {
        return { id: groupImageId(), mediaType, data: imageBase64Of(dataUrl), name: file.name, width, height, previewUrl: dataUrl };
      }
      if (mediaType === 'image/gif') throw groupImageError('gif-too-large');
      let targetType = mediaType === 'image/png' ? 'image/png' : 'image/jpeg';
      let scale = Math.min(1, GROUP_IMAGE_MAX_EDGE / Math.max(width, height));
      for (let attempt = 0; attempt < 10; attempt += 1) {
        const rendered = renderGroupImage(image, targetType, scale);
        if (imageBytesOf(rendered.dataUrl) <= GROUP_IMAGE_MAX_BYTES) {
          return {
            id: groupImageId(),
            mediaType: targetType,
            data: imageBase64Of(rendered.dataUrl),
            name: file.name,
            width: rendered.width,
            height: rendered.height,
            previewUrl: rendered.dataUrl,
          };
        }
        // PNG with alpha can stay heavy at small sizes; JPEG wins eventually.
        if (attempt >= 3) targetType = 'image/jpeg';
        scale = Math.max(0.1, scale * 0.75);
      }
      throw groupImageError('encode-failed');
    }

    /**
     * Localize one composer image failure.
     * @param {(key: string, vars?: object) => string} tr - translator.
     * @param {unknown} error - thrown value.
     * @returns {string} readable message.
     */
    function imageErrorText(tr, error) {
      if (error?.code === 'unsupported') return tr('groups.imageUnsupported');
      if (error?.code === 'input-too-large') {
        return tr('groups.imageTooLarge', { size: Math.floor(GROUP_IMAGE_MAX_INPUT_BYTES / (1024 * 1024)) });
      }
      if (error?.code === 'gif-too-large') {
        return tr('groups.imageTooLarge', { size: Math.floor(GROUP_IMAGE_MAX_BYTES / (1024 * 1024)) });
      }
      if (error?.code === 'count') return tr('groups.imageLimit', { count: GROUP_IMAGE_MAX_COUNT });
      return tr('groups.imageFailed', { message: messageOf(error) });
    }

    /**
     * Resolve one document-relative media route against the page base.
     * @param {unknown} value - route from the Host.
     * @returns {string} absolute URL usable by `img` and `a`.
     */
    function imageHref(value) {
      if (typeof value !== 'string' || value === '') return '';
      try {
        return new URL(value, document.baseURI).href;
      } catch {
        return value;
      }
    }

    /**
     * Build the multi-agent group feed page. Every participant is its own
     * agent; the page shows one merged feed and never inserts a host voice.
     * @param ctx - client plugin context.
     * @returns the page component.
     */
    function makeGroupPage(ctx) {
      return function GroupPage(props) {
        const tr = translatorOf(props);
        const { state, activeGroupId } = useStoreSnapshot();
        const group = state?.groups?.find((candidate) => candidate.mode === 'multi' && candidate.id === activeGroupId) ?? null;
        const [feed, setFeed] = React.useState(null);
        const [draft, setDraft] = React.useState('');
        const [images, setImages] = React.useState([]);
        const [preparingImages, setPreparingImages] = React.useState(false);
        const [dragging, setDragging] = React.useState(false);
        const [sending, setSending] = React.useState(false);
        const [failure, setFailure] = React.useState(null);
        /** Live `@` picker: token span under the caret plus the highlighted row. */
        const [mention, setMention] = React.useState(null);
        const feedRef = React.useRef(null);
        const inputRef = React.useRef(null);
        const fileRef = React.useRef(null);
        const imagesRef = React.useRef(images);
        const mountedRef = React.useRef(true);
        React.useEffect(() => {
          imagesRef.current = images;
        }, [images]);
        React.useEffect(() => () => {
          mountedRef.current = false;
        }, []);

        const groupId = group?.id ?? null;
        React.useEffect(() => {
          setFeed(null);
          if (groupId === null) return undefined;
          let cancelled = false;
          let busy = false;
          const tick = async () => {
            if (cancelled || busy) return;
            busy = true;
            try {
              const result = await requestJson(GROUP_STATE_URL, {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ groupId }),
              });
              if (!cancelled && result.ok && result.data?.ok === true) {
                setFeed(result.data);
                setFailure(null);
              }
            } catch (error) {
              if (!cancelled) setFailure(messageOf(error));
            } finally {
              busy = false;
            }
          };
          void tick();
          const timer = setInterval(() => void tick(), 1000);
          return () => {
            cancelled = true;
            clearInterval(timer);
          };
        }, [groupId]);

        const messages = Array.isArray(feed?.messages) ? feed.messages : [];
        const participants = Array.isArray(feed?.group?.participants) ? feed.group.participants : (group?.participants ?? []);
        const running = participants.filter((participant) => participant.running === true);
        const messageCount = messages.length;
        const mentionChoices = mention === null ? [] : mentionCandidates(participants, mention.token.query);
        const mentionIndex = mentionChoices.length === 0 ? -1 : Math.min(Math.max(mention.index, 0), mentionChoices.length - 1);
        React.useEffect(() => {
          const node = feedRef.current;
          if (node !== null) node.scrollTop = node.scrollHeight;
        }, [messageCount, running.length]);

        if (group === null) {
          return h(
            'div',
            { className: 'pagent-page' },
            h('div', { className: 'pagent-page-inner' }, h('p', { className: 'pagent-page-empty' }, tr('groups.empty'))),
          );
        }

        /**
         * Track the draft and the `@` token under the caret in one step, so the
         * picker opens on `@` and narrows as the name is typed.
         * @param {string} value - next draft.
         * @param {number} caret - caret offset after the edit.
         */
        const updateDraft = (value, caret) => {
          setDraft(value);
          const token = mentionTokenAt(value, caret);
          const choices = token === null ? [] : mentionCandidates(participants, token.query);
          if (choices.length === 0) {
            setMention(null);
            return;
          }
          setMention((current) => ({
            token,
            index: current !== null && current.token.query === token.query ? Math.min(current.index, choices.length - 1) : 0,
          }));
        };

        /**
         * Replace the live `@` token with the chosen participant's name and put
         * the caret after the inserted mention.
         * @param {object | undefined} participant - chosen participant.
         */
        const pickMention = (participant) => {
          if (mention === null || participant === undefined) return;
          const next = applyMention(draft, mention.token, participant);
          setDraft(next.text);
          setMention(null);
          window.requestAnimationFrame(() => {
            const node = inputRef.current;
            if (node === null) return;
            node.focus();
            node.setSelectionRange(next.caret, next.caret);
          });
        };

        const addImages = async (files) => {
          if (sending) return;
          const provided = [...(files ?? [])];
          const candidates = provided.filter((file) => file !== null && typeof file === 'object' && groupImageMediaType(file.type) !== null);
          if (candidates.length === 0) {
            if (provided.length > 0) setFailure(imageErrorText(tr, groupImageError('unsupported')));
            return;
          }
          const room = GROUP_IMAGE_MAX_COUNT - imagesRef.current.length;
          if (room <= 0) {
            setFailure(imageErrorText(tr, groupImageError('count')));
            return;
          }
          const accepted = candidates.slice(0, room);
          if (candidates.length > room) setFailure(imageErrorText(tr, groupImageError('count')));
          setPreparingImages(true);
          try {
            const prepared = [];
            for (const file of accepted) {
              try {
                prepared.push(await prepareGroupImage(file));
              } catch (error) {
                setFailure(imageErrorText(tr, error));
              }
            }
            if (prepared.length === 0 || !mountedRef.current) return;
            setImages((current) => [...current, ...prepared].slice(0, GROUP_IMAGE_MAX_COUNT));
          } finally {
            if (mountedRef.current) setPreparingImages(false);
          }
        };

        const removeImage = (id) => {
          setImages((current) => current.filter((image) => image.id !== id));
        };

        const send = async () => {
          const text = draft.trim();
          if ((text === '' && images.length === 0) || sending || preparingImages) return;
          setSending(true);
          setFailure(null);
          setMention(null);
          try {
            const result = await requestJson(GROUP_SEND_URL, {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({
                groupId: group.id,
                text,
                images: images.map((image) => ({
                  mediaType: image.mediaType,
                  data: image.data,
                  name: image.name,
                  width: image.width,
                  height: image.height,
                })),
              }),
            });
            if (!result.ok || result.data?.ok !== true) {
              throw new Error(result.data?.message ?? `HTTP ${result.status}`);
            }
            setDraft('');
            setImages([]);
            if (result.data.message !== undefined) {
              setFeed((current) => (current === null ? current : { ...current, messages: [...(current.messages ?? []), result.data.message] }));
            }
            if (Array.isArray(result.data.failures) && result.data.failures.length > 0) {
              setFailure(tr('groups.sendPartial', { count: result.data.failures.length }));
            }
          } catch (error) {
            setFailure(tr('groups.sendFailed', { message: messageOf(error) }));
          } finally {
            setSending(false);
          }
        };

        /**
         * Render the images attached to one feed message.
         * @param {object} message - transcript message.
         * @returns {object | null} image row, or null.
         */
        const messageImages = (message) => {
          const items = Array.isArray(message?.images)
            ? message.images.filter((image) => image !== null && typeof image === 'object' && typeof image.url === 'string')
            : [];
          if (items.length === 0) return null;
          return h(
            'div',
            { className: 'pagent-group-message-images' },
            items.map((image) =>
              h(
                'a',
                {
                  key: image.id ?? image.url,
                  className: 'pagent-group-message-image-link',
                  href: imageHref(image.url),
                  target: '_blank',
                  rel: 'noreferrer noopener',
                  title: typeof image.name === 'string' ? image.name : '',
                },
                h('img', {
                  className: 'pagent-group-message-image',
                  src: imageHref(image.url),
                  alt: typeof image.name === 'string' ? image.name : '',
                  loading: 'lazy',
                }),
              ),
            ),
          );
        };

        const identityOfMessage = (message) => participants.find((participant) => participant.id === message.identityId) ?? { name: message.name ?? '—', accent: '#5b5bd6', avatar: '' };
        const timeOf = (value) => {
          const date = new Date(value);
          return Number.isNaN(date.getTime()) ? '' : date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
        };

        return h(
          'div',
          { className: 'pagent-group-page' },
          h(
            'div',
            { className: 'pagent-group-page-head' },
            h(
              'div',
              { className: 'pagent-group-page-title' },
              h('span', { className: 'pagent-group-page-glyph' }, h(IdentitySectionIcon, { size: 18 })),
              h('span', { className: 'pagent-group-page-name', title: group.name }, group.name),
            ),
            h(
              'div',
              { className: 'pagent-group-page-people' },
              participants.map((participant) =>
                h('span', { key: participant.id, className: 'pagent-group-page-person', title: participant.role ?? '' }, h(Avatar, { identity: participant, size: 18 })),
              ),
            ),
          ),
          h(
            'div',
            { className: 'pagent-group-feed', ref: feedRef, role: 'log', 'aria-live': 'polite' },
            messages.length === 0
              ? h('p', { className: 'pagent-group-feed-empty' }, tr('groups.emptyFeed'))
              : messages.map((message) =>
                  message.role === 'user'
                    ? h(
                        'div',
                        { key: message.id, className: 'pagent-group-message', 'data-role': 'user' },
                        h(
                          'div',
                          { className: 'pagent-group-bubble pagent-group-bubble-user' },
                          typeof message.text === 'string' && message.text !== ''
                            ? h('div', { className: 'pagent-group-message-text' }, renderMessageText(message.text))
                            : null,
                          messageImages(message),
                        ),
                        h('time', { className: 'pagent-group-message-time' }, timeOf(message.time)),
                      )
                    : h(
                        'div',
                        { key: message.id, className: 'pagent-group-message', 'data-role': 'assistant' },
                        h(Avatar, { identity: identityOfMessage(message), size: 24 }),
                        h(
                          'div',
                          { className: 'pagent-group-message-body' },
                          h(
                            'div',
                            { className: 'pagent-group-message-meta' },
                            h('span', { className: 'pagent-group-message-name' }, message.name ?? identityOfMessage(message).name),
                            h('time', { className: 'pagent-group-message-time' }, timeOf(message.time)),
                          ),
                          h('div', { className: 'pagent-group-bubble' }, h('div', { className: 'pagent-group-message-text' }, renderMessageText(message.text))),
                        ),
                      ),
                ),
            running.length > 0
              ? h(
                  'div',
                  { className: 'pagent-group-typing' },
                  running.map((participant) => h('span', { key: participant.id }, `${participant.name} 正在回复…`)),
                )
              : null,
          ),
          failure === null ? null : h('p', { className: 'pagent-group-page-error', role: 'alert' }, failure),
          h(
            'div',
            {
              className: 'pagent-group-composer',
              'data-dragover': dragging ? 'true' : 'false',
              onDragOver: (event) => {
                if (!Array.from(event.dataTransfer?.types ?? []).includes('Files')) return;
                event.preventDefault();
                if (event.dataTransfer !== null) event.dataTransfer.dropEffect = 'copy';
                setDragging(true);
              },
              onDragLeave: (event) => {
                if (!event.currentTarget.contains(event.relatedTarget)) setDragging(false);
              },
              onDrop: (event) => {
                event.preventDefault();
                setDragging(false);
                const files = Array.from(event.dataTransfer?.files ?? []);
                if (files.length > 0) void addImages(files);
              },
            },
            mentionChoices.length === 0
              ? null
              : h(
                  'div',
                  { className: 'pagent-group-mentions', role: 'listbox', 'aria-label': tr('groups.mentionPick') },
                  mentionChoices.map((participant, index) =>
                    h(
                      'button',
                      {
                        key: participant.id,
                        type: 'button',
                        role: 'option',
                        'aria-selected': index === mentionIndex,
                        'data-active': index === mentionIndex ? 'true' : 'false',
                        className: 'pagent-group-mention',
                        onMouseDown: (event) => {
                          event.preventDefault();
                          pickMention(participant);
                        },
                      },
                      h(Avatar, { identity: participant, size: 20 }),
                      h(
                        'span',
                        { className: 'pagent-group-mention-copy' },
                        h('span', { className: 'pagent-group-mention-name' }, participant.name),
                        typeof participant.role === 'string' && participant.role !== ''
                          ? h('span', { className: 'pagent-group-mention-role' }, participant.role)
                          : null,
                      ),
                    ),
                  ),
                ),
            images.length === 0
              ? null
              : h(
                  'div',
                  { className: 'pagent-group-attachments' },
                  images.map((image) =>
                    h(
                      'div',
                      { key: image.id, className: 'pagent-group-attachment' },
                      h('img', {
                        src: image.previewUrl,
                        alt: typeof image.name === 'string' && image.name !== '' ? image.name : tr('groups.attachImage'),
                        title: typeof image.name === 'string' ? image.name : '',
                      }),
                      h(
                        'button',
                        {
                          type: 'button',
                          className: 'pagent-group-attachment-remove',
                          title: tr('groups.removeImage'),
                          'aria-label': tr('groups.removeImage'),
                          onClick: () => removeImage(image.id),
                        },
                        '×',
                      ),
                    ),
                  ),
                ),
            h('input', {
              ref: fileRef,
              className: 'pagent-group-file',
              type: 'file',
              accept: GROUP_IMAGE_TYPES.join(','),
              multiple: true,
              tabIndex: -1,
              'aria-hidden': 'true',
              onChange: (event) => {
                const files = Array.from(event.target.files ?? []);
                event.target.value = '';
                if (files.length > 0) void addImages(files);
              },
            }),
            h('textarea', {
              className: 'pagent-group-input',
              ref: inputRef,
              value: draft,
              rows: 3,
              placeholder: tr('groups.composePlaceholder'),
              onChange: (event) => updateDraft(event.target.value, event.target.selectionStart ?? event.target.value.length),
              onClick: (event) => updateDraft(event.target.value, event.target.selectionStart ?? 0),
              onBlur: () => setMention(null),
              onPaste: (event) => {
                const files = Array.from(event.clipboardData?.items ?? [])
                  .filter((item) => item.kind === 'file' && groupImageMediaType(item.type) !== null)
                  .map((item) => item.getAsFile())
                  .filter((file) => file !== null);
                if (files.length === 0) return;
                event.preventDefault();
                void addImages(files);
              },
              onKeyDown: (event) => {
                if (event.nativeEvent?.isComposing === true) return;
                if (mentionChoices.length > 0) {
                  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                    event.preventDefault();
                    const step = event.key === 'ArrowDown' ? 1 : -1;
                    setMention((current) => (current === null ? current : { ...current, index: (mentionIndex + step + mentionChoices.length) % mentionChoices.length }));
                    return;
                  }
                  if (event.key === 'Enter' || event.key === 'Tab') {
                    event.preventDefault();
                    pickMention(mentionChoices[mentionIndex]);
                    return;
                  }
                  if (event.key === 'Escape') {
                    event.preventDefault();
                    setMention(null);
                    return;
                  }
                }
                if (event.key === 'Enter' && !event.shiftKey) {
                  event.preventDefault();
                  void send();
                }
              },
            }),
            h(
              'div',
              { className: 'pagent-group-composer-actions' },
              h(
                'div',
                { className: 'pagent-group-composer-tools' },
                h(
                  'button',
                  {
                    type: 'button',
                    className: 'pagent-group-attach',
                    title: tr('groups.imageHint', { count: GROUP_IMAGE_MAX_COUNT }),
                    'aria-label': tr('groups.attachImage'),
                    disabled: sending || preparingImages,
                    onClick: () => fileRef.current?.click(),
                  },
                  h(
                    'svg',
                    {
                      width: 15,
                      height: 15,
                      viewBox: '0 0 24 24',
                      fill: 'none',
                      stroke: 'currentColor',
                      strokeWidth: 1.8,
                      strokeLinecap: 'round',
                      strokeLinejoin: 'round',
                      'aria-hidden': 'true',
                    },
                    h('rect', { x: 3, y: 3, width: 18, height: 18, rx: 2.5 }),
                    h('circle', { cx: 8.5, cy: 8.5, r: 1.5 }),
                    h('path', { d: 'm21 15-5-5L5 21' }),
                  ),
                ),
                h(
                  'span',
                  { className: 'pagent-group-composer-hint' },
                  preparingImages ? tr('groups.preparingImages') : tr('groups.mentionHint'),
                ),
              ),
              h(
                'button',
                {
                  type: 'button',
                  className: 'pagent-button pagent-button-primary',
                  onClick: () => void send(),
                  disabled: sending || preparingImages || (draft.trim() === '' && images.length === 0),
                },
                sending ? tr('groups.sending') : tr('groups.send'),
              ),
            ),
          ),
        );
      };
    }

    const handoffText = (value) => typeof value === 'string' ? value : '';
    const isWorkSession = (id) => typeof id === 'string' && /^session-handoff-[0-9a-f-]{36}$/.test(id);
    const isHandoffTask = (task) => handoffText(task?.id) !== '';

    /** Incoming and outgoing are relative to an identity, not the browser viewer. */
    function visibleHandoffs(tasks, identityId, filter) {
      return tasks.filter((task) => {
        if (filter === 'incoming') return identityId !== '' && task.toIdentityId === identityId;
        if (filter === 'outgoing') return identityId !== '' && task.fromIdentityId === identityId;
        return (identityId === '' || task.toIdentityId === identityId || task.fromIdentityId === identityId) &&
          (filter !== 'needs_you' || task.status === 'needs_you');
      }).sort((left, right) =>
        Number(right.status === 'needs_you') - Number(left.status === 'needs_you') ||
        (Date.parse(handoffText(right.updatedAt)) || 0) - (Date.parse(handoffText(left.updatedAt)) || 0),
      );
    }

    /** The Host decides whether the question is still current; it never accepts a caller Session. */
    function handoffAnswerBody(task, draft) {
      const answer = handoffText(draft).trim();
      if (task?.status !== 'needs_you' || !isHandoffTask(task) || handoffText(task.questionId) === '' ||
          answer === '' || answer.length > HANDOFF_ANSWER_MAX) return null;
      return { id: task.id, questionId: task.questionId, answer };
    }

    function handoffCopy(label, value) {
      const text = handoffText(value);
      return text === '' ? null : h('div', { className: 'pagent-work-copy' }, h('h4', null, label), h('p', null, text));
    }

    function HandoffReply({ task, tr, busy, sending, onAnswer }) {
      const [draft, setDraft] = React.useState('');
      const [failure, setFailure] = React.useState(null);
      if (handoffText(task.questionId) === '') {
        return h('p', { className: 'pagent-work-meta' }, tr('work.questionUnavailable'));
      }
      const tooLong = draft.trim().length > HANDOFF_ANSWER_MAX;
      return h('form', {
        className: 'pagent-work-reply',
        onSubmit: async (event) => {
          event.preventDefault();
          const payload = handoffAnswerBody(task, draft);
          if (busy || payload === null) return;
          setFailure(null);
          try {
            await onAnswer(payload);
          } catch (error) {
            setFailure(messageOf(error));
          }
        },
      },
      h('label', { className: 'pagent-field' },
        h('span', { className: 'pagent-label' }, tr('work.answer')),
        h('textarea', {
          className: 'pagent-textarea', rows: 2, value: draft, disabled: sending,
          'aria-invalid': tooLong || undefined,
          onChange: (event) => setDraft(event.target.value),
        }),
      ),
      tooLong ? h('p', { className: 'pagent-message', 'data-tone': 'error', role: 'status' }, tr('work.answerLimit', { max: HANDOFF_ANSWER_MAX })) : null,
      failure === null ? null : h('p', { className: 'pagent-message', 'data-tone': 'error', role: 'alert' }, tr('work.answerFailed', { message: failure })),
      h('button', { type: 'submit', className: 'pagent-button pagent-button-primary', disabled: busy || draft.trim() === '' || tooLong },
        sending ? tr('work.sendingAnswer') : tr('work.sendAnswer')));
    }

    function HandoffCard({ task, tr, busy, sending, openChat, onAnswer }) {
      const status = HANDOFF_STATUSES.includes(task.status) ? task.status : 'unknown';
      const from = handoffText(task.fromName) || handoffText(task.fromIdentityId);
      const to = handoffText(task.toName) || handoffText(task.toIdentityId);
      const updated = handoffText(task.updatedAt);
      const at = new Date(updated);
      const canOpenFrom = handoffText(task.fromSessionId) !== '';
      const canOpenTo = handoffText(task.toSessionId) !== '';
      return h('li', { className: 'pagent-card pagent-work-task', tabIndex: -1, 'data-bot-task': task.id },
        h('div', { className: 'pagent-card-head' },
          h('div', { className: 'pagent-card-copy' },
            h('h3', { className: 'pagent-work-task-title' }, handoffText(task.title)),
            h('p', { className: 'pagent-work-meta' }, tr('work.route', { from, to })),
            Number.isNaN(at.getTime()) ? null : h('time', { className: 'pagent-work-meta', dateTime: updated },
              tr('work.updated', { time: at.toLocaleString() })),
          ),
          h('span', { className: 'pagent-work-status', 'data-status': status }, tr(`work.status.${status}`)),
        ),
        h('details', { className: 'pagent-work-details' },
          h('summary', null, tr('work.details')),
          handoffCopy(tr('work.instructions'), task.instructions),
          handoffCopy(tr('work.result'), task.result),
          handoffCopy(tr('work.error'), task.error),
        ),
        handoffCopy(tr('work.deliveryError'), task.deliveryError),
        status === 'needs_you' ? handoffCopy(tr('work.question'), task.question) : null,
        status === 'needs_you' ? h(HandoffReply, { key: handoffText(task.questionId), task, tr, busy, sending, onAnswer }) : null,
        canOpenFrom || canOpenTo ? h('div', { className: 'pagent-work-actions' },
          canOpenFrom ? h('button', { type: 'button', className: 'pagent-button', onClick: () => openChat(task.fromSessionId) }, tr('work.openSender')) : null,
          canOpenTo ? h('button', { type: 'button', className: 'pagent-button', onClick: () => openChat(task.toSessionId) }, tr('work.openRecipient')) : null,
        ) : null,
      );
    }

    function collectBotNotices(known, items) {
      const added = [];
      for (const item of items) {
        if (typeof item?.id !== 'string' || !BOT_NOTICE_TYPES.includes(item.kind) || typeof item.taskId !== 'string' ||
            typeof item.title !== 'string' || typeof item.botName !== 'string' || known.has(item.id)) continue;
        known.add(item.id);
        added.push(item);
      }
      while (known.size > 256) known.delete(known.values().next().value);
      return added;
    }

    function BotTaskNotices(props) {
      const { ctx } = props;
      const tr = translatorOf(props);
      const [notices, setNotices] = React.useState([]);
      React.useEffect(() => {
        const lifetime = new AbortController();
        const known = new Set();
        const mountedAt = Date.now();
        let seeded = false;
        let reading = false;
        async function poll() {
          if (reading || lifetime.signal.aborted || document.visibilityState === 'hidden') return;
          reading = true;
          try {
            const response = await requestJson(BOT_NOTICES_URL, { signal: AbortSignal.any([lifetime.signal, AbortSignal.timeout(4500)]) });
            if (lifetime.signal.aborted || !response.ok || response.data?.ok !== true || !Array.isArray(response.data.notices)) return;
            const added = collectBotNotices(known, response.data.notices);
            const fresh = seeded ? added : added.filter((notice) => Date.parse(notice.at) >= mountedAt);
            if (fresh.length) setNotices((current) => [...current, ...fresh].slice(0, 3));
            seeded = true;
          } catch { /* A later visible poll catches up without interrupting Chat. */ }
          finally { reading = false; }
        }
        void poll();
        const timer = setInterval(poll, 6000);
        document.addEventListener('visibilitychange', poll);
        return () => {
          lifetime.abort();
          clearInterval(timer);
          document.removeEventListener('visibilitychange', poll);
        };
      }, []);
      const notice = notices[0];
      const dismiss = () => setNotices((current) => current.slice(1));
      const heading = notice ? `${notice.botName} · ${tr(`bot.notice.${notice.kind}`)}` : '';
      return h(React.Fragment, null,
        h('span', { className: 'pagent-notice-sr', role: 'status', 'aria-live': 'polite', 'aria-atomic': true }, notice ? `${heading}: ${notice.title}` : ''),
        !notice ? null : h('section', { className: 'pagent-task-notices', 'aria-label': tr('bot.taskNotifications') },
          h('div', { className: 'pagent-task-notice' },
            h('div', { className: 'pagent-settings-row-copy' }, h('strong', null, heading), h('small', null, notice.title)),
            h('button', { type: 'button', className: 'pagent-button', onClick: () => { store.focusWork(notice.taskId); ctx.get('layout')?.selectPanel(WORK_PANEL_ID); dismiss(); } }, tr('bot.viewTask')),
            h('button', { type: 'button', className: 'pagent-settings-icon', 'aria-label': tr('bot.close'), onClick: () => {
              if (notices.length === 1) document.querySelector('[data-open-bot-work]')?.focus({ preventScroll: true });
              dismiss();
            } }, h(BotIcon, { icon: 'close' })),
          ),
        ));
    }

    function makeWorkPage(ctx) {
      return function WorkPage(props) {
        const tr = translatorOf(props);
        const { state, workTarget } = useStoreSnapshot();
        const list = React.useRef(null);
        const [tasks, setTasks] = React.useState(null);
        const [identityId, setIdentityId] = React.useState('');
        const [filter, setFilter] = React.useState('all');
        const [loading, setLoading] = React.useState(false);
        const [answering, setAnswering] = React.useState(null);
        const [loadError, setLoadError] = React.useState(null);
        const [openError, setOpenError] = React.useState(null);
        const [answerError, setAnswerError] = React.useState(null);
        const [answerSent, setAnswerSent] = React.useState(false);
        // Keep a refresh from overwriting a submitted answer with an older snapshot.
        const operation = React.useRef(null);
        const refresh = React.useCallback(async (silent = false) => {
          if (operation.current !== null) {
            if (silent || !operation.current.silent) return;
            operation.current.abort();
          }
          const request = new AbortController();
          const token = { abort: () => request.abort(), silent };
          operation.current = token;
          if (!silent) {
            setLoading(true);
            setLoadError(null);
          }
          try {
            const response = await requestJson(HANDOFFS_URL, { signal: request.signal });
            if (!response.ok || response.data?.ok !== true) throw new Error(response.data?.message ?? `HTTP ${response.status}`);
            if (!Array.isArray(response.data.tasks) || !response.data.tasks.every(isHandoffTask)) {
              if (operation.current === token && !silent) setLoadError({ invalid: true });
            } else if (operation.current === token) {
              setTasks(response.data.tasks);
              setLoadError(null);
            }
          } catch (error) {
            if (operation.current === token && !silent) setLoadError({ message: messageOf(error) });
          } finally {
            if (operation.current === token) {
              operation.current = null;
              if (!silent) setLoading(false);
            }
          }
        }, []);
        React.useEffect(() => {
          void refresh();
          const timer = setInterval(() => {
            if (document.visibilityState !== 'hidden') void refresh(true);
          }, 8000);
          return () => {
            clearInterval(timer);
            operation.current?.abort?.();
            operation.current = null;
          };
        }, [refresh]);

        const onAnswer = async (payload) => {
          if (operation.current !== null) {
            if (!operation.current.silent) return;
            operation.current.abort();
          }
          const token = {};
          operation.current = token;
          setAnswering(payload.id);
          setAnswerError(null);
          setAnswerSent(false);
          try {
            const response = await requestJson(HANDOFF_ANSWER_URL, {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify(payload),
            });
            if (!response.ok || response.data?.ok !== true) {
              if (response.data?.code === 'handoff-question-changed') {
                if (operation.current === token) {
                  setAnswerError(response.data.message);
                  queueMicrotask(() => void refresh(true));
                }
                return;
              }
              throw new Error(response.data?.message ?? `HTTP ${response.status}`);
            }
            if (response.data.task?.id !== payload.id) throw new Error(tr('work.invalidResponse'));
            if (operation.current === token) {
              setTasks((current) => current.map((task) => task.id === payload.id ? response.data.task : task));
              setAnswerSent(true);
            }
          } finally {
            if (operation.current === token) {
              operation.current = null;
              setAnswering(null);
            }
          }
        };

        const openChat = (sessionId) => {
          const ui = ctx.get('uiWorkspace');
          if (ui === undefined) {
            setOpenError(tr('work.navigationUnavailable'));
            return;
          }
          setOpenError(null);
          try {
            // Explicit history navigation must not be replaced by /new's auto-follow.
            conversationFocus.historySessionId = sessionId;
            ui.openSession(sessionId);
          } catch (error) {
            conversationFocus.historySessionId = null;
            setOpenError(messageOf(error));
          }
        };

        const identities = new Map((state?.identities ?? []).map(({ id, name }) => [id, name]));
        for (const task of tasks ?? []) {
          for (const [id, name] of [[task.fromIdentityId, task.fromName], [task.toIdentityId, task.toName]]) {
            if (handoffText(id) !== '' && !identities.has(id)) identities.set(id, handoffText(name) || id);
          }
        }
        const selectedIdentity = identities.has(identityId) ? identityId : '';
        const needsIdentity = (value) => value === 'incoming' || value === 'outgoing';
        const selectedFilter = selectedIdentity === '' && needsIdentity(filter) ? 'all' : filter;
        const visible = visibleHandoffs(tasks ?? [], selectedIdentity, selectedFilter);
        React.useEffect(() => {
          if (workTarget === null) return;
          setIdentityId('');
          setFilter('all');
          void refresh();
        }, [workTarget, refresh]);
        React.useLayoutEffect(() => {
          if (workTarget === null || list.current === null) return;
          const item = [...list.current.children].find((node) => node.dataset.botTask === workTarget);
          if (item === undefined) return;
          item.focus({ preventScroll: true });
          item.scrollIntoView({ block: 'nearest' });
          store.focusWork(null);
        }, [workTarget, visible]);
        const busy = loading || answering !== null;
        return h('div', { className: 'pagent-page' },
          h('div', { className: 'pagent-page-inner pagent-work' },
            h('header', { className: 'pagent-page-head' },
              h('div', null,
                h('h1', { className: 'pagent-page-title' }, tr('work.title')),
                h('p', { className: 'pagent-page-desc' }, tr('work.description')),
              ),
              h('div', { className: 'pagent-work-actions' },
                h('button', { type: 'button', className: 'pagent-button', onClick: () => ctx.get('layout')?.selectPanel(PANEL_ID) }, tr('identities.manage')),
                h('button', { type: 'button', className: 'pagent-button', disabled: busy, onClick: () => void refresh() }, tr('work.refresh')),
              ),
            ),
            h('section', { className: 'pagent-work-filters', 'aria-label': tr('work.filters') },
              h('label', { className: 'pagent-field pagent-work-filter' },
                h('span', { className: 'pagent-label' }, tr('work.identity')),
                h('select', {
                  className: 'pagent-input', value: selectedIdentity,
                  onChange: (event) => {
                    const id = event.target.value;
                    setIdentityId(id);
                    if (id === '' && needsIdentity(filter)) setFilter('all');
                  },
                },
                h('option', { value: '' }, tr('work.allIdentities')),
                [...identities].map(([id, name]) => h('option', { key: id, value: id }, name))),
              ),
              h('div', { className: 'pagent-work-actions' },
                [['all', 'work.all'], ['incoming', 'work.incoming'], ['outgoing', 'work.outgoing'], ['needs_you', 'work.status.needs_you']].map(([value, label]) => {
                  const pick = selectedIdentity === '' && needsIdentity(value);
                  return h('button', {
                    key: value, type: 'button', className: 'pagent-button', 'aria-pressed': selectedFilter === value,
                    disabled: pick, title: pick ? tr('work.pickIdentity') : undefined,
                    onClick: () => setFilter(value),
                  }, tr(label));
                }),
              ),
            ),
            loadError === null ? null : h('p', { className: 'pagent-error', role: 'alert' },
              loadError.invalid ? tr('work.invalidResponse') : tr('work.loadFailed', loadError)),
            openError === null ? null : h('p', { className: 'pagent-error', role: 'alert' }, tr('work.openFailed', { message: openError })),
            answerError === null ? null : h('p', { className: 'pagent-error', role: 'alert' }, tr('work.answerFailed', { message: answerError })),
            answerSent ? h('p', { className: 'pagent-message', 'data-tone': 'ok', role: 'status' }, tr('work.answerSent')) : null,
            loading ? h('p', { className: 'pagent-work-empty', role: 'status' }, tr('work.loading')) : null,
            visible.length > 0 ? h('ul', { className: 'pagent-list', ref: list }, visible.map((task) =>
              h(HandoffCard, { key: task.id, task, tr, busy, sending: answering === task.id, openChat, onAnswer }))) :
              tasks !== null && !loading ? h('p', { className: 'pagent-work-empty' }, tr(tasks.length === 0 ? 'work.getStarted' : 'work.empty')) : null,
          ),
        );
      };
    }

    const BOT_SETTING_FIELDS = {
      profile: ['name', 'role', 'avatar', 'accent'],
      persona: ['userName', 'persona'],
    };

    function botSettingsForm(identity) {
      return Object.fromEntries(Object.entries(NEW_IDENTITY).map(([key, value]) => [key, identity?.[key] ?? value]));
    }

    function botSettingsPatch(base, draft, section) {
      return Object.fromEntries((BOT_SETTING_FIELDS[section] ?? []).filter((key) => base[key] !== draft[key]).map((key) => [key, draft[key]]));
    }

    const BOT_NOTICE_TYPES = ['needsYou', 'done', 'failed'];

    function botModelKey(model) {
      return model === null || model === undefined ? '' : JSON.stringify([model.provider, model.model]);
    }

    function runtimeSettingsPatch(base, draft, section) {
      if (base === null || draft === null) return {};
      if (section === 'agent') {
        return {
          ...(base.paused === draft.paused ? {} : { paused: draft.paused }),
          ...(botModelKey(base.model) === botModelKey(draft.model) && base.model?.reasoningEffort === draft.model?.reasoningEffort ? {} : { model: draft.model }),
        };
      }
      if (section === 'notifications') {
        const notifications = Object.fromEntries(BOT_NOTICE_TYPES.filter((kind) => base.notifications[kind] !== draft.notifications[kind])
          .map((kind) => [kind, draft.notifications[kind]]));
        return Object.keys(notifications).length === 0 ? {} : { notifications };
      }
      return {};
    }

    function botRuntimeResponse(data) {
      const settings = data?.settings;
      if (data?.ok !== true || typeof settings?.paused !== 'boolean' ||
          !BOT_NOTICE_TYPES.every((kind) => typeof settings.notifications?.[kind] === 'boolean') ||
          (settings.model !== null && (typeof settings.model?.provider !== 'string' || typeof settings.model?.model !== 'string'))) return null;
      return settings;
    }

    async function settingsRequest(url, init) {
      try { return await requestJson(url, { ...init, signal: AbortSignal.timeout(12000) }); }
      catch (error) {
        if (error?.name === 'TimeoutError' || error?.name === 'TypeError') {
          throw Object.assign(new Error('Settings request was not confirmed.'), { code: 'settings-unconfirmed' });
        }
        throw error;
      }
    }

    const MEMORY_PAGES = ['index', 'topics', 'history'];

    function memoryTopicName(raw) {
      const name = String(raw ?? '').trim().toLowerCase().normalize('NFC');
      return /^[\p{L}\p{N}]+(?:-[\p{L}\p{N}]+)*$/u.test(name) && !/^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])$/iu.test(name) &&
        Array.from(name).length <= 48 && utf8Bytes(name) <= 96 ? name : null;
    }

    // Byte budgets and uncertain-write reconciliation must match the Host's canonical save;
    // the editable draft itself remains untouched until an authoritative save is confirmed.
    function memoryCanonicalText(raw) {
      const body = String(raw ?? '').replace(/\r\n?/g, '\n').replace(/[ \t]+$/gm, '').trimEnd();
      return body === '' ? '' : `${body}\n`;
    }

    function memoryDocument(value) {
      return typeof value?.text === 'string' && Number.isSafeInteger(value.maxBytes) && value.maxBytes >= 0 &&
        typeof value.revision === 'string' && /^[0-9a-f]{64}$/.test(value.revision);
    }

    function memoryNotesResponse(data, topic) {
      if (data?.ok !== true || !memoryDocument(data.index) || !Array.isArray(data.topics) || !Array.isArray(data.history) ||
        (topic !== null && (data.topic?.name !== topic || !memoryDocument(data.topic)))) return null;
      return data;
    }

    function memoryEditorAt(page = 'index', topic = null) {
      return { page, topic, snapshot: null, baseline: null, draft: '', conflict: null, refreshNeeded: false, loading: true, error: null };
    }

    function memoryEditorRead(current, snapshot, saved = false) {
      const next = {
        ...current, snapshot, conflict: null, refreshNeeded: false, loading: false, error: null,
      };
      const latest = ({ index: snapshot.index, topic: snapshot.topic })[current.page];
      if (!latest) return next;
      if (saved || !current.baseline || current.draft === current.baseline.text ||
        (latest.text !== current.baseline.text && memoryCanonicalText(current.draft) === latest.text)) {
        return { ...next, baseline: latest, draft: latest.text };
      }
      if (current.baseline.text === latest.text) return { ...next, baseline: latest };
      return { ...next, conflict: latest };
    }

    function memoryEditorRebase(current) {
      return current.conflict && !current.loading && !current.refreshNeeded
        ? { ...current, baseline: current.conflict, conflict: null } : current;
    }

    function memoryWriteBody(identityId, editor) {
      if (!identityId || !editor.baseline || editor.conflict || editor.refreshNeeded || editor.loading || !['index', 'topic'].includes(editor.page)) return null;
      const canonical = memoryCanonicalText(editor.draft);
      if (canonical === editor.baseline.text || utf8Bytes(canonical) > editor.baseline.maxBytes) return null;
      return { identityId, ...(editor.topic === null ? {} : { topic: editor.topic }), text: editor.draft, expectedRevision: editor.baseline.revision };
    }

    function useMemoryNotes(identityId, active) {
      const [editor, setEditor] = React.useState(memoryEditorAt);
      const [reload, bump] = React.useReducer((value) => value + 1, 0);
      React.useEffect(() => {
        if (!active || !identityId) return undefined;
        const controller = new AbortController();
        const query = new URLSearchParams({ identityId });
        if (editor.topic !== null) query.set('topic', editor.topic);
        const loadedPage = editor.page;
        const loadedTopic = editor.topic;
        setEditor((current) => ({ ...current, loading: true, error: null }));
        void requestJson(`${MEMORY_NOTES_URL}?${query}`, { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]) })
          .then((response) => {
            if (controller.signal.aborted) return;
            const snapshot = response.ok ? memoryNotesResponse(response.data, loadedTopic) : null;
            if (!snapshot) throw new Error(response.data?.message ?? `HTTP ${response.status}`);
            setEditor((current) => current.page === loadedPage && current.topic === loadedTopic ? memoryEditorRead(current, snapshot) : current);
          }).catch((failure) => {
            if (controller.signal.aborted) return;
            setEditor((current) => current.page === loadedPage && current.topic === loadedTopic ? { ...current, loading: false, error: messageOf(failure) } : current);
          });
        return () => controller.abort();
      }, [active, identityId, editor.page, editor.topic, reload]);
      const refresh = (required = false) => {
        setEditor((current) => ({ ...current, loading: true, error: null, refreshNeeded: current.refreshNeeded || required }));
        bump();
      };
      return {
        editor, refresh,
        navigate: (page, topic = null) => setEditor(memoryEditorAt(page, topic)),
        draft: (text) => setEditor((current) => ({ ...current, draft: text })),
        rebase: () => setEditor(memoryEditorRebase),
        saved: (snapshot) => {
          setEditor((current) => memoryEditorRead(current, snapshot, true));
          const { text, bytes, notes, maxBytes } = snapshot.index;
          store.patchMemory(identityId, { text, bytes, notes, maxBytes });
        },
      };
    }

    function MemoryNotesPane({ notes, tr, busy, onNavigate, onUndo, onEdit }) {
      const { editor } = notes;
      const { page, topic, snapshot, baseline, draft, conflict, loading, error } = editor;
      const [topicDraft, setTopicDraft] = React.useState('');
      const [undoId, setUndoId] = React.useState(null);
      const [topicError, setTopicError] = React.useState(false);
      const pageHeading = React.useRef(null);
      const draftInput = React.useRef(null);
      const undoCancel = React.useRef(null);
      const currentView = React.useRef(`${page}:${topic}`);
      const topicName = memoryTopicName(topicDraft);
      const indexVisible = page === 'index';
      const selectedPage = page === 'topic' ? 'topics' : page;
      const max = baseline?.maxBytes ?? 0;
      const canonicalDraft = memoryCanonicalText(draft);
      const bytes = utf8Bytes(canonicalDraft);
      const titleFor = (target) => target === null ? tr('memory.index') : target;
      const title = topic === null ? tr(`memory.${page}`) : topic;
      React.useLayoutEffect(() => {
        const key = `${page}:${topic}`;
        if (currentView.current === key) return;
        currentView.current = key;
        pageHeading.current?.scrollIntoView({ block: 'nearest' });
        pageHeading.current?.focus({ preventScroll: true });
        setUndoId(null);
      }, [page, topic]);
      React.useLayoutEffect(() => { if (undoId !== null) undoCancel.current?.focus({ preventScroll: true }); }, [undoId]);
      const closeUndo = () => {
        setUndoId(null);
        pageHeading.current?.focus({ preventScroll: true });
      };
      const openTopic = () => {
        if (busy) return;
        if (!topicName) { setTopicError(true); return; }
        setTopicError(false);
        setTopicDraft('');
        onNavigate('topic', topicName);
      };
      const history = page === 'history' && snapshot ? snapshot.history.filter((item) => typeof item?.id === 'string' &&
        (item.target === null || typeof item.target === 'string') && (item.actor === 'user' || item.actor === 'bot') &&
        Number.isSafeInteger(item.added) && Number.isSafeInteger(item.removed)) : [];
      const topics = page === 'topics' && snapshot ? snapshot.topics.filter((item) => typeof item?.name === 'string') : [];
      return h(React.Fragment, null,
        h('div', { className: 'pagent-memory-toolbar' },
          h('nav', { className: 'pagent-memory-nav', 'aria-label': tr('memory.views') }, MEMORY_PAGES.map((view) =>
            h('button', { key: view, type: 'button', className: 'pagent-button', 'aria-pressed': selectedPage === view,
              disabled: busy, onClick: () => { if (view !== page) onNavigate(view); } }, tr(`memory.${view}`)))),
          h('button', { type: 'button', className: 'pagent-button', disabled: busy || loading, onClick: () => notes.refresh() }, tr('memory.refresh')),
        ),
        h('h4', { className: 'pagent-memory-heading', tabIndex: -1, ref: pageHeading }, title),
        loading ? h('p', { className: 'pagent-hint', role: 'status' }, tr('memory.loading')) : null,
        error ? h('div', { className: 'pagent-error', role: 'alert' }, tr('memory.loadFailed', { message: error }), ' ',
          h('button', { type: 'button', className: 'pagent-button', disabled: busy, onClick: () => notes.refresh() }, tr('retry'))) : null,
        (indexVisible || page === 'topic') && baseline ? h(React.Fragment, null,
          h('p', { className: 'pagent-hint' }, tr(indexVisible ? 'memory.indexHint' : 'memory.topicHint')),
          h('label', { className: 'pagent-field' }, h('span', { className: 'pagent-label' }, title),
            h('textarea', { ref: draftInput, className: 'pagent-textarea pagent-mono', value: draft, rows: 8, readOnly: busy,
              placeholder: tr('memory.placeholder'), onChange: (event) => { onEdit(); notes.draft(event.target.value); } })),
          h('p', { className: 'pagent-hint' }, tr('memory.counter', { notes: countNoteLines(canonicalDraft), bytes, max })),
          bytes > max ? h('p', { className: 'pagent-error', role: 'status' }, tr('memory.tooLarge', { max })) : null,
          conflict ? h('section', { className: 'pagent-memory-conflict', 'aria-label': tr('memory.conflictTitle') },
            h('p', { role: 'alert' }, tr('memory.conflictHint')),
            h('label', { className: 'pagent-field' }, h('span', { className: 'pagent-label' }, tr('memory.latest')),
              h('textarea', { className: 'pagent-textarea pagent-mono', rows: 5, readOnly: true, value: conflict.text })),
            h('button', { type: 'button', className: 'pagent-button', disabled: busy || loading || editor.refreshNeeded, onClick: () => {
              onEdit();
              notes.rebase();
              draftInput.current?.focus({ preventScroll: true });
            } }, tr('memory.rebase')),
          ) : null,
        ) : null,
        page === 'topics' && snapshot ? h(React.Fragment, null,
          topics.length ? h('ul', { className: 'pagent-memory-list' }, topics.map((item) => h('li', { key: item.name },
            h('button', { type: 'button', className: 'pagent-button pagent-memory-topic', disabled: busy, onClick: () => onNavigate('topic', item.name) },
              h('span', null, item.name), h('span', { className: 'pagent-hint' }, tr('memory.topicStats', { notes: item.notes, bytes: item.bytes })))))) :
            h('p', { className: 'pagent-hint' }, tr('memory.noTopics')),
          h('div', { className: 'pagent-memory-toolbar' },
            h('label', { className: 'pagent-field pagent-memory-name' }, h('span', { className: 'pagent-label' }, tr('memory.topicName')),
              h('input', { className: 'pagent-input', value: topicDraft, disabled: busy, maxLength: 96, 'aria-invalid': topicError || undefined,
                onChange: (event) => { setTopicDraft(event.target.value); setTopicError(false); },
                onKeyDown: (event) => { if (event.key === 'Enter' && !event.nativeEvent.isComposing) { event.preventDefault(); openTopic(); } } })),
            h('button', { type: 'button', className: 'pagent-button', disabled: busy || topicDraft.trim() === '', onClick: openTopic }, tr('memory.openTopic'))),
          h('p', { className: topicError ? 'pagent-error' : 'pagent-hint', role: topicError ? 'alert' : undefined }, tr('memory.topicNameHint')),
        ) : null,
        page === 'history' && snapshot ? h(React.Fragment, null,
          h('p', { className: 'pagent-hint' }, tr('memory.historyHint')),
          history.length ? h('ul', { className: 'pagent-memory-list' }, history.map((item) => {
            const date = new Date(item.at);
            const label = titleFor(item.target);
            const confirming = undoId === item.id && item.undoable === true;
            return h('li', { key: item.id, className: 'pagent-memory-history-row' },
              h('div', { className: 'pagent-settings-row-copy' }, h('strong', null, label),
                h('small', null, tr(item.action === 'undo' ? 'memory.undoStats' : 'memory.changeStats', { actor: tr(`memory.actor.${item.actor}`), added: item.added, removed: item.removed })),
                Number.isNaN(date.getTime()) ? null : h('time', { className: 'pagent-hint', dateTime: date.toISOString() }, date.toLocaleString())),
              confirming ? h('div', { className: 'pagent-memory-undo' },
                h('span', { role: 'status' }, tr(item.undoRemovesTopic === true ? 'memory.confirmUndoTopic' : 'memory.confirmUndo')),
                h('button', { type: 'button', className: 'pagent-button', disabled: busy || loading || editor.refreshNeeded,
                  onClick: () => { closeUndo(); onUndo(item.id); } }, tr('memory.undo')),
                h('button', { ref: undoCancel, type: 'button', className: 'pagent-button', disabled: busy, onClick: closeUndo }, tr('memory.cancelUndo'))) :
                item.undoable === true ? h('button', { type: 'button', className: 'pagent-button', disabled: busy || loading || editor.refreshNeeded,
                  'aria-label': tr('memory.undoFor', { topic: label }), onClick: () => setUndoId(item.id) }, tr('memory.undo')) :
                  h('span', { className: 'pagent-hint' }, tr('memory.notUndoable')),
            );
          })) : h('p', { className: 'pagent-hint' }, tr('memory.noHistory')),
        ) : null,
      );
    }

    async function writeBotSettings(id, patch) {
      const response = await settingsRequest(IDENTITY_URL, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ ...(id === undefined ? {} : { id }), identity: patch }),
      });
      if (!response.ok || response.data?.ok !== true || !response.data.identity?.id) {
        throw new Error(response.data?.message ?? `HTTP ${response.status}`);
      }
      return response.data.identity;
    }

    function BotIcon({ icon, size = 16 }) {
      const paths = {
        settings: 'M4 7h16M4 12h16M4 17h16M9 5v4m6 1v4m-6 1v4',
        more: 'M5 12h.01M12 12h.01M19 12h.01',
        profile: 'M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 21v-2a5 5 0 0 1 5-5h6a5 5 0 0 1 5 5v2',
        agent: 'M10 6V3h4m-9 5h14v11H5zM2 11v5m20-5v5m-13-3h.01m6 0h.01',
        bell: 'M6 17h12l-2-3v-3a4 4 0 0 0-8 0v3zM10 20h4',
        persona: 'M5 4h14v16H5zM8 8h8m-8 4h8m-8 4h5',
        memory: 'M4 5h6a3 3 0 0 1 3 3v12a3 3 0 0 0-3-3H4zM20 5h-4a3 3 0 0 0-3 3v12a3 3 0 0 1 3-3h4z',
        back: 'm15 5-7 7 7 7',
        next: 'm9 5 7 7-7 7',
        close: 'm6 6 12 12M18 6 6 18',
        remove: 'M4 7h16M9 7V4h6v3m3 0-1 13H7L6 7m4 4v5m4-5v5',
      };
      return h('svg', { viewBox: '0 0 24 24', width: size, height: size, fill: 'none', stroke: 'currentColor',
        strokeWidth: icon === 'more' ? 3 : 1.7, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
        h('path', { d: paths[icon] }));
    }

    const SIDEBAR_OPTIONS_KEY = 'pagent-bot-sidebar-v1';
    const BOT_SORTS = ['configured', 'recent', 'name'];
    function botSidebarOptions(raw) {
      return { sort: BOT_SORTS.includes(raw?.sort) ? raw.sort : 'configured', unread: raw?.unread === true };
    }
    function visibleSidebarBots(identities, raw, byId) {
      const { sort, unread } = botSidebarOptions(raw);
      const rows = identities.filter((bot) => !unread || bot.unread > 0);
      const time = (bot) => byId?.[bot.latestSessionId]?.updatedAt ?? 0;
      if (sort === 'name') rows.sort((a, b) => a.name.localeCompare(b.name));
      if (sort === 'recent') rows.sort((a, b) => time(b) - time(a));
      return rows;
    }
    function readSidebarOptions() {
      try { return botSidebarOptions(JSON.parse(window.localStorage.getItem(SIDEBAR_OPTIONS_KEY))); }
      catch { return botSidebarOptions(); }
    }
    function BotSidebarOptions({ options, onChange, tr }) {
      const trigger = React.useRef(null);
      const panel = React.useRef(null);
      const id = React.useId();
      const [expanded, setExpanded] = React.useState(false);
      React.useEffect(() => {
        const node = panel.current;
        const onToggle = () => {
          const open = node.matches(':popover-open');
          setExpanded(open);
          if (open) node.querySelector('select')?.focus({ preventScroll: true });
        };
        node.addEventListener('toggle', onToggle);
        const dismiss = (event) => {
          if (typeof node.hidePopover === 'function' && node.matches(':popover-open') && !(event.target instanceof Node && node.contains(event.target))) node.hidePopover();
        };
        window.addEventListener('resize', dismiss);
        document.addEventListener('scroll', dismiss, true);
        return () => {
          node.removeEventListener('toggle', onToggle);
          window.removeEventListener('resize', dismiss);
          document.removeEventListener('scroll', dismiss, true);
        };
      }, []);
      function positionPopover() {
        const button = trigger.current;
        const node = panel.current;
        if (node.matches(':popover-open')) return;
        const bounds = button.getBoundingClientRect();
        const width = Math.min(224, window.innerWidth - 16);
        const left = Math.max(8, Math.min(window.innerWidth - width - 8, bounds.right - width));
        node.style.left = `${left}px`;
        node.style.width = `${width}px`;
        node.style.top = `${Math.min(bounds.bottom + 6, Math.max(8, window.innerHeight - 218))}px`;
      }
      return h(React.Fragment, null,
        h('button', { ref: trigger, type: 'button', className: 'pagent-identity-group', title: tr('bot.options'), 'aria-label': tr('bot.options'),
          popoverTarget: id, 'aria-expanded': expanded, 'aria-controls': id, 'data-filtered': options.unread || undefined, onClick: positionPopover }, h(BotIcon, { icon: 'settings', size: 15 })),
        h('div', { ref: panel, id, popover: 'auto', className: 'pagent-bot-popover', 'aria-label': tr('bot.options'),
          onKeyDown: (event) => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); panel.current?.hidePopover(); trigger.current?.focus(); } } },
          h('label', { className: 'pagent-field' }, h('span', { className: 'pagent-label' }, tr('bot.sort')),
            h('select', { className: 'pagent-input', value: options.sort, onChange: (event) => onChange({ sort: event.target.value }) },
              BOT_SORTS.map((sort) => h('option', { key: sort, value: sort }, tr(`bot.sort.${sort}`))))),
          h('label', { className: 'pagent-bot-filter-row' }, h('input', { type: 'checkbox', checked: options.unread, onChange: (event) => onChange({ unread: event.target.checked }) }), tr('bot.unreadOnly')),
          options.unread || options.sort !== 'configured' ? h('button', { type: 'button', className: 'pagent-button', onClick: () => {
            panel.current?.querySelector('select')?.focus({ preventScroll: true });
            onChange(botSidebarOptions());
          } }, tr('bot.resetOptions')) : null,
        ),
      );
    }

    /** Same editor from the sidebar or the manager; never changes the selected conversation. */
    function BotSettingsDialog({ identity, editable, onClose, tr, trigger }) {
      const creating = identity === null;
      const [section, setSection] = React.useState(creating ? 'profile' : 'root');
      const [base, setBase] = React.useState(() => botSettingsForm(identity));
      const [draft, setDraft] = React.useState(base);
      const memoryNotes = useMemoryNotes(identity?.id, section === 'memory');
      const [notice, setNotice] = React.useState(null);
      const [busy, setBusy] = React.useState(false);
      const [confirmLeave, setConfirmLeave] = React.useState(null);
      const [closing, setClosing] = React.useState(false);
      const [unconfirmed, setUnconfirmed] = React.useState(false);
      const [runtimeBase, setRuntimeBase] = React.useState(null);
      const [runtimeDraft, setRuntimeDraft] = React.useState(null);
      const [runtimeModels, setRuntimeModels] = React.useState([]);
      const [catalogStatus, setCatalogStatus] = React.useState('loading');
      const [runtimeLoadError, setRuntimeLoadError] = React.useState(null);
      const [runtimeReload, reloadRuntime] = React.useReducer((count) => count + 1, 0);
      const { state } = useStoreSnapshot();
      const dialog = React.useRef(null);
      const body = React.useRef(null);
      const cross = React.useRef(null);
      const leaveTimer = React.useRef(null);
      const previousSection = React.useRef(null);
      const saving = React.useRef(false);
      const pendingClose = React.useRef(false);
      const leaveButtons = React.useRef(null);
      const beforeConfirm = React.useRef(null);
      const lastEditorFocus = React.useRef(null);
      const runtimeSection = section === 'agent' || section === 'notifications';
      const patch = runtimeSection ? runtimeSettingsPatch(runtimeBase, runtimeDraft, section) : botSettingsPatch(base, draft, section);
      const memoryEditor = memoryNotes.editor;
      const memoryInput = section === 'memory' ? memoryWriteBody(identity?.id, memoryEditor) : null;
      const memoryEditing = section === 'memory' && ['index', 'topic'].includes(memoryEditor.page);
      const dirty = section === 'memory' ? memoryEditor.baseline !== null && memoryEditor.draft !== memoryEditor.baseline.text : Object.keys(patch).length > 0;
      const preview = { ...identity, ...draft };
      const liveIdentity = identityOf(state, identity?.id);
      const savedRun = runtimeBase ?? liveIdentity?.botRuntime ?? identity?.botRuntime;
      const selectedModel = runtimeModels.find((entry) => botModelKey(entry) === botModelKey(runtimeDraft?.model));
      const savedModel = runtimeModels.find((entry) => botModelKey(entry) === botModelKey(runtimeBase?.model));
      const title = creating ? tr('identity.newTitle') : tr('bot.settingsTitle');
      const sectionTitle = tr({ profile: 'bot.profile', persona: 'bot.persona', memory: 'memory.title', agent: 'bot.agent',
        notifications: 'bot.notifications', remove: 'identity.remove' }[section] ?? 'bot.settingsTitle');

      React.useEffect(() => {
        if (identity === null) return undefined;
        const request = new AbortController();
        setRuntimeLoadError(null);
        void requestJson(`${BOT_RUNTIME_URL}?identityId=${encodeURIComponent(identity.id)}`, { signal: AbortSignal.any([request.signal, AbortSignal.timeout(8000)]) })
          .then((response) => {
            if (request.signal.aborted) return;
            const saved = response.ok ? botRuntimeResponse(response.data) : null;
            if (saved === null) throw new Error(response.data?.message ?? `HTTP ${response.status}`);
            setRuntimeBase(saved);
            setRuntimeDraft(saved);
            setCatalogStatus(['partial', 'unavailable'].includes(response.data.catalogStatus) ? response.data.catalogStatus : 'ok');
            const models = Array.isArray(response.data.models) ? response.data.models.filter((entry) => typeof entry?.provider === 'string' && typeof entry?.model === 'string') : [];
            setRuntimeModels(models);
          }).catch((failure) => { if (!request.signal.aborted) setRuntimeLoadError(messageOf(failure)); });
        return () => request.abort();
      }, [identity?.id, runtimeReload]);

      React.useLayoutEffect(() => {
        const node = dialog.current;
        node.showModal();
        cross.current?.focus({ preventScroll: true });
        const previous = trigger;
        const owner = previous?.closest('.pagent-identity-block, .pagent-page-inner');
        return () => {
          if (leaveTimer.current !== null) clearTimeout(leaveTimer.current);
          if (node.open) node.close();
          const target = previous?.isConnected ? previous : owner?.querySelector('[data-bot-settings-fallback]');
          target?.focus({ preventScroll: true });
        };
      }, []);
      React.useLayoutEffect(() => {
        if (body.current === null) return;
        if (confirmLeave !== null) {
          leaveButtons.current?.focus({ preventScroll: true });
          return;
        }
        if (previousSection.current === section) return;
        const old = previousSection.current;
        previousSection.current = section;
        body.current.scrollTop = 0;
        if (section === 'root' && old !== null) {
          body.current.querySelector(`[data-bot-section="${old}"]`)?.focus({ preventScroll: true });
        } else if (section !== 'root') {
          body.current.querySelector(creating ? 'input' : '[data-bot-heading]')?.focus({ preventScroll: true });
        }
      }, [section, confirmLeave]);

      function close() {
        if (pendingClose.current) return;
        pendingClose.current = true;
        if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) { onClose(); return; }
        setClosing(true);
        leaveTimer.current = setTimeout(onClose, 150);
      }
      function leave(target) {
        setConfirmLeave(null);
        if (target === 'close') { close(); return; }
        if (typeof target === 'object') {
          setNotice(null);
          memoryNotes.navigate(target.page, target.topic);
          return;
        }
        setDraft(base);
        setRuntimeDraft(runtimeBase);
        setNotice(null);
        setSection('root');
      }
      function resumeEditing() {
        setConfirmLeave(null);
        const previous = beforeConfirm.current;
        (previous?.isConnected ? previous : cross.current)?.focus({ preventScroll: true });
      }
      function requestLeave(target) {
        if (saving.current || pendingClose.current) return;
        if (unconfirmed) target = 'close';
        if (confirmLeave !== null) resumeEditing();
        else if (dirty) {
          beforeConfirm.current = lastEditorFocus.current?.isConnected ? lastEditorFocus.current : document.activeElement;
          setConfirmLeave(target);
        } else leave(target);
      }
      function goBack() {
        if (section === 'memory' && memoryEditor.page === 'topic') requestLeave({ page: 'topics', topic: null });
        else requestLeave(creating ? 'close' : 'root');
      }
      function openSection(next) {
        if (next === 'memory') memoryNotes.navigate('index');
        setNotice(null);
        setSection(next);
      }
      function edit(key, value) {
        if (!unconfirmed) setNotice(null);
        setDraft((current) => ({ ...current, [key]: value }));
      }
      async function saveMemory(changeId) {
        if (saving.current || pendingClose.current || confirmLeave !== null || section !== 'memory') return;
        const undo = changeId !== undefined;
        const payload = undo ? { identityId: identity.id, action: 'undo', changeId } : memoryInput;
        if (!payload || memoryEditor.loading || memoryEditor.refreshNeeded ||
          (undo && (memoryEditor.page !== 'history' || !memoryEditor.snapshot?.history.some((item) => item?.id === changeId && item.undoable === true)))) return;
        saving.current = true;
        setBusy(true);
        setNotice(null);
        try {
          const response = await settingsRequest(MEMORY_NOTES_URL, {
            method: undo ? 'POST' : 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload),
          });
          if (response.data?.code === 'memory-committed') {
            setNotice({ tone: 'ok', text: tr('memory.committedRefreshing') });
            memoryNotes.refresh(true);
            return;
          }
          if (response.status === 409 && response.data?.code === 'memory-conflict') {
            setNotice({ tone: 'error', text: tr(undo ? 'memory.undoConflict' : 'memory.conflictRefreshing') });
            memoryNotes.refresh(true);
            return;
          }
          const snapshot = response.ok && memoryNotesResponse(response.data, undo ? null : memoryEditor.topic);
          if (response.ok && !snapshot) throw Object.assign(new Error('Settings request was not confirmed.'), { code: 'settings-unconfirmed' });
          if (!snapshot) throw new Error(response.data?.message ?? `HTTP ${response.status}`);
          memoryNotes.saved(snapshot);
          setNotice({ tone: 'ok', text: tr(undo ? 'memory.undone' : 'memory.saved') });
        } catch (error) {
          const uncertain = error?.code === 'settings-unconfirmed';
          if (uncertain) memoryNotes.refresh(true);
          setNotice({ tone: 'error', text: tr(uncertain ? 'memory.unconfirmed' : undo ? 'memory.undoFailed' : 'memory.saveFailed', { message: messageOf(error) }) });
        } finally {
          saving.current = false;
          setBusy(false);
        }
      }
      async function submit(event) {
        event?.preventDefault();
        if (saving.current || pendingClose.current || confirmLeave !== null || unconfirmed || section === 'root') return;
        if (section === 'memory') { await saveMemory(); return; }
        const removing = section === 'remove';
        if ((!editable && !runtimeSection) || (runtimeSection && (!dirty || runtimeBase === null)) ||
            (!runtimeSection && !removing && (!dirty || !draft.name.trim()))) return;
        saving.current = true;
        setBusy(true);
        setNotice(null);
        try {
          if (runtimeSection) {
            const response = await settingsRequest(BOT_RUNTIME_URL, { method: 'PUT', headers: { 'content-type': 'application/json' },
              body: JSON.stringify({ identityId: identity.id, patch }) });
            const saved = response.ok ? botRuntimeResponse(response.data) : null;
            if (saved === null) throw new Error(response.data?.message ?? `HTTP ${response.status}`);
            setRuntimeBase(saved);
            setRuntimeDraft(saved);
            setNotice({ text: tr('bot.runtimeSaved'), tone: 'ok' });
            void store.load(true);
          } else if (removing) {
            let failure = null;
            try {
              const response = await settingsRequest(REMOVE_URL, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: identity.id }) });
              if (!response.ok || response.data?.ok !== true) throw new Error(response.data?.message ?? `HTTP ${response.status}`);
            } catch (error) { failure = error; }
            const removed = await awaitRemovedIdentity(identity.id);
            if (!removed && failure !== null) throw failure;
            if (!removed) throw new Error(tr('bot.notRefreshed'));
            close();
          } else {
            const saved = await writeBotSettings(creating ? undefined : identity.id, creating ? draft : patch);
            const values = botSettingsForm(saved);
            setBase(values);
            setDraft(values);
            if (creating) close();
            else setNotice({ text: tr('identity.saved'), tone: 'ok' });
            // The config edit can remount the Host row; let the sidebar catch up without blocking the sheet.
            void awaitIdentity(saved.id, (entry) => Object.keys(creating ? values : patch).every((key) => entry[key] === values[key]));
          }
        } catch (error) {
          const uncertain = error?.code === 'settings-unconfirmed';
          if (uncertain) { setUnconfirmed(true); void store.load(true); }
          const key = uncertain ? 'bot.unconfirmed' : removing ? 'identity.removeFailed' : creating ? 'identity.createFailed' : 'identity.saveFailed';
          setNotice({ text: tr(key, { message: messageOf(error) }), tone: 'error' });
        } finally {
          saving.current = false;
          setBusy(false);
        }
      }
      const field = (key, maxLength, multiline = false) => h('label', { className: 'pagent-field' },
        h('span', { className: 'pagent-label' }, tr(`identity.${key}`)),
        h(multiline ? 'textarea' : 'input', { className: multiline ? 'pagent-textarea' : 'pagent-input', value: draft[key], maxLength,
          rows: multiline ? 6 : undefined, disabled: !editable || busy, required: key === 'name', onChange: (event) => edit(key, event.target.value) }),
        h('span', { className: 'pagent-hint' }, tr(`identity.${key}Hint`)));
      const row = (next, label, detail, icon) => h('button', { type: 'button', className: 'pagent-settings-row', 'data-bot-section': next, onClick: () => openSection(next) },
        h(BotIcon, { icon }), h('span', { className: 'pagent-settings-row-copy' }, h('strong', null, label), h('small', null, detail)), h(BotIcon, { icon: 'next', size: 14 }));
      const setRun = (change) => {
        if (!unconfirmed) setNotice(null);
        setRuntimeDraft((current) => change(current));
      };
      const switchRow = (label, detail, enabled, onToggle) => h('div', { className: 'pagent-runtime-row' },
        h('span', { className: 'pagent-settings-row-copy' }, h('strong', null, label), h('small', null, detail)),
        h('button', { type: 'button', role: 'switch', 'aria-checked': enabled, 'aria-label': label,
          className: 'pagent-runtime-switch', disabled: busy || unconfirmed, onClick: onToggle }, h('span', { 'aria-hidden': true })));
      const notificationCount = BOT_NOTICE_TYPES.filter((kind) => savedRun?.notifications?.[kind] === true).length;
      const agentSummary = savedRun?.paused ? tr('bot.paused') : (savedModel?.label ?? savedRun?.model?.model ?? tr('bot.inheritModel'));
      let content;
      if (section === 'root') content = h(React.Fragment, null,
        h('div', { className: 'pagent-settings-hero' }, h(Avatar, { identity: preview, size: 42 }),
          h('div', null, h('strong', null, preview.name), h('p', null, preview.role || tr('bot.profileHint')))),
        h('section', { className: 'pagent-settings-group' }, h('h3', null, tr('bot.runtimeGroup')),
          h('div', { className: 'pagent-settings-rows' },
            row('agent', tr('bot.agent'), agentSummary, 'agent'),
            row('profile', tr('bot.profile'), tr('bot.profileHint'), 'profile'),
          )),
        h('section', { className: 'pagent-settings-group' }, h('h3', null, tr('bot.identityGroup')),
          h('div', { className: 'pagent-settings-rows' },
            row('persona', tr('bot.persona'), tr('bot.personaHint'), 'persona'),
            row('memory', tr('memory.title'), tr('bot.memoryHint', { count: liveIdentity?.memory?.notes ?? identity?.memory?.notes ?? 0 }), 'memory'),
          )),
        h('section', { className: 'pagent-settings-group' }, h('h3', null, tr('bot.notifications')),
          h('div', { className: 'pagent-settings-rows' }, row('notifications', tr('bot.taskNotifications'), savedRun ? tr('bot.enabledCount', { count: notificationCount }) : tr('bot.noticeHint'), 'bell'))),
        editable ? h('div', { className: 'pagent-settings-rows pagent-settings-danger' }, row('remove', tr('identity.remove'), tr('identity.removeNote'), 'remove')) : null,
      );
      else if (section === 'profile') content = h(React.Fragment, null,
        h('div', { className: 'pagent-settings-hero' }, h(Avatar, { identity: preview, size: 42 }), h('strong', null, preview.name || tr('identity.newTitle'))),
        field('name', 64), field('role', 160), field('avatar', 16),
        h('div', { className: 'pagent-field' }, h('span', { className: 'pagent-label' }, tr('identity.accent')),
          h('div', { className: 'pagent-swatches' }, ACCENTS.map((accent) => h('button', { key: accent, type: 'button', className: 'pagent-swatch', style: { '--pagent-swatch': accent },
            'aria-label': accent, 'aria-pressed': draft.accent === accent, disabled: !editable || busy, onClick: () => edit('accent', accent) })))),
        creating ? null : h('div', { className: 'pagent-home-inline' }, h('span', { className: 'pagent-home-label' }, tr('identity.home')), h('span', { className: 'pagent-path', title: identity.home.path }, identity.home.path)));
      else if (runtimeSection && runtimeDraft === null) content = runtimeLoadError === null
        ? h('p', { className: 'pagent-hint', role: 'status' }, tr('bot.loadingRuntime'))
        : h('div', { className: 'pagent-error', role: 'alert' }, tr('error.load', { message: runtimeLoadError }), ' ',
            h('button', { type: 'button', className: 'pagent-button', onClick: reloadRuntime }, tr('retry')));
      else if (section === 'agent') {
        const chosen = botModelKey(runtimeDraft.model);
        const efforts = Array.isArray(selectedModel?.reasoningEfforts) ? selectedModel.reasoningEfforts.filter((value) => typeof value === 'string') : [];
        const effort = runtimeDraft.model?.reasoningEffort ?? '';
        const modelLabel = (model) => `${model.label || model.model} · ${model.provider}`;
        content = h(React.Fragment, null,
          h('div', { className: 'pagent-settings-rows' }, switchRow(tr('bot.acceptWork'), tr('bot.pauseHint'), !runtimeDraft.paused,
            () => setRun((current) => ({ ...current, paused: !current.paused })))),
          h('label', { className: 'pagent-field' }, h('span', { className: 'pagent-label' }, tr('bot.defaultModel')),
            h('select', { className: 'pagent-input', value: chosen, disabled: busy || unconfirmed, onChange: (event) => {
              const model = runtimeModels.find((entry) => botModelKey(entry) === event.target.value);
              setRun((current) => ({ ...current, model: model ? { provider: model.provider, model: model.model } : null }));
            } }, h('option', { value: '' }, tr('bot.inheritModel')),
              chosen && !selectedModel ? h('option', { value: chosen, disabled: true }, tr('bot.modelUnavailable', { model: modelLabel(runtimeDraft.model) })) : null,
              runtimeModels.map((entry) => h('option', { value: botModelKey(entry), key: botModelKey(entry) }, modelLabel(entry)))),
            h('span', { className: 'pagent-hint' }, tr('bot.modelHint'))),
          h('label', { className: 'pagent-field' }, h('span', { className: 'pagent-label' }, tr('bot.effort')),
            h('select', { className: 'pagent-input', value: effort, disabled: busy || unconfirmed || efforts.length === 0, onChange: (event) => {
              const reasoningEffort = event.target.value;
              setRun((current) => ({ ...current, model: { provider: current.model.provider, model: current.model.model, ...(reasoningEffort ? { reasoningEffort } : {}) } }));
            } }, h('option', { value: '' }, tr('bot.inheritEffort')),
              effort && !efforts.includes(effort) ? h('option', { value: effort, disabled: true }, effort) : null,
              efforts.map((value) => h('option', { key: value, value }, value))),
            efforts.length ? null : h('span', { className: 'pagent-hint' }, tr('bot.effortHint'))),
          catalogStatus === 'unavailable' || catalogStatus === 'partial'
            ? h('div', { className: 'pagent-runtime-warning', role: 'status' },
                h('span', null, tr(catalogStatus === 'partial' ? 'bot.partialCatalog' : 'bot.catalogOffline')),
                h('button', { type: 'button', className: 'pagent-button', disabled: busy || unconfirmed || dirty, onClick: reloadRuntime }, tr('retry')))
            : runtimeModels.length ? null : h('p', { className: 'pagent-hint' }, tr('bot.emptyCatalog')),
        );
      }
      else if (section === 'notifications') {
        const rows = BOT_NOTICE_TYPES.map((kind) => {
          const flip = () => setRun((current) => ({ ...current, notifications: { ...current.notifications, [kind]: !current.notifications[kind] } }));
          return h('div', { key: kind, className: 'pagent-runtime-switch-wrap' },
            switchRow(tr(`bot.notice.${kind}`), tr(`bot.notice.${kind}.hint`), runtimeDraft.notifications[kind], flip));
        });
        content = h(React.Fragment, null, h('p', { className: 'pagent-hint' }, tr('bot.noticeHint')),
          h('div', { className: 'pagent-settings-rows' }, rows));
      }
      else if (section === 'persona') content = h(React.Fragment, null, field('userName', 80), field('persona', 6000, true));
      else if (section === 'memory') content = h(MemoryNotesPane, { notes: memoryNotes, tr, busy,
        onNavigate: (page, topic = null) => requestLeave({ page, topic }), onUndo: (changeId) => void saveMemory(changeId), onEdit: () => setNotice(null) });
      else content = h(React.Fragment, null,
        h('p', { className: 'pagent-remove-title' }, tr('identity.removeTitle', { name: identity.name })),
        h('p', { className: 'pagent-hint' }, tr('identity.removeText')), h('p', { className: 'pagent-hint' }, tr('identity.removeNote')));

      const cannotSubmit = busy || closing || unconfirmed || (section === 'memory' ? memoryInput === null :
        runtimeSection ? runtimeBase === null || !dirty : !editable || (section !== 'remove' && (!dirty || !draft.name.trim())));
      const buttonKey = section === 'remove' ? (busy ? 'identity.removing' : 'identity.removeConfirm') :
        section === 'memory' ? (busy ? 'memory.saving' : 'memory.save') : creating ? (busy ? 'identity.creating' : 'identity.create') : busy ? 'identity.saving' : 'identity.save';
      return h('dialog', { ref: dialog, className: 'pagent-settings-dialog', 'aria-label': title, 'data-closing': closing || undefined,
        onCancel: (event) => { event.preventDefault(); requestLeave('close'); },
        onClick: (event) => { if (event.target === event.currentTarget) requestLeave('close'); } },
        h('form', { className: 'pagent-settings-frame', onSubmit: submit, 'aria-busy': busy || undefined },
          h('header', { className: 'pagent-settings-head' },
            section !== 'root' && !creating ? h('button', { type: 'button', className: 'pagent-settings-icon', disabled: busy, title: tr('bot.back'), 'aria-label': tr('bot.back'), onClick: goBack }, h(BotIcon, { icon: 'back' })) : null,
            h('div', { className: 'pagent-settings-heading' }, h('h2', null, title), !creating ? h('span', null, base.name) : null),
            h('button', { ref: cross, type: 'button', className: 'pagent-settings-icon', disabled: busy, title: tr('bot.close'), 'aria-label': tr('bot.close'), onClick: () => requestLeave('close') }, h(BotIcon, { icon: 'close' })),
          ),
          h('div', { ref: body, className: 'pagent-settings-scroll', onFocus: (event) => {
            if (event.target.matches('input, textarea, select')) lastEditorFocus.current = event.target;
          } },
            h('section', { key: section, className: 'pagent-settings-screen', 'data-direction': section === 'root' ? 'back' : 'forward' },
              section === 'root' || creating ? null : h('h3', { 'data-bot-heading': true, tabIndex: -1 }, sectionTitle), content,
              !editable && !runtimeSection && section !== 'memory' ? h('p', { className: 'pagent-hint' }, tr('identity.notEditable')) : null,
            ),
          ),
          confirmLeave !== null ? h('footer', { className: 'pagent-settings-foot' },
            h('p', { role: 'status' }, tr('bot.unsaved')),
            h('button', { ref: leaveButtons, className: 'pagent-button', type: 'button', onClick: resumeEditing }, tr('bot.keep')),
            h('button', { className: 'pagent-button pagent-button-danger', type: 'button', onClick: () => leave(confirmLeave) }, tr('bot.discard')),
          ) : section === 'root' ? null : h('footer', { className: 'pagent-settings-foot' },
            notice === null ? h('span', null) : h('p', { role: notice.tone === 'error' ? 'alert' : 'status', className: 'pagent-message', 'data-tone': notice.tone }, notice.text),
            h('button', { className: 'pagent-button', type: 'button', disabled: busy, onClick: goBack }, tr(creating ? 'identity.createCancel' : 'bot.back')),
            section === 'memory' && !memoryEditing ? null : h('button', { className: `pagent-button ${section === 'remove' ? 'pagent-button-danger' : 'pagent-button-primary'}`, type: 'submit', disabled: cannotSubmit }, tr(buttonKey)),
          ),
        ),
      );
    }

    function makeIdentityPage(ctx) {
      return function IdentityPage(props) {
        const tr = translatorOf(props);
        const { state, error } = useStoreSnapshot();
        const [target, setTarget] = React.useState(null);
        const [openError, setOpenError] = React.useState(null);
        const [opening, setOpening] = React.useState(null);
        const editable = state?.editable === true;
        const identities = state?.identities ?? [];
        const openSettings = (identity, event) => setTarget({ identity, trigger: event.currentTarget });
        async function talk(identity) {
          setOpening(identity.id);
          setOpenError(null);
          try { await openIdentity(ctx, identity.id); }
          catch (failure) { setOpenError(tr('identity.openFailed', { message: messageOf(failure) })); }
          finally { setOpening(null); }
        }
        return h('div', { className: 'pagent-page' }, h('div', { className: 'pagent-page-inner' },
          h('header', { className: 'pagent-page-head' },
            h('div', null, h('h1', { className: 'pagent-page-title', tabIndex: -1, 'data-bot-settings-fallback': true }, tr('page.title')), h('p', { className: 'pagent-page-desc' }, tr('page.description'))),
            h('div', { className: 'pagent-work-actions' },
              h('button', { type: 'button', className: 'pagent-button', onClick: () => ctx.get('layout')?.selectPanel(WORK_PANEL_ID) }, tr('work.title')),
              h('button', { type: 'button', className: 'pagent-button pagent-button-primary', disabled: !editable, onClick: (event) => openSettings(null, event) }, tr('identities.add')))),
          openError === null ? null : h('p', { className: 'pagent-error', role: 'alert' }, openError),
          state === null ? (error === null ? h('p', { role: 'status' }, tr('loading')) : h('div', { className: 'pagent-error', role: 'alert' },
            tr('error.load', { message: error }), ' ', h('button', { type: 'button', className: 'pagent-button', onClick: () => void store.load(true) }, tr('retry')))) :
            identities.length === 0 ? h('p', { className: 'pagent-hint' }, tr('identities.empty')) :
            h('ul', { className: 'pagent-list' }, identities.map((identity) => h('li', { className: 'pagent-card pagent-bot-manager-row', key: identity.id },
              h(Avatar, { identity, size: 32 }), h('div', { className: 'pagent-settings-row-copy' }, h('strong', null, identity.name), h('small', null, identity.role)),
              h('button', { type: 'button', className: 'pagent-button', disabled: opening !== null, onClick: () => void talk(identity) },
                opening === identity.id ? tr('identity.talkStarting') : tr('bot.chat')),
              h('button', { type: 'button', className: 'pagent-button', 'aria-haspopup': 'dialog', 'aria-label': tr('bot.settingsFor', { name: identity.name }), onClick: (event) => openSettings(identity, event) }, tr('bot.settingsTitle'))))),
          target === null ? null : h(BotSettingsDialog, { identity: target.identity, trigger: target.trigger, editable, tr, onClose: () => setTarget(null) }),
        ));
      };
    }

    /**
     * Render the section glyph for the identity header row.
     * @param props.size - square edge in pixels.
     */
    function IdentitySectionIcon(props) {
      const size = props.size ?? 18;
      return h(
        'svg',
        {
          viewBox: '0 0 24 24',
          width: size,
          height: size,
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: 1.7,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
          'aria-hidden': true,
        },
        h('circle', { cx: 9, cy: 8, r: 3.1 }),
        h('path', { d: 'M3.6 19c0-3 2.4-5 5.4-5s5.4 2 5.4 5' }),
        h('path', { d: 'M16.2 5.6a3.1 3.1 0 0 1 0 5.9' }),
        h('path', { d: 'M17.4 14.2c2 .6 3.4 2.3 3.4 4.8' }),
      );
    }

    /**
     * Reload state until one identity id disappears (the Host plugin restarts
     * after removing the identity from configuration).
     * @param identityId - removed identity id.
     * @returns whether the updated identity list confirmed removal.
     */
    async function awaitRemovedIdentity(identityId) {
      const deadline = Date.now() + 3500;
      do {
        await store.load(true);
        const state = store.snapshot().state;
        if (state !== null && !state.identities.some((identity) => identity.id === identityId)) {
          return true;
        }
        await new Promise((resolve) => setTimeout(resolve, 200));
      } while (Date.now() < deadline);
      return false;
    }

    /**
     * Render one modal dialog over the app. The mask closes on click; Escape
     * closes; content is a normal themed card.
     * @param props.onClose - dismiss handler.
     * @param props.label - accessible dialog name.
     * @param props.children - dialog content.
     */
    function Modal(props) {
      React.useEffect(() => {
        const onKey = (event) => {
          if (event.key === 'Escape') props.onClose();
        };
        document.addEventListener('keydown', onKey);
        return () => document.removeEventListener('keydown', onKey);
      }, [props.onClose]);
      return ReactDOM.createPortal(
        h(
          'div',
          {
            className: 'pagent-dialog-mask',
            role: 'presentation',
            onMouseDown: (event) => {
              if (event.target === event.currentTarget) props.onClose();
            },
          },
          h(
            'div',
            { className: 'pagent-dialog', role: 'dialog', 'aria-modal': 'true', 'aria-label': props.label },
            props.children,
          ),
        ),
        document.body,
      );
    }

    /**
     * Choose the participants of a new group conversation.
     * @param props - identities, selection, name, busy/error, handlers, translator.
     */
    function GroupPickerDialog(props) {
      const selectedIdentities = props.identities.filter((identity) => props.selected.includes(identity.id));
      const members = selectedIdentities.map((identity) => identity.name).join(' + ');
      return h(
        Modal,
        { onClose: props.onClose, label: props.tr('groups.pickTitle') },
        h(
          'div',
          { className: 'pagent-dialog-head' },
          h('h2', { className: 'pagent-dialog-title' }, props.tr('groups.pickTitle')),
          h('p', { className: 'pagent-dialog-text' }, props.tr('groups.pickHint')),
        ),
        h(
          'div',
          { className: 'pagent-group-options' },
          props.identities.map((identity) =>
            h(
              'label',
              {
                key: identity.id,
                className: 'pagent-group-option',
                'data-selected': props.selected.includes(identity.id) ? 'true' : 'false',
              },
              h('input', {
                type: 'checkbox',
                checked: props.selected.includes(identity.id),
                onChange: () => props.onToggle(identity.id),
              }),
              h(Avatar, { identity, size: 24 }),
              h(
                'span',
                { className: 'pagent-group-option-copy' },
                h('span', { className: 'pagent-group-option-name' }, identity.name),
                h('span', { className: 'pagent-group-option-role' }, identity.role === '' ? props.tr('identity.editTitle') : identity.role),
              ),
            ),
          ),
        ),
        h(
          'label',
          { className: 'pagent-dialog-field' },
          h('span', { className: 'pagent-label' }, props.tr('groups.name')),
          h('input', {
            className: 'pagent-input',
            value: props.name,
            placeholder: members === '' ? props.tr('groups.namePlaceholder') : members,
            maxLength: 120,
            onChange: (event) => props.onNameChange(event.target.value),
          }),
        ),
        props.error === null ? null : h('p', { className: 'pagent-message', 'data-tone': 'error', role: 'alert' }, props.error),
        h(
          'div',
          { className: 'pagent-dialog-actions' },
          h('button', { type: 'button', className: 'pagent-button', onClick: props.onClose, disabled: props.busy }, props.tr('groups.cancel')),
          h(
            'button',
            {
              type: 'button',
              className: 'pagent-button pagent-button-primary',
              onClick: props.onStart,
              disabled: props.busy || selectedIdentities.length < 2,
            },
            props.busy ? props.tr('groups.starting') : props.tr('groups.start'),
          ),
        ),
      );
    }

    /**
     * Confirm closing one group and archiving its conversation.
     * @param props - group, busy/error, handlers, translator.
     */
    function CloseGroupDialog(props) {
      return h(
        Modal,
        { onClose: props.onClose, label: props.tr('groups.closeTitle', { name: props.group.name }) },
        h(
          'div',
          { className: 'pagent-dialog-head' },
          h('h2', { className: 'pagent-dialog-title' }, props.tr('groups.closeTitle', { name: props.group.name })),
          h('p', { className: 'pagent-dialog-text' }, props.tr('groups.closeText')),
        ),
        props.error === null ? null : h('p', { className: 'pagent-message', 'data-tone': 'error', role: 'alert' }, props.error),
        h(
          'div',
          { className: 'pagent-dialog-actions' },
          h('button', { type: 'button', className: 'pagent-button', onClick: props.onClose, disabled: props.busy }, props.tr('groups.cancel')),
          h(
            'button',
            {
              type: 'button',
              className: 'pagent-button pagent-button-danger',
              onClick: props.onConfirm,
              disabled: props.busy,
            },
            props.busy ? props.tr('groups.closing') : props.tr('groups.closeConfirm'),
          ),
        ),
      );
    }

    /**
     * Rename one group.
     * @param props.group - group row.
     * @param props.value - draft name.
     * @param props.onChange - draft handler.
     * @param props.busy / props.error - save state.
     * @param props.onClose / props.onSave - handlers.
     * @param props.tr - translator.
     */
    function RenameGroupDialog(props) {
      return h(
        Modal,
        { onClose: props.onClose, label: props.tr('groups.renameTitle', { name: props.group.name }) },
        h(
          'div',
          { className: 'pagent-dialog-head' },
          h('h2', { className: 'pagent-dialog-title' }, props.tr('groups.renameTitle', { name: props.group.name })),
        ),
        h(
          'label',
          { className: 'pagent-dialog-field' },
          h('span', { className: 'pagent-label' }, props.tr('groups.renameLabel')),
          h('input', {
            className: 'pagent-input',
            value: props.value,
            maxLength: 120,
            autoFocus: true,
            onChange: (event) => props.onChange(event.target.value),
            onKeyDown: (event) => {
              if (event.key === 'Enter') props.onSave();
            },
          }),
        ),
        props.error === null ? null : h('p', { className: 'pagent-message', 'data-tone': 'error', role: 'alert' }, props.error),
        h(
          'div',
          { className: 'pagent-dialog-actions' },
          h('button', { type: 'button', className: 'pagent-button', onClick: props.onClose, disabled: props.busy }, props.tr('groups.cancel')),
          h(
            'button',
            {
              type: 'button',
              className: 'pagent-button pagent-button-primary',
              onClick: props.onSave,
              disabled: props.busy || props.value.trim() === '',
            },
            props.busy ? props.tr('groups.renaming') : props.tr('groups.renameSave'),
          ),
        ),
      );
    }

    /**
     * List an identity's earlier conversations and reopen one read-only in the
     * normal Chat view. Opening does not change any model context.
     * @param props.identity - identity whose sessions are listed.
     * @param props.sessions - non-blank non-group Session summaries, newest first.
     * @param props.onOpen / props.onClose - handlers.
     * @param props.tr - translator.
     */
    function HistoryDialog(props) {
      return h(
        Modal,
        { onClose: props.onClose, label: props.tr('history.title', { name: props.identity.name }) },
        h(
          'div',
          { className: 'pagent-dialog-head' },
          h('h2', { className: 'pagent-dialog-title' }, props.tr('history.title', { name: props.identity.name })),
        ),
        props.sessions.length === 0
          ? h('p', { className: 'pagent-dialog-text' }, props.tr('history.empty'))
          : h(
              'div',
              { className: 'pagent-history-list' },
              props.sessions.map((session) => {
                const at = typeof session.updatedAt === 'number' ? new Date(session.updatedAt) : null;
                return h(
                  'button',
                  {
                    key: session.id,
                    type: 'button',
                    className: 'pagent-history-item',
                    onClick: () => props.onOpen(session.id),
                  },
                  h('span', { className: 'pagent-history-title' }, session.displayTitle ?? session.title ?? session.id),
                  h('span', { className: 'pagent-history-time' }, at === null ? '' : at.toLocaleString()),
                );
              }),
            ),
        h(
          'div',
          { className: 'pagent-dialog-actions' },
          h('button', { type: 'button', className: 'pagent-button', onClick: props.onClose }, props.tr('history.close')),
        ),
      );
    }

    /**
     * Build the panellist icon for one identity row.
     * @param identity - identity record.
     * @returns the icon component.
     */
    function makeIdentityIcon(identity) {
      return function IdentityIcon(props) {
        return h(Avatar, { identity, size: props.size ?? 18 });
      };
    }

    /**
     * Build the main-panel opener behind one identity row. Selecting the row
     * opens this tiny panel; it asks the Host for the identity's newest
     * conversation and immediately returns the main area to the Conversation.
     * @param ctx - client plugin context.
     * @param identityId - identity to open.
     * @returns the opener component.
     */
    function makeIdentityOpener(ctx, identityId) {
      return function IdentityOpener() {
        React.useEffect(() => {
          void openIdentity(ctx, identityId)
            .catch((error) => {
              console.warn('personal-agent: could not open the identity:', messageOf(error));
            })
            .finally(() => {
              const layout = ctx.get('layout');
              if (layout !== undefined) layout.selectPanel(null);
            });
        }, []);
        return h('div', { className: 'pagent-opener', 'aria-hidden': true });
      };
    }

    /**
     * Current Session/identity focus reported by the composer status component.
     * The auto-switch poll reads it and only switches while an identity
     * conversation is on screen.
     */
    const conversationFocus = { identityId: null, sessionId: null, historySessionId: null };

    /** Follow the exact prepared target. Archive only on a later pass when it is open. */
    async function followFreshConversation({ identity, source, fromHistory, stillViewing, sessions, workspaces, ui, acknowledge }) {
      const fresh = identity?.freshSessionId;
      if (typeof fresh !== 'string' || !stillViewing()) return false;
      const resetFrom = identity.freshResetFrom;
      if (fresh === source) {
        const current = sessions.binding(fresh)?.session.getSnapshot();
        if (typeof resetFrom !== 'string' || current?.openState !== 'open') return false;
        await acknowledge(identity.id, fresh);
        return true;
      }
      if (typeof resetFrom === 'string' ? resetFrom !== source : fromHistory) return false;
      if (sessions.list.getSnapshot().byId[fresh] === undefined) await sessions.refresh();
      if (!stillViewing()) return false;
      const summary = sessions.list.getSnapshot().byId[fresh];
      const workspace = workspaces.list.getSnapshot();
      if (summary === undefined || summary.origin === 'subagent' || summary.parentSessionId !== undefined ||
          workspace.archivedSessionIds.includes(fresh) ||
          !workspace.items.some((item) => item.workspaceId === identity.home.workspaceId && item.sessionIds.includes(fresh))) return false;
      return sessions.using(fresh, { source: 'controllerOperation', signal: AbortSignal.timeout(5000) }, (reference) => {
        if (reference.binding.session.getSnapshot().openState !== 'open' || !stillViewing()) return false;
        ui.openSession(fresh);
        return true;
      });
    }

    /**
     * Subscribe to one client observable snapshot.
     * @param source - observable with getSnapshot/subscribe, or undefined.
     * @returns its current snapshot.
     */
    function useObservable(source) {
      const subscribe = React.useCallback(
        (onChange) => {
          if (typeof source?.subscribe !== 'function') return () => {};
          return source.subscribe(onChange);
        },
        [source],
      );
      const read = React.useCallback(() => source?.getSnapshot?.() ?? null, [source]);
      return React.useSyncExternalStore(subscribe, read, read);
    }

    /**
     * Render the identity module mounted directly above the shipped Workspace
     * browser. Rows open an identity conversation immediately; the header's
     * manage action opens the manager page.
     * @param props.ctx - client plugin context.
     */
    function IdentityModule(props) {
      const ctx = props.ctx;
      const { state, activeId, activeGroupId } = useStoreSnapshot();
      const [busy, setBusy] = React.useState(null);
      const [failure, setFailure] = React.useState(null);
      const [groupBusy, setGroupBusy] = React.useState(false);
      const [groupError, setGroupError] = React.useState(null);
      const [groupPicker, setGroupPicker] = React.useState(false);
      const [groupSelected, setGroupSelected] = React.useState([]);
      const [groupName, setGroupName] = React.useState('');
      const [pendingDelete, setPendingDelete] = React.useState(null);
      const [deleteBusy, setDeleteBusy] = React.useState(false);
      const [deleteError, setDeleteError] = React.useState(null);
      const [renamingGroup, setRenamingGroup] = React.useState(null);
      const [renameValue, setRenameValue] = React.useState('');
      const [renameBusy, setRenameBusy] = React.useState(false);
      const [renameError, setRenameError] = React.useState(null);
      const translate = ctx.locale.bind(NS);
      const tr = (key, vars) => interpolate(translate(key), vars);
      const identities = state?.identities ?? [];
      const groups = state?.groups ?? [];
      const activeGroupVisible = groups.some((group) => group.mode === 'multi' && group.id === activeGroupId);
      const [historyIdentity, setHistoryIdentity] = React.useState(null);
      const [historySessions, setHistorySessions] = React.useState([]);
      const [sidebarOptions, setSidebarOptions] = React.useState(readSidebarOptions);
      const [botSettings, setBotSettings] = React.useState(null);
      const sessionSource = ctx.get('sessions');
      const workspaceSource = ctx.get('workspaces');
      const sessionList = useObservable(sessionSource?.list);
      const workspaceList = useObservable(workspaceSource?.list);
      const thinking = useThinkingVisible();
      const visibleBots = visibleSidebarBots(identities, sidebarOptions, sessionList?.byId);
      const updateSidebarOptions = (patch) => {
        const next = botSidebarOptions({ ...sidebarOptions, ...patch });
        setSidebarOptions(next);
        try { window.localStorage.setItem(SIDEBAR_OPTIONS_KEY, JSON.stringify(next)); } catch { /* Keeps the current view. */ }
      };

      React.useEffect(() => {
        const timer = setInterval(() => {
          if (typeof document === 'undefined' || document.visibilityState === 'visible') void store.load();
        }, 2000);
        return () => clearInterval(timer);
      }, []);

      React.useEffect(() => {
        if (activeGroupId === null) return undefined;
        let cancelled = false;
        const mark = async () => {
          if (cancelled) return;
          await requestJson(READ_URL, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ groupId: activeGroupId }),
          }).catch(() => undefined);
          if (!cancelled) await store.load(true).catch(() => undefined);
        };
        void mark();
        const timer = setInterval(() => void mark(), 2000);
        return () => {
          cancelled = true;
          clearInterval(timer);
        };
      }, [activeGroupId]);

      const manage = () => {
        const layout = ctx.get('layout');
        if (layout !== undefined) layout.selectPanel(PANEL_ID);
      };

      const openGroupPicker = () => {
        if (identities.length < 2) return;
        setGroupSelected(identities.map((identity) => identity.id));
        setGroupName('');
        setGroupError(null);
        setGroupPicker(true);
      };

      const toggleGroupIdentity = (identityId) => {
        setGroupSelected((current) =>
          current.includes(identityId) ? current.filter((id) => id !== identityId) : [...current, identityId],
        );
      };

      const startGroup = async () => {
        const selected = identities.filter((identity) => groupSelected.includes(identity.id));
        if (selected.length < 2 || groupBusy) {
          setGroupError(tr('groups.needTwo'));
          return;
        }
        setGroupBusy(true);
        setGroupError(null);
        try {
          const result = await requestJson(GROUP_URL, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
              participantIds: selected.map((identity) => identity.id),
              name: groupName.trim() === '' ? selected.map((identity) => identity.name).join(' + ') : groupName.trim(),
            }),
          });
          if (!result.ok || result.data?.ok !== true) {
            throw new Error(result.data?.message ?? `HTTP ${result.status}`);
          }
          setGroupPicker(false);
          await store.load(true);
          if (typeof result.data.groupId === 'string') {
            store.setActiveGroup(result.data.groupId);
            const layout = ctx.get('layout');
            if (layout !== undefined) layout.selectPanel(GROUP_PANEL_ID);
          } else if (typeof result.data.sessionId === 'string') {
            const ui = ctx.get('uiWorkspace');
            if (ui !== undefined) ui.openSession(result.data.sessionId);
          }
        } catch (error) {
          setGroupError(messageOf(error));
        } finally {
          setGroupBusy(false);
        }
      };

      const closeGroup = async () => {
        if (pendingDelete === null) return;
        const group = pendingDelete;
        setDeleteBusy(true);
        setDeleteError(null);
        try {
          const result = await requestJson(GROUP_REMOVE_URL, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ groupId: group.id ?? group.sessionId }),
          });
          if (!result.ok || result.data?.ok !== true) {
            throw new Error(result.data?.message ?? `HTTP ${result.status}`);
          }
          setPendingDelete(null);
          await store.load(true);
          const nextIdentity = Array.isArray(group.participants)
            ? group.participants[0]?.id
            : typeof group.host?.id === 'string'
              ? group.host.id
              : undefined;
          if (typeof nextIdentity === 'string') {
            try {
              await openIdentity(ctx, nextIdentity);
            } catch {
              // The identity may have been removed with the group.
            }
          } else {
            store.setActiveGroup(null);
          }
        } catch (error) {
          setDeleteError(tr('groups.closeFailed', { message: messageOf(error) }));
        } finally {
          setDeleteBusy(false);
        }
      };

      const openGroup = (group) => {
        if (group.mode === 'multi' && typeof group.id === 'string') {
          store.setActiveGroup(group.id);
          const layout = ctx.get('layout');
          if (layout !== undefined) layout.selectPanel(GROUP_PANEL_ID);
          return;
        }
        store.setActiveGroup(null);
        const ui = ctx.get('uiWorkspace');
        if (ui !== undefined) ui.openSession(group.sessionId);
      };

      const saveGroupRename = async () => {
        if (renamingGroup === null) return;
        const value = renameValue.trim();
        if (value === '') return;
        setRenameBusy(true);
        setRenameError(null);
        try {
          await renameGroup(ctx, renamingGroup.id ?? renamingGroup.sessionId, value);
          setRenamingGroup(null);
        } catch (error) {
          setRenameError(tr('groups.renameFailed', { message: messageOf(error) }));
        } finally {
          setRenameBusy(false);
        }
      };

      const openHistory = (identity) => {
        const workspace = workspaceList?.items?.find((item) => item.workspaceId === identity.home.workspaceId);
        const groupIds = new Set(groups.map((group) => group.id ?? group.sessionId));
        const archived = new Set(workspaceList?.archivedSessionIds ?? []);
        const sessions = (workspace?.sessionIds ?? [])
          .map((id) => sessionList?.byId?.[id])
          .filter(
            (session) =>
              session !== undefined &&
              session.blank !== true &&
              !groupIds.has(session.id) &&
              !isWorkSession(session.id) &&
              !archived.has(session.id) &&
              session.id !== conversationFocus.sessionId,
          )
          .sort((left, right) => (right.updatedAt ?? 0) - (left.updatedAt ?? 0));
        setHistoryIdentity(identity);
        setHistorySessions(sessions);
      };

      const openHistorySession = (sessionId) => {
        conversationFocus.historySessionId = sessionId;
        const ui = ctx.get('uiWorkspace');
        if (ui !== undefined) ui.openSession(sessionId);
        setHistoryIdentity(null);
      };

      const open = async (identityId) => {
        setBusy(identityId);
        setFailure(null);
        try {
          await requestJson(READ_URL, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ identityId }),
          }).catch(() => undefined);
          await store.load(true).catch(() => undefined);
          await openIdentity(ctx, identityId);
        } catch (error) {
          setFailure(messageOf(error));
        } finally {
          setBusy(null);
        }
      };

      return h(
        'div',
        { className: 'pagent-identity-block' },
        h(
          'div',
          { className: 'pagent-identity-head' },
          h('span', { className: 'pagent-identity-title' }, tr('identities.title')),
          h(
            'div',
            { className: 'pagent-identity-head-actions' },
            h(BotSidebarOptions, { options: sidebarOptions, onChange: updateSidebarOptions, tr }),
            h('button', {
              type: 'button', className: 'pagent-identity-group',
              title: tr('work.title'), 'aria-label': tr('work.title'), 'data-open-bot-work': true,
              onClick: () => ctx.get('layout')?.selectPanel(WORK_PANEL_ID),
            }, h('svg', { viewBox: '0 0 24 24', width: 15, height: 15, fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, 'aria-hidden': true },
              h('rect', { x: 3, y: 7, width: 18, height: 13, rx: 2 }),
              h('path', { d: 'M8 7V5a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2M3 12h18m-10 1h2' }),
            )),
            h(
              'button',
              {
                type: 'button',
                className: 'pagent-identity-thinking',
                title: thinking ? tr('thinking.hide') : tr('thinking.show'),
                'aria-label': thinking ? tr('thinking.hide') : tr('thinking.show'),
                'aria-pressed': thinking ? 'true' : 'false',
                'data-hidden': thinking ? 'false' : 'true',
                onClick: () => setThinkingVisible(!thinking),
              },
              thinking ? '◉' : '◎',
            ),
            h(
              'button',
              {
                type: 'button',
                className: 'pagent-identity-group',
                title: identities.length < 2 ? tr('groups.needTwo') : tr('groups.create'),
                'aria-label': tr('groups.create'),
                disabled: identities.length < 2 || groupBusy,
                onClick: () => openGroupPicker(),
              },
              h(IdentitySectionIcon, { size: 15 }),
            ),
            h(
              'button',
              {
                type: 'button',
                className: 'pagent-identity-manage',
                'data-bot-settings-fallback': true,
                title: tr('identities.manage'),
                'aria-label': tr('identities.manage'),
                onClick: manage,
              },
              '＋',
            ),
          ),
        ),
        identities.length === 0
          ? h('p', { className: 'pagent-identity-empty' }, tr('identities.empty'))
          : visibleBots.length === 0
            ? h('div', { className: 'pagent-bot-filter-empty' }, h('p', { className: 'pagent-identity-empty' }, tr('bot.noUnread')),
                h('button', { type: 'button', className: 'pagent-button', onClick: () => updateSidebarOptions({ unread: false }) }, tr('bot.showAll')))
          : h(
              'div',
              { className: 'pagent-identity-rows' },
              visibleBots.map((identity) =>
                h(
                  'div',
                  { key: identity.id, className: 'pagent-identity-row-wrap' },
                  h(
                    'button',
                    {
                      type: 'button',
                      className: 'pagent-identity-row',
                      'data-active': activeGroupVisible ? 'false' : identity.id === activeId ? 'true' : 'false',
                      'aria-current': activeGroupVisible ? undefined : identity.id === activeId ? 'true' : undefined,
                      disabled: busy !== null,
                      title: identity.role === '' ? identity.name : `${identity.name} — ${identity.role}`,
                      onClick: () => void open(identity.id),
                    },
                    h(Avatar, { identity, size: 20 }),
                    h(
                      'span',
                      { className: 'pagent-identity-copy' },
                      h(
                        'span',
                        { className: 'pagent-identity-name-row' },
                        h('span', { className: 'pagent-identity-name' }, identity.name),
                        identity.botRuntime?.paused ? h('span', { className: 'pagent-bot-paused' }, tr('bot.paused')) : null,
                        (identity.unread ?? 0) > 0
                          ? h(
                              'span',
                              {
                                className: 'pagent-unread',
                                title: tr('unread.title', { count: identity.unread }),
                                'aria-label': tr('unread.title', { count: identity.unread }),
                              },
                              identity.unread > 99 ? '99+' : identity.unread,
                            )
                          : null,
                      ),
                      h('span', { className: 'pagent-identity-role' }, identity.role === '' ? tr('identity.editTitle') : identity.role),
                    ),
                    busy === identity.id ? h('span', { className: 'pagent-identity-busy' }, '…') : null,
                  ),
                  h(
                    'button',
                    {
                      type: 'button',
                      className: 'pagent-identity-history',
                      title: tr('history.open'),
                      'aria-label': tr('history.open'),
                      onClick: () => openHistory(identity),
                    },
                    '↺',
                  ),
                  h('button', { type: 'button', className: 'pagent-identity-settings', 'aria-haspopup': 'dialog',
                    title: tr('bot.settingsFor', { name: identity.name }), 'aria-label': tr('bot.settingsFor', { name: identity.name }),
                    onClick: (event) => setBotSettings({ identity, trigger: event.currentTarget }) }, h(BotIcon, { icon: 'more', size: 15 })),
                ),
              ),
            ),
        groups.length === 0
          ? null
          : h(
              'div',
              { className: 'pagent-group-section' },
              h('div', { className: 'pagent-group-label' }, tr('groups.title')),
              groups.map((group) =>
                h(
                  'div',
                  { key: group.id ?? group.sessionId, className: 'pagent-group-row-wrap' },
                  h(
                    'button',
                    {
                      type: 'button',
                      className: 'pagent-group-row',
                      'data-active': activeGroupId !== null && group.id === activeGroupId ? 'true' : 'false',
                      'aria-current': activeGroupId !== null && group.id === activeGroupId ? 'true' : undefined,
                      title: group.name,
                      onClick: () => openGroup(group),
                    },
                    h('span', { className: 'pagent-group-glyph' }, h(IdentitySectionIcon, { size: 14 })),
                    h(
                      'span',
                      { className: 'pagent-group-copy' },
                      h(
                        'span',
                        { className: 'pagent-group-name-row' },
                        h('span', { className: 'pagent-group-name' }, group.name),
                        (group.unread ?? 0) > 0
                          ? h(
                              'span',
                              {
                                className: 'pagent-unread',
                                title: tr('unread.title', { count: group.unread }),
                                'aria-label': tr('unread.title', { count: group.unread }),
                              },
                              group.unread > 99 ? '99+' : group.unread,
                            )
                          : null,
                      ),
                      h(
                        'span',
                        { className: 'pagent-group-members' },
                        tr('groups.memberCount', { count: group.mode === 'multi' ? (group.participants?.length ?? 0) : 1 + (group.guests?.length ?? 0) }),
                      ),
                    ),
                  ),
                  h(
                    'button',
                    {
                      type: 'button',
                      className: 'pagent-group-rename',
                      title: tr('groups.rename'),
                      'aria-label': tr('groups.rename'),
                      onClick: () => {
                        setRenamingGroup(group);
                        setRenameValue(group.name);
                        setRenameError(null);
                      },
                    },
                    '✎',
                  ),
                  h(
                    'button',
                    {
                      type: 'button',
                      className: 'pagent-group-delete',
                      title: tr('groups.close'),
                      'aria-label': tr('groups.close'),
                      onClick: () => {
                        setPendingDelete(group);
                        setDeleteError(null);
                      },
                    },
                    '×',
                  ),
                ),
              ),
            ),
        groupError === null ? null : h('p', { className: 'pagent-identity-error', role: 'alert' }, groupError),
        failure === null ? null : h('p', { className: 'pagent-identity-error', role: 'alert' }, failure),
        groupPicker
          ? h(GroupPickerDialog, {
              identities,
              selected: groupSelected,
              name: groupName,
              busy: groupBusy,
              error: groupError,
              tr,
              onToggle: toggleGroupIdentity,
              onNameChange: setGroupName,
              onClose: () => setGroupPicker(false),
              onStart: () => void startGroup(),
            })
          : null,
        pendingDelete === null
          ? null
          : h(CloseGroupDialog, {
              group: pendingDelete,
              busy: deleteBusy,
              error: deleteError,
              tr,
              onClose: () => setPendingDelete(null),
              onConfirm: () => void closeGroup(),
            }),
        renamingGroup === null
          ? null
          : h(RenameGroupDialog, {
              group: renamingGroup,
              value: renameValue,
              busy: renameBusy,
              error: renameError,
              tr,
              onChange: setRenameValue,
              onClose: () => setRenamingGroup(null),
              onSave: () => void saveGroupRename(),
            }),
        botSettings === null ? null : h(BotSettingsDialog, { identity: botSettings.identity, trigger: botSettings.trigger,
          editable: state?.editable === true, tr, onClose: () => setBotSettings(null) }),
        historyIdentity === null
          ? null
          : h(HistoryDialog, {
              identity: historyIdentity,
              sessions: historySessions,
              tr,
              onOpen: openHistorySession,
              onClose: () => setHistoryIdentity(null),
            }),
      );
    }

    /**
     * Per-conversation subagent permission. The user decides, for this one
     * conversation, whether the identity may spawn child agents; every other
     * conversation keeps its own choice.
     * @param props - slot props.
     */
    function DelegationToggle(props) {
      const tr = translatorOf(props);
      const sessionId = typeof props.sessionId === 'string' ? props.sessionId : '';
      const [choice, setChoice] = React.useState(null);
      const [busy, setBusy] = React.useState(false);
      const [saveFailed, setSaveFailed] = React.useState(false);
      const enabled = choice?.sessionId === sessionId ? choice.enabled : null;
      React.useEffect(() => {
        setSaveFailed(false);
        if (sessionId === '') return undefined;
        let cancelled = false;
        const controller = typeof AbortController === 'function' ? new AbortController() : null;
        fetch(`${DELEGATION_URL}?sessionId=${encodeURIComponent(sessionId)}`, {
          credentials: 'same-origin',
          ...(controller === null ? {} : { signal: controller.signal }),
        })
          .then((response) => (response.ok ? response.json() : null))
          .then((data) => {
            if (!cancelled) setChoice(data === null || data.eligible === false ? null : { sessionId, enabled: data.enabled === true });
          })
          .catch(() => {
            if (!cancelled) setChoice(null);
          });
        return () => {
          cancelled = true;
          if (controller !== null) controller.abort();
        };
      }, [sessionId]);
      if (enabled === null) return null;
      const toggle = () => {
        if (busy) return;
        setBusy(true);
        setSaveFailed(false);
        const next = !enabled;
        fetch(DELEGATION_URL, {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ sessionId, enabled: next }),
        })
          .then((response) => {
            if (!response.ok) throw new Error(String(response.status));
            return response.json();
          })
          .then((data) => setChoice((current) => current?.sessionId === sessionId ? { sessionId, enabled: data.enabled === true } : current))
          .catch(() => setSaveFailed(true))
          .finally(() => setBusy(false));
      };
      return h(
        'div',
        { className: 'pagent-delegation-row' },
        h('span', { className: 'pagent-delegation-label' }, tr('delegation.label')),
        h(
          'button',
          {
            type: 'button',
            role: 'switch',
            'aria-checked': enabled ? 'true' : 'false',
            'aria-label': tr('delegation.label'),
            className: 'pagent-delegation-switch',
            'data-on': enabled ? 'true' : 'false',
            disabled: busy,
            onClick: toggle,
          },
          h('span', { className: 'pagent-delegation-knob', 'aria-hidden': true }),
        ),
        saveFailed ? h('span', { className: 'pagent-error', role: 'alert' }, tr('delegation.saveFailed')) : null,
      );
    }

    /**
     * Working bubble above the composer for the focused identity. It shows the
     * avatar, a playful status line, and the active todo while any of the
     * identity's Sessions runs, and reports the current Session so the
     * auto-switch poll knows where the user is.
     * @param props.ctx - client plugin context.
     * @param props.sessionId - the Session owning this composer.
     */
    function PersonalProgress(props) {
      const ctx = props.ctx;
      const tr = translatorOf(props);
      const { state } = useStoreSnapshot();
      const sessions = ctx.get('sessions');
      const workspaces = ctx.get('workspaces');
      const sessionList = useObservable(sessions?.list);
      const workspaceList = useObservable(workspaces?.list);
      const projectedTodos = typeof props.useProjection === 'function' ? props.useProjection('todos') : null;
      const sessionId = props.sessionId;

      React.useEffect(() => {
        if (state === null) void store.load();
      }, [state === null]);

      const workspace = workspaceList?.items?.find(
        (item) => Array.isArray(item.sessionIds) && item.sessionIds.includes(sessionId),
      );
      const groupSession = state?.groups?.some((group) => group.sessionId === sessionId) === true;
      const identity = groupSession
        ? null
        : state?.identities?.find((item) => item.home.workspaceId === workspace?.workspaceId) ?? null;

      React.useEffect(() => {
        if (identity === null) return undefined;
        let cancelled = false;
        const mark = async () => {
          if (cancelled) return;
          await requestJson(READ_URL, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ identityId: identity.id }),
          }).catch(() => undefined);
          if (!cancelled) await store.load(true).catch(() => undefined);
        };
        void mark();
        const timer = setInterval(() => void mark(), 2000);
        return () => {
          cancelled = true;
          clearInterval(timer);
        };
      }, [identity?.id]);

      React.useEffect(() => {
        if (typeof sessionId !== 'string') return undefined;
        conversationFocus.identityId = identity?.id ?? null;
        conversationFocus.sessionId = sessionId;
        if (conversationFocus.historySessionId !== null && conversationFocus.historySessionId !== sessionId) {
          conversationFocus.historySessionId = null;
        }
        return () => {
          if (conversationFocus.sessionId === sessionId) {
            conversationFocus.identityId = null;
            conversationFocus.sessionId = null;
          }
        };
      }, [identity?.id, sessionId]);

      const sessionIds = workspace?.sessionIds ?? [];
      const summaries = sessionIds.map((id) => sessionList?.byId?.[id]).filter((item) => item !== undefined);
      const running = summaries.filter((item) => item.running);
      const currentRunning = sessionList?.byId?.[sessionId]?.running === true;
      const thinking = useThinkingVisible();
      const currentTodos = Array.isArray(projectedTodos) && projectedTodos.length > 0
        ? projectedTodos
        : sessionList?.projectionsBySession?.[sessionId]?.values?.todos;
      const todos =
        Array.isArray(currentTodos) && currentTodos.length > 0
          ? currentTodos
          : (sessionIds
              .map((id) => sessionList?.projectionsBySession?.[id]?.values?.todos)
              .find((items) => Array.isArray(items) && items.length > 0) ?? []);
      const working = running.length > 0;
      // Which tool the running turn is on: hidden process still leaves the tool
      // name visible, so a long run is not just an anonymous spinner.
      const [workingTool, setWorkingTool] = React.useState('');
      // A quiet turn is normal; a turn with no activity for two minutes is
      // not. Only then does the bubble add a line, so an ordinary wait stays
      // uncluttered and a long turn that keeps working never gets one.
      const stalled = isTurnQuiet({
        now: state?.now,
        activity: state?.sessionActivity,
        running,
        quietMs: STALL_AFTER_MS,
      });
      React.useEffect(() => {
        if (!working) {
          setWorkingTool('');
          return undefined;
        }
        let lastTool = null;
        const readTool = () => {
          const scope = document.querySelector('[data-conversation-content]');
          if (scope === null) return;
          const marker = scope.querySelector('[data-chat-running]');
          let next = '';
          if (marker !== null) {
            const inside = marker.querySelector('[data-tool]');
            const card = marker.closest('[data-chat-flow-kind="tool-call"]');
            const nearby = card?.querySelector('[data-tool]') ?? null;
            next = inside?.getAttribute('data-tool') ?? nearby?.getAttribute('data-tool') ?? '';
          }
          if (next !== lastTool) {
            lastTool = next;
            setWorkingTool(next);
          }
        };
        readTool();
        const timer = setInterval(readTool, 1000);
        return () => clearInterval(timer);
      }, [working, sessionId]);
      const [busyIndex, setBusyIndex] = React.useState(0);
      React.useEffect(() => {
        if (!working) return undefined;
        setBusyIndex(0);
        const timer = setInterval(() => setBusyIndex((index) => (index + 1) % 3), 3800);
        return () => clearInterval(timer);
      }, [working]);
      const showWorking = typeof sessionId === 'string' && identity !== null && working && !thinking;
      // The working bubble belongs to the transcript, not to the composer dock:
      // a dock bubble floats over the feed and hides messages while scrolling back.
      // A portal host at the end of the chat column keeps it in the flow, so it
      // scrolls away with the conversation and never covers earlier messages.
      const [workingHost, setWorkingHost] = React.useState(null);
      React.useEffect(() => {
        if (!showWorking) {
          setWorkingHost(null);
          return undefined;
        }
        let cancelled = false;
        let timer = null;
        let attempts = 0;
        let host = null;
        let observer = null;
        const pinToTail = () => {
          const scope = document.querySelector('[data-conversation-content]');
          if (scope === null || scope.querySelector('[data-chat-following-tail]') === null) return;
          const scroller = scope.querySelector('[class*="_scrollBody"]');
          if (scroller !== null) scroller.scrollTop = scroller.scrollHeight;
        };
        const attach = () => {
          if (cancelled) return;
          const scope = document.querySelector('[data-conversation-content]');
          const column = scope?.querySelector('[class*="_column"]') ?? null;
          const flow = scope?.querySelector('[data-slot="conversation.chat.flow"]') ?? null;
          const parent = column ?? flow?.parentElement ?? null;
          if (parent === null) {
            if (attempts < 20) {
              attempts += 1;
              timer = setTimeout(attach, 150);
            }
            return;
          }
          host = document.createElement('div');
          host.className = 'pagent-working-host';
          parent.appendChild(host);
          setWorkingHost(host);
          // Reveal the bubble once, and whenever its text wraps to another line,
          // but only while the reader is already following the tail.
          observer = new ResizeObserver(pinToTail);
          observer.observe(host);
          window.requestAnimationFrame(pinToTail);
        };
        attach();
        return () => {
          cancelled = true;
          if (timer !== null) clearTimeout(timer);
          if (observer !== null) observer.disconnect();
          if (host !== null) host.remove();
        };
      }, [showWorking, sessionId]);
      if (!showWorking || identity === null || workingHost === null) return null;
      const active = todos.find((item) => item.status === 'in_progress') ?? null;
      const otherRunning = Math.max(0, running.length - (currentRunning ? 1 : 0));
      const busyKey = ['progress.busy1', 'progress.busy2', 'progress.busy3'][busyIndex] ?? 'progress.busy1';
      return ReactDOM.createPortal(h(
        'div',
        {
          className: 'pagent-working',
          'data-running': 'true',
          role: 'status',
          'aria-live': 'polite',
        },
        h(
          'span',
          {
            className: 'pagent-working-avatar',
            'aria-hidden': true,
            style: { background: identity.accent, color: readableText(identity.accent) },
          },
          avatarGlyph(identity),
        ),
        h(
          'div',
          { className: 'pagent-working-main' },
          h('span', { className: 'pagent-working-name' }, identity.name),
          h(
            'div',
            { className: 'pagent-working-bubble' },
            h('span', { className: 'pagent-working-text' }, tr(busyKey), h('span', { className: 'pagent-working-dots', 'aria-hidden': true })),
            workingTool === '' ? null : h('span', { className: 'pagent-working-task' }, tr('progress.tool', { tool: workingTool })),
            stalled
              ? h(
                  'span',
                  { className: 'pagent-working-task pagent-working-stalled' },
                  workingTool === '' ? tr('progress.stalled') : tr('progress.stalledTool', { tool: workingTool }),
                )
              : null,
            active?.content ? h('span', { className: 'pagent-working-task' }, active.content) : null,
            otherRunning > 0
              ? h('span', { className: 'pagent-working-task' }, tr('progress.other', { count: otherRunning }))
              : null,
          ),
        ),
      ), workingHost);
    }

    /**
     * Rename one group through the Host and refresh state.
     * @param ctx - client plugin context.
     * @param groupKey - group id or legacy host Session id.
     * @param name - new name.
     * @returns the accepted name.
     */
    async function renameGroup(ctx, groupKey, name) {
      const result = await requestJson(GROUP_RENAME_URL, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ groupId: groupKey, name }),
      });
      if (!result.ok || result.data?.ok !== true) {
        throw new Error(result.data?.message ?? `HTTP ${result.status}`);
      }
      await store.load(true);
      return result.data.name;
    }

    /**
     * Personalize the blank-session hero: hide the shipped brand, workspace and
     * preset chrome for an identity or group Session, and show only the agent's
     * avatar/name (or the group name). Project Sessions keep the native hero.
     * @param props.sessionId - current Session.
     * @param props.ctx - client plugin context.
     */
    function HeroIdentity(props) {
      const ctx = props.ctx;
      const tr = translatorOf(props);
      const { state } = useStoreSnapshot();
      const sessions = ctx.get('sessions');
      const workspaces = ctx.get('workspaces');
      const sessionList = useObservable(sessions?.list);
      const workspaceList = useObservable(workspaces?.list);
      const sessionId = props.sessionId;
      const markerRef = React.useRef(null);
      const [host, setHost] = React.useState(null);
      const [renameOpen, setRenameOpen] = React.useState(false);
      const [renameValue, setRenameValue] = React.useState('');
      const [renameBusy, setRenameBusy] = React.useState(false);
      const [renameError, setRenameError] = React.useState(null);

      React.useEffect(() => {
        if (state === null) void store.load();
      }, [state === null]);

      const workspace = workspaceList?.items?.find(
        (item) => Array.isArray(item.sessionIds) && item.sessionIds.includes(sessionId),
      );
      const group = state?.groups?.find((candidate) => candidate.sessionId === sessionId) ?? null;
      const identity = group === null
        ? state?.identities?.find((candidate) => candidate.home.workspaceId === workspace?.workspaceId) ?? null
        : null;

      React.useEffect(() => {
        if ((group === null && identity === null) || markerRef.current === null) {
          setHost(null);
          return undefined;
        }
        const root = markerRef.current.closest('[data-phase="hero"]');
        if (root === null) {
          setHost(null);
          return undefined;
        }
        const headline = root.querySelector('[class*="_headline"]');
        const stack = headline?.parentElement ?? null;
        const body = stack?.querySelector('[class*="_body"]') ?? null;
        const target = body ?? stack ?? root;
        const element = document.createElement('div');
        element.className = 'pagent-hero-host';
        target.appendChild(element);
        root.classList.add('pagent-hero-mode');
        setHost(element);
        return () => {
          element.remove();
          root.classList.remove('pagent-hero-mode');
          setHost(null);
        };
      }, [sessionId, group === null ? '' : group.sessionId, identity === null ? '' : identity.id]);

      const saveRename = async () => {
        if (group === null) return;
        const value = renameValue.trim();
        if (value === '') return;
        setRenameBusy(true);
        setRenameError(null);
        try {
          await renameGroup(ctx, group.sessionId, value);
          setRenameOpen(false);
        } catch (error) {
          setRenameError(tr('groups.renameFailed', { message: messageOf(error) }));
        } finally {
          setRenameBusy(false);
        }
      };

      const header = group !== null
        ? h(
            'div',
            { className: 'pagent-hero-identity' },
            h('span', { className: 'pagent-hero-avatar pagent-hero-group-avatar' }, h(IdentitySectionIcon, { size: 22 })),
            h('span', { className: 'pagent-hero-name', title: group.name }, group.name),
            h(
              'button',
              {
                type: 'button',
                className: 'pagent-hero-rename',
                title: tr('groups.rename'),
                'aria-label': tr('groups.rename'),
                onClick: () => {
                  setRenameValue(group.name);
                  setRenameError(null);
                  setRenameOpen(true);
                },
              },
              '✎',
            ),
          )
        : identity !== null
          ? h(
              'div',
              { className: 'pagent-hero-identity' },
              h(Avatar, { identity, size: 40 }),
              h('span', { className: 'pagent-hero-name', title: identity.name }, identity.name),
            )
          : null;

      return h(
        'span',
        { ref: markerRef, style: { display: 'none' } },
        host !== null && header !== null ? ReactDOM.createPortal(header, host) : null,
        renameOpen && group !== null
          ? h(RenameGroupDialog, {
              group,
              value: renameValue,
              busy: renameBusy,
              error: renameError,
              tr,
              onChange: setRenameValue,
              onClose: () => setRenameOpen(false),
              onSave: () => void saveRename(),
            })
          : null,
      );
    }
    /**
     * Personalize the active conversation header: hide the Session title and
     * preset controls for identity and group Sessions, and show the agent's
     * avatar/name or the group name in their place. Project headers are native.
     * @param props.sessionId - current Session.
     * @param props.ctx - client plugin context.
     */
    function HeaderIdentity(props) {
      const ctx = props.ctx;
      const { state } = useStoreSnapshot();
      const sessions = ctx.get('sessions');
      const workspaces = ctx.get('workspaces');
      const workspaceList = useObservable(workspaces?.list);
      const sessionId = props.sessionId;
      const markerRef = React.useRef(null);
      const [host, setHost] = React.useState(null);
      const thinking = useThinkingVisible();

      React.useEffect(() => {
        if (state === null) void store.load();
      }, [state === null]);

      const workspace = workspaceList?.items?.find(
        (item) => Array.isArray(item.sessionIds) && item.sessionIds.includes(sessionId),
      );
      const group = state?.groups?.find((candidate) => candidate.sessionId === sessionId) ?? null;
      const identity = group === null
        ? state?.identities?.find((candidate) => candidate.home.workspaceId === workspace?.workspaceId) ?? null
        : null;
      const groupReadId = group?.id ?? group?.sessionId ?? null;
      const identityReadId = identity?.id ?? null;

      React.useEffect(() => {
        if (groupReadId === null && identityReadId === null) return undefined;
        let cancelled = false;
        const mark = async () => {
          if (cancelled) return;
          await requestJson(READ_URL, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(groupReadId !== null ? { groupId: groupReadId } : { identityId: identityReadId }),
          }).catch(() => undefined);
          if (!cancelled) await store.load(true).catch(() => undefined);
        };
        void mark();
        const timer = setInterval(() => void mark(), 2000);
        return () => {
          cancelled = true;
          clearInterval(timer);
        };
      }, [groupReadId, identityReadId]);

      React.useEffect(() => {
        if (group === null && identity === null) {
          setHost(null);
          return undefined;
        }
        let cancelled = false;
        let timer = null;
        let attempts = 0;
        let element = null;
        let header = null;
        let root = null;
        const attach = () => {
          if (cancelled) return;
          const marker = markerRef.current;
          if (marker === null) return;
          const candidate = marker.closest('header');
          const cluster = candidate?.querySelector('[class*="_titleCluster"]');
          if (candidate === null || cluster === undefined || cluster === null) {
            if (attempts < 40) {
              attempts += 1;
              timer = setTimeout(attach, 150);
            }
            return;
          }
          header = candidate;
          root = marker.closest('[data-phase]');
          element = document.createElement('div');
          element.className = 'pagent-header-host';
          cluster.prepend(element);
          header.classList.add('pagent-header-mode');
          if (root !== null) {
            root.classList.toggle('pagent-identity-mode', identity !== null);
            root.classList.toggle('pagent-hide-process', !thinking);
            if (identity !== null) {
              root.style.setProperty('--pagent-avatar', JSON.stringify(avatarGlyph(identity)));
              root.style.setProperty('--pagent-name', JSON.stringify(identity.name || ''));
              root.style.setProperty('--pagent-avatar-bg', identity.accent || '#5b5bd6');
              root.style.setProperty('--pagent-avatar-color', readableText(identity.accent || '#5b5bd6'));
            } else {
              root.style.removeProperty('--pagent-avatar');
              root.style.removeProperty('--pagent-name');
              root.style.removeProperty('--pagent-avatar-bg');
              root.style.removeProperty('--pagent-avatar-color');
            }
          }
          setHost(element);
        };
        attach();
        return () => {
          cancelled = true;
          if (timer !== null) clearTimeout(timer);
          if (element !== null) element.remove();
          if (header !== null) header.classList.remove('pagent-header-mode');
          if (root !== null) {
            root.classList.remove('pagent-identity-mode');
            root.classList.remove('pagent-hide-process');
            root.style.removeProperty('--pagent-avatar');
            root.style.removeProperty('--pagent-name');
            root.style.removeProperty('--pagent-avatar-bg');
            root.style.removeProperty('--pagent-avatar-color');
          }
          setHost(null);
        };
      }, [sessionId, group === null ? '' : group.sessionId, identity === null ? '' : identity.id, thinking]);

      const content = group !== null
        ? h(
            'div',
            { className: 'pagent-header-identity' },
            h('span', { className: 'pagent-header-icon' }, h(IdentitySectionIcon, { size: 15 })),
            h('span', { className: 'pagent-header-name', title: group.name }, group.name),
          )
        : identity !== null
          ? h(
              'div',
              { className: 'pagent-header-identity' },
              h(Avatar, { identity, size: 24 }),
              h('span', { className: 'pagent-header-name', title: identity.name }, identity.name),
            )
          : null;

      return h(
        'span',
        { ref: markerRef, style: { display: 'none' } },
        host !== null && content !== null ? ReactDOM.createPortal(content, host) : null,
      );
    }

    /**
     * Shared state, created once per loaded module generation.
     */
    const store = createStore();

    /** Client entry: dictionaries, chrome, brand, panel, and identity list. */
    return {
      inject: ['slots', 'locale'],
      /** Pure group-composer `@` picker logic, exported for the node test suite. */
      __mentions: { mentionTokenAt, mentionCandidates, applyMention },
      /** Pure group-composer image helpers, exported for the node test suite. */
      __images: { groupImageMediaType, imageBase64Of, imageBytesOf },
      __conversations: { followFreshConversation },
      /** Pure working-bubble stalls rule, exported for the node test suite. */
      __progress: { isTurnQuiet },
      /** Work panel selection, answer request, and private navigation policy. */
      __work: { visibleHandoffs, handoffAnswerBody, isWorkSession, realSessionFor },
      __botSettings: { botSidebarOptions, visibleSidebarBots, botSettingsForm, botSettingsPatch, runtimeSettingsPatch, botRuntimeResponse, collectBotNotices },
      __memoryNotes: { memoryTopicName, memoryNotesResponse, memoryEditorAt, memoryEditorRead, memoryEditorRebase, memoryWriteBody },
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { en: EN, zh: ZH }), 'personal-agent: dictionaries');

        ctx.effect(() => {
          const tagId = '@local/personal-agent/page.css';
          const existing = document.querySelector(`style[data-plugin-css=${JSON.stringify(tagId)}]`);
          if (existing !== null) existing.remove();
          const tag = document.createElement('style');
          tag.dataset.plugin = '@local/personal-agent';
          tag.dataset.pluginCss = tagId;
          tag.textContent = STYLE;
          document.head.appendChild(tag);
          return () => {
            tag.remove();
          };
        }, 'personal-agent: styles');

        const translate = ctx.locale.bind(NS);
        const label = () => interpolate(translate('panel'), {});

        // Identity homes are ordinary workspaces underneath, but the shipped
        // Workspace/Session browser must not list them as projects. Hide exactly
        // those rows (and their session rows in the flat/search views) by the
        // semantic data-row-key the native browser publishes. Every other
        // workspace row, control, and interaction remains the shipped one.
        ctx.effect(() => {
          const tag = document.createElement('style');
          tag.dataset.plugin = '@local/personal-agent';
          tag.dataset.pluginCss = '@local/personal-agent/hidden-identities.css';
          document.head.appendChild(tag);
          const escapeKey = (value) => {
            if (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') return CSS.escape(value);
            return String(value).replace(/["\\]/g, '\\$&');
          };
          const sync = () => {
            const state = store.snapshot().state;
            const workspaceIds = new Set();
            for (const identity of state?.identities ?? []) {
              const workspaceId = identity.home?.workspaceId;
              if (typeof workspaceId === 'string' && workspaceId !== '') workspaceIds.add(workspaceId);
            }
            for (const group of state?.groups ?? []) {
              const workspaceId = group.workspaceId;
              if (typeof workspaceId === 'string' && workspaceId !== '') workspaceIds.add(workspaceId);
            }
            const workspaces = ctx.get('workspaces');
            const snapshot = workspaces?.list.getSnapshot?.();
            const sessionIds = new Set();
            for (const workspace of snapshot?.items ?? []) {
              if (!workspaceIds.has(workspace.workspaceId)) continue;
              for (const sessionId of workspace.sessionIds ?? []) sessionIds.add(sessionId);
            }
            // Identity and group homes keep their conversations out of every
            // project. Sessions can be detached from their home workspace (for
            // example legacy group conversations renamed after a group), so
            // hide by working directory as well, not only by workspace member
            // lists; otherwise those rows leak into the Ungrouped bucket.
            const personalDirs = new Set();
            const addPersonalHome = (path) => {
              if (typeof path !== 'string') return;
              const match = /^(.*)\/(identities|groups)\/[^/]+\/home$/.exec(path);
              if (match === null) return;
              personalDirs.add(`${match[1]}/identities/`);
              personalDirs.add(`${match[1]}/groups/`);
            };
            for (const identity of state?.identities ?? []) addPersonalHome(identity.home?.path);
            for (const group of state?.groups ?? []) addPersonalHome(group.home);
            const insidePersonal = (cwd) => {
              if (typeof cwd !== 'string' || cwd === '') return false;
              for (const dir of personalDirs) if (cwd === dir.slice(0, -1) || cwd.startsWith(dir)) return true;
              return false;
            };
            const summaries = ctx.get('sessions')?.list.getSnapshot?.()?.byId ?? {};
            const personalSessions = new Set();
            for (const [id, summary] of Object.entries(summaries)) {
              if (insidePersonal(summary?.cwd)) personalSessions.add(id);
            }
            const rules = [];
            for (const id of workspaceIds) rules.push(`[data-row-key="workspace:${escapeKey(id)}"]{display:none!important}`);
            for (const id of sessionIds) rules.push(`[data-row-key="session:${escapeKey(id)}"]{display:none!important}`);
            for (const id of personalSessions) rules.push(`[data-row-key="session:${escapeKey(id)}"]{display:none!important}`);
            // The Ungrouped bucket only exists for Sessions outside every
            // Workspace. When all of them are identity/group conversations the
            // bucket is wholly ours and is hidden too, so the browser shows no
            // empty group header left behind.
            const accounted = new Set();
            for (const workspace of snapshot?.items ?? []) for (const id of workspace.sessionIds ?? []) accounted.add(id);
            const strays = Object.keys(summaries).filter((id) => !accounted.has(id));
            const renderable = strays.filter((id) => {
              const summary = summaries[id];
              if (summary === undefined) return false;
              if (summary.origin === 'subagent') return false;
              if (summary.blank === true) return false;
              return true;
            });
            if (renderable.length > 0 && renderable.every((id) => personalSessions.has(id))) rules.push('[data-row-key="workspace:"]{display:none!important}');
            tag.textContent = rules.join('\n');
          };
          const disposers = [store.subscribe(sync)];
          disposers.push(
            ctx.inject(['workspaces'], (scope) => {
              const unsubscribe = scope.workspaces.list.subscribe?.(sync);
              sync();
              return () => unsubscribe?.();
            }),
            ctx.inject(['sessions'], (scope) => {
              const unsubscribe = scope.sessions.list.subscribe?.(sync);
              sync();
              return () => unsubscribe?.();
            }),
          );
          sync();
          return () => {
            for (const dispose of disposers) dispose();
            tag.remove();
          };
        }, 'personal-agent: hide identity workspaces');

        ctx.slots.inject('main', () =>
          ctx.slots.register(
            {
              name: 'main',
              key: PANEL_ID,
              locale: NS,
            },
            makeIdentityPage(ctx),
          ),
        );

        ctx.slots.inject('main', () =>
          ctx.slots.register(
            {
              name: 'main',
              key: GROUP_PANEL_ID,
              locale: NS,
            },
            makeGroupPage(ctx),
          ),
        );

        ctx.slots.inject('main', () =>
          ctx.slots.register({ name: 'main', key: WORK_PANEL_ID, locale: NS }, makeWorkPage(ctx)),
        );
        ctx.slots.inject('shell.overlay', () =>
          ctx.slots.register({ name: 'shell.overlay', id: 'personal-agent-task-notices', locale: NS, order: 45 },
            (props) => h(BotTaskNotices, { ...props, ctx })),
        );

        // Blank-session hero personalization: identities show their avatar and
        // name, groups show the group name, and the shipped brand/workspace/
        // preset chrome is hidden only while one of those is on screen.
        ctx.slots.inject('conversation.hero.options', () =>
          ctx.slots.register(
            {
              name: 'conversation.hero.options',
              id: 'personal-agent-hero',
              order: 40,
              locale: NS,
              inject: (sessionId) => ({ sessionId }),
            },
            (props) => h(HeroIdentity, { ...props, ctx }),
          ),
        );

        // Active conversation header personalization: identity avatar/name or
        // group name, with the shipped session title/preset hidden only for
        // those Sessions.
        ctx.slots.inject('conversation.session.header.utilities', () =>
          ctx.slots.register(
            {
              name: 'conversation.session.header.utilities',
              id: 'personal-agent-header',
              order: 5,
              locale: NS,
              inject: (sessionId) => ({ sessionId }),
            },
            (props) => h(HeaderIdentity, { ...props, ctx }),
          ),
        );

        // Working bubble above the composer. It also reports the current
        // identity Session to the auto-switch poll.
        ctx.slots.inject('conversation.input.dock', () =>
          ctx.slots.register(
            {
              name: 'conversation.input.dock',
              id: 'personal-agent-working',
              order: 30,
              locale: NS,
              inject: (sessionId) => ({ sessionId }),
            },
            (props) => h(PersonalProgress, { ...props, ctx }),
          ),
        );

        // Subagent permission lives in the model menu, beside the shipped
        // teamwork switch: it is a decision about this conversation.
        ctx.slots.inject('conversation.input.model.options', () =>
          ctx.slots.register(
            {
              name: 'conversation.input.model.options',
              id: 'personal-agent-delegation',
              order: 60,
              locale: NS,
              inject: (sessionId) => ({ sessionId }),
            },
            (props) => h(DelegationToggle, { ...props, ctx }),
          ),
        );

        // The identity module is a sibling above the shipped Workspace/Session
        // browser, inside the sidebar's own region column. The native browser
        // owns everything below it and keeps its original layout and behavior.
        ctx.effect(() => {
          let host = null;
          let root = null;
          let scheduled = false;
          const ensure = () => {
            const region = document.querySelector('[class*="_regionArea"]');
            if (region === null) return;
            if (host !== null && host.isConnected && host.parentElement === region) return;
            if (root !== null) {
              try {
                root.unmount();
              } catch {
                // The host may already be gone; recreation follows.
              }
              root = null;
            }
            if (host !== null) host.remove();
            host = document.createElement('div');
            host.className = 'pagent-identity-host';
            const wrapper = region.querySelector('[data-slot="sidebar.workspaces"]');
            if (wrapper !== null && wrapper.parentElement === region) region.insertBefore(host, wrapper);
            else region.insertBefore(host, region.firstChild);
            root = ReactDOMClient.createRoot(host);
            root.render(h(IdentityModule, { ctx }));
          };
          const schedule = () => {
            if (scheduled) return;
            scheduled = true;
            requestAnimationFrame(() => {
              scheduled = false;
              ensure();
            });
          };
          ensure();
          const observer = new MutationObserver(schedule);
          observer.observe(document.body, { childList: true, subtree: true });
          return () => {
            observer.disconnect();
            if (root !== null) root.unmount();
            host?.remove();
            host = null;
            root = null;
          };
        }, 'personal-agent: identity module above workspaces');

        // The shipped markdown parses a `$…$` pair as inline math. A reply that
        // quotes money — "$811.82 拿 18.5 单、ROAS 1.51、CPC $1.76" — therefore
        // renders the sentence between the two dollar signs as one unbreakable
        // math span: it is wider than the message column, cannot wrap inside,
        // and the column's overflow clip cuts it instead of reflowing. Put the
        // author's text back whenever the parsed TeX is plainly prose.
        ctx.effect(() => {
          let scheduled = false;
          const pending = new Set();
          const run = () => {
            scheduled = false;
            const roots = [...pending];
            pending.clear();
            for (const root of roots) if (root.isConnected) guardProseMath(root);
          };
          const scan = (node) => {
            if (!(node instanceof Element)) return;
            if (node.classList.contains('katex') || node.querySelector('.katex') === null) return;
            pending.add(node);
            if (!scheduled) {
              scheduled = true;
              requestAnimationFrame(run);
            }
          };
          const observer = new MutationObserver((records) => {
            for (const record of records) for (const node of record.addedNodes) scan(node);
          });
          guardProseMath(document.body);
          observer.observe(document.body, { childList: true, subtree: true });
          return () => {
            observer.disconnect();
            pending.clear();
          };
        }, 'personal-agent: keep prose out of the math renderer');

        // Keep the source selected until the exact new Session is available.
        // The next pass verifies that the new composer is open before sending
        // the acknowledgement that permits the Host to archive the old chats.
        let checkFreshConversation;
        ctx.on('command/executed', (sessionId, name, result) => {
          if (name === 'new' && result.kind === 'success' && conversationFocus.sessionId === sessionId) {
            void checkFreshConversation?.();
          }
        });
        ctx.effect(() => {
          let cancelled = false;
          let polling = false;
          const poll = async () => {
            if (cancelled || polling || document.visibilityState !== 'visible') return;
            const { identityId, sessionId, historySessionId } = conversationFocus;
            if (identityId === null || sessionId === null) return;
            const sessions = ctx.get('sessions');
            const ui = ctx.get('uiWorkspace');
            const workspaces = ctx.get('workspaces');
            if (sessions === undefined || ui === undefined || workspaces === undefined) return;
            const stillViewing = () => !cancelled && conversationFocus.sessionId === sessionId &&
              conversationFocus.identityId === identityId && ctx.get('layout')?.panelInfo.getSnapshot().activePanelId === null &&
              (sessions.retainInfo(sessionId).getSnapshot().retainedBy.mainView ?? 0) > 0;
            if (!stillViewing()) return;
            polling = true;
            try {
              const result = await requestJson(STATE_URL);
              if (!result.ok) return;
              const identity = result.data?.identities?.find((item) => item.id === identityId);
              if (typeof identity?.freshResetFrom !== 'string' && sessions.list.getSnapshot().byId[sessionId]?.running === true) return;
              const changed = await followFreshConversation({
                identity, source: sessionId, fromHistory: historySessionId === sessionId,
                stillViewing, sessions, workspaces, ui,
                acknowledge: async (id, fresh) => {
                  const response = await requestJson(FRESH_CONSUME_URL, {
                    method: 'POST',
                    headers: { 'content-type': 'application/json' },
                    body: JSON.stringify({ identityId: id, sessionId: fresh }),
                  });
                  if (!response.ok || response.data?.ok !== true) {
                    throw new Error(response.data?.message ?? `HTTP ${response.status}`);
                  }
                  if (response.data.failed > 0 && stillViewing()) {
                    const scope = sessions.scope(fresh);
                    scope?.get('conversation')?.input.for(scope).notify('error',
                      translate('history.archiveFailed', { count: response.data.failed }));
                  }
                },
              });
              if (changed && !cancelled) await store.load(true).catch(() => undefined);
            } catch (error) {
              console.warn('personal-agent: auto-switch failed:', messageOf(error));
            } finally {
              polling = false;
            }
          };
          checkFreshConversation = poll;
          const timer = setInterval(poll, 900);
          return () => {
            cancelled = true;
            checkFreshConversation = undefined;
            clearInterval(timer);
          };
        }, 'personal-agent: auto-switch to new conversations');

        // Restore an open group feed after a page refresh. Clicking an identity
        // clears the active group, so this never overrides an explicit choice.
        ctx.effect(() => {
          let opened = null;
          const begin = () => {
            const { state, activeGroupId } = store.snapshot();
            if (state === null || activeGroupId === null) return;
            const group = state.groups?.find((candidate) => candidate.mode === 'multi' && candidate.id === activeGroupId);
            if (group === undefined) {
              store.setActiveGroup(null);
              return;
            }
            if (opened === activeGroupId) return;
            const layout = ctx.get('layout');
            if (layout === undefined) return;
            opened = activeGroupId;
            layout.selectPanel(GROUP_PANEL_ID);
          };
          const unsubscribe = store.subscribe(begin);
          begin();
          return unsubscribe;
        }, 'personal-agent: restore group feed');

        // Enter the active identity's newest conversation automatically, so a
        // fresh page lands in the conversation instead of the blank New Session
        // hero with its workspace picker. The Host creates a conversation only
        // when the identity has none. A click on the identity list does the same
        // thing; this is the startup path.
        ctx.effect(() => {
          let armed = false;
          let attempts = 0;
          let timer = null;
          const begin = () => {
            if (armed) return;
            const { state, activeId } = store.snapshot();
            if (state === null) {
              void store.load();
              return;
            }
            if (activeId === null) return;
            if (state.autoOpen === false) return;
            if (ctx.get('uiWorkspace') === undefined) {
              if (attempts < 20) {
                attempts += 1;
                timer = setTimeout(begin, 400);
              }
              return;
            }
            armed = true;
            timer = setTimeout(() => {
              if (ctx.get('layout')?.panelInfo.getSnapshot().activePanelId === WORK_PANEL_ID) return;
              void openIdentity(ctx, activeId).catch((error) => {
                console.warn('personal-agent: could not open the active identity:', messageOf(error));
              });
            }, 900);
          };
          const unsubscribe = store.subscribe(begin);
          begin();
          return () => {
            unsubscribe();
            if (timer !== null) clearTimeout(timer);
          };
        }, 'personal-agent: enter active identity');
      },
    };
  },
});