import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { redactContent } from "../src/redactor.ts";
import { scanContent } from "../src/scanner.ts";

describe("scanner & redactor 扫描与保形脱敏测试", () => {
  it("应检出动态拼接的供应商密钥前缀且报告不包含原文", () => {
    const fakeOpenAiKey = ["sk", "-", "demo", "1234567890abcdef1234"].join("");
    const fakeGithubPat = ["ghp", "_", "AbCdEfGhIjKlMnOpQrStUvWx"].join("");
    const fakeAwsKey = ["AKIA", "DEMO0123456789AB"].join("");
    const content = `k1=${fakeOpenAiKey}\nk2=${fakeGithubPat}\nk3=${fakeAwsKey}\n`;

    const matches = scanContent(content, "secrets.env", "strict");
    const result = redactContent(content, matches);

    assert.equal(result.findings.length, 3);
    assert.equal(result.redactedContent.includes(fakeOpenAiKey), false);
    assert.equal(result.redactedContent.includes(fakeGithubPat), false);
    assert.equal(result.redactedContent.includes(fakeAwsKey), false);
    for (const finding of result.findings) {
      assert.equal(finding.severity, "P0");
      assert.equal(finding.maskedPreview.includes("1234567890"), false);
    }
  });

  it("应对同一文件内相同敏感值（含 +86 与分隔符等效写法）复用同一个占位符", () => {
    const content = "联系人：13812345678，复核：+86 138-1234-5678，另一人：13987654321";
    const matches = scanContent(content, "note.md", "strict");
    const result = redactContent(content, matches);

    assert.equal(result.redactedContent, "联系人：[PHONE_1]，复核：[PHONE_1]，另一人：[PHONE_2]");
    assert.equal(result.vaultEntries.length, 2);
    assert.equal(result.vaultEntries[0]?.occurrences, 2);
  });

  it("Markdown 表格中的 Windows 用户路径不应吞掉末尾空格与竖线", () => {
    const content = "| 本地路径 | C:\\Users\\linxiaoming\\Documents\\demo.docx |";
    const matches = scanContent(content, "meeting.md", "strict");
    const result = redactContent(content, matches);

    assert.equal(result.redactedContent, "| 本地路径 | [LOCAL_PATH_1] |");
  });

  it("数据库连接串含内网 IP 时应按 P0 整体消解重叠，不被切碎", () => {
    const uri = "postgresql://user:Pass#2026@10.24.8.15:5432/orders";
    const content = `db=${uri}`;
    const matches = scanContent(content, "debug.log", "strict");
    const result = redactContent(content, matches);

    assert.equal(matches.length, 1);
    assert.equal(matches[0]?.ruleId, "db_connection_uri");
    assert.equal(result.redactedContent, "db=[DB_URI_1]");
  });

  it("JSON 配置保形脱敏后仍可合法 JSON.parse 且忽略占位符与版本号", () => {
    const sample = JSON.stringify(
      {
        version: "10.2.4",
        api_key: "DemoKey98x76c54v32b10",
        placeholder_key: "YOUR_API_KEY_HERE",
        env_ref: "${OPENAI_API_KEY}",
      },
      null,
      2
    );
    const matches = scanContent(sample, "config.json", "strict");
    const result = redactContent(sample, matches);
    const parsed = JSON.parse(result.redactedContent) as Record<string, string>;

    assert.equal(parsed.version, "10.2.4");
    assert.equal(parsed.api_key, "[SECRET_1]");
    assert.equal(parsed.placeholder_key, "YOUR_API_KEY_HERE");
    assert.equal(parsed.env_ref, "${OPENAI_API_KEY}");
  });

  it("应按 strict / partner / internal 策略差异化过滤规则", () => {
    const content = "phone=13812345678 email=alice@demo-corp.cn host=wiki.corp.internal";

    const strictIds = scanContent(content, "a.txt", "strict").map((m) => m.ruleId);
    const partnerIds = scanContent(content, "a.txt", "partner").map((m) => m.ruleId);
    const internalIds = scanContent(content, "a.txt", "internal").map((m) => m.ruleId);

    assert.deepEqual(strictIds, ["china_mobile_phone", "email_address", "internal_hostname"]);
    assert.deepEqual(partnerIds, ["china_mobile_phone", "internal_hostname"]);
    assert.deepEqual(internalIds, []);
  });
});
