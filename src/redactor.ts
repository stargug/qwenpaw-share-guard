import type {
  Finding,
  InternalMatch,
  RedactionMapEntry,
} from "./types.ts";
import { maskPreview } from "./validators.ts";

// 脱敏处理输出（脱敏文本 + 零明文发现列表 + 可选本地映射）
export interface RedactionResult {
  readonly redactedContent: string;
  readonly findings: readonly Finding[];
  readonly vaultEntries: readonly RedactionMapEntry[];
}

// 归一化同一规则下的等效写法，使 +86 138-1234-5678 与 13812345678 复用同一占位符
function normalizeMatchKey(ruleId: string, rawValue: string): string {
  if (ruleId === "china_mobile_phone") {
    return rawValue.replace(/[\s-]/g, "").replace(/^\+?86/, "");
  }
  if (ruleId === "bank_card_number") {
    return rawValue.replace(/[\s-]/g, "");
  }
  if (ruleId === "china_id_card" || ruleId === "email_address") {
    return rawValue.trim().toUpperCase();
  }
  return rawValue;
}

interface MutableVaultEntry {
  readonly ruleId: string;
  readonly filePath: string;
  readonly placeholder: string;
  readonly originalValue: string;
  occurrences: number;
}

// 获取或创建同值共享占位符条目
function getOrCreateVaultEntry(
  match: InternalMatch,
  prefixCounters: Map<string, number>,
  valueToEntry: Map<string, MutableVaultEntry>
): MutableVaultEntry {
  const mapKey = `${match.ruleId}\0${normalizeMatchKey(match.ruleId, match.rawValue)}`;
  const existing = valueToEntry.get(mapKey);
  if (existing) {
    existing.occurrences += 1;
    return existing;
  }
  const nextIndex = (prefixCounters.get(match.placeholderPrefix) ?? 0) + 1;
  prefixCounters.set(match.placeholderPrefix, nextIndex);
  const created: MutableVaultEntry = {
    ruleId: match.ruleId,
    filePath: match.filePath,
    placeholder: `[${match.placeholderPrefix}_${nextIndex}]`,
    originalValue: match.rawValue,
    occurrences: 1,
  };
  valueToEntry.set(mapKey, created);
  return created;
}

// 构造不含任何敏感原文的对外报告发现项
function toSafeFinding(match: InternalMatch, placeholder: string): Finding {
  return {
    ruleId: match.ruleId,
    ruleName: match.ruleName,
    category: match.category,
    severity: match.severity,
    filePath: match.filePath,
    line: match.line,
    column: match.column,
    startOffset: match.startOffset,
    endOffset: match.endOffset,
    maskedPreview: maskPreview(match.rawValue),
    placeholder,
    matchedLength: match.rawValue.length,
    note: match.note,
  };
}

// 对已完成重叠消解的匹配项执行保形脱敏，同值复用同一占位符保持可读性
export function redactContent(
  content: string,
  matches: readonly InternalMatch[]
): RedactionResult {
  const ordered = [...matches].sort((a, b) => a.startOffset - b.startOffset);
  const prefixCounters = new Map<string, number>();
  const valueToEntry = new Map<string, MutableVaultEntry>();
  const findings: Finding[] = [];
  const chunks: string[] = [];
  let cursor = 0;

  for (const match of ordered) {
    if (match.startOffset < cursor) {
      continue;
    }
    const entry = getOrCreateVaultEntry(match, prefixCounters, valueToEntry);
    chunks.push(content.slice(cursor, match.startOffset), entry.placeholder);
    cursor = match.endOffset;
    findings.push(toSafeFinding(match, entry.placeholder));
  }

  chunks.push(content.slice(cursor));
  return {
    redactedContent: chunks.join(""),
    findings,
    vaultEntries: [...valueToEntry.values()],
  };
}
