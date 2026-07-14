# Subscription Conversion Worker

这是一个只提供 HTTP API 的私有 Cloudflare Worker：

```text
原始订阅链接
-> Cloudflare Worker
-> Mihomo / Clash YAML
-> Clash Verge Rev
```

Worker 从 Secret 中读取固定的原始订阅地址，不接收客户端指定的 URL，也不调用第三方订阅转换服务。当前支持直接透传合法 Mihomo YAML，以及转换 Base64 或纯文本形式的 `ss://`、`vmess://` 节点列表。

## API

```http
GET /healthz
GET /sub/{token}
HEAD /sub/{token}
```

订阅响应使用 `Cache-Control: no-store`，只透传上游的 `subscription-userinfo` 和 `profile-update-interval`。错误统一返回结构化 JSON，不返回上游地址、Token、节点凭证或原始订阅正文。

## 安装

需要 Node.js 和 npm。安装锁定依赖：

```bash
npm install
```

## 登录 Cloudflare

```bash
npx wrangler login
```

可用以下命令确认当前账号：

```bash
npx wrangler whoami
```

## 生成随机 Token

使用 Node.js 生成 32 字节、256 bit 的 Base64URL Token：

```bash
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"
```

不要使用在线随机密码网站，也不要把生成结果写进源码、`wrangler.jsonc` 或 Git。

## 配置 Secret

先写入原始订阅地址：

```bash
npx wrangler secret put ORIGIN_SUBSCRIPTION_URL
```

再写入上一步生成的访问 Token：

```bash
npx wrangler secret put SUBSCRIPTION_TOKEN
```

Wrangler 会交互式读取输入，Secret 不会写入项目源码。`UPSTREAM_USER_AGENT` 是非敏感普通配置，默认在 `wrangler.jsonc` 中设为 `v2rayN`。

## 本地开发

macOS、Linux 或 Git Bash：

```bash
cp .dev.vars.example .dev.vars
```

Windows PowerShell：

```powershell
Copy-Item .dev.vars.example .dev.vars
```

编辑本地 `.dev.vars` 后启动：

```bash
npm run dev
```

本地订阅地址格式：

```text
http://localhost:8787/sub/<SUBSCRIPTION_TOKEN>
```

`.dev.vars` 已被 Git 忽略；不要把真实值写进 `.dev.vars.example`。

## 测试

执行生成类型、格式检查、严格 TypeScript 检查和 Workers Vitest 测试：

```bash
npm run check
```

也可以单独执行：

```bash
npm run types
npm run format:check
npm run typecheck
npm test
```

## 部署

确认两个 Secret 已写入后部署：

```bash
npm run deploy
```

如果部署后才配置或轮换 Secret，不需要修改源码：

```bash
npx wrangler secret put ORIGIN_SUBSCRIPTION_URL
npx wrangler secret put SUBSCRIPTION_TOKEN
```

## Clash Verge Rev 使用

部署后的订阅地址格式：

```text
https://<worker-domain>/sub/<SUBSCRIPTION_TOKEN>
```

在 Clash Verge Rev 中依次选择：

```text
订阅 -> 新建 -> URL -> 粘贴 Worker 订阅地址 -> 保存 -> 更新
```

建议更新周期设为 24 小时。TUN、DNS 和进程分流应通过 Clash Verge Rev 的全局配置或 Merge 配置管理，本服务只提供节点和基础代理组。

## Token 轮换

重新生成 256 bit Token，然后执行：

```bash
npx wrangler secret put SUBSCRIPTION_TOKEN
```

Secret 更新后旧订阅 URL 立即失效。随后在 Clash Verge Rev 中替换为包含新 Token 的 URL。

## 安全提醒

- Worker URL 中的 Token 等同密码，不要公开分享或提交到 Git。
- 不要在公开截图、聊天记录或日志中暴露完整订阅 URL。
- Token 泄露后立即轮换 `SUBSCRIPTION_TOKEN`。
- 原始订阅泄露后，应在对应服务后台重置或更新订阅凭证，并重新写入 `ORIGIN_SUBSCRIPTION_URL`。
- 不要添加接收 `?url=` 或客户端远程 URL 的功能，否则会扩大为 SSRF 或公共转发入口。
- 生产环境始终通过 Wrangler Secret 保存敏感值。

## 故障排查

查看脱敏后的结构化日志：

```bash
npx wrangler tail
```

- `404 NOT_FOUND`：订阅路径缺少 Token、Token 不匹配或路径不存在。确认 Clash Verge Rev 中保存的是完整新 URL。
- `405 METHOD_NOT_ALLOWED`：客户端使用了 GET/HEAD 之外的方法。
- `422 INVALID_SUBSCRIPTION`：上游内容不是合法 Mihomo YAML，也不是受支持的节点 URL 列表。
- `422 NO_VALID_NODES`：识别到了节点列表，但 SS/VMess 节点全部无效或使用了未支持的插件/传输。
- `502 UPSTREAM_HTTP_ERROR`：上游返回非 2xx、网络失败、重定向异常或超过重定向上限。
- `502 UPSTREAM_TOO_LARGE`：上游响应超过 2 MiB 安全限制。
- `504 UPSTREAM_TIMEOUT`：上游请求超过 10 秒。稍后重试并检查上游服务状态。
- Clash Verge Rev 更新失败：先访问 `/healthz`，再确认 Worker Secret、完整订阅 URL、系统时间和网络代理状态；随后用 `wrangler tail` 按 `requestId` 查找对应脱敏日志。

日志只包含请求 ID、格式、节点计数、协议计数、耗时和安全错误码，不应包含完整请求 URL、原始订阅 URL、Token、密码、UUID、节点 URI 或 YAML。
