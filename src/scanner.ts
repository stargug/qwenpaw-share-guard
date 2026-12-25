import type {
  DetectionRule,
  InternalMatch,
  ScanProfile,
  Severity,
} from "./types.ts";
import { DEFAULT_RULES, shouldRedactByProfile } from "./rules.ts";

// 风险等级数值权重，用于重叠匹配时保留更高危的命中
const SEVERITY_PRIORITY: Record<Severity, number> = {
  P0: 3,
  P1: 2,
  P2: 1,
};

// 预先构建每行起始偏移表，配合二分查找将行号定位降至 O(log L)
function buildLineStarts(content: string): number[] {
  const lineStarts: number[] = [0];
  for (let i = 0; i < content.length; i += 1) {
    if (content[i] === "\n") {
      lineStarts.push(i + 1);
    }
  }
  return lineStarts;
}

// 计算字符偏移对应的 1-based 行号与列号
export function computeLineAndColumn(
  lineStarts: readonly number[],
  offset: number
): { readonly line: number; readonly column: number } {
  let low = 0;
  let high = lineStarts.length - 1;
  while (low <= high) {
    const mid = Math.floor((low + high) / 2);
    const start = lineStarts[mid] ?? 0;
    if (start <= offset) {
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }
  const lineIndex = Math.max(0, high);
  const lineStart = lineStarts[lineIndex] ?? 0;
  return { line: lineIndex + 1, column: offset - lineStart + 1 };
}

// 判断命中文本是否在用户配置的白名单中（忽略首尾空格与常见大小写差异）
function isAllowlisted(rawValue: string, allowSet: ReadonlySet<string>): boolean {
  if (allowSet.size === 0) {
    return false;
  }
  const normalized = rawValue.trim().toLowerCase();
  if (allowSet.has(normalized)) {
    return true;
  }
  const compact = normalized.replace(/[\s-]/g, "");
  return allowSet.has(compact);
}

// 执行单条规则的全部匹配（复制正则对象以规避 lastIndex 跨调用污染）
function runSingleRule(
  content: string,
  filePath: string,
  lineStarts: readonly number[],
  rule: DetectionRule,
  allowSet: ReadonlySet<string>
): InternalMatch[] {
  const flags = rule.pattern.flags.includes("d")
    ? rule.pattern.flags
    : `${rule.pattern.flags}d`;
  const regex = new RegExp(rule.pattern.source, flags);
  const matches: InternalMatch[] = [];

  for (
    let execResult = regex.exec(content);
    execResult !== null;
    execResult = regex.exec(content)
  ) {
    if (execResult[0].length === 0) {
      regex.lastIndex += 1;
      continue;
    }
    const target = rule.extractValue
      ? rule.extractValue(execResult)
      : {
          rawValue: execResult[0],
          startOffset: execResult.index,
          endOffset: execResult.index + execResult[0].length,
        };
    if (target === null || isAllowlisted(target.rawValue, allowSet)) {
      continue;
    }
    if (rule.validate && !rule.validate(target.rawValue, execResult)) {
      continue;
    }
    const pos = computeLineAndColumn(lineStarts, target.startOffset);
    matches.push({
      ruleId: rule.id,
      ruleName: rule.name,
      category: rule.category,
      severity: rule.severity,
      placeholderPrefix: rule.placeholderPrefix,
      filePath,
      line: pos.line,
      column: pos.column,
      startOffset: target.startOffset,
      endOffset: target.endOffset,
      rawValue: target.rawValue,
      note: rule.note ?? rule.description,
    });
  }
  return matches;
}

// 消解重叠区间：优先保留更高危等级，同级保留范围更长者，防止 URI 被拆碎
export function resolveOverlappingMatches(
  matches: readonly InternalMatch[]
): InternalMatch[] {
  const sorted = [...matches].sort((left, right) => {
    const severityDiff =
      SEVERITY_PRIORITY[right.severity] - SEVERITY_PRIORITY[left.severity];
    if (severityDiff !== 0) {
      return severityDiff;
    }
    const lengthDiff =
      right.endOffset - right.startOffset - (left.endOffset - left.startOffset);
    if (lengthDiff !== 0) {
      return lengthDiff;
    }
    return left.startOffset - right.startOffset;
  });

  const selected: InternalMatch[] = [];
  for (const candidate of sorted) {
    const hasOverlap = selected.some(
      (existing) =>
        candidate.startOffset < existing.endOffset &&
        candidate.endOffset > existing.startOffset
    );
    if (!hasOverlap) {
      selected.push(candidate);
    }
  }
  return selected.sort((a, b) => a.startOffset - b.startOffset);
}

// 按指定策略与可选白名单扫描一段文本，返回无重叠的内部匹配列表
export function scanContent(
  content: string,
  filePath: string,
  profile: ScanProfile = "strict",
  rules: readonly DetectionRule[] = DEFAULT_RULES,
  allowlist: readonly string[] = []
): InternalMatch[] {
  const lineStarts = buildLineStarts(content);
  const allowSet = new Set(allowlist.map((item) => item.trim().toLowerCase()));
  const rawMatches: InternalMatch[] = [];
  for (const rule of rules) {
    if (!shouldRedactByProfile(rule, profile)) {
      continue;
    }
    rawMatches.push(...runSingleRule(content, filePath, lineStarts, rule, allowSet));
  }
  return resolveOverlappingMatches(rawMatches);
}
