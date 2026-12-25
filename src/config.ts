import fs from "node:fs";
import path from "node:path";
import { SEVERITIES } from "./types.ts";
import type {
  CustomTermConfig,
  DetectionRule,
  Severity,
  ShareGuardConfig,
} from "./types.ts";

const CONFIG_FILE_NAME = ".shareguardrc.json";

const EMPTY_CONFIG: ShareGuardConfig = {
  customTerms: [],
  allowlist: [],
};

// 对自定义词条执行正则元字符转义，避免用户输入括号或点号引发异常
function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// 校验单条自定义敏感词配置
function parseCustomTerm(item: unknown, index: number): CustomTermConfig {
  if (typeof item === "string" && item.trim().length > 0) {
    return { term: item.trim() };
  }
  if (typeof item !== "object" || item === null) {
    throw new Error(`customTerms[${index}] 必须是字符串或包含 term 的对象`);
  }
  const candidate = item as Record<string, unknown>;
  if (typeof candidate.term !== "string" || candidate.term.trim().length === 0) {
    throw new Error(`customTerms[${index}].term 必须为非空字符串`);
  }
  const label = typeof candidate.label === "string" && candidate.label.trim().length > 0
    ? candidate.label.trim()
    : undefined;
  const severity =
    typeof candidate.severity === "string" &&
    (SEVERITIES as readonly string[]).includes(candidate.severity)
      ? (candidate.severity as Severity)
      : undefined;

  return {
    term: candidate.term.trim(),
    ...(label !== undefined ? { label } : {}),
    ...(severity !== undefined ? { severity } : {}),
  };
}

// 解析并校验 .shareguardrc.json 原始对象
function parseConfigObject(rawJson: string, filePath: string): ShareGuardConfig {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`配置文件 JSON 解析失败（${filePath}）：${reason}`);
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new Error(`配置文件顶层必须是 JSON 对象：${filePath}`);
  }
  const obj = parsed as Record<string, unknown>;
  const rawTerms = obj.customTerms ?? [];
  const rawAllowlist = obj.allowlist ?? [];
  if (!Array.isArray(rawTerms)) {
    throw new Error(`配置文件 customTerms 必须是数组：${filePath}`);
  }
  if (!Array.isArray(rawAllowlist) || rawAllowlist.some((item) => typeof item !== "string")) {
    throw new Error(`配置文件 allowlist 必须是字符串数组：${filePath}`);
  }

  return {
    customTerms: rawTerms.map((item, idx) => parseCustomTerm(item, idx)),
    allowlist: rawAllowlist.map((item) => item.trim()).filter((item) => item.length > 0),
  };
}

// 定位生效的配置文件路径：显式 --config > 输入目录 > 当前工作目录
function resolveConfigPath(inputPath: string, explicitConfigPath?: string): string | undefined {
  if (explicitConfigPath) {
    const resolved = path.resolve(explicitConfigPath);
    if (!fs.existsSync(resolved)) {
      throw new Error(`指定的配置文件不存在：${resolved}`);
    }
    return resolved;
  }
  const resolvedInput = path.resolve(inputPath);
  const inputDir = fs.existsSync(resolvedInput) && fs.statSync(resolvedInput).isDirectory()
    ? resolvedInput
    : path.dirname(resolvedInput);
  const candidates = [
    path.join(inputDir, CONFIG_FILE_NAME),
    path.join(process.cwd(), CONFIG_FILE_NAME),
  ];
  return candidates.find((candidate) => fs.existsSync(candidate));
}

// 读取项目级 .shareguardrc.json（缺失时返回空配置，不强制用户创建）
export function loadShareGuardConfig(
  inputPath: string,
  explicitConfigPath?: string
): { readonly config: ShareGuardConfig; readonly sourcePath?: string } {
  const configPath = resolveConfigPath(inputPath, explicitConfigPath);
  if (!configPath) {
    return { config: EMPTY_CONFIG };
  }
  const content = fs.readFileSync(configPath, "utf8");
  return {
    config: parseConfigObject(content, configPath),
    sourcePath: configPath,
  };
}

// 将用户自定义词表编译为标准 DetectionRule，复用统一重叠消解与保形脱敏引擎
export function compileCustomTermRules(config: ShareGuardConfig): DetectionRule[] {
  return config.customTerms.map((entry, index) => {
    const severity: Severity = entry.severity ?? "P1";
    const ruleName = entry.label ? `自定义敏感词：${entry.label}` : `自定义敏感词 #${index + 1}`;
    return {
      id: `custom_term_${index + 1}`,
      name: ruleName,
      category: "custom",
      severity,
      pattern: new RegExp(escapeRegExp(entry.term), "gd"),
      placeholderPrefix: "CUSTOM_TERM",
      description: `命中 .shareguardrc.json 自定义词条`,
      note: entry.label
        ? `命中自定义保护对象「${entry.label}」，请确认是否允许外发`
        : "命中自定义敏感词表，请确认是否允许外发",
    };
  });
}
