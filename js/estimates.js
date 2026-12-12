"use strict";
/* Estimates inside POS (features from the JewelEstimate app), then order and bill.

   POS item row gains:
     - By weight / Fixed rate (quantity × piece rate)
     - Gold / Silver switch: sets the rate from today's 22K or silver rate
     - Wastage % kept in sync with wastage grams (both ways)
   Flow:
     1. Fill POS as usual → "Save as estimate" → running number EST-0001…
     2. Estimates page → "Book order" → Orders & Advance opens filled in; the
        order keeps the estimate number.
     3. "Convert to bill" (estimate, order or home Orders panel) → POS opens
        with the estimate's items, advance deducted; the bill records the
        estimate and order numbers. Estimate status: Estimate → Ordered → Billed.
   Estimates are stored in the same format as a POS bill, so nothing changes
   on the way to the bill. Cancelled estimates keep their number. */
(function(){
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[c]));
  const num = v => Number(v) || 0;
  const r2 = n => Math.round((Number(n) || 0) * 100) / 100;
  const money = n => "₹" + (Number(n) || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const toast = m => (window.toast ? window.toast(m) : alert(m));
  const C = () => window.Billing?.cache || {};
  const go = p => window.navigateTo && window.navigateTo(p);
  const localDay = d => { const x = window.erpDate ? window.erpDate(d) : new Date(d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`; };
  const today = () => localDay(new Date());
  const dmy = s => { const p = String(s || "").split("-"); return p.length === 3 ? `${p[2]}-${p[1]}-${p[0]}` : s; };
  const canWrite = () => window.Access?.canWrite?.() !== false;

  /* =====================================================================
     1. POS item row: By weight / Fixed rate, Gold / Silver, wastage %
     ===================================================================== */
  let mode = "weight", metal = "gold", lastWaste = "g";
  function rates(){ const c = window.DayRates?.current?.(); return { gold: num(c?.gold22), silver: num(c?.silver) }; }
  function setMetal(m, keepRate){
    metal = m;
    document.querySelectorAll("#estMetal [data-metal]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.metal === m)));
    if ($("bl-ihasstone")) setTimeout(stoneUI, 0);
    const pur = $("bl-ipurity"); if (pur) pur.value = m === "silver" ? "Silver" : (pur.value === "Silver" ? "22K" : pur.value);
    const r = rates()[m], ir = $("bl-irate");
    if (ir && r > 0 && !keepRate) { ir.value = r; ir.dispatchEvent(new Event("input", { bubbles: true })); }
  }
  function setMode(m){
    mode = m;
    document.querySelectorAll("#estMode [data-imode]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.imode === m)));
    document.querySelectorAll(".est-wt-only").forEach(el => el.hidden = m !== "weight");
    document.querySelectorAll(".est-fx-only").forEach(el => el.hidden = m !== "fixed");
    if ($("bl-ihasstone")) stoneUI();
  }
  const fieldOf = id => $(id)?.closest("label");
  const stoneOn = () => metal === "gold" && mode === "weight" && !!$("bl-ihasstone")?.checked;
  // wastage is worked on the metal only (gross − stone), as in the estimate app
  const metalWt = () => Math.max(0, num($("bl-iwt")?.value) - (stoneOn() ? num($("bl-istwt")?.value) : 0));
  function stoneHint(){
    const lab = fieldOf("bl-iwt"); if (!lab) return;
    const t = lab.firstChild; const on = stoneOn();
    if (t && t.nodeType === 3) t.textContent = on ? "Gross wt (g)" : "Net wt (g)";
    let h = $("bl-istnet");
    if (on) { if (!h) { h = document.createElement("small"); h.id = "bl-istnet"; h.className = "est-stone-net"; lab.appendChild(h); } h.textContent = num($("bl-iwt")?.value) > 0 ? `Metal ${metalWt().toFixed(3)} g` : ""; }
    else if (h) h.remove();
  }
  function stoneUI(){
    const on = stoneOn();
    document.querySelectorAll(".est-stone").forEach(el => el.hidden = !on);
    document.querySelectorAll(".est-gold-only").forEach(el => { if (!el.classList.contains("est-stone")) el.hidden = !(metal === "gold" && mode === "weight"); });
    stoneHint(); syncWaste("wt");
  }
  function clearStone(){
    const c = $("bl-ihasstone"); if (c) c.checked = false;
    ["bl-istwt", "bl-istprice"].forEach(id => { const el = $(id); if (el) el.value = ""; });
    stoneUI();
  }
  function syncWaste(src){
    const wt = metalWt(), g = $("bl-iwastage"), p = $("bl-iwastpct"); if (!g || !p) return;
    if (src === "pct") { lastWaste = "pct"; g.value = wt > 0 && p.value !== "" ? (wt * num(p.value) / 100).toFixed(3) : (p.value === "" ? "0" : g.value); }
    else if (src === "g") { lastWaste = "g"; p.value = wt > 0 && num(g.value) > 0 ? (num(g.value) / wt * 100).toFixed(2) : ""; }
    else if (src === "wt") { if (lastWaste === "pct" && p.value !== "") g.value = (wt * num(p.value) / 100).toFixed(3); else if (num(g.value) > 0 && wt > 0) p.value = (num(g.value) / wt * 100).toFixed(2); }
  }
  function wirePos(){
    const grid = $("bl-idesc")?.closest(".bl-item-grid");
    if (!grid || $("estMode")) return;
    // switches above the item fields
    const bar = document.createElement("div"); bar.className = "est-bar";
    bar.innerHTML = `<div class="est-seg" id="estMode" role="group" aria-label="Item type"><button type="button" data-imode="weight" aria-pressed="true">By weight</button><button type="button" data-imode="fixed" aria-pressed="false">Fixed rate</button></div>
      <div class="est-seg" id="estMetal" role="group" aria-label="Metal"><button type="button" data-metal="gold" aria-pressed="true">Gold</button><button type="button" data-metal="silver" aria-pressed="false">Silver</button></div>`;
    grid.parentNode.insertBefore(bar, grid);
    // weight-only fields
    ["bl-iwt", "bl-irate", "bl-icharge", "bl-iwastage"].forEach(id => fieldOf(id)?.classList.add("est-wt-only"));
    // wastage % next to wastage g
    const wl = fieldOf("bl-iwastage");
    if (wl) {
      const pl = document.createElement("label"); pl.className = "est-wt-only"; pl.innerHTML = `Wastage %<input id="bl-iwastpct" type="number" step=".01" placeholder="0.00">`;
      wl.insertAdjacentElement("afterend", pl);
    }
    // fixed-rate fields
    const dl = fieldOf("bl-iwt");
    if (dl) {
      const q = document.createElement("label"); q.className = "est-fx-only"; q.hidden = true; q.innerHTML = `Qty<input id="bl-iqty" type="number" step="1" min="1" value="1">`;
      const p = document.createElement("label"); p.className = "est-fx-only"; p.hidden = true; p.innerHTML = `Piece rate ₹<input id="bl-ipcs" type="number" step=".01" placeholder="0.00">`;
      dl.insertAdjacentElement("beforebegin", q); q.insertAdjacentElement("afterend", p);
    }
    bar.addEventListener("click", e => {
      const m = e.target.closest("[data-imode]"); if (m) setMode(m.dataset.imode);
      const t = e.target.closest("[data-metal]"); if (t) setMetal(t.dataset.metal);
    });
    $("bl-iwastpct")?.addEventListener("input", () => syncWaste("pct"));
    $("bl-iwastage")?.addEventListener("input", () => syncWaste("g"));
    $("bl-iwt")?.addEventListener("input", () => syncWaste("wt"));
    // stone (gold only): tick "Has stone" → weight becomes gross, stone weight + price appear
    const rl = fieldOf("bl-irate");
    if (rl && !$("bl-ihasstone")) {
      const ck = document.createElement("label"); ck.className = "est-wt-only est-gold-only est-stone-ck";
      ck.innerHTML = `<span><input id="bl-ihasstone" type="checkbox"> Has stone</span>`;
      const sw = document.createElement("label"); sw.className = "est-wt-only est-gold-only est-stone"; sw.hidden = true;
      sw.innerHTML = `Stone wt (g)<input id="bl-istwt" type="number" step=".001" min="0" placeholder="0.000">`;
      const sp = document.createElement("label"); sp.className = "est-wt-only est-gold-only est-stone"; sp.hidden = true;
      sp.innerHTML = `Stone price ₹<input id="bl-istprice" type="number" step=".01" min="0" placeholder="0.00">`;
      const anchor = fieldOf("bl-iwastpct") || fieldOf("bl-iwastage") || rl;
      anchor.insertAdjacentElement("afterend", ck); ck.insertAdjacentElement("afterend", sw); sw.insertAdjacentElement("afterend", sp);
      $("bl-ihasstone").addEventListener("change", stoneUI);
      $("bl-istwt").addEventListener("input", () => { syncWaste("wt"); stoneHint(); });
      $("bl-iwt")?.addEventListener("input", stoneHint);
    }
    // estimate number beside "Save as estimate"
    const sb = [...document.querySelectorAll("button")].find(b => /saveEstimate\(\)/.test(b.getAttribute("onclick") || ""));
    // estimate number is given automatically on save (no box to fill)
    if (sb && sb.dataset.est !== "save") { sb.removeAttribute("onclick"); sb.dataset.est = "save"; }
    wirePurity();
    // one step from POS: save the estimate and go straight to the advance order
    if (sb && !$("estBookBtn")) {
      const bb = document.createElement("button"); bb.id = "estBookBtn"; bb.type = "button";
      bb.className = "button secondary est-book"; bb.dataset.est = "savebook"; bb.textContent = "Save estimate & take advance";
      sb.insertAdjacentElement("afterend", bb);
    }
    refreshNo();
  }
  // after a bill / reset, go back to By weight + Gold
  function resetRow(){
    const pur = $("bl-ipurity"); if (pur) pur.value = "22K";
    const cb = document.querySelector(".bl-pur-custom"); if (cb) cb.hidden = true;
    setMode("weight"); setMetal("gold", !!$("bl-irate")?.value); refreshNo();   // refill today's rate if the box was cleared
  }

  /* custom purity: "Custom…" opens a box; the rate is left for staff to type */
  const PUR_KEY = "thangamos_custom_purity";
  function wirePurity(){
    const sel = $("bl-ipurity"), box = document.querySelector(".bl-pur-custom"), inp = $("bl-ipurity-custom");
    if (!sel || !box || !inp || sel.dataset.wired) return; sel.dataset.wired = "1";
    let saved = []; try { saved = JSON.parse(localStorage.getItem(PUR_KEY) || "[]"); } catch (_) {}
    const addOpt = v => { if (!v || [...sel.options].some(o => o.value === v)) return; const o = new Option(v, v); sel.insertBefore(o, sel.querySelector('option[value="__custom"]')); };
    saved.forEach(addOpt);
    sel.addEventListener("change", () => {
      const on = sel.value === "__custom"; box.hidden = !on;
      if (on) { inp.value = ""; const r = $("bl-irate"); if (r) r.value = ""; setTimeout(() => inp.focus(), 30); }
      else if (!["22K", "Silver", "__custom"].includes(sel.value) && !saved.includes(sel.value)) { /* 24K/18K/—: rate stays as typed */ }
      else if (sel.value === "22K" || sel.value === "Silver") setMetal(sel.value === "Silver" ? "silver" : "gold", false);
    });
    inp.addEventListener("change", () => {
      const v = inp.value.trim(); if (!v) return;
      if (!saved.includes(v)) { saved = [v, ...saved].slice(0, 12); try { localStorage.setItem(PUR_KEY, JSON.stringify(saved)); } catch (_) {} }
      addOpt(v);
    });
    document.addEventListener("thangamos:item-added", () => { if (sel.value === "__custom") { const v = inp.value.trim(); if (v) { addOpt(v); sel.value = v; } box.hidden = true; } });
  }

  /* =====================================================================
     2. Estimates: numbers, save, list, order, bill
     ===================================================================== */
  let current = null;                 // estimate loaded into POS (re-saving updates it)
  let pending = null;                 // estimate being booked as an order
  const seqOf = e => { const m = String(e?.no || "").match(/^EST-(\d+)$/); return m ? Number(m[1]) : 0; };
  const nextSeq = () => Math.max(0, ...(C().estimates || []).map(seqOf)) + 1;
  const fmtNo = n => "EST-" + String(n).padStart(4, "0");
  function refreshNo(){ const i = $("estNo"); if (!i) return; i.value = current ? seqOf(current) || "" : nextSeq(); }
  const all = () => (C().estimates || []).slice();
  const byId = id => all().find(e => e.id === id);
  const summary = e => { const L = e.lines || []; return L.length ? (L[0].d || "Item") + (L.length > 1 ? ` +${L.length - 1}` : "") : "—"; };
  const totalOf = e => num(e.totals?.pay);

  async function saveFromPos(book){
    if (!canWrite()) return toast("This account can't make changes (read-only).");
    const snap = window.Billing.snapshot();
    if (!snap.lines.length) return toast("Add items before saving an estimate.");
    if (!String(snap.customer?.phone || "").trim() && !String(snap.customer?.name || "").trim()) return toast("Enter the customer's mobile or name for the estimate.");
    // automatic number: an edited estimate keeps its own; a new one gets the next free number
    try { await window.Billing.loadCache(); } catch (_) {}
    let seq = current && seqOf(current) ? seqOf(current) : nextSeq();
    while (all().some(e => seqOf(e) === seq && (!current || e.id !== current.id))) seq++;
    const now = new Date().toISOString();
    const est = { ...(current || {}), id: current?.id || "EST-" + Date.now(), no: fmtNo(seq), seq,
      date: current?.date || now, customer_phone: snap.customer.phone || "", customer_name: snap.customer.name || "", customer_place: snap.customer.place || "",
      customer: snap.customer, lines: snap.lines, old: snap.old, gst: snap.gst, gst_rate: snap.gst_rate, totals: snap.totals, day_rates: snap.day_rates || null,
      status: current?.status && current.status !== "CANCELLED" ? current.status : "ESTIMATE", updated_at: now };
    await dbService.saveEstimate(est);
    await window.Billing.loadCache();
    const wasEdit = !!current;
    current = null; window.Billing.setEstimateRef?.(null);
    window.Billing.resetBill(); resetRow();
    render();
    if (book === true) { bookOrder(est.id); return est; }
    toast(`${wasEdit ? "Updated" : "Saved"} ${est.no} · ${money(totalOf(est))}${num(est.totals?.hm) > 0 ? ` incl. hallmark ${money(est.totals.hm)}` : ""}. To take an advance: Estimates → Book order.`);
    return est;
  }

  /* load an estimate into POS (also used for an order booked from it) */
  function loadIntoPos(id, opt = {}){
    const e = byId(id); if (!e) return false;
    if (!opt.orderId) window.Billing.resetBill();
    window.Billing.loadSnapshot({ customer: e.customer || { phone: e.customer_phone, name: e.customer_name, place: e.customer_place },
      lines: e.lines || [], old: e.old || [], gst: !!e.gst, gst_rate: e.gst_rate, totals: { dis: num(e.totals?.dis), hm: num(e.totals?.hm), rec: 0 }, pay_mode: "Cash", payments: [] });
    window.Billing.setEstimateRef?.({ id: e.id, no: e.no });
    if (opt.orderId) window.Billing.setEditingOrder(opt.orderId, opt.advance || 0);
    if ((e.old || []).length && $("bl-ogBody")?.classList.contains("bl-hidden")) window.Billing.toggleExchange?.();
    current = opt.edit ? e : null;
    if (!opt.orderId) go("pos");
    setTimeout(refreshNo, 50);
    return true;
  }
  function openInPos(id){
    const e = byId(id); if (!e) return;
    if (e.status === "BILLED") { loadIntoPos(id); window.Billing.setEstimateRef?.(null); current = null; refreshNo(); return toast(`${e.no} is already billed. Its items are loaded as a new estimate.`); }
    loadIntoPos(id, { edit: true });
    toast(`${e.no} opened. Change it and press "Save as estimate" to update, or Finalize to bill it.`);
  }
  function convert(id){
    const e = byId(id); if (!e) return;
    if (!canWrite()) return toast("This account can't make changes (read-only).");
    if (e.status === "BILLED") return toast(`${e.no} is already billed (${e.invoice_no || "bill saved"}).`);
    const o = e.order_id && (C().orders || []).find(x => x.id === e.order_id && !/^(Delivered|Cancelled)$/i.test(x.status || ""));
    if (o) return window.BillingPages.billOrder(o.id);       // brings items + advance
    loadIntoPos(id);
    toast(`${e.no} loaded into POS. Enter the payment and Finalize.`);
  }
  function bookOrder(id){
    const e = byId(id); if (!e) return;
    if (!canWrite()) return toast("This account can't make changes (read-only).");
    if (e.status === "BILLED") return toast(`${e.no} is already billed.`);
    if (e.order_id && (C().orders || []).some(x => x.id === e.order_id && !/^(Delivered|Cancelled)$/i.test(x.status || ""))) return toast(`${e.no} already has an order. Use Convert to bill on delivery.`);
    if (!e.customer_phone) return toast(`${e.no} has no mobile number. Open it in POS, add the mobile and save.`);
    pending = { id: e.id, no: e.no, customer_phone: e.customer_phone, total: totalOf(e) };
    go("orders");
    setTimeout(() => {
      const set = (k, v) => { const el = $(k); if (el) { el.value = v; el.dispatchEvent(new Event("input", { bubbles: true })); } };
      set("bl-ord-phone", e.customer_phone); set("bl-ord-name", e.customer_name || "");
      set("bl-ord-item", `${e.no}: ${summary(e)}`);
      set("bl-ord-note", `From estimate ${e.no} · estimate total ${money(totalOf(e))}${num(e.totals?.hm) > 0 ? ` (incl. hallmark ${money(e.totals.hm)})` : ""}`);
      $("bl-ord-advance")?.focus();
      toast(`Booking an order for ${e.no}. Enter the advance and delivery date, then save the order.`);
    }, 150);
  }
  async function markOrdered(id, orderId){
    const e = byId(id); if (!e) return;
    await dbService.saveEstimate({ ...e, status: "ORDERED", order_id: orderId, ordered_at: new Date().toISOString() });
    pending = null; await window.Billing.loadCache(); render();
  }
  async function cancel(id){
    const e = byId(id); if (!e || e.status === "BILLED") return;
    if (!canWrite()) return toast("This account can't make changes (read-only).");
    if (!confirm(`Cancel ${e.no}? It stays in the list as Cancelled and its number is not reused.`)) return;
    await dbService.saveEstimate({ ...e, status: "CANCELLED", cancelled_at: new Date().toISOString() });
    await window.Billing.loadCache(); render(); toast(`${e.no} cancelled.`);
  }
  // a bill was saved: mark its estimate billed (directly, or through its order)
  window.addEventListener("thangamos:invoice-finalized", async ev => {
    const inv = ev.detail || {};
    let id = inv.estimate_id;
    if (!id && inv.order_id) id = (C().orders || []).find(o => o.id === inv.order_id)?.estimate_id;
    current = null; resetRow();
    if (!id) return;
    const e = byId(id); if (!e) return;
    await dbService.saveEstimate({ ...e, status: "BILLED", invoice_no: inv.no || "", billed_at: new Date().toISOString() });
    await window.Billing.loadCache(); render();
  });

  /* ---------- Estimates page ---------- */
  const F = { q: "", range: "all", status: "" };
  const TAG = { ESTIMATE: ["Estimate", "grey"], ORDERED: ["Ordered", "amber"], BILLED: ["Billed", "green"], CANCELLED: ["Cancelled", "red"] };
  function render(){
    const page = $("estimatesPage"); if (!page) return;
    let wrap = $("estList");
    if (!wrap) {
      const head = page.querySelector(".page-heading p"); if (head) head.textContent = "Save an estimate from POS, book it as an advance order, then convert it to a bill.";
      page.querySelector(".table-card")?.remove();
      wrap = document.createElement("div"); wrap.id = "estList"; page.appendChild(wrap);
    }
    const t = today(), mon = t.slice(0, 7);
    const list = all().filter(e => {
      const d = localDay(e.date), q = F.q.toLowerCase();
      if (F.range === "today" && d !== t) return false;
      if (F.range === "month" && !d.startsWith(mon)) return false;
      if (F.status ? (e.status || "ESTIMATE") !== F.status : e.status === "CANCELLED") return false;
      return !q || `${e.no} ${e.customer_name} ${e.customer_phone} ${summary(e)}`.toLowerCase().includes(q);
    }).sort((a, b) => seqOf(b) - seqOf(a) || String(b.date).localeCompare(String(a.date)));
    const counts = s => all().filter(e => (e.status || "ESTIMATE") === s).length;
    const chip = (k, v, label) => `<button class="est-chip${F[k] === v ? " on" : ""}" data-est="filter" data-k="${k}" data-v="${v}">${label}</button>`;
    wrap.innerHTML = `
      <div class="est-tools workspace">
        <input type="search" id="estSearch" placeholder="Search number, name, mobile or item" value="${esc(F.q)}" aria-label="Search estimates">
        <div class="est-chips">${chip("range", "today", "Today")}${chip("range", "month", "This month")}${chip("range", "all", "All")}</div>
        <div class="est-chips">${chip("status", "", "Open + done")}${chip("status", "ESTIMATE", `Estimate ${counts("ESTIMATE")}`)}${chip("status", "ORDERED", `Ordered ${counts("ORDERED")}`)}${chip("status", "BILLED", `Billed ${counts("BILLED")}`)}${chip("status", "CANCELLED", "Cancelled")}</div>
        <button class="button primary" data-est="new">+ New estimate in POS</button>
      </div>
      <div class="table-card"><div class="table-scroll"><table><thead><tr><th>Estimate</th><th>Customer</th><th>Items</th><th class="bl-r">Amount</th><th>Status</th><th></th></tr></thead><tbody>
      ${list.length ? list.map(e => {
        const [tl, tc] = TAG[e.status || "ESTIMATE"] || TAG.ESTIMATE, st = e.status || "ESTIMATE";
        const order = e.order_id ? (C().orders || []).find(o => o.id === e.order_id) : null;
        return `<tr>
          <td data-label="Estimate"><b>${esc(e.no || e.id)}</b><br><small>${dmy(localDay(e.date))}</small></td>
          <td data-label="Customer">${esc(e.customer_name || "—")}<br><small>${esc(e.customer_phone || "")}</small></td>
          <td data-label="Items">${esc(summary(e))}</td>
          <td class="bl-r" data-label="Amount"><b>${money(totalOf(e))}</b>${order && num(order.advance) ? `<br><small>Advance ${money(order.advance)}</small>` : ""}</td>
          <td data-label="Status"><span class="est-tag ${tc}">${tl}</span>${e.invoice_no ? `<br><small>${esc(e.invoice_no)}</small>` : ""}</td>
          <td class="bl-r est-acts">
            ${st !== "CANCELLED" ? `<button class="bl-btn-sm" data-est="open" data-id="${esc(e.id)}">${st === "BILLED" ? "Copy to POS" : "Open in POS"}</button>` : ""}
            ${st === "ESTIMATE" ? `<button class="bl-btn-sm" data-est="order" data-id="${esc(e.id)}">Book order</button>` : ""}
            ${st === "ESTIMATE" || st === "ORDERED" ? `<button class="bl-btn-sm est-main" data-est="bill" data-id="${esc(e.id)}">Convert to bill</button>` : ""}
            ${st === "ESTIMATE" ? `<button class="bl-btn-sm est-cancel" data-est="cancel" data-id="${esc(e.id)}" aria-label="Cancel ${esc(e.no)}">Cancel</button>` : ""}
          </td></tr>`;
      }).join("") : `<tr><td colspan="6" class="bl-empty">${all().length ? "No estimates match." : "Fill POS and press “Save as estimate” — it appears here."}</td></tr>`}
      </tbody></table></div></div>`;
  }

  /* ---------- events ---------- */
  document.addEventListener("click", e => {
    const t = e.target.closest("[data-est]"); if (!t) return;
    const a = t.dataset.est, id = t.dataset.id;
    if (a === "save") saveFromPos().catch(err => { console.error(err); toast("Could not save the estimate. Try again."); });
    else if (a === "savebook") {
      if (!String(window.Billing.snapshot().customer?.phone || "").trim()) toast("Enter the customer's mobile number to book an order with advance.");
      else saveFromPos(true).catch(err => { console.error(err); toast("Could not save the estimate. Try again."); });
    }
    else if (a === "open") openInPos(id);
    else if (a === "order") bookOrder(id);
    else if (a === "bill") convert(id);
    else if (a === "cancel") cancel(id);
    else if (a === "new") { current = null; window.Billing.setEstimateRef?.(null); window.Billing.resetBill(); resetRow(); go("pos"); }
    else if (a === "filter") { F[t.dataset.k] = t.dataset.v; render(); }
  });
  document.addEventListener("input", e => { if (e.target.id === "estSearch") { F.q = e.target.value; const pos = e.target.selectionStart; render(); const s = $("estSearch"); s.focus(); try { s.setSelectionRange(pos, pos); } catch (_) {} } });
  window.addEventListener("dayrates-changed", () => { const ir = $("bl-irate"); if (ir && !ir.value) setMetal(metal); });

  const start = () => { wirePos(); render(); };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
  window.Estimates = { render, saveFromPos, loadIntoPos, markOrdered, pendingOrder: () => pending, openInPos, convert, bookOrder, nextNo: () => fmtNo(nextSeq()) };
  window.PosEstimate = { mode: () => mode, metal: () => metal, setMode, setMetal, clearStone,
    stone: () => ({ on: stoneOn(), wt: num($("bl-istwt")?.value), price: num($("bl-istprice")?.value) }) };
})();
