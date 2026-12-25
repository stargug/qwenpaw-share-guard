import type {
  Finding,
  InternalMatch,
  RedactionMapEntry,
} from "./types.ts";
import { maskPreview } from "./validators.ts";

const CONTEXT_WINDOW_CHARS = 28;

// 脱敏处理输出（脱敏文本 + 零明文发现列表 + 可选本地映射）
export interface RedactionResult {
  readonly redactedContent: string;
  readonly findings: readonly Finding[];
  readonly vaultEntries: readonly RedactionMapEntry[];
}

// 可跨多个 XML 节点复用的占位符状态，保证整份 Office 文档同值占位符一致
export interface RedactionState {
  readonly prefixCounters: Map<string, number>;
  readonly valueToEntry: Map<string, MutableVaultEntry>;
}

interface MutableVaultEntry {
  readonly ruleId: string;
  readonly filePath: string;
  readonly placeholder: string;
  readonly originalValue: string;
  occurrences: number;
}

interface AppliedEdit {
  readonly match: InternalMatch;
  readonly placeholder: string;
  readonly redactedStart: number;
  readonly redactedEnd: number;
}

// 创建新的跨节点共享占位符状态
export function createRedactionState(): RedactionState {
  return {
    prefixCounters: new Map<string, number>(),
    valueToEntry: new Map<string, MutableVaultEntry>(),
  };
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

// 获取或创建同值共享占位符条目
function getOrCreateVaultEntry(
  match: InternalMatch,
  state: RedactionState
): MutableVaultEntry {
  const mapKey = `${match.ruleId}\0${normalizeMatchKey(match.ruleId, match.rawValue)}`;
  const existing = state.valueToEntry.get(mapKey);
  if (existing) {
    existing.occurrences += 1;
    return existing;
  }
  const nextIndex = (state.prefixCounters.get(match.placeholderPrefix) ?? 0) + 1;
  state.prefixCounters.set(match.placeholderPrefix, nextIndex);
  const created: MutableVaultEntry = {
    ruleId: match.ruleId,
    filePath: match.filePath,
    placeholder: `[${match.placeholderPrefix}_${nextIndex}]`,
    originalValue: match.rawValue,
    occurrences: 1,
  };
  state.valueToEntry.set(mapKey, created);
  return created;
}

// 从已经全部脱敏的安全文本中提取短上下文，数学上杜绝旁侧敏感原文泄露
function extractSafeContext(
  redactedContent: string,
  redactedStart: number,
  redactedEnd: number
): { readonly contextBefore: string; readonly contextAfter: string } {
  const rawBefore = redactedContent.slice(
    Math.max(0, redactedStart - CONTEXT_WINDOW_CHARS),
    redactedStart
  );
  const rawAfter = redactedContent.slice(
    redactedEnd,
    Math.min(redactedContent.length, redactedEnd + CONTEXT_WINDOW_CHARS)
  );
  return {
    contextBefore: rawBefore.replace(/[\r\n]+/g, " "),
    contextAfter: rawAfter.replace(/[\r\n]+/g, " "),
  };
}

// 对已完成重叠消解的匹配项执行保形脱敏，同值复用同一占位符并附带零明文 Diff 上下文
export function redactContent(
  content: string,
  matches: readonly InternalMatch[],
  sharedState?: RedactionState
): RedactionResult {
  const state = sharedState ?? createRedactionState();
  const ordered = [...matches].sort((a, b) => a.startOffset - b.startOffset);
  const chunks: string[] = [];
  const appliedEdits: AppliedEdit[] = [];
  let cursor = 0;
  let redactedCursor = 0;

  for (const match of ordered) {
    if (match.startOffset < cursor) {
      continue;
    }
    const prefixSlice = content.slice(cursor, match.startOffset);
    const entry = getOrCreateVaultEntry(match, state);
    chunks.push(prefixSlice, entry.placeholder);
    redactedCursor += prefixSlice.length;
    const redactedStart = redactedCursor;
    redactedCursor += entry.placeholder.length;
    appliedEdits.push({
      match,
      placeholder: entry.placeholder,
      redactedStart,
      redactedEnd: redactedCursor,
    });
    cursor = match.endOffset;
  }

  chunks.push(content.slice(cursor));
  const redactedContent = chunks.join("");

  const findings: Finding[] = appliedEdits.map((edit) => {
    const context = extractSafeContext(redactedContent, edit.redactedStart, edit.redactedEnd);
    return {
      ruleId: edit.match.ruleId,
      ruleName: edit.match.ruleName,
      category: edit.match.category,
      severity: edit.match.severity,
      filePath: edit.match.filePath,
      line: edit.match.line,
      column: edit.match.column,
      startOffset: edit.match.startOffset,
      endOffset: edit.match.endOffset,
      maskedPreview: maskPreview(edit.match.rawValue),
      placeholder: edit.placeholder,
      matchedLength: edit.match.rawValue.length,
      note: edit.match.note,
      contextBefore: context.contextBefore,
      contextAfter: context.contextAfter,
    };
  });

  return {
    redactedContent,
    findings,
    vaultEntries: [...state.valueToEntry.values()],
  };
}
