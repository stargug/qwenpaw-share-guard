# 项目计划与会话交接档案（qwenpaw-share-guard）

## 一、赛事信息

- **赛事**：QwenPaw 开发大赛（ModelScope × QwenPaw × AgentScope Platform）
- **赛道**：赛道一 · Agent Card 共创
- **课题**：文档对外分享前的隐私检查与脱敏
- **截止时间**：2027-01-12 23:59（北京时间）
- **奖池**：¥20,000 等值 AgentScope Platform Token（16 个主奖 + 10 个社区传播奖）

---

## 二、里程碑进度

- [x] **M1（2026-12-25）**：完成零依赖 TypeScript 核心引擎（13 条分级规则、身份证/Luhn 算法防误报、重叠消解、保形脱敏、零明文报告）
- [x] **M2（2026-12-25）**：对齐 `agentscope-ai/QwenPaw` 规范构建 `workspace/`、`SKILL.md`、`.well-known/agent-card.json` 与 `scripts/check-card.mjs` 门禁
- [x] **M3（2026-12-25）**：完成 4 份 100% 合成演示样例、3 套自动化测试与参赛文档草稿
- [x] **M4（2026-12-25）**：在 GitHub 新建公开仓库 `https://github.com/stargug/qwenpaw-share-guard` 并推送代码
- [ ] **M5（待登录魔搭后执行）**：在 [ModelScope AgentHub](https://modelscope.cn/agents) 发布 QwenPaw Agent Card 并附 GitHub 互链
- [ ] **M6（待登录魔搭与 AgentScope 后执行）**：在 [魔搭社区发帖页](https://modelscope.cn/posts/create) 发布 [SUBMISSION_POST.md](SUBMISSION_POST.md)（已含 3 个可复现案例），在 [AgentScope 设置页](https://platform.agentscope.io/settings) 绑定魔搭账号，并前往 [大赛提交页](https://platform.agentscope.io/qwenpaw-contest) 提交表单
- [ ] **M7（可选加分）**：基于本引擎封装 `qwenpaw-share-guard-plugin` 同步冲击赛道二（功能扩展插件，一人每赛道可投最多 3 件）

---

## 三、架构取舍记录

1. **为什么选用零依赖 Node 24 原生 TypeScript 而不是 Python？**
   - 本机无 Python 运行时，Node.js `v24.18.0` 可直接执行严格类型约束的 `.ts`（配合擦除语法与显式 `.ts` 后缀），且做到零运行时依赖、评委下载即可 `npm run demo` 一键复现。
2. **为什么采用「确定性引擎 + Agent 语义二审」双阶段架构？**
   - 单独靠大模型通读易漏检密钥/卡号且易复述敏感明文；单独靠正则无法识别“年度打包底价 18 万”等商业软敏感信息。两阶段互补直接回应大赛评分对「完成质量 + 稳定性与可复用性」的高权重。
3. **为什么不静态硬编码真实供应商密钥前缀？**
   - 避免触发 GitHub Secret Scanning 误报；真实前缀格式在单元测试中通过字符串拼接动态构造。

---

## 四、会话交接摘要（供新会话直接续接）

- **当前状态**：`d:\Antigravity\qwenpaw-share-guard` 已完成代码、测试、门禁与本地 Git 初始提交（未 push）。
- **下次继续可直接执行的命令**：
  - `cd d:\Antigravity\qwenpaw-share-guard && npm run verify`
- **待补充项**：
  1. GitHub 仓库 URL：`https://github.com/stargug/qwenpaw-share-guard`（已推送）；
  2. ModelScope AgentHub 作品详情页 URL（创建后回填到 `README.md` 与 `docs/SUBMISSION_POST.md`）；
  3. 魔搭社区介绍帖 URL（发帖后提交至 `https://platform.agentscope.io/qwenpaw-contest`）；
  4. 实测完成后更新 [ledger.md](../../sub-offset-hub/ledger.md) 中的参赛与获奖状态。
