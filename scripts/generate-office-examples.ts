import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { writeZipEntries } from "../src/zip-store.ts";

const EXAMPLES_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "examples"
);

// 构造符合 OpenXML 标准的最小化 .docx（故意将合成手机号拆成两个 <w:t> 节点验证跨节点脱敏）
export function buildSyntheticDocx(): Buffer {
  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`;

  const rootRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:p><w:r><w:t>供应商技术合作合同（100% 虚构合成演示样例）</w:t></w:r></w:p>
    <w:p><w:r><w:t>甲方联系人：林小明，电话：</w:t></w:r><w:r><w:t>138</w:t></w:r><w:r><w:t>12345678</w:t></w:r><w:r><w:t>，复核同号：13812345678</w:t></w:r></w:p>
    <w:p><w:r><w:t>证件号码：110101199506150013，邮箱：lin.xiaoming@demo-corp.cn</w:t></w:r></w:p>
    <w:p><w:r><w:t>本地底稿路径：C:\\Users\\linxiaoming\\Contracts\\q1-agreement.docx</w:t></w:r></w:p>
    <w:p><w:r><w:t>商务条款（阶段二语义复核）：年度打包底价 18 万元，低于标准报价 26 万元。</w:t></w:r></w:p>
    <w:sectPr/>
  </w:body>
</w:document>`;

  const entries = new Map<string, Buffer>([
    ["[Content_Types].xml", Buffer.from(contentTypes, "utf8")],
    ["_rels/.rels", Buffer.from(rootRels, "utf8")],
    ["word/document.xml", Buffer.from(documentXml, "utf8")],
  ]);
  return writeZipEntries(entries);
}

// 构造符合 OpenXML 标准的最小化 .xlsx（含合法银行卡/身份证/固话/车牌及非法校验位负样本）
export function buildSyntheticXlsx(): Buffer {
  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>
</Types>`;

  const rootRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

  const workbookXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets><sheet name="客户与订单样例" sheetId="1" r:id="rId1"/></sheets>
</workbook>`;

  const workbookRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/>
</Relationships>`;

  const strings = [
    "客户登记表（100% 虚构合成演示样例）",
    "110101199506150013",
    "6222021234567894",
    "010-82651234",
    "京A88888",
    "110101199506150011",
    "8888123412341234",
  ];
  const sharedStringsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="${strings.length}" uniqueCount="${strings.length}">
  ${strings.map((text) => `<si><t>${text}</t></si>`).join("\n  ")}
</sst>`;

  const sheetXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetData>
    <row r="1"><c r="A1" t="s"><v>0</v></c></row>
    <row r="2"><c r="A2" t="s"><v>1</v></c><c r="B2" t="s"><v>2</v></c><c r="C2" t="s"><v>3</v></c><c r="D2" t="s"><v>4</v></c></row>
    <row r="3"><c r="A3" t="s"><v>5</v></c><c r="B3" t="s"><v>6</v></c></row>
  </sheetData>
</worksheet>`;

  const entries = new Map<string, Buffer>([
    ["[Content_Types].xml", Buffer.from(contentTypes, "utf8")],
    ["_rels/.rels", Buffer.from(rootRels, "utf8")],
    ["xl/workbook.xml", Buffer.from(workbookXml, "utf8")],
    ["xl/_rels/workbook.xml.rels", Buffer.from(workbookRels, "utf8")],
    ["xl/sharedStrings.xml", Buffer.from(sharedStringsXml, "utf8")],
    ["xl/worksheets/sheet1.xml", Buffer.from(sheetXml, "utf8")],
  ]);
  return writeZipEntries(entries);
}

function main(): void {
  fs.mkdirSync(EXAMPLES_DIR, { recursive: true });
  const docxPath = path.join(EXAMPLES_DIR, "vendor-contract.docx");
  const xlsxPath = path.join(EXAMPLES_DIR, "customer-roster.xlsx");
  fs.writeFileSync(docxPath, buildSyntheticDocx());
  fs.writeFileSync(xlsxPath, buildSyntheticXlsx());
  console.log(`[OK] 已生成合成演示样例：${docxPath}`);
  console.log(`[OK] 已生成合成演示样例：${xlsxPath}`);
}

const isDirectRun =
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) {
  main();
}
