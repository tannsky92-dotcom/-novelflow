# NovelFlow · AIGC 小说影视化流水线工作台

NovelFlow 是一个把小说文本拆解为 AI 画图 / 视频提示词包的网页工作台。它包含八工位流水线、本地规则兜底、用户自带 API（BYOK）、历史记录和提示词导出。

> 本仓库只保留与网页项目有关的源码、脚本与必要文档，不包含课程报告、真实密钥、访问码、下载表单或私有链接。

---

## 功能

- 八工位流水线：文本拆解、美术基调、世界观、角色、剧本、分镜、文生图提示词、图生视频提示词
- 本地规则引擎：无需 API 也能完整运行
- BYOK：用户自带 OpenAI 兼容 API，密钥只保存在当前浏览器标签页
- CORS 代理兜底：浏览器直连失败时可通过当前站点 `/api/generate-byok` 临时转发
- 历史记录与提示词工坊：支持本地保存、微调和导出
- 质量门禁：内置 harness、冒烟测试、契约测试和打包检查

---

## 快速开始

环境要求：Node.js 18 以上。项目不使用第三方依赖。

```bash
git clone <你的仓库地址>
cd NovelFlow-GitHub
node server.js
```

浏览器打开：

```text
http://localhost:8000
```

也可以直接打开：

```text
NovelFlow-单机版.html
```

单机版不需要服务器，但 AI 调用会受到浏览器跨域策略影响。

---

## AI 模式

### 推荐：用户自带 API（BYOK）

点击网页右上角「API 设置」，填写：

```text
Base URL
Model
API Key
```

Key 只存在当前标签页的 `sessionStorage`，不写入代码、不上传服务器、不保存在仓库中。

支持 OpenAI 兼容接口。Base URL 只填到接口根地址，不要写到 `/chat/completions`。

### 演示模式：服务器共享 API

复制 `.env.example` 为 `.env`，填入服务端密钥后重启：

```bash
cp .env.example .env
node server.js
```

`.env` 已加入 `.gitignore`，不要提交。

---

## 质量门禁

一次改动完成后运行：

```bash
node scripts/quality-gate.js
```

门禁依次执行：

```text
harness 检查 → 规则自检 → 冒烟测试 → 契约测试 → 打包检查
```

启用 git 后安装提交前钩子：

```bash
git config core.hooksPath .githooks
```

---

## 文档

- `AGENTS.md`：过程约束与完成标准
- `CONTEXT.md`：项目目标、现状、约定、不做
- `TOOLS.md`：工具边界与允许/拒绝操作
- `THIRD_PARTY_NOTICES.md`：第三方数据说明

---

## 许可证

代码使用 MIT License，详见 `LICENSE`。

外部词库数据来自 CC-CEDICT，按 CC BY-SA 4.0 使用，详见 `THIRD_PARTY_NOTICES.md` 与 `外部词库.js` 文件头。
