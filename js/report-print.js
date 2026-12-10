"use strict";
/* ThangamOS shared report printer.
   One A4 layout for every report (billing S-reports and CRM R-reports):
   letterhead, period line, repeated table header, totals row, sign-off
   lines and "Page x of y" in the page footer. Prints from a hidden iframe,
   so popup blockers can't stop it. Called as ReportPrint.print({...}). */
(function(){
  const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const money = n => "₹" + Math.round(Number(n) || 0).toLocaleString("en-IN");
  const dmy = d => { const x = d instanceof Date ? d : new Date(d); return isNaN(x) ? "" : x.toLocaleDateString("en-IN"); };

  const CSS = `
    @page{size:A4 var(--orient);margin:12mm 11mm 16mm 11mm;
      @bottom-left{content:"ThangamOS report";font:8px Inter,Arial,sans-serif;color:#64748b}
      @bottom-right{content:"Page " counter(page) " of " counter(pages);font:8px Inter,Arial,sans-serif;color:#64748b}}
    *{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}
    body{margin:0;font:10.5px/1.45 Inter,"Noto Sans Tamil","Nirmala UI",Arial,sans-serif;color:#0f172a}
    .lh{display:flex;justify-content:space-between;align-items:flex-end;gap:16px;padding-bottom:9px;border-bottom:2px solid #1e293b}
    .shop{font-size:17px;font-weight:700;letter-spacing:-.01em}
    .sub{color:#475569;margin-top:2px}
    .ttl{text-align:right;white-space:nowrap}
    .ttl h1{margin:0;font-size:13px;font-weight:700;text-transform:uppercase;letter-spacing:.05em}
    .ttl p{margin:3px 0 0;color:#475569}
    .strip{display:flex;flex-wrap:wrap;gap:6px 22px;margin:9px 0 10px;padding:7px 10px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:6px;color:#334155}
    .strip b{color:#0f172a;font-weight:600}
    table{width:100%;border-collapse:collapse}
    thead{display:table-header-group}
    tr{break-inside:avoid;page-break-inside:avoid}
    th{background:#1e293b;color:#fff;font-size:9px;font-weight:600;text-transform:uppercase;letter-spacing:.04em;padding:6px 7px;text-align:left}
    td{padding:5px 7px;border-bottom:1px solid #e2e8f0;vertical-align:top}
    .r{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
    td.empty{text-align:center;padding:18px;color:#64748b}
    tr.tot td{font-weight:700;border-top:1.5px solid #1e293b;border-bottom:1.5px solid #1e293b;background:#f1f5f9}
    .sig{display:flex;justify-content:flex-end;gap:36px;margin-top:34px;color:#475569}
    .sig div{width:150px;border-top:1px solid #94a3b8;padding-top:4px;text-align:center}
    .note{margin-top:10px;color:#64748b;font-size:9px}
  `;

  function html(o){
    const s = o.shop || {};
    const right = i => (o.moneyCols || []).includes(i) || (o.rightCols || []).includes(i);
    const cell = (c, i) => (c === "" || c == null) ? "" : ((o.moneyCols || []).includes(i) ? money(c) : esc(c));
    const th = o.head.map((h, i) => `<th class="${right(i) ? "r" : ""}">${esc(h)}</th>`).join("");
    const body = o.rows.length
      ? o.rows.map(row => `<tr>${row.map((c, i) => `<td class="${right(i) ? "r" : ""}">${cell(c, i)}</td>`).join("")}</tr>`).join("")
      : `<tr><td colspan="${o.head.length}" class="empty">No records for this period</td></tr>`;
    const tot = o.totals ? `<tr class="tot">${o.totals.map((c, i) => `<td class="${right(i) ? "r" : ""}">${cell(c, i)}</td>`).join("")}</tr>` : "";
    const contact = [s.phone ? "Ph: " + esc(s.phone) : "", s.gstin ? "GSTIN: " + esc(s.gstin) : ""].filter(Boolean).join("  ·  ");
    return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(o.title)}</title>
      <style>:root{--orient:${o.landscape ? "landscape" : "portrait"}}${CSS.replace("A4 var(--orient)", "A4 " + (o.landscape ? "landscape" : "portrait"))}</style></head><body>
      <div class="lh">
        <div><div class="shop">${esc(s.name || "ThangamOS")}</div>${s.address ? `<div class="sub">${esc(s.address)}</div>` : ""}${contact ? `<div class="sub">${contact}</div>` : ""}</div>
        <div class="ttl"><h1>${esc(o.title)}</h1><p>Generated ${esc(o.generated)}</p></div>
      </div>
      <div class="strip">
        <span>Period: <b>${esc(o.period)}</b></span>
        <span>Records: <b>${o.rows.length}</b></span>
        ${o.filter ? `<span>${esc(o.filter)}</span>` : ""}
      </div>
      <table><thead><tr>${th}</tr></thead><tbody>${body}${tot}</tbody></table>
      ${o.note ? `<p class="note">${esc(o.note)}</p>` : ""}
      <div class="sig"><div>Prepared by</div><div>Checked by</div></div>
    </body></html>`;
  }

  /* o: {title, shop:{name,address,phone,gstin}, period, filter?, generated?,
         landscape?, head:[], rows:[[]], totals?:[], moneyCols?:[], rightCols?:[], note?} */
  function print(o){
    if (Date.now() - viewAt < 3000) { viewAt = 0; return view(o); }
    return printNow(o);
  }
  function printNow(o){
    const opts = Object.assign({ generated: new Date().toLocaleString("en-IN") }, o);
    const frame = document.createElement("iframe");
    frame.setAttribute("aria-hidden", "true");
    frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden";
    document.body.appendChild(frame);
    const doc = frame.contentDocument;
    doc.open(); doc.write(html(opts)); doc.close();
    // give the browser a moment to lay out the document before printing
    setTimeout(() => {
      try { frame.contentWindow.focus(); frame.contentWindow.print(); }
      finally { setTimeout(() => frame.remove(), 500); }
    }, 150);
  }

  /* ---------- on-screen View (same data as the A4 print) ----------
     Any "View" button carries the same data attribute as its print button
     plus data-rview. Clicking it marks the next ReportPrint.print() call to
     open this window instead of the printer. View buttons are added
     automatically next to every report print button. */
  let viewAt = 0;
  const VIEW_CSS = `
    .rv-back{position:fixed;inset:0;background:rgba(15,23,42,.55);z-index:400;display:flex;align-items:center;justify-content:center;padding:16px}
    .rv-panel{background:#fff;border-radius:12px;width:min(1200px,100%);max-height:94vh;display:flex;flex-direction:column;box-shadow:0 20px 50px rgba(15,23,42,.3);font-family:Inter,"Noto Sans Tamil",Arial,sans-serif}
    .rv-head{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;padding:16px 18px 10px;border-bottom:1px solid #e2e8f0;flex-wrap:wrap}
    .rv-head h3{margin:0;font-size:16px;color:#0f172a}
    .rv-head p{margin:3px 0 0;font-size:12px;color:#64748b}
    .rv-tools{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
    .rv-tools input{height:36px;border:1px solid #cbd5e1;border-radius:8px;padding:0 10px;font-size:13px;min-width:200px}
    .rv-body{overflow:auto;padding:0 0 4px}
    .rv-table{width:100%;border-collapse:collapse;font-size:13px}
    .rv-table th{position:sticky;top:0;background:#1e293b;color:#fff;font-size:11px;font-weight:600;text-transform:uppercase;letter-spacing:.04em;padding:9px 10px;text-align:left;cursor:pointer;white-space:nowrap;user-select:none}
    .rv-table th[data-dir="asc"]::after{content:" ▲";font-size:9px}
    .rv-table th[data-dir="desc"]::after{content:" ▼";font-size:9px}
    .rv-table td{padding:8px 10px;border-bottom:1px solid #f1f5f9;vertical-align:top}
    .rv-table tbody tr:hover{background:#fafbfd}
    .rv-table .r{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
    .rv-table tr.rv-tot td{font-weight:700;background:#f1f5f9;border-top:1.5px solid #1e293b}
    .rv-empty{text-align:center;color:#64748b;padding:24px!important}
    .rv-foot{padding:8px 18px;font-size:12px;color:#64748b;border-top:1px solid #e2e8f0}
    @media (max-width:760px){
      .rv-back{padding:0}.rv-panel{max-height:100vh;height:100vh;border-radius:0}
      .rv-tools input{min-width:0;flex:1}
      .rv-table thead{display:none}
      .rv-table,.rv-table tbody{display:block}
      .rv-table tr{display:block;border:1px solid #e2e8f0;border-radius:10px;margin:8px 10px;padding:4px 12px}
      .rv-table td{display:flex;justify-content:space-between;gap:10px;border:none;padding:5px 0;text-align:right}
      .rv-table td::before{content:attr(data-label);font-size:11px;font-weight:600;text-transform:uppercase;color:#64748b;text-align:left}
    }`;
  function sortKey(v){
    if (typeof v === "number") return v;
    const t = String(v ?? "").trim();
    let m = t.match(/^(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})/);            // dd/mm/yyyy or dd-mm-yyyy
    if (m) return Number(m[3] + m[2].padStart(2, "0") + m[1].padStart(2, "0"));
    m = t.match(/^(\d{4})-(\d{2})-(\d{2})/);                              // yyyy-mm-dd
    if (m) return Number(m[1] + m[2] + m[3]);
    const n = Number(t.replace(/[₹,\s%g]/g, ""));
    return t !== "" && !isNaN(n) ? n : t.toLowerCase();
  }
  function view(o){
    const opts = Object.assign({ generated: new Date().toLocaleString("en-IN") }, o);
    if (!document.getElementById("rvCss")) {
      const st = document.createElement("style"); st.id = "rvCss"; st.textContent = VIEW_CSS; document.head.appendChild(st);
    }
    document.getElementById("rvBack")?.remove();
    const right = i => (opts.moneyCols || []).includes(i) || (opts.rightCols || []).includes(i);
    const cell = (c, i) => (c === "" || c == null) ? "" : ((opts.moneyCols || []).includes(i) ? money(c) : esc(c));
    const sumCols = (opts.totals || []).map(v => typeof v === "number");
    let rows = opts.rows.slice(), sortCol = -1, dir = "asc", query = "";
    const back = document.createElement("div");
    back.className = "rv-back"; back.id = "rvBack";
    back.innerHTML = `<div class="rv-panel" role="dialog" aria-modal="true" aria-label="${esc(opts.title)}">
      <div class="rv-head">
        <div><h3>${esc(opts.title)}</h3><p>${esc(opts.period || "")}${opts.filter ? " · " + esc(opts.filter) : ""}</p></div>
        <div class="rv-tools">
          <input type="search" id="rvSearch" placeholder="Search this report" aria-label="Search this report">
          <button class="button secondary" id="rvPrint">Print A4</button>
          <button class="button primary" id="rvClose">Close</button>
        </div>
      </div>
      <div class="rv-body"><table class="rv-table"><thead><tr>${opts.head.map((h, i) => `<th data-col="${i}" class="${right(i) ? "r" : ""}">${esc(h)}</th>`).join("")}</tr></thead><tbody id="rvRows"></tbody></table></div>
      <div class="rv-foot" id="rvFoot"></div>
    </div>`;
    document.body.appendChild(back);
    const draw = () => {
      let list = query ? rows.filter(r => r.join(" ").toLowerCase().includes(query)) : rows.slice();
      if (sortCol >= 0) list.sort((a, b) => { const x = sortKey(a[sortCol]), y = sortKey(b[sortCol]);
        const c = (typeof x === "number" && typeof y === "number") ? x - y : String(x).localeCompare(String(y)); return dir === "asc" ? c : -c; });
      const body = list.length
        ? list.map(r => `<tr>${r.map((c, i) => `<td class="${right(i) ? "r" : ""}" data-label="${esc(opts.head[i])}">${cell(c, i)}</td>`).join("")}</tr>`).join("")
        : `<tr><td colspan="${opts.head.length}" class="rv-empty">${query ? "Nothing matches your search" : "No records for this period"}</td></tr>`;
      let tot = "";
      if (opts.totals) {
        const t = opts.totals.map((v, i) => sumCols[i] ? list.reduce((s, r) => s + (Number(r[i]) || 0), 0) : v);
        tot = `<tr class="rv-tot">${t.map((c, i) => `<td class="${right(i) ? "r" : ""}" data-label="${esc(opts.head[i])}">${cell(c, i)}</td>`).join("")}</tr>`;
      }
      back.querySelector("#rvRows").innerHTML = body + tot;
      back.querySelector("#rvFoot").textContent = (query ? `Showing ${list.length} of ${rows.length} records` : `${rows.length} records`) + " · Generated " + opts.generated;
    };
    const close = () => { back.remove(); document.removeEventListener("keydown", onKey); };
    const onKey = e => { if (e.key === "Escape") close(); };
    document.addEventListener("keydown", onKey);
    back.addEventListener("click", e => { if (e.target === back) close(); });
    back.querySelector("#rvClose").onclick = close;
    back.querySelector("#rvPrint").onclick = () => printNow(o);
    back.querySelector("#rvSearch").oninput = e => { query = e.target.value.trim().toLowerCase(); draw(); };
    back.querySelectorAll("th").forEach(th => th.onclick = () => {
      const c = Number(th.dataset.col);
      dir = sortCol === c && dir === "asc" ? "desc" : "asc"; sortCol = c;
      back.querySelectorAll("th").forEach(x => x.removeAttribute("data-dir")); th.dataset.dir = dir; draw();
    });
    draw();
    back.querySelector("#rvSearch").focus();
  }

  // Print buttons that get a View button beside them.
  const PRINT_SEL = '[data-bprint],[data-print],[data-report],[data-rt="print"],[data-db="print"]';
  function addViewButtons(root){
    (root.querySelectorAll ? root : document).querySelectorAll(PRINT_SEL).forEach(btn => {
      if (btn.dataset.rview || btn.dataset.rviewAdded) return;
      btn.dataset.rviewAdded = "1";
      const v = btn.cloneNode(false);
      delete v.dataset.rviewAdded;
      v.removeAttribute("id"); v.removeAttribute("onclick");
      v.dataset.rview = "1";
      v.textContent = "View";
      v.classList.remove("primary"); if (v.classList.contains("button")) v.classList.add("secondary");
      btn.parentNode.insertBefore(v, btn);
    });
  }
  document.addEventListener("click", e => { if (e.target.closest && e.target.closest("[data-rview]")) viewAt = Date.now(); }, true);
  const startViews = () => {
    addViewButtons(document);
    new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(n => { if (n.nodeType === 1) addViewButtons(n.matches?.(PRINT_SEL) ? n.parentNode : n); }))).observe(document.body, { childList: true, subtree: true });
  };
  if (document.body) startViews(); else document.addEventListener("DOMContentLoaded", startViews);

  window.ReportPrint = { print, printNow, view, dmy, money, esc };
})();
