import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { runBatchScan } from "../src/batch.ts";
import { compileCustomTermRules, loadShareGuardConfig } from "../src/config.ts";
import { processOfficeBuffer } from "../src/office.ts";
import { redactContent } from "../src/redactor.ts";
import { DEFAULT_RULES } from "../src/rules.ts";
import { scanContent } from "../src/scanner.ts";
import { readZipEntries, writeZipEntries } from "../src/zip-store.ts";
import { buildSyntheticDocx, buildSyntheticXlsx } from "../scripts/generate-office-examples.ts";

describe("Office 文档保形脱敏、新规则与 HTML Diff 报告测试", () => {
  it("zip-store 应支持标准 ZIP 往返无损读写（含中文文件名）", () => {
    const input = new Map<string, Buffer>([
      ["hello.txt", Buffer.from("Hello ShareGuard!", "utf8")],
      ["目录/测试.xml", Buffer.from("<root>中文内容</root>", "utf8")],
    ]);
    const zip = writeZipEntries(input);
    const restored = readZipEntries(zip);
    assert.equal(restored.get("hello.txt")?.toString("utf8"), "Hello ShareGuard!");
    assert.equal(restored.get("目录/测试.xml")?.toString("utf8"), "<root>中文内容</root>");
  });

  it("应对 .docx 跨多个 <w:t> 拆分的手机号完整脱敏并保留段落样式与同值复用", () => {
    const result = processOfficeBuffer(buildSyntheticDocx(), "contract.docx", ".docx", "strict", DEFAULT_RULES);
    const docXml = readZipEntries(result.redactedBuffer).get("word/document.xml")?.toString("utf8") ?? "";

    assert.equal(docXml.includes("13812345678"), false);
    assert.equal(docXml.includes("110101199506150013"), false);
    assert.equal(docXml.includes("[PHONE_1]"), true);
    assert.equal(docXml.includes("[ID_CARD_1]"), true);
    assert.equal(docXml.includes("供应商技术合作合同"), true);
    // 验证跨节点拆分号码与后文完整号码复用同一个 [PHONE_1]
    assert.equal((docXml.match(/\[PHONE_1\]/g) ?? []).length, 2);
  });

  it("应对 .xlsx 合法银行卡/身份证/固话/车牌脱敏，且非法校验位单号零误报", () => {
    const result = processOfficeBuffer(buildSyntheticXlsx(), "roster.xlsx", ".xlsx", "strict", DEFAULT_RULES);
    const sstXml = readZipEntries(result.redactedBuffer).get("xl/sharedStrings.xml")?.toString("utf8") ?? "";

    assert.equal(sstXml.includes("6222021234567894"), false);
    assert.equal(sstXml.includes("110101199506150013"), false);
    assert.equal(sstXml.includes("010-82651234"), false);
    assert.equal(sstXml.includes("京A88888"), false);
    assert.equal(sstXml.includes("[BANK_CARD_1]"), true);
    assert.equal(sstXml.includes("[LANDLINE_1]"), true);
    assert.equal(sstXml.includes("[LICENSE_PLATE_1]"), true);
    assert.equal(sstXml.includes("110101199506150011"), true);
    assert.equal(sstXml.includes("8888123412341234"), true);
  });

  it("应准确检测 URL 查询参数令牌、Base64 隐藏凭据、固话与车牌", () => {
    const b64Secret = Buffer.from(["password", "=", "SuperDemo#2026Pass"].join(""), "utf8").toString("base64");
    const sample = [
      "https://api.demo.cn/dl?access_token=DemoUrlTok987654",
      `encoded=${b64Secret}`,
      "电话：010-82651234 车牌：粤B·D12345",
    ].join("\n");

    const matches = scanContent(sample, "extra.txt", "strict");
    const ids = matches.map((m) => m.ruleId);
    assert.deepEqual(ids, [
      "url_query_secret",
      "base64_encoded_secret",
      "china_landline_phone",
      "china_license_plate",
    ]);
    const redacted = redactContent(sample, matches);
    assert.equal(redacted.redactedContent.includes("https://api.demo.cn/dl?access_token=[URL_SECRET_1]"), true);
  });

  it("应支持 .shareguardrc.json 自定义词表与白名单，并生成安全转义的 HTML Diff 报告", () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "share-guard-v1-"));
    try {
      const inDir = path.join(tempDir, "in");
      const outDir = path.join(tempDir, "out");
      fs.mkdirSync(inDir, { recursive: true });
      fs.writeFileSync(
        path.join(inDir, ".shareguardrc.json"),
        JSON.stringify({
          customTerms: [{ term: "星海计划", label: "内部项目代号", severity: "P1" }],
          allowlist: ["13800000000"],
        }),
        "utf8"
      );
      fs.writeFileSync(
        path.join(inDir, "note.md"),
        "项目代号：星海计划 <script>alert(1)</script> 客服：13800000000 真实：13987654321",
        "utf8"
      );

      const loaded = loadShareGuardConfig(inDir);
      assert.equal(compileCustomTermRules(loaded.config).length, 1);

      const result = runBatchScan({
        inputPath: inDir,
        outputDir: outDir,
        profile: "strict",
        shouldEmitMap: false,
        shouldWriteFiles: true,
      });

      assert.equal(result.totalFindings, 2);
      const html = fs.readFileSync(path.join(outDir, "privacy-report.html"), "utf8");
      assert.equal(html.includes("<script>alert(1)</script>"), false);
      assert.equal(html.includes("&lt;script&gt;alert(1)&lt;/script&gt;"), true);
      assert.equal(html.includes("13987654321"), false);
      assert.equal(html.includes("星海计划"), false);
      assert.equal(html.includes("CUSTOM_TERM_1"), true);
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });
});
