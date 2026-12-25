import fs from "node:fs";
import path from "node:path";
import type {
  BatchScanResult,
  FileScanResult,
  RedactionMapEntry,
  ScanOptions,
  SkippedFile,
} from "./types.ts";
import { scanContent } from "./scanner.ts";
import { redactContent } from "./redactor.ts";
import {
  countBySeverity,
  determineVerdict,
  formatJsonReport,
  formatMarkdownReport,
} from "./reporter.ts";

// 仅扫描常见文本、配置、代码与日志扩展名，避免损坏二进制文件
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
]);

const IGNORED_DIRS: ReadonlySet<string> = new Set([
  ".git",
  "node_modules",
  "dist",
  "sanitized-output",
]);

const MAX_FILE_BYTES = 5 * 1024 * 1024;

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
    const entries = fs.readdirSync(currentPath);
    for (const entry of entries) {
      collectTargetFiles(
        rootPath,
        path.join(currentPath, entry),
        targets,
        skippedFiles
      );
    }
    return;
  }

  const relativePath =
    path.relative(rootPath, currentPath).replaceAll("\\", "/") ||
    path.basename(currentPath);
  const ext = path.extname(currentPath).toLowerCase();
  const baseName = path.basename(currentPath).toLowerCase();
  const isEnvFile = baseName === ".env" || baseName.startsWith(".env.");

  if (!SUPPORTED_EXTENSIONS.has(ext) && !isEnvFile) {
    skippedFiles.push({ relativePath, reason: "非支持文本扩展名" });
    return;
  }
  if (stats.size > MAX_FILE_BYTES) {
    skippedFiles.push({ relativePath, reason: "超过 5 MB 体积上限" });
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

// 安全写入文本文件（自动创建父目录）
function writeFileSafely(targetPath: string, content: string): void {
  fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  fs.writeFileSync(targetPath, content, "utf8");
}

// 处理单个文件的读取、扫描、脱敏与可选写出
function processSingleFile(
  filePath: string,
  baseRoot: string,
  options: ScanOptions,
  allVaultEntries: RedactionMapEntry[]
): FileScanResult {
  const relativePath =
    path.relative(baseRoot, filePath).replaceAll("\\", "/") ||
    path.basename(filePath);
  const content = fs.readFileSync(filePath, "utf8");
  const matches = scanContent(content, relativePath, options.profile);
  const redacted = redactContent(content, matches);
  allVaultEntries.push(...redacted.vaultEntries);

  const fileResultBase: FileScanResult = {
    filePath,
    relativePath,
    findings: redacted.findings,
    verdict: determineVerdict(redacted.findings),
    countsBySeverity: countBySeverity(redacted.findings),
  };

  if (options.shouldWriteFiles && options.outputDir) {
    const outFilePath = buildSanitizedPath(options.outputDir, relativePath);
    writeFileSafely(outFilePath, redacted.redactedContent);
    return { ...fileResultBase, outputPath: outFilePath };
  }
  return fileResultBase;
}

// 写出审计报告与（仅按需）本地映射表
function writeBatchArtifacts(
  outputDir: string,
  result: BatchScanResult,
  vaultEntries: readonly RedactionMapEntry[],
  shouldEmitMap: boolean
): string | undefined {
  writeFileSafely(path.join(outputDir, "privacy-report.md"), formatMarkdownReport(result));
  writeFileSafely(path.join(outputDir, "privacy-report.json"), formatJsonReport(result));

  if (!shouldEmitMap) {
    return undefined;
  }
  const vaultMapPath = path.join(outputDir, ".local-vault-map.json");
  const vaultPayload = {
    warning: "极度敏感：仅限本地核对使用，严禁随脱敏副本外发或提交至 Git 仓库",
    generatedAt: result.scannedAt,
    entries: vaultEntries,
  };
  writeFileSafely(vaultMapPath, JSON.stringify(vaultPayload, null, 2));
  return vaultMapPath;
}

// 执行单文件或目录级批量扫描与脱敏流水线
export function runBatchScan(options: ScanOptions): BatchScanResult {
  const resolvedInput = path.resolve(options.inputPath);
  if (!fs.existsSync(resolvedInput)) {
    throw new Error(`输入路径不存在：${resolvedInput}`);
  }
  const stats = fs.statSync(resolvedInput);
  const baseRoot = stats.isDirectory() ? resolvedInput : path.dirname(resolvedInput);
  const targets: string[] = [];
  const skippedFiles: SkippedFile[] = [];
  collectTargetFiles(baseRoot, resolvedInput, targets, skippedFiles);

  const fileResults: FileScanResult[] = [];
  const vaultEntries: RedactionMapEntry[] = [];
  for (const target of targets) {
    fileResults.push(processSingleFile(target, baseRoot, options, vaultEntries));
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
  };

  if (options.shouldWriteFiles && options.outputDir) {
    const resolvedOut = path.resolve(options.outputDir);
    const resultWithOut: BatchScanResult = {
      ...baseResult,
      outputDir: resolvedOut,
    };
    const vaultMapPath = writeBatchArtifacts(
      resolvedOut,
      resultWithOut,
      vaultEntries,
      options.shouldEmitMap
    );
    return vaultMapPath
      ? { ...resultWithOut, vaultMapPath }
      : resultWithOut;
  }
  return baseResult;
}
