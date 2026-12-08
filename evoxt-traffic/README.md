# Evoxt 流量 / Evoxt traffic

在 DSH 展开的左侧边栏，设备占用（CPU、内存、硬盘）上方显示 `主机名：网络`、已用百分比和进度条。悬停可查看用量、采样时间和最近的连接状态；点击可绑定或更新 VPS。

1. 在 [Evoxt API 凭据页](https://console.evoxt.com/apicredentials.php) 创建 API 凭据，并将 **DSH 宿主访问 Evoxt 的出口 IP** 加入许可列表。
2. 点击侧栏的「配置 Evoxt」。输入 API 凭据页上的 Username、API 公钥和私钥，以及 VPS 的 Service ID 或主 IP。凭据保存在 DSH 宿主的凭据库；侧栏设置不会读回密钥。保存验证失败时，弹窗只显示诊断类别、相关字段状态和 HTTP 状态，不显示上游原始报错或任何密钥。
3. 使用 Evoxt [服务器详情查询](https://api.evoxt.com/#operation/listserver) 的 `used_bandwidth / bandwidth` 计算百分比。北京时间 08:00–23:30 的整点及半点更新；在允许时段内首次启动或绑定时也会查询一次，无需浏览器保持打开。夜间和查询失败时继续显示当前 DSH 进程中的最近成功结果，进程重启后需要等首次成功查询。账号信息与上游原始响应不会发给浏览器。
