# Evoxt 流量 / Evoxt traffic

在 DSH 展开的左侧边栏，设备占用（CPU、内存、硬盘）上方显示 `主机名：网络`、已用百分比和进度条。悬停可查看用量、采样时间和最近的连接状态；点击可绑定或更新 VPS。

1. 在 [Evoxt API 凭据页](https://console.evoxt.com/apicredentials.php) 创建 API 凭据，并将 **DSH 宿主访问 Evoxt 的出口 IP** 加入许可列表。
2. 点击侧栏的「配置 Evoxt」。输入 API 凭据页上的 Username、API 公钥和私钥，以及 VPS 的 Service ID 或主 IP。凭据保存在 DSH 宿主的凭据库；侧栏设置不会读回密钥。保存验证失败时，弹窗只显示诊断类别、相关字段状态和 HTTP 状态，不显示上游原始报错或任何密钥。
3. 使用 Evoxt [服务器详情查询](https://api.evoxt.com/#operation/listserver) 的 `used_bandwidth / bandwidth` 计算百分比。DSH 宿主启动或保存绑定时立即查询，此后全天每分钟查询一次，无需浏览器保持打开。遇到 `429` 时延后重试（默认从 2 分钟起逐次延长，最多 15 分钟；若 `Retry-After` 要求等更久，则遵从该值），冷却期间保存绑定也不会额外请求 Evoxt。查询失败时保留当前进程中的最近成功结果。侧栏通常每 30 秒读取一次缓存；实际数值何时变化取决于 Evoxt 的计量更新。账号信息与上游原始响应不会发给浏览器。
