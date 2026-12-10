"use strict";
/* ThangamOS day rates: 22K gold per gram and silver per gram.
   - Home page card with today's rate; only the owner can update it.
   - Every update is kept (store "day_rates", synced to bill_day_rates).
     The daily history shows the last rate of each day and the change
     from the previous day, with a 30-day chart and Excel / A4 / View.
   - POS item rate is filled from today's 22K rate, with quick buttons
     for 22K and silver. Each bill keeps the rate it was made at. */
(function(){
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[c]));
  const num = v => Number(v) || 0;
  const inr = n => "₹" + (Number(n) || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 });
  const localDay = d => { const x = new Date(d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`; };
  const today = () => localDay(new Date());
  const dmy = s => { const p = String(s || "").split("-"); return p.length === 3 ? `${p[2]}-${p[1]}-${p[0]}` : s; };
  const toast = m => (window.toast ? window.toast(m) : alert(m));
  const S = { list: [], loaded: false };

  /* ---------- who may update ---------- */
  function ctx(){ return window.JewelCloud?.context?.() || {}; }
  function isOwner(){ const c = ctx(); return !c.configured || c.mode === "admin" || c.role === "owner"; }

  /* ---------- data ---------- */
  async function load(){
    for (let i = 0; i < 60; i++) {
      try { if (typeof dbService !== "undefined") { S.list = await dbService.getAll("day_rates"); S.loaded = true; return; } } catch (_) {}
      await new Promise(r => setTimeout(r, 200));
    }
  }
  const byTime = (a, b) => String(a.at || "").localeCompare(String(b.at || ""));
  function current(){ return S.list.slice().sort(byTime).pop() || null; }
  // Last rate of each day, newest first, with the change from the day before.
  function daily(){
    const map = new Map();
    S.list.slice().sort(byTime).forEach(r => map.set(r.date, r));
    const days = [...map.values()].sort((a, b) => a.date.localeCompare(b.date));
    return days.map((r, i) => {
      const prev = days[i - 1];
      return { ...r, dGold: prev ? num(r.gold22) - num(prev.gold22) : null, dSilver: prev ? num(r.silver) - num(prev.silver) : null };
    }).reverse();
  }
  async function saveRate(gold22, silver){
    const c = ctx();
    const now = new Date();
    const rec = { id: "RATE-" + now.getTime().toString(36) + Math.random().toString(36).slice(2, 5), date: localDay(now), at: now.toISOString(),
      gold22: Math.round(gold22 * 100) / 100, silver: Math.round(silver * 100) / 100, by: c.role || "owner", updated_at: now.toISOString() };
    await dbService.put("day_rates", rec);
    try { await dbService.queue("upsert", "day_rates", rec.id, null); } catch (e) { console.warn("rate queue", e); }
    S.list.push(rec);
    return rec;
  }

  /* ---------- home page cards ---------- */
  const change = d => d == null ? "" : d === 0 ? `<span class="rt-same">no change</span>` : `<span class="${d > 0 ? "rt-up" : "rt-down"}">${d > 0 ? "▲ +" : "▼ −"}${inr(Math.abs(d))}</span>`;
  function injectHome(){
    const home = $("todayPage");
    if (!home || $("rtCard")) return;
    const strip = home.querySelector(".metric-strip");
    const card = document.createElement("article");
    card.className = "workspace bl-card rt-card"; card.id = "rtCard";
    const hist = document.createElement("article");
    hist.className = "workspace bl-card rt-hist"; hist.id = "rtHist";
    home.insertBefore(card, strip || home.children[1] || null);
    const pending = home.querySelector(".bl-home-pending-card");
    home.insertBefore(hist, pending ? pending.nextSibling : null);
  }
  function renderHome(){
    injectHome();
    const card = $("rtCard"), hist = $("rtHist");
    if (!card) return;
    const cur = current(), days = daily(), d0 = days[0];
    const stale = !cur || cur.date !== today();
    card.innerHTML = `
      <div class="rt-head">
        <div><h3 class="bl-card-title">Today's rate</h3>
          <p class="rt-sub">${cur ? (stale ? `<span class="rt-warn">Rate not updated today</span> · showing ${dmy(cur.date)}` : `Updated ${new Date(cur.at).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })} by ${esc(cur.by || "owner")}`) : `<span class="rt-warn">No rate entered yet</span>`}</p></div>
        ${isOwner() ? `<button class="button primary" data-rt="edit">Update rate</button>` : `<span class="rt-sub">Only the owner can change the rate</span>`}
      </div>
      <div class="rt-tiles">
        <div class="rt-tile gold"><span>Gold 22K / g</span><strong>${cur ? inr(cur.gold22) : "—"}</strong>${d0 && cur && d0.date === cur.date ? change(d0.dGold) : ""}</div>
        <div class="rt-tile silver"><span>Silver / g</span><strong>${cur ? inr(cur.silver) : "—"}</strong>${d0 && cur && d0.date === cur.date ? change(d0.dSilver) : ""}</div>
      </div>`;
    if (!hist) return;
    const last30 = days.slice(0, 30);
    hist.innerHTML = `
      <div class="rt-head"><h3 class="bl-card-title">Rate history</h3>
        <div class="rt-btns"><button class="button secondary" data-rt="csv">Excel (CSV)</button><button class="button secondary" data-rt="print">Print A4</button></div></div>
      ${chart(last30.slice().reverse())}
      <div class="rt-table-wrap"><table class="rt-table">
        <thead><tr><th>Date</th><th class="r">Gold 22K / g</th><th class="r">Change</th><th class="r">Silver / g</th><th class="r">Change</th></tr></thead>
        <tbody>${last30.length ? last30.map(r => `<tr><td data-label="Date">${dmy(r.date)}</td><td class="r" data-label="Gold 22K / g">${inr(r.gold22)}</td><td class="r" data-label="Change">${change(r.dGold) || "—"}</td><td class="r" data-label="Silver / g">${inr(r.silver)}</td><td class="r" data-label="Change">${change(r.dSilver) || "—"}</td></tr>`).join("")
          : `<tr><td colspan="5" class="rt-empty">Rates you enter each day appear here</td></tr>`}</tbody>
      </table></div>`;
    window.dispatchEvent(new Event("dayrates-changed"));
  }
  // Simple line chart of the 22K rate (oldest → newest).
  function chart(days){
    if (days.length < 2) return "";
    const W = 640, H = 140, P = 28, vals = days.map(d => num(d.gold22));
    const min = Math.min(...vals), max = Math.max(...vals), span = max - min || 1;
    const x = i => P + i * (W - 2 * P) / (days.length - 1), y = v => H - P - (v - min) * (H - 2 * P) / span;
    const pts = vals.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
    return `<svg class="rt-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Gold 22K rate, last ${days.length} days, from ${inr(vals[0])} to ${inr(vals[vals.length - 1])}">
      <line x1="${P}" y1="${H - P}" x2="${W - P}" y2="${H - P}" stroke="#e2e8f0"/>
      <polyline points="${pts}" fill="none" stroke="#f59e0b" stroke-width="2.5" stroke-linejoin="round"/>
      ${vals.map((v, i) => `<circle cx="${x(i).toFixed(1)}" cy="${y(v).toFixed(1)}" r="3" fill="#f59e0b"><title>${dmy(days[i].date)}: ${inr(v)}</title></circle>`).join("")}
      <text x="${P}" y="14" font-size="11" fill="#64748b">High ${inr(max)} · Low ${inr(min)}</text>
      <text x="${P}" y="${H - 8}" font-size="11" fill="#64748b">${dmy(days[0].date)}</text>
      <text x="${W - P}" y="${H - 8}" font-size="11" fill="#64748b" text-anchor="end">${dmy(days[days.length - 1].date)}</text>
    </svg>`;
  }

  /* ---------- update form ---------- */
  function openEdit(){
    if (!isOwner()) return toast("Only the owner can change the rate.");
    if (window.Access?.canWrite?.() === false) return toast("This account can't make changes (read-only).");
    let m = $("rtModal");
    if (!m) {
      m = document.createElement("div"); m.className = "modal-backdrop"; m.id = "rtModal";
      m.innerHTML = `<div class="modal rt-modal" role="dialog" aria-modal="true" aria-labelledby="rtModalTitle">
        <div class="modal-heading"><h2 id="rtModalTitle">Update today's rate</h2><button data-rt="close" aria-label="Close">×</button></div>
        <div class="rt-form">
          <label><span>Gold 22K per gram (₹)</span><input id="rtGold" type="number" step="0.01" min="0" inputmode="decimal"></label>
          <label><span>Silver per gram (₹)</span><input id="rtSilver" type="number" step="0.01" min="0" inputmode="decimal"></label>
          <p class="rt-sub" id="rtPrev"></p>
        </div>
        <div class="modal-actions"><button class="button secondary" data-rt="close">Cancel</button><button class="button primary" data-rt="save">Save rate</button></div></div>`;
      document.body.appendChild(m);
      m.addEventListener("click", e => { if (e.target === m) m.classList.remove("open"); });
    }
    const cur = current();
    $("rtGold").value = cur ? cur.gold22 : ""; $("rtSilver").value = cur ? cur.silver : "";
    $("rtPrev").textContent = cur ? `Last saved ${dmy(cur.date)}: gold ${inr(cur.gold22)} / g, silver ${inr(cur.silver)} / g` : "";
    m.classList.add("open"); $("rtGold").focus(); $("rtGold").select();
  }
  async function save(){
    const g = num($("rtGold").value), s = num($("rtSilver").value);
    if (!(g > 0)) return toast("Enter the 22K gold rate per gram");
    if (!(s > 0)) return toast("Enter the silver rate per gram");
    const cur = current();
    if (cur && (g > cur.gold22 * 1.25 || g < cur.gold22 * 0.75) && !confirm(`Gold rate ${inr(g)} is very different from the last rate ${inr(cur.gold22)}. Save anyway?`)) return;
    await saveRate(g, s);
    $("rtModal").classList.remove("open");
    toast("Today's rate saved");
    renderHome(); fillPosRate(true);
  }

  /* ---------- reports (Excel / A4 / View) ---------- */
  function report(){
    const rows = daily().map(r => [dmy(r.date), num(r.gold22), r.dGold == null ? "" : r.dGold, num(r.silver), r.dSilver == null ? "" : r.dSilver]);
    return { title: "Daily Rate History", period: rows.length ? `${rows[rows.length - 1][0]} to ${rows[0][0]}` : "No rates yet",
      head: ["Date", "Gold 22K / g", "Change", "Silver / g", "Change"], rows, rightCols: [1, 2, 3, 4] };
  }
  function printReport(){
    const st = window.Billing?.settings || {};
    const r = report();
    r.rows = r.rows.map(x => [x[0], inr(x[1]), x[2] === "" ? "—" : (x[2] > 0 ? "+" : x[2] < 0 ? "−" : "") + inr(Math.abs(x[2])), inr(x[3]), x[4] === "" ? "—" : (x[4] > 0 ? "+" : x[4] < 0 ? "−" : "") + inr(Math.abs(x[4]))]);
    window.ReportPrint.print(Object.assign({ shop: { name: st.shop, address: st.address, phone: st.phone, gstin: st.gstin }, note: "Last rate entered on each day. Change is from the previous day with a rate." }, r));
  }
  function csv(){
    const r = report();
    const cell = v => { v = String(v ?? ""); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["﻿" + [r.head, ...r.rows].map(x => x.map(cell).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" }));
    a.download = "Daily_Rate_History_" + today() + ".csv"; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    toast("Rate history exported");
  }

  /* ---------- POS: fill item rate from today's rate ---------- */
  function fillPosRate(force){
    const cur = current(), inp = $("bl-irate");
    if (!inp) return;
    let chips = $("rtChips");
    if (!chips && inp.parentNode) {
      chips = document.createElement("div"); chips.id = "rtChips"; chips.className = "rt-chips";
      (inp.closest("label") || inp).insertAdjacentElement("afterend", chips);
    }
    if (chips) chips.innerHTML = cur ? `<button type="button" class="rt-chip" data-rt="use22">22K ${inr(cur.gold22)}</button><button type="button" class="rt-chip" data-rt="useSilver">Silver ${inr(cur.silver)}</button>` : "";
    if (cur && (force || !inp.value)) inp.value = cur.gold22;
  }

  /* ---------- events ---------- */
  document.addEventListener("click", e => {
    const t = e.target.closest("[data-rt]"); if (!t) return;
    const a = t.dataset.rt, cur = current();
    if (a === "edit") openEdit();
    else if (a === "save") save().catch(err => { console.error(err); toast("Could not save the rate. Try again."); });
    else if (a === "close") $("rtModal")?.classList.remove("open");
    else if (a === "print") printReport();
    else if (a === "csv") csv();
    else if (a === "use22" && cur) { $("bl-irate").value = cur.gold22; $("bl-irate").dispatchEvent(new Event("input", { bubbles: true })); }
    else if (a === "useSilver" && cur) { $("bl-irate").value = cur.silver; $("bl-irate").dispatchEvent(new Event("input", { bubbles: true })); }
  });
  // POS clears the item fields after each line; refill the rate when the next item is started.
  document.addEventListener("focusin", e => { if (e.target && (e.target.id === "bl-idesc" || e.target.id === "bl-iwt")) fillPosRate(false); });
  window.addEventListener("jewelcloud-context", () => { if (S.loaded) renderHome(); });

  async function refresh(){ await load(); renderHome(); fillPosRate(false); }
  window.DayRates = {
    refresh, current,
    // rates printed on each bill
    forBill: () => { const c = current(); return c ? { gold22: c.gold22, silver: c.silver, date: c.date } : null; }
  };
  const start = () => refresh().catch(e => console.warn("day rates", e));
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
