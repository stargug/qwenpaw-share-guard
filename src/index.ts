export { runBatchScan } from "./batch.ts";
export { compileCustomTermRules, loadShareGuardConfig } from "./config.ts";
export { formatHtmlReport } from "./html-reporter.ts";
export {
  OFFICE_EXTENSIONS,
  escapeXml,
  isOfficeExtension,
  processOfficeBuffer,
  unescapeXml,
} from "./office.ts";
export type { OfficeProcessResult } from "./office.ts";
export { createRedactionState, redactContent } from "./redactor.ts";
export type { RedactionResult, RedactionState } from "./redactor.ts";
export {
  countBySeverity,
  determineVerdict,
  formatJsonReport,
  formatMarkdownReport,
} from "./reporter.ts";
export { DEFAULT_RULES, shouldRedactByProfile } from "./rules.ts";
export {
  computeLineAndColumn,
  resolveOverlappingMatches,
  scanContent,
} from "./scanner.ts";
export {
  calculateShannonEntropy,
  isLikelyPlaceholder,
  isValidChinaIdCard,
  isValidLuhn,
  maskPreview,
} from "./validators.ts";
export { crc32, readZipEntries, writeZipEntries } from "./zip-store.ts";
export {
  RELEASE_VERDICTS,
  RULE_CATEGORIES,
  SCAN_PROFILES,
  SEVERITIES,
} from "./types.ts";
export type {
  BatchScanResult,
  CustomTermConfig,
  DetectionRule,
  ExtractedTarget,
  FileScanResult,
  Finding,
  InternalMatch,
  RedactionMapEntry,
  ReleaseVerdict,
  RuleCategory,
  ScanOptions,
  ScanProfile,
  Severity,
  ShareGuardConfig,
  SkippedFile,
} from "./types.ts";
