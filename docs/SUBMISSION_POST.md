# 【QwenPaw 开发大赛 · Agent Card 共创】ShareGuard：别再只靠大模型肉眼查隐私了！

> 课题方向：**文档对外分享前的隐私检查与脱敏**
>
> 开源仓库：`https://github.com/stargug/qwenpaw-share-guard` ｜ AgentHub 链接：`[发布后回填：https://modelscope.cn/agents/...]`

---

## 一、痛点：每次外发文档，最怕的不是漏改错别字

平时把排障日志、会议纪要、示例配置或用户导表发给客户、社区或工单系统时，常见问题有三个：

1. **只靠大模型通读容易漏检，还容易“二次泄密”**：长日志里藏着一条带密码的数据库连接串或 JWT，模型不仅可能漏看，还可能在回复里把明文原样复述出来。
2. **粗暴正则误报爆炸**：教程里的 `YOUR_API_KEY_HERE`、普通 18 位订单号、16 位物流单号全被标红，用两次就不想用了。
3. **脱敏把文件搞坏**：手动替换或让模型重写 JSON/CSV，经常丢引号、破坏排版，导致脱敏后的示例配置根本无法解析。

---

## 二、方案：ShareGuard 两阶段审查架构

我为 QwenPaw 开发了一套 **零依赖、可本地一键复现** 的 Agent Card：**文档外发隐私审查员 (ShareGuard)**：

- **阶段一（确定性零漏报引擎）**：本地 Node.js 零依赖运行，覆盖 **P0 极危凭据 / P1 个人隐私 / P2 内网拓扑与本机路径** 共 **13 条分级规则**：
  - **算法校验防误报**：18 位身份证绑定 **GB 11643-1999 校验和 + 真实出生日期**，银行卡绑定 **Luhn 校验和 + 常见 BIN 首位**，配置值内置占位符白名单与香农熵判断。
  - **重叠消解**：当数据库连接串同时包含内网 IP 时，按 `P0 > P1 > P2` 整体替换，绝不把连接串切碎。
  - **保形脱敏 + 同值一致占位符**：只替换值部分、保留 JSON 引号与键名；同一个手机号多次出现均映射为 `[PHONE_1]`，不丢上下文可读性。
  - **零明文报告**：`privacy-report.md` / `privacy-report.json` 仅记录极短掩码预览与占位符，杜绝报告成为二次泄露源。
- **阶段二（Agent 语义级二审）**：ShareGuard 只读取脱敏后的安全副本，继续检查正则抓不到的软敏感信息（未公开底价、折扣条款、客户真实全称、内部项目代号、人事评价），并给出截图“纯色不透明遮挡”专业建议。

---

## 三、3 个可复现案例（一键运行验证）

环境要求：Node.js `>=22.18.0`（零第三方运行时依赖）。先克隆仓库：

```bash
git clone https://github.com/stargug/qwenpaw-share-guard.git
cd qwenpaw-share-guard
```

### 案例 1：JSON 配置文件保形脱敏 + 占位符零误报

- **要解决的问题**：分享示例配置时既要挡住真实形状密钥、内网域名和本机路径，又不能破坏 JSON 语法，也不能把教程里的占位符或版本号误报为泄露。
- **输入**：`examples/app-config.sample.json`（含合成 `api_key`、`client_secret`、`api.gateway.local`、`/home/demo_dev/...`，以及不应误报的 `"version": "10.2.4"`、`"YOUR_API_KEY_HERE"`、`"${OPENAI_API_KEY}"`）。
- **操作步骤**：
  ```bash
  node src/cli.ts scan examples/app-config.sample.json --out sanitized-output/cases/case1 --profile strict
  node -e "const fs=require('node:fs'); const obj=JSON.parse(fs.readFileSync('sanitized-output/cases/case1/app-config.sample.sanitized.json','utf8')); console.log('OK keys=' + Object.keys(obj).join(','));"
  ```
- **预期结果**：结论为 `BLOCK`，仅替换真实形状的 2 处 P0 凭据和 2 处 P2 环境信息；保留模板占位符与版本号；脱敏副本可直接通过 `JSON.parse`。
- **实际运行结果**：
  ```text
  [ShareGuard] 放行结论: BLOCK | 策略: strict
  [ShareGuard] 已扫描 1 个文件（跳过 0 个），共命中 4 处（P0:2 / P1:0 / P2:2）
  OK keys=_comment,serviceName,version,environment,upstreamHost,api_key,client_secret,templatePlaceholder,workspacePath
  ```
  输出副本中 `api_key` 替换为 `[SECRET_1]`、`client_secret` 替换为 `[SECRET_2]`、`upstreamHost` 替换为 `[INTERNAL_HOST_1]`、`workspacePath` 替换为 `[LOCAL_PATH_1]`，`version`（`10.2.4`）、`YOUR_API_KEY_HERE`、`${OPENAI_API_KEY}` 原样保留。

### 案例 2：数据导出表算法校验防误报（GB 11643-1999 身份证 + Luhn 银行卡）

- **要解决的问题**：传统正则会把 18 位订单号、16 位物流单号和示例邮箱误判为个人隐私（PII），造成大量噪音。
- **输入**：`examples/contacts-export.csv`（第 2 行含算法合法的合成身份证号、合法 Luhn 银行卡号、手机号与业务邮箱；第 3 行含非法校验位 18 位订单号、非法 Luhn 16 位单号与 `user@example.com`）。
- **操作步骤**：
  ```bash
  node src/cli.ts scan examples/contacts-export.csv --out sanitized-output/cases/case2 --profile strict
  ```
- **预期结果**：结论为 `WARN`（无 P0），第 2 行敏感字段全部脱敏，第 3 行非身份证订单号、非银行卡单号及 `example.com` 示例邮箱零误报原样保留。
- **实际运行结果**：
  ```text
  [ShareGuard] 放行结论: WARN | 策略: strict
  [ShareGuard] 已扫描 1 个文件（跳过 0 个），共命中 5 处（P0:0 / P1:5 / P2:0）
  name,mobile,email,id_or_order_no,card_or_waybill_no,note
  林小明,[PHONE_1],[EMAIL_1],[ID_CARD_1],[BANK_CARD_1],合成合法身份证与合法Luhn银行卡（应检出）
  王小二,[PHONE_2],user@example.com,110101199506150011,8888123412341234,非法校验位18位订单号与非法Luhn单号（不应误报）
  ```

### 案例 3：排障日志 P0 门禁阻断（退出码 2）与数据库连接串重叠消解

- **要解决的问题**：线上日志外发前需自动阻断含密码数据库连接串、Bearer Token、JWT，且同一条连接串里的内网 IP 不能被低等级规则切碎，重复出现的内网 IP 应复用同一占位符。
- **输入**：`examples/incident-debug.log`（含合成 PostgreSQL 带密码 URI、Bearer 令牌、JWT，以及两次出现的 `192.168.10.42` 与正常健康检查日志）。
- **操作步骤**：
  ```bash
  node src/cli.ts check examples/incident-debug.log --profile strict --fail-on-p0
  # 记录退出码
  node src/cli.ts scan examples/incident-debug.log --out sanitized-output/cases/case3 --profile strict
  ```
- **预期结果**：只读门禁 `check --fail-on-p0` 判定 `BLOCK` 并返回退出码 `2`；`scan` 将数据库连接串整体替换为 `[DB_URI_1]`（不拆碎内网 IP），两次出现的同一内网 IP 均复用 `[INTERNAL_IP_1]`，且生成的 `privacy-report.md` / `privacy-report.json` 不含任何敏感原文。
- **实际运行结果**：
  ```text
  [ShareGuard] 放行结论: BLOCK | 策略: strict
  [ShareGuard] 已扫描 1 个文件（跳过 0 个），共命中 5 处（P0:3 / P1:0 / P2:2）
  退出码：2

  # 脱敏副本关键行：
  2026-12-25T10:12:04Z DEBUG db_connect uri=[DB_URI_1]
  2026-12-25T10:12:06Z WARN  retry_upstream host=[INTERNAL_IP_1] latency_ms=842
  2026-12-25T10:12:08Z DEBUG headers Authorization: Bearer [BEARER_TOKEN_1]
  2026-12-25T10:12:09Z TRACE token=[JWT_1]
  2026-12-25T10:12:11Z INFO  retry_upstream host=[INTERNAL_IP_1] status=200
  ```

### 全量工程自检命令

```bash
npm run verify   # 依次执行 tsc --noEmit、check:card（输出 card ok）、14 项测试与 4 份样例 Demo
```

---

## 四、后续规划

- 基于当前零依赖引擎封装 **赛道二 QwenPaw 插件**，支持发送附件前自动拦截触发 `check --fail-on-p0`。
- 增加 `.docx` / `.xlsx` 压缩包内 XML 文本扫描与截图敏感区域纯色遮挡辅助工作流。

欢迎试用、提 Issue 或一起共创！
