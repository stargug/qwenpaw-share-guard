# 【QwenPaw 开发大赛 · Agent Card 共创】ShareGuard v1.0：零依赖支持 Word/Excel/PPT 跨节点脱敏 + 交互式 HTML 安全 Diff 报告

> 课题方向：**文档对外分享前的隐私检查与脱敏**
>
> 开源仓库：https://github.com/stargug/qwenpaw-share-guard ｜ AgentHub 链接：`[发布后回填：https://modelscope.cn/agents/starcca/...]`

---

## 一、痛点：真实办公文档外发，光靠 Prompt 远远不够

把合同 `.docx`、客户表 `.xlsx`、排障日志 `.log` 或示例配置 `.json` 外发给客户、工单或开源社区时，常见问题有 4 个：

1. **真实办公文档难以直接处理**：Word 文档经常把一个手机号拆成多个 `<w:t>` XML 节点保存（如 `138` 与 `12345678` 分段），简单字符串替换会直接漏检，人工或大模型重写又会毁掉排版。
2. **只靠大模型通读易漏检、易二次泄密**：长日志里的数据库连接串、URL `?access_token=` 或 Base64 编码凭据容易漏看，模型还可能在对话里把明文原样复述出来。
3. **粗暴正则误报噪音爆炸**：教程占位符 `YOUR_API_KEY_HERE`、18 位普通订单号、16 位物流单号全被标红。
4. **缺少定量评测与可视化审查**：没有可复现的 Precision/Recall/FPR 基准数据，也没有直观的脱敏前后对比报告。

---

## 二、方案：ShareGuard v1.0 两阶段架构

我构建了一套 **零第三方运行时依赖、一条命令即可离线复现** 的 QwenPaw Agent Card（**文档外发隐私审查员 ShareGuard**）：

- **阶段一：零依赖 TypeScript 确定性引擎**
  - **原生支持 `.docx` / `.xlsx` / `.pptx`**：基于 `node:zlib` 自实现标准 ZIP/CRC32 读写（`src/zip-store.ts`），对 `.docx` 按 `<w:p>` 段落合并扫描并精确回写各 `<w:t>` 节点，完整保留样式与跨节点同值复用。
  - **17 条分级规则 + `.shareguardrc.json`**：覆盖 P0 极危凭据 8 条（含 PEM 私钥、数据库连接串、JWT、AI/云平台密钥、Bearer 头、**URL 查询参数令牌**、**Base64 解码凭据验证**、敏感字段赋值）、P1 个人隐私 5 条（身份证 GB 11643-1999、银行卡 Luhn、手机号、**固定电话**、邮箱）、P2 内网与资产 4 条（私有 IPv4、内网域名、**机动车号牌**、本机用户路径），并支持 `.shareguardrc.json` 配置内部项目代号与误报白名单。
  - **零明文交互式 HTML 安全 Diff 报告**：随每次 `scan` 自动输出单文件零外链 `privacy-report.html`，支持 P0/P1/P2 筛选、关键词搜索、表格/红绿 Diff 视图切换与可勾选复核清单；**Diff 上下文截取自已脱敏文本**并严格 HTML 转义防 XSS，数学上杜绝旁侧明文泄露与报告注入风险。
- **阶段二：ShareGuard Agent 语义级二审**
  - Agent 仅基于脱敏副本与审计报告复核正则无法覆盖的软敏感信息（未公开底价、折扣条款、客户真实名称、内部代号、人事评价），并提醒截图使用**不透明纯色色块**遮挡而非马赛克。

---

## 三、定量评测基准（`npm run benchmark` 实测）

在 **56 条** 标注边界用例（正样本 34 / 强迷惑负样本 22）及 JSON/DOCX/XLSX 格式完好率测试中实测结果：

- 混淆矩阵：**`TP=34`, `FP=0`, `FN=0`, `TN=22`**
- 精准率 (Precision)：**`100.00%`** ｜ 召回率 (Recall)：**`100.00%`** ｜ 综合 F1：**`100.00%`** ｜ 误报率 (FPR)：**`0.00%`**
- 格式完好率（JSON / DOCX / XLSX）：**`3/3 (100%)`** ｜ 总耗时：**`4.87 ms`**

---

## 四、3 个可复现案例（一键运行验证）

环境要求：Node.js `>=22.18.0`。先克隆仓库：

```bash
git clone https://github.com/stargug/qwenpaw-share-guard.git
cd qwenpaw-share-guard
```

### 案例 1：真实 `.docx` / `.xlsx` 办公文档保形脱敏（含跨 `<w:t>` 拆词与校验和防误报）

- **要解决的问题**：Word 合同内同一手机号常被拆散在多个 `<w:t>` XML 节点中；Excel 名单表常同时混杂合法银行卡/身份证与长编号订单/物流单号，需要在不破坏文档结构的前提下精准脱敏且避免误报。
- **输入**：`examples/vendor-contract.docx`（故意将合成手机号拆成 `138` 与 `12345678` 两个 `<w:t>`，且后文重复完整号码、含合法合成身份证与商业底价条款）和 `examples/customer-roster.xlsx`（含合法 Luhn 银行卡、合法身份证、固话、车牌，以及非法校验位 18 位订单号 `110101199506150011` 与非法 Luhn 单号 `8888123412341234`）。
- **操作步骤**：
  ```bash
  node src/cli.ts scan examples/vendor-contract.docx --out sanitized-output/cases/office-docx --profile strict
  node src/cli.ts scan examples/customer-roster.xlsx --out sanitized-output/cases/office-xlsx --profile strict
  node --input-type=module -e "import fs from 'node:fs'; import { readZipEntries } from './src/zip-store.ts'; const d = readZipEntries(fs.readFileSync('sanitized-output/cases/office-docx/vendor-contract.sanitized.docx')).get('word/document.xml').toString('utf8'); const x = readZipEntries(fs.readFileSync('sanitized-output/cases/office-xlsx/customer-roster.sanitized.xlsx')).get('xl/sharedStrings.xml').toString('utf8'); console.log({ docxRawPhone: d.includes('13812345678'), phone1Count: (d.match(/\[PHONE_1\]/g)||[]).length, xlsxHasBank: x.includes('[BANK_CARD_1]'), xlsxHasPlate: x.includes('[LICENSE_PLATE_1]'), keepsBadOrder: x.includes('110101199506150011'), keepsBadWaybill: x.includes('8888123412341234') });"
  ```
- **预期结果**：`.docx` 跨节点拆分号码与完整号码全部统一替换为 `[PHONE_1]`（共 2 次），原文不再出现；`.xlsx` 中合法银行卡与车牌被替换，而非法校验位订单号和非法 Luhn 单号原样保留。
- **实际运行结果**：
  ```text
  vendor-contract.docx: 放行结论 WARN | 命中 5 处（P0:0 / P1:4 / P2:1）
  customer-roster.xlsx: 放行结论 WARN | 命中 4 处（P0:0 / P1:3 / P2:1）
  docx_has_raw_phone=false phone1_count=2 has_id_placeholder=true
  xlsx_has_bank_placeholder=true has_plate_placeholder=true keeps_bad_order=true keeps_bad_waybill=true
  ```

### 案例 2：JSON 配置文件保形脱敏 + 占位符零误报

- **要解决的问题**：外发示例配置时既要拦截真实形状密钥、内网域名与本机路径，又必须保持 JSON 合法可解析，且不能误杀教程占位符和版本号。
- **输入**：`examples/app-config.sample.json`（含合成 `api_key`、`client_secret`、`api.gateway.local`、`/home/demo_dev/...`，以及 `"version": "10.2.4"`、`"YOUR_API_KEY_HERE"`、`"${OPENAI_API_KEY}"`）。
- **操作步骤**：
  ```bash
  node src/cli.ts scan examples/app-config.sample.json --out sanitized-output/cases/case1 --profile strict
  node -e "const fs=require('node:fs'); const obj=JSON.parse(fs.readFileSync('sanitized-output/cases/case1/app-config.sample.sanitized.json','utf8')); console.log('OK keys=' + Object.keys(obj).join(','));"
  ```
- **预期结果**：判定 `BLOCK`（2 处 P0 + 2 处 P2），占位符与版本号原样保留，脱敏副本直接通过 `JSON.parse`。
- **实际运行结果**：
  ```text
  [ShareGuard] 放行结论: BLOCK | 策略: strict
  [ShareGuard] 已扫描 1 个文件（跳过 0 个），共命中 4 处（P0:2 / P1:0 / P2:2）
  OK keys=_comment,serviceName,version,environment,upstreamHost,api_key,client_secret,templatePlaceholder,workspacePath
  ```

### 案例 3：排障日志 P0 门禁阻断（退出码 2）、连接串重叠消解与零明文 HTML Diff 报告

- **要解决的问题**：线上日志外发前需自动阻断含密码数据库连接串、Bearer 令牌与 JWT，确保连接串内含的私有 IP 不被低优先级规则切碎，同时生成不含任何原文的可交互 HTML 安全 Diff 报告。
- **输入**：`examples/incident-debug.log`（及全目录 `examples/` 共 6 份合成样例）。
- **操作步骤**：
  ```bash
  node src/cli.ts check examples/incident-debug.log --profile strict --fail-on-p0
  npm run demo
  ```
- **预期结果**：只读门禁返回退出码 `2`；`npm run demo` 扫描全部 6 份样例，产出零明文 `privacy-report.html`、脱敏副本及 MD/JSON 报告，且 `192.168.10.42` 两次出现均复用 `[INTERNAL_IP_1]`。
- **实际运行结果**：
  ```text
  check: 放行结论 BLOCK | 命中 5 处（P0:3 / P1:0 / P2:2） | 退出码：2
  demo:  已扫描 6 个文件（跳过 0 个），共命中 30 处（P0:5 / P1:17 / P2:8）
  html_bytes=52966 leaked=[]
  ```

---

## 五、全量一键复现

```bash
npm run verify   # 依次运行 tsc --noEmit、check:card（输出 card ok）、19 项测试、56 用例 Benchmark、6 份样例 Demo
```

欢迎试用、提 Issue 或基于 `src/index.ts` 一起共创更多合规检查规则与插件！
