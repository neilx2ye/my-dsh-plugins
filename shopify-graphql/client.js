/**
 * Browser half of the Shopify GraphQL workbench.
 *
 * A persistent right-side panel with three views:
 * - Pending: inspect a mutation's human summary, variables, field tree, and raw
 *   document, then approve or reject the exact stored request.
 * - History: inspect recent executions and turn one into a reusable tool.
 * - Tools: enable/disable/delete saved tools and invoke them with parameters.
 *
 * The panel polls the Host for compact state every two seconds and lazily loads
 * one request, history entry, or tool definition on selection.
 */
window.__ModuleLoader__.load({
  id: '@local/shopify-graphql',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const NS = 'shopifyGraphql'
    const TAB_ID = '@local/shopify-graphql/panel'
    const TAB_KIND = 'shopifyGraphql'
    const API = 'api/shopify-graphql/'

    const EN = {
      'mutations.group.draftOrder': 'Draft orders',
      'mutations.group.orderEdit': 'Order editing',
      'mutations.group.order': 'Orders',
      'mutations.group.productVariant': 'Product variants',
      'mutations.group.product': 'Products',
      'mutations.group.inventory': 'Inventory',
      'mutations.group.discount': 'Discounts',
      'mutations.group.customer': 'Customers',
      'mutations.group.fulfillment': 'Fulfillment',
      'mutations.group.refund': 'Refunds',
      'mutations.group.return': 'Returns',
      'mutations.group.collection': 'Collections',
      'mutations.group.metafield': 'Metafields',
      'mutations.group.metaobject': 'Metaobjects',
      'mutations.group.file': 'Files',
      'mutations.group.page': 'Pages',
      'mutations.group.blog': 'Blogs',
      'mutations.group.article': 'Articles',
      'mutations.group.menu': 'Menus',
      'mutations.group.theme': 'Themes',
      'mutations.group.market': 'Markets',
      'mutations.group.delivery': 'Delivery',
      'mutations.group.shipping': 'Shipping',
      'mutations.group.payment': 'Payments',
      'mutations.group.subscription': 'Subscriptions',
      'mutations.group.giftCard': 'Gift cards',
      'mutations.group.company': 'Companies',
      'mutations.group.catalog': 'Catalogs',
      'mutations.group.webhook': 'Webhooks',
      'mutations.group.location': 'Locations',
      'mutations.group.priceList': 'Price lists',
      'mutations.group.checkout': 'Checkout',
      'mutations.group.cart': 'Cart',
      'mutations.group.app': 'Apps',
      'mutations.group.shop': 'Shop',
      'mutations.group.storefront': 'Storefront',
      'mutations.group.other': 'Other',
      'policy.autoTitle': 'Writes that run without approval',
      'policy.autoHint': 'Choose Admin API mutation endpoints. Only the selected root fields skip the approval panel; every other write still asks.',
      'policy.autoWarning': 'Direct execution uses the write token immediately. Only select endpoints you trust.',
      'policy.autoSearch': 'Search endpoints',
      'policy.autoSelected': 'direct',
      'policy.autoClear': 'Require approval for all',
      'policy.autoEmpty': 'No endpoints match.',
      'policy.autoManual': 'Add an endpoint manually',
      'policy.autoAdd': 'Add',
      'policy.autoUnknown': 'Manually added endpoints',
      'policy.autoCatalogError': 'Could not load mutation endpoints',
      'policy.autoCatalogHint': 'A read token for this store is required to load the live catalog.',
      'policy.autoCount': 'selected',
      'policy.autoLoading': 'Loading Admin API endpoints…',
      'settings.policyNeedsStore': 'Store policy is per store. Add a store first, then edit its policy here.',
      'settings.envToken': 'Provided by environment',
      'settings.tokenFallback': 'Local token removed. Another configured source still supplies this token.',
      'policy.blockOrderCancel': 'Cancel orders',
      'policy.blockProductDelete': 'Delete products',
      'action.backList': 'Back to list',
      'action.retry': 'Retry',
      'action.reviewRun': 'Review write',
      'label.disabled': 'Manual only',
      'action.toolManagement': 'Manage tool',
      'settings.manage': 'Manage store',
      'settings.readAccess': 'Read access',
      'settings.retry': 'Retry',
      'settings.secretPathPrefix': 'Secret path prefix',
      'tab.title': 'Shopify',
      'tab.guide': 'Approve Shopify writes and manage saved GraphQL tools',
      'tab.pending': 'Pending',
      'tab.history': 'History',
      'tab.tools': 'Tools',
      'tab.policy': 'Settings',
      'empty.pending': 'No write operation is waiting for approval.',
      'empty.history': 'No GraphQL execution yet.',
      'empty.readReady': 'Queries run without approval. Set up write access only if you need it.',
      'empty.tools': 'No saved tool yet. Run something first, then save it from History.',
      'header.pendingCount': 'waiting',
      'header.read': 'read',
      'header.write': 'write',
      'header.configured': 'configured',
      'header.missing': 'missing',
      'header.infisical': 'Infisical',
      'action.approve': 'Approve and run',
      'action.reject': 'Reject',
      'action.save': 'Save as tool',
      'action.run': 'Run now',
      'action.enable': 'Enable for agent',
      'action.disable': 'Disable for agent',
      'action.delete': 'Delete',
      'action.confirmDelete': 'Confirm delete',
      'action.cancel': 'Cancel',
      'action.viewDocument': 'Raw GraphQL',
      'action.openSettings': 'Open Settings',
      'action.clearHistory': 'Clear history',
      'history.confirmClear': 'Clear execution history for all stores in this account? This cannot be undone. The audit log and saved tools are kept.',
      'history.cleared': 'History cleared',
      'history.total': 'Executions',
      'operation.query': 'Query',
      'operation.mutation': 'Write',
      'label.selection': 'Fields',
      'label.summary': 'Summary',
      'label.store': 'Store',
      'label.operation': 'Operation',
      'label.created': 'Created',
      'label.expires': 'Expires',
      'label.resources': 'Resources',
      'label.variables': 'Variables',
      'label.fields': 'Fields',
      'label.risk': 'Risk',
      'label.requestId': 'Request',
      'label.duration': 'Duration',
      'label.decision': 'Decision',
      'label.status': 'Status',
      'label.params': 'Parameters',
      'label.result': 'Result',
      'label.fixed': 'fixed',
      'label.expose': 'Expose as parameter',
      'label.description': 'Description',
      'label.name': 'Tool name',
      'label.title': 'Title',
      'label.operationType': 'Type',
      'label.enabled': 'Available to agent',
      'label.readOnly': 'Read only',
      'label.blocked': 'Blocked fields',
      'label.policyPath': 'File',
      'label.policyHash': 'Hash',
      'section.stores': 'Store',
      'settings.backToStore': 'Back to store settings',
      'settings.storeLoading': 'Store saved. Waiting for the list to refresh…',
      'settings.vaultShared': 'Shared connection for this DSH user. Read-only access tokens do not use it.',
      'settings.storeAdvanced': 'Advanced & store management',
      'settings.readSave': 'Save read token',
      'settings.readPlaceholder': 'Paste your Shopify access_token',
      'settings.writeSave': 'Save write token',
      'settings.replaceToken': 'Paste a new token to replace it',
      'settings.writeManaged': 'This store is managed by the bundle configuration.',
      'settings.vaultMissingConnection': 'No Infisical connection',
      'settings.vaultMissingIdentity': 'Machine identity incomplete',
      'settings.vaultUnverified': 'Secret not verified',
      'settings.writeEnabled': 'Write source enabled. Set its credential separately.',
      'settings.enableWrite': 'Enable write source',
      'settings.writeDisabled': 'Not enabled',
      'settings.writeHint': 'Used only for mutations. Agent writes still require approval; no read token required.',
      'settings.readHint': 'Queries run without approval. You do not need to set up write access.',
      'settings.writeTokenInput': 'Write access token',
      'settings.advanced': 'Advanced settings',
      'settings.settingsFile': 'Store configuration file',
      'settings.configureVault': 'Configure Infisical',
      'settings.vaultPath': 'Write secret',
      'settings.vaultUnavailable': 'Save the Infisical connection before enabling this write source.',
      'settings.confirmRemove': 'Remove this store configuration? Credentials, history, and saved tools remain. This does not revoke the Shopify token.',
      'settings.confirmClear': 'Clear the Infisical connection?',
      'settings.confirmClearToken': 'Clear this saved token?',
      'settings.tokenCleared': 'Token cleared',
      'settings.vaultInUse': 'Remove stores that use this vault before clearing its connection.',
      'settings.tokenHint': 'Saved in the local credential store and not displayed again.',
      'settings.configureTokens': 'Store added. You can save its read-only access token now.',
      'settings.badDomain': 'Enter a valid myshopify.com domain.',
      'settings.badStoreKey': 'Use 1–41 lowercase letters, digits, hyphens or underscores. Start with a letter or digit.',
      'settings.existingStoreKey': 'This local key is already in use.',
      'settings.baseUrl': 'Base URL',
      'settings.projectId': 'Project ID',
      'settings.environment': 'Environment',
      'settings.pathPrefix': 'Secret path prefix',
      'settings.clientIdRef': 'Client ID reference',
      'settings.clientSecretRef': 'Client secret reference',
      'store.empty': 'Add a Shopify store to get started. You can save its read-only access token next; write access is optional.',
      'store.configManaged': 'bundle config',
      'store.remove': 'Remove',
      'store.add': 'Add a store',
      'store.addButton': 'Add store and continue',
      'store.removed': 'Store removed',
      'store.id': 'Local store key',
      'store.idHint': 'Defaults to the domain prefix. To reuse a write token, enter the key used by the old project.',
      'store.domain': 'Shopify domain',
      'store.label': 'Display name (optional)',
      'store.apiVersion': 'API version',
      'store.writeProvider': 'Where to read the write token',
      'store.local': 'Local credential store',
      'infisical.configured': 'Connection settings saved. Authentication is checked when the vault is used.',
      'infisical.missing': 'Set up Infisical here to use a vault-managed write token.',
      'infisical.save': 'Save connection',
      'infisical.clear': 'Clear',
      'infisical.saved': 'Connection saved',
      'infisical.cleared': 'Connection cleared',
      'section.identity': 'Machine identity',
      'identity.clientId': 'Client ID',
      'identity.clientSecret': 'Client secret',
      'identity.hint': 'Stored in this device credential store; used only to log in to Infisical.',
      'section.tokens': 'Access tokens',
      'section.policy': 'Store policy',
      'policy.readOnly': 'Read-only (block all writes)',
      'policy.readOnlyShort': 'Read-only',
      'policy.writableShort': 'Writes allowed',
      'policy.blocked': 'Blocked root fields',
      'policy.blockedHint': 'One GraphQL root field per line. Applies to queries as well as writes.',
      'policy.documentKb': 'Document limit (KiB)',
      'policy.variablesKb': 'Variables limit (KiB)',
      'policy.timeoutMin': 'Approval timeout (minutes)',
      'policy.minutes': 'min',
      'policy.save': 'Save policy',
      'policy.saved': 'Policy saved',
      'policy.reset': 'Restore defaults',
      'policy.editHint': 'Applies to the next Agent call; no restart needed.',
      'section.infisical': 'Infisical',
      'token.read': 'Read-only access token',
      'token.write': 'Write access',
      'token.save': 'Save',
      'token.clear': 'Clear',
      'token.configured': 'configured',
      'token.missing': 'not set',
      'token.placeholder': 'Paste a token',
      'token.saved': 'Token saved',
      'token.managed': 'managed by Infisical',
      'token.externalHint': 'Read on demand from Infisical; edit it there.',
      'risk.write': 'write',
      'risk.destructive': 'destructive',
      'risk.publish': 'publish',
      'risk.bulk': 'bulk',
      'risk.large': 'large',
      'risk.introspection': 'introspection',
      'risk.unresolved-variable': 'unresolved variable',
      'status.ok': 'ok',
      'status.error': 'error',
      'status.rejected': 'rejected',
      'status.timeout': 'timeout',
      'status.cancelled': 'cancelled',
      'status.running': 'running',
      'status.loading': 'loading',
      'decision.auto': 'read: auto',
      'decision.auto-approved': 'direct (policy)',
      'decision.approved': 'approved',
      'decision.rejected': 'rejected',
      'decision.timeout': 'timeout',
      'decision.cancelled': 'cancelled',
      'decision.manual': 'manual run',
      'note.writeWarning': 'This is a write operation. Approval binds to the exact document and variables below.',
      'note.manualWrite': 'This is a write operation. Clicking Run now uses the write token immediately.',
      'note.noWriteToken': 'No write token is configured for this store; mutations will fail before approval.',
      'note.noReadToken': 'No read token is configured for this store; queries will fail.',
      'form.name': 'Tool name (shopify_ prefix added if missing)',
      'form.title': 'Display title',
      'form.description': 'Description shown to the model',
      'form.variable': 'Variable',
      'form.type': 'Type',
      'form.value': 'Current value',
      'form.exposed': 'Expose',
      'form.paramDescription': 'Parameter description',
      'form.save': 'Save',
      'form.saving': 'Saving…',
      'form.running': 'Running…',
      'form.invokeVariables': 'Parameters',
      'form.required': 'required',
      'error.title': 'The panel could not refresh',
      'error.save': 'Save failed',
      'error.decide': 'Decision failed',
      'error.invoke': 'Run failed',
      'error.load': 'Load failed',
      'misc.noStore': 'No Shopify store is configured.',
      'misc.storeFileHint': 'Add your Shopify domain and credentials in Settings.',
      'misc.pendingHint': 'The agent is waiting for your decision.',
      'misc.saved': 'Saved',
      'misc.select': 'Select an item',
      'misc.bytes': 'bytes',
    }

    const ZH = {
      'mutations.group.draftOrder': '草稿订单',
      'mutations.group.orderEdit': '订单编辑',
      'mutations.group.order': '订单',
      'mutations.group.productVariant': '商品变体',
      'mutations.group.product': '商品',
      'mutations.group.inventory': '库存',
      'mutations.group.discount': '折扣',
      'mutations.group.customer': '客户',
      'mutations.group.fulfillment': '履约',
      'mutations.group.refund': '退款',
      'mutations.group.return': '退货',
      'mutations.group.collection': '商品系列',
      'mutations.group.metafield': '元字段',
      'mutations.group.metaobject': '元对象',
      'mutations.group.file': '文件',
      'mutations.group.page': '页面',
      'mutations.group.blog': '博客',
      'mutations.group.article': '文章',
      'mutations.group.menu': '菜单',
      'mutations.group.theme': '模板',
      'mutations.group.market': '市场',
      'mutations.group.delivery': '配送',
      'mutations.group.shipping': '配送',
      'mutations.group.payment': '支付',
      'mutations.group.subscription': '订阅',
      'mutations.group.giftCard': '礼品卡',
      'mutations.group.company': '公司',
      'mutations.group.catalog': '目录',
      'mutations.group.webhook': 'Webhook',
      'mutations.group.location': '地点',
      'mutations.group.priceList': '价格表',
      'mutations.group.checkout': '结账',
      'mutations.group.cart': '购物车',
      'mutations.group.app': '应用',
      'mutations.group.shop': '店铺',
      'mutations.group.storefront': '店面',
      'mutations.group.other': '其他',
      'policy.autoTitle': '无需审批、直接执行的写操作',
      'policy.autoHint': '按 Admin API 的 mutation 根字段选择。只有勾选的端点会跳过审批，其他写操作仍会询问。',
      'policy.autoWarning': '直接执行会立即使用写令牌，请只选择你信任的端点。',
      'policy.autoSearch': '搜索端点',
      'policy.autoSelected': '直接执行',
      'policy.autoClear': '全部改为需审批',
      'policy.autoEmpty': '没有匹配的端点。',
      'policy.autoManual': '手动添加端点',
      'policy.autoAdd': '添加',
      'policy.autoUnknown': '手动添加的端点',
      'policy.autoCatalogError': '无法加载 mutation 端点',
      'policy.autoCatalogHint': '加载实时端点列表需要该店铺的只读令牌。',
      'policy.autoCount': '已选择',
      'policy.autoLoading': '正在加载 Admin API 端点…',
      'settings.policyNeedsStore': '店铺策略按店铺生效。先添加店铺，再在这里修改该店铺的策略。',
      'settings.envToken': '来自环境变量',
      'settings.tokenFallback': '本机保存的令牌已移除，但仍有其他来源提供此令牌。',
      'policy.blockOrderCancel': '取消订单',
      'policy.blockProductDelete': '删除商品',
      'action.backList': '返回列表',
      'action.retry': '重试',
      'action.reviewRun': '核对写操作',
      'label.disabled': '仅手动执行',
      'action.toolManagement': '管理工具',
      'settings.manage': '店铺管理',
      'settings.readAccess': '只读权限',
      'settings.retry': '重试',
      'settings.secretPathPrefix': '密钥路径前缀',
      'tab.title': 'Shopify',
      'tab.guide': '审批 Shopify 写操作，管理已保存的 GraphQL 工具',
      'tab.pending': '待审批',
      'tab.history': '历史',
      'tab.tools': '工具',
      'tab.policy': '设置',
      'empty.pending': '没有等待审批的写操作。',
      'empty.history': '还没有执行过 GraphQL。',
      'empty.readReady': '只读查询无需审批。需要写入时再配置写权限。',
      'empty.tools': '还没有保存的工具。先执行一次，然后在历史里保存。',
      'header.pendingCount': '待批',
      'header.read': '读',
      'header.write': '写',
      'header.configured': '已配置',
      'header.missing': '未配置',
      'header.infisical': 'Infisical',
      'action.approve': '批准并执行',
      'action.reject': '拒绝',
      'action.save': '保存为工具',
      'action.run': '立即执行',
      'action.enable': '允许 Agent 调用',
      'action.disable': '停用 Agent 调用',
      'action.delete': '删除',
      'action.confirmDelete': '确认删除',
      'action.cancel': '取消',
      'action.viewDocument': '原始 GraphQL',
      'action.openSettings': '打开设置',
      'action.clearHistory': '清空历史',
      'history.confirmClear': '清空当前账号所有店铺的执行历史？此操作无法撤销，审计日志和已保存的工具会保留。',
      'history.cleared': '历史已清空',
      'history.total': '执行记录',
      'operation.query': '查询',
      'operation.mutation': '写操作',
      'label.selection': '字段',
      'label.summary': '摘要',
      'label.store': '店铺',
      'label.operation': '操作',
      'label.created': '创建时间',
      'label.expires': '过期时间',
      'label.resources': '资源',
      'label.variables': '变量',
      'label.fields': '字段',
      'label.risk': '风险',
      'label.requestId': '请求',
      'label.duration': '耗时',
      'label.decision': '决策',
      'label.status': '状态',
      'label.params': '参数',
      'label.result': '结果',
      'label.fixed': '固定值',
      'label.expose': '暴露为参数',
      'label.description': '描述',
      'label.name': '工具名',
      'label.title': '标题',
      'label.operationType': '类型',
      'label.enabled': 'Agent 可用',
      'label.readOnly': '只读',
      'label.blocked': '禁止字段',
      'label.policyPath': '文件',
      'label.policyHash': '哈希',
      'section.stores': '店铺',
      'settings.backToStore': '返回店铺设置',
      'settings.storeLoading': '店铺已保存，正在更新列表…',
      'settings.vaultShared': '这是当前 DSH 用户的共享连接，只读 access_token 不使用它。',
      'settings.storeAdvanced': '高级设置与店铺管理',
      'settings.readSave': '保存只读令牌',
      'settings.readPlaceholder': '粘贴 Shopify access_token',
      'settings.writeSave': '保存写令牌',
      'settings.replaceToken': '粘贴新令牌可替换',
      'settings.writeManaged': '此店铺由 bundle 配置管理。',
      'settings.vaultMissingConnection': '未配置 Infisical 连接',
      'settings.vaultMissingIdentity': '机器身份未配齐',
      'settings.vaultUnverified': '未验证密钥',
      'settings.writeEnabled': '已启用写令牌来源，请单独配置凭据。',
      'settings.enableWrite': '启用写令牌来源',
      'settings.writeDisabled': '未启用',
      'settings.writeHint': '仅用于写操作。Agent 写入仍需审批，不需要读令牌。',
      'settings.readHint': '用于 Shopify 查询，无需审批，也不用配置写权限。',
      'settings.writeTokenInput': '写入 access_token',
      'settings.advanced': '高级设置',
      'settings.settingsFile': '店铺配置文件',
      'settings.configureVault': '配置 Infisical',
      'settings.vaultPath': '写令牌位置',
      'settings.vaultUnavailable': '使用 Infisical 写令牌前，请先保存连接参数。',
      'settings.confirmRemove': '只移除店铺配置；凭据、历史和已保存工具会保留，也不会撤销 Shopify 令牌。确定移除？',
      'settings.confirmClear': '确定清除 Infisical 连接？',
      'settings.confirmClearToken': '确定清除已保存的令牌？',
      'settings.tokenCleared': '令牌已清除',
      'settings.vaultInUse': '清除连接前，请先移除使用此 Vault 的店铺。',
      'settings.tokenHint': '保存到本机凭据库，保存后不再显示。',
      'settings.configureTokens': '店铺已添加，可以保存只读 access_token。',
      'settings.badDomain': '请输入有效的 myshopify.com 域名。',
      'settings.badStoreKey': '用 1–41 位小写字母、数字、连字符或下划线，首位须为字母或数字。',
      'settings.existingStoreKey': '此本地标识已被使用。',
      'settings.baseUrl': '服务地址',
      'settings.projectId': '项目 ID',
      'settings.environment': '环境',
      'settings.pathPrefix': '密钥路径前缀',
      'settings.clientIdRef': 'Client ID 引用名',
      'settings.clientSecretRef': 'Client Secret 引用名',
      'store.empty': '先添加店铺，再保存只读 access_token。写权限可选。',
      'store.configManaged': 'bundle 配置',
      'store.remove': '移除',
      'store.add': '添加店铺',
      'store.addButton': '添加店铺并继续',
      'store.removed': '店铺已移除',
      'store.id': '本地店铺标识',
      'store.idHint': '默认取域名前缀。复用旧写令牌时，填旧项目使用的标识。',
      'store.domain': 'Shopify 店铺域名',
      'store.label': '显示名（选填）',
      'store.apiVersion': 'API 版本',
      'store.writeProvider': '写令牌从哪里读取',
      'store.local': '本机凭据库',
      'infisical.configured': '连接参数已保存，实际用到 Vault 时才会验证身份。',
      'infisical.missing': '要使用 Vault 中的写令牌，请先在这里配置 Infisical。',
      'infisical.save': '保存连接',
      'infisical.clear': '清除',
      'infisical.saved': '连接已保存',
      'infisical.cleared': '连接已清除',
      'section.identity': '机器身份',
      'identity.clientId': 'Client ID',
      'identity.clientSecret': 'Client secret',
      'identity.hint': '存在本机凭据库，仅用于登录 Infisical。',
      'section.tokens': '访问 token',
      'section.policy': '店铺策略',
      'policy.readOnly': '只读模式（禁止所有写操作）',
      'policy.readOnlyShort': '只读',
      'policy.writableShort': '允许写入',
      'policy.blocked': '禁止的根字段',
      'policy.blockedHint': '每行一个 GraphQL 根字段。查询和写操作都会检查此名单。',
      'policy.documentKb': '文档上限（KiB）',
      'policy.variablesKb': '变量上限（KiB）',
      'policy.timeoutMin': '审批超时（分钟）',
      'policy.minutes': '分钟',
      'policy.save': '保存策略',
      'policy.saved': '策略已保存',
      'policy.reset': '恢复默认值',
      'policy.editHint': '对下一次 Agent 调用生效，无需重启。',
      'section.infisical': 'Infisical',
      'token.read': '只读 access_token',
      'token.write': '写权限',
      'token.save': '保存',
      'token.clear': '清除',
      'token.configured': '已配置',
      'token.missing': '未配置',
      'token.placeholder': '粘贴令牌',
      'token.saved': 'Token 已保存',
      'token.managed': '由 Infisical 管理',
      'token.externalHint': '按需从 Infisical 读取；请到 Infisical 修改。',
      'risk.write': '写操作',
      'risk.destructive': '破坏性',
      'risk.publish': '发布',
      'risk.bulk': '批量',
      'risk.large': '体积大',
      'risk.introspection': '内省',
      'risk.unresolved-variable': '变量未解析',
      'status.ok': '成功',
      'status.error': '错误',
      'status.rejected': '已拒绝',
      'status.timeout': '已超时',
      'status.cancelled': '已取消',
      'status.running': '执行中',
      'status.loading': '加载中',
      'decision.auto': '只读：自动执行',
      'decision.auto-approved': '直接执行（策略）',
      'decision.approved': '已批准',
      'decision.rejected': '已拒绝',
      'decision.timeout': '超时',
      'decision.cancelled': '已取消',
      'decision.manual': '手动执行',
      'note.writeWarning': '这是写操作。批准只对下面这份文档和变量生效，执行前请确认。',
      'note.manualWrite': '这是写操作。点击“立即执行”会立刻使用写 token。',
      'note.noWriteToken': '该店铺没有配置写 token；写操作会在审批之前失败。',
      'note.noReadToken': '该店铺没有配置读 token；查询会失败。',
      'form.name': '工具名（缺少 shopify_ 前缀会自动补上）',
      'form.title': '显示标题',
      'form.description': '给模型看的描述',
      'form.variable': '变量',
      'form.type': '类型',
      'form.value': '当前值',
      'form.exposed': '暴露',
      'form.paramDescription': '参数描述',
      'form.save': '保存',
      'form.saving': '保存中…',
      'form.running': '执行中…',
      'form.invokeVariables': '参数',
      'form.required': '必填',
      'error.title': '面板刷新失败',
      'error.save': '保存失败',
      'error.decide': '决策失败',
      'error.invoke': '执行失败',
      'error.load': '加载失败',
      'misc.noStore': '还没有配置 Shopify 店铺。',
      'misc.storeFileHint': '在设置里添加 Shopify 店铺域名和凭据。',
      'misc.pendingHint': 'Agent 正在等待你的决定。',
      'misc.saved': '已保存',
      'misc.select': '请选择一项',
      'misc.bytes': '字节',
    }

    const STYLE = `
/* Sidebar UI: one reading column, quiet separators, native host colors. */
.sq-root { --sq-line:var(--dsw-alias-border-l1); --sq-muted:var(--dsw-alias-label-secondary); --sq-fg:var(--dsw-alias-label-primary); --sq-surface:var(--dsw-alias-card-fill); display:flex; flex-direction:column; height:100%; min-height:0; min-width:0; color:var(--sq-fg); font:inherit; font-size:13px; line-height:1.5; container-type:inline-size; }
.sq-root *, .sq-root *::before, .sq-root *::after { box-sizing:border-box; }
.sq-root [hidden] { display:none !important; }
.sq-header { flex:none; padding:3px 14px 0; border-bottom:1px solid var(--sq-line); }
.sq-title-row, .sq-toolbar, .sq-actions, .sq-chips, .sq-settings-head { display:flex; align-items:center; flex-wrap:wrap; gap:8px; }
.sq-title-row { margin-bottom:10px; }
.sq-title, .sq-settings-title, .sq-summary { margin:0; color:var(--sq-fg); font-weight:600; overflow-wrap:anywhere; }
.sq-title { font-size:18px; letter-spacing:-.025em; }
.sq-settings-title,.sq-summary { font-size:15px; line-height:1.45; }
.sq-tabs { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); }
.sq-tab { background:none; appearance:none; border:0; border-bottom:2px solid transparent; color:var(--sq-muted); padding:9px 2px; font:inherit; cursor:pointer; }
.sq-tab.active,.sq-tab[aria-selected=true] { color:var(--sq-fg); font-weight:600; border-bottom-color:var(--dsw-alias-brand-primary); }
.sq-count,.sq-chip,.sq-badge,.sq-settings-status { display:inline-block; font-size:12px; line-height:1.5; border-radius:4px; background:var(--dsw-alias-interactive-bg-active); color:var(--sq-muted); padding:1px 6px; overflow-wrap:anywhere; }
.sq-count { margin-inline-start:4px; }
.sq-body { flex:1; min-height:0; min-width:0; padding:16px 14px 24px; overflow:auto; scrollbar-gutter:stable; }
.sq-list { display:grid; min-width:0; }
.sq-list-item, .sq-card.clickable { display:block; width:100%; appearance:none; border:0; border-bottom:1px solid var(--sq-line); background:none; text-align:start; font:inherit; color:inherit; padding:12px 4px; cursor:pointer; overflow-wrap:anywhere; }
.sq-list-item { display:flex; align-items:center; justify-content:space-between; gap:12px; }
.sq-list-item > :first-child { min-width:0; }.sq-list-item .sq-summary,.sq-list-item .sq-meta { display:block; }.sq-list-item .sq-meta { margin-bottom:0; }.sq-list-item > [aria-hidden] { color:var(--sq-muted); font-size:20px; }
.sq-list-item:hover,.sq-card.clickable:hover,.sq-tab:hover { background:var(--dsw-alias-interactive-bg-hover); }
.sq-card { min-width:0; padding:14px 0 16px; }.sq-card > .sq-summary:first-child { font-size:17px; margin-bottom:10px; }
.sq-card > details { border-bottom:1px solid var(--sq-line); padding-block:3px; }
.sq-root button[data-back] { min-height:30px; color:var(--sq-muted); background:transparent; padding:2px 4px; border-color:transparent; }
.sq-row { display:flex; gap:12px; align-items:baseline; margin:6px 0; }
.sq-k { flex:0 0 auto; color:var(--sq-muted); }
.sq-v { min-width:0; flex:1; overflow-wrap:anywhere; }
.sq-meta,.sq-note,.sq-check,.sq-field > span { color:var(--sq-muted); font-size:12px; overflow-wrap:anywhere; }
.sq-meta,.sq-note { margin:4px 0; }
.sq-chips { gap:4px; margin:6px 0; }
.sq-chip.red,.sq-btn.danger { color:var(--dsw-alias-state-error-primary); }
.sq-chip.amber { color:var(--dsw-alias-state-warn-label); background:var(--dsw-alias-state-warn-tertiary); }
.sq-warn,.sq-error,.sq-notice { margin:10px 0; border-inline-start:3px solid; padding:8px 10px; overflow-wrap:anywhere; }
.sq-warn { border-color:var(--dsw-alias-state-warn-primary); color:var(--dsw-alias-state-warn-label); background:var(--dsw-alias-state-warn-tertiary); }
.sq-error { color:var(--dsw-alias-state-error-primary); }
.sq-notice { border-color:var(--dsw-alias-brand-primary); background:var(--dsw-alias-interactive-bg-active); }
.sq-pre,.sq-tree-name,.sq-textarea { font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace; }
.sq-pre { margin:8px 0; max-height:280px; max-width:100%; overflow:auto; font-size:12px; line-height:1.55; padding:10px; background:var(--dsw-alias-bg-layer-1); border:1px solid var(--sq-line); border-radius:6px; }
.sq-token-k { color:var(--dsw-alias-json-tree-keyword); }.sq-token-s { color:var(--dsw-alias-json-tree-string); }.sq-token-v { color:var(--dsw-alias-json-tree-property); }.sq-token-c { color:var(--sq-muted); font-style:italic; }.sq-token-n { color:var(--dsw-alias-json-tree-number); }
.sq-actions { margin:10px 0 0; }
.sq-btn,.sq-settings-nav button { min-height:34px; max-width:100%; padding:5px 11px; border-radius:6px; font:inherit; color:var(--sq-fg); background:transparent; border:1px solid var(--dsw-alias-border-l2); cursor:pointer; }
.sq-btn:hover:not(:disabled),.sq-settings-nav button:hover { background:var(--dsw-alias-interactive-bg-hover); }
.sq-btn.primary { background:var(--dsw-alias-button-primary-fill); border-color:transparent; color:var(--dsw-alias-label-primary-foreground); }
.sq-btn.primary:hover:not(:disabled) { background:var(--dsw-alias-button-primary-hover); }
.sq-btn:disabled { opacity:.5; cursor:default; }.sq-btn.link { color:var(--dsw-alias-link); border-color:transparent; padding-inline:3px; }
.sq-empty { color:var(--sq-muted); padding:32px 8px; text-align:center; }
.sq-field { display:grid; min-width:0; gap:5px; margin:8px 0; }
.sq-input,.sq-select,.sq-textarea { min-width:0; width:100%; min-height:36px; border:1px solid var(--dsw-alias-border-l2); border-radius:6px; background:var(--dsw-alias-bg-layer-1); color:var(--sq-fg); font:inherit; padding:6px 9px; }
.sq-textarea { min-height:68px; resize:vertical; }
.sq-select { color-scheme:light; } body[data-ds-dark-theme] .sq-select { color-scheme:dark; }
.sq-root :is(button,input,select,textarea,summary,a):focus-visible { outline:2px solid var(--dsw-alias-brand-primary); outline-offset:2px; }
.sq-var-row,.sq-settings-picker { display:flex; gap:8px; flex-wrap:wrap; align-items:end; }
.sq-var-row .sq-field,.sq-settings-picker .sq-field { flex:1 1 12rem; }
.sq-check { display:flex; gap:8px; align-items:center; }.sq-check input { accent-color:var(--dsw-alias-brand-primary); }
.sq-tree { border-left:1px solid var(--sq-line); padding-left:10px; margin-top:4px; }.sq-tree-name { font-size:12px; overflow-wrap:anywhere; }
.sq-divider { height:1px; background:var(--sq-line); margin:14px 0; }.sq-toolbar { margin-bottom:12px; justify-content:space-between; }
.sq-root summary { cursor:pointer; padding:6px 0; }.sq-root details[open] > summary { margin-bottom:6px; }
.sq-settings,.sq-settings-form,.sq-settings-advanced { display:grid; gap:12px; min-width:0; }
.sq-settings-panel,.sq-settings-page,.sq-settings-main,.sq-settings-section { min-width:0; }
.sq-settings-form { margin-top:10px; }.sq-settings .sq-field,.sq-settings .sq-actions { margin:0; }
.sq-settings-picker { padding-bottom:12px; border-bottom:1px solid var(--sq-line); }
.sq-settings-nav { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:2px; padding:3px; margin:0 0 16px; border:1px solid var(--sq-line); border-radius:8px; }
.sq-settings-nav button { min-height:32px; padding:4px 2px; font-size:12px; border-color:transparent; color:var(--sq-muted); }
.sq-settings-nav button[aria-pressed=true] { font-weight:600; background:var(--dsw-alias-interactive-bg-active); color:var(--sq-fg); }
.sq-settings-head { justify-content:space-between; margin-bottom:6px; }.sq-settings code { overflow-wrap:anywhere; }
.sq-mutation-picker { display:grid; gap:8px; min-width:0; }
.sq-mutation-add { display:flex; gap:6px; align-items:center; }
.sq-mutation-add .sq-input { flex:1 1 auto; }
.sq-mutation-groups { display:grid; gap:2px; max-height:360px; overflow:auto; border:1px solid var(--sq-line); border-radius:6px; padding:2px 8px; }
.sq-mutation-row { display:flex; gap:8px; align-items:flex-start; padding:6px 0; border-bottom:1px solid var(--sq-line); }
.sq-mutation-row:last-child { border-bottom:0; }
.sq-mutation-text { display:grid; gap:2px; min-width:0; }
.sq-mutation-name { font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace; font-size:12px; overflow-wrap:anywhere; }
.sq-mutation-desc { color:var(--sq-muted); font-size:11px; line-height:1.45; }
.sq-mutation-unknown { display:grid; gap:4px; }
.sq-settings-policy-grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(min(135px,100%),1fr)); gap:10px; }
@container (max-width:320px) { .sq-body { padding:12px 9px 20px; }.sq-header { padding-inline:9px; }.sq-settings-nav { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); }.sq-tab { font-size:12px; } }

`

    /**
     * Fetch JSON and surface the Host's code/message on failure.
     * @param {string} url - relative URL.
     * @param {RequestInit} [init] - fetch options.
     * @returns parsed JSON.
     */
    async function requestJson(url, init) {
      const response = await fetch(url, init)
      const data = await response.json().catch(() => null)
      if (!response.ok) {
        const error = new Error(data?.message || `HTTP ${response.status}`)
        error.code = data?.code
        throw error
      }
      return data
    }

    /**
     * POST one JSON body.
     * @param {string} route - route under the plugin prefix.
     * @param {object} body - JSON body.
     * @returns parsed JSON.
     */
    function post(route, body) {
      return requestJson(`${API}${route}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
    }

    /**
     * Read a field from a lazy tool argument reader without throwing.
     * @returns text or an empty string.
     */
    function formatTime(value) {
      if (typeof value !== 'string') return ''
      const date = new Date(value)
      return Number.isNaN(date.getTime()) ? value : date.toLocaleString()
    }

    /** @returns pretty JSON with a length cap. */
    function pretty(value, max = 4000) {
      let text
      try {
        text = JSON.stringify(value, null, 2)
      } catch {
        text = String(value)
      }
      if (text === undefined) return ''
      return text.length > max ? `${text.slice(0, max)}…[truncated]` : text
    }

    /** @returns a short single-line value. */
    function inline(value) {
      if (typeof value === 'string') return value.length > 160 ? `${value.slice(0, 160)}…` : value
      const text = pretty(value, 160)
      return text.replace(/\s+/g, ' ').trim()
    }

    /**
     * Build a tiny observable store.
     * @returns get/set/subscribe.
     */
    function createStore() {
      let snapshot = { status: 'loading', data: null, error: null }
      const listeners = new Set()
      return {
        get: () => snapshot,
        set: next => {
          snapshot = next
          for (const listener of listeners) listener()
        },
        subscribe: listener => {
          listeners.add(listener)
          return () => listeners.delete(listener)
        },
      }
    }

    /**
     * Subscribe a component to a store.
     * @param store - observable store.
     * @returns current snapshot.
     */
    function useSnapshot(store) {
      const [snapshot, setSnapshot] = React.useState(store.get())
      React.useEffect(() => {
        const unsubscribe = store.subscribe(() => setSnapshot(store.get()))
        return () => {
          unsubscribe()
        }
      }, [store])
      return snapshot
    }

    /**
     * Load one detail resource on selection.
     * @param route - route name.
     * @param id - selected id.
     * @param key - payload key.
     * @returns detail value.
     */
    function useDetail(route, id, key) {
      const [result, setResult] = React.useState(null)
      React.useEffect(() => {
        if (!id) { setResult(null); return }
        let active = true
        requestJson(`${API}${route}?id=${encodeURIComponent(id)}`)
          .then(data => { if (active) setResult({ id, detail: data[key] ?? null, error: null }) })
          .catch(error => { if (active) setResult({ id, detail: null, error: error.message }) })
        return () => { active = false }
      }, [route, id, key])
      return result && result.id === id ? result : { detail: null, error: null }
    }

    /**
     * Highlight a GraphQL document without trusting it as HTML.
     * @param document - GraphQL text.
     * @returns React nodes.
     */
    function highlight(document) {
      const pattern = /("(?:\\.|[^"\\])*"|#[^\n]*|\$[A-Za-z_][A-Za-z0-9_]*|\b(?:query|mutation|fragment|on|true|false|null)\b|\b\d+(?:\.\d+)?\b)/g
      const parts = String(document ?? '').split(pattern)
      return parts.map((part, index) => {
        if (part === '') return null
        let className = ''
        if (part.startsWith('"')) className = 'sq-token-s'
        else if (part.startsWith('#')) className = 'sq-token-c'
        else if (part.startsWith('$')) className = 'sq-token-v'
        else if (/^(query|mutation|fragment|on|true|false|null)$/.test(part)) className = 'sq-token-k'
        else if (/^\d/.test(part)) className = 'sq-token-n'
        return className === ''
          ? part
          : h('span', { key: index, className }, part)
      })
    }

    /**
     * The Shopify tab glyph: a shopping bag with a small node graph inside.
     * Monochrome and currentColor so it follows the host theme.
     * @param props - size and optional class from the slot or guide renderer.
     * @returns inline SVG.
     */
    function ShopifyGlyph(props) {
      const size = props?.size ?? 16
      return h('svg', {
        width: size,
        height: size,
        viewBox: '0 0 20 20',
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 1.4,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        className: props?.className,
        'aria-hidden': true,
        style: { flex: 'none', display: 'block' },
      },
      h('path', { d: 'M4.5 7.5h11l-1 8.4a1.6 1.6 0 0 1-1.6 1.4H7.1a1.6 1.6 0 0 1-1.6-1.4L4.5 7.5Z' }),
      h('path', { d: 'M7.4 7.5V6a2.6 2.6 0 0 1 5.2 0v1.5' }),
      h('path', { d: 'M9.8 12.2 12 13.4' }),
      h('circle', { cx: '8.6', cy: '11.4', r: '1.4', fill: 'currentColor', stroke: 'none' }),
      h('circle', { cx: '12.4', cy: '13.6', r: '1.1', fill: 'currentColor', stroke: 'none' }),
      )
    }

    function Chip({ tone, children }) {
      return h('span', { className: `sq-chip ${tone ?? ''}` }, children)
    }

    function Empty({ children }) {
      return h('div', { className: 'sq-empty' }, children)
    }

    function Row({ label, children }) {
      return h('div', { className: 'sq-row' }, h('span', { className: 'sq-k' }, label), h('div', { className: 'sq-v' }, children))
    }

    function Field({ label, children }) {
      return h('label', { className: 'sq-field' }, h('span', null, label), children)
    }

    function Tree({ node, t }) {
      if (node === null || typeof node !== 'object') return null
      return h('div', { className: 'sq-tree-node' },
        h('div', { className: 'sq-tree-name' }, node.name),
        Array.isArray(node.children) && node.children.length > 0
          ? h('div', { className: 'sq-tree' }, node.children.map((child, index) => h(Tree, { key: index, node: child, t })))
          : null,
      )
    }

    /**
     * Build the panel component bound to the plugin's store and refresh.
     * @param ctx - client context.
     * @param store - state store.
     * @param refresh - state refresh function.
     * @returns panel component.
     */
    function makePanel(ctx, store, refresh) {
      /**
       * The panel shell. All hooks live here; detail views are separate
       * components so their own hooks keep stable identities.
       */
      function Panel(props) {
        const t = props.t ?? (key => key)
        const snapshot = useSnapshot(store)
        const data = snapshot.data
        const [tab, setTab] = React.useState('pending')
        const [selected, setSelected] = React.useState(null)
        const [settingsVisited, setSettingsVisited] = React.useState(false)
        const [notice, setNotice] = React.useState(null)
        const [confirmClear, setConfirmClear] = React.useState(false)
        const [clearing, setClearing] = React.useState(false)
        const [attempt, retry] = React.useReducer(n => n + 1, 0)
        const listFocus = React.useRef(null)
        const bodyRef = React.useRef(null)
        const pending = data?.pending ?? []
        const history = data?.history ?? []
        const tools = data?.tools ?? []
        const stores = data?.stores ?? []
        const hasReadSource = stores.some(row => row.read?.configured || row.read?.provider === 'infisical')
        const needsWriteSetup = !stores.some(row => row.write?.configured || row.write?.provider === 'infisical')
        function storeName(id) {
          const row = stores.find(store => store.id === id)
          return !row ? id : row.label && row.label !== row.id && row.label !== row.domain ? `${row.label} · ${row.domain}` : row.domain || id
        }
        const items = tab === 'pending' ? pending : tab === 'history' ? history : tools
        const current = items.find(item => item.id === selected)
        const detailId = current?.id ?? null
        React.useEffect(() => {
          if (selected && !detailId) setSelected(null)
        }, [selected, detailId])
        React.useEffect(() => {
          if (detailId) bodyRef.current?.querySelector('[data-back]')?.focus()
          else if (listFocus.current) {
            const previous = [...(bodyRef.current?.querySelectorAll('[data-item]') ?? [])].find(button => button.dataset.item === listFocus.current)
            previous?.focus()
            listFocus.current = null
          }
        }, [detailId])
        function navigate(next) {
          if (next === 'policy') setSettingsVisited(true)
          listFocus.current = null
          setSelected(null)
          setConfirmClear(false)
          setNotice(null)
          setTab(next)
        }
        async function clearHistory() {
          setClearing(true)
          try {
            await post('history-clear', {})
            setConfirmClear(false)
            setNotice({ kind: 'info', text: t('history.cleared') })
            await refresh()
          } catch (error) {
            setNotice({ kind: 'error', text: error.message })
          } finally { setClearing(false) }
        }
        function openSettings() {
          return h('button', { className: 'sq-btn', onClick: () => navigate('policy') }, t('action.openSettings'))
        }
        function list() {
          if (!items.length) return h(Empty, null,
            h('div', null, t(tab === 'pending' && !stores.length ? 'misc.noStore' : `empty.${tab}`)),
            tab === 'pending' && !stores.length ? h('div', { className: 'sq-note' }, t('misc.storeFileHint')) : null,
            tab === 'pending' && stores.length > 0 && needsWriteSetup ? h('div', { className: 'sq-note' }, t(hasReadSource ? 'empty.readReady' : 'note.noReadToken')) : null,
            tab === 'pending' && needsWriteSetup ? openSettings() : null,
            tab === 'tools' ? h('button', { className: 'sq-btn', onClick: () => navigate('history') }, t('tab.history')) : null,
          )
          return h(React.Fragment, null,
            tab === 'history' ? h('div', { className: 'sq-toolbar' },
              h('span', { className: 'sq-note' }, `${t('history.total')}: ${history.length}`),
              !confirmClear ? h('button', { className: 'sq-btn', onClick: () => setConfirmClear(true) }, t('action.clearHistory')) : null,
            ) : null,
            tab === 'history' && confirmClear ? h('div', { className: 'sq-warn' }, t('history.confirmClear'),
              h('div', { className: 'sq-actions' },
                h('button', { className: 'sq-btn', disabled: clearing, onClick: () => setConfirmClear(false) }, t('action.cancel')),
                h('button', { className: 'sq-btn danger', disabled: clearing, onClick: clearHistory }, t('action.clearHistory')),
              )) : null,
            h('div', { className: 'sq-list' }, items.map(item => {
              const title = tab === 'tools' ? item.title || item.name : item.summary || item.operationName
              const meta = [storeName(item.storeId), ...(tab === 'tools' ? [t(`operation.${item.operationType}`), t(item.enabled ? 'label.enabled' : 'label.disabled')]
                : tab === 'pending' ? [...(item.risk ?? []).filter(risk => risk !== 'write').map(risk => t(`risk.${risk}`)), formatTime(item.createdAt)]
                  : [t(`status.${item.status}`), formatTime(item.at)])].filter(Boolean).join(' · ')
              return h('button', { key: item.id, type: 'button', className: 'sq-list-item', 'data-item': item.id, disabled: clearing, onClick: () => {
                listFocus.current = item.id; setNotice(null); setConfirmClear(false); setSelected(item.id)
              } }, h('span', null, h('span', { className: 'sq-summary' }, title), h('span', { className: 'sq-meta' }, meta)), h('span', { 'aria-hidden': true }, '›'))
            })),
          )
        }
        return h('div', { className: 'sq-root' },
          h('div', { className: 'sq-header' }, h('nav', { className: 'sq-tabs', 'aria-label': t('tab.title') }, ['pending','history','tools','policy'].map(key => h('button', {
            key, type: 'button', className: `sq-tab ${tab === key ? 'active' : ''}`, 'aria-current': tab === key ? 'page' : undefined,
            onClick: () => { if (tab !== key) navigate(key) },
          }, t(`tab.${key}`), key === 'pending' && pending.length > 0 ? h('span', { className: 'sq-count' }, pending.length) : null)))),
          h('div', { className: 'sq-body', ref: bodyRef },
            snapshot.error ? h('div', { className: 'sq-error', role: 'alert' }, `${t('error.title')}: ${snapshot.error}`, ' ', h('button', { className: 'sq-btn', onClick: refresh }, t('action.retry'))) : null,
            notice ? h('div', { className: notice.kind === 'error' ? 'sq-error' : 'sq-note', role: 'status' }, notice.text) : null,
            !data && !snapshot.error ? h(Empty, null, t('status.loading')) : null,
            settingsVisited && data ? h('div', { hidden: tab !== 'policy' }, h(PolicyView, { stores, t, refresh, config: data.config })) : null,
            !data || tab === 'policy' ? null : !current ? list() : h(React.Fragment, null,
              h('button', { type: 'button', 'data-back': true, className: 'sq-btn', onClick: () => { setNotice(null); setSelected(null) } }, '‹ ', t('action.backList')),
              h(DetailPage, { key: `${tab}:${detailId}:${attempt}`, tab, item: current, storeLabel: storeName(current.storeId), t, refresh, setNotice, retry, stale: !!snapshot.error,
                onDecided: () => setSelected(null), onDeleted: () => setSelected(null), onSaved: tool => { setTab('tools'); setSelected(tool.id) },
              }),
            ),
          ),
        )
      }

      function DetailPage({ tab, item, storeLabel, t, refresh, setNotice, retry, stale, onDecided, onDeleted, onSaved }) {
        const route = tab === 'pending' ? 'request' : tab === 'tools' ? 'tool' : 'history'
        const { detail, error } = useDetail(route, item.id, tab === 'history' ? 'entry' : route)
        if (error) return h('div', { className: 'sq-error', role: 'alert' }, error, ' ', h('button', { className: 'sq-btn', onClick: retry }, t('action.retry')))
        if (detail?.id !== item.id) return h(Empty, null, t('status.loading'))
        if (tab === 'history') return h(HistoryDetail, { entry: detail, t, refresh, setNotice, onSaved })
        if (tab === 'tools') return h(ToolDetail, { tool: { ...detail, enabled: item.enabled }, t, refresh, setNotice, onDeleted })
        return h(RequestDetail, { request: detail, storeLabel, t, stale, onDecide: async (id, decision) => {
          try {
            await post('decide', { id, decision })
            onDecided()
            setNotice({ kind: 'info', text: `${t(decision === 'approve' ? 'decision.approved' : 'decision.rejected')}: ${detail.operationName}` })
            await refresh()
          } catch (error) { setNotice({ kind: 'error', text: `${t('error.decide')}: ${error.message}` }) }
        } })
      }

      /** One pending mutation: summary, resources, variables, tree, raw document, decision. */
      function RequestDetail({ request, storeLabel, t, onDecide, stale }) {
        const [busy, setBusy] = React.useState(null)
        const visual = request.visual ?? {}
        const canDecide = () => !busy && !stale && request.status === 'pending' && Date.parse(request.expiresAt) > Date.now()
        const answer = async decision => {
          if (!canDecide()) return
          setBusy(decision)
          try {
            await onDecide(request.id, decision)
          } finally {
            setBusy(null)
          }
        }
        return h('div', { className: 'sq-card' },
          h('div', { className: 'sq-summary' }, visual.summary ?? request.operationName),
          h('div', { className: 'sq-chips' },
            (visual.risk ?? []).map(risk => h(Chip, { key: risk, tone: risk === 'destructive' ? 'red' : risk === 'publish' ? 'amber' : risk === 'bulk' ? 'purple' : 'blue' }, t(`risk.${risk}`))),
          ),
          Row({ label: t('label.store'), children: storeLabel ?? request.storeId }),
          Row({ label: t('label.operation'), children: request.operationName }),
          Row({ label: t('label.expires'), children: formatTime(request.expiresAt) }),
          Array.isArray(visual.resources) && visual.resources.length > 0
            ? Row({ label: t('label.resources'), children: h('div', { className: 'sq-chips' }, visual.resources.map(resource => h(Chip, { key: resource.gid }, resource.label))) })
            : null,
          h('div', { className: 'sq-warn' }, t('note.writeWarning')),
          Array.isArray(visual.rootFields) && visual.rootFields.length > 0
            ? h('details', null,
              h('summary', null, t('label.fields')),
              visual.rootFields.map((field, index) => h('div', { key: index, className: 'sq-field' },
                h('div', { className: 'sq-summary' }, `${field.name}${field.label && field.label !== field.name ? ` · ${field.label}` : ''}`),
                Array.isArray(field.args) && field.args.length > 0
                  ? field.args.map((argument, argumentIndex) => h(Row, { key: argumentIndex, label: argument.name, children: h('span', { className: 'sq-meta' }, inline(argument.value ?? argument.raw)) }))
                  : null,
                Array.isArray(field.children) && field.children.length > 0
                  ? h(Tree, { node: { name: t('label.selection'), children: field.children }, t })
                  : null,
              )),
            )
            : null,
          h('details', null,
            h('summary', null, t('label.variables')),
            h('pre', { className: 'sq-pre' }, JSON.stringify(request.variables ?? {}, null, 2)),
          ),
          h('details', null,
            h('summary', null, t('action.viewDocument')),
            Row({ label: t('label.requestId'), children: request.id }),
            h('pre', { className: 'sq-pre' }, highlight(request.document)),
          ),
          h('div', { className: 'sq-actions' },
            h('button', { className: 'sq-btn', disabled: !canDecide(), onClick: () => { void answer('reject') } }, t('action.reject')),
            h('button', { className: 'sq-btn primary', disabled: !canDecide(), onClick: () => { void answer('approve') } }, t('action.approve')),
          ),
        )
      }

      /** One history entry plus the save-as-tool form. */
      function HistoryDetail({ entry, t, refresh, setNotice, onSaved }) {
        const [saving, setSaving] = React.useState(false)
        const [name, setName] = React.useState(defaultToolName(entry))
        const [title, setTitle] = React.useState(entry.summary || entry.operationName || defaultToolName(entry))
        const [description, setDescription] = React.useState('')
        const [exposed, setExposed] = React.useState(() => {
          const map = {}
          for (const variable of entry.variableDefs ?? []) map[variable.name] = true
          return map
        })
        const [descriptions, setDescriptions] = React.useState({})
        const savable = entry.status === 'ok' || entry.status === 'error'
        return h('div', { className: 'sq-card' },
          h('div', { className: 'sq-summary' }, entry.summary ?? entry.operationName),
          Row({ label: t('label.operation'), children: `${t(`operation.${entry.operationType}`)} ${entry.operationName}` }),
          Row({ label: t('label.store'), children: entry.storeId }),
          Row({ label: t('label.created'), children: formatTime(entry.at) }),
          Row({ label: t('label.status'), children: t(`status.${entry.status}`) }),
          Row({ label: t('label.decision'), children: t(`decision.${entry.decision}`) }),
          Row({ label: t('label.duration'), children: `${entry.durationMs ?? 0} ms` }),
          h('details', null,
            h('summary', { className: 'sq-note' }, t('action.viewDocument')),
            h('pre', { className: 'sq-pre' }, highlight(entry.document)),
          ),
          h('details', null, h('summary', null, t('label.variables')), h('pre', { className: 'sq-pre' }, JSON.stringify(entry.variables ?? {}, null, 2))),
          !savable ? null : h('details', null,
            h('summary', null, t('action.save')),
            Field({ label: t('form.name'), children: h('input', { className: 'sq-input', value: name, onChange: event => setName(event.target.value) }) }),
            Field({ label: t('form.title'), children: h('input', { className: 'sq-input', value: title, onChange: event => setTitle(event.target.value) }) }),
            Field({ label: t('form.description'), children: h('textarea', { className: 'sq-textarea', value: description, onChange: event => setDescription(event.target.value) }) }),
            (entry.variableDefs ?? []).length === 0 ? null : h('div', null,
              h('div', { className: 'sq-note' }, t('label.variables')),
              entry.variableDefs.map(variable => h('div', { key: variable.name, className: 'sq-field' },
                h('div', { className: 'sq-var-row' },
                  h('label', { className: 'sq-check' },
                    h('input', {
                      type: 'checkbox',
                      checked: exposed[variable.name] === true,
                      onChange: event => setExposed({ ...exposed, [variable.name]: event.target.checked }),
                    }),
                    `${t('form.exposed')} ${variable.name}`,
                  ),
                  h('span', { className: 'sq-meta' }, `${variable.type}${variable.required ? ` · ${t('form.required')}` : ''}`),
                ),
                exposed[variable.name] === true
                  ? h('input', {
                    className: 'sq-input',
                    placeholder: t('form.paramDescription'),
                    'aria-label': `${variable.name} · ${t('form.paramDescription')}`,
                    value: descriptions[variable.name] ?? '',
                    onChange: event => setDescriptions({ ...descriptions, [variable.name]: event.target.value }),
                  })
                  : h('div', { className: 'sq-note' }, `${t('label.fixed')}: ${inline(entry.variables?.[variable.name])}`),
              )),
            ),
            h('div', { className: 'sq-actions' },
              h('button', {
                className: 'sq-btn primary',
                disabled: saving || !name.trim(),
                onClick: async () => {
                  setSaving(true)
                  setNotice(null)
                  try {
                    const params = Object.entries(exposed)
                      .filter(([, checked]) => checked)
                      .map(([variable]) => ({ name: variable, description: descriptions[variable] ?? '' }))
                    const result = await post('save-tool', { historyId: entry.id, name, title, description, params })
                    setNotice({ kind: 'info', text: `${t('misc.saved')}: ${result.tool.name}` })
                    await refresh()
                    onSaved(result.tool)
                  } catch (error) {
                    setNotice({ kind: 'error', text: `${t('error.save')}: ${error.message}` })
                  } finally {
                    setSaving(false)
                  }
                },
              }, saving ? t('form.saving') : t('action.save')),
            ),
          ),
          Array.isArray(entry.errors) && entry.errors.length > 0
            ? h('div', { className: 'sq-error' }, entry.errors.map(item => item.message).join('\n'))
            : null,
        )
      }

      /** One saved tool: enable/disable, delete, and a parameterized manual run. */
      function ToolDetail({ tool, t, refresh, setNotice, onDeleted }) {
        const [busy, setBusy] = React.useState(null)
        const [values, setValues] = React.useState(() => Object.fromEntries((tool.variableDefs ?? [])
          .filter(variable => variable.required && variable.defaultValue != null)
          .map(variable => [variable.name, ['array', 'object', undefined].includes(variable.schema?.type)
            ? JSON.stringify(variable.defaultValue) : String(variable.defaultValue)])))
        const [result, setResult] = React.useState(null)
        const [review, setReview] = React.useState(null)
        const [confirmDelete, setConfirmDelete] = React.useState(false)
        const defs = new Map((tool.variableDefs ?? []).map(variable => [variable.name, variable]))
        const rows = (tool.params ?? []).map(param => ({ param, variable: defs.get(param.name) }))
        const defaults = Object.fromEntries((tool.variableDefs ?? []).filter(v => v.defaultValue !== undefined).map(v => [v.name, v.defaultValue]))
        const isMutation = tool.operationType === 'mutation'
        async function run(event) {
          event.preventDefault()
          if (busy) return
          setNotice(null)
          try {
            let parsed = review
            if (parsed === null) {
              parsed = Object.create(null)
              for (const { param, variable } of rows) {
                const raw = values[param.name]
                if (raw === undefined || raw === '') continue
                parsed[param.name] = parseInput(variable, raw)
              }
              if (isMutation) { setResult(null); setReview(parsed); return }
            }
            setBusy('run')
            setResult(null)
            const response = await post('invoke', { id: tool.id, variables: parsed })
            setResult(response.result)
            await refresh()
          } catch (error) { setNotice({ kind: 'error', text: `${t('error.invoke')}: ${error.message}` }) }
          finally { setBusy(null); if (review !== null) setReview(null) }
        }
        async function manage(action) {
          if (busy) return
          setBusy(action)
          setNotice(null)
          try {
            await post('tool', { action, id: tool.id, ...(action === 'update' ? { enabled: !tool.enabled } : {}) })
            if (action === 'delete') onDeleted()
            await refresh()
          } catch (error) { setNotice({ kind: 'error', text: error.message }) }
          finally { setBusy(null); setConfirmDelete(false) }
        }
        return h('div', { className: 'sq-card' },
          h('div', { className: 'sq-summary' }, tool.title || tool.name),
          tool.description ? h('div', { className: 'sq-note' }, tool.description) : null,
          Row({ label: t('label.store'), children: tool.storeId }),
          Row({ label: t('label.operation'), children: `${t(`operation.${tool.operationType}`)} · ${tool.operationName}` }),
          h('details', null, h('summary', null, t('action.viewDocument')), h('pre', { className: 'sq-pre' }, highlight(tool.document))),
          h('form', { onSubmit: run },
            review !== null ? h('div', { className: 'sq-warn' },
              t('note.manualWrite'), h('div', { className: 'sq-note' }, t('label.variables')), h('pre', { className: 'sq-pre' }, JSON.stringify({ ...defaults, ...tool.fixedVariables, ...review }, null, 2))) : null,
            review !== null ? null : rows.map(({ param, variable }) => h(Field, {
              key: param.name,
              label: `${param.name}${variable?.type ? ` (${variable.type})` : ''}${variable?.required ? ` · ${t('form.required')}` : ''}`,
            }, renderInput(variable, values[param.name], value => setValues({ ...values, [param.name]: value })),
            param.description ? h('small', { className: 'sq-note' }, param.description) : null)),
            h('div', { className: 'sq-actions' },
              review !== null ? h('button', { type: 'button', className: 'sq-btn', disabled: !!busy, onClick: () => setReview(null) }, t('action.cancel')) : null,
              h('button', { className: 'sq-btn primary', type: 'submit', disabled: !!busy }, t(busy === 'run' ? 'form.running' : isMutation && !review ? 'action.reviewRun' : 'action.run')),
            ),
          ),
          result === null ? null : h('div', { role: 'status' },
            h('div', { className: 'sq-note' }, `${t('label.result')} · ${t(`status.${result.status}`)}`),
            h('pre', { className: 'sq-pre' }, pretty(result.errors?.length ? result : result.data ?? result, 6000))),
          h('details', { onToggle: event => { if (!event.currentTarget.open) setConfirmDelete(false) } },
            h('summary', null, t('action.toolManagement')),
            Row({ label: t('label.name'), children: tool.name }),
            Row({ label: t('label.status'), children: t(tool.enabled ? 'label.enabled' : 'label.disabled') }),
            h('div', { className: 'sq-actions' },
              !confirmDelete ? h('button', { className: 'sq-btn', disabled: !!busy, onClick: () => manage('update') }, t(tool.enabled ? 'action.disable' : 'action.enable')) : null,
              confirmDelete ? h('button', { className: 'sq-btn', disabled: !!busy, onClick: () => setConfirmDelete(false) }, t('action.cancel')) : null,
              h('button', { className: confirmDelete ? 'sq-btn danger' : 'sq-btn', disabled: !!busy, onClick: () => confirmDelete ? manage('delete') : setConfirmDelete(true) }, t(confirmDelete ? 'action.confirmDelete' : 'action.delete')),
            ),
          ),
        )
      }

      /** Render one parameter input by its JSON Schema type. */
      function renderInput(variable, value, onChange) {
        const schema = variable?.schema ?? {}
        const required = variable?.required === true
        if (schema.type === 'boolean') {
          return h('select', { className: 'sq-select', required, value: value ?? '', onChange: event => onChange(event.target.value) },
            h('option', { value: '' }, '—'),
            h('option', { value: 'true' }, 'true'),
            h('option', { value: 'false' }, 'false'),
          )
        }
        if (schema.type === 'integer' || schema.type === 'number') {
          return h('input', { className: 'sq-input', type: 'number', required, step: schema.type === 'integer' ? 1 : 'any', value: value ?? '', onChange: event => onChange(event.target.value) })
        }
        if (schema.type === 'array' || schema.type === 'object' || schema.type === undefined) {
          return h('textarea', {
            className: 'sq-textarea', required,
            placeholder: schema.type === 'array' ? '[…]' : schema.type === 'object' ? '{…}' : 'JSON',
            value: value ?? '',
            onChange: event => onChange(event.target.value),
          })
        }
        return h('input', { className: 'sq-input', required, value: value ?? '', onChange: event => onChange(event.target.value) })
      }

      /** Parse a manual-invocation input value according to its schema. */
      function parseInput(variable, raw) {
        const schema = variable?.schema ?? {}
        if (schema.type === 'integer') return Number(raw)
        if (schema.type === 'number') return Number(raw)
        if (schema.type === 'boolean') return raw === 'true'
        if (schema.type === 'array' || schema.type === 'object' || schema.type === undefined) return JSON.parse(raw)
        return raw
      }

      return Panel
    }

    /**
     * Build a default tool name from an execution.
     * @param entry - history entry.
     * @returns suggested name.
     */
    function defaultToolName(entry) {
      const base = String(entry.operationName ?? 'tool')
        .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '')
      return `shopify_${base || 'tool'}`
    }

    function SettingsNotice({ notice }) {
      if (notice === null) return null
      const error = notice.kind === 'error'
      return h('div', { className: error ? 'sq-error' : 'sq-notice', role: error ? 'alert' : 'status' }, notice.text)
    }

    function storeDomainPrefix(value) {
      const host = value.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '')
      return /^([a-z0-9][a-z0-9-]*)(?:\.myshopify\.com)?$/.exec(host)?.[1] ?? ''
    }

    function StoresCard({ stores, config, t, refresh, selected, onSelect, onAdded, adding, setAdding }) {
      const [form, setForm] = React.useState({ id: '', domain: '', label: '', apiVersion: '' })
      const [createdId, setCreatedId] = React.useState(null)
      const [busy, setBusy] = React.useState(false)
      const [notice, setNotice] = React.useState(null)
      const advanced = React.useRef(null)
      const domainInput = React.useRef(null)
      const keyInput = React.useRef(null)
      const prefix = storeDomainPrefix(form.domain)
      const storeId = form.id.trim() || prefix
      const awaitingStore = createdId !== null && !stores.some(store => store.id === createdId)
      const showForm = !awaitingStore && (stores.length === 0 || adding)
      const update = key => event => setForm({ ...form, [key]: event.target.value })

      async function addStore(event) {
        event.preventDefault()
        if (busy || !config) return
        if (!prefix) {
          setNotice({ kind: 'error', text: t('settings.badDomain') })
          domainInput.current?.focus()
          return
        }
        const validId = /^[a-z0-9][a-z0-9_-]{0,40}$/.test(storeId)
        if (!validId || stores.some(store => store.id === storeId)) {
          setNotice({ kind: 'error', text: t(validId ? 'settings.existingStoreKey' : 'settings.badStoreKey') })
          if (advanced.current) advanced.current.open = true
          keyInput.current?.focus()
          return
        }
        setBusy(true)
        setNotice(null)
        try {
          const result = await post('store', { action: 'add', ...form, id: storeId })
          setForm({ id: '', domain: '', label: '', apiVersion: '' })
          setAdding(false)
          setCreatedId(result.store.id)
          onAdded(result.store.id)
          await refresh()
        } catch (error) {
          setNotice({ kind: 'error', text: error.message })
        } finally {
          setBusy(false)
        }
      }

      React.useEffect(() => {
        if (adding) domainInput.current?.focus()
      }, [adding])

      React.useEffect(() => {
        if (createdId !== null && !awaitingStore) {
          setCreatedId(null)
          setNotice({ kind: 'info', text: t('settings.configureTokens') })
        }
      }, [createdId, awaitingStore, t])

      return h('section', { className: 'sq-settings-panel' },
        adding || stores.length === 0 ? h(React.Fragment, null,
          h('h2', { className: 'sq-settings-title' }, t('store.add')),
          h('p', { className: 'sq-note' }, t('store.empty')),
          h('p', { className: 'sq-note' }, t('settings.policyNeedsStore')),
        ) : h('div', { className: 'sq-settings-picker' },
          Field({ label: t('section.stores'), children: h('select', {
            className: 'sq-select', value: selected ?? '', disabled: busy || awaitingStore,
            onChange: event => { setNotice(null); onSelect(event.target.value) },
          }, stores.map(store => h('option', { key: store.id, value: store.id },
            store.label === store.id ? store.domain : `${store.label} · ${store.domain}`,
          ))) }),
          !adding && !awaitingStore ? h('button', { type: 'button', className: 'sq-btn', onClick: () => { setNotice(null); setAdding(true) } }, t('store.add')) : null,
        ),
        h(SettingsNotice, { notice }),
        awaitingStore ? h('p', { className: 'sq-note', role: 'status' }, t('settings.storeLoading')) : null,
        !showForm ? null :
          h('form', { className: 'sq-settings-form', onSubmit: addStore },
            Field({ label: t('store.domain'), children: h('input', { ref: domainInput, className: 'sq-input', value: form.domain,
              placeholder: 'your-store.myshopify.com', required: true, autoCapitalize: 'none', spellCheck: false, onChange: update('domain') }) }),
            h('details', { className: 'sq-settings-details', ref: advanced },
              h('summary', null, t('settings.advanced')),
              h('div', { className: 'sq-settings-form' },
              Field({ label: t('store.label'), children: h('input', { className: 'sq-input', value: form.label, onChange: update('label') }) }),
                Field({ label: t('store.id'), children: h('input', { ref: keyInput, className: 'sq-input', value: form.id,
                  placeholder: prefix || 'your-store', autoCapitalize: 'none', spellCheck: false, onChange: update('id') }) }),
                h('p', { className: 'sq-note' }, t('store.idHint')),
                Field({ label: t('store.apiVersion'), children: h('input', { className: 'sq-input', value: form.apiVersion,
                  placeholder: '2026-04', onChange: update('apiVersion') }) }),
              ),
            ),
            h('div', { className: 'sq-actions' },
              h('button', { type: 'submit', className: 'sq-btn primary', disabled: busy || !config || !form.domain.trim() }, busy ? t('form.saving') : t('store.addButton')),
              adding && stores.length > 0 ? h('button', { type: 'button', className: 'sq-btn', disabled: busy, onClick: () => setAdding(false) }, t('action.cancel')) : null,
            ),
          ),
      )
    }

    function CredentialRow({ label, value, onChange, placeholder, busy, onSave, extra, t, saveLabel, showLabel = true }) {
      return h('form', { className: 'sq-var-row', onSubmit: event => {
        event.preventDefault()
        if (!busy && value.trim() !== '') void onSave()
      } },
        h('label', { className: 'sq-field' },
          showLabel ? h('span', null, label) : null,
          h('input', { className: 'sq-input', type: 'password', autoComplete: 'off', placeholder, value, onChange,
            disabled: busy, 'aria-label': showLabel ? undefined : label }),
        ),
        h('button', { className: 'sq-btn primary', type: 'submit', disabled: busy || value.trim() === '' }, busy ? t('form.saving') : saveLabel ?? t('token.save')),
        extra,
      )
    }

    /** Keep each operation's state and credential inputs independent. */
    function TokenCard({ store, kind, t, refresh, vault, onConfigureVault, headingRef }) {
      const [value, setValue] = React.useState('')
      const [busy, setBusy] = React.useState(false)
      const [notice, setNotice] = React.useState(null)
      const [confirmClear, setConfirmClear] = React.useState(false)
      const [provider, setProvider] = React.useState('infisical')
      const slot = store[kind]
      const disabled = slot?.provider === 'none'
      const external = slot?.provider === 'infisical'
      const vaultReady = Boolean(vault)
      const identityReady = vault?.identity?.clientId?.configured && vault?.identity?.clientSecret?.configured
      const needsVault = provider === 'infisical' && !vaultReady
      const title = t(`token.${kind}`)
      const status = disabled ? t('settings.writeDisabled') : external
        ? t(!vaultReady ? 'settings.vaultMissingConnection' : !identityReady ? 'settings.vaultMissingIdentity' : 'settings.vaultUnverified')
        : t(slot?.source === 'env' ? 'settings.envToken' : slot?.configured ? 'token.configured' : 'token.missing')
      const vaultPrefix = (vault?.secretPathPrefix ?? '/stores').replace(/\/$/, '')

      async function save(clear = false) {
        setBusy(true)
        setNotice(null)
        try {
          const saved = await post('credential', { storeId: store.id, kind, value: clear ? '' : value })
          setValue('')
          setConfirmClear(false)
          setNotice({ kind: 'info', text: t(!clear ? 'token.saved' : saved.credential?.configured ? 'settings.tokenFallback' : 'settings.tokenCleared') })
          await refresh()
        } catch (error) {
          setNotice({ kind: 'error', text: error.message })
        } finally {
          setBusy(false)
        }
      }

      async function enableWrite(event) {
        event.preventDefault()
        if (busy || needsVault) return
        setBusy(true)
        setNotice(null)
        try {
          await post('store', { action: 'enable-write', id: store.id, writeProvider: provider })
          setNotice({ kind: 'info', text: t('settings.writeEnabled') })
          await refresh()
        } catch (error) {
          setNotice({ kind: 'error', text: error.message })
        } finally {
          setBusy(false)
        }
      }

      function vaultLocation(suffix) {
        return h('p', { className: 'sq-meta' }, t('settings.vaultPath'), ': ', h('code', null, `${vaultPrefix}/${store.id}/${suffix}`))
      }

      const header = h('span', { className: 'sq-settings-head' },
        h('span', { className: 'sq-settings-title' }, title),
        h('span', { className: 'sq-settings-status' }, status),
      )
      const read = kind === 'read'
      return h('section', { className: read ? 'sq-settings-main' : 'sq-settings-page' },
        h('h2', { className: 'sq-settings-title', tabIndex: -1, ref: headingRef }, header),
        h('p', { className: 'sq-note' }, t(read ? 'settings.readHint' : 'settings.writeHint')),
        h(SettingsNotice, { notice }),
        disabled ? store.source !== 'runtime' ? h('p', { className: 'sq-note' }, t('settings.writeManaged')) :
          h('form', { className: 'sq-settings-form', onSubmit: enableWrite },
            Field({ label: t('store.writeProvider'), children: h('select', {
              className: 'sq-select', value: provider, disabled: busy, onChange: event => setProvider(event.target.value),
            }, h('option', { value: 'infisical' }, 'Infisical'), h('option', { value: 'local' }, t('store.local'))) }),
            provider === 'infisical' ? vaultLocation('shopify/ADMIN_ACCESS_TOKEN') : null,
            needsVault ? h('div', null,
              h('p', { className: 'sq-note' }, t('settings.vaultUnavailable')),
              h('button', { type: 'button', className: 'sq-btn', onClick: onConfigureVault }, t('settings.configureVault')),
            ) : h('div', { className: 'sq-actions' },
              h('button', { type: 'submit', className: 'sq-btn primary', disabled: busy }, busy ? t('form.saving') : t('settings.enableWrite')),
            ),
          ) : external ? h('div', null,
            slot.label ? vaultLocation(slot.label) : null,
            h('p', { className: 'sq-note' }, t(vaultReady ? 'token.externalHint' : 'infisical.missing')),
            !identityReady ? h('button', { type: 'button', className: 'sq-btn', onClick: onConfigureVault }, t('settings.configureVault')) : null,
          ) : h('div', { className: 'sq-settings-form' },
            h(CredentialRow, {
              label: read ? title : t('settings.writeTokenInput'), value, placeholder: t(slot?.configured ? 'settings.replaceToken' : read ? 'settings.readPlaceholder' : 'token.placeholder'),
              busy, showLabel: false, saveLabel: t(read ? 'settings.readSave' : 'settings.writeSave'),
              onChange: event => setValue(event.target.value), onSave: () => save(), t,
              extra: slot?.configured && slot.source !== 'env' ? h('button', { type: 'button', className: 'sq-btn', disabled: busy,
                onClick: () => setConfirmClear(!confirmClear) }, t('token.clear')) : null,
            }),
            confirmClear ? h('div', { className: 'sq-settings-form' },
              h('div', null, t('settings.confirmClearToken')),
              h('div', { className: 'sq-actions' },
                h('button', { type: 'button', className: 'sq-btn danger', disabled: busy, onClick: () => { void save(true) } }, t('token.clear')),
                h('button', { type: 'button', className: 'sq-btn', disabled: busy, onClick: () => setConfirmClear(false) }, t('action.cancel')),
              ),
            ) : null,
          ),
      )
    }

    /** Infisical connection and its machine identity. */
    function InfisicalCard({ config, t, refresh, vaultInUse, headingRef }) {
      const current = config?.infisical
      const [changes, setChanges] = React.useState({})
      const form = {
        baseUrl: current?.baseUrl ?? 'https://app.infisical.com',
        projectId: current?.projectId ?? '',
        environment: current?.environment ?? 'prod',
        secretPathPrefix: current?.secretPathPrefix ?? '/stores',
        clientIdRef: current?.clientIdRef ?? 'INFISICAL_CLIENT_ID',
        clientSecretRef: current?.clientSecretRef ?? 'INFISICAL_CLIENT_SECRET',
        ...changes,
      }
      const [busy, setBusy] = React.useState(false)
      const [identity, setIdentity] = React.useState({ id: '', secret: '' })
      const [confirmClear, setConfirmClear] = React.useState(false)
      const [notice, setNotice] = React.useState(null)
      async function save() {
        setBusy(true)
        setNotice(null)
        try {
          await post('infisical', form)
          setChanges({})
          setNotice({ kind: 'info', text: t('infisical.saved') })
          await refresh()
        } catch (error) {
          setNotice({ kind: 'error', text: error.message })
        } finally {
          setBusy(false)
        }
      }

      async function clear() {
        setBusy(true)
        setNotice(null)
        try {
          await post('infisical', { action: 'clear' })
          setChanges({})
          setIdentity({ id: '', secret: '' })
          setConfirmClear(false)
          setNotice({ kind: 'info', text: t('infisical.cleared') })
          await refresh()
        } catch (error) {
          setNotice({ kind: 'error', text: error.message })
        } finally {
          setBusy(false)
        }
      }

      async function saveIdentity(kind) {
        setBusy(true)
        setNotice(null)
        try {
          const value = kind === 'id' ? identity.id : identity.secret
          await post('credential', { kind: kind === 'id' ? 'infisical-id' : 'infisical-secret', value })
          setIdentity({ ...identity, [kind]: '' })
          setNotice({ kind: 'info', text: t('token.saved') })
          await refresh()
        } catch (error) {
          setNotice({ kind: 'error', text: error.message })
        } finally {
          setBusy(false)
        }
      }

      const update = key => event => setChanges({ ...changes, [key]: event.target.value })
      const field = (key, input = {}) => Field({ label: t(`settings.${key}`), children: h('input', {
        className: 'sq-input', value: form[key], disabled: busy, onChange: update(key), ...input,
      }) })

      return h('section', { className: 'sq-settings-panel' },
        h('h2', { className: 'sq-settings-title', ref: headingRef, tabIndex: -1 }, t('section.infisical'), ' · ', t(current ? 'token.configured' : 'token.missing')),
        h('p', { className: 'sq-note' }, t('settings.vaultShared')),
        h(SettingsNotice, { notice }),
        h('form', { className: 'sq-settings-form', onSubmit: event => {
          event.preventDefault()
          if (!busy && config && form.projectId.trim()) void save()
        } },
          field('projectId', { required: true, spellCheck: false }),
          field('environment', { required: true, spellCheck: false }),
          h('details', { className: 'sq-settings-details' },
            h('summary', null, t('settings.advanced')),
            h('div', { className: 'sq-settings-form' },
              field('baseUrl', { inputMode: 'url', spellCheck: false }),
              field('secretPathPrefix', { spellCheck: false }),
              field('clientIdRef', { spellCheck: false }),
              field('clientSecretRef', { spellCheck: false }),
            ),
          ),
          h('div', { className: 'sq-actions' },
            h('button', { className: 'sq-btn primary', type: 'submit', disabled: busy || !config || !form.projectId.trim() }, t('infisical.save')),
            current && !vaultInUse ? h('button', { className: 'sq-btn', type: 'button', disabled: busy,
              onClick: () => setConfirmClear(!confirmClear) }, t('infisical.clear')) : null,
          ),
        ),
        current && vaultInUse ? h('p', { className: 'sq-note' }, t('settings.vaultInUse')) : null,
        current && !vaultInUse && confirmClear ? h('div', { className: 'sq-settings-form' },
          h('div', null, t('settings.confirmClear')),
          h('div', { className: 'sq-actions' },
            h('button', { className: 'sq-btn danger', type: 'button', disabled: busy, onClick: () => { void clear() } }, t('infisical.clear')),
            h('button', { className: 'sq-btn', type: 'button', disabled: busy, onClick: () => setConfirmClear(false) }, t('action.cancel')),
          ),
        ) : null,
        current ? h('div', null,
          h('div', { className: 'sq-divider' }),
          h('h3', { className: 'sq-settings-title' }, t('section.identity')),
          h('p', { className: 'sq-note' }, t('identity.hint')),
          h('div', { className: 'sq-settings-form' }, ['id', 'secret'].map(kind => {
            const isId = kind === 'id'
            const state = current.identity?.[isId ? 'clientId' : 'clientSecret']
            return h(CredentialRow, {
              key: kind,
              label: `${t(isId ? 'identity.clientId' : 'identity.clientSecret')} · ${t(state?.configured ? 'token.configured' : 'token.missing')}`,
              value: identity[kind],
              placeholder: isId ? current.clientIdRef : current.clientSecretRef,
              onChange: event => setIdentity({ ...identity, [kind]: event.target.value }),
              onSave: () => saveIdentity(kind), busy, t,
            })
          })),
        ) : null,
      )
    }

    /** Searchable picker for Admin API mutation endpoints that skip approval. */
    function MutationPicker({ storeId, value, onChange, t }) {
      const [catalog, setCatalog] = React.useState(null)
      const [error, setError] = React.useState(null)
      const [attempt, setAttempt] = React.useState(0)
      const [query, setQuery] = React.useState('')
      const [manual, setManual] = React.useState('')
      React.useEffect(() => {
        let alive = true
        setCatalog(null)
        setError(null)
        requestJson(`${API}mutations?storeId=${encodeURIComponent(storeId)}`)
          .then(data => { if (alive) setCatalog(data) })
          .catch(cause => { if (alive) setError(cause.message) })
        return () => { alive = false }
      }, [storeId, attempt])

      const selected = new Set(value)
      const fields = catalog?.fields ?? []
      const known = new Set(fields.map(field => field.name))
      const unknown = value.filter(name => !known.has(name))
      const term = query.trim()
      const lower = term.toLowerCase()
      const matches = fields.filter(field => !term
        || field.name.toLowerCase().includes(lower)
        || (field.label ?? '').includes(term)
        || (field.description ?? '').toLowerCase().includes(lower))
      const groups = new Map()
      for (const field of matches) {
        if (!groups.has(field.group)) groups.set(field.group, [])
        groups.get(field.group).push(field)
      }
      function toggle(name) {
        onChange(selected.has(name) ? value.filter(item => item !== name) : [...value, name])
      }
      function addManual() {
        const name = manual.trim()
        if (name === '') return
        if (!value.includes(name)) onChange([...value, name])
        setManual('')
      }
      return h('div', { className: 'sq-mutation-picker' },
        h('p', { className: 'sq-note' }, t('policy.autoHint')),
        value.length > 0 ? h('div', { className: 'sq-warn', role: 'status' }, t('policy.autoWarning')) : null,
        h('div', { className: 'sq-actions' },
          h('span', { className: 'sq-meta' }, `${value.length} ${t('policy.autoCount')}`),
          value.length > 0 ? h('button', { type: 'button', className: 'sq-btn', onClick: () => onChange([]) }, t('policy.autoClear')) : null,
        ),
        h('div', { className: 'sq-mutation-add' },
          h('input', {
            className: 'sq-input', value: manual, placeholder: t('policy.autoManual'),
            onChange: event => setManual(event.target.value),
            onKeyDown: event => { if (event.key === 'Enter') { event.preventDefault(); addManual() } },
          }),
          h('button', { type: 'button', className: 'sq-btn', onClick: addManual }, t('policy.autoAdd')),
        ),
        unknown.length > 0 ? h('div', { className: 'sq-mutation-unknown' },
          h('div', { className: 'sq-meta' }, t('policy.autoUnknown')),
          unknown.map(name => h('label', { key: name, className: 'sq-check' },
            h('input', { type: 'checkbox', checked: true, onChange: () => toggle(name) }),
            h('code', null, name),
          )),
        ) : null,
        catalog === null && error === null ? h('p', { className: 'sq-note' }, t('policy.autoLoading')) : null,
        error !== null ? h('div', null,
          h('div', { className: 'sq-error', role: 'alert' }, `${t('policy.autoCatalogError')}: ${error}`),
          h('p', { className: 'sq-note' }, t('policy.autoCatalogHint')),
          h('button', { type: 'button', className: 'sq-btn', onClick: () => setAttempt(count => count + 1) }, t('settings.retry')),
        ) : null,
        catalog === null ? null : h('div', null,
          h('div', { className: 'sq-field' },
            h('span', null, t('policy.autoSearch')),
            h('input', {
              className: 'sq-input', value: query, placeholder: 'orderCancel, productDelete…',
              onChange: event => setQuery(event.target.value),
              onKeyDown: event => { if (event.key === 'Enter') event.preventDefault() },
            }),
          ),
          h('p', { className: 'sq-note' }, `${matches.length} / ${fields.length}`),
          matches.length === 0 ? h('p', { className: 'sq-note' }, t('policy.autoEmpty')) : null,
          h('div', { className: 'sq-mutation-groups' }, [...groups.entries()].map(([group, items]) =>
            h('details', {
              key: group, className: 'sq-settings-details',
              open: term !== '' || items.some(field => selected.has(field.name)),
            },
            h('summary', null, `${t(`mutations.group.${group}`)} · ${items.length}`),
            items.map(field => h('label', { key: field.name, className: 'sq-mutation-row' },
              h('input', { type: 'checkbox', checked: selected.has(field.name), onChange: () => toggle(field.name) }),
              h('span', { className: 'sq-mutation-text' },
                h('span', { className: 'sq-mutation-name' }, field.name, field.label ? ` · ${field.label}` : ''),
                field.description ? h('span', { className: 'sq-mutation-desc' }, field.description.slice(0, 180)) : null,
              ),
            )),
          ))),
        ),
      )
    }

    /** Edits are enabled only after loading this store's effective policy. */
    function PolicyEditor({ storeId, t }) {
      const [loaded, setLoaded] = React.useState(null)
      const [form, setForm] = React.useState(null)
      const [error, setError] = React.useState(null)
      const [attempt, setAttempt] = React.useState(0)
      const [busy, setBusy] = React.useState(false)
      const [notice, setNotice] = React.useState(null)
      const presets = [['orderCancel', 'policy.blockOrderCancel'], ['productDelete', 'policy.blockProductDelete']]
      const limits = [['maxDocumentBytes', 'policy.documentKb', 1024], ['maxVariablesBytes', 'policy.variablesKb', 1024], ['approvalTimeoutMs', 'policy.timeoutMin', 60000]]
      const toForm = policy => ({
        readOnly: policy.readOnly,
        selected: presets.map(([name]) => name).filter(name => policy.blockedRootFields.includes(name)),
        blocked: policy.blockedRootFields.filter(name => !presets.some(([field]) => name === field)).join('\n'),
        auto: policy.autoApproveRootFields ?? [],
        ...Object.fromEntries(limits.map(([name, , unit]) => [name, String(policy.limits[name] / unit)])),
      })
      React.useEffect(() => {
        let alive = true
        setError(null)
        setLoaded(null)
        setForm(null)
        requestJson(`${API}policy?storeId=${encodeURIComponent(storeId)}`)
          .then(data => {
            if (!alive) return
            setForm(toForm(data.policy))
            setLoaded(data)
          })
          .catch(cause => { if (alive) setError(cause.message) })
        return () => { alive = false }
      }, [storeId, attempt])

      // A display conversion (especially milliseconds to minutes) must never
      // change an untouched integer, including values not divisible by the unit.
      function rawLimit(name, unit) {
        const original = loaded.policy.limits[name]
        if (form[name] === String(original / unit)) return original
        const scaled = Number(form[name]) * unit
        const integer = Math.round(scaled)
        return Number.isSafeInteger(integer) && integer > 0 && Math.abs(integer - scaled) <= Number.EPSILON * Math.abs(scaled)
          ? integer : null
      }
      const valid = loaded && form && limits.every(([name, , unit]) => rawLimit(name, unit) !== null)
      async function save(event) {
        event.preventDefault()
        if (busy || !valid || error !== null) return
        setBusy(true)
        setNotice(null)
        try {
          const saved = await post('policy', { storeId, policy: {
            readOnly: form.readOnly,
            blockedRootFields: [...new Set([...form.selected, ...form.blocked.split(/[\n,]+/).map(item => item.trim()).filter(Boolean)])],
            autoApproveRootFields: [...new Set(form.auto)],
            limits: Object.fromEntries(limits.map(([name, , unit]) => [name, rawLimit(name, unit)])),
          } })
          setForm(toForm(saved.policy))
          setLoaded(saved)
          setNotice({ kind: 'info', text: t('policy.saved') })
        } catch (cause) {
          setNotice({ kind: 'error', text: cause.message })
        } finally {
          setBusy(false)
        }
      }
      const update = key => event => setForm({ ...form, [key]: event.target.value })
      return h('section', { className: 'sq-settings-page' },
        h('h2', { className: 'sq-settings-title' }, t('section.policy')),
        error !== null ? h('div', null,
          h('div', { className: 'sq-error', role: 'alert' }, `${t('error.load')}: ${error}`),
          h('button', { type: 'button', className: 'sq-btn', onClick: () => setAttempt(n => n + 1) }, t('settings.retry')),
        ) : !loaded || !form ? h('p', { className: 'sq-note', role: 'status' }, t('status.loading')) :
          h('form', { className: 'sq-settings-form', onSubmit: save },
            h('label', { className: 'sq-check' }, h('input', { type: 'checkbox', checked: form.readOnly, disabled: busy,
              onChange: event => setForm({ ...form, readOnly: event.target.checked }) }), t('policy.readOnly')),
            h('div', null, h('div', { className: 'sq-note' }, t('label.blocked')),
              presets.map(([name, label]) => h('label', { key: name, className: 'sq-check' },
                h('input', { type: 'checkbox', disabled: busy, checked: form.selected.includes(name), onChange: event =>
                  setForm({ ...form, selected: event.target.checked ? [...form.selected, name] : form.selected.filter(field => field !== name) }) }), t(label))),
            ),
            h('div', { className: 'sq-divider' }),
            h('h3', { className: 'sq-settings-title' }, t('policy.autoTitle')),
            h(MutationPicker, { storeId, value: form.auto, onChange: auto => setForm({ ...form, auto }), t }),
            h('details', { className: 'sq-settings-details' }, h('summary', null, t('settings.advanced')),
              h('div', { className: 'sq-settings-form' },
                Field({ label: t('policy.blocked'), children: h('textarea', { className: 'sq-textarea', disabled: busy, value: form.blocked, onChange: update('blocked') }) }),
                h('div', { className: 'sq-settings-policy-grid' }, limits.map(([name, label, unit]) =>
                  h(Field, { key: name, label: t(label) }, h('input', { className: 'sq-input', type: 'number', min: 1 / unit, step: 'any', required: true,
                    value: form[name], disabled: busy, onChange: update(name), 'aria-invalid': rawLimit(name, unit) === null })))),
                loaded.path ? h('p', { className: 'sq-meta' }, t('label.policyPath'), ': ', h('code', null, loaded.path)) : null,
              ),
            ),
            h(SettingsNotice, { notice }),
            h('div', { className: 'sq-actions' },
              h('button', { className: 'sq-btn primary', type: 'submit', disabled: busy || !valid }, busy ? t('form.saving') : t('policy.save')),
              h('button', { className: 'sq-btn', type: 'button', disabled: busy, onClick: () => {
                setForm({ readOnly: false, blocked: '', selected: [], auto: [], maxDocumentBytes: '64', maxVariablesBytes: '64', approvalTimeoutMs: '10' })
                setNotice(null)
              } }, t('policy.reset')),
            ),
          ),
      )
    }

    function StoreAdvanced({ store, config, t, refresh, onConfigureVault }) {
      const [confirmRemove, setConfirmRemove] = React.useState(false)
      const [busy, setBusy] = React.useState(false)
      const [notice, setNotice] = React.useState(null)

      async function remove() {
        setBusy(true)
        setNotice(null)
        try {
          await post('store', { action: 'remove', id: store.id })
          setConfirmRemove(false)
          setNotice({ kind: 'info', text: t('store.removed') })
          await refresh()
        } catch (error) {
          setNotice({ kind: 'error', text: error.message })
        } finally {
          setBusy(false)
        }
      }

      return h('section', { className: 'sq-settings-page' },
        h('h2', { className: 'sq-settings-title' }, t('settings.manage')),
        h('div', { className: 'sq-settings-form' },
          config?.storeFile ? h('details', { className: 'sq-settings-details' },
            h('summary', null, t('settings.settingsFile')),
            h('code', { className: 'sq-meta' }, config.storeFile),
          ) : null,
          h('div', { className: 'sq-actions' },
            h('button', { type: 'button', className: 'sq-btn', onClick: onConfigureVault }, t('settings.configureVault')),
            store.source === 'runtime' ? h('button', { type: 'button', className: 'sq-btn', disabled: busy,
              onClick: () => setConfirmRemove(!confirmRemove) }, t('store.remove')) : h('span', { className: 'sq-meta' }, t('store.configManaged')),
          ),
          h(SettingsNotice, { notice }),
          confirmRemove ? h('div', { className: 'sq-settings-advanced' },
            h('p', { className: 'sq-note' }, t('settings.confirmRemove'), ' ', store.label ?? store.id),
            h('div', { className: 'sq-actions' },
              h('button', { type: 'button', className: 'sq-btn danger', disabled: busy, onClick: () => { void remove() } }, t('store.remove')),
              h('button', { type: 'button', className: 'sq-btn', disabled: busy, onClick: () => setConfirmRemove(false) }, t('action.cancel')),
            ),
          ) : null,
        ),
      )
    }

    function StoreSettings({ store, config, t, refresh, onConfigureVault, headingRef }) {
      const [page, setPage] = React.useState('read')
      const [openedPolicy, setOpenedPolicy] = React.useState(false)
      const pages = [['read', 'settings.readAccess'], ['write', 'token.write'], ['policy', 'section.policy'], ['manage', 'settings.manage']]
      return h('div', { className: 'sq-settings-panel sq-settings-group' },
        h('div', { className: 'sq-settings-nav', role: 'group', 'aria-label': t('settings.advanced') }, pages.map(([key, label]) =>
          h('button', { key, type: 'button', className: 'sq-btn', 'aria-pressed': page === key, onClick: () => {
            setPage(key)
            if (key === 'policy') setOpenedPolicy(true)
          } }, t(label)),
        )),
        h('div', { hidden: page !== 'read' }, h(TokenCard, { store, kind: 'read', t, refresh, vault: config?.infisical, onConfigureVault, headingRef })),
        h('div', { hidden: page !== 'write' }, h(TokenCard, { store, kind: 'write', t, refresh, vault: config?.infisical, onConfigureVault })),
        h('div', { hidden: page !== 'policy' }, openedPolicy ? h(PolicyEditor, { storeId: store.id, t }) : null),
        h('div', { hidden: page !== 'manage' }, h(StoreAdvanced, { store, config, t, refresh, onConfigureVault })),
      )
    }

    /** Keep store credentials in one view and the shared Vault in its own view. */
    function PolicyView({ stores, t, refresh, config }) {
      const [selected, setSelected] = React.useState(null)
      const [adding, setAdding] = React.useState(false)
      const [focusStore, setFocusStore] = React.useState(null)
      const [openedVault, setOpenedVault] = React.useState(false)
      const [showVault, setShowVault] = React.useState(false)
      const trigger = React.useRef(null)
      const vaultHeading = React.useRef(null)
      const readHeading = React.useRef(null)
      const store = stores.find(row => row.id === selected) ?? stores[0]
      const vaultInUse = stores.some(row => row.write?.provider === 'infisical' || row.read?.provider === 'infisical')

      React.useEffect(() => {
        if (focusStore === null) return
        if (focusStore !== store?.id) { setFocusStore(null); return }
        readHeading.current?.focus()
        setFocusStore(null)
      }, [focusStore, store?.id])

      React.useEffect(() => {
        if (showVault) {
          vaultHeading.current?.focus()
        } else if (trigger.current !== null) {
          if (trigger.current.isConnected) trigger.current.focus()
          else readHeading.current?.focus()
          trigger.current = null
        }
      }, [showVault])

      function configureVault(event) {
        trigger.current = event.currentTarget
        setOpenedVault(true)
        setShowVault(true)
      }

      return h('div', { className: 'sq-settings' },
        h('div', { className: 'sq-settings', hidden: showVault },
          h(StoresCard, { stores, config, t, refresh, adding, setAdding, selected: store?.id, onSelect: setSelected, onAdded: id => { setSelected(id); setFocusStore(id) } }),
          store ? h('div', { hidden: adding || (focusStore !== null && store.id !== focusStore) }, h(StoreSettings, { key: store.id, store, t, refresh, config, onConfigureVault: configureVault, headingRef: readHeading })) : null,
        ),
        openedVault ? h('div', { className: 'sq-settings', hidden: !showVault },
          h('div', { className: 'sq-actions' },
            h('button', { type: 'button', className: 'sq-btn', onClick: () => setShowVault(false) }, t('settings.backToStore')),
          ),
          h(InfisicalCard, { config, t, refresh, vaultInUse, headingRef: vaultHeading }),
        ) : null,
      )
    }

    return {
      inject: ['slots', 'locale', 'sidebarRight', 'sidebarRightTabs'],

      /**
       * Register dictionaries, styles, the tab type, the panel, and the poll.
       * @param ctx - client root Context.
       */
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { en: EN, zh: ZH }), 'shopify-graphql: dictionaries')
        ctx.effect(() => {
          const tag = document.createElement('style')
          tag.dataset.plugin = '@local/shopify-graphql'
          tag.textContent = STYLE
          document.head.appendChild(tag)
          return () => tag.remove()
        }, 'shopify-graphql: styles')

        const t = ctx.locale.bind(NS)
        const store = createStore()
        const seen = new Set()
        let refreshing = null

        async function refresh() {
          if (refreshing !== null) return refreshing
          refreshing = (async () => {
            try {
              const data = await requestJson(`${API}state`)
              store.set({ status: 'ready', data, error: null })
              for (const request of data.pending ?? []) {
                if (seen.has(request.id)) continue
                seen.add(request.id)
                try {
                  ctx.sidebarRight.openTab(TAB_KIND)
                } catch {
                  // The sidebar may not have an active session yet; the panel still shows the request when opened.
                }
              }
            } catch (error) {
              store.set({ status: 'error', data: store.get().data, error: error.message })
            } finally {
              refreshing = null
            }
          })()
          return refreshing
        }

        ctx.effect(() => {
          void refresh()
          const timer = setInterval(() => {
            if (!document.hidden) void refresh()
          }, 2000)
          return () => clearInterval(timer)
        }, 'shopify-graphql: poll')

        ctx.effect(() => ctx.sidebarRightTabs.register({
          id: TAB_ID,
          kind: TAB_KIND,
          priority: 'extension',
          keepMounted: true,
          title: () => t('tab.title'),
          guide: [{
            id: 'shopify-graphql',
            order: 45,
            title: () => t('tab.title'),
            description: () => t('tab.guide'),
            icon: ShopifyGlyph,
          }],
        }), 'shopify-graphql: tab type')

        const Panel = makePanel(ctx, store, refresh)

        ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register({
          name: 'sidebar.right.pane.tab',
          key: TAB_ID,
          locale: NS,
        }, Panel))

        function TabTitle(props) {
          const snapshot = useSnapshot(store)
          const count = snapshot.data?.pending?.length ?? 0
          const label = `${(props.t ?? t)('tab.title')}${count > 0 ? ` (${count})` : ''}`
          return h('span', { style: { display: 'inline-flex', alignItems: 'center', gap: 4 } },
            h(ShopifyGlyph, { size: 14 }),
            label,
          )
        }

        ctx.slots.inject('sidebar.right.pane.tab.title', () => ctx.slots.register({
          name: 'sidebar.right.pane.tab.title',
          key: TAB_ID,
          locale: NS,
        }, TabTitle))
      },
    }
  },
})