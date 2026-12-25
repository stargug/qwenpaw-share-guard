export { runBatchScan } from "./batch.ts";
export { redactContent } from "./redactor.ts";
export type { RedactionResult } from "./redactor.ts";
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
export {
  RELEASE_VERDICTS,
  RULE_CATEGORIES,
  SCAN_PROFILES,
  SEVERITIES,
} from "./types.ts";
export type {
  BatchScanResult,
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
  SkippedFile,
} from "./types.ts";
