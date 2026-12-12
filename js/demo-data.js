/* ThangamOS — demo data for showing the app to a client (offline only).
   Settings → "Load demo data" fills an EMPTY shop with about a month of realistic
   entries: day rates, customers, bills (GST and non-GST, stone, hallmark, old gold,
   coins, silver), balances with promised dates, estimates → advance orders → bills,
   repairs, a held bill and CRM visits/occasions.
   Nothing is queued for cloud sync. Remove it all with Settings → "Clear test data".
   Opening index.html?demo=1 loads it automatically when the shop is empty. */
(function () {
  "use strict";
  const $ = id => document.getElementById(id);
  const r2 = n => Math.round(n * 100) / 100, r3 = n => Math.round(n * 1000) / 1000;
  const cloudOn = () => !!(window.JewelCloud?.context?.() || {}).configured;
  const isOwner = () => { const c = window.JewelCloud?.context?.() || {}; return !c.configured || c.mode === "admin" || c.role === "owner" || c.role === "manager"; };
  const say = m => (window.toast ? window.toast(m) : alert(m));
  const pad = n => String(n).padStart(2, "0");
  const localDay = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const CRM_KEY = "jewelos_prod_crm_v1", FLAG = "thangamos_demo_loaded";

  /* ---------- time helpers ---------- */
  const NOW = () => new Date();
  function at(daysAgo, hh, mm) {
    const d = NOW(); d.setDate(d.getDate() - daysAgo); d.setHours(hh, mm, 0, 0);
    if (daysAgo === 0 && d > NOW()) {                     // today's entries are always in the past
      const back = new Date(NOW().getTime() - (hh - 9) * 9 * 60000 - 5 * 60000);
      const start = new Date(); start.setHours(0, 1, 0, 0);
      return back < start ? start : back;
    }
    return d;
  }
  const dayStr = n => { const d = NOW(); d.setDate(d.getDate() + n); return localDay(d); };

  /* ---------- day rates (gold 22K / silver per gram) ---------- */
  const goldOn = d => Math.round(7180 - d * 4 - 22 * Math.sin(d * 0.9));
  const silverOn = d => Math.round((95 - d * 0.06 + Math.sin(d) * 0.8) * 2) / 2;

  /* ---------- people ---------- */
  const PEOPLE = [
    ["9876543210", "Meena Raman", "Paramakudi"], ["9842112233", "Lakshmi Devi", "Ramanathapuram"],
    ["9790012345", "Fathima Banu", "Keelakarai"], ["9443156789", "Selvi Murugan", "Sayalkudi"],
    ["9894011122", "Priya Kumar", "Mudukulathur"], ["9629345678", "Karthik Raja", "Paramakudi"],
    ["9952276431", "Revathi Sundar", "Emaneswaram"], ["9786601234", "Abdul Kareem", "Keelakarai"],
    ["9488123456", "Saranya Velu", "Paramakudi"], ["9360048821", "Muthulakshmi P", "Nainarkoil"],
    ["9600112876", "Vignesh Kumar", "Ramanathapuram"], ["9443907765", "Jeyanthi Raj", "Abiramam"],
    ["9865523109", "Anitha Selvam", "Paramakudi"], ["9791188442", "Ganesan K", "Kamuthi"],
    ["9677035512", "Divya Bharathi", "Paramakudi"], ["9842660198", "Mariyammal S", "Sathirakudi"],
    ["9524417730", "Rajesh Pandi", "Mudukulathur"], ["9443321870", "Kavitha Murali", "Ramanathapuram"],
    ["9715506623", "Nirmala Devi", "Paramakudi"], ["9626694417", "Suresh Babu", "Parthibanur"],
    ["9894477210", "Banumathi R", "Paramakudi"], ["9787721345", "Yasmin Begum", "Keelakarai"],
    ["9944018832", "Thangaraj M", "Emaneswaram"], ["9566120934", "Gowri Shankar", "Paramakudi"]
  ];
  // + 66 more regular customers (same every time)
  (function morePeople(){
    const F = ["Amutha","Bhuvana","Chitra","Deepa","Eswari","Geetha","Hema","Indira","Janaki","Kalaivani","Latha","Malathi","Nandhini","Pavithra","Rani","Sangeetha","Thenmozhi","Uma","Vasuki","Valli","Arumugam","Balamurugan","Chandran","Dinesh","Elango","Ganesh","Hari","Iyappan","Jegan","Kannan","Mani","Natarajan","Palani","Ramesh","Senthil","Tamilselvan","Velmurugan","Shahul","Mohammed Ali","Ayesha"];
    const L = ["K","M","S","R","P","V","A","N","T","G"];
    const PL = ["Paramakudi","Ramanathapuram","Keelakarai","Mudukulathur","Kamuthi","Sayalkudi","Emaneswaram","Nainarkoil","Abiramam","Parthibanur","Sathirakudi","Manamadurai","Thiruvadanai","RS Mangalam"];
    for (let i = 0; i < 66; i++) {
      const ph = String(6000000000 + ((i + 1) * 52711937) % 3999999999);
      PEOPLE.push([ph, `${F[(i * 7) % F.length]} ${L[(i * 3) % L.length]}`, PL[(i * 5) % PL.length]]);
    }
  })();
  const P = i => ({ phone: PEOPLE[i][0], name: PEOPLE[i][1], place: PEOPLE[i][2] });
  // repeatable random numbers, so the demo looks the same on every PC
  let seed = 20261211; const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  const pick = a => a[Math.floor(rnd() * a.length)], between = (a, b) => a + rnd() * (b - a), r1 = n => Math.round(n * 10) / 10;

  /* ---------- item builders (same maths as POS) ---------- */
  const gold = (d, w, pct, mc, o = {}) => ({ t: "g", d, w, pct, mc, ...o });
  const silver = (d, w, pct, mc, o = {}) => ({ t: "s", d, w, pct, mc, ...o });
  const fixed = (d, q, pr, p = "—") => ({ t: "f", d, q, pr, p });
  let huidN = 0;
  const huid = () => "HU" + (730000 + (huidN += 137)).toString(36).toUpperCase().slice(-4) + (huidN % 9);
  function line(it, daysAgo) {
    if (it.t === "f") { const a = r2(it.q * it.pr); return { kind: "fixed", d: it.d, h: "", p: it.p, q: it.q, pr: it.pr, w: 0, r: 0, c: a, wg: 0, wv: 0, a, img: "" }; }
    const r = it.t === "s" ? silverOn(daysAgo) : goldOn(daysAgo);
    const gw = it.w, sw = it.sw || 0, sp = it.sp || 0, w = r3(gw - sw);
    const wg = r3(w * it.pct / 100), wv = r2(wg * r), c = it.mc;
    const L = { d: it.d, h: it.t === "g" && !it.noHuid ? huid() : "", p: it.t === "s" ? "Silver" : (it.p || "22K"), w, r, c, wg, wv, a: r2(w * r + wv + c + sp), img: "" };
    if (wg > 0) L.wp = it.pct;
    if (sw || sp) Object.assign(L, { gw, sw, sp });
    return L;
  }
  function totals(lines, o = {}, daysAgo = 0) {
    const old = (o.old || []).map(x => {
      const rate = x.rate || Math.round(goldOn(daysAgo) * 0.93), net = r3(x.gross - (x.less || 0)), calc = r2(net * rate);
      return { desc: x.desc, gross: x.gross, less: x.less || 0, rate, ded: 0, credit: null, note: x.note || "", net, pure: net, calc, applied: calc };
    });
    const sub = r2(lines.reduce((s, l) => s + l.a, 0)), hm = o.hm || 0, dis = o.dis || 0;
    const tv = r2(Math.max(0, sub + hm - dis)), rate = o.gst ? 3 : 0, gst = r2(tv * rate / 100);
    const cgst = r2(gst / 2), sgst = r2(gst - cgst), og = r2(old.reduce((s, x) => s + x.applied, 0)), adv = o.adv || 0;
    const pay = r2(Math.max(0, tv + gst - og - adv));
    return { old, t: { sub, hm, dis, tv, rate, gst, cgst, sgst, og, adv, pay, rec: 0, due: pay } };
  }

  /* ---------- records ---------- */
  const out = { customers: new Map(), invoices: [], old_gold: [], payment_followups: [], estimates: [], orders: [], repairs: [], day_rates: [], held_bills: [] };
  let prefix = "INV", seqBill = 0, uniq = 0;
  function touchCustomer(c, when) {
    const prev = out.customers.get(c.phone);
    out.customers.set(c.phone, { phone: c.phone, name: c.name, address: "", place: c.place, pin: "", email: "",
      updated_at: (prev && prev.updated_at > when ? prev.updated_at : when), sync_state: "demo", shop_id: "local-shop", demo: true });
  }
  function billNo(d) { seqBill++; return `${prefix}-${d.getFullYear()}-${String(Math.floor(d.getTime() / 60000)).slice(-4)}${pad(seqBill)}`; }

  /* bill: pays = [[amount|"all", mode]], later = [[daysAgo, amount, mode]], promise = days from today for the balance */
  function bill(daysAgo, hh, mm, who, items, o = {}) {
    const c = P(who), d = at(daysAgo, hh, mm), iso = d.toISOString();
    const lines = items.map(it => line(it, daysAgo)), { old, t } = totals(lines, o, daysAgo);
    const pays = (o.pays || [["all", "Cash"]]).map(([a, m]) => ({ amount: a === "all" ? t.pay : a < 1 ? Math.round(t.pay * a / 100) * 100 : r2(Math.min(a, t.pay)), mode: m })).filter(p => p.amount > 0);
    if (o.laterRaw) o.later = o.laterRaw.map(([ago, , m]) => [ago, r2((t.pay - pays.reduce((s, p) => s + p.amount, 0)) * o.laterFrac), m]);
    t.rec = r2(pays.reduce((s, p) => s + p.amount, 0)); t.due = r2(Math.max(0, t.pay - t.rec));
    const no = o.no || billNo(d);
    const inv = { id: no, no, date: d.toLocaleString("en-IN"), customer_phone: c.phone, customer_name: c.name,
      lines, old, oldRef: old.length ? "OG-" + String(d.getTime()).slice(-7) : "", gst: !!o.gst, gst_rate: t.rate,
      subtotal: t.sub, hallmark: t.hm, discount: t.dis, taxable: t.tv, gst_amount: t.gst, old_gold_credit: t.og, advance_adjusted: t.adv,
      total: t.pay, paid: t.rec, due: t.due,
      payments: pays.map((p, i) => ({ id: `PAY-D${seqBill}-${i}`, date: iso, amount: p.amount, mode: p.mode, note: "POS" })),
      pay_mode: pays.length > 1 ? "Split" : (pays[0]?.mode || "Cash"),
      day_rates: { gold22: goldOn(daysAgo), silver: silverOn(daysAgo), date: localDay(d) },
      estimate_id: o.est?.id || "", estimate_no: o.est?.no || "", source: o.source || (o.order ? "ORDER" : "POS"), order_id: o.order || "",
      status: "FINALIZED", finalized_at: iso, created_at: iso, updated_at: iso, sync_state: "demo", shop_id: "local-shop", demo: true };
    (o.later || []).forEach(([ago, amt, mode], i) => {
      const pd = at(ago, 11 + i, 15), a = r2(Math.min(amt, inv.due)); if (a <= 0) return;
      inv.payments.push({ id: `PAY-D${seqBill}-L${i}`, date: pd.toISOString(), amount: a, mode, note: "AUTO" });
      inv.paid = r2(inv.paid + a); inv.due = r2(inv.due - a); inv.updated_at = pd.toISOString();
    });
    old.forEach((x, i) => out.old_gold.push({ ...x, og_id: inv.oldRef + "-" + (i + 1), phone: c.phone, linked_inv: no, used: true, shop_id: "local-shop", created_at: iso, updated_at: iso, demo: true }));
    if (inv.due > 0) {
      const next = o.promise == null ? dayStr(7) : dayStr(o.promise), note = o.note || "Balance pending";
      out.payment_followups.push({ id: "FU-D" + seqBill, customer_phone: c.phone, customer_name: c.name, invoice_id: no, invoice_no: no, amount_due: inv.due,
        next_date: next, note, status: "open", history: [{ at: iso, action: "CREATED", note, next_date: next }], created_at: iso, updated_at: iso, demo: true });
    }
    touchCustomer(c, inv.updated_at); out.invoices.push(inv);
    return inv;
  }
  function advance(daysAgo, hh, who, orderId, amt, mode) {
    const c = P(who), d = at(daysAgo, hh, 41), iso = d.toISOString(), id = "ADV-" + (d.getTime() + (uniq += 7919));
    out.invoices.push({ id, no: id, date: d.toLocaleString("en-IN"), customer_phone: c.phone, customer_name: c.name,
      lines: [{ d: "Advance for order " + orderId, h: "", p: "—", w: 0, r: 0, c: amt, a: amt }], old: [], oldRef: "", gst: false, gst_rate: 0,
      subtotal: amt, hallmark: 0, discount: 0, taxable: amt, gst_amount: 0, old_gold_credit: 0, advance_adjusted: 0, total: amt, paid: amt, due: 0,
      payments: [{ id: "PAY-" + id, date: iso, amount: amt, mode, note: "POS" }], pay_mode: mode, day_rates: null, estimate_id: "", estimate_no: "",
      source: "ADVANCE", order_id: orderId, status: "FINALIZED", finalized_at: iso, created_at: iso, updated_at: iso, sync_state: "demo", shop_id: "local-shop", demo: true });
    touchCustomer(c, iso);
  }
  function estimate(seq, daysAgo, hh, who, items, o = {}) {
    const c = P(who), d = at(daysAgo, hh, 20), iso = d.toISOString();
    const lines = items.map(it => line(it, daysAgo)), { old, t } = totals(lines, o, daysAgo), no = "EST-" + String(seq).padStart(4, "0");
    const e = { id: "EST-D" + seq + "-" + d.getTime(), no, seq, date: iso, customer_phone: c.phone, customer_name: c.name, customer_place: c.place,
      customer: { ...c, address: "", pin: "", email: "", img: "" }, lines, old, gst: !!o.gst, gst_rate: t.rate, totals: t,
      day_rates: { gold22: goldOn(daysAgo), silver: silverOn(daysAgo), date: localDay(d) }, status: o.status || "ESTIMATE",
      order_id: "", invoice_no: "", updated_at: iso, sync_state: "demo", shop_id: "local-shop", demo: true };
    if (o.status === "CANCELLED") { e.cancelled_at = iso; }
    out.estimates.push(e); touchCustomer(c, iso);
    return e;
  }
  function order(daysAgo, who, item, adv, deliverIn, o = {}) {
    const c = P(who), d = at(daysAgo, 12, 40), id = "ORD-" + (d.getTime() + (uniq += 104729));
    const ord = { id, customer_phone: c.phone, customer_name: c.name, item, advance: adv, delivery_date: dayStr(deliverIn),
      status: o.status || "Booked", note: o.note || "", img: "", created_at: d.toISOString(), updated_at: d.toISOString(), sync_state: "demo", shop_id: "local-shop", demo: true };
    if (o.est) { ord.estimate_id = o.est.id; ord.estimate_no = o.est.no; ord.estimate_total = o.est.totals.pay; o.est.order_id = id; if (o.est.status === "ESTIMATE") o.est.status = "ORDERED"; }
    if (adv > 0) advance(daysAgo, 12, who, id, adv, o.mode || "Cash");
    out.orders.push(ord); touchCustomer(c, d.toISOString());
    return ord;
  }

  /* ---------- the month ---------- */
  function build() {
    prefix = (window.Billing?.settings?.prefix || "SNJ").trim() || "SNJ";
    for (let d = 185; d >= 0; d--) {
      const t = at(d, 9, 30);
      out.day_rates.push({ id: "RATE-D" + localDay(t), date: localDay(t), at: t.toISOString(), gold22: goldOn(d), silver: silverOn(d), by: "owner", updated_at: t.toISOString(), demo: true });
    }
    history();
    // ---- older weeks
    bill(30, 11, 10, 3, [gold("Lakshmi haram", 32.4, 9, 2500), gold("Jimikki pair", 6.2, 10, 600)], { gst: true, hm: 90, old: [{ desc: "Old chain", gross: 12.5, less: 0.4 }], pays: [["all", "Card"]] });
    bill(29, 16, 5, 9, [gold("Ladies ring", 3.1, 8, 350)], { pays: [["all", "UPI"]] });
    bill(28, 12, 30, 6, [silver("Silver kolusu (anklet) pair", 62, 6, 400), silver("Silver kumkum box", 28, 0, 150)], { pays: [["all", "Cash"]] });
    bill(27, 17, 45, 13, [gold("Gold chain 20\"", 16.0, 8, 1200), fixed("Gold coin 1 g", 2, goldOn(27) + 250, "24K")], { gst: true, hm: 45, pays: [["all", "UPI"]] });
    bill(25, 11, 55, 1, [gold("Kasu malai", 41.8, 10, 3500, { sw: 1.2, sp: 4500 })], { gst: true, hm: 90, old: [{ desc: "Old bangles 2 nos", gross: 18.2, less: 0.6 }],
      pays: [[100000, "Card"], [40000, "Cash"]], later: [[18, 30000, "UPI"]], promise: -2, note: "Pays rest after harvest money" });
    bill(24, 15, 20, 15, [gold("Baby bracelet", 4.4, 8, 400), silver("Silver arunakodi", 12, 0, 120)], { pays: [["all", "Cash"]] });
    bill(23, 13, 10, 20, [gold("Gents ring with stone", 6.8, 8, 700, { sw: 0.35, sp: 1800 })], { pays: [["all", "UPI"]] });
    bill(22, 18, 40, 7, [gold("Thali chain", 24.6, 9, 1800), gold("Thali (mangalsutra) pendant", 5.2, 12, 900)], { gst: true, hm: 90, pays: [["all", "Card"]] });
    bill(21, 11, 25, 16, [silver("Silver lamp (kuthuvilakku)", 410, 0, 1500)], { pays: [["all", "Cash"]] });
    bill(20, 16, 50, 10, [gold("Bangles 2 nos", 21.4, 9, 2200)], { old: [{ desc: "Old ring", gross: 4.1, less: 0.2 }], pays: [[60000, "Cash"]], later: [[12, 40000, "Cash"]], promise: 0, note: "Son will bring the balance" });
    bill(19, 12, 15, 21, [gold("Stud earrings", 3.6, 10, 450, { sw: 0.2, sp: 900 })], { pays: [["all", "UPI"]] });
    bill(18, 17, 5, 2, [gold("Necklace (antique)", 28.9, 11, 3200, { sw: 0.9, sp: 3800 })], { gst: true, hm: 90, pays: [["all", "Card"]] });
    bill(16, 11, 40, 22, [fixed("Gold coin 2 g", 1, goldOn(16) * 2 + 400, "24K"), silver("Silver coin 10 g", 3, 0, 60)], { pays: [["all", "Cash"]] });
    bill(15, 15, 30, 11, [gold("Chain + dollar", 11.2, 8, 900)], { pays: [[50000, "UPI"]], promise: -4, note: "Promised salary day" });
    bill(14, 13, 20, 17, [gold("Ear chain (maatal)", 7.4, 10, 800)], { pays: [["all", "Cash"]] });
    bill(13, 18, 15, 4, [gold("Kids chain", 5.1, 8, 450), silver("Silver anklet (kids)", 24, 5, 200)], { pays: [["all", "UPI"]] });
    bill(12, 12, 10, 8, [gold("Bangle 1 no", 10.8, 9, 1100)], { gst: true, hm: 45, pays: [["all", "Card"]] });
    bill(11, 16, 0, 14, [gold("Mookuthi (nose stud)", 0.9, 15, 250, { sw: 0.1, sp: 600 }), gold("Toe ring set", 2.2, 8, 200, { p: "18K", noHuid: true })], { pays: [["all", "Cash"]] });
    bill(10, 11, 30, 23, [gold("Gents bracelet", 18.6, 8, 1500)], { old: [{ desc: "Old gents chain", gross: 15.0, less: 0.3 }], pays: [["all", "Cash"]] });
    bill(9, 17, 20, 0, [gold("Long chain 24\"", 19.4, 8, 1400)], { gst: true, hm: 45, pays: [["all", "UPI"]] });
    bill(8, 12, 45, 18, [gold("Jhumka", 8.6, 11, 1100, { sw: 0.5, sp: 2200 })], { pays: [[40000, "Cash"]], promise: 2, note: "Will pay Saturday" });
    bill(7, 15, 10, 19, [silver("Silver plate + tumbler set", 260, 0, 900)], { pays: [["all", "UPI"]] });
    bill(6, 11, 5, 12, [gold("Ladies ring", 2.8, 8, 300), gold("Ladies ring", 3.3, 8, 300)], { pays: [["all", "Cash"]] });
    bill(5, 16, 35, 5, [gold("Chain 18\"", 9.8, 8, 800)], { gst: true, hm: 45, old: [{ desc: "Old earrings", gross: 3.4, less: 0.2 }], pays: [["all", "Card"]] });
    bill(4, 13, 25, 9, [gold("Pendant (Lakshmi)", 3.9, 10, 500)], { pays: [["all", "UPI"]] });
    bill(3, 18, 0, 13, [gold("Bangles 4 nos (wedding)", 44.2, 9, 4400)], { gst: true, hm: 180, dis: 2000, pays: [[200000, "Card"], [100000, "Cash"]], promise: 5, note: "Balance after wedding function" });
    bill(2, 11, 50, 15, [silver("Silver chain", 18, 5, 250), fixed("Silver coin 5 g", 4, silverOn(2) * 5 + 40, "Silver")], { pays: [["all", "Cash"]] });
    bill(1, 12, 20, 3, [gold("Ear studs", 2.6, 10, 350)], { pays: [["all", "UPI"]] });
    bill(1, 17, 40, 21, [gold("Chain 16\"", 7.2, 8, 600)], { old: [{ desc: "Old nose ring", gross: 1.1, less: 0.1 }], pays: [["all", "Cash"]] });
    // ---- today
    bill(0, 10, 15, 6, [gold("Gents ring", 5.4, 8, 500), fixed("Gold coin 1 g", 1, goldOn(0) + 250, "24K")], { pays: [["all", "UPI"]] });
    bill(0, 11, 30, 19, [gold("Necklace with stone", 22.6, 10, 2600, { sw: 0.8, sp: 3500 })], { gst: true, hm: 90, old: [{ desc: "Old necklace", gross: 14.8, less: 0.5 }], pays: [[50000, "Card"]], promise: 7, note: "Remaining next week" });
    bill(0, 12, 40, 10, [silver("Silver anklet pair", 48, 6, 300)], { pays: [["all", "Cash"]] });

    // ---- estimates → advance orders → bills
    const e1 = estimate(9, 20, 12, 4, [gold("Bridal choker", 34.5, 10, 3800, { sw: 1.4, sp: 6500 }), gold("Matching jimikki", 8.2, 10, 900)], { gst: true, hm: 90 });
    const o1 = order(20, 4, `${e1.no}: Bridal choker + jimikki`, 75000, -6, { est: e1, mode: "UPI", status: "Delivered" });
    {
      const inv = bill(6, 14, 10, 4, [gold("Bridal choker", 34.5, 10, 3800, { sw: 1.4, sp: 6500 }), gold("Matching jimikki", 8.2, 10, 900)],
        { gst: true, hm: 90, adv: 75000, est: e1, order: o1.id, pays: [["all", "Card"]] });
      e1.status = "BILLED"; e1.invoice_no = inv.no;
    }
    const e2 = estimate(10, 9, 16, 1, [gold("Bridal haram", 52.0, 11, 5200, { sw: 2.1, sp: 9000 })], { gst: true, hm: 90, old: [{ desc: "Old haram", gross: 30.2, less: 1.0 }] });
    order(9, 1, `${e2.no}: Bridal haram`, 50000, 12, { est: e2, mode: "Cash", note: "Wedding on " + dayStr(18).split("-").reverse().join("-") });
    const e3 = estimate(11, 4, 11, 16, [gold("Baby bangles pair", 9.6, 9, 900), gold("Baby chain", 4.0, 8, 400)], { hm: 90 });
    order(4, 16, `${e3.no}: Baby bangles + chain`, 20000, 5, { est: e3, mode: "UPI", note: "Naming ceremony" });
    estimate(12, 0, 11, 2, [gold("Long haram", 38.0, 11, 4200, { sw: 1.0, sp: 4000 })], { gst: true, hm: 90 });
    estimate(13, 3, 17, 17, [gold("Gents chain 22\"", 24.0, 8, 1800)], { hm: 45 });
    estimate(14, 15, 15, 11, [gold("Bangles 6 nos", 60.0, 9, 6000)], { status: "CANCELLED" });
    order(2, 9, "Kasu malai (36 g) as per photo", 30000, 1, { mode: "Cash", status: "Ready", note: "Customer coming tomorrow" });
    order(11, 14, "Ring resize + new screw back studs", 0, -3, { note: "Call before visit" });
    order(6, 22, "Silver pooja set", 5000, 9, { mode: "UPI" });

    // ---- repairs
    [[8, 2, "Chain", "Hook broken", -1, "Under Repair"], [5, 12, "Bangle", "Dent removal + polish", 2, "Under Repair"],
     [10, 7, "Jimikki", "Bell missing", -4, "Ready"], [3, 20, "Anklet", "Join broken links", 4, "Under Repair"], [16, 0, "Ring", "Resize to 14", -10, "Delivered"]]
      .forEach(([ago, who, item, prob, exp, st], i) => {
        const c = P(who), d = at(ago, 11, 10 + i).toISOString();
        out.repairs.push({ id: "REP-D" + i + Date.parse(d), customer_phone: c.phone, customer_name: c.name, item, problem: prob, expected_date: dayStr(exp), img: "", status: st,
          created_at: d, updated_at: d, sync_state: "demo", shop_id: "local-shop", demo: true });
        touchCustomer(c, d);
      });

    // ---- one held bill (customer stepped out)
    {
      const c = P(5), lines = [line(gold("Chain 18\"", 8.4, 8, 700), 0)], { t } = totals(lines, {}, 0);
      out.held_bills.push({ id: "HOLD-D" + Date.now(), status: "HOLD", held_at: new Date(Date.now() - 25 * 60000).toISOString(), no: "", date: new Date().toLocaleString("en-IN"),
        customer: { ...c, address: "", pin: "", email: "", img: "" }, lines, old: [], gst: false, gst_rate: 0, payments: [], pay_mode: "Cash", totals: t, demo: true });
    }
  }

  /* ---------- six months of history (days 31–180) ---------- */
  function history() {
    seed = 20261211;
    const GOLD = [["Ladies ring", 2.4, 4.2, 8, 300], ["Gents ring", 4.5, 8.5, 8, 500], ["Chain 18\"", 7, 12, 8, 700], ["Long chain 24\"", 14, 24, 8, 1200],
      ["Bangle 1 no", 8, 12, 9, 900], ["Bangles 2 nos", 16, 24, 9, 1800], ["Stud earrings", 2, 4, 10, 400], ["Jimikki pair", 5, 9, 10, 650],
      ["Necklace", 18, 32, 10, 2400], ["Thali chain", 18, 28, 9, 1600], ["Pendant", 2, 5, 10, 400], ["Baby bracelet", 3, 6, 8, 400],
      ["Kasu malai", 30, 48, 10, 3200], ["Haram", 35, 60, 11, 4500], ["Mookuthi", 0.6, 1.2, 15, 250], ["Gents bracelet", 12, 22, 8, 1400]];
    const SILV = [["Silver anklet pair", 40, 90, 6, 300], ["Silver chain", 12, 30, 5, 200], ["Silver lamp", 200, 600, 0, 1200], ["Silver pooja plate", 80, 250, 0, 600], ["Silver toe rings", 6, 12, 0, 120]];
    const MODES = [["Cash", 40], ["UPI", 35], ["Card", 20], ["Bank transfer", 5]];
    const mode = () => { let x = rnd() * 100; for (const [m, w] of MODES) { if ((x -= w) < 0) return m; } return "Cash"; };
    const N = PEOPLE.length;
    const who = () => rnd() < 0.55 ? Math.floor(rnd() * 24) : 24 + Math.floor(rnd() * (N - 24));   // regulars come more often
    for (let d = 180; d >= 31; d--) {
      const day = at(d, 10, 0);
      if (day.getDay() === 2 && rnd() < 0.7) continue;                 // a quiet Tuesday now and then
      const festive = (d > 55 && d < 75) || (d > 120 && d < 135);        // festival / wedding season
      const count = Math.floor(between(festive ? 4 : 1, festive ? 9 : 5));
      for (let k = 0; k < count; k++) {
        const items = [], nItems = rnd() < 0.3 ? 2 : 1, isSilver = rnd() < 0.18;
        for (let j = 0; j < nItems; j++) {
          if (rnd() < 0.08) { const g = pick([1, 2, 4, 8]); items.push(fixed(`Gold coin ${g} g`, 1 + Math.floor(rnd() * 2), Math.round(goldOn(d) * 1.09 * g + 250), "24K")); continue; }
          if (isSilver) { const [n, a, b, pc, mc] = pick(SILV); items.push(silver(n, r1(between(a, b)), pc, mc)); continue; }
          const [n, a, b, pc, mc] = pick(GOLD), w = Math.round(between(a, b) * 100) / 100;
          const stone = /Necklace|Jimikki|Pendant|Stud|Mookuthi|Haram/.test(n) && rnd() < 0.5;
          items.push(gold(n, w, pc, Math.round(mc * between(0.85, 1.2) / 10) * 10, stone ? { sw: Math.round(w * between(0.02, 0.06) * 100) / 100, sp: Math.round(between(500, 6000) / 100) * 100 } : {}));
        }
        const big = items.some(i => i.t === "g" && i.w > 15), gst = rnd() < (big ? 0.6 : 0.3);
        const o = { gst, hm: gst ? 45 * items.filter(i => i.t === "g").length : (rnd() < 0.25 ? 45 : 0), dis: 0 };
        if (rnd() < 0.12 && (big || items.length > 1)) o.dis = pick([500, 1000, 2000]);
        if (rnd() < 0.25 && !isSilver) o.old = [{ desc: pick(["Old chain", "Old ring", "Old bangle", "Old earrings", "Old thali chain"]), gross: r1(between(2, 18)), less: r1(between(0.1, 0.6)) }];
        const hh = 10 + Math.floor(rnd() * 9), mm = Math.floor(rnd() * 60), w = who();
        const partial = rnd() < 0.14;
        if (partial) {
          const later = [[Math.max(0, d - Math.floor(between(7, 40))), 0, mode()]];
          const stillDue = d < 75 && rnd() < 0.35;                         // a few recent ones are still pending
          o.pays = [[0.55, mode()]]; o.laterFrac = stillDue ? 0.25 : 1; o.laterRaw = later;
          if (stillDue) { o.promise = Math.floor(between(-12, 14)); o.note = pick(["Will pay after harvest", "Promised on salary day", "Son abroad will send", "Pays next month", "Balance after function"]); }
        } else o.pays = [["all", mode()]];
        bill(d, hh, mm, w, items, o);
      }
    }
    // older estimates, orders and repairs (all finished)
    const eDays = Array.from({ length: 8 }, () => Math.floor(between(40, 170))).sort((a, b) => b - a);
    for (let i = 0; i < 8; i++) {
      const d = eDays[i], w = who();
      const e = estimate(1 + i, d, 12, w, [gold(pick(["Bridal set", "Necklace", "Haram", "Bangles 4 nos"]), r1(between(20, 50)), 10, 3000)], { gst: true, hm: 90 });
      if (i % 3 === 0) e.status = "CANCELLED", e.cancelled_at = e.date;
      else if (i % 3 === 1) { const ord = order(d, w, `${e.no}: ${e.lines[0].d}`, Math.round(between(10, 60)) * 1000, -(d - 10), { est: e, status: "Delivered", mode: mode() }); e.status = "BILLED"; ord.status = "Delivered"; }
    }
    for (let i = 0; i < 14; i++) {
      const d = Math.floor(between(35, 175)), c = P(who()), dd = at(d, 11, 10 + i).toISOString();
      out.repairs.push({ id: "REP-H" + i + Date.parse(dd), customer_phone: c.phone, customer_name: c.name, item: pick(["Chain", "Bangle", "Ring", "Anklet", "Jimikki", "Necklace"]),
        problem: pick(["Hook broken", "Polish", "Resize", "Join broken links", "Stone fixing", "Screw replacement"]), expected_date: dayStr(-d + 5), img: "", status: "Delivered",
        created_at: dd, updated_at: dd, sync_state: "demo", shop_id: "local-shop", demo: true });
      touchCustomer(c, dd);
    }
  }

  /* ---------- CRM (customers, visits, occasions, follow-ups) ---------- */
  function crm() {
    let db = {}; try { db = JSON.parse(localStorage.getItem(CRM_KEY) || "{}") || {}; } catch (_) {}
    db.customers = db.customers || []; db.visits = db.visits || []; db.followups = db.followups || [];
    const byPhone = new Map(db.customers.map(c => [String(c.phone).slice(-10), c]));
    const md = (d) => { const x = NOW(); x.setDate(x.getDate() + d); return `${pad(x.getMonth() + 1)}-${pad(x.getDate())}`; };
    const special = { 2: { birthday: "1990-" + md(0) }, 7: { anniversary: "2012-" + md(0) }, 12: { birthday: "1987-" + md(2) }, 1: { anniversary: "2009-" + md(5) } };
    const idOf = {};
    PEOPLE.forEach(([phone, name, place], i) => {
      let c = byPhone.get(phone);
      if (!c) { c = { id: "C" + (1001 + i), name, phone, area: place, language: "Tamil", birthday: "", anniversary: "", groups: [], optOut: false,
        dataConsent: true, marketingConsent: i % 3 !== 0, source: "Demo", createdAt: at(60 + i * 7, 11, 0).toISOString() }; db.customers.push(c); }
      Object.assign(c, special[i] || {}); idOf[i] = c.id;
    });
    const staff = ["Owner", "Meena", "Saravanan", "Kavitha"];
    [[0, 2, "New purchase", "Long haram", "35–40 g", "₹3–3.5 lakh", "Estimate EST-0004 given"],
     [0, 17, "Wedding enquiry", "Bridal set", "70–90 g", "₹7–9 lakh", "Family will revisit Sunday"],
     [1, 9, "Order follow-up", "Kasu malai", "36 g", "", "Order ready, informed by call"],
     [3, 8, "Just browsing", "Lightweight chains", "6–8 g", "₹50,000", "Send new designs on WhatsApp"],
     [5, 23, "Exchange enquiry", "Old gold exchange", "", "", "Bring old jewels Monday"]]
      .forEach(([ago, who, purpose, interest, weight, budget, outcome], i) => db.visits.push({ id: "V-D" + i, customerId: idOf[who], date: dayStr(-ago), time: `${10 + i}:${pad(10 + i * 7)}`,
        purpose, interest, weight, budget, staff: staff[i % 4], outcome, notes: "", followupDate: dayStr(2 + i) }));
    [[17, 0, "Call about bridal set revisit", "Call", "High"], [8, 1, "Share new chain designs", "WhatsApp", "Normal"], [23, -2, "Remind to bring old gold", "Call", "Normal"]]
      .forEach(([who, inDays, purpose, channel, priority], i) => db.followups.push({ id: "F-D" + i, customerId: idOf[who], date: dayStr(inDays), purpose, channel, priority, status: "Open", result: "", createdAt: new Date().toISOString() }));
    seed = 777;
    for (let i = 0; i < 40; i++) {
      const w = Math.floor(rnd() * PEOPLE.length), ago = Math.floor(between(6, 170));
      db.visits.push({ id: "V-H" + i, customerId: idOf[w], date: dayStr(-ago), time: `${10 + Math.floor(rnd() * 8)}:${pad(Math.floor(rnd() * 60))}`,
        purpose: pick(["New purchase", "Just browsing", "Exchange enquiry", "Order follow-up", "Repair", "Wedding enquiry"]),
        interest: pick(["Chains", "Bangles", "Necklace", "Earrings", "Coins", "Silver items", "Bridal set"]), weight: "", budget: "",
        staff: pick(staff), outcome: pick(["Purchased", "Will come back", "Shared designs on WhatsApp", "Estimate given", "Bought silver"]), notes: "", followupDate: "" });
    }
    const vip = (db.groups || []).find(g => g.type === "manual" && /vip/i.test(g.name || ""));
    if (vip) vip.members = [...new Set([...(vip.members || []), idOf[1], idOf[3], idOf[13]])];
    (db.activity = db.activity || []).unshift({ id: "A-D", type: "System", title: "Demo data loaded", detail: "Sample customers, visits and follow-ups for showing the app.", at: new Date().toISOString() });
    localStorage.setItem(CRM_KEY, JSON.stringify(db));
  }

  /* ---------- load ---------- */
  async function shopIsEmpty() { try { return !(await dbService.getAll("invoices")).length; } catch (_) { return false; } }
  async function load(opts = {}) {
    if (cloudOn()) return say("Demo data is for offline testing only. It can't be loaded while the cloud is connected.");
    if (!isOwner()) return say("Only the owner can load demo data.");
    if (!(await shopIsEmpty())) return say("This device already has bills. Use \"Clear test data\" first, then load the demo.");
    if (!opts.auto && !confirm("Load demo data?\n\nAbout a month of sample bills, customers, estimates, orders and repairs will be added to this device so you can show how the app works.\n\nRemove it later with Settings → Clear test data, before real use.")) return;
    for (const k of Object.keys(out)) out[k] = k === "customers" ? new Map() : [];
    seqBill = 0; huidN = 0; uniq = 0;
    build();
    // shop heading: fill only what is blank
    try {
      const s = window.Billing?.settings || {}; const cur = (await dbService.get("settings", "billing"))?.value || s;
      const next = { ...cur, shop: cur.shop || "Sree Narayana Jewellery", address: cur.address && !/^tamil nadu$/i.test(cur.address) ? cur.address : "12, Big Bazaar Street, Paramakudi – 623707",
        phone: cur.phone || "94430 00000", prefix: cur.prefix || prefix };
      await dbService._single("settings", "put", { id: "billing", value: next });
    } catch (e) { console.warn("demo settings", e); }
    // write straight to this device's database: _single skips the cloud upload queue, so demo rows can never be sent
    const raw = (store, r) => dbService._single(store, "put", r);
    const put = async (store, rows) => { for (const r of rows) await raw(store, r); };
    await put("day_rates", out.day_rates);
    await put("customers", [...out.customers.values()]);
    await put("invoices", out.invoices);
    await put("old_gold", out.old_gold);
    await put("payment_followups", out.payment_followups);
    await put("estimates", out.estimates);
    await put("orders", out.orders);
    await put("repairs", out.repairs);
    await put("held_bills", out.held_bills);
    crm();
    try { localStorage.setItem(FLAG, new Date().toISOString()); } catch (_) {}
    say(`Demo data loaded: ${out.invoices.filter(i => i.source !== "ADVANCE").length} bills, ${out.customers.size} customers, ${out.estimates.length} estimates, ${out.orders.length} orders.`);
    setTimeout(() => location.replace(location.pathname + (opts.page ? "?page=" + opts.page : "")), 900);
  }

  /* ---------- settings button + ?demo=1 ---------- */
  function wire() {
    const anchor = $("fbClear") || $("bl-restoreBtn");
    if (anchor && !$("demoLoad") && !cloudOn() && isOwner()) {
      const b = document.createElement("button"); b.id = "demoLoad"; b.type = "button"; b.className = "button secondary";
      b.textContent = "Load demo data"; b.title = "Offline only: fills an empty shop with sample entries to show the app";
      b.onclick = () => load().catch(e => { console.error(e); say("Could not load demo data."); });
      anchor.insertAdjacentElement("afterend", b);
    }
  }
  async function auto() {
    if (!/[?&]demo=1\b/.test(location.search) || cloudOn()) return;
    for (let i = 0; i < 40 && !(typeof dbService !== "undefined" && window.Billing?.settings); i++) await new Promise(r => setTimeout(r, 150));
    await new Promise(r => setTimeout(r, 600));
    if (await shopIsEmpty()) load({ auto: true }).catch(e => console.error("demo", e));
    else history.replaceState(null, "", location.pathname);
  }
  function start() { wire(); setTimeout(wire, 1500); auto(); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
  window.DemoData = { load, build: () => { build(); return out; } };
})();
