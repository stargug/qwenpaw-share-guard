# qwenpaw-share-guard — 文档外发隐私审查员 (ShareGuard)

面向 **QwenPaw × ModelScope AgentHub** 的 **零依赖确定性隐私扫描、算法校验防误报与保形脱敏 Agent Card**（参与 [QwenPaw 开发大赛](https://modelscope.cn/events/463/%E6%AF%94%E8%B5%9B%E4%BB%8B%E7%BB%8D) · 赛道一：Agent Card 共创，课题：「文档对外分享前的隐私检查与脱敏」）。

> 开源仓库：https://github.com/stargug/qwenpaw-share-guard ｜ 3 个可复现案例与实测输出见 [docs/SUBMISSION_POST.md](docs/SUBMISSION_POST.md)

---

## 一、为什么不能只靠大模型肉眼查隐私？

| 维度 | 仅靠 Prompt 让大模型通读 | ShareGuard（两阶段审查） |
| :--- | :--- | :--- |
| **漏检风险** | 长日志/大 JSON 容易注意力衰减漏检 | 阶段一本地确定性扫描全量覆盖 P0/P1/P2（13 条规则） |
| **误报噪音** | 容易把 `<YOUR_API_KEY>`、订单号当泄露 | 身份证 GB 11643-1999 校验 + 银行卡 Luhn 校验 + 占位符白名单 |
| **结构完整性** | 大模型重写常破坏 JSON/CSV 格式 | **保形脱敏**：仅替换值保留键名/引号，同值复用同一占位符 |
| **二次泄露风险** | 模型可能在对话里复述原始密钥 | 审计报告只存极短掩码预览，绝不写入敏感原文 |
| **软敏感盲区** | — | 阶段二由 Agent 对脱敏副本复核报价底价、客户代号、截图遮挡建议 |

---

## 二、两阶段架构流程

```text
原始文件/目录（不修改原件）
        │
        ▼
[阶段一：零依赖 TS 确定性引擎 (src/cli.ts)]
  ├─ 规则匹配（P0 凭据 / P1 个人隐私 / P2 内网与本机路径）
  ├─ 算法校验（GB 11643-1999 / Luhn / 香农熵 / 占位符过滤）
  ├─ 重叠消解（P0 > P1 > P2，防止数据库连接串被内网 IP 切碎）
  └─ 保形脱敏（同值一致占位符 + 可选 --emit-map 本地映射）
        │
        ▼
输出产物：sanitized-output/
  ├─ <stem>.sanitized<ext>   可安全外发的脱敏副本
  ├─ privacy-report.md       零明文可读审计报告（含 BLOCK/WARN/PASS）
  └─ privacy-report.json     零明文结构化审计数据
        │
        ▼
[阶段二：ShareGuard Agent (workspace/AGENTS.md)]
  └─ 仅基于脱敏副本复核商业底价、未官宣客户、人事评价与截图纯色遮挡建议
```

---

## 三、30 秒快速上手

环境要求：**Node.js `>=22.18.0`**（零运行时第三方依赖；开发类型检查仅依赖 `typescript` 与 `@types/node`）。

```bash
# 1. 运行开箱即用演示（扫描 examples/ 下 4 份 100% 虚构合成样例）
npm run demo

# 2. 扫描自己的文件或目录（不覆盖源文件）
node src/cli.ts scan ./your-docs --out ./sanitized-output --profile strict

# 3. 只读体检门禁（命中 P0 极危凭据时返回退出码 2）
node src/cli.ts check ./your-docs --profile strict --fail-on-p0

# 4. 校验 Agent Card 与 Skill 规范完整性
npm run check:card

# 5. 全量验证（类型检查 + 卡片门禁 + 自动化测试 + Demo 运行）
npm run verify
```

### 三档策略

| 策略 | 适用场景 | 脱敏范围 |
| :--- | :--- | :--- |
| `strict`（默认） | 公开社区、开源仓库、客户工单、外部群聊 | P0 + P1 全部 + P2 全部 |
| `partner` | 已签 NDA 的合作方共享文档 | P0 + P1（保留邮箱）+ P2 |
| `internal` | 内部跨团队排障流转 | P0 + 身份证 + 银行卡 |

---

## 四、项目结构

```text
qwenpaw-share-guard/
├── .well-known/agent-card.json       # 标准 A2A Agent Card 描述文件
├── workspace/                        # QwenPaw 智能体工作区
│   ├── agent.json                    # 智能体元数据与 system_prompt_files
│   ├── AGENTS.md                     # 两阶段审查 SOP 与安全红线
│   ├── SOUL.md                       # 核心审计原则与沟通风格
│   ├── PROFILE.md                    # 身份与默认策略约定
│   └── skills/share-guard/SKILL.md   # 技能说明与 YAML front matter
├── src/                              # 零依赖 TypeScript 引擎源码
│   ├── types.ts                      # 类型与常量定义
│   ├── validators.ts                 # 身份证/Luhn/香农熵/占位符/掩码预览
│   ├── rules.ts                      # 13 条分级规则与策略过滤
│   ├── scanner.ts                    # 行列二分定位与重叠匹配消解
│   ├── redactor.ts                   # 同值一致保形脱敏器
│   ├── reporter.ts                   # 零明文 Markdown / JSON 报告生成
│   ├── batch.ts                      # 文件/目录安全批处理（不改源文件）
│   ├── index.ts                      # 公开 API 导出
│   └── cli.ts                        # scan / check 命令行入口
├── scripts/check-card.mjs            # 规范校验门禁脚本（输出 card ok）
├── examples/                         # 4 份 100% 虚构合成演示样例
├── tests/                            # Node 原生单元测试与集成测试
└── docs/                             # 项目计划、会话交接与投稿草稿
```

---

## 五、导入 QwenPaw 与发布到 ModelScope AgentHub

1. 将本仓库推至 GitHub 公开仓库（MIT 许可，确认未提交 `sanitized-output/` 与 `.local-vault-map.json`）。
2. 登录 **ModelScope 魔搭社区** → AgentHub → QwenPaw 专区 → **New Agent (Custom Creation)**，框架选择 **QwenPaw**。
3. 上传/挂载 `workspace/` 中的 `AGENTS.md`、`SOUL.md`、`PROFILE.md`、`skills/share-guard/SKILL.md` 及 `.well-known/agent-card.json`，设为公开并附 GitHub 仓库互链。
4. 在社区发布介绍帖（参考 [docs/SUBMISSION_POST.md](docs/SUBMISSION_POST.md)）并在大赛页面提交。

---

## 六、合规与隐私声明

- `examples/` 中所有数据均为 **100% 虚构合成数据**，不含任何真实个人隐私或凭据。
- 本项目不依赖任何第三方云端中转或隐藏 telemetry；全部确定性扫描与脱敏在本地完成。
