/* ThangamOS — 3-inch / 2-inch thermal slips.
   Slips: Order & advance receipt · Balance statement · Payment receipt.
   Settings → "Thermal printer" decides how to print (USB/Windows printer through the browser,
   or RawBT on Android for Bluetooth), the paper width, and every line that is printed or left out.
   The same slip is drawn for the preview, the browser print and the RawBT (ESC/POS) text. */
(function () {
  "use strict";
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const num = v => Number(v) || 0;
  const amt = n => num(n).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const g3 = n => num(n).toFixed(3) + " g";
  const pad = n => String(n).padStart(2, "0");
  const dmy = s => { const p = String(s || "").slice(0, 10).split("-"); return p.length === 3 ? `${p[2]}-${p[1]}-${p[0]}` : (s || ""); };
  const toDate = v => { if (!v) return null; const d = window.erpDate ? window.erpDate(v) : new Date(v); return d && !isNaN(d) ? d : null; };
  const dt = v => { const d = toDate(v); if (!d) return ""; let h = d.getHours(); const ap = h >= 12 ? "pm" : "am"; h = h % 12 || 12; return `${pad(d.getDate())}-${pad(d.getMonth() + 1)}-${d.getFullYear()} ${h}:${pad(d.getMinutes())} ${ap}`; };
  const dOnly = v => { const d = toDate(v); return d ? `${pad(d.getDate())}-${pad(d.getMonth() + 1)}-${d.getFullYear()}` : ""; };
  const toast = m => (window.toast ? window.toast(m) : alert(m));
  const shortOrd = id => { const s = String(id || ""); return /^ORD-\d{7,}$/.test(s) ? "ORD-" + s.slice(-6) : s; };
  const shortAdv = id => { const s = String(id || ""); return /^ADV-\d{7,}$/.test(s) ? "ADV-" + s.slice(-9) : s; };
  const KEY = "thangamos_thermal_v1";

  /* ---------- settings (this device) ---------- */
  const DEF = {
    method: "browser", paper: "80", copies: 1,
    head: { shop: true, address: true, phone: true, gstin: false, extra: "" },
    order: { auto: "ask", estNo: true, datetime: true, mobile: true, place: false, items: "full", purity: true, huid: false,
      gross: true, stone: true, wastage: true, rate: true, making: true, amount: true, hallmark: true, gst: true, oldgold: true, discount: true,
      esttotal: true, advance: true, advMode: true, balance: true, delivery: true, note: true,
      footer: "Final amount as per gold rate on delivery day. Please bring this slip.", sign: true, thanks: "Thank you · Visit again" },
    bal: { place: true, bills: true, billItems: true, billSplit: true, payments: true, promise: true, promiseNote: true, orders: true,
      footer: "Kindly clear the balance at the earliest.", phoneLine: true, thanks: "Thank you" },
    pay: { auto: "ask", applied: true, balanceAfter: true, promise: true, footer: "", sign: false, thanks: "Thank you" }
  };
  const merge = (a0, b) => { const a = JSON.parse(JSON.stringify(a0)), o = { ...a }; for (const k in b || {}) o[k] = (a[k] && typeof a[k] === "object" && !Array.isArray(a[k])) ? { ...a[k], ...(b[k] || {}) } : b[k]; return o; };
  let cfg = (() => { try { return merge(DEF, JSON.parse(localStorage.getItem(KEY) || "{}")); } catch (_) { return merge(DEF, {}); } })();
  const saveCfg = () => { try { localStorage.setItem(KEY, JSON.stringify(cfg)); } catch (_) {} };

  /* ---------- slip model ---------- */
  // rows: {k:"c"|"l"|"lr"|"hr"|"inv"|"sp"|"sm"|"sign", t, l, r, b, big}
  function header(rows, title) {
    const s = window.Billing?.settings || {}, H = cfg.head;
    if (H.shop) rows.push({ k: "c", t: (s.shop || "Your Shop Name").toUpperCase(), b: 1, big: 1 });
    if (H.address && s.address) rows.push({ k: "c", t: s.address, sm: 1 });
    if (H.phone && s.phone) rows.push({ k: "c", t: "Ph: " + s.phone, sm: 1 });
    if (H.gstin && s.gstin) rows.push({ k: "c", t: "GSTIN: " + s.gstin, sm: 1 });
    if (H.extra) rows.push({ k: "c", t: H.extra, sm: 1 });
    rows.push({ k: "hr" }, { k: "inv", t: title });
  }
  const C = () => window.Billing?.cache || {};
  function custOf(phone) {
    const c = (C().customers || []).find(x => x.phone === phone) || {};
    const inv = (C().invoices || []).find(x => x.customer_phone === phone) || {};
    return { phone, name: c.name || inv.customer_name || "", place: c.place || "" };
  }
  const wastePct = l => num(l.w) > 0 && num(l.wg) > 0 ? +(num(l.wg) / num(l.w) * 100).toFixed(2) : 0;
  function itemRows(rows, lines, O) {
    (lines || []).forEach((l, i) => {
      const name = `${i + 1}. ${l.d || "Item"}${O.purity && l.p && l.p !== "—" ? ` (${l.p})` : ""}`;
      if (O.items === "short") {
        const wt = l.kind === "fixed" ? `${num(l.q)} pc` : g3(l.w);
        rows.push({ k: "lr", l: `${name}  ${wt}`, r: amt(l.a) });
        return;
      }
      rows.push({ k: "l", t: name, b: 1 });
      if (O.huid && l.h) rows.push({ k: "lr", l: "HUID", r: l.h });
      if (l.kind === "fixed") {
        rows.push({ k: "lr", l: "Qty x rate", r: `${num(l.q)} x ${amt(l.pr)}` });
      } else {
        if (O.gross && num(l.sw) > 0) rows.push({ k: "lr", l: "Gross wt", r: g3(l.gw) });
        if (O.stone && (num(l.sw) > 0 || num(l.sp) > 0)) rows.push({ k: "lr", l: "Stone wt", r: g3(l.sw) });
        rows.push({ k: "lr", l: "Net wt", r: g3(l.w) });
        if (O.wastage && num(l.wg) > 0) {
          const m = (window.Billing?.settings?.wasteShow) || "g", p = window.wastePct ? window.wastePct(l) : wastePct(l);
          if (m === "pct") rows.push({ k: "lr", l: "Wastage", r: p + "%" });
          else if (m === "g") rows.push({ k: "lr", l: "Wastage", r: g3(l.wg) });
          else rows.push({ k: "lr", l: `Wastage ${p}%`, r: g3(l.wg) });
        }
        if (O.rate && num(l.r)) rows.push({ k: "lr", l: "Rate / g", r: amt(l.r) });
        if (O.making && num(l.c)) rows.push({ k: "lr", l: "Making", r: amt(l.c) });
        if (O.stone && num(l.sp) > 0) rows.push({ k: "lr", l: "Stone price", r: amt(l.sp) });
      }
      if (O.amount) rows.push({ k: "lr", l: "Amount", r: amt(l.a), b: 1 });
      if (i < lines.length - 1) rows.push({ k: "sp" });
    });
  }

  function orderDoc(o) {
    const O = cfg.order, rows = [];
    const est = o.estimate_id ? (C().estimates || []).find(e => e.id === o.estimate_id) : null;
    const advBills = (C().invoices || []).filter(i => i.source === "ADVANCE" && i.order_id === o.id);
    const t = est?.totals || {}, adv = num(o.advance), total = num(o.estimate_total || t.pay);
    header(rows, "ORDER RECEIPT");
    rows.push({ k: "lr", l: "Order", r: shortOrd(o.id), b: 1 });
    if (O.estNo && o.estimate_no) rows.push({ k: "lr", l: "Estimate", r: o.estimate_no });
    if (O.datetime) rows.push({ k: "lr", l: "Date", r: dt(o.created_at) });
    rows.push({ k: "hr" }, { k: "l", t: o.customer_name || "", b: 1 });
    const cu = custOf(o.customer_phone);
    if (O.mobile || (O.place && cu.place)) rows.push({ k: "l", t: [O.mobile ? o.customer_phone : "", O.place ? cu.place : ""].filter(Boolean).join(" · ") });
    rows.push({ k: "hr" });
    if (est && est.lines?.length) {
      itemRows(rows, est.lines, O);
      rows.push({ k: "hr" });
      const sub = num(t.sub);
      if (num(t.hm) || num(t.gst) || num(t.og) || num(t.dis)) rows.push({ k: "lr", l: "Items total", r: amt(sub) });
      if (O.hallmark && num(t.hm)) rows.push({ k: "lr", l: "Hallmark", r: amt(t.hm) });
      if (O.discount && num(t.dis)) rows.push({ k: "lr", l: "Discount", r: "- " + amt(t.dis) });
      if (O.gst && num(t.gst)) rows.push({ k: "lr", l: `GST ${num(t.rate) || num(est.gst_rate)}%`, r: amt(t.gst) });
      if (O.oldgold && num(t.og)) {
        const net = (est.old || []).reduce((s, x) => s + num(x.net ?? (num(x.gross) - num(x.less))), 0);
        rows.push({ k: "lr", l: `Old gold (${net.toFixed(3)} g)`, r: "- " + amt(t.og) });
      }
      if (O.esttotal) rows.push({ k: "lr", l: "Estimate total", r: amt(total), b: 1 });
    } else {
      rows.push({ k: "l", t: String(o.item || "").replace(/^EST-\d+:\s*/, ""), b: 1 });
      rows.push({ k: "sm", t: "Weight and amount on the day of billing." });
    }
    rows.push({ k: "hr" });
    if (O.advance) {
      rows.push({ k: "lr", l: "ADVANCE PAID", r: amt(adv), b: 1, big: 1 });
      if (O.advMode && advBills.length) advBills.forEach(b => rows.push({ k: "sm", t: `${b.pay_mode || "Cash"} · ${shortAdv(b.no || b.id)}` }));
    }
    if (O.balance && total > 0) rows.push({ k: "lr", l: "BALANCE", r: amt(Math.max(0, total - adv)), b: 1, big: 1 });
    if (O.delivery || (O.note && o.note)) rows.push({ k: "hr" });
    if (O.delivery && o.delivery_date) rows.push({ k: "lr", l: "Delivery", r: dmy(o.delivery_date), b: 1 });
    if (O.note && o.note) rows.push({ k: "l", t: "Note: " + o.note });
    footer(rows, O.footer, O.sign, O.thanks);
    return rows;
  }

  async function balanceDoc(phone) {
    const B = cfg.bal, rows = [], cu = custOf(phone);
    const invs = (C().invoices || []).filter(i => i.customer_phone === phone && i.source !== "ADVANCE" && num(i.due) > 0)
      .sort((a, b) => (toDate(a.finalized_at || a.date) || 0) - (toDate(b.finalized_at || b.date) || 0));
    let fu = []; try { fu = (await dbService.getAll("payment_followups")).filter(f => f.customer_phone === phone && f.status !== "closed" && f.status !== "done"); } catch (_) {}
    const orders = (C().orders || []).filter(o => o.customer_phone === phone && !/deliver/i.test(o.status || ""));
    header(rows, "BALANCE STATEMENT");
    rows.push({ k: "lr", l: "Date", r: dt(new Date()) }, { k: "hr" }, { k: "l", t: cu.name, b: 1 });
    rows.push({ k: "l", t: [phone, B.place ? cu.place : ""].filter(Boolean).join(" · ") }, { k: "hr" });
    const total = invs.reduce((s, i) => s + num(i.due), 0);
    if (B.bills) {
      if (!invs.length) rows.push({ k: "l", t: "No pending bills." });
      invs.forEach((i, n) => {
        rows.push({ k: "l", t: "Bill " + (i.no || i.id), b: 1 });
        const items = B.billItems ? (i.lines || []).map(l => l.d).filter(Boolean).join(", ") : "";
        rows.push({ k: "sm", t: [dOnly(i.finalized_at || i.date), items].filter(Boolean).join(" · ") });
        if (B.billSplit) { rows.push({ k: "lr", l: "Bill amount", r: amt(i.total) }, { k: "lr", l: "Paid", r: amt(i.paid) }); }
        rows.push({ k: "lr", l: "Balance", r: amt(i.due), b: 1 });
        if (n < invs.length - 1) rows.push({ k: "sp" });
      });
      rows.push({ k: "hr" });
    }
    if (B.payments) {
      const pays = invs.flatMap(i => (i.payments || []).map(p => ({ ...p, no: i.no }))).sort((a, b) => (toDate(a.date) || 0) - (toDate(b.date) || 0));
      rows.push({ k: "l", t: "Payments received", b: 1 });
      if (!pays.length) rows.push({ k: "sm", t: "None yet" });
      pays.forEach(p => rows.push({ k: "lr", l: `${dOnly(p.date)} ${p.mode || ""}`, r: amt(p.amount) }));
      rows.push({ k: "hr" });
    }
    rows.push({ k: "lr", l: "TOTAL PENDING", r: amt(total), b: 1, big: 1 });
    const f = fu.sort((a, b) => String(a.next_date).localeCompare(String(b.next_date)))[0];
    if (B.promise && f?.next_date) rows.push({ k: "lr", l: "Promised date", r: dmy(f.next_date) });
    if (B.promiseNote && f?.note && f.note !== "Balance pending") rows.push({ k: "sm", t: "Note: " + f.note });
    if (B.orders) {
      rows.push({ k: "hr" }, { k: "l", t: "Open orders", b: 1 });
      if (!orders.length) rows.push({ k: "sm", t: "None" });
      orders.forEach(o => { rows.push({ k: "lr", l: `${shortOrd(o.id)}${o.estimate_no ? " · " + o.estimate_no : ""}`, r: "Adv " + amt(o.advance) }); rows.push({ k: "sm", t: `${String(o.item || "").replace(/^EST-\d+:\s*/, "")} · Delivery ${dmy(o.delivery_date)}` }); });
    }
    const s = window.Billing?.settings || {};
    footer(rows, [B.footer, B.phoneLine && s.phone ? "For queries call " + s.phone + "." : ""].filter(Boolean).join(" "), false, B.thanks);
    return { rows, total, count: invs.length };
  }

  function paymentDoc(p) {
    const Y = cfg.pay, rows = [], cu = custOf(p.phone);
    const since = (toDate(p.at) || new Date()).getTime() - 120000;
    const invs = (C().invoices || []).filter(i => i.customer_phone === p.phone && i.source !== "ADVANCE");
    const applied = invs.flatMap(i => (i.payments || []).filter(x => (toDate(x.date) || 0) >= since).map(x => ({ no: i.no || i.id, amount: x.amount })));
    const left = invs.reduce((s, i) => s + num(i.due), 0);
    header(rows, "PAYMENT RECEIPT");
    rows.push({ k: "lr", l: "Date", r: dt(p.at || new Date()) }, { k: "hr" }, { k: "l", t: cu.name, b: 1 }, { k: "l", t: p.phone }, { k: "hr" });
    rows.push({ k: "lr", l: "RECEIVED", r: amt(p.amt), b: 1, big: 1 }, { k: "lr", l: "Mode", r: p.mode || "Cash" });
    if (Y.applied && applied.length) { rows.push({ k: "hr" }, { k: "l", t: "Adjusted against", b: 1 }); applied.forEach(a => rows.push({ k: "lr", l: a.no, r: amt(a.amount) })); }
    if (Y.balanceAfter) rows.push({ k: "hr" }, { k: "lr", l: "BALANCE NOW", r: amt(left), b: 1, big: 1 });
    if (Y.promise && left > 0) {
      const f = (window.__hpPending || []).find(x => x.phone === p.phone);
      if (f?.date) rows.push({ k: "lr", l: "Next promised date", r: dmy(f.date) });
    }
    footer(rows, Y.footer, Y.sign, Y.thanks);
    return rows;
  }
  function footer(rows, text, sign, thanks) {
    if (text) rows.push({ k: "hr" }, { k: "sm", t: text });
    if (sign) rows.push({ k: "sp" }, { k: "sp" }, { k: "sign", l: "Customer sign", r: "For " + ((window.Billing?.settings?.shop || "Shop").split(/\s+/).map(w => w[0]).join("").toUpperCase()) });
    if (thanks) rows.push({ k: "sp" }, { k: "c", t: thanks, sm: 1 });
  }

  /* ---------- render: HTML (preview + browser print) ---------- */
  const W = () => (cfg.paper === "58" ? 48 : 72);   // printable width in mm
  function html(rows) {
    return rows.map(r => {
      const cls = `${r.b ? " b" : ""}${r.big ? " big" : ""}${r.sm ? " sm" : ""}`;
      if (r.k === "hr") return `<div class="hr"></div>`;
      if (r.k === "sp") return `<div class="sp"></div>`;
      if (r.k === "inv") return `<div class="c b inv">${esc(r.t)}</div>`;
      if (r.k === "c") return `<div class="c${cls}">${esc(r.t)}</div>`;
      if (r.k === "sm") return `<div class="sm">${esc(r.t)}</div>`;
      if (r.k === "lr" || r.k === "sign") return `<div class="r${cls}${r.k === "sign" ? " sm" : ""}"><span>${esc(r.l)}</span><span>${esc(r.r)}</span></div>`;
      return `<div class="${cls.trim()}">${esc(r.t)}</div>`;
    }).join("");
  }
  const SLIP_CSS = w => `.tslip{width:${w}mm;font-family:"Consolas","Courier New",monospace;font-size:${cfg.paper === "58" ? 11 : 12}px;line-height:1.45;color:#000;background:#fff}
    .tslip .c{text-align:center}.tslip .b{font-weight:700}.tslip .big{font-size:1.2em}.tslip .sm{font-size:.92em}
    .tslip .hr{border-top:1px dashed #000;margin:5px 0}.tslip .sp{height:6px}
    .tslip .r{display:flex;justify-content:space-between;gap:6px}.tslip .r span:last-child{text-align:right;white-space:nowrap}
    .tslip .inv{background:#000;color:#fff;padding:1px 0;-webkit-print-color-adjust:exact;print-color-adjust:exact}`;
  function printHTML(rows, title) {
    const w = W(), f = document.createElement("iframe");
    f.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden";
    document.body.appendChild(f);
    const copies = Math.max(1, Math.min(3, num(cfg.copies) || 1));
    const one = `<div class="tslip">${html(rows)}</div>`;
    f.contentDocument.open();
    f.contentDocument.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>
      @page{size:${cfg.paper === "58" ? 58 : 80}mm auto;margin:0}html,body{margin:0;padding:0;background:#fff}
      body{padding:2mm ${cfg.paper === "58" ? 5 : 4}mm 6mm}${SLIP_CSS(w)}.cut{page-break-after:always;height:8mm}</style></head>
      <body>${Array.from({ length: copies }, () => one).join('<div class="cut"></div>')}</body></html>`);
    f.contentDocument.close();
    setTimeout(() => { try { f.contentWindow.focus(); f.contentWindow.print(); } catch (e) { console.error(e); toast("Could not open printing."); } setTimeout(() => f.remove(), 60000); }, 250);
  }

  /* ---------- render: ESC/POS text for RawBT ---------- */
  const ESC = "\x1b", GS = "\x1d";
  const ascii = s => String(s ?? "").replace(/₹/g, "Rs.").replace(/[·•]/g, "-").replace(/[–—]/g, "-").replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/×/g, "x");
  function wrap(t, n) { const out = []; let line = ""; for (const w of ascii(t).split(/\s+/)) { if (!w) continue; if ((line + " " + w).trim().length > n) { if (line) out.push(line); line = w.length > n ? w.slice(0, n) : w; } else line = (line + " " + w).trim(); } if (line) out.push(line); return out.length ? out : [""]; }
  function escpos(rows) {
    const n = cfg.paper === "58" ? 32 : 48;
    let s = ESC + "@" + ESC + "t" + "\x00";
    const center = on => ESC + "a" + (on ? "\x01" : "\x00"), bold = on => ESC + "E" + (on ? "\x01" : "\x00"), tall = on => GS + "!" + (on ? "\x01" : "\x00");
    for (const r of rows) {
      if (r.k === "hr") { s += "-".repeat(n) + "\n"; continue; }
      if (r.k === "sp") { s += "\n"; continue; }
      if (r.k === "inv") { s += center(1) + GS + "B\x01" + bold(1) + ` ${ascii(r.t)} ` + bold(0) + GS + "B\x00" + "\n" + center(0); continue; }
      if (r.k === "c") { s += center(1) + bold(r.b) + tall(r.big) + wrap(r.t, n).join("\n") + "\n" + tall(0) + bold(0) + center(0); continue; }
      if (r.k === "lr" || r.k === "sign") {
        const R = ascii(r.r), L = wrap(r.l, Math.max(8, n - R.length - 1));
        const last = L.pop(); s += bold(r.b) + tall(r.big);
        L.forEach(x => { s += x + "\n"; });
        s += last + " ".repeat(Math.max(1, n - last.length - R.length)) + R + "\n" + tall(0) + bold(0);
        continue;
      }
      s += bold(r.b) + wrap(r.t, n).join("\n") + "\n" + bold(0);
    }
    return s + "\n\n\n" + GS + "V" + "\x42\x00";
  }
  function b64(str) { const bytes = new TextEncoder().encode(str); let bin = ""; for (let i = 0; i < bytes.length; i += 8192) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192)); return btoa(bin); }
  function sendRawBT(rows) {
    const copies = Math.max(1, Math.min(3, num(cfg.copies) || 1));
    const data = Array.from({ length: copies }, () => escpos(rows)).join("");
    const url = "intent:base64," + b64(data) + "#Intent;scheme=rawbt;package=ru.a402d.rawbtprinter;end;";
    if (!/android/i.test(navigator.userAgent)) toast("RawBT works on Android phones and tablets. On this computer, choose \"USB / Windows printer\" in Thermal printer settings.");
    location.href = url;
  }

  /* ---------- print entry points ---------- */
  function out(rows, title) { if (cfg.method === "rawbt") sendRawBT(rows); else printHTML(rows, title); }
  function printOrder(id) {
    const o = (C().orders || []).find(x => x.id === id); if (!o) return toast("Order not found.");
    out(orderDoc(o), "Order " + shortOrd(o.id));
  }
  async function printBalance(phone) {
    if (!phone) return toast("Customer not found.");
    const d = await balanceDoc(phone);
    if (!d.count && !confirm("This customer has no pending balance. Print the statement anyway?")) return;
    out(d.rows, "Balance " + phone);
  }
  function printPayment(p) { out(paymentDoc(p), "Payment receipt"); }

  /* ---------- automatic prompts ---------- */
  document.addEventListener("thangamos:order-saved", e => {
    const o = e.detail?.order; if (!o) return;
    const a = cfg.order.auto; if (a === "never") return;
    setTimeout(() => { if (a === "always" || confirm("Order booked. Print the order slip?")) printOrder(o.id); }, 400);
  });
  document.addEventListener("thangamos:account-payment", e => {
    const p = e.detail; if (!p) return;
    const a = cfg.pay.auto; if (a === "never") return;
    setTimeout(() => { if (a === "always" || confirm("Payment saved. Print a receipt slip?")) printPayment(p); }, 400);
  });

  /* ---------- settings window with live preview ---------- */
  const SAMPLE = () => {
    const today = new Date(), iso = today.toISOString(), r = 7174;
    const lines = [{ d: "Baby bangles pair", p: "22K", h: "HUFQYZ7", w: 9.6, r, c: 900, wg: 0.864, wv: 6198.34, a: 75968.74 },
      { d: "Baby chain", p: "22K", h: "HUFR2S0", w: 4, r, c: 400, wg: 0.32, wv: 2295.68, a: 31391.68 }];
    return {
      order: { id: "ORD-1796561130025", customer_name: "Rajesh Pandi", customer_phone: "9524417730", item: "Baby bangles + chain", advance: 20000,
        delivery_date: new Date(Date.now() + 4 * 864e5).toISOString().slice(0, 10), note: "Naming ceremony", created_at: iso, estimate_no: "EST-0003", estimate_id: "__sample" },
      est: { id: "__sample", no: "EST-0003", lines, old: [], gst_rate: 0, totals: { sub: 107360.42, hm: 90, dis: 0, gst: 0, og: 0, pay: 107450.42 } },
      adv: { source: "ADVANCE", order_id: "ORD-1796561130025", no: "ADV-1796559037944", pay_mode: "UPI" },
      inv: { id: "INV-S", no: "INV-2026-731414", customer_phone: "9443907765", customer_name: "Jeyanthi Raj", source: "POS", total: 86806, paid: 50000, due: 36806,
        finalized_at: new Date(Date.now() - 15 * 864e5).toISOString(), lines: [{ d: "Chain + dollar" }], payments: [{ date: new Date(Date.now() - 15 * 864e5).toISOString(), amount: 50000, mode: "UPI" }] }
    };
  };
  async function previewRows(kind) {
    const S = SAMPLE(), real = C();
    const useReal = kind === "order" ? (real.orders || []).find(o => o.estimate_id && !/deliver/i.test(o.status || "")) : null;
    if (kind === "order") {
      if (useReal) return orderDoc(useReal);
      const keep = window.Billing.cache; window.Billing.cache = { ...real, estimates: [S.est], invoices: [S.adv], orders: [S.order] };
      try { return orderDoc(S.order); } finally { window.Billing.cache = keep; }
    }
    if (kind === "bal") {
      const p = (window.__hpPending || [])[0]?.phone;
      if (p) return (await balanceDoc(p)).rows;
      const keep = window.Billing.cache; window.Billing.cache = { ...real, invoices: [S.inv], orders: [], customers: [{ phone: "9443907765", name: "Jeyanthi Raj", place: "Abiramam" }] };
      try { return (await balanceDoc("9443907765")).rows; } finally { window.Billing.cache = keep; }
    }
    const keep = window.Billing.cache; const inv = { ...S.inv, paid: 60000, due: 26806, payments: [...S.inv.payments, { date: new Date().toISOString(), amount: 10000, mode: "Cash" }] };
    window.Billing.cache = { ...real, invoices: [inv], customers: [{ phone: "9443907765", name: "Jeyanthi Raj" }] };
    try { return paymentDoc({ phone: "9443907765", amt: 10000, mode: "Cash", at: new Date().toISOString() }); } finally { window.Billing.cache = keep; }
  }
  const CK = (path, label) => { const [g, k] = path.split("."); return `<label class="tp-ck"><input type="checkbox" data-c="${path}" ${cfg[g][k] ? "checked" : ""}> ${esc(label)}</label>`; };
  const TX = (path, label, ph) => { const [g, k] = path.split("."); return `<label class="tp-tx"><span>${esc(label)}</span><input data-t="${path}" value="${esc(cfg[g][k])}" placeholder="${esc(ph || "")}"></label>`; };
  const SEL = (path, label, opts) => { const [g, k] = path.includes(".") ? path.split(".") : [null, path]; const v = g ? cfg[g][k] : cfg[k];
    return `<label class="tp-tx"><span>${esc(label)}</span><select data-s="${path}">${opts.map(([val, t]) => `<option value="${val}" ${String(v) === String(val) ? "selected" : ""}>${esc(t)}</option>`).join("")}</select></label>`; };
  function openSettings() {
    closeSettings();
    const box = document.createElement("div"); box.id = "tpModal"; box.className = "tp-ov"; box.setAttribute("role", "dialog"); box.setAttribute("aria-modal", "true"); box.setAttribute("aria-label", "Thermal printer settings");
    box.innerHTML = `<div class="tp-card">
      <div class="tp-head"><div><small>SETTINGS · THIS COMPUTER</small><h3>Thermal printer slips</h3></div><button class="tp-x" data-tp="close" aria-label="Close">×</button></div>
      <div class="tp-body">
        <div class="tp-opts">
          <fieldset><legend>Printer</legend>
            ${SEL("method", "How to print", [["browser", "USB / Windows printer (print window)"], ["rawbt", "RawBT app – Android Bluetooth"]])}
            ${SEL("paper", "Paper width", [["80", "3 inch – 80 mm"], ["58", "2 inch – 58 mm"]])}
            ${SEL("copies", "Copies", [["1", "1"], ["2", "2"], ["3", "3"]])}
            <p class="tp-help">Wastage shows as set in Settings → Bill display (grams, % or both).</p>
            <p class="tp-help" id="tpMethodHelp"></p>
          </fieldset>
          <fieldset><legend>Top of every slip</legend>
            ${CK("head.shop", "Shop name")}${CK("head.address", "Address")}${CK("head.phone", "Phone")}${CK("head.gstin", "GSTIN")}
            ${TX("head.extra", "Extra line (optional)", "e.g. 916 Hallmark jewellery")}
          </fieldset>
          <fieldset><legend>Order and advance slip</legend>
            ${SEL("order.auto", "After booking an order", [["ask", "Ask to print"], ["always", "Print automatically"], ["never", "Don't print"]])}
            ${SEL("order.items", "Item details", [["full", "Full (weights, wastage, rate, making)"], ["short", "Short (item, weight, amount)"]])}
            <div class="tp-grid">${CK("order.estNo", "Estimate number")}${CK("order.datetime", "Date and time")}${CK("order.mobile", "Customer mobile")}${CK("order.place", "Customer place")}
            ${CK("order.purity", "Purity")}${CK("order.huid", "HUID")}${CK("order.gross", "Gross weight")}${CK("order.stone", "Stone weight and price")}
            ${CK("order.wastage", "Wastage")}${CK("order.rate", "Rate per gram")}${CK("order.making", "Making charge")}${CK("order.amount", "Item amount")}
            ${CK("order.hallmark", "Hallmark")}${CK("order.discount", "Discount")}${CK("order.gst", "GST")}${CK("order.oldgold", "Old gold")}
            ${CK("order.esttotal", "Estimate total")}${CK("order.advance", "Advance paid")}${CK("order.advMode", "Advance mode and receipt no")}${CK("order.balance", "Balance")}
            ${CK("order.delivery", "Delivery date")}${CK("order.note", "Order note")}${CK("order.sign", "Signature line")}</div>
            ${TX("order.footer", "Message at the bottom")}${TX("order.thanks", "Last line")}
          </fieldset>
          <fieldset><legend>Balance statement</legend>
            <div class="tp-grid">${CK("bal.place", "Customer place")}${CK("bal.bills", "Each pending bill")}${CK("bal.billItems", "Items of each bill")}${CK("bal.billSplit", "Bill amount and paid")}
            ${CK("bal.payments", "Payments received")}${CK("bal.promise", "Promised date")}${CK("bal.promiseNote", "Promise note")}${CK("bal.orders", "Open orders")}${CK("bal.phoneLine", "\"For queries call\" line")}</div>
            ${TX("bal.footer", "Message at the bottom")}${TX("bal.thanks", "Last line")}
          </fieldset>
          <fieldset><legend>Payment receipt (when a balance is paid)</legend>
            ${SEL("pay.auto", "After taking a payment", [["ask", "Ask to print"], ["always", "Print automatically"], ["never", "Don't print"]])}
            <div class="tp-grid">${CK("pay.applied", "Bills it was adjusted against")}${CK("pay.balanceAfter", "Balance now")}${CK("pay.promise", "Next promised date")}${CK("pay.sign", "Signature line")}</div>
            ${TX("pay.footer", "Message at the bottom")}${TX("pay.thanks", "Last line")}
          </fieldset>
          <button class="button secondary tp-reset" data-tp="reset">Reset to default</button>
        </div>
        <div class="tp-prev">
          <div class="tp-prevbar"><select id="tpKind" aria-label="Slip to preview"><option value="order">Order and advance slip</option><option value="bal">Balance statement</option><option value="pay">Payment receipt</option></select>
            <button class="button secondary" data-tp="test">Test print</button></div>
          <div class="tp-paper"><div class="tslip" id="tpSlip"></div></div>
          <p class="tp-help">Preview uses your shop details and real data when available.</p>
        </div>
      </div>
      <div class="tp-foot"><button class="button primary" data-tp="close">Done</button></div></div>`;
    document.body.appendChild(box);
    const st = document.createElement("style"); st.id = "tpSlipCss"; st.textContent = SLIP_CSS(W()); box.appendChild(st);
    box.addEventListener("click", e => { if (e.target === box) closeSettings(); });
    box.addEventListener("change", onField); box.addEventListener("input", onField);
    document.addEventListener("keydown", escKey);
    refreshPreview(); methodHelp();
  }
  function methodHelp() {
    const h = $("tpMethodHelp"); if (!h) return;
    h.innerHTML = cfg.method === "rawbt"
      ? "Android only: install <b>RawBT</b> from Play Store, pair the TVS printer by Bluetooth, choose it inside RawBT, then press Test print here. Each print opens RawBT and prints straight away."
      : "Set the TVS printer's paper to 80 mm (or 58 mm) in Windows printer settings. In the print window, choose the TVS printer and set Margins to None the first time.";
  }
  function onField(e) {
    const t = e.target; let path, val;
    if (t.dataset.c) { path = t.dataset.c; val = t.checked; }
    else if (t.dataset.t) { path = t.dataset.t; val = t.value; }
    else if (t.dataset.s) { path = t.dataset.s; val = t.value; if (path === "copies") val = +val; }
    else if (t.id === "tpKind") return refreshPreview();
    else return;
    if (path.includes(".")) { const [g, k] = path.split("."); cfg[g][k] = val; } else cfg[path] = val;
    saveCfg();
    if (path === "paper") { const s = $("tpSlipCss"); if (s) s.textContent = SLIP_CSS(W()); }
    if (path === "method") methodHelp();
    refreshPreview();
  }
  let prevTimer = 0;
  function refreshPreview() {
    clearTimeout(prevTimer);
    prevTimer = setTimeout(async () => { const el = $("tpSlip"); if (!el) return; el.innerHTML = html(await previewRows($("tpKind")?.value || "order")); }, 60);
  }
  function closeSettings() { $("tpModal")?.remove(); document.removeEventListener("keydown", escKey); }
  function escKey(e) { if (e.key === "Escape") closeSettings(); }
  document.addEventListener("click", async e => {
    const b = e.target.closest("[data-tp]"); if (!b) return;
    const a = b.dataset.tp;
    if (a === "close") closeSettings();
    else if (a === "open") openSettings();
    else if (a === "reset") { if (confirm("Reset all thermal slip options to default?")) { cfg = merge(DEF, {}); saveCfg(); openSettings(); } }
    else if (a === "test") out(await previewRows($("tpKind")?.value || "order"), "Test slip");
    else if (a === "order") printOrder(b.dataset.id);
    else if (a === "balance") printBalance(b.dataset.phone);
  });

  /* ---------- buttons in Settings and the client account window ---------- */
  function wire() {
    const grid = document.querySelector("#settingsPage .settings-grid");
    if (grid && !$("tpCard")) {
      const a = document.createElement("article"); a.className = "workspace settings-card"; a.id = "tpCard";
      a.innerHTML = `<div class="panel-heading"><div><h3>Thermal printer</h3><p>3-inch slips for orders, balance statements and payment receipts. Choose what to print.</p></div></div>
        <button class="button primary" data-tp="open">Thermal print settings</button>`;
      const shopCard = $("bl-openBilling")?.closest("article");
      shopCard ? shopCard.insertAdjacentElement("afterend", a) : grid.appendChild(a);
    }
    const call = $("blAccCall");
    if (call && !$("blAccSlip")) {
      const b = document.createElement("button"); b.id = "blAccSlip"; b.className = "bl-acc-call"; b.type = "button"; b.textContent = "PRINT BALANCE";
      b.onclick = () => printBalance(window.BillingPages?.currentAccount?.() || ""); call.insertAdjacentElement("afterend", b);
    }
  }
  function start() { wire(); setTimeout(wire, 1200); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
  window.Thermal = { printOrder, printBalance, printPayment, openSettings, orderDoc, balanceDoc, paymentDoc, escpos, settings: () => cfg };
})();
