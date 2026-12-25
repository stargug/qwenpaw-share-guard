import path from "node:path";
import { runBatchScan } from "./batch.ts";
import { formatJsonReport } from "./reporter.ts";
import { SCAN_PROFILES } from "./types.ts";
import type { BatchScanResult, ScanProfile } from "./types.ts";

// 解析后的 CLI 参数结构
interface ParsedArgs {
  readonly command: "scan" | "check" | "help";
  readonly inputPath: string;
  readonly outputDir: string;
  readonly configPath?: string;
  readonly profile: ScanProfile;
  readonly shouldEmitMap: boolean;
  readonly shouldOutputJson: boolean;
  readonly shouldFailOnP0: boolean;
}

// 打印简体中文命令行帮助信息
function printHelp(): void {
  const lines: readonly string[] = [
    "qwenpaw-share-guard v1.0.0 - 文档外发前隐私扫描与保形脱敏引擎",
    "",
    "用法：",
    "  node src/cli.ts scan <文件或目录> [选项]   生成脱敏副本与 MD/JSON/HTML Diff 审计报告",
    "  node src/cli.ts check <文件或目录> [选项]  只读体检模式（适合外发前门禁校验）",
    "",
    "选项：",
    "  --out <dir>                        脱敏输出目录（默认：sanitized-output）",
    "  --profile strict|partner|internal  扫描策略档位（默认：strict）",
    "  --config <path>                    指定 .shareguardrc.json 自定义词表与白名单",
    "  --emit-map                         额外生成本地 .local-vault-map.json（严禁外发）",
    "  --json                             在终端输出 JSON 报告",
    "  --fail-on-p0                       check 模式下命中 P0 极危凭据时返回退出码 2",
    "  --help                             显示本帮助信息",
  ];
  console.log(lines.join("\n"));
}

function parseProfile(value: string): ScanProfile {
  if ((SCAN_PROFILES as readonly string[]).includes(value)) {
    return value as ScanProfile;
  }
  throw new Error(`不支持的策略档位：${value}（可选：${SCAN_PROFILES.join(" | ")}）`);
}

function parseArgs(argv: readonly string[]): ParsedArgs {
  if (argv.length === 0 || argv.includes("--help") || argv.includes("-h")) {
    return {
      command: "help",
      inputPath: "",
      outputDir: "sanitized-output",
      profile: "strict",
      shouldEmitMap: false,
      shouldOutputJson: false,
      shouldFailOnP0: false,
    };
  }
  const commandToken = argv[0];
  if (commandToken !== "scan" && commandToken !== "check") {
    throw new Error(`未知子命令：${commandToken ?? ""}（仅支持 scan、check、--help）`);
  }
  const inputPath = argv[1];
  if (!inputPath || inputPath.startsWith("--")) {
    throw new Error("请提供要扫描的文件或目录路径");
  }
  return parseOptionTokens(commandToken, inputPath, argv.slice(2));
}

function parseOptionTokens(
  command: "scan" | "check",
  inputPath: string,
  tokens: readonly string[]
): ParsedArgs {
  let outputDir = "sanitized-output";
  let configPath: string | undefined;
  let profile: ScanProfile = "strict";
  let shouldEmitMap = false;
  let shouldOutputJson = false;
  let shouldFailOnP0 = false;

  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i];
    if (token === "--out") {
      const next = tokens[i + 1];
      if (!next) throw new Error("--out 缺少目录参数");
      outputDir = next;
      i += 1;
    } else if (token === "--config") {
      const next = tokens[i + 1];
      if (!next) throw new Error("--config 缺少文件路径参数");
      configPath = next;
      i += 1;
    } else if (token === "--profile") {
      const next = tokens[i + 1];
      if (!next) throw new Error("--profile 缺少档位参数");
      profile = parseProfile(next);
      i += 1;
    } else if (token === "--emit-map") {
      shouldEmitMap = true;
    } else if (token === "--json") {
      shouldOutputJson = true;
    } else if (token === "--fail-on-p0") {
      shouldFailOnP0 = true;
    } else {
      throw new Error(`未知选项：${token ?? ""}`);
    }
  }
  return {
    command,
    inputPath,
    outputDir,
    ...(configPath ? { configPath } : {}),
    profile,
    shouldEmitMap,
    shouldOutputJson,
    shouldFailOnP0,
  };
}

function printSummary(result: BatchScanResult): void {
  console.log(`[ShareGuard] 放行结论: ${result.verdict} | 策略: ${result.profile}`);
  console.log(
    `[ShareGuard] 已扫描 ${result.totalFilesScanned} 个文件（跳过 ${result.skippedFiles.length} 个），共命中 ${result.totalFindings} 处（P0:${result.countsBySeverity.P0} / P1:${result.countsBySeverity.P1} / P2:${result.countsBySeverity.P2}）`
  );
  if (result.configSource) {
    console.log(`[ShareGuard] 已加载配置文件: ${result.configSource}`);
  }
  if (result.outputDir) {
    console.log(`[ShareGuard] 脱敏副本与报告目录: ${path.resolve(result.outputDir)}`);
  }
  if (result.htmlReportPath) {
    console.log(`[ShareGuard] 交互式 HTML Diff 报告: ${result.htmlReportPath}`);
  }
  if (result.vaultMapPath) {
    console.log(`[ShareGuard] 警告：本地映射表已生成（严禁外发）: ${result.vaultMapPath}`);
  }
}

function main(): void {
  try {
    const parsed = parseArgs(process.argv.slice(2));
    if (parsed.command === "help") {
      printHelp();
      return;
    }
    const isScan = parsed.command === "scan";
    const result = runBatchScan({
      inputPath: parsed.inputPath,
      profile: parsed.profile,
      shouldEmitMap: isScan && parsed.shouldEmitMap,
      shouldWriteFiles: isScan,
      ...(isScan ? { outputDir: parsed.outputDir } : {}),
      ...(parsed.configPath ? { configPath: parsed.configPath } : {}),
    });

    if (parsed.shouldOutputJson) {
      console.log(formatJsonReport(result));
    } else {
      printSummary(result);
    }
    if (parsed.command === "check" && parsed.shouldFailOnP0 && result.countsBySeverity.P0 > 0) {
      process.exitCode = 2;
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[ShareGuard Error] ${message}`);
    process.exitCode = 1;
  }
}

main();
