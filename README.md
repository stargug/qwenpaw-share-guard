# qwenpaw-share-guard v1.0.0 — 文档外发隐私审查员 (ShareGuard)

面向 **QwenPaw × ModelScope AgentHub** 的 **零运行时依赖确定性隐私扫描、原生 Office（`.docx`/`.xlsx`/`.pptx`）保形脱敏、交互式 HTML 安全 Diff 报告与两阶段审查 Agent Card**（参与 [QwenPaw 开发大赛](https://modelscope.cn/events/463/%E6%AF%94%E8%B5%9B%E4%BB%8B%E7%BB%8D) · 赛道一：Agent Card 共创，课题：「文档对外分享前的隐私检查与脱敏」）。

> 开源仓库：https://github.com/stargug/qwenpaw-share-guard ｜ 3 个可复现案例与参赛介绍帖见 [docs/SUBMISSION_POST.md](docs/SUBMISSION_POST.md)

---

## 一、核心亮点（为什么不止是“一段 Prompt”）

| 维度 | 仅靠大模型肉眼查隐私 | ShareGuard v1.0.0（两阶段引擎 + Agent Card） |
| :--- | :--- | :--- |
| **办公文档支持** | 无法直接安全改写二进制文档 | **零依赖原生解析 `.docx` / `.xlsx` / `.pptx`**（基于 `node:zlib` 自实现 ZIP 读写，支持 Word 跨 `<w:t>` 节点拆词精准脱敏） |
| **规则与扩展性** | 依赖提示词稳定性 | **17 条分级规则**（含 URL 查询参数令牌、Base64 解码凭据、身份证 GB 11643-1999、银行卡 Luhn、固话、车牌）+ **`.shareguardrc.json` 自定义词表与白名单** |
| **防二次泄露** | 回复或报告容易复述敏感原文 | 报告只含极短掩码预览与占位符，**Diff 上下文截取自已脱敏文本**，数学上杜绝旁侧原文泄露 |
| **可视化体验** | 纯文字输出难以审查 | 自动生成**单文件零外链 `privacy-report.html`**（等级筛选、搜索、表格/红绿 Diff 视图切换、可勾选语义复核清单、严格 XSS 转义） |
| **可复现定量评测** | 无客观指标 | 内置 `npm run benchmark`（**56 条边界正负样本**，一条命令复现 Precision / Recall / F1 / FPR / 格式完好率） |

---

## 二、56 用例定量评测基准（实测结果）

执行 `npm run benchmark`（Node.js `v24.18.0` 实测，零第三方运行时依赖）：

| 指标 | 实测值 |
| :--- | :--- |
| 用例总数 | **56 条**（正样本 34 / 强迷惑负样本 22） |
| 内置检测规则 | **17 条**（P0 极危凭据 8 条 / P1 高敏 PII 5 条 / P2 内网与资产 4 条） |
| 混淆矩阵 | `TP=34`, `FP=0`, `FN=0`, `TN=22` |
| 精准率 (Precision) | **100.00%** |
| 召回率 (Recall) | **100.00%** |
| 综合 F1 分数 | **100.00%** |
| 误报率 (FPR) | **0.00%** |
| 格式完好率（JSON / DOCX / XLSX） | **3/3 (100%)** |
| 总耗时 | **4.87 ms** |

> 说明：基准集覆盖 17 类规则与常见强迷惑负样本（占位符、非法校验位 18 位订单号、非法 Luhn 物流单号、普通 Base64 文本、版本号、示例邮箱等），用于回归验证。真实业务场景中仍建议配合阶段二 Agent 语义二审。

---

## 三、30 秒快速上手

环境要求：**Node.js `>=22.18.0`**（零生产第三方依赖；开发类型检查仅需 `typescript` 与 `@types/node`）。

```bash
# 1. 运行开箱即用演示（扫描 examples/ 下 6 份合成样例，含 .docx 与 .xlsx）
npm run demo

# 2. 扫描自己的文件、目录或 Office 文档（绝不覆盖源文件）
node src/cli.ts scan ./your-docs --out ./sanitized-output --profile strict

# 3. 使用自定义敏感词表与误报白名单
node src/cli.ts scan ./your-docs --out ./sanitized-output --config ./.shareguardrc.json

# 4. 只读体检门禁（命中 P0 极危凭据时返回退出码 2）
node src/cli.ts check ./your-docs --profile strict --fail-on-p0

# 5. 运行全量验证（类型检查 + Agent Card 门禁 + 19 项测试 + 56 用例 Benchmark + 6 份样例 Demo）
npm run verify
```

### 三档策略

| 策略 | 适用场景 | 扫描范围 |
| :--- | :--- | :--- |
| `strict`（默认） | 公开社区、开源仓库、客户工单、外部群聊 | P0 + P1 全部 + P2 全部 + 自定义词表 |
| `partner` | 已签 NDA 的合作方对接文档 | P0 + P1（保留邮箱）+ P2 + 自定义词表 |
| `internal` | 公司内部跨团队排障流转 | P0 + 身份证 + 银行卡 + 自定义词表 |

---

## 四、项目结构

```text
qwenpaw-share-guard/
├── .well-known/agent-card.json       # 标准 A2A Agent Card 描述文件（v1.0.0）
├── workspace/                        # QwenPaw 智能体工作区
│   ├── agent.json                    # 智能体元数据与 system_prompt_files
│   ├── AGENTS.md                     # 两阶段审查 SOP 与安全红线
│   ├── SOUL.md                       # 核心审计原则与沟通风格
│   ├── PROFILE.md                    # 身份与默认策略约定
│   └── skills/share-guard/SKILL.md   # 技能说明与 YAML front matter
├── src/                              # 零依赖 TypeScript 引擎源码
│   ├── zip-store.ts                  # 标准 ZIP/DEFLATE/CRC32 读写（零依赖）
│   ├── office.ts                     # .docx/.xlsx/.pptx 解析与跨 <w:t> 保形脱敏
│   ├── config.ts                     # .shareguardrc.json 自定义词表与白名单
│   ├── html-reporter.ts              # 零明文零外链交互式 HTML 安全 Diff 报告
│   ├── types.ts                      # 类型与常量定义
│   ├── validators.ts                 # 身份证/Luhn/香农熵/占位符/掩码预览
│   ├── rules.ts                      # 17 条分级规则（含 URL/Base64/固话/车牌）
│   ├── scanner.ts                    # 行列二分定位、白名单过滤与重叠消解
│   ├── redactor.ts                   # 同值一致保形脱敏器与安全上下文提取
│   ├── reporter.ts                   # 零明文 Markdown / JSON 报告生成
│   ├── batch.ts                      # 文本 + Office 安全批处理（不改源文件）
│   ├── index.ts                      # 公开 API 导出
│   └── cli.ts                        # scan / check 命令行入口
├── scripts/
│   ├── check-card.mjs                # 规范校验门禁脚本（输出 card ok）
│   ├── generate-office-examples.ts   # 生成合成 .docx / .xlsx 演示样例
│   └── run-benchmark.ts              # 56 用例定量评测基准脚本
├── examples/                         # 6 份 100% 虚构合成演示样例（含 .docx / .xlsx）
├── tests/                            # 4 套 Node 原生测试集（19 个用例）
└── docs/                             # 项目计划、会话交接与参赛介绍帖
```

---

## 五、合规与隐私声明

- `examples/` 下全部 6 份样例（含 `.docx` 与 `.xlsx`）均为 **100% 虚构合成数据**，不含任何真实个人隐私或凭据。
- 本项目不依赖任何第三方云端中转或遥测；全部扫描、脱敏与 HTML 报告生成均在本地离线完成。
