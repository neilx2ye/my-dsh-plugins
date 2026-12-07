# @local/model-quota

输入框下方显示当前会话所选提供商的订阅额度。切换模型或会话时，对应额度跟着切换；不支持的路由（如阿里云 MaaS）不显示额度。

- **Codex**：用现有 OAuth 授权读取 Codex 用量接口，保留自动续期与可见页面内的每分钟刷新。
- **Kimi Code**：复用 `kimi-coding` 路由已配置的 API Key，从 Kimi 官方 `/coding/v1/usages` 读取当前账户额度。不调用第三方网关，不模拟官方客户端，也不定时轮询；切到 Kimi 时查询一次，可在面板手动刷新。若接口无法提供数据，可打开 [Kimi Code 控制台](https://www.kimi.com/code/console) 查看。Kimi 开放平台按量余额不属于此订阅额度。
- 点击额度可查看各窗口、重置倒计时与读取时间。只显示上游实际返回的窗口，例如 Kimi 新套餐不一定有周额度。剩余低于 20% 标黄，用尽标红。
- 读数默认缓存 60 秒（`config.cacheMs` 可调）；上游凭证留在 Host。

测试：`node --test test/*.test.mjs`。

## 安装

```bash
dsh plugin --profile web add \
  https://github.com/neilx2ye/my-dsh-plugins/releases/download/v0.20.0/local-model-quota-0.1.0.tgz
```

上面的 0.1.0 下载地址指向旧版（仅 Codex）。当前工作区版本可通过「插件 → 添加插件」从本地目录安装；已链接此目录的 profile 无需更改安装方式。
