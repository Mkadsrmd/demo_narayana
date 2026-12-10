"use strict";
/* ThangamOS Day book: every money movement for a day (or a date range) in one list.
   Particulars | Credit (money in, வரவு) | Debit (money out, பற்று) | Balance.
   Sources:
     Sales      – bill payments, later collections, order advances; cash loans given (udhaar)
     Expenses   – Day-End cash expenses (closed days, and today's open list)
   Nothing here changes data. */
(function(){
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[c]));
  const num = v => Number(v) || 0;
  const r2 = n => Math.round((Number(n) || 0) * 100) / 100;
  const inr = n => "₹" + (Number(n) || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const g3 = n => (Number(n) || 0).toFixed(3);
  const localDay = d => { const x = new Date(d); if (isNaN(x)) return ""; return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`; };
  // Dates arrive as yyyy-mm-dd, ISO times, or Indian text like "10/12/2026, 8:56:01 am" (day first).
  const dayOf = v => {
    const s = String(v || "").trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
    const m = s.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})/);
    if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
    return localDay(s);
  };
  const timeOf = v => { const s = String(v || ""); if (!s.includes("T")) return ""; const x = new Date(s); return isNaN(x) ? "" : x.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" }); };
  const today = () => localDay(new Date());
  const shift = (d, n) => { const x = new Date(d + "T00:00:00"); x.setDate(x.getDate() + n); return localDay(x); };
  const dmy = s => { const p = String(s || "").split("-"); return p.length === 3 ? `${p[2]}-${p[1]}-${p[0]}` : s; };
  const toast = m => (window.toast ? window.toast(m) : alert(m));
  const V = { from: "", to: "", module: "" };
  const MODULES = ["Sales", "Expenses"];

  async function all(store){ try { return await dbService.getAll(store); } catch (_) { return []; } }

  /* ---------- collect entries ---------- */
  async function collect(from, to){
    const inRange = d => d && d >= from && d <= to;
    const rows = [], gold = [], openings = {};
    const add = (date, at, particulars, module, mode, credit, debit) => {
      if (!inRange(date) || (!(credit > 0) && !(debit > 0))) return;
      rows.push({ date, at: String(at || date), time: timeOf(at), particulars, module, mode: mode || "Cash", credit: r2(credit), debit: r2(debit) });
    };
    const dead = x => x && (x.deleted || /^(VOID|VOIDED|CANCELLED|DELETED)$/i.test(String(x.status || "")));

    // Sales
    for (const inv of await all("invoices")) {
      if (dead(inv)) continue;
      const who = inv.customer_name || inv.customer_phone || "Walk-in";
      const invAt = inv.finalized_at || inv.created_at || inv.date, invDay = dayOf(invAt);
      if (inv.source === "LOAN") add(invDay, invAt, `Cash loan given (udhaar) · ${who}`, "Sales", "Cash", 0, num(inv.total));
      (inv.payments || []).forEach(p => {
        const d = dayOf(p.date), sameDay = d === invDay;
        const what = inv.source === "ADVANCE" ? `Order advance · ${who}`
          : inv.source === "LOAN" ? `Loan repaid · ${who}`
          : sameDay && inv.source !== "OLD" ? `Sale bill ${inv.no || ""} · ${who}`
          : `Payment received · bill ${inv.no || ""} · ${who}`;
        add(d, p.date, what, "Sales", p.mode, num(p.amount), 0);
      });
    }
    // Day-End: expenses and opening cash
    const closings = await all("dayend_closings");
    const closedDays = new Set();
    closings.forEach(c => {
      const d = dayOf(c.date); if (!inRange(d)) return;
      closedDays.add(d);
      if (num(c.opening_float) > 0) openings[d] = num(c.opening_float);
      (c.expenses || []).forEach(e => add(d, c.closed_at || d, `Expense · ${e.note || "Cash expense"}`, "Expenses", "Cash", 0, num(e.amount)));
    });
    const t = today();
    if (inRange(t) && !closedDays.has(t)) {
      (window.BillingPages?.dayExpenses?.() || []).forEach(e => add(t, t, `Expense · ${e.note || "Cash expense"} (day not closed yet)`, "Expenses", "Cash", 0, num(e.amount)));
    }
    rows.sort((a, b) => a.date.localeCompare(b.date) || String(a.at).localeCompare(String(b.at)));
    gold.sort((a, b) => a.date.localeCompare(b.date));
    return { rows, gold, openings };
  }

  /* ---------- figures ---------- */
  function summarise(data){
    const rows = V.module ? data.rows.filter(r => r.module === V.module) : data.rows;
    const opening = V.from === V.to && !V.module ? num(data.openings[V.from]) : 0;
    let bal = opening;
    const list = rows.map(r => { bal = r2(bal + r.credit - r.debit); return { ...r, balance: bal }; });
    const credit = r2(rows.reduce((s, r) => s + r.credit, 0)), debit = r2(rows.reduce((s, r) => s + r.debit, 0));
    const modes = {};
    rows.forEach(r => { const m = modes[r.mode] || (modes[r.mode] = { in: 0, out: 0 }); m.in += r.credit; m.out += r.debit; });
    const cash = modes.Cash || { in: 0, out: 0 };
    return { list, opening, credit, debit, closing: r2(opening + credit - debit), modes, cashInHand: r2(opening + cash.in - cash.out) };
  }

  /* ---------- page ---------- */
  function inject(){
    const nav = $("mainNav");
    if (nav && !nav.querySelector('[data-page="daybook"]')) {
      const home = nav.querySelector('[data-page="home"]');
      const b = document.createElement("button"); b.className = "nav-item"; b.dataset.page = "daybook"; b.textContent = "Day book";
      if (home) home.insertAdjacentElement("afterend", b); else nav.prepend(b);
      if (document.body.dataset.module && document.body.dataset.module !== "home") b.hidden = true;
    }
    const host = $("todayPage")?.parentElement;
    if (!host || $("daybookPage")) return;
    const s = document.createElement("section");
    s.className = "page db-page"; s.id = "daybookPage";
    s.innerHTML = `<div class="page-heading"><div><p class="kicker">TODAY</p><h2>Day book</h2><p>Every rupee in and out — sales and expenses</p></div>
      <div class="heading-actions"><button class="button secondary" data-db="csv">Excel (CSV)</button><button class="button primary" data-db="print">Print A4</button></div></div>
      <div class="db-body"></div>`;
    host.appendChild(s);
    // quick link from the home page
    const heading = $("todayPage").querySelector(".heading-actions");
    if (heading && !heading.querySelector('[data-page="daybook"]')) {
      const q = document.createElement("button"); q.className = "button secondary"; q.dataset.page = "daybook"; q.textContent = "Day book";
      heading.prepend(q);
    }
  }

  async function render(){
    inject();
    if (!V.from) V.from = V.to = today();
    const box = $("daybookPage")?.querySelector(".db-body"); if (!box) return;
    const data = await collect(V.from, V.to), f = summarise(data);
    const single = V.from === V.to;
    const modeChips = Object.entries(f.modes).map(([m, v]) => `<span class="db-chip"><b>${esc(m)}</b> in ${inr(v.in)} · out ${inr(v.out)}</span>`).join("");
    const mod = m => `<option${V.module === m ? " selected" : ""}>${m}</option>`;
    const goldIn = data.gold.reduce((s, g) => s + g.inG, 0), goldOut = data.gold.reduce((s, g) => s + g.outG, 0);
    box.innerHTML = `
      <div class="db-controls workspace">
        <div class="db-nav">
          <button class="button secondary" data-db="prev" aria-label="Previous day">‹</button>
          <label><span>From</span><input type="date" id="dbFrom" value="${V.from}"></label>
          <label><span>To</span><input type="date" id="dbTo" value="${V.to}"></label>
          <button class="button secondary" data-db="next" aria-label="Next day">›</button>
        </div>
        <div class="db-quick">
          <button class="button secondary" data-db="range" data-r="today">Today</button>
          <button class="button secondary" data-db="range" data-r="yesterday">Yesterday</button>
          <button class="button secondary" data-db="range" data-r="month">This month</button>
          <label><span>Show</span><select id="dbModule"><option value="">Everything</option>${MODULES.map(mod).join("")}</select></label>
        </div>
      </div>
      <div class="db-tiles">
        <div class="db-tile"><span>${single ? "Opening cash" : "Opening"}</span><strong>${inr(f.opening)}</strong><small>${single && f.opening ? "from Day-End float" : single ? "no float entered" : "range: starts at ₹0"}</small></div>
        <div class="db-tile in"><span>Credit · money in</span><strong>${inr(f.credit)}</strong><small>வரவு</small></div>
        <div class="db-tile out"><span>Debit · money out</span><strong>${inr(f.debit)}</strong><small>பற்று</small></div>
        <div class="db-tile bal"><span>${single ? "Closing balance" : "Net for period"}</span><strong>${inr(f.closing)}</strong><small>${single ? "cash in hand " + inr(f.cashInHand) : ""}</small></div>
      </div>
      ${modeChips ? `<div class="db-chips">${modeChips}</div>` : ""}
      <div class="db-table-wrap workspace"><table class="db-table">
        <thead><tr>${single ? "" : "<th>Date</th>"}<th>Time</th><th>Particulars</th><th>Module</th><th>Mode</th><th class="r">Credit (in)</th><th class="r">Debit (out)</th><th class="r">Balance</th></tr></thead>
        <tbody>
          ${f.opening ? `<tr class="db-open">${single ? "" : "<td></td>"}<td></td><td>Opening cash (Day-End float)</td><td></td><td>Cash</td><td class="r"></td><td class="r"></td><td class="r">${inr(f.opening)}</td></tr>` : ""}
          ${f.list.length ? f.list.map(r => `<tr>${single ? "" : `<td data-label="Date">${dmy(r.date)}</td>`}<td data-label="Time">${esc(r.time)}</td><td data-label="Particulars" class="db-part">${esc(r.particulars)}</td><td data-label="Module"><span class="db-mod db-${r.module.toLowerCase()}">${esc(r.module)}</span></td><td data-label="Mode">${esc(r.mode)}</td>
            <td class="r db-cr" data-label="Credit (in)">${r.credit ? inr(r.credit) : ""}</td><td class="r db-dr" data-label="Debit (out)">${r.debit ? inr(r.debit) : ""}</td><td class="r" data-label="Balance"><b>${inr(r.balance)}</b></td></tr>`).join("")
            : `<tr><td colspan="${single ? 7 : 8}" class="db-empty">No money in or out ${single ? "on " + dmy(V.from) : "in this period"}</td></tr>`}
          ${f.list.length ? `<tr class="db-tot">${single ? "" : "<td></td>"}<td></td><td>Total</td><td></td><td></td><td class="r">${inr(f.credit)}</td><td class="r">${inr(f.debit)}</td><td class="r">${inr(f.closing)}</td></tr>` : ""}
        </tbody></table></div>
      <p class="db-note">Credit = money received (வரவு). Debit = money paid out (பற்று). Old-gold exchange and discounts are not cash, so they are not listed.</p>`;
  }

  /* ---------- Excel / A4 / View ---------- */
  async function report(){
    const data = await collect(V.from, V.to), f = summarise(data), single = V.from === V.to;
    const rows = [];
    if (f.opening) rows.push([...(single ? [] : [""]), "", "Opening cash (Day-End float)", "", "Cash", "", "", f.opening]);
    f.list.forEach(r => rows.push([...(single ? [] : [dmy(r.date)]), r.time, r.particulars, r.module, r.mode, r.credit || "", r.debit || "", r.balance]));
    const off = single ? 0 : 1;
    const st = window.Billing?.settings || {};
    return { shop: { name: st.shop, address: st.address, phone: st.phone, gstin: st.gstin },
      title: "Day Book" + (V.module ? " · " + V.module : ""), period: single ? dmy(V.from) : dmy(V.from) + " to " + dmy(V.to),
      filter: `Opening ${inr(f.opening)} · Credit ${inr(f.credit)} · Debit ${inr(f.debit)} · Closing ${inr(f.closing)}` + (single ? ` · Cash in hand ${inr(f.cashInHand)}` : ""),
      head: [...(single ? [] : ["Date"]), "Time", "Particulars", "Module", "Mode", "Credit (in)", "Debit (out)", "Balance"],
      rows, totals: [...(single ? [] : [""]), "", "Total", "", "", f.credit, f.debit, f.closing],
      moneyCols: [5 + off, 6 + off, 7 + off], landscape: true,
      note: "Credit = money received (வரவு). Debit = money paid out (பற்று)." };
  }
  async function csv(){
    const r = await report();
    const cell = v => { v = String(v ?? ""); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
    const lines = [[r.title, r.period], [r.filter], [], r.head, ...r.rows, r.totals].map(x => x.map(cell).join(","));
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" }));
    a.download = `Day_Book_${V.from}${V.from === V.to ? "" : "_to_" + V.to}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    toast("Day book exported");
  }

  /* ---------- events ---------- */
  document.addEventListener("click", e => {
    const t = e.target.closest("[data-db]"); if (!t) return;
    const a = t.dataset.db;
    if (a === "prev" || a === "next") { const n = a === "prev" ? -1 : 1; V.from = shift(V.from, n); V.to = shift(V.to, n); render(); }
    else if (a === "range") { const k = t.dataset.r; V.to = k === "yesterday" ? shift(today(), -1) : today(); V.from = k === "month" ? today().slice(0, 8) + "01" : V.to; render(); }
    else if (a === "print") report().then(r => window.ReportPrint.print(r));
    else if (a === "csv") csv();
  });
  document.addEventListener("change", e => {
    if (e.target.id === "dbFrom" || e.target.id === "dbTo") {
      V.from = $("dbFrom").value || V.from; V.to = $("dbTo").value || V.to;
      if (V.from > V.to) { const x = V.from; V.from = V.to; V.to = x; }
      render();
    } else if (e.target.id === "dbModule") { V.module = e.target.value; render(); }
  });

  const start = () => inject();
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
  window.DayBook = { render, collect, label: () => "Day book" };
})();
