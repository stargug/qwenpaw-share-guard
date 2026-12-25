import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  calculateShannonEntropy,
  isLikelyPlaceholder,
  isValidChinaIdCard,
  isValidLuhn,
  maskPreview,
} from "../src/validators.ts";

describe("validators 校验器单元测试", () => {
  it("应准确校验中国大陆 18 位身份证号并拒绝非法校验位或无效日期", () => {
    assert.equal(isValidChinaIdCard("110101199506150013"), true);
    assert.equal(isValidChinaIdCard("110101199506150011"), false);
    assert.equal(isValidChinaIdCard("110101199502300014"), false);
    assert.equal(isValidChinaIdCard("123456789012345678"), false);
  });

  it("应准确校验 Luhn 银行卡号并过滤普通物流单号与全同数字", () => {
    assert.equal(isValidLuhn("6222021234567894"), true);
    assert.equal(isValidLuhn("6222 0212 3456 7894"), true);
    assert.equal(isValidLuhn("8888123412341234"), false);
    assert.equal(isValidLuhn("4444444444444444"), false);
  });

  it("应区分低熵重复串与高熵随机串", () => {
    assert.equal(calculateShannonEntropy("aaaaaaaaaa"), 0);
    assert.ok(calculateShannonEntropy("a1B2c3D4e5F6g7") > 3.5);
  });

  it("应识别常见文档占位符", () => {
    assert.equal(isLikelyPlaceholder("YOUR_API_KEY_HERE"), true);
    assert.equal(isLikelyPlaceholder("${OPENAI_API_KEY}"), true);
    assert.equal(isLikelyPlaceholder("<insert-token>"), true);
    assert.equal(isLikelyPlaceholder("****"), true);
    assert.equal(isLikelyPlaceholder("DemoKey98x76c54v32b10"), false);
  });

  it("maskPreview 绝不泄露私钥块、数据库密码或完整明文", () => {
    const keyPreview = maskPreview("-----BEGIN PRIVATE KEY-----\nabc\n-----END PRIVATE KEY-----");
    assert.equal(keyPreview, "[PRIVATE_KEY_BLOCK]");

    const uriPreview = maskPreview("postgresql://admin:SuperSecret99@10.0.0.1:5432/db");
    assert.equal(uriPreview, "postgresql://***@***");
    assert.equal(uriPreview.includes("SuperSecret99"), false);

    assert.equal(maskPreview("123456"), "***");
    assert.equal(maskPreview("13812345678"), "13***78");
  });
});
