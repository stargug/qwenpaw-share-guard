# 项目计划与会话交接档案（qwenpaw-share-guard v1.0.0）

## 一、赛事信息

- **赛事**：QwenPaw 开发大赛（ModelScope × QwenPaw × AgentScope Platform）
- **赛道**：赛道一 · Agent Card 共创
- **课题**：文档对外分享前的隐私检查与脱敏
- **截止时间**：2027-01-12 23:59（北京时间）
- **奖池**：¥20,000 等值 AgentScope Platform Token（16 个主奖 + 10 个社区传播奖）

---

## 二、里程碑进度

- [x] **M1（2026-12-25）**：完成 v0.1.0 零依赖 TypeScript 引擎、Agent Card 工作区与门禁脚本
- [x] **M2（2026-12-25）**：按路线 A 升级至 **v1.0.0 旗舰版**：
  - 零依赖 `src/zip-store.ts` + `src/office.ts` 原生支持 `.docx` / `.xlsx` / `.pptx`（含 Word 跨 `<w:t>` 拆词保形脱敏）
  - 扩展至 **17 条分级规则**（新增 URL 查询参数令牌、Base64 解码凭据验证、固定电话、机动车号牌）
  - 新增 `src/config.ts` 支持 `.shareguardrc.json` 自定义词表与白名单
  - 新增 `src/html-reporter.ts` 输出单文件零明文零外链交互式 HTML 安全 Diff 报告
  - 新增 `scripts/run-benchmark.ts`（56 用例定量评测基准，实测 **F1 100.00% / FPR 0.00% / 格式完好率 3/3 / 耗时 4.87 ms**）
  - 扩充至 **19/19** 测试全绿 + 6 份合成样例（含 `.docx`、`.xlsx`）
- [x] **M3（2026-12-25）**：推送 v1.0.0 至公开 GitHub 仓库 `https://github.com/stargug/qwenpaw-share-guard`
- [ ] **M4（待账号绑定与报名后发布）**：
  - 在 `https://platform.agentscope.io/settings` 点击 `+ Bind` 绑定魔搭账号 `starcca`
  - 在 `https://platform.agentscope.io/qwenpaw-contest` 完成参赛报名表（实名/邮箱/手机/单位/身份）
  - 在 `https://modelscope.cn/skills` 创建 `share-guard` Skill（如采用网页端挂载）
  - 在 `https://modelscope.cn/agents/create?template=custom` 发布 QwenPaw Agent Card（上传 `AGENTS.md` / `SOUL.md` / `PROFILE.md`）
  - 在 `https://modelscope.cn/posts/create` 发布 [SUBMISSION_POST.md](SUBMISSION_POST.md)（已含 3 个可复现案例与 Benchmark 实测）并回填链接至 `qwenpaw-contest`
- [ ] **M5（可选加分）**：基于本引擎封装 `qwenpaw-share-guard-plugin` 同步冲击赛道二（一人每赛道可投最多 3 件）

---

## 三、已确认的平台账户与页面结构（2026-12-25 勘察）

- **GitHub**：`stargug`（已绑定至 AgentScope 平台）
- **ModelScope（魔搭）**：命名空间 `starcca`（`https://modelscope.cn/agents/create?template=custom`）
  - `系统设定`：多文件上传控件（`<input type="file" multiple>`），可直接上传 `AGENTS.md`、`SOUL.md`、`PROFILE.md`
  - `Skill`：从「Skills 中心」或「我创建的 Skills」弹窗勾选
- **AgentScope**：昵称 `stargug`（`https://platform.agentscope.io/settings`，魔搭账号待点 `+ Bind` 绑定；`qwenpaw-contest` 待填写参赛报名表）
- **魔搭社区发帖页**：`https://modelscope.cn/posts/create`（标题上限 128 字，富文本编辑器，支持通过 `+ 添加展示组件` 关联竞赛/活动组件）
