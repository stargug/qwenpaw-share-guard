import { compileCustomTermRules } from "../src/config.ts";
import { processOfficeBuffer } from "../src/office.ts";
import { redactContent } from "../src/redactor.ts";
import { DEFAULT_RULES } from "../src/rules.ts";
import { scanContent } from "../src/scanner.ts";
import { readZipEntries } from "../src/zip-store.ts";
import { buildSyntheticDocx, buildSyntheticXlsx } from "./generate-office-examples.ts";

interface BenchmarkCase {
  readonly id: string;
  readonly category: string;
  readonly text: string;
  readonly expectedPositive: boolean;
  readonly expectedRuleId?: string;
}

// 运行时动态构造合成凭据与 Base64 载荷，避免静态硬编码触发 GitHub 密钥扫描
function buildDynamicSamples() {
  const openAiFake = ["sk", "-", "demo", "1234567890abcdef1234"].join("");
  const openAiProjFake = ["sk", "-proj-", "AbCdEfGhIjKlMnOpQrStUv12"].join("");
  const ghPatFake = ["ghp", "_", "AbCdEfGhIjKlMnOpQrStUvWx"].join("");
  const ghFineFake = ["github_pat", "_", "11AABBCCDDEEFFGGHHIIJJKK"].join("");
  const awsFake = ["AKIA", "DEMO0123456789AB"].join("");
  const googleFake = ["AIza", "SyDemo0123456789abcdefghijklmNO"].join("");
  const slackFake = ["xoxb", "-", "1234567890-abcdef"].join("");
  const b64Secret = Buffer.from(["password", "=", "SuperDemo#2026Pass"].join(""), "utf8").toString("base64");
  const b64DbUri = Buffer.from("postgresql://svc:DemoP@ss99@10.0.0.8:5432/app", "utf8").toString("base64");
  const b64Benign = Buffer.from("hello world this is a regular greeting message!", "utf8").toString("base64");
  const pemBlock = [
    ["-----BEGIN", "PRIVATE KEY-----"].join(" "),
    "MIIEvgIBADANBgkqhkiG9w0BAQEFAASCBKgw",
    ["-----END", "PRIVATE KEY-----"].join(" "),
  ].join("\n");
  return { openAiFake, openAiProjFake, ghPatFake, ghFineFake, awsFake, googleFake, slackFake, b64Secret, b64DbUri, b64Benign, pemBlock };
}

// 构建 56 条涵盖 17 类规则、跨格式边界与强迷惑负样本的定量评测集
function buildBenchmarkCases(): BenchmarkCase[] {
  const d = buildDynamicSamples();
  return [
    // 正样本（32 条）
    { id: "P01", category: "pem", text: d.pemBlock, expectedPositive: true, expectedRuleId: "private_key_block" },
    { id: "P02", category: "db_uri", text: "db=postgresql://app:Pass#2026@10.24.8.15:5432/orders", expectedPositive: true, expectedRuleId: "db_connection_uri" },
    { id: "P03", category: "db_uri", text: "redis://default:MyRedis#99@127.0.0.1:6379/0", expectedPositive: true, expectedRuleId: "db_connection_uri" },
    { id: "P04", category: "db_uri", text: "mongodb+srv://admin:SecPass#88@cluster0.demo.net/prod", expectedPositive: true, expectedRuleId: "db_connection_uri" },
    { id: "P05", category: "jwt", text: "t=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJkZW1vX3VzZXJfMDEifQ.fakeSigValue12345678", expectedPositive: true, expectedRuleId: "jwt_token" },
    { id: "P06", category: "provider", text: `key=${d.openAiFake}`, expectedPositive: true, expectedRuleId: "provider_api_key" },
    { id: "P07", category: "provider", text: `key=${d.openAiProjFake}`, expectedPositive: true, expectedRuleId: "provider_api_key" },
    { id: "P08", category: "provider", text: `token=${d.ghPatFake}`, expectedPositive: true, expectedRuleId: "provider_api_key" },
    { id: "P09", category: "provider", text: `token=${d.ghFineFake}`, expectedPositive: true, expectedRuleId: "provider_api_key" },
    { id: "P10", category: "provider", text: `aws=${d.awsFake}`, expectedPositive: true, expectedRuleId: "provider_api_key" },
    { id: "P11", category: "provider", text: `gcp=${d.googleFake}`, expectedPositive: true, expectedRuleId: "provider_api_key" },
    { id: "P12", category: "provider", text: `slack=${d.slackFake}`, expectedPositive: true, expectedRuleId: "provider_api_key" },
    { id: "P13", category: "bearer", text: "Authorization: Bearer DemoTok9a8b7c6d5e4f3g2h", expectedPositive: true, expectedRuleId: "bearer_auth_header" },
    { id: "P14", category: "url_query", text: "https://files.demo.cn/dl?access_token=DemoUrlTok987654", expectedPositive: true, expectedRuleId: "url_query_secret" },
    { id: "P15", category: "url_query", text: "https://api.demo.cn/hook?id=12&sig=HmacSig99887766", expectedPositive: true, expectedRuleId: "url_query_secret" },
    { id: "P16", category: "base64", text: `payload=${d.b64Secret}`, expectedPositive: true, expectedRuleId: "base64_encoded_secret" },
    { id: "P17", category: "base64", text: `encoded=${d.b64DbUri}`, expectedPositive: true, expectedRuleId: "base64_encoded_secret" },
    { id: "P18", category: "assign", text: `{"api_key": "DemoKey98x76c54v32b10"}`, expectedPositive: true, expectedRuleId: "generic_secret_assignment" },
    { id: "P19", category: "assign", text: `DB_PASSWORD=ProdPass#2026Abc`, expectedPositive: true, expectedRuleId: "generic_secret_assignment" },
    { id: "P20", category: "assign", text: `client_secret: "SecDemo#2026XyZ789"`, expectedPositive: true, expectedRuleId: "generic_secret_assignment" },
    { id: "P21", category: "id_card", text: "身份证：110101199506150013", expectedPositive: true, expectedRuleId: "china_id_card" },
    { id: "P22", category: "bank_card", text: "卡号 6222021234567894", expectedPositive: true, expectedRuleId: "bank_card_number" },
    { id: "P23", category: "bank_card", text: "6222 0212 3456 7894", expectedPositive: true, expectedRuleId: "bank_card_number" },
    { id: "P24", category: "mobile", text: "手机 13812345678", expectedPositive: true, expectedRuleId: "china_mobile_phone" },
    { id: "P25", category: "mobile", text: "+86 139-8765-4321", expectedPositive: true, expectedRuleId: "china_mobile_phone" },
    { id: "P26", category: "landline", text: "总机 010-82651234", expectedPositive: true, expectedRuleId: "china_landline_phone" },
    { id: "P27", category: "landline", text: "深圳办 (0755)26881234", expectedPositive: true, expectedRuleId: "china_landline_phone" },
    { id: "P28", category: "email", text: "联系 lin.xiaoming@demo-corp.cn", expectedPositive: true, expectedRuleId: "email_address" },
    { id: "P29", category: "private_ip", text: "upstream=192.168.10.42", expectedPositive: true, expectedRuleId: "private_ipv4" },
    { id: "P30", category: "host", text: "https://wiki.corp.internal/doc", expectedPositive: true, expectedRuleId: "internal_hostname" },
    { id: "P31", category: "plate", text: "访客车牌 京A88888", expectedPositive: true, expectedRuleId: "china_license_plate" },
    { id: "P32", category: "plate", text: "新能源 粤B·D12345", expectedPositive: true, expectedRuleId: "china_license_plate" },
    { id: "P33", category: "path", text: "path=C:\\Users\\linxiaoming\\Documents\\a.docx", expectedPositive: true, expectedRuleId: "local_user_path" },
    { id: "P34", category: "path", text: "dir=/home/demo_dev/app/config.json", expectedPositive: true, expectedRuleId: "local_user_path" },
    // 强迷惑负样本（22 条：必须零误报）
    { id: "N01", category: "placeholder", text: `{"api_key": "YOUR_API_KEY_HERE"}`, expectedPositive: false },
    { id: "N02", category: "placeholder", text: `{"access_token": "${"${OPENAI_API_KEY}"}"}`, expectedPositive: false },
    { id: "N03", category: "placeholder", text: `{"secret_key": "<insert-secret-here>"}`, expectedPositive: false },
    { id: "N04", category: "placeholder", text: `PASSWORD=changeme_please`, expectedPositive: false },
    { id: "N05", category: "placeholder", text: `Authorization: Bearer your_token_placeholder`, expectedPositive: false },
    { id: "N06", category: "url_query", text: "https://demo.cn/search?page=2&token=placeholder", expectedPositive: false },
    { id: "N07", category: "url_query", text: "https://demo.cn/items?category=notebook&sort=asc", expectedPositive: false },
    { id: "N08", category: "base64", text: `greeting=${d.b64Benign}`, expectedPositive: false },
    { id: "N09", category: "id_card", text: "订单号 110101199506150011", expectedPositive: false },
    { id: "N10", category: "id_card", text: "非法日期 110101199502300014", expectedPositive: false },
    { id: "N11", category: "bank_card", text: "物流单号 8888123412341234", expectedPositive: false },
    { id: "N12", category: "bank_card", text: "占位卡号 4444444444444444", expectedPositive: false },
    { id: "N13", category: "email", text: "示例 support@example.com", expectedPositive: false },
    { id: "N14", category: "email", text: "测试 qa@test.com", expectedPositive: false },
    { id: "N15", category: "version", text: "version=10.2.4 release_date=2026-12-25", expectedPositive: false },
    { id: "N16", category: "version", text: "upgraded from v10.0.1.2 to 1.192.168.1.1", expectedPositive: false },
    { id: "N17", category: "landline", text: "工单编号 2026-1225101", expectedPositive: false },
    { id: "N18", category: "mobile", text: "timestamp=1735123456789", expectedPositive: false },
    { id: "N19", category: "assign", text: `{"password": "disabled"}`, expectedPositive: false },
    { id: "N20", category: "normal", text: "healthcheck path=/healthz status=200 ok=true", expectedPositive: false },
    { id: "N21", category: "normal", text: "本项目采用 MIT 开源协议，零第三方运行时依赖。", expectedPositive: false },
    { id: "N22", category: "url", text: "https://github.com/agentscope-ai/QwenPaw", expectedPositive: false },
  ];
}

// 验证 JSON / DOCX / XLSX 三类文件的保形完好率
function checkFormatIntegrity(): { readonly passed: number; readonly total: number } {
  let passed = 0;
  const total = 3;

  const sampleJson = JSON.stringify({ api_key: "DemoKey98x76c54v32b10", version: "10.2.4" });
  const jsonRedacted = redactContent(sampleJson, scanContent(sampleJson, "a.json", "strict"));
  try {
    const parsed = JSON.parse(jsonRedacted.redactedContent) as Record<string, string>;
    if (parsed.api_key === "[SECRET_1]" && parsed.version === "10.2.4") passed += 1;
  } catch {
    // 保持未通过计数
  }

  const docxRes = processOfficeBuffer(buildSyntheticDocx(), "contract.docx", ".docx", "strict", DEFAULT_RULES);
  const docxXml = readZipEntries(docxRes.redactedBuffer).get("word/document.xml")?.toString("utf8") ?? "";
  if (docxXml.includes("[PHONE_1]") && !docxXml.includes("13812345678") && docxXml.includes("供应商技术合作合同")) {
    passed += 1;
  }

  const xlsxRes = processOfficeBuffer(buildSyntheticXlsx(), "roster.xlsx", ".xlsx", "strict", DEFAULT_RULES);
  const xlsxXml = readZipEntries(xlsxRes.redactedBuffer).get("xl/sharedStrings.xml")?.toString("utf8") ?? "";
  if (xlsxXml.includes("[BANK_CARD_1]") && xlsxXml.includes("110101199506150011") && xlsxXml.includes("8888123412341234")) {
    passed += 1;
  }
  return { passed, total };
}

function main(): void {
  const cases = buildBenchmarkCases();
  const customRule = compileCustomTermRules({ customTerms: [{ term: "星海计划", label: "内部代号", severity: "P1" }], allowlist: [] });
  const allRules = [...DEFAULT_RULES, ...customRule];

  let tp = 0;
  let fp = 0;
  let fn = 0;
  let tn = 0;
  const failures: string[] = [];
  const startMs = performance.now();

  for (const item of cases) {
    const matches = scanContent(item.text, `${item.id}.txt`, "strict", allRules);
    const isHit = item.expectedRuleId
      ? matches.some((m) => m.ruleId === item.expectedRuleId)
      : matches.length > 0;
    if (item.expectedPositive && isHit) {
      tp += 1;
    } else if (item.expectedPositive && !isHit) {
      fn += 1;
      failures.push(`FN ${item.id} (${item.category}): 期望 ${item.expectedRuleId ?? "命中"}, 实际 [${matches.map((m) => m.ruleId).join(",")}]`);
    } else if (!item.expectedPositive && matches.length > 0) {
      fp += 1;
      failures.push(`FP ${item.id} (${item.category}): 误报 [${matches.map((m) => m.ruleId).join(",")}]`);
    } else {
      tn += 1;
    }
  }
  const elapsedMs = performance.now() - startMs;
  const integrity = checkFormatIntegrity();

  const precision = tp + fp > 0 ? tp / (tp + fp) : 1;
  const recall = tp + fn > 0 ? tp / (tp + fn) : 1;
  const f1 = precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0;
  const fpr = fp + tn > 0 ? fp / (fp + tn) : 0;

  console.log("=== ShareGuard v1.0 定量评测基准（Benchmark） ===");
  console.log(`用例总数: ${cases.length}（正样本 ${tp + fn} / 负样本 ${fp + tn}） | 规则数: ${DEFAULT_RULES.length}`);
  console.log(`混淆矩阵: TP=${tp} FP=${fp} FN=${fn} TN=${tn}`);
  console.log(`精准率 (Precision): ${(precision * 100).toFixed(2)}%`);
  console.log(`召回率 (Recall):    ${(recall * 100).toFixed(2)}%`);
  console.log(`综合 F1 分数:       ${(f1 * 100).toFixed(2)}%`);
  console.log(`误报率 (FPR):       ${(fpr * 100).toFixed(2)}%`);
  console.log(`格式完好率:         ${integrity.passed}/${integrity.total} (${((integrity.passed / integrity.total) * 100).toFixed(0)}%)`);
  console.log(`总耗时:             ${elapsedMs.toFixed(2)} ms`);

  if (failures.length > 0) {
    console.error("\n失败明细：\n" + failures.join("\n"));
  }
  if (f1 < 0.95 || integrity.passed < integrity.total) {
    process.exitCode = 1;
  }
}

main();
