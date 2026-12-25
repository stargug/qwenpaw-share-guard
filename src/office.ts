import type {
  DetectionRule,
  Finding,
  RedactionMapEntry,
  ScanProfile,
} from "./types.ts";
import { createRedactionState, redactContent } from "./redactor.ts";
import type { RedactionState } from "./redactor.ts";
import { scanContent } from "./scanner.ts";
import { readZipEntries, writeZipEntries } from "./zip-store.ts";

// 支持原生零依赖保形脱敏的 Office OpenXML 扩展名集合
export const OFFICE_EXTENSIONS: ReadonlySet<string> = new Set([
  ".docx",
  ".xlsx",
  ".pptx",
]);

interface XmlTextRun {
  readonly openTag: string;
  readonly closeTag: string;
  readonly fullStart: number;
  readonly fullEnd: number;
  readonly decodedText: string;
  readonly joinedStart: number;
  readonly joinedEnd: number;
}

interface SpanEdit {
  readonly start: number;
  readonly end: number;
  readonly placeholder: string;
}

export interface OfficeProcessResult {
  readonly redactedBuffer: Buffer;
  readonly findings: readonly Finding[];
  readonly vaultEntries: readonly RedactionMapEntry[];
}

export function isOfficeExtension(ext: string): boolean {
  return OFFICE_EXTENSIONS.has(ext.toLowerCase());
}

// 解码 XML 文本节点中的标准实体字符
export function unescapeXml(value: string): string {
  return value
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&apos;", "'")
    .replaceAll("&amp;", "&");
}

// 回写 XML 时重新转义实体字符，防止破坏 OpenXML 文档结构
export function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

// 判断 ZIP 条目是否属于需要扫描文本内容的 XML 部件
function shouldScanOfficeEntry(entryName: string, ext: string): boolean {
  const normalized = ext.toLowerCase();
  if (normalized === ".docx") {
    return /^word\/(?:document|header\d+|footer\d+|comments|footnotes|endnotes)\.xml$/i.test(
      entryName
    );
  }
  if (normalized === ".xlsx") {
    return /^xl\/(?:sharedStrings|worksheets\/sheet\d+|comments\d+)\.xml$/i.test(entryName);
  }
  if (normalized === ".pptx") {
    return /^ppt\/(?:slides\/slide\d+|notesSlides\/notesSlide\d+)\.xml$/i.test(entryName);
  }
  return false;
}

// 当文本节点含首尾空格时补充 xml:space="preserve"，确保 Office 打开时不丢空格
function ensurePreserveSpace(openTag: string, nextText: string): string {
  const hasEdgeSpace = nextText.startsWith(" ") || nextText.endsWith(" ");
  if (!hasEdgeSpace || openTag.includes("xml:space=")) {
    return openTag;
  }
  return `${openTag.slice(0, -1)} xml:space="preserve">`;
}

// 将段落级替换编辑精确映射回各个原始 XML 文本节点（支持敏感词跨多个 <w:t> 拆分）
function applyEditsToRuns(
  runs: readonly XmlTextRun[],
  edits: readonly SpanEdit[]
): string[] {
  const emitted = new Array<boolean>(edits.length).fill(false);
  let editIdx = 0;

  return runs.map((run) => {
    const parts: string[] = [];
    let pos = run.joinedStart;
    while (editIdx < edits.length && (edits[editIdx]?.end ?? 0) <= pos) {
      editIdx += 1;
    }
    let localIdx = editIdx;
    while (localIdx < edits.length) {
      const edit = edits[localIdx];
      if (!edit || edit.start >= run.joinedEnd) {
        break;
      }
      if (edit.start > pos) {
        parts.push(run.decodedText.slice(pos - run.joinedStart, edit.start - run.joinedStart));
      }
      if (!emitted[localIdx]) {
        parts.push(edit.placeholder);
        emitted[localIdx] = true;
      }
      if (edit.end > run.joinedEnd) {
        pos = run.joinedEnd;
        break;
      }
      pos = edit.end;
      localIdx += 1;
    }
    if (pos < run.joinedEnd) {
      parts.push(run.decodedText.slice(pos - run.joinedStart));
    }
    return parts.join("");
  });
}

// 对一段 XML 容器内的一组文本节点执行联合扫描与保形回写
function processTextRunContainer(
  containerXml: string,
  tagName: string,
  locationLabel: string,
  profile: ScanProfile,
  rules: readonly DetectionRule[],
  allowlist: readonly string[],
  state: RedactionState,
  findingsAcc: Finding[]
): string {
  const nodeRegex = new RegExp(`(<${tagName}(?:\\s[^>]*)?>)([\\s\\S]*?)(<\\/${tagName}>)`, "g");
  const runs: XmlTextRun[] = [];
  let joinedLength = 0;

  for (let match = nodeRegex.exec(containerXml); match !== null; match = nodeRegex.exec(containerXml)) {
    const openTag = match[1] ?? "";
    const innerRaw = match[2] ?? "";
    const closeTag = match[3] ?? "";
    const decodedText = unescapeXml(innerRaw);
    runs.push({
      openTag,
      closeTag,
      fullStart: match.index,
      fullEnd: match.index + match[0].length,
      decodedText,
      joinedStart: joinedLength,
      joinedEnd: joinedLength + decodedText.length,
    });
    joinedLength += decodedText.length;
  }
  if (runs.length === 0) {
    return containerXml;
  }

  const joinedText = runs.map((run) => run.decodedText).join("");
  const matches = scanContent(joinedText, locationLabel, profile, rules, allowlist);
  if (matches.length === 0) {
    return containerXml;
  }
  const redacted = redactContent(joinedText, matches, state);
  findingsAcc.push(...redacted.findings);
  const edits: SpanEdit[] = redacted.findings.map((finding) => ({
    start: finding.startOffset,
    end: finding.endOffset,
    placeholder: finding.placeholder,
  }));
  const updatedTexts = applyEditsToRuns(runs, edits);

  const outputParts: string[] = [];
  let cursor = 0;
  for (let i = 0; i < runs.length; i += 1) {
    const run = runs[i];
    const nextText = updatedTexts[i] ?? "";
    if (!run) continue;
    outputParts.push(containerXml.slice(cursor, run.fullStart));
    const safeOpen = ensurePreserveSpace(run.openTag, nextText);
    outputParts.push(safeOpen, escapeXml(nextText), run.closeTag);
    cursor = run.fullEnd;
  }
  outputParts.push(containerXml.slice(cursor));
  return outputParts.join("");
}

// 扫描并脱敏单个 Office XML 部件（.docx 按段落合并，<w:p> 内跨 <w:t> 精准捕获）
function processOfficeXmlPart(
  xmlText: string,
  entryName: string,
  relativePath: string,
  ext: string,
  profile: ScanProfile,
  rules: readonly DetectionRule[],
  allowlist: readonly string[],
  state: RedactionState,
  findingsAcc: Finding[]
): string {
  const locationLabel = `${relativePath}#${entryName}`;
  const normalized = ext.toLowerCase();
  if (normalized === ".docx") {
    return xmlText.replace(/<w:p\b[^>]*>[\s\S]*?<\/w:p>/g, (paragraphXml) =>
      processTextRunContainer(paragraphXml, "w:t", locationLabel, profile, rules, allowlist, state, findingsAcc)
    );
  }
  if (normalized === ".xlsx") {
    return xmlText.replace(/<si\b[^>]*>[\s\S]*?<\/si>|<is\b[^>]*>[\s\S]*?<\/is>|<text\b[^>]*>[\s\S]*?<\/text>/g, (block) =>
      processTextRunContainer(block, "t", locationLabel, profile, rules, allowlist, state, findingsAcc)
    );
  }
  return xmlText.replace(/<a:p\b[^>]*>[\s\S]*?<\/a:p>/g, (paragraphXml) =>
    processTextRunContainer(paragraphXml, "a:t", locationLabel, profile, rules, allowlist, state, findingsAcc)
  );
}

// 处理完整的 .docx / .xlsx / .pptx 二进制 Buffer 并输出保形脱敏后的新文档 Buffer
export function processOfficeBuffer(
  zipBuffer: Buffer,
  relativePath: string,
  ext: string,
  profile: ScanProfile,
  rules: readonly DetectionRule[],
  allowlist: readonly string[] = []
): OfficeProcessResult {
  const entries = readZipEntries(zipBuffer);
  const nextEntries = new Map<string, Buffer>();
  const state = createRedactionState();
  const findings: Finding[] = [];

  for (const [entryName, content] of entries.entries()) {
    if (!shouldScanOfficeEntry(entryName, ext)) {
      nextEntries.set(entryName, content);
      continue;
    }
    const xmlText = content.toString("utf8");
    const updatedXml = processOfficeXmlPart(
      xmlText,
      entryName,
      relativePath,
      ext,
      profile,
      rules,
      allowlist,
      state,
      findings
    );
    nextEntries.set(entryName, Buffer.from(updatedXml, "utf8"));
  }

  return {
    redactedBuffer: writeZipEntries(nextEntries),
    findings,
    vaultEntries: [...state.valueToEntry.values()],
  };
}
