// GB 11643-1999 身份证前 17 位加权因子与校验码表
const ID_CARD_WEIGHTS: readonly number[] = [
  7, 9, 10, 5, 8, 4, 2, 1, 6, 3, 7, 9, 10, 5, 8, 4, 2,
];
const ID_CARD_CHECK_CHARS: readonly string[] = [
  "1", "0", "X", "9", "8", "7", "6", "5", "4", "3", "2",
];

// 常见文档示例占位符关键词，用于避免把教程占位符误判为真实密钥
const PLACEHOLDER_KEYWORDS: readonly string[] = [
  "your_api_key",
  "your-api-key",
  "your_token",
  "your-token",
  "your_secret",
  "your-secret",
  "your_password",
  "your-password",
  "placeholder",
  "replace_me",
  "replace-me",
  "changeme",
  "change_me",
  "change-me",
  "example_key",
  "example-key",
  "example_token",
  "dummy_key",
  "dummy_token",
  "insert_here",
  "put_your",
  "redacted",
  "masked",
  "sample_only",
];

const PLACEHOLDER_EXACT_VALUES: readonly string[] = [
  "none",
  "null",
  "undefined",
  "true",
  "false",
  "todo",
  "tbd",
  "n/a",
  "example",
  "sample",
  "test",
  "password",
  "secret",
];

// 校验 18 位中国大陆身份证号（格式 + 真实出生日期 + 校验位）
export function isValidChinaIdCard(id: string): boolean {
  const normalized = id.trim().toUpperCase();
  if (!/^[1-9]\d{16}[\dX]$/.test(normalized)) {
    return false;
  }
  if (!isValidBirthDate(normalized.slice(6, 14))) {
    return false;
  }
  let weightedSum = 0;
  for (let i = 0; i < 17; i += 1) {
    const digit = Number(normalized[i]);
    const weight = ID_CARD_WEIGHTS[i] ?? 0;
    weightedSum += digit * weight;
  }
  const expected = ID_CARD_CHECK_CHARS[weightedSum % 11];
  return normalized[17] === expected;
}

// 使用 UTC 日期对象回读年月日，防止 0230、0431 等非法日期通过正则
function isValidBirthDate(yyyymmdd: string): boolean {
  const year = Number(yyyymmdd.slice(0, 4));
  const month = Number(yyyymmdd.slice(4, 6));
  const day = Number(yyyymmdd.slice(6, 8));
  if (year < 1900 || year > 2099 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

// 校验银行卡号 Luhn 校验和，过滤明显非卡号前缀或全同数字
export function isValidLuhn(rawCard: string): boolean {
  const digitsOnly = rawCard.replace(/[\s-]/g, "");
  if (!/^[3456]\d{12,18}$/.test(digitsOnly)) {
    return false;
  }
  if (/^(\d)\1+$/.test(digitsOnly)) {
    return false;
  }
  let sum = 0;
  let shouldDouble = false;
  for (let i = digitsOnly.length - 1; i >= 0; i -= 1) {
    let digit = Number(digitsOnly[i]);
    if (shouldDouble) {
      digit *= 2;
      if (digit > 9) {
        digit -= 9;
      }
    }
    sum += digit;
    shouldDouble = !shouldDouble;
  }
  return sum % 10 === 0;
}

// 计算字符串香农熵（bit/char），用于辅助识别高随机性密钥
export function calculateShannonEntropy(value: string): number {
  if (value.length === 0) {
    return 0;
  }
  const frequencies = new Map<string, number>();
  for (const ch of value) {
    frequencies.set(ch, (frequencies.get(ch) ?? 0) + 1);
  }
  let entropy = 0;
  for (const count of frequencies.values()) {
    const probability = count / value.length;
    entropy -= probability * Math.log2(probability);
  }
  return entropy;
}

// 判断值是否为常见文档模板占位符，降低教程与样例配置误报率
export function isLikelyPlaceholder(value: string): boolean {
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    return true;
  }
  const lower = trimmed.toLowerCase();
  if (PLACEHOLDER_EXACT_VALUES.includes(lower)) {
    return true;
  }
  if (/^\$\{[A-Z0-9_.-]+\}$/i.test(trimmed) || /^\$[A-Z_][A-Z0-9_]*$/.test(trimmed)) {
    return true;
  }
  if (/^<[a-z0-9_.:/-]+>$/i.test(trimmed) || /^\{\{[^}]+\}\}$/.test(trimmed)) {
    return true;
  }
  if (/^[xX*•.]+$/.test(trimmed) || /(?:x{4,}|\*{3,})/i.test(trimmed)) {
    return true;
  }
  return PLACEHOLDER_KEYWORDS.some((keyword) => lower.includes(keyword));
}

// 仅在审计报告中输出极短掩码预览，杜绝报告文件成为二次泄露源
export function maskPreview(rawValue: string): string {
  const trimmed = rawValue.trim();
  if (trimmed.includes("PRIVATE KEY-----")) {
    return "[PRIVATE_KEY_BLOCK]";
  }
  const uriSchemeMatch = /^([a-z][a-z0-9+.-]*):\/\/[^@\s]+@/i.exec(trimmed);
  if (uriSchemeMatch?.[1]) {
    return `${uriSchemeMatch[1]}://***@***`;
  }
  if (trimmed.length <= 6) {
    return "***";
  }
  if (trimmed.length <= 10) {
    return `${trimmed.slice(0, 1)}***${trimmed.slice(-1)}`;
  }
  return `${trimmed.slice(0, 2)}***${trimmed.slice(-2)}`;
}
