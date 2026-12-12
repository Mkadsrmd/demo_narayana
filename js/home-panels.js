"use strict";
/* ThangamOS home page panels and balance reminders.
   Left  — Orders: open customer orders (overdue / due this week / ready),
           each with "Convert to bill"; held bills underneath with "Resume".
   Right — Pending: customers with a balance, with the promised date and note
           from the bill, status (overdue / due today / upcoming) and
           WhatsApp, Call, Collect and Reschedule buttons.
   Alerts — a banner when the app opens and a notification at 10:30 am.
   POS   — the balance follow-up date is pre-filled one week ahead, with
           quick buttons; it is not printed on the bill. */
(function(){
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[c]));
  const num = v => Number(v) || 0;
  const inr = n => "₹" + Math.round(Number(n) || 0).toLocaleString("en-IN");
  const localDay = d => { const x = new Date(d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`; };
  const today = () => localDay(new Date());
  const dayOf = v => { const s = String(v || "").trim(); const m = s.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})/);
    return m ? `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}` : (/^\d{4}-\d{2}-\d{2}$/.test(s) ? s : localDay(s || Date.now())); };
  const plus = n => { const d = new Date(); d.setDate(d.getDate() + n); return localDay(d); };
  const daysBetween = (a, b) => Math.round((new Date(b + "T00:00:00") - new Date(a + "T00:00:00")) / 864e5);
  const dmy = s => { const p = String(s || "").split("-"); return p.length === 3 ? `${p[2]}-${p[1]}-${p[0]}` : (s || ""); };
  const toast = m => (window.toast ? window.toast(m) : alert(m));
  const SHOW = 7;
  const go = page => window.navigateTo ? window.navigateTo(page) : (location.href = "sales.html?page=" + page);
  async function all(store){ try { return await dbService.getAll(store); } catch (_) { return []; } }

  /* ---------- layout ---------- */
  function inject(){
    const home = $("todayPage"); if (!home) return null;
    let grid = $("homePanels");
    if (!grid) {
      grid = document.createElement("div"); grid.id = "homePanels"; grid.className = "hp-grid";
      grid.innerHTML = `<article class="workspace hp-panel" id="hpOrders"></article><article class="workspace hp-panel" id="hpPending"></article>`;
      const old = home.querySelector(".bl-home-pending-card");
      if (old) { old.replaceWith(grid); grid.classList.add("bl-home-pending-card"); }
      else home.querySelector(".metric-strip")?.insertAdjacentElement("afterend", grid);
    }
    if (!$("hpAlert")) {
      const a = document.createElement("div"); a.id = "hpAlert"; a.className = "hp-alert"; a.hidden = true;
      home.querySelector(".page-heading")?.insertAdjacentElement("afterend", a);
    }
    return grid;
  }

  // 0 = advance paid against an estimate, 1 = advance paid, 2 = no advance yet
  const advRank = o => num(o.advance) > 0 ? (o.estimate_no ? 0 : 1) : 2;
  const shortId = id => { const s = String(id || ""); return /^ORD-\d{7,}$/.test(s) ? "ORD-" + s.slice(-6) : s; };
  /* ---------- data ---------- */
  async function data(){
    const cache = window.Billing?.cache || {};
    const t = today(), week = plus(7);
    const orders = (cache.orders || []).filter(o => !/^(Delivered|Cancelled)$/i.test(o.status || ""))
      .map(o => {
        const d = o.delivery_date || "";
        const state = /ready/i.test(o.status || "") ? "ready" : d && d < t ? "overdue" : d && d <= week ? "week" : "later";
        return { ...o, state, late: d && d < t ? daysBetween(d, t) : 0 };
      })
      .sort((a, b) => advRank(a) - advRank(b) || ({ overdue: 0, ready: 1, week: 2, later: 3 }[a.state] - { overdue: 0, ready: 1, week: 2, later: 3 }[b.state]) || String(a.delivery_date).localeCompare(String(b.delivery_date)));
    const held = (await all("held_bills")).sort((a, b) => String(b.held_at).localeCompare(String(a.held_at)));

    // balances by customer, joined with the open reminder (promised date + note)
    const due = new Map();
    (cache.invoices || []).forEach(i => { if (num(i.due) <= 0) return; const k = String(i.customer_phone || ""); const r = due.get(k) || { phone: k, name: i.customer_name || k, due: 0, bills: 0, oldest: "" };
      r.due += num(i.due); r.bills++; if (i.customer_name) r.name = i.customer_name; const d = dayOf(i.finalized_at || i.date); if (!r.oldest || d < r.oldest) r.oldest = d; due.set(k, r); });
    const fus = await all("payment_followups");
    const open = fus.filter(f => f.status !== "closed");
    // Close a reminder only when that customer's bills are loaded and all are paid
    // (never because the bill list hasn't loaded yet).
    const billed = new Set((cache.invoices || []).map(i => String(i.customer_phone || "")));
    for (const f of open) if (billed.has(String(f.customer_phone)) && !due.has(String(f.customer_phone))) {
      f.status = "closed"; f.updated_at = new Date().toISOString();
      f.history = [...(f.history || []), { at: f.updated_at, action: "AUTO-CLOSED", note: "Balance cleared", next_date: f.next_date }];
      try { await dbService.put("payment_followups", f); await dbService.queue("upsert", "payment_followups", f.id, null); } catch (_) {}
    }
    const pending = [...due.values()].map(r => {
      const mine = open.filter(f => String(f.customer_phone) === r.phone).sort((a, b) => String(a.next_date).localeCompare(String(b.next_date)));
      const f = mine[0] || null, d = f?.next_date || "";
      const state = !d ? "none" : d < t ? "overdue" : d === t ? "today" : "upcoming";
      const last = f ? (f.history || []).filter(h => h.note).slice(-1)[0] : null;
      return { ...r, fu: f, date: d, state, late: d && d < t ? daysBetween(d, t) : 0, note: f?.note || "", lastNote: last && last.note !== f?.note ? last.note : "", calls: f ? (f.history || []).length - 1 : 0 };
    }).sort((a, b) => ({ overdue: 0, today: 1, upcoming: 2, none: 3 }[a.state] - { overdue: 0, today: 1, upcoming: 2, none: 3 }[b.state])
      || (a.state === "overdue" ? String(a.date).localeCompare(String(b.date)) : a.state === "upcoming" ? String(a.date).localeCompare(String(b.date)) : b.due - a.due));
    return { orders, held, pending };
  }

  /* ---------- draw ---------- */
  let busy = false, again = false;
  async function render(){
    if (busy) { again = true; return; }
    busy = true;
    try {
      if (!inject() || typeof dbService === "undefined") return;
      const { orders, held, pending } = await data();
      drawOrders(orders, held); drawPending(pending); drawAlert(pending);
    } catch (e) { console.warn("home panels", e); }
    finally { busy = false; if (again) { again = false; setTimeout(render, 50); } }
  }
  const stateTag = {
    overdue: o => `<span class="hp-tag red">Overdue · ${o.late} day${o.late === 1 ? "" : "s"}</span>`,
    ready: () => `<span class="hp-tag green">Ready for delivery</span>`,
    week: () => `<span class="hp-tag amber">Due this week</span>`,
    later: () => `<span class="hp-tag grey">Booked</span>`
  };
  function drawOrders(orders, held){
    const box = $("hpOrders"); if (!box) return;
    const adv = orders.reduce((s, o) => s + num(o.advance), 0);
    box.innerHTML = `
      <div class="hp-head"><div><h3>Orders</h3><p>${orders.length ? `${orders.length} open · ${inr(adv)} advance received` : "No open orders"}</p></div>
        <button class="link-button" data-hp="go" data-page="orders">View all</button></div>
      <div class="hp-list">${orders.slice(0, SHOW).map(o => `
        <div class="hp-row">
          <div class="hp-main"><b>${esc(o.customer_name || o.customer_phone)}</b>
            <div class="hp-ref">${o.estimate_no ? `<span class="hp-tag blue">${esc(o.estimate_no)}</span>` : ""}<span class="hp-oid" title="${esc(o.id)}">Order ${esc(shortId(o.id))}</span></div>
            <small>${esc(String(o.item || "").replace(/^EST-\d+:\s*/, ""))}</small>
            <div class="hp-meta">${num(o.advance) ? `<span class="hp-paid">Advance paid ${inr(o.advance)}</span>` : `<span class="hp-tag grey">No advance</span>`}${num(o.estimate_total) > num(o.advance) && num(o.advance) ? `<span>Balance ${inr(num(o.estimate_total) - num(o.advance))}</span>` : ""}${stateTag[o.state](o)}<span>Delivery ${dmy(o.delivery_date)}</span></div></div>
          <div class="hp-act hp-act-col"><button class="button primary hp-btn" data-hp="bill" data-id="${esc(o.id)}">Convert to bill</button><button class="button secondary hp-btn" data-hp="vieworder" data-id="${esc(o.id)}">View order</button></div>
        </div>`).join("") || `<p class="hp-empty">Orders booked from Sales → Orders appear here.</p>`}
        ${orders.length > SHOW ? `<button class="link-button hp-more" data-hp="go" data-page="orders">+ ${orders.length - SHOW} more orders</button>` : ""}
      </div>
      <div class="hp-sub"><h4>Held bills</h4>${held.length ? `<span class="hp-count">${held.length}</span>` : ""}</div>
      <div class="hp-list">${held.slice(0, 5).map(h => {
        const items = (h.lines || []).length, who = h.customer?.name || h.customer?.phone || "Walk-in";
        return `<div class="hp-row slim"><div class="hp-main"><b>${esc(who)}</b><small>${items} item${items === 1 ? "" : "s"} · held ${new Date(h.held_at).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}</small></div>
          <div class="hp-act"><button class="button secondary hp-btn" data-hp="resume" data-id="${esc(h.id)}">Resume</button></div></div>`;
      }).join("") || `<p class="hp-empty">No bills on hold.</p>`}</div>`;
  }
  const pendTag = {
    overdue: p => `<span class="hp-tag red">Overdue · ${p.late} day${p.late === 1 ? "" : "s"}</span>`,
    today: () => `<span class="hp-tag amber">Due today</span>`,
    upcoming: p => `<span class="hp-tag grey">Promised ${dmy(p.date)}</span>`,
    none: () => `<span class="hp-tag grey">No date set</span>`
  };
  function drawPending(pending){
    const box = $("hpPending"); if (!box) return;
    const total = pending.reduce((s, p) => s + p.due, 0);
    const over = pending.filter(p => p.state === "overdue").length, td = pending.filter(p => p.state === "today").length;
    box.innerHTML = `
      <div class="hp-head"><div><h3>Pending</h3><p>${pending.length ? `${pending.length} customer${pending.length === 1 ? "" : "s"} · ${inr(total)} to collect${over || td ? ` · <b class="hp-hot">${td} due today, ${over} overdue</b>` : ""}` : "No pending balances"}</p></div>
        <button class="link-button" data-hp="go" data-page="paymentfollowups">View all</button></div>
      <div class="hp-list">${pending.slice(0, SHOW + 1).map(p => `
        <div class="hp-row ${p.state}">
          <div class="hp-main"><b>${esc(p.name)}</b><small>${esc(p.phone)} · ${p.bills} bill${p.bills === 1 ? "" : "s"}</small>
            <div class="hp-meta">${pendTag[p.state](p)}${p.state === "overdue" || p.state === "today" ? `<span>Promised ${dmy(p.date)}</span>` : ""}${p.calls > 0 ? `<span>${p.calls} follow-up${p.calls === 1 ? "" : "s"}</span>` : ""}</div>
            ${p.note ? `<p class="hp-note">${esc(p.note)}</p>` : ""}${p.lastNote ? `<p class="hp-note old">Earlier: ${esc(p.lastNote)}</p>` : ""}</div>
          <div class="hp-amt"><b>${inr(p.due)}</b>
            <div class="hp-icons">
              <button class="hp-ic" data-hp="wa" data-phone="${esc(p.phone)}" title="WhatsApp reminder" aria-label="WhatsApp reminder to ${esc(p.name)}">WA</button>
              <a class="hp-ic" href="tel:+91${esc(p.phone)}" title="Call" aria-label="Call ${esc(p.name)}">Call</a>
              <button class="hp-ic" data-hp="collect" data-phone="${esc(p.phone)}" title="Collect payment" aria-label="Collect payment from ${esc(p.name)}">₹</button>
              <button class="hp-ic" data-hp="resched" data-phone="${esc(p.phone)}" title="Reschedule" aria-label="Reschedule reminder for ${esc(p.name)}">Date</button>
              <button class="hp-ic" data-tp="balance" data-phone="${esc(p.phone)}" title="Print balance slip" aria-label="Print balance slip for ${esc(p.name)}">Slip</button>
            </div></div>
        </div>`).join("") || `<p class="hp-empty">Balances left on bills appear here with their promised date.</p>`}
        ${pending.length > SHOW + 1 ? `<button class="link-button hp-more" data-hp="go" data-page="paymentfollowups">+ ${pending.length - SHOW - 1} more</button>` : ""}
      </div>`;
    window.__hpPending = pending;
  }

  /* ---------- alerts: banner on open + 10:30 am ---------- */
  function drawAlert(pending){
    const a = $("hpAlert"); if (!a) return;
    const td = pending.filter(p => p.state === "today").length, over = pending.filter(p => p.state === "overdue").length;
    if (!td && !over) { a.hidden = true; return; }
    a.hidden = false;
    a.innerHTML = `<b>${td} payment${td === 1 ? "" : "s"} due today · ${over} overdue</b><span>Call or send a WhatsApp reminder from the Pending list.</span><button class="link-button" data-hp="scroll">Show</button>`;
  }
  const ALERT_KEY = "thangamos_reminder_alert_day";
  async function timedAlert(){
    const now = new Date();
    if (now.getHours() * 60 + now.getMinutes() < 10 * 60 + 30) return;
    let last = ""; try { last = localStorage.getItem(ALERT_KEY) || ""; } catch (_) {}
    if (last === today()) return;
    const { pending } = await data();
    const td = pending.filter(p => p.state === "today").length, over = pending.filter(p => p.state === "overdue").length;
    try { localStorage.setItem(ALERT_KEY, today()); } catch (_) {}
    if (!td && !over) return;
    const body = `${td} payment${td === 1 ? "" : "s"} due today, ${over} overdue.`;
    if ("Notification" in window && Notification.permission === "granted") {
      try { const n = new Notification("ThangamOS — balance reminders", { body, icon: "icon-192.png" }); n.onclick = () => { window.focus(); go("home"); }; } catch (_) { toast(body); }
    } else toast(body);
  }
  // ask once, on the first click anywhere, so the 10:30 alert can show as a notification
  document.addEventListener("click", () => { if ("Notification" in window && Notification.permission === "default") { try { Notification.requestPermission(); } catch (_) {} } }, { once: true });

  /* ---------- order details (View order) ---------- */
  const money2 = n => "₹" + (Number(n) || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const dShow = v => { if (!v) return "—"; const d = window.erpDate ? window.erpDate(v) : new Date(v); return isNaN(d) ? String(v) : d.toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }); };
  const findOrder = id => (window.Billing?.cache?.orders || []).find(o => o.id === id);
  function closeOrderView(){ $("hpOrderView")?.remove(); document.removeEventListener("keydown", escClose); }
  function escClose(e){ if (e.key === "Escape") closeOrderView(); }
  function viewOrder(id){
    const o = findOrder(id); if (!o) return toast("Order not found. It may have been billed already.");
    const C = window.Billing?.cache || {};
    const est = o.estimate_id ? (C.estimates || []).find(e => e.id === o.estimate_id) : null;
    const advBills = (C.invoices || []).filter(i => i.source === "ADVANCE" && i.order_id === o.id);
    const adv = num(o.advance), total = num(o.estimate_total || est?.totals?.pay), bal = total > adv ? total - adv : 0;
    const t = today(), d = o.delivery_date || "";
    const st = /deliver/i.test(o.status || "") ? ["green", "Delivered"] : /ready/i.test(o.status || "") ? ["green", "Ready for delivery"]
      : d && d < t ? ["red", `Overdue · ${daysBetween(d, t)} day${daysBetween(d, t) === 1 ? "" : "s"}`] : ["grey", o.status || "Booked"];
    const fw = l => window.fmtWaste ? window.fmtWaste(l) : (num(l.wg) ? num(l.wg).toFixed(3) + " g" : "—");
    const lines = (est?.lines || []).map(l => {
      const fixed = l.kind === "fixed";
      const wt = fixed ? `${num(l.q)} pc` : `<b>${num(l.w).toFixed(3)} g</b>${num(l.sw) > 0 ? `<small>Gross ${num(l.gw).toFixed(3)} · Stone ${num(l.sw).toFixed(3)}</small>` : ""}`;
      return `<tr><td>${esc(l.d)}<small>${esc(l.p && l.p !== "—" ? l.p : "")}${l.h ? " · " + esc(l.h) : ""}</small></td>
        <td class="r">${wt}</td><td class="r">${fixed ? "—" : esc(fw(l))}</td>
        <td class="r">${fixed ? money2(l.pr) + "<small>per piece</small>" : money2(l.r)}</td>
        <td class="r">${fixed ? "—" : money2(l.c)}${num(l.sp) > 0 ? `<small>Stone ${money2(l.sp)}</small>` : ""}</td>
        <td class="r"><b>${money2(l.a)}</b></td></tr>`;
    }).join("");
    const ogRows = (est?.old || []).map(x => `<tr class="og"><td>Old gold · ${esc(x.desc || "")}<small>Gross ${num(x.gross).toFixed(3)} · Less ${num(x.less).toFixed(3)}</small></td>
        <td class="r"><b>${num(x.net ?? (num(x.gross) - num(x.less))).toFixed(3)} g</b></td><td class="r">—</td><td class="r">${money2(x.rate)}</td><td class="r">—</td><td class="r">− ${money2(x.applied ?? x.calc)}</td></tr>`).join("");
    const tt = est?.totals || {};
    const box = document.createElement("div"); box.id = "hpOrderView"; box.className = "hp-ov"; box.setAttribute("role", "dialog"); box.setAttribute("aria-modal", "true"); box.setAttribute("aria-label", "Order details");
    box.innerHTML = `<div class="hp-ov-card">
      <div class="hp-ov-head"><div><small>Order</small><h3>${esc(o.id)}</h3>${o.estimate_no ? `<span class="hp-tag blue">${esc(o.estimate_no)}</span>` : ""} <span class="hp-tag ${st[0]}">${esc(st[1])}</span></div>
        <button class="hp-ov-x" data-hp="ovclose" aria-label="Close">×</button></div>
      <div class="hp-ov-grid">
        <div><span>Customer</span><b>${esc(o.customer_name || "—")}</b><small>${esc(o.customer_phone || "")}</small></div>
        <div><span>Booked on</span><b>${esc(dShow(o.created_at))}</b></div>
        <div><span>Delivery</span><b>${esc(dmy(d) || "—")}</b></div>
        <div><span>Item</span><b>${esc(String(o.item || "").replace(/^EST-\d+:\s*/, "") || "—")}</b></div>
      </div>
      ${o.note ? `<p class="hp-ov-note">${esc(o.note)}</p>` : ""}
      ${o.img ? `<img class="hp-ov-img" src="${o.img}" alt="Order photo">` : ""}
      ${est ? `<h4>Estimate ${esc(est.no)} items</h4><div class="hp-ov-tblwrap"><table class="hp-ov-tbl"><thead><tr><th>Item</th><th class="r">Net wt</th><th class="r">Wastage</th><th class="r">Rate</th><th class="r">Making</th><th class="r">Amount</th></tr></thead><tbody>${lines}${ogRows}</tbody></table></div>
        <div class="hp-ov-sum"><div><span>Items total</span><b>${money2(tt.sub)}</b></div>${num(tt.hm) ? `<div><span>Hallmark</span><b>${money2(tt.hm)}</b></div>` : ""}${num(tt.gst) ? `<div><span>GST</span><b>${money2(tt.gst)}</b></div>` : ""}${num(tt.dis) ? `<div><span>Discount</span><b>− ${money2(tt.dis)}</b></div>` : ""}${num(tt.og) ? `<div><span>Old gold credit</span><b>− ${money2(tt.og)}</b></div>` : ""}<div class="tot"><span>Estimate total</span><b>${money2(total)}</b></div></div>` : ""}
      <div class="hp-ov-money">
        <div class="paid"><span>Advance paid</span><b>${inr(adv)}</b>${advBills.map(b => `<small>${esc(b.no)} · ${esc(b.pay_mode || "Cash")} · ${esc(dShow(b.finalized_at || b.date))}</small>`).join("")}</div>
        ${total ? `<div class="bal"><span>Balance to pay</span><b>${inr(bal)}</b><small>Final bill may change with the day's rate</small></div>` : `<div><span>Balance</span><b>On billing</b><small>No estimate total for this order</small></div>`}
      </div>
      <div class="hp-ov-act">
        <button class="button primary" data-hp="ovbill" data-id="${esc(o.id)}">Convert to bill</button>
        ${!/ready|deliver/i.test(o.status || "") ? `<button class="button secondary" data-hp="ovready" data-id="${esc(o.id)}">Mark ready</button>` : ""}
        ${o.customer_phone ? `<a class="button secondary" href="tel:${esc(o.customer_phone)}">Call</a><button class="button secondary" data-hp="ovwa" data-id="${esc(o.id)}">WhatsApp</button>` : ""}
        <button class="button secondary" data-tp="order" data-id="${esc(o.id)}">Print slip</button>
        <button class="button secondary" data-hp="ovclose">Close</button>
      </div></div>`;
    closeOrderView(); document.body.appendChild(box);
    box.addEventListener("click", e => { if (e.target === box) closeOrderView(); });
    document.addEventListener("keydown", escClose);
    box.querySelector(".hp-ov-x")?.focus();
  }
  async function markReady(id){
    if (window.Access?.canWrite?.() === false) return toast("This account can't make changes (read-only).");
    const o = findOrder(id); if (!o) return;
    await dbService.saveOrder({ ...o, status: "Ready", ready_at: new Date().toISOString() });
    await window.Billing?.loadCache?.(); render(); viewOrder(id); toast("Order marked ready for delivery.");
  }
  function orderWhatsapp(id){
    const o = findOrder(id); if (!o) return;
    const shop = window.Billing?.settings?.shop || "our shop";
    const ready = /ready/i.test(o.status || "");
    const msg = `Vanakkam ${o.customer_name || ""}, ${ready ? "your order is ready for delivery" : "update on your order"} at ${shop}.` +
      ` Order ${o.id}${o.estimate_no ? " (" + o.estimate_no + ")" : ""}. Advance received: ${inr(o.advance)}.` +
      (o.delivery_date && !ready ? ` Expected delivery: ${dmy(o.delivery_date)}.` : "");
    const ph = String(o.customer_phone || "").replace(/\D/g, "").slice(-10);
    window.open(`https://wa.me/91${ph}?text=${encodeURIComponent(msg)}`, "_blank");
  }

  /* ---------- actions ---------- */
  const find = phone => (window.__hpPending || []).find(p => p.phone === phone);
  async function ensureFollowup(p){
    if (p.fu) return p.fu;
    const now = new Date().toISOString();
    const f = { id: "FU" + Date.now().toString(36), customer_phone: p.phone, customer_name: p.name, invoice_id: "", invoice_no: "", amount_due: p.due,
      next_date: today(), note: "Balance pending", status: "open", history: [{ at: now, action: "CREATED", note: "Balance pending", next_date: today() }], created_at: now, updated_at: now };
    await dbService.put("payment_followups", f); try { await dbService.queue("upsert", "payment_followups", f.id, null); } catch (_) {}
    return f;
  }
  function whatsapp(p){
    const shop = window.Billing?.settings?.shop || "our shop";
    const when = p.date ? (p.date < today() ? ` (promised on ${dmy(p.date)})` : p.date === today() ? " (promised for today)" : ` (due by ${dmy(p.date)})`) : "";
    const msg = `Dear ${p.name || "Customer"}, this is a gentle reminder from ${shop}. Your pending balance is ${inr(p.due)}${when}. Please visit or call us at your convenience. Thank you.`;
    window.open(`https://wa.me/91${p.phone}?text=${encodeURIComponent(msg)}`, "_blank");
    if (p.fu) {
      const f = p.fu, at = new Date().toISOString();
      f.history = [...(f.history || []), { at, action: "WHATSAPP", note: "", next_date: f.next_date }]; f.updated_at = at;
      dbService.put("payment_followups", f).then(() => dbService.queue("upsert", "payment_followups", f.id, null)).then(() => render()).catch(() => {});
    }
  }
  document.addEventListener("click", async e => {
    const t = e.target.closest("[data-hp]"); if (!t) return;
    const a = t.dataset.hp;
    try {
      if (a === "go") go(t.dataset.page);
      else if (a === "scroll") $("hpPending")?.scrollIntoView({ behavior: "smooth", block: "start" });
      else if (a === "bill") { if (window.Access?.canWrite?.() === false) return toast("This account can't make changes (read-only)."); window.BillingPages?.billOrder?.(t.dataset.id); }
      else if (a === "vieworder") viewOrder(t.dataset.id);
      else if (a === "ovclose") closeOrderView();
      else if (a === "ovready") markReady(t.dataset.id);
      else if (a === "ovbill") { closeOrderView(); if (window.Access?.canWrite?.() === false) return toast("This account can't make changes (read-only)."); window.BillingPages?.billOrder?.(t.dataset.id); }
      else if (a === "ovwa") orderWhatsapp(t.dataset.id);
      else if (a === "resume") { go("pos"); setTimeout(() => window.Billing?.resumeHeldById?.(t.dataset.id), 150); }
      else if (a === "wa") { const p = find(t.dataset.phone); if (p) whatsapp(p); }
      else if (a === "collect") { go("accounts"); setTimeout(() => window.BillingPages?.openAccount?.(t.dataset.phone), 200); }
      else if (a === "resched") {
        const p = find(t.dataset.phone); if (!p) return;
        if (window.Access?.canWrite?.() === false) return toast("This account can't make changes (read-only).");
        const f = await ensureFollowup(p);
        window.ThangamOS?.updateFollowup?.(f.id);
      }
    } catch (err) { console.error(err); toast("Could not complete that. Try again."); }
  });

  /* ---------- POS: promised date pre-filled + quick buttons ---------- */
  function wirePos(){
    const box = $("tosPosFollow"), date = $("tos-follow-date");
    if (!box || !date || $("hpChips")) return;
    const chips = document.createElement("div"); chips.id = "hpChips"; chips.className = "hp-chips";
    chips.innerHTML = [[3, "3 days"], [7, "1 week"], [14, "2 weeks"], [30, "1 month"]].map(([n, l]) => `<button type="button" class="hp-chip" data-hp-days="${n}">${l}</button>`).join("");
    date.closest("label")?.insertAdjacentElement("afterend", chips);
    const small = box.querySelector("small"); if (small) small.textContent = "Set when the customer will pay the balance. Shows in Pending on the home page; not printed on the bill.";
    chips.addEventListener("click", e => {
      const b = e.target.closest("[data-hp-days]"); if (!b) return;
      date.value = plus(Number(b.dataset.hpDays)); date.dataset.auto = "";
      chips.querySelectorAll(".hp-chip").forEach(x => x.classList.toggle("on", x === b));
    });
    date.addEventListener("input", () => { date.dataset.auto = ""; chips.querySelectorAll(".hp-chip").forEach(x => x.classList.remove("on")); });
    const dueEl = $("bl-due");
    const sync = () => {
      const due = Number(String(dueEl?.textContent || "0").replace(/[^\d.]/g, "")) || 0;
      box.classList.toggle("hp-has-due", due > 0);
      // Pre-fill only. The field is cleared after the bill is saved (thangamos.js), never here:
      // the balance shows ₹0 while the screen resets, before the reminder is stored.
      if (due > 0 && !date.value) { date.value = plus(7); date.dataset.auto = "1"; chips.querySelector('[data-hp-days="7"]')?.classList.add("on"); }
      if (!date.value) chips.querySelectorAll(".hp-chip").forEach(x => x.classList.remove("on"));
    };
    if (dueEl) new MutationObserver(sync).observe(dueEl, { childList: true, characterData: true, subtree: true });
    sync();
  }

  /* ---------- start ---------- */
  function start(){
    inject(); wirePos();
    setTimeout(render, 600);
    setTimeout(timedAlert, 5000);
    setInterval(() => { timedAlert(); }, 60 * 1000);
    setInterval(() => { if ($("todayPage")?.classList.contains("active")) render(); }, 5 * 60 * 1000);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
  window.HomePanels = { render };
})();
