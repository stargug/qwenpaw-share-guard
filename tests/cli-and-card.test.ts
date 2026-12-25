import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CLI_PATH = path.join(ROOT_DIR, "src", "cli.ts");
const CHECK_CARD_PATH = path.join(ROOT_DIR, "scripts", "check-card.mjs");

describe("CLI 与 Agent Card 门禁集成测试", () => {
  it("scan 命令应输出脱敏副本与零明文报告，且绝不修改源文件", () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "share-guard-test-"));
    try {
      const inputDir = path.join(tempDir, "in");
      const outputDir = path.join(tempDir, "out");
      fs.mkdirSync(inputDir, { recursive: true });

      const fakeSecret = ["Demo", "Sec", "9876", "XyZ!2026"].join("");
      const sourcePath = path.join(inputDir, "sample.json");
      const originalText = JSON.stringify({ api_key: fakeSecret, phone: "13812345678" }, null, 2);
      fs.writeFileSync(sourcePath, originalText, "utf8");

      execFileSync(process.execPath, [CLI_PATH, "scan", inputDir, "--out", outputDir, "--profile", "strict"], {
        encoding: "utf8",
      });

      assert.equal(fs.readFileSync(sourcePath, "utf8"), originalText);

      const sanitizedPath = path.join(outputDir, "sample.sanitized.json");
      const reportMdPath = path.join(outputDir, "privacy-report.md");
      const reportJsonPath = path.join(outputDir, "privacy-report.json");

      const sanitizedText = fs.readFileSync(sanitizedPath, "utf8");
      const reportMd = fs.readFileSync(reportMdPath, "utf8");
      const reportJson = fs.readFileSync(reportJsonPath, "utf8");

      const parsedSanitized = JSON.parse(sanitizedText) as Record<string, string>;
      assert.equal(parsedSanitized.api_key, "[SECRET_1]");
      assert.equal(parsedSanitized.phone, "[PHONE_1]");
      assert.equal(reportMd.includes(fakeSecret), false);
      assert.equal(reportMd.includes("13812345678"), false);
      assert.equal(reportJson.includes(fakeSecret), false);
      assert.equal(fs.existsSync(path.join(outputDir, ".local-vault-map.json")), false);
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it("check --fail-on-p0 在命中 P0 凭据时应返回退出码 2", () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "share-guard-check-"));
    try {
      const sampleFile = path.join(tempDir, "leak.log");
      fs.writeFileSync(sampleFile, "db=postgresql://app:Pass#2026@10.0.0.2:5432/prod\n", "utf8");

      let exitCode = 0;
      try {
        execFileSync(process.execPath, [CLI_PATH, "check", sampleFile, "--fail-on-p0"], {
          encoding: "utf8",
        });
      } catch (error) {
        const errWithStatus = error as { status?: number };
        exitCode = errWithStatus.status ?? 1;
      }
      assert.equal(exitCode, 2);
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it("scripts/check-card.mjs 应通过全部校验并输出 card ok", () => {
    const stdout = execFileSync(process.execPath, [CHECK_CARD_PATH], {
      encoding: "utf8",
    });
    assert.match(stdout, /card ok/);
  });
});
