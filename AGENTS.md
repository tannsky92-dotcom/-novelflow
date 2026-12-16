# NovelFlow 过程约束（Harness）

本文件对人和助手同时生效。每次改动按本文件执行，并用 `node scripts/quality-gate.js` 判定是否完成。

## 规则

1. 允许改动的目录或模块：`index.html`、`style.css`、`js/`、`server.js`、`README.md`、`scripts/`、`contracts/`、`CONTEXT.md`、`TOOLS.md`、`AGENTS.md`。  
   检查：`scripts/harness-check.js` 检查必需文件存在；改动范围仍需人工自述并由 `quality-gate.js` 串起检查。临时下载文件不属于交付范围。

2. 禁止改动或提交：`/.env`、真实密钥/口令、访问码、个人信息、下载目录中的提交表单、`.codebuddy/`、`NovelFlow-交付包.zip`。  
   检查：`scripts/harness-check.js` 扫描源码中的疑似密钥样式字符串，并要求 `.gitignore` 含 `.env`；当项目启用 git 后，`.githooks/pre-commit` 会在提交前运行。表单和 `.codebuddy` 不进入交付文件，靠人工遵守。

3. 依赖禁令：优先使用 Node 内置模块；新增第三方依赖必须查包名、维护者、用途，并写入 README。当前项目无 `package.json`，不新增依赖。  
   检查：`quality-gate.js` 串起 bundle 自检；依赖来源目前靠人工确认，尚未写成自动检查。

4. 密钥与用户输入：API Key 只能由用户在网页 API 设置中填入并存 sessionStorage；服务端 `/api/generate-byok` 只按请求临时使用，不保存；`messages` 必须是非空数组。  
   检查：`scripts/smoke-test.js` 检查调用层入口；`scripts/contract-test.js` 检查工具返回字段；服务端参数校验以 `server.js` 为准，仍建议后续补自动化接口测试。

5. 失败可见：AI 超时、405、CORS、限流、密钥无效、JSON 非法都必须显示中文原因并降级本地规则，不允许空白页。  
   检查：`scripts/smoke-test.js` 检查关键入口；实际浏览器人工验证；失败种类记录在 `js/llm.js` 的 `mapError`。

6. 一次改动怎样算通过：先运行 `node scripts/harness-check.js`，再运行 `node scripts/quality-gate.js`，最后按改动类型做人工验证（页面改动打开网页点主路径；服务端改动 curl `/api/status`；部署改动确认 `systemctl status novelflow` 为 active）。  
   检查：`scripts/quality-gate.js` 串起 harness、规则、冒烟、契约、打包；人工验证不能自动完成的如实记录。

## 规则来源

- 密钥禁令来自“把占位文字当 Key 填入导致 8 卡全降级”的问题。
- 失败可见来自“长提示词超时被误报为未连接服务器”的问题。
- 必需文件检查来自“js/ 未上传导致页面按钮点不动”的问题。
- 质量门禁来自“规则/前端/后端多处改动后需要统一回归”的问题。

## 安装钩子

项目已启用 git，钩子路径已配置为：

```bash
git config core.hooksPath .githooks
```

如需重新配置，执行同一命令即可。

提交前钩子会运行：

```bash
node scripts/harness-check.js
node scripts/quality-gate.js
```

首次提交已真实触发钩子，输出显示 harness、规则自检、冒烟测试、契约测试和打包检查全部通过。
