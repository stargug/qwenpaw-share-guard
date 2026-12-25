import type {
  BatchScanResult,
  Finding,
  ReleaseVerdict,
  Severity,
} from "./types.ts";

// 按等级统计命中数量
export function countBySeverity(
  findings: readonly Finding[]
): Record<Severity, number> {
  const counts: Record<Severity, number> = { P0: 0, P1: 0, P2: 0 };
  for (const item of findings) {
    counts[item.severity] += 1;
  }
  return counts;
}

// 依据最高风险等级判定放行结论：任一 P0 即阻断
export function determineVerdict(
  findings: readonly Finding[]
): ReleaseVerdict {
  if (findings.some((item) => item.severity === "P0")) {
    return "BLOCK";
  }
  if (findings.length > 0) {
    return "WARN";
  }
  return "PASS";
}

// 对 Markdown 表格单元格中的竖线与换行转义，防止破坏排版
function escapeMarkdownCell(value: string): string {
  return value.replaceAll("|", "\\|").replace(/[\r\n]+/g, " ");
}

// 生成面向人工审阅与 QwenPaw 阶段二语义复核的 Markdown 隐私体检报告
export function formatMarkdownReport(result: BatchScanResult): string {
  const lines: string[] = [
    "# 文档外发隐私体检与脱敏审计报告",
    "",
    `- **放行结论**：\`${result.verdict}\`（${describeVerdict(result.verdict)}）`,
    `- **扫描策略**：\`${result.profile}\``,
    `- **扫描时间**：${result.scannedAt}`,
    `- **扫描目标**：\`${result.inputPath}\``,
    `- **文件数量**：已扫描 ${result.totalFilesScanned} 个，跳过 ${result.skippedFiles.length} 个`,
    `- **命中统计**：合计 **${result.totalFindings}** 处（P0 极危：${result.countsBySeverity.P0} ｜ P1 高敏 PII：${result.countsBySeverity.P1} ｜ P2 内网/路径：${result.countsBySeverity.P2}）`,
    "",
    "> 安全说明：本报告仅记录极短掩码预览与占位符，**不包含任何原始敏感明文**，可安全留档。",
    "",
    "## 一、逐文件明细",
    "",
  ];

  for (const file of result.files) {
    lines.push(`### \`${file.relativePath}\`（结论：\`${file.verdict}\`，命中 ${file.findings.length} 处）`);
    if (file.findings.length === 0) {
      lines.push("", "未发现命中当前策略的敏感信息。", "");
      continue;
    }
    lines.push(
      "",
      "| 等级 | 位置 | 规则 | 掩码预览 | 占位符 | 提示 |",
      "| :--- | :--- | :--- | :--- | :--- | :--- |"
    );
    for (const item of file.findings) {
      lines.push(
        `| ${item.severity} | L${item.line}:C${item.column} | ${escapeMarkdownCell(item.ruleName)} | \`${escapeMarkdownCell(item.maskedPreview)}\` | \`${item.placeholder}\` | ${escapeMarkdownCell(item.note)} |`
      );
    }
    lines.push("");
  }

  appendSemanticChecklist(lines, result);
  return lines.join("\n");
}

// 追加放行结论解释文案
function describeVerdict(verdict: ReleaseVerdict): string {
  if (verdict === "BLOCK") {
    return "发现 P0 极危凭据，严禁直接外发，请先核查脱敏副本并轮换密钥";
  }
  if (verdict === "WARN") {
    return "无 P0 凭据，但包含 P1/P2 敏感信息，请使用脱敏副本并完成阶段二复核";
  }
  return "未命中确定性敏感规则，仍建议完成下方阶段二语义复核";
}

// 追加跳过文件记录与阶段二 Agent 语义二审清单
function appendSemanticChecklist(
  lines: string[],
  result: BatchScanResult
): void {
  if (result.skippedFiles.length > 0) {
    lines.push("## 二、已跳过文件", "");
    for (const skipped of result.skippedFiles) {
      lines.push(`- \`${skipped.relativePath}\`：${skipped.reason}`);
    }
    lines.push("");
  }
  lines.push(
    "## 三、阶段二：语义级隐私复核清单（由 ShareGuard Agent 继续检查）",
    "",
    "- [ ] **商业与财务信息**：是否包含未公开营收、利润、报价底价、折扣条款或预算上限？",
    "- [ ] **客户与项目代号**：是否出现真实客户全称、未官宣合作方、内部项目代号？",
    "- [ ] **人事与评价**：是否涉及薪资绩效、离职原因、内部争议或非公开组织架构？",
    "- [ ] **附带截图/图片**：若文档内含截图，请对敏感字段使用**纯色不透明色块**遮挡（禁止使用可被反推的浅色马赛克），并略微扩大覆盖边界。",
    "- [ ] **映射表防误发**：如启用了 `--emit-map`，请确认 `.local-vault-map.json` 仅留在本地且未打包进外发压缩包。",
    ""
  );
}

// 输出零明文的结构化 JSON 审计报告
export function formatJsonReport(result: BatchScanResult): string {
  return JSON.stringify(result, null, 2);
}
