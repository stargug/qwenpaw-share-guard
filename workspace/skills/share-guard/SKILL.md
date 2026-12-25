---
name: share-guard
description: 对外分享文本、配置、代码、日志及 .docx/.xlsx/.pptx 办公文件前的零依赖隐私扫描（17 条规则 + 自定义词表/白名单）、保形脱敏与交互式 HTML 安全 Diff 报告工具。
metadata:
  version: "1.0.0"
  requires:
    bins: [node]
---

# share-guard 技能使用说明（v1.0.0）

当需要检查或脱敏待外发的 Markdown、TXT、日志、JSON、YAML、CSV、代码，以及 **`.docx` / `.xlsx` / `.pptx`** 办公文档时，调用本地零依赖 CLI：

## 常用命令

1. **生成脱敏副本与 MD/JSON/HTML 安全 Diff 审计报告（不修改源文件）**：
   ```bash
   node src/cli.ts scan <文件或目录> --out sanitized-output --profile strict
   ```
2. **加载自定义内部项目代号与白名单配置**：
   ```bash
   node src/cli.ts scan <文件或目录> --out sanitized-output --config ./.shareguardrc.json
   ```
3. **需要本地核对映射时追加 `--emit-map`（严禁外发该映射文件）**：
   ```bash
   node src/cli.ts scan <文件或目录> --out sanitized-output --profile strict --emit-map
   ```
4. **只读体检门禁（命中 P0 极危凭据返回退出码 2）**：
   ```bash
   node src/cli.ts check <文件或目录> --profile strict --fail-on-p0
   ```
5. **运行 56 用例定量评测基准**：
   ```bash
   npm run benchmark
   ```

## 三档策略选择

| 档位 | 适用场景 | 扫描范围 |
| :--- | :--- | :--- |
| `strict`（默认） | 公开社区、开源仓库、客户工单、群聊外发 | P0 全部 + P1 全部 + P2 全部 + 自定义词表 |
| `partner` | 已签 NDA 的合作方对接文档 | P0 + P1（保留邮箱）+ P2 + 自定义词表 |
| `internal` | 公司内部跨团队流转排障 | P0 + 身份证号 + 银行卡号 + 自定义词表 |

## 输出产物说明

- `<name>.sanitized<ext>`：已完成保形脱敏的安全副本（含 `.docx`/`.xlsx`/`.pptx`，保留原有样式与可解析结构）。
- `privacy-report.html`：单文件零外链交互式 HTML 安全 Diff 审计报告（支持等级筛选、关键词搜索、表格/Diff 视图切换与复核清单勾选）。
- `privacy-report.md` / `privacy-report.json`：零明文审计报告（仅含极短掩码预览与来自已脱敏副本的短上下文）。
- `.local-vault-map.json`：仅在 `--emit-map` 时生成，**严禁随脱敏副本外发**。
