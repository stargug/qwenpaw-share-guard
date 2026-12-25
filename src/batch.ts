import fs from "node:fs";
import path from "node:path";
import type {
  BatchScanResult,
  DetectionRule,
  FileScanResult,
  RedactionMapEntry,
  ScanOptions,
  ShareGuardConfig,
  SkippedFile,
} from "./types.ts";
import { compileCustomTermRules, loadShareGuardConfig } from "./config.ts";
import { formatHtmlReport } from "./html-reporter.ts";
import { isOfficeExtension, processOfficeBuffer } from "./office.ts";
import { redactContent } from "./redactor.ts";
import {
  countBySeverity,
  determineVerdict,
  formatJsonReport,
  formatMarkdownReport,
} from "./reporter.ts";
import { DEFAULT_RULES } from "./rules.ts";
import { scanContent } from "./scanner.ts";

// 仅扫描支持的文本、配置、代码、日志与 Office 文档扩展名
const SUPPORTED_EXTENSIONS: ReadonlySet<string> = new Set([
  ".md",
  ".txt",
  ".log",
  ".json",
  ".yaml",
  ".yml",
  ".toml",
  ".ini",
  ".cfg",
  ".conf",
  ".env",
  ".csv",
  ".tsv",
  ".xml",
  ".html",
  ".ts",
  ".js",
  ".mjs",
  ".cjs",
  ".py",
  ".sh",
  ".ps1",
  ".sql",
  ".docx",
  ".xlsx",
  ".pptx",
]);

const IGNORED_DIRS: ReadonlySet<string> = new Set([
  ".git",
  "node_modules",
  "dist",
  "sanitized-output",
]);

const MAX_FILE_BYTES = 10 * 1024 * 1024;

// 递归收集待扫描文件与跳过项
function collectTargetFiles(
  rootPath: string,
  currentPath: string,
  targets: string[],
  skippedFiles: SkippedFile[]
): void {
  const stats = fs.statSync(currentPath);
  if (stats.isDirectory()) {
    const baseName = path.basename(currentPath);
    if (IGNORED_DIRS.has(baseName)) {
      return;
    }
    for (const entry of fs.readdirSync(currentPath)) {
      collectTargetFiles(rootPath, path.join(currentPath, entry), targets, skippedFiles);
    }
    return;
  }
  const relativePath =
    path.relative(rootPath, currentPath).replaceAll("\\", "/") ||
    path.basename(currentPath);
  const ext = path.extname(currentPath).toLowerCase();
  const baseName = path.basename(currentPath).toLowerCase();
  const isEnvFile = baseName === ".env" || baseName.startsWith(".env.");

  if (baseName === ".shareguardrc.json") {
    return;
  }
  if (!SUPPORTED_EXTENSIONS.has(ext) && !isEnvFile) {
    skippedFiles.push({ relativePath, reason: "非支持文本或 Office 扩展名" });
    return;
  }
  if (stats.size > MAX_FILE_BYTES) {
    skippedFiles.push({ relativePath, reason: "超过 10 MB 体积上限" });
    return;
  }
  targets.push(currentPath);
}

// 为脱敏副本生成 <stem>.sanitized<ext> 命名，杜绝覆盖源文件
function buildSanitizedPath(outputDir: string, relativePath: string): string {
  const parsed = path.posix.parse(relativePath);
  const sanitizedFileName = `${parsed.name}.sanitized${parsed.ext}`;
  const relDir = parsed.dir.length > 0 ? parsed.dir.split("/") : [];
  return path.join(outputDir, ...relDir, sanitizedFileName);
}

function writeBufferSafely(targetPath: string, content: string | Buffer): void {
  fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  fs.writeFileSync(targetPath, content);
}

// 处理单个文本或 Office 文档的扫描、脱敏与可选写出
function processSingleFile(
  filePath: string,
  baseRoot: string,
  options: ScanOptions,
  rules: readonly DetectionRule[],
  config: ShareGuardConfig,
  allVaultEntries: RedactionMapEntry[]
): FileScanResult {
  const relativePath =
    path.relative(baseRoot, filePath).replaceAll("\\", "/") ||
    path.basename(filePath);
  const ext = path.extname(filePath).toLowerCase();

  let outputPayload: string | Buffer;
  let findings;
  if (isOfficeExtension(ext)) {
    const officeResult = processOfficeBuffer(
      fs.readFileSync(filePath),
      relativePath,
      ext,
      options.profile,
      rules,
      config.allowlist
    );
    outputPayload = officeResult.redactedBuffer;
    findings = officeResult.findings;
    allVaultEntries.push(...officeResult.vaultEntries);
  } else {
    const textContent = fs.readFileSync(filePath, "utf8");
    const matches = scanContent(textContent, relativePath, options.profile, rules, config.allowlist);
    const redacted = redactContent(textContent, matches);
    outputPayload = redacted.redactedContent;
    findings = redacted.findings;
    allVaultEntries.push(...redacted.vaultEntries);
  }

  const fileResultBase: FileScanResult = {
    filePath,
    relativePath,
    findings,
    verdict: determineVerdict(findings),
    countsBySeverity: countBySeverity(findings),
  };

  if (options.shouldWriteFiles && options.outputDir) {
    const outFilePath = buildSanitizedPath(options.outputDir, relativePath);
    writeBufferSafely(outFilePath, outputPayload);
    return { ...fileResultBase, outputPath: outFilePath };
  }
  return fileResultBase;
}

// 写出 Markdown / JSON / 交互式 HTML Diff 报告与（按需）本地映射表
function writeBatchArtifacts(
  outputDir: string,
  result: BatchScanResult,
  vaultEntries: readonly RedactionMapEntry[],
  shouldEmitMap: boolean
): { readonly htmlReportPath: string; readonly vaultMapPath?: string } {
  const htmlReportPath = path.join(outputDir, "privacy-report.html");
  writeBufferSafely(path.join(outputDir, "privacy-report.md"), formatMarkdownReport(result));
  writeBufferSafely(path.join(outputDir, "privacy-report.json"), formatJsonReport(result));
  writeBufferSafely(htmlReportPath, formatHtmlReport(result));

  if (!shouldEmitMap) {
    return { htmlReportPath };
  }
  const vaultMapPath = path.join(outputDir, ".local-vault-map.json");
  const vaultPayload = {
    warning: "极度敏感：仅限本地核对使用，严禁随脱敏副本外发或提交至 Git 仓库",
    generatedAt: result.scannedAt,
    entries: vaultEntries,
  };
  writeBufferSafely(vaultMapPath, JSON.stringify(vaultPayload, null, 2));
  return { htmlReportPath, vaultMapPath };
}

// 执行单文件或目录级批量扫描与脱敏流水线
export function runBatchScan(options: ScanOptions): BatchScanResult {
  const resolvedInput = path.resolve(options.inputPath);
  if (!fs.existsSync(resolvedInput)) {
    throw new Error(`输入路径不存在：${resolvedInput}`);
  }
  const loaded = loadShareGuardConfig(resolvedInput, options.configPath);
  const effectiveRules: readonly DetectionRule[] = [
    ...DEFAULT_RULES,
    ...compileCustomTermRules(loaded.config),
  ];

  const stats = fs.statSync(resolvedInput);
  const baseRoot = stats.isDirectory() ? resolvedInput : path.dirname(resolvedInput);
  const targets: string[] = [];
  const skippedFiles: SkippedFile[] = [];
  collectTargetFiles(baseRoot, resolvedInput, targets, skippedFiles);

  const fileResults: FileScanResult[] = [];
  const vaultEntries: RedactionMapEntry[] = [];
  for (const target of targets) {
    fileResults.push(
      processSingleFile(target, baseRoot, options, effectiveRules, loaded.config, vaultEntries)
    );
  }

  const allFindings = fileResults.flatMap((file) => file.findings);
  const baseResult: BatchScanResult = {
    inputPath: resolvedInput,
    profile: options.profile,
    scannedAt: new Date().toISOString(),
    verdict: determineVerdict(allFindings),
    totalFilesScanned: fileResults.length,
    totalFindings: allFindings.length,
    countsBySeverity: countBySeverity(allFindings),
    files: fileResults,
    skippedFiles,
    ...(loaded.sourcePath ? { configSource: loaded.sourcePath } : {}),
  };

  if (options.shouldWriteFiles && options.outputDir) {
    const resolvedOut = path.resolve(options.outputDir);
    const resultWithOut: BatchScanResult = {
      ...baseResult,
      outputDir: resolvedOut,
    };
    const artifacts = writeBatchArtifacts(
      resolvedOut,
      resultWithOut,
      vaultEntries,
      options.shouldEmitMap
    );
    return {
      ...resultWithOut,
      htmlReportPath: artifacts.htmlReportPath,
      ...(artifacts.vaultMapPath ? { vaultMapPath: artifacts.vaultMapPath } : {}),
    };
  }
  return baseResult;
}
