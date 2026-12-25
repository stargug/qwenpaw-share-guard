// 隐私风险等级常量（按阻断优先级排序）
export const SEVERITIES = ["P0", "P1", "P2"] as const;
export type Severity = (typeof SEVERITIES)[number];

// 扫描策略档位：严格外发 / 合作方共享 / 内部流转
export const SCAN_PROFILES = ["strict", "partner", "internal"] as const;
export type ScanProfile = (typeof SCAN_PROFILES)[number];

// 放行结论枚举值
export const RELEASE_VERDICTS = ["BLOCK", "WARN", "PASS"] as const;
export type ReleaseVerdict = (typeof RELEASE_VERDICTS)[number];

// 敏感规则大类
export const RULE_CATEGORIES = ["credential", "pii", "network", "path", "custom"] as const;
export type RuleCategory = (typeof RULE_CATEGORIES)[number];

// 自定义敏感词配置项（支持 .shareguardrc.json）
export interface CustomTermConfig {
  readonly term: string;
  readonly label?: string;
  readonly severity?: Severity;
}

// 项目级配置文件结构（.shareguardrc.json）
export interface ShareGuardConfig {
  readonly customTerms: readonly CustomTermConfig[];
  readonly allowlist: readonly string[];
}

// 规则提取出的目标值与在原文中的精确起止偏移（用于保形脱敏）
export interface ExtractedTarget {
  readonly rawValue: string;
  readonly startOffset: number;
  readonly endOffset: number;
}

// 单条检测规则定义
export interface DetectionRule {
  readonly id: string;
  readonly name: string;
  readonly category: RuleCategory;
  readonly severity: Severity;
  readonly pattern: RegExp;
  readonly placeholderPrefix: string;
  readonly description: string;
  readonly validate?: (rawValue: string, match: RegExpExecArray) => boolean;
  readonly extractValue?: (match: RegExpExecArray) => ExtractedTarget | null;
  readonly note?: string;
}

// 内部匹配结果（含敏感原文，仅限脱敏引擎内存使用，严禁写入审计报告）
export interface InternalMatch {
  readonly ruleId: string;
  readonly ruleName: string;
  readonly category: RuleCategory;
  readonly severity: Severity;
  readonly placeholderPrefix: string;
  readonly filePath: string;
  readonly line: number;
  readonly column: number;
  readonly startOffset: number;
  readonly endOffset: number;
  readonly rawValue: string;
  readonly note: string;
}

// 对外可安全落盘的发现项（不含任何敏感明文，上下文来自已脱敏文本）
export interface Finding {
  readonly ruleId: string;
  readonly ruleName: string;
  readonly category: RuleCategory;
  readonly severity: Severity;
  readonly filePath: string;
  readonly line: number;
  readonly column: number;
  readonly startOffset: number;
  readonly endOffset: number;
  readonly maskedPreview: string;
  readonly placeholder: string;
  readonly matchedLength: number;
  readonly note: string;
  readonly contextBefore?: string;
  readonly contextAfter?: string;
}

// 本地可选留存的脱敏映射条目（仅在 --emit-map 时写入独立文件）
export interface RedactionMapEntry {
  readonly filePath: string;
  readonly ruleId: string;
  readonly placeholder: string;
  readonly originalValue: string;
  readonly occurrences: number;
}

// 单文件扫描与脱敏结果
export interface FileScanResult {
  readonly filePath: string;
  readonly relativePath: string;
  readonly outputPath?: string;
  readonly findings: readonly Finding[];
  readonly verdict: ReleaseVerdict;
  readonly countsBySeverity: Record<Severity, number>;
}

// 跳过文件的原因记录
export interface SkippedFile {
  readonly relativePath: string;
  readonly reason: string;
}

// 批量扫描汇总结果
export interface BatchScanResult {
  readonly inputPath: string;
  readonly outputDir?: string;
  readonly htmlReportPath?: string;
  readonly profile: ScanProfile;
  readonly scannedAt: string;
  readonly verdict: ReleaseVerdict;
  readonly totalFilesScanned: number;
  readonly totalFindings: number;
  readonly countsBySeverity: Record<Severity, number>;
  readonly files: readonly FileScanResult[];
  readonly skippedFiles: readonly SkippedFile[];
  readonly vaultMapPath?: string;
  readonly configSource?: string;
}

// 批量扫描配置参数
export interface ScanOptions {
  readonly inputPath: string;
  readonly outputDir?: string;
  readonly configPath?: string;
  readonly profile: ScanProfile;
  readonly shouldEmitMap: boolean;
  readonly shouldWriteFiles: boolean;
}
