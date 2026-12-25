import type {
  BatchScanResult,
  Finding,
  ReleaseVerdict,
} from "./types.ts";

// 严格 HTML 实体转义，防止待审计日志/文档中的 <script> 等内容触发 XSS
function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

// 生成放行状态标签文案
function getVerdictSummary(verdict: ReleaseVerdict): string {
  if (verdict === "BLOCK") {
    return "发现 P0 极危凭据，严禁直接外发，请先轮换密钥并使用脱敏副本";
  }
  if (verdict === "WARN") {
    return "无 P0 凭据，但包含 P1/P2 风险项，请使用脱敏副本并完成阶段二复核";
  }
  return "确定性规则零命中，请继续勾选完成下方阶段二语义复核";
}

// 构建单条发现项的 HTML 表格行与安全 Diff 卡片
function renderFindingRow(relativePath: string, item: Finding): string {
  const before = escapeHtml(item.contextBefore ?? "");
  const after = escapeHtml(item.contextAfter ?? "");
  const preview = escapeHtml(item.maskedPreview);
  const placeholder = escapeHtml(item.placeholder);
  const searchKey = escapeHtml(
    `${relativePath} ${item.severity} ${item.ruleName} ${item.placeholder} ${item.note}`.toLowerCase()
  );

  return `
    <tr class="finding-row" data-severity="${item.severity}" data-search="${searchKey}">
      <td><span class="badge badge-${item.severity.toLowerCase()}">${item.severity}</span></td>
      <td class="mono">${escapeHtml(relativePath)}<div class="sub">L${item.line}:C${item.column}</div></td>
      <td>${escapeHtml(item.ruleName)}<div class="sub">${escapeHtml(item.note)}</div></td>
      <td class="diff-cell">
        <div class="diff-line diff-del"><span class="diff-sign">-</span>${before}<del>${preview}</del>${after}</div>
        <div class="diff-line diff-add"><span class="diff-sign">+</span>${before}<ins>${placeholder}</ins>${after}</div>
      </td>
    </tr>`;
}

// 构建纯 Diff 对比卡片列表（零明文，上下文来自已脱敏文本）
function renderDiffCard(relativePath: string, item: Finding): string {
  const before = escapeHtml(item.contextBefore ?? "");
  const after = escapeHtml(item.contextAfter ?? "");
  const preview = escapeHtml(item.maskedPreview);
  const placeholder = escapeHtml(item.placeholder);
  const searchKey = escapeHtml(
    `${relativePath} ${item.severity} ${item.ruleName} ${item.placeholder} ${item.note}`.toLowerCase()
  );

  return `
    <article class="diff-card finding-item" data-severity="${item.severity}" data-search="${searchKey}">
      <header class="diff-card-head">
        <span class="badge badge-${item.severity.toLowerCase()}">${item.severity}</span>
        <strong class="mono">${escapeHtml(relativePath)} · L${item.line}:C${item.column}</strong>
        <span class="rule-pill">${escapeHtml(item.ruleName)}</span>
      </header>
      <div class="diff-block">
        <div class="diff-line diff-del"><span class="diff-sign">-</span>${before}<del>${preview}</del>${after}</div>
        <div class="diff-line diff-add"><span class="diff-sign">+</span>${before}<ins>${placeholder}</ins>${after}</div>
      </div>
      <footer class="diff-note">${escapeHtml(item.note)}</footer>
    </article>`;
}

// 报告内嵌 CSS（零外部 CDN/字体依赖，打开即用）
function getStyles(): string {
  return `
    :root { --bg:#0f172a; --card:#111827; --border:#1f2937; --text:#e5e7eb; --muted:#9ca3af;
      --p0:#ef4444; --p1:#f59e0b; --p2:#38bdf8; --ok:#10b981; }
    * { box-sizing:border-box; }
    body { margin:0; font-family:ui-sans-serif,system-ui,-apple-system,"Segoe UI","PingFang SC",sans-serif;
      background:var(--bg); color:var(--text); line-height:1.5; padding:24px; }
    .container { max-width:1180px; margin:0 auto; }
    .hero { border:1px solid var(--border); border-radius:14px; padding:20px 24px;
      background:linear-gradient(135deg,#111827,#1e293b); display:flex; justify-content:space-between; gap:16px; flex-wrap:wrap; }
    .hero h1 { margin:0 0 6px; font-size:22px; }
    .meta { color:var(--muted); font-size:13px; }
    .verdict { align-self:center; padding:8px 16px; border-radius:999px; font-weight:700; font-size:14px; }
    .verdict-BLOCK { background:rgba(239,68,68,.18); color:#fca5a5; border:1px solid rgba(239,68,68,.5); }
    .verdict-WARN { background:rgba(245,158,11,.18); color:#fcd34d; border:1px solid rgba(245,158,11,.5); }
    .verdict-PASS { background:rgba(16,185,129,.18); color:#6ee7b7; border:1px solid rgba(16,185,129,.5); }
    .kpis { display:grid; grid-template-columns:repeat(auto-fit,minmax(160px,1fr)); gap:12px; margin:18px 0; }
    .kpi { background:var(--card); border:1px solid var(--border); border-radius:12px; padding:14px 16px; }
    .kpi-label { color:var(--muted); font-size:12px; }
    .kpi-value { font-size:28px; font-weight:700; margin-top:4px; }
    .toolbar { display:flex; flex-wrap:wrap; gap:8px; align-items:center; margin-bottom:14px; }
    .btn { background:#1f2937; color:var(--text); border:1px solid #374151; border-radius:8px; padding:6px 12px; cursor:pointer; font-size:13px; }
    .btn.active { background:#2563eb; border-color:#3b82f6; color:#fff; }
    .search { flex:1; min-width:220px; background:#0b1220; border:1px solid #374151; color:var(--text); border-radius:8px; padding:7px 12px; }
    .panel { background:var(--card); border:1px solid var(--border); border-radius:12px; overflow:hidden; margin-bottom:18px; }
    table { width:100%; border-collapse:collapse; font-size:13px; }
    th, td { padding:10px 12px; border-bottom:1px solid var(--border); vertical-align:top; text-align:left; }
    th { background:#0b1220; color:var(--muted); font-weight:600; }
    .mono { font-family:ui-monospace,SFMono-Regular,Consolas,monospace; font-size:12px; }
    .sub { color:var(--muted); font-size:12px; margin-top:2px; }
    .badge { display:inline-block; padding:2px 8px; border-radius:999px; font-weight:700; font-size:11px; }
    .badge-p0 { background:rgba(239,68,68,.2); color:#fca5a5; }
    .badge-p1 { background:rgba(245,158,11,.2); color:#fcd34d; }
    .badge-p2 { background:rgba(56,189,248,.2); color:#7dd3fc; }
    .diff-line { font-family:ui-monospace,SFMono-Regular,Consolas,monospace; font-size:12px; padding:3px 8px; border-radius:4px; white-space:pre-wrap; word-break:break-all; }
    .diff-del { background:rgba(239,68,68,.12); color:#fecaca; margin-bottom:3px; }
    .diff-add { background:rgba(16,185,129,.12); color:#bbf7d0; }
    .diff-sign { display:inline-block; width:14px; font-weight:700; }
    del { background:rgba(239,68,68,.35); text-decoration:none; border-radius:3px; padding:0 2px; }
    ins { background:rgba(16,185,129,.35); text-decoration:none; border-radius:3px; padding:0 2px; }
    .diff-list { display:none; padding:14px; gap:12px; flex-direction:column; }
    .diff-card { border:1px solid var(--border); border-radius:10px; background:#0b1220; overflow:hidden; }
    .diff-card-head { padding:8px 12px; display:flex; align-items:center; gap:8px; flex-wrap:wrap; border-bottom:1px solid var(--border); }
    .rule-pill { margin-left:auto; color:var(--muted); font-size:12px; }
    .diff-block { padding:10px 12px; }
    .diff-note { padding:6px 12px 10px; color:var(--muted); font-size:12px; }
    .checklist { padding:16px 20px; }
    .checklist h2 { margin:0 0 8px; font-size:16px; }
    .check-item { display:flex; gap:8px; align-items:flex-start; margin:8px 0; font-size:13px; cursor:pointer; }
    .hidden { display:none !important; }
    .safe-banner { font-size:12px; color:#93c5fd; background:rgba(59,130,246,.1); border:1px solid rgba(59,130,246,.3); border-radius:8px; padding:8px 12px; margin-bottom:14px; }
  `;
}

// 报告内嵌交互脚本（筛选、搜索、视图切换、复核清单计数）
function getClientScript(): string {
  return `
    (function() {
      var activeSeverity = 'ALL';
      var queryInput = document.getElementById('searchInput');
      var filterBtns = document.querySelectorAll('[data-filter]');
      var tableView = document.getElementById('tableView');
      var diffView = document.getElementById('diffView');
      var btnTable = document.getElementById('btnTable');
      var btnDiff = document.getElementById('btnDiff');
      var countLabel = document.getElementById('visibleCount');

      function applyFilters() {
        var q = (queryInput.value || '').trim().toLowerCase();
        var visible = 0;
        document.querySelectorAll('.finding-row').forEach(function(el) {
          var sev = el.getAttribute('data-severity');
          var text = el.getAttribute('data-search') || '';
          var show = (activeSeverity === 'ALL' || sev === activeSeverity) && (!q || text.indexOf(q) !== -1);
          el.classList.toggle('hidden', !show);
          if (show) visible += 1;
        });
        document.querySelectorAll('.finding-item').forEach(function(el) {
          var sev = el.getAttribute('data-severity');
          var text = el.getAttribute('data-search') || '';
          var show = (activeSeverity === 'ALL' || sev === activeSeverity) && (!q || text.indexOf(q) !== -1);
          el.classList.toggle('hidden', !show);
        });
        countLabel.textContent = '当前显示 ' + visible + ' 处';
      }

      filterBtns.forEach(function(btn) {
        btn.addEventListener('click', function() {
          activeSeverity = btn.getAttribute('data-filter');
          filterBtns.forEach(function(b) { b.classList.toggle('active', b === btn); });
          applyFilters();
        });
      });
      queryInput.addEventListener('input', applyFilters);
      btnTable.addEventListener('click', function() {
        tableView.style.display = 'block';
        diffView.style.display = 'none';
        btnTable.classList.add('active');
        btnDiff.classList.remove('active');
      });
      btnDiff.addEventListener('click', function() {
        tableView.style.display = 'none';
        diffView.style.display = 'flex';
        btnDiff.classList.add('active');
        btnTable.classList.remove('active');
      });

      var checks = document.querySelectorAll('.semantic-check');
      var progress = document.getElementById('checkProgress');
      function updateChecks() {
        var done = 0;
        checks.forEach(function(c) { if (c.checked) done += 1; });
        progress.textContent = '已完成 ' + done + ' / ' + checks.length;
      }
      checks.forEach(function(c) { c.addEventListener('change', updateChecks); });
      applyFilters();
      updateChecks();
    })();
  `;
}

// 生成零明文、零外链的单文件交互式 HTML Diff 隐私审计报告
export function formatHtmlReport(result: BatchScanResult): string {
  const rows: string[] = [];
  const cards: string[] = [];
  for (const file of result.files) {
    for (const item of file.findings) {
      rows.push(renderFindingRow(file.relativePath, item));
      cards.push(renderDiffCard(file.relativePath, item));
    }
  }
  const emptyNotice =
    rows.length === 0
      ? `<tr><td colspan="4" class="sub" style="text-align:center;padding:24px;">未命中确定性敏感规则，请继续完成阶段二语义复核。</td></tr>`
      : rows.join("");

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>ShareGuard 文档外发隐私审计报告</title>
  <style>${getStyles()}</style>
</head>
<body>
  <div class="container">
    <section class="hero">
      <div>
        <h1>ShareGuard 文档外发隐私审计报告</h1>
        <div class="meta">${escapeHtml(getVerdictSummary(result.verdict))}</div>
        <div class="meta">策略：<code>${escapeHtml(result.profile)}</code> ｜ 时间：${escapeHtml(result.scannedAt)} ｜ 目标：${escapeHtml(result.inputPath)}</div>
      </div>
      <div class="verdict verdict-${result.verdict}">${result.verdict}</div>
    </section>
    <section class="kpis">
      <div class="kpi"><div class="kpi-label">已扫描文件</div><div class="kpi-value">${result.totalFilesScanned}</div></div>
      <div class="kpi"><div class="kpi-label">P0 极危凭据</div><div class="kpi-value" style="color:var(--p0)">${result.countsBySeverity.P0}</div></div>
      <div class="kpi"><div class="kpi-label">P1 个人隐私</div><div class="kpi-value" style="color:var(--p1)">${result.countsBySeverity.P1}</div></div>
      <div class="kpi"><div class="kpi-label">P2 内网 / 路径 / 资产</div><div class="kpi-value" style="color:var(--p2)">${result.countsBySeverity.P2}</div></div>
    </section>
    <div class="safe-banner">安全声明：本报告仅记录极短掩码预览与替换占位符，Diff 上下文截取自已脱敏副本，不包含任何原始敏感明文，可安全留档分享。</div>
    <div class="toolbar">
      <button class="btn active" data-filter="ALL">全部 (${result.totalFindings})</button>
      <button class="btn" data-filter="P0">P0 (${result.countsBySeverity.P0})</button>
      <button class="btn" data-filter="P1">P1 (${result.countsBySeverity.P1})</button>
      <button class="btn" data-filter="P2">P2 (${result.countsBySeverity.P2})</button>
      <input id="searchInput" class="search" type="search" placeholder="搜索文件名、规则、占位符..." />
      <span id="visibleCount" class="meta"></span>
      <button id="btnTable" class="btn active" type="button">表格视图</button>
      <button id="btnDiff" class="btn" type="button">Diff 视图</button>
    </div>
    <section id="tableView" class="panel">
      <table>
        <thead><tr><th style="width:72px">等级</th><th style="width:220px">文件 / 位置</th><th style="width:240px">规则与提示</th><th>安全 Diff 对比（脱敏前后）</th></tr></thead>
        <tbody>${emptyNotice}</tbody>
      </table>
    </section>
    <section id="diffView" class="panel diff-list">${cards.join("") || '<div class="sub">无命中记录。</div>'}</section>
    <section class="panel checklist">
      <h2>阶段二：语义级隐私复核清单 <span id="checkProgress" class="meta"></span></h2>
      <label class="check-item"><input class="semantic-check" type="checkbox" /> <span><strong>商业与财务信息</strong>：已核查未公开营收、利润率、报价底价、折扣条款或预算上限。</span></label>
      <label class="check-item"><input class="semantic-check" type="checkbox" /> <span><strong>客户与项目代号</strong>：已核查真实客户全称、未官宣合作方与内部项目代号（可配置 <code>.shareguardrc.json</code>）。</span></label>
      <label class="check-item"><input class="semantic-check" type="checkbox" /> <span><strong>人事与评价</strong>：已核查薪资绩效、离职原因、内部争议或非公开组织架构。</span></label>
      <label class="check-item"><input class="semantic-check" type="checkbox" /> <span><strong>附带截图/图片</strong>：敏感区域已使用<strong>不透明纯色色块</strong>遮挡并略微外扩边界（禁用浅色马赛克）。</span></label>
      <label class="check-item"><input class="semantic-check" type="checkbox" /> <span><strong>映射表防误发</strong>：已确认 <code>.local-vault-map.json</code> 仅留在本地，未混入外发文件。</span></label>
    </section>
  </div>
  <script>${getClientScript()}</script>
</body>
</html>`;
}
