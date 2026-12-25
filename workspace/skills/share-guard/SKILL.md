---
name: share-guard
description: 对外分享文档、日志、配置文件或表格前的确定性隐私扫描、算法校验防误报与保形脱敏工具，生成零明文审计报告与可安全外发的脱敏副本。
metadata:
  version: "0.1.0"
  requires:
    bins: [node]
---

# share-guard 技能使用说明

当需要检查或脱敏待外发的 Markdown、TXT、日志、JSON、YAML、CSV、环境变量或代码文件时，调用本地零依赖 CLI：

## 常用命令

1. **生成脱敏副本与审计报告（推荐，不修改源文件）**：
   ```bash
   node src/cli.ts scan <文件或目录> --out sanitized-output --profile strict
   ```
2. **需要本地核对映射时追加 `--emit-map`（严禁外发该映射文件）**：
   ```bash
   node src/cli.ts scan <文件或目录> --out sanitized-output --profile strict --emit-map
   ```
3. **只读体检门禁（命中 P0 时返回退出码 2）**：
   ```bash
   node src/cli.ts check <文件或目录> --profile strict --fail-on-p0
   ```
4. **终端直接读取结构化 JSON 报告**：
   ```bash
   node src/cli.ts check <文件或目录> --json
   ```

## 三档策略选择

| 档位 | 适用场景 | 扫描范围 |
| :--- | :--- | :--- |
| `strict`（默认） | 公开社区、开源仓库、客户工单、群聊外发 | P0 凭据 + P1 全部 PII + P2 内网 IP/域名/本机路径 |
| `partner` | 已签 NDA 的合作方对接文档 | P0 + P1（不含业务邮箱）+ P2 |
| `internal` | 公司内部跨团队流转排障 | P0 凭据 + 身份证号 + 银行卡号 |

## 输出产物说明

- `<name>.sanitized<ext>`：已完成保形脱敏的安全副本（同值复用同一占位符，JSON 仍合法可解析）。
- `privacy-report.md`：可读审计报告（含 `BLOCK / WARN / PASS` 结论、仅含极短掩码预览、附阶段二语义复核清单）。
- `privacy-report.json`：结构化零明文审计数据。
- `.local-vault-map.json`：仅在 `--emit-map` 时生成，**严禁随脱敏副本外发**。

## 异常排查

- 若提示 `输入路径不存在`，先核对绝对或相对路径。
- 若提示某文件“已跳过”，说明为非支持扩展名（如二进制图片/PDF）或超过 5 MB 上限；图片截图需人工使用纯色不透明色块遮挡。
- 本技能仅需 Node.js `>=22.18.0`，零第三方运行时依赖。
