"use strict";
/* ThangamOS contact import (.vcf phone contacts) — owner or manager.
   1. Reads vCard 2.1 / 3.0 / 4.0 (Android and iPhone exports, Tamil names,
      folded lines, quoted-printable, several numbers per contact).
   2. Cleans numbers to 10-digit Indian mobiles; skips landlines, short
      numbers and repeats.
   3. Preview: New / Already a customer / Skipped, with search and tick boxes.
   4. Creates a Client Accounts ledger (₹0) and a Customers-module entry for
      each ticked contact, uploads them, and remembers the import for Undo. */
(function(){
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[c]));
  const toast = m => (window.toast ? window.toast(m) : alert(m));
  const BATCHES = "thangamos_vcf_imports";
  let rows = [], batchId = "";

  function isOwner(){ const c = window.JewelCloud?.context?.() || {}; return !c.configured || c.mode === "admin" || c.role === "owner" || c.role === "manager"; }

  /* ---------- vCard reading ---------- */
  function decodeQP(text, charset){
    const bytes = [];
    const t = text.replace(/=\r?\n/g, "");
    for (let i = 0; i < t.length; i++) {
      if (t[i] === "=" && /^[0-9A-Fa-f]{2}$/.test(t.substr(i + 1, 2))) { bytes.push(parseInt(t.substr(i + 1, 2), 16)); i += 2; }
      else bytes.push(t.charCodeAt(i) & 0xff);
    }
    try { return new TextDecoder(charset || "utf-8").decode(new Uint8Array(bytes)); } catch (_) { return new TextDecoder("utf-8").decode(new Uint8Array(bytes)); }
  }
  const unescape = v => v.replace(/\\n/gi, " ").replace(/\\([,;\\])/g, "$1").trim();
  function parseVCF(text){
    // Folded lines (starting with a space or tab) continue the previous line.
    // Quoted-printable values (older Android) continue while the line ends with "=".
    const src = text.replace(/\r\n?/g, "\n").split("\n"), unfolded = [];
    for (let k = 0; k < src.length; k++) {
      let l = src[k];
      if (/^[ \t]/.test(l) && unfolded.length) { unfolded[unfolded.length - 1] += l.slice(1); continue; }
      const head = l.slice(0, Math.max(0, l.indexOf(":")));
      if (/QUOTED-PRINTABLE/i.test(head)) while (/=$/.test(l) && k + 1 < src.length) l = l.slice(0, -1) + src[++k];
      unfolded.push(l);
    }
    const cards = []; let cur = null;
    for (const raw of unfolded) {
      if (/^BEGIN:VCARD/i.test(raw)) { cur = { tels: [], emails: [] }; continue; }
      if (/^END:VCARD/i.test(raw)) { if (cur) cards.push(cur); cur = null; continue; }
      if (!cur) continue;
      const i = raw.indexOf(":"); if (i < 0) continue;
      const head = raw.slice(0, i), parts = head.split(";"), name = parts[0].replace(/^item\d+\./i, "").toUpperCase();
      const params = parts.slice(1).join(";").toUpperCase();
      let val = raw.slice(i + 1);
      if (/ENCODING=QUOTED-PRINTABLE|(^|;)QUOTED-PRINTABLE/.test(params)) {
        const cs = (params.match(/CHARSET=([\w-]+)/) || [])[1];
        val = decodeQP(val, cs ? cs.toLowerCase() : "utf-8");
      }
      if (name === "FN") cur.fn = unescape(val);
      else if (name === "N") { const n = val.split(";").map(unescape); cur.n = [n[3], n[1], n[2], n[0], n[4]].filter(Boolean).join(" "); }
      else if (name === "TEL") cur.tels.push(val.replace(/^tel:/i, ""));
      else if (name === "EMAIL") cur.emails.push(unescape(val));
      else if (name === "ADR" && !cur.adr) { const a = val.split(";").map(unescape).filter(Boolean); cur.adr = a.join(", "); cur.city = unescape(val.split(";")[3] || ""); }
      else if (name === "ORG" && !cur.org) cur.org = unescape(val.split(";")[0]);
      else if (name === "BDAY" && !cur.bday) { const m = val.match(/(\d{4})-?(\d{2})-?(\d{2})/); if (m) cur.bday = `${m[1]}-${m[2]}-${m[3]}`; }
    }
    return cards;
  }
  // Indian mobile: 10 digits starting 6–9, after removing +91 / 0091 / 0.
  function mobile(v){
    let d = String(v || "").replace(/\D/g, "");
    if (d.length === 14 && d.startsWith("0091")) d = d.slice(4);
    if (d.length === 12 && d.startsWith("91")) d = d.slice(2);
    if (d.length === 11 && d.startsWith("0")) d = d.slice(1);
    return /^[6-9]\d{9}$/.test(d) ? d : "";
  }

  /* ---------- sort contacts into New / Existing / Skipped ---------- */
  function classify(cards){
    const billing = new Map((window.Billing?.cache?.customers || []).map(c => [String(c.phone), c]));
    const crm = new Set(((window.CRMData?.exportAll?.() || {}).customers || []).map(c => mobile(c.phone)).filter(Boolean));
    const seen = new Set(), out = [];
    cards.forEach((c, i) => {
      const name = (c.fn || c.n || c.org || "").replace(/\s+/g, " ").trim();
      const mobiles = [...new Set(c.tels.map(mobile).filter(Boolean))];
      const r = { i, name, phone: mobiles[0] || "", altPhone: mobiles[1] || "", email: c.emails[0] || "", address: c.adr || "", area: c.city || "", birthday: c.bday || "", raw: c.tels.join(", ") };
      if (!mobiles.length) { r.status = "skip"; r.why = c.tels.length ? "Not a mobile number" : "No phone number"; }
      else if (seen.has(r.phone)) { r.status = "skip"; r.why = "Repeated in this file"; }
      else if (billing.has(r.phone) || crm.has(r.phone)) { r.status = "exists"; r.why = billing.has(r.phone) ? "Already a customer" : "In Customers, adding ledger"; r.inLedger = billing.has(r.phone); }
      else r.status = "new";
      if (r.phone) seen.add(r.phone);
      r.pick = r.status === "new" || (r.status === "exists" && !r.inLedger);
      out.push(r);
    });
    return out;
  }

  /* ---------- screens ---------- */
  function modal(){
    let m = $("vcfModal");
    if (!m) {
      m = document.createElement("div"); m.className = "modal-backdrop"; m.id = "vcfModal";
      m.addEventListener("click", e => { if (e.target === m) close(); });
      document.body.appendChild(m);
    }
    return m;
  }
  const close = () => $("vcfModal")?.classList.remove("open");
  function pick(){
    if (!isOwner()) return toast("Only the owner or manager can import contacts.");
    if (window.Access?.canWrite?.() === false) return toast("This account can't make changes (read-only).");
    let inp = $("vcfFile");
    if (!inp) {
      inp = document.createElement("input"); inp.type = "file"; inp.accept = ".vcf,text/vcard,text/x-vcard"; inp.id = "vcfFile"; inp.hidden = true;
      document.body.appendChild(inp);
      inp.addEventListener("change", e => { const f = e.target.files[0]; e.target.value = ""; if (f) read(f); });
    }
    inp.click();
  }
  async function read(file){
    const text = await file.text();
    const cards = parseVCF(text);
    if (!cards.length) return toast("No contacts found. Choose the .vcf file exported from the phone's Contacts app.");
    rows = classify(cards);
    preview(file.name);
  }
  function counts(){
    return { neu: rows.filter(r => r.status === "new").length, ex: rows.filter(r => r.status === "exists").length,
      sk: rows.filter(r => r.status === "skip").length, sel: rows.filter(r => r.pick).length };
  }
  function preview(fileName){
    const m = modal(), c = counts();
    m.innerHTML = `<div class="modal vcf-modal" role="dialog" aria-modal="true" aria-labelledby="vcfTitle">
      <div class="modal-heading"><h2 id="vcfTitle">Import contacts</h2><button data-vcf="close" aria-label="Close">×</button></div>
      <p class="vcf-sub">${esc(fileName)} · ${rows.length} contacts</p>
      <div class="vcf-stats">
        <button class="vcf-stat new" data-vcf="filter" data-f="new"><b>${c.neu}</b><span>New</span></button>
        <button class="vcf-stat ex" data-vcf="filter" data-f="exists"><b>${c.ex}</b><span>Already a customer</span></button>
        <button class="vcf-stat sk" data-vcf="filter" data-f="skip"><b>${c.sk}</b><span>Skipped</span></button>
        <button class="vcf-stat all" data-vcf="filter" data-f=""><b>${rows.length}</b><span>All</span></button>
      </div>
      <div class="vcf-tools">
        <input type="search" id="vcfSearch" placeholder="Search name or number" aria-label="Search contacts">
        <button class="button secondary" data-vcf="all">Tick all shown</button>
        <button class="button secondary" data-vcf="none">Untick all shown</button>
      </div>
      <p class="vcf-hint">Untick family, friends and suppliers — only customers need a ledger.</p>
      <div class="vcf-list" id="vcfList"></div>
      <div class="modal-actions"><span class="vcf-sel" id="vcfSel"></span><button class="button secondary" data-vcf="close">Cancel</button><button class="button primary" data-vcf="go" id="vcfGo">Create ledgers</button></div>
    </div>`;
    m.dataset.filter = "";
    m.classList.add("open");
    draw();
  }
  function draw(){
    const m = $("vcfModal"); if (!m) return;
    const f = m.dataset.filter || "", q = ($("vcfSearch")?.value || "").trim().toLowerCase();
    const list = rows.filter(r => (!f || r.status === f) && (!q || (r.name + " " + r.phone + " " + r.raw).toLowerCase().includes(q)));
    const tag = r => r.status === "new" ? `<span class="vcf-tag new">New</span>` : r.status === "exists" ? `<span class="vcf-tag ex">${esc(r.why)}</span>` : `<span class="vcf-tag sk">${esc(r.why)}</span>`;
    $("vcfList").innerHTML = list.length ? list.slice(0, 600).map(r => `<label class="vcf-row${r.status === "skip" ? " off" : ""}">
        <input type="checkbox" data-vcf-i="${r.i}" ${r.pick ? "checked" : ""} ${r.status === "skip" || r.inLedger ? "disabled" : ""}>
        <span class="vcf-name">${esc(r.name || "(no name)")}</span>
        <span class="vcf-phone">${esc(r.phone || r.raw || "—")}${r.altPhone ? ` <small>+ ${esc(r.altPhone)}</small>` : ""}</span>
        ${tag(r)}</label>`).join("") + (list.length > 600 ? `<p class="vcf-hint">Showing the first 600. Search to find others; all ticked contacts are imported.</p>` : "")
      : `<p class="vcf-hint">No contacts match.</p>`;
    updateCount();
  }
  function updateCount(){
    const n = counts().sel;
    $("vcfSel").textContent = `${n} selected`;
    $("vcfGo").disabled = !n;
    $("vcfGo").textContent = n ? `Create ${n} ledger${n === 1 ? "" : "s"}` : "Create ledgers";
  }
  function shown(){ const m = $("vcfModal"); const f = m.dataset.filter || "", q = ($("vcfSearch")?.value || "").trim().toLowerCase();
    return rows.filter(r => r.status !== "skip" && !r.inLedger && (!f || r.status === f) && (!q || (r.name + " " + r.phone + " " + r.raw).toLowerCase().includes(q))); }

  /* ---------- create ledgers ---------- */
  async function run(){
    const chosen = rows.filter(r => r.pick && r.phone && !r.inLedger);
    if (!chosen.length) return;
    const btn = $("vcfGo"); btn.disabled = true;
    batchId = "VCF-" + Date.now();
    const now = new Date().toISOString(), created = [];
    try {
      for (let k = 0; k < chosen.length; k++) {
        const r = chosen[k];
        const row = { phone: r.phone, name: r.name || r.phone, place: r.area || "", address: r.address, email: r.email, alt_phone: r.altPhone,
          opening_balance: 0, source: "VCF", import_batch: batchId, created_at: now, updated_at: now, sync_state: "pending", shop_id: "local-shop" };
        await dbService.put("customers", row);
        try { await dbService.queue("upsert", "customers", r.phone, null); } catch (_) {}
        created.push(r.phone);
        if (k % 25 === 0) { btn.textContent = `Creating… ${k + 1} of ${chosen.length}`; await new Promise(res => setTimeout(res, 0)); }
      }
      const crm = window.CRMData?.bulkImport?.(rows.filter(r => r.pick && r.phone).map(r => ({ name: r.name, phone: r.phone, altPhone: r.altPhone, email: r.email, area: r.area, birthday: r.birthday })), batchId) || { added: 0 };
      saveBatch({ id: batchId, at: now, phones: created, crmAdded: crm.added });
      await window.Billing?.loadCache?.();
      try { window.BillingPages?.renderAccounts?.(); } catch (_) {}
      close();
      toast(`${created.length} customer ledgers created at ₹0${crm.added ? `, ${crm.added} added to Customers` : ""}. Opening balances can be entered in each account.`);
      renderUndo();
    } catch (e) {
      console.error(e); toast("Import stopped: " + e.message + ". The contacts created so far are kept; Undo removes them.");
      if (created.length) saveBatch({ id: batchId, at: now, phones: created, crmAdded: 0 });
      renderUndo(); btn.disabled = false;
    }
  }
  const batches = () => { try { return JSON.parse(localStorage.getItem(BATCHES) || "[]"); } catch (_) { return []; } };
  function saveBatch(b){ try { localStorage.setItem(BATCHES, JSON.stringify([...batches().filter(x => x.id !== b.id), b].slice(-5))); } catch (_) {} }

  /* ---------- undo the last import ---------- */
  async function undo(){
    const b = batches().pop(); if (!b) return;
    const inv = window.Billing?.cache?.invoices || [];
    const billed = new Set(inv.map(i => String(i.customer_phone)));
    const remove = b.phones.filter(p => !billed.has(p)), keep = b.phones.filter(p => billed.has(p));
    if (!confirm(`Undo the contact import of ${new Date(b.at).toLocaleString("en-IN")}?\n\n${remove.length} customers will be removed.${keep.length ? `\n${keep.length} who already have bills will be kept.` : ""}`)) return;
    for (const p of remove) {
      const c = await dbService.get("customers", p);
      if (c && c.import_batch === b.id) { await dbService.delete("customers", p); try { await dbService.queue("delete", "customers", p, null); } catch (_) {} }
    }
    const crmRemoved = window.CRMData?.removeImported?.(b.id, keep) || 0;
    try { localStorage.setItem(BATCHES, JSON.stringify(batches().filter(x => x.id !== b.id))); } catch (_) {}
    await window.Billing?.loadCache?.();
    try { window.BillingPages?.renderAccounts?.(); } catch (_) {}
    toast(`Import undone: ${remove.length} ledgers removed${crmRemoved ? `, ${crmRemoved} removed from Customers` : ""}.`);
    renderUndo();
  }
  function renderUndo(){
    const b = batches().slice(-1)[0];
    document.querySelectorAll('[data-vcf="undo"]').forEach(el => {
      el.hidden = !b || !isOwner();
      if (b) el.title = `Undo the import of ${new Date(b.at).toLocaleString("en-IN")} (${b.phones.length} contacts)`;
    });
  }

  /* ---------- buttons on Client Accounts and Customers ---------- */
  function wire(){
    ["accountsPage", "customersPage"].forEach(pid => {
      const h = $(pid)?.querySelector(".heading-actions");
      if (!h || h.querySelector('[data-vcf="pick"]')) return;
      const b = document.createElement("button"); b.className = "button secondary"; b.dataset.vcf = "pick"; b.textContent = "Import contacts (.vcf)";
      const u = document.createElement("button"); u.className = "button secondary"; u.dataset.vcf = "undo"; u.textContent = "Undo last import"; u.hidden = true;
      h.prepend(u); h.prepend(b);
    });
    renderUndo();
  }
  document.addEventListener("click", e => {
    const t = e.target.closest("[data-vcf]"); if (!t) return;
    const a = t.dataset.vcf;
    if (a === "pick") pick();
    else if (a === "close") close();
    else if (a === "go") run();
    else if (a === "undo") undo();
    else if (a === "filter") { $("vcfModal").dataset.filter = t.dataset.f; draw(); }
    else if (a === "all" || a === "none") { shown().forEach(r => r.pick = a === "all"); draw(); }
  });
  document.addEventListener("change", e => {
    const i = e.target?.dataset?.vcfI; if (i == null) return;
    const r = rows.find(x => x.i === Number(i)); if (r) { r.pick = e.target.checked; updateCount(); }
  });
  document.addEventListener("input", e => { if (e.target.id === "vcfSearch") draw(); });
  const start = () => wire();
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
  window.addEventListener("jewelcloud-context", () => setTimeout(wire, 50));
  window.ContactsImport = { parseVCF, mobile, classify };
})();
