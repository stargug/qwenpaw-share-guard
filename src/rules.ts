import type {
  DetectionRule,
  ExtractedTarget,
  ScanProfile,
} from "./types.ts";
import {
  calculateShannonEntropy,
  isLikelyPlaceholder,
  isValidChinaIdCard,
  isValidLuhn,
} from "./validators.ts";

// 常见文档示例邮箱域名白名单，避免把教程示例误报为泄露
const EXAMPLE_EMAIL_DOMAINS: readonly string[] = [
  "example.com",
  "example.org",
  "example.net",
  "test.com",
  "invalid",
];

// 解码后的 Base64 若命中下列强敏感特征才告警，避免误报图片或正常哈希
const BASE64_SECRET_SIGNATURE =
  /(?:-----BEGIN [A-Z ]*PRIVATE KEY-----|(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis|amqp):\/\/[^\s:@]+:[^\s@]+@|\b(?:sk-(?:proj-|ant-|or-)?[A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{30,})\b|\b(?:password|passwd|secret|api[_-]?key|token)\s*[:=]\s*[^\s"'#,;]{8,})/i;

// 从捕获组提取精确值及其在原文中的偏移，保障 JSON/YAML/URL/代码保形脱敏
function extractCapturedGroup(
  match: RegExpExecArray,
  groupIndex: number
): ExtractedTarget | null {
  const fullMatch = match[0];
  const captured = match[groupIndex];
  if (captured === undefined || captured.length === 0) {
    return null;
  }
  const searchStart = match.indices?.[groupIndex]?.[0];
  if (searchStart !== undefined) {
    return {
      rawValue: captured,
      startOffset: searchStart,
      endOffset: searchStart + captured.length,
    };
  }
  const relativeIndex = fullMatch.lastIndexOf(captured);
  if (relativeIndex < 0) {
    return null;
  }
  const startOffset = match.index + relativeIndex;
  return {
    rawValue: captured,
    startOffset,
    endOffset: startOffset + captured.length,
  };
}

// 校验通用密钥/密码赋值的值部分是否具备真实敏感特征
function isLikelyRealSecret(rawValue: string): boolean {
  const trimmed = rawValue.trim();
  if (trimmed.length < 8 || isLikelyPlaceholder(trimmed)) {
    return false;
  }
  if (/^https?:\/\//i.test(trimmed)) {
    return false;
  }
  if (/^[a-z_-]+$/.test(trimmed)) {
    return false;
  }
  const entropy = calculateShannonEntropy(trimmed);
  const hasMixedClasses =
    /[a-zA-Z]/.test(trimmed) && (/\d/.test(trimmed) || /[^a-zA-Z0-9]/.test(trimmed));
  return entropy >= 2.4 || hasMixedClasses;
}

// 校验 Base64 编码串解码后是否为包含强凭据特征的可打印 ASCII 文本
function isEncodedSecretPayload(rawValue: string): boolean {
  if (rawValue.length < 24 || rawValue.length % 4 !== 0) {
    return false;
  }
  try {
    const decoded = Buffer.from(rawValue, "base64").toString("utf8");
    if (!/^[\x20-\x7e\r\n\t]{12,}$/.test(decoded)) {
      return false;
    }
    return BASE64_SECRET_SIGNATURE.test(decoded);
  } catch {
    return false;
  }
}

// 过滤文档示例邮箱域名
function isNonExampleEmail(rawEmail: string): boolean {
  const atIndex = rawEmail.lastIndexOf("@");
  if (atIndex < 0) {
    return false;
  }
  const domain = rawEmail.slice(atIndex + 1).toLowerCase();
  if (EXAMPLE_EMAIL_DOMAINS.includes(domain)) {
    return false;
  }
  return !domain.endsWith(".example") && !domain.endsWith(".invalid");
}

// 过滤版本号等形似内网 IP 的片段（例如 v10.2.3.4 或 1.192.168.1.1）
function isStandalonePrivateIp(rawIp: string, match: RegExpExecArray): boolean {
  const source = match.input ?? "";
  const prevChar = match.index > 0 ? source[match.index - 1] ?? "" : "";
  const nextChar = source[match.index + rawIp.length] ?? "";
  if (prevChar === "." || nextChar === "." || /[a-zA-Z0-9]/.test(prevChar)) {
    return false;
  }
  return !/[a-zA-Z0-9]/.test(nextChar);
}

// 默认检测规则集（共 17 条：P0 凭据 8 条 / P1 个人隐私 5 条 / P2 内网与资产 4 条）
export const DEFAULT_RULES: readonly DetectionRule[] = [
  {
    id: "private_key_block",
    name: "PEM 私钥块",
    category: "credential",
    severity: "P0",
    pattern:
      /-----BEGIN (?:RSA |EC |DSA |OPENSSH |ENCRYPTED )?PRIVATE KEY-----[\s\S]*?-----END (?:RSA |EC |DSA |OPENSSH |ENCRYPTED )?PRIVATE KEY-----/gd,
    placeholderPrefix: "PRIVATE_KEY",
    description: "检测完整 PEM 私钥文本块",
    note: "极危：外发前必须立即轮换对应密钥",
  },
  {
    id: "db_connection_uri",
    name: "含凭据数据库连接串",
    category: "credential",
    severity: "P0",
    pattern:
      /\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis|amqp):\/\/[^\s"'`<>:@]+:[^\s"'`<>@]+@[^\s"'`<>]+/gid,
    placeholderPrefix: "DB_URI",
    validate: (raw) => !isLikelyPlaceholder(raw),
    description: "检测带用户名密码的数据库/消息队列连接 URI",
    note: "极危：同时暴露凭据与数据库地址",
  },
  {
    id: "jwt_token",
    name: "JWT 访问令牌",
    category: "credential",
    severity: "P0",
    pattern: /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/gd,
    placeholderPrefix: "JWT",
    description: "检测标准三段式 JWT 令牌",
    note: "极危：可能包含用户身份 Claims 与有效会话",
  },
  {
    id: "provider_api_key",
    name: "云服务或 AI 平台 API Key",
    category: "credential",
    severity: "P0",
    pattern:
      /\b(?:sk-(?:proj-|ant-|or-)?[A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{30,}|xox[baprs]-[A-Za-z0-9-]{10,})\b/gd,
    placeholderPrefix: "API_KEY",
    validate: (raw) => !isLikelyPlaceholder(raw),
    description: "检测主流 AI、云厂商及代码托管平台密钥前缀",
    note: "极危：可能导致账号盗刷或资源越权",
  },
  {
    id: "bearer_auth_header",
    name: "HTTP Bearer 认证令牌",
    category: "credential",
    severity: "P0",
    pattern: /\bAuthorization["']?\s*[:=]\s*["']?Bearer\s+([A-Za-z0-9._~+/=-]{12,})/gid,
    placeholderPrefix: "BEARER_TOKEN",
    extractValue: (match) => extractCapturedGroup(match, 1),
    validate: (raw) => isLikelyRealSecret(raw),
    description: "检测请求头中的 Bearer 令牌",
    note: "极危：可能直接绕过身份认证",
  },
  {
    id: "url_query_secret",
    name: "URL 查询参数敏感令牌",
    category: "credential",
    severity: "P0",
    pattern:
      /[?&](?:token|access_token|refresh_token|api[_-]?key|apikey|sig|signature|secret|client_secret|password|passwd|auth_key)=([^&#\s"'`<>]{8,})/gid,
    placeholderPrefix: "URL_SECRET",
    extractValue: (match) => extractCapturedGroup(match, 1),
    validate: (raw) => isLikelyRealSecret(raw),
    description: "检测分享链接或日志 URL 中的签名/令牌参数（仅替换参数值）",
    note: "极危：保留 URL 结构但移除敏感查询参数值",
  },
  {
    id: "base64_encoded_secret",
    name: "Base64 编码隐藏凭据",
    category: "credential",
    severity: "P0",
    pattern: /(?<![A-Za-z0-9+/])[A-Za-z0-9+/]{24,240}={0,2}(?![A-Za-z0-9+/=])/gd,
    placeholderPrefix: "B64_SECRET",
    validate: (raw) => isEncodedSecretPayload(raw),
    description: "解码校验 Base64 文本中隐藏的私钥、连接串或明文凭据",
    note: "极危：疑似以 Base64 编码外泄的敏感凭据",
  },
  {
    id: "generic_secret_assignment",
    name: "敏感凭据字段赋值",
    category: "credential",
    severity: "P0",
    pattern:
      /["']?\b(?:api[_-]?key|apikey|secret[_-]?key|access[_-]?token|refresh[_-]?token|auth[_-]?token|client[_-]?secret|private[_-]?key|db[_-]?password|passwd|password)\b["']?\s*[:=]\s*["']([^"'\r\n]{6,})["']|\b(?:API[_-]?KEY|APIKEY|SECRET[_-]?KEY|ACCESS[_-]?TOKEN|REFRESH[_-]?TOKEN|AUTH[_-]?TOKEN|CLIENT[_-]?SECRET|PRIVATE[_-]?KEY|DB[_-]?PASSWORD|PASSWD|PASSWORD)\s*[:=]\s*([^\s"'#,;]{6,})/gd,
    placeholderPrefix: "SECRET",
    extractValue: (match) =>
      extractCapturedGroup(match, 1) ?? extractCapturedGroup(match, 2),
    validate: (raw) => isLikelyRealSecret(raw),
    description: "检测 JSON/YAML/环境变量中的敏感配置值（保留字段名与引号）",
    note: "极危：请核对并更换对应密钥或口令",
  },
  {
    id: "china_id_card",
    name: "中国大陆身份证号",
    category: "pii",
    severity: "P1",
    pattern: /(?<![0-9A-Za-z])[1-9]\d{16}[\dXx](?![0-9A-Za-z])/gd,
    placeholderPrefix: "ID_CARD",
    validate: (raw) => isValidChinaIdCard(raw),
    description: "检测通过 GB 11643-1999 校验和与出生日期校验的 18 位身份证号",
    note: "高敏 PII：严格遵守个人信息最小化原则",
  },
  {
    id: "bank_card_number",
    name: "银行卡号",
    category: "pii",
    severity: "P1",
    pattern: /(?<!\d)[3456]\d{3}(?:[\s-]?\d{4}){2,3}(?:[\s-]?\d{1,3})?(?!\d)/gd,
    placeholderPrefix: "BANK_CARD",
    validate: (raw) => isValidLuhn(raw),
    description: "检测通过 Luhn 校验和与常见卡 BIN 首位的银行卡号",
    note: "高敏 PII：切勿随文档或工单外发",
  },
  {
    id: "china_mobile_phone",
    name: "中国大陆手机号",
    category: "pii",
    severity: "P1",
    pattern: /(?<!\d)(?:\+?86[\s-]?)?1[3-9]\d[\s-]?\d{4}[\s-]?\d{4}(?!\d)/gd,
    placeholderPrefix: "PHONE",
    description: "检测 11 位中国大陆手机号（支持 +86 前缀与常见分隔符）",
    note: "个人联系方式：外发前建议脱敏",
  },
  {
    id: "china_landline_phone",
    name: "中国大陆固定电话",
    category: "pii",
    severity: "P1",
    pattern:
      /(?<![0-9A-Za-z-])(?:\(0[1-9]\d{1,2}\)|0[1-9]\d{1,2}-)[2-9]\d{6,7}(?![0-9A-Za-z-])/gd,
    placeholderPrefix: "LANDLINE",
    description: "检测带区号括号或连字符的中国大陆座机号码",
    note: "办公/个人联系方式：对外发布前建议脱敏",
  },
  {
    id: "email_address",
    name: "电子邮箱地址",
    category: "pii",
    severity: "P1",
    pattern: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/gd,
    placeholderPrefix: "EMAIL",
    validate: (raw) => isNonExampleEmail(raw),
    description: "检测非示例域名的电子邮箱地址",
    note: "个人/业务邮箱：视分享对象决定是否脱敏",
  },
  {
    id: "private_ipv4",
    name: "内网私有 IPv4 地址",
    category: "network",
    severity: "P2",
    pattern:
      /(?:10\.(?:\d{1,3}\.){2}\d{1,3}|172\.(?:1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3})/gd,
    placeholderPrefix: "INTERNAL_IP",
    validate: (raw, match) => isStandalonePrivateIp(raw, match),
    description: "检测 RFC 1918 私有网段 IPv4 地址",
    note: "暴露内部网络拓扑，建议对外脱敏",
  },
  {
    id: "internal_hostname",
    name: "内网域名 / 主机名",
    category: "network",
    severity: "P2",
    pattern:
      /\b[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.(?:internal|local|corp|lan|intranet|localdomain)\b/gid,
    placeholderPrefix: "INTERNAL_HOST",
    description: "检测常见内网顶级后缀主机名",
    note: "暴露内部服务命名规范与域名结构",
  },
  {
    id: "china_license_plate",
    name: "中国大陆机动车号牌",
    category: "pii",
    severity: "P2",
    pattern:
      /(?<![\u4e00-\u9fa5A-Za-z0-9])[京津沪渝冀豫云辽黑湘皖鲁新苏浙赣鄂桂甘晋蒙陕吉闽贵粤青藏川宁琼][A-HJ-NP-Z][·•\s-]?[A-HJ-NP-Z0-9]{4,5}[A-HJ-NP-Z0-9挂学警港澳](?![A-Za-z0-9])/gd,
    placeholderPrefix: "LICENSE_PLATE",
    description: "检测中国大陆常规及新能源机动车号牌（排除 I/O 字母）",
    note: "车辆识别资产信息，外发前建议脱敏",
  },
  {
    id: "local_user_path",
    name: "本机用户绝对路径",
    category: "path",
    severity: "P2",
    pattern:
      /(?:[A-Za-z]:\\Users\\[^\\/:*?"<>|\r\n\s]+(?:\\[^\r\n"'`<>|\s]+)*|\/(?:Users|home)\/[A-Za-z0-9._-]+(?:\/[^\s"'`<>|]+)*)/gd,
    placeholderPrefix: "LOCAL_PATH",
    description: "检测包含操作系统用户名的 Windows/macOS/Linux 绝对路径",
    note: "可能暴露员工账号名及本机目录结构",
  },
];

// 根据策略档位判断某条规则是否需要执行扫描与脱敏
export function shouldRedactByProfile(
  rule: DetectionRule,
  profile: ScanProfile
): boolean {
  if (profile === "strict" || rule.category === "custom") {
    return true;
  }
  if (profile === "partner") {
    return rule.id !== "email_address";
  }
  return (
    rule.severity === "P0" ||
    rule.id === "china_id_card" ||
    rule.id === "bank_card_number"
  );
}
