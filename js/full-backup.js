"use strict";
/* ThangamOS full backup and restore (owner only).
   Backup: one file with every module — sales, customers, repairs, estimates,
   orders, day-end, day rates, karigar, held bills, CRM
   visits and follow-ups, and settings. Sign-in details are never included.
   Restore: shows what the file holds, saves a safety copy of the current
   data first, then merges — a record is only replaced when the file's copy
   is newer. Restored records are queued so the cloud gets them too. */
(function(){
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[c]));
  const toast = m => (window.toast ? window.toast(m) : alert(m));
  const SKIP = new Set(["sync_queue", "device_sessions", "sync_conflicts", "pos_drafts"]);
  const SYNCED = new Set(["customers", "invoices", "old_gold", "estimates", "orders", "repairs", "dayend_closings", "day_rates", "payment_followups"]);
  const LABELS = { invoices: "Bills", customers: "Billing customers", repairs: "Repairs", estimates: "Estimates", orders: "Orders", old_gold: "Old gold",
    dayend_closings: "Day-end closings", day_rates: "Day rates",
    held_bills: "Held bills", payment_followups: "Payment follow-ups", karigars: "Karigars", karigar_transactions: "Karigar entries", settings: "Settings" };
  const LS_KEYS = ["thangamos_pc_rate10"];          // small preferences worth keeping; never sign-in data

  function defs(){
    try { if (typeof STORE_DEFS !== "undefined") return STORE_DEFS.filter(d => !SKIP.has(d.name)); } catch (_) {}
    return Object.keys(LABELS).map(name => ({ name, key: name === "customers" ? "phone" : name === "old_gold" ? "og_id" : "id" }));
  }
  function isOwner(){ const c = window.JewelCloud?.context?.() || {}; return !c.configured || c.mode === "admin" || c.role === "owner" || c.role === "manager"; }
  const stamp = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}_${String(d.getHours()).padStart(2, "0")}${String(d.getMinutes()).padStart(2, "0")}`; };

  async function build(){
    const data = {}, counts = {};
    for (const d of defs()) {
      try { data[d.name] = await dbService.getAll(d.name); } catch (_) { data[d.name] = []; }
      counts[d.name] = data[d.name].length;
    }
    let crm = null; try { crm = window.CRMData?.exportAll?.() || null; } catch (_) {}
    const prefs = {}; LS_KEYS.forEach(k => { try { const v = localStorage.getItem(k); if (v != null) prefs[k] = v; } catch (_) {} });
    const st = window.Billing?.settings || {};
    return { _app: "ThangamOS", _kind: "full-backup", _version: 1, _exported_at: new Date().toISOString(),
      shop: st.shop || "", device: window.THANGAMOS_DESKTOP ? "pendrive" : "browser", counts,
      crmCounts: crm ? Object.fromEntries(Object.entries(crm).filter(([, v]) => Array.isArray(v)).map(([k, v]) => [k, v.length])) : {},
      data, crm, prefs };
  }
  function download(obj, name){
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(obj)], { type: "application/json" }));
    a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  async function backup(){
    if (!isOwner()) return toast("Only the owner or manager can download a full backup.");
    try {
      const b = await build();
      const shop = (b.shop || "ThangamOS").replace(/[^\w]+/g, "-");
      download(b, `ThangamOS-full-backup_${shop}_${stamp()}.json`);
      const total = Object.values(b.counts).reduce((s, n) => s + n, 0);
      try { localStorage.setItem("thangamos_last_full_backup", new Date().toISOString()); } catch (_) {}
      toast(`Full backup downloaded: ${total} records from every module. Keep it somewhere safe.`);
      renderLast();
    } catch (e) { console.error(e); toast("Backup failed: " + e.message); }
  }

  /* ---------- restore ---------- */
  let pending = null;
  function pickRestore(){
    if (!isOwner()) return toast("Only the owner or manager can restore a backup.");
    let inp = $("fbFile");
    if (!inp) { inp = document.createElement("input"); inp.type = "file"; inp.accept = ".json,application/json"; inp.id = "fbFile"; inp.hidden = true; document.body.appendChild(inp);
      inp.addEventListener("change", e => { const f = e.target.files[0]; e.target.value = ""; if (f) preview(f); }); }
    inp.click();
  }
  async function preview(file){
    let dump;
    try { dump = JSON.parse(await file.text()); } catch (_) { return toast("This file is not a ThangamOS backup."); }
    const full = dump && dump._app === "ThangamOS" && dump._kind === "full-backup" && dump.data;
    const legacy = dump && dump._app === "JewelOS" && dump.data;
    if (!full && !legacy) {
      return toast("This file is not a ThangamOS backup.");
    }
    pending = dump;
    const counts = Object.entries(dump.data).filter(([, v]) => Array.isArray(v) && v.length).map(([k, v]) => [LABELS[k] || k, v.length]);
    const crm = dump.crm ? Object.entries(dump.crm).filter(([, v]) => Array.isArray(v) && v.length).map(([k, v]) => ["Customers module · " + k, v.length]) : [];
    let m = $("fbModal");
    if (!m) {
      m = document.createElement("div"); m.className = "modal-backdrop"; m.id = "fbModal";
      m.addEventListener("click", e => { if (e.target === m) m.classList.remove("open"); });
      document.body.appendChild(m);
    }
    m.innerHTML = `<div class="modal fb-modal" role="dialog" aria-modal="true" aria-labelledby="fbTitle">
      <div class="modal-heading"><h2 id="fbTitle">Restore backup</h2><button data-fb="close" aria-label="Close">×</button></div>
      <p class="fb-meta"><b>${esc(dump.shop || "Shop")}</b> · made ${esc(new Date(dump._exported_at).toLocaleString("en-IN"))}${dump.device ? " on " + esc(dump.device) : ""}${legacy ? " · older JewelOS backup" : ""}</p>
      <div class="fb-counts">${counts.concat(crm).map(([k, n]) => `<div><span>${esc(k)}</span><b>${n}</b></div>`).join("") || "<p>This backup is empty.</p>"}</div>
      <ul class="fb-rules">
        <li>A safety copy of the data on this device is downloaded first.</li>
        <li>Nothing is deleted. A record here is only replaced when the backup's copy is newer.</li>
        <li>Restored records are uploaded to the cloud when online.</li>
      </ul>
      <div class="modal-actions"><button class="button secondary" data-fb="close">Cancel</button><button class="button primary" data-fb="go">Restore now</button></div></div>`;
    m.classList.add("open");
  }
  const newer = (a, b) => String(a?.updated_at || a?.updatedAt || "") > String(b?.updated_at || b?.updatedAt || "");
  async function restore(){
    const dump = pending; if (!dump) return;
    const btn = document.querySelector('[data-fb="go"]'); if (btn) { btn.disabled = true; btn.textContent = "Restoring…"; }
    try {
      const safety = await build();
      download(safety, `ThangamOS-before-restore_${stamp()}.json`);
      let added = 0, updated = 0, kept = 0;
      const keyOf = Object.fromEntries(defs().map(d => [d.name, d.key]));
      for (const [store, rows] of Object.entries(dump.data)) {
        const key = keyOf[store]; if (!key || !Array.isArray(rows)) continue;
        for (const row of rows) {
          const k = row && row[key]; if (k == null || k === "") { kept++; continue; }
          let cur = null; try { cur = await dbService.get(store, k); } catch (_) {}
          if (cur && !newer(row, cur)) { kept++; continue; }
          await dbService.put(store, row);
          cur ? updated++ : added++;
          if (SYNCED.has(store)) { try { await dbService.queue("upsert", store, String(k), null); } catch (_) {} }
        }
      }
      let crmAdded = 0; try { if (dump.crm) crmAdded = window.CRMData?.importAll?.(dump.crm) || 0; } catch (_) {}
      Object.entries(dump.prefs || {}).forEach(([k, v]) => { if (LS_KEYS.includes(k)) try { localStorage.setItem(k, v); } catch (_) {} });
      $("fbModal").classList.remove("open");
      toast(`Restored: ${added} added, ${updated} updated, ${kept} kept as they were${crmAdded ? `, ${crmAdded} customer-module records added` : ""}. Reloading…`);
      setTimeout(() => location.reload(), 1800);
    } catch (e) {
      console.error(e); toast("Restore stopped: " + e.message + ". Your safety copy was downloaded.");
      if (btn) { btn.disabled = false; btn.textContent = "Restore now"; }
    }
  }

  /* ---------- clear test data (offline testing only) ----------
     Keeps shop details and settings, staff and group definitions. Removes
     every bill, customer, order, reminder, rate and visit on this device, and
     the upload queue, so nothing from testing reaches the cloud later.
     Not offered once the app is connected to Supabase. */
  const CRM_KEY = "jewelos_prod_crm_v1";
  const cloudOn = () => !!(window.JewelCloud?.context?.() || {}).configured;
  async function clearTestData(){
    if (cloudOn()) return toast("Clear test data is only for offline testing. This device is connected to the cloud.");
    if (!isOwner()) return toast("Only the owner can clear test data.");
    const typed = prompt("Clear test data?\n\nThis removes every bill, customer, order, held bill, reminder, rate and visit on this device. Shop details and settings are kept.\nA full backup downloads first.\n\nType DELETE to continue.");
    if (typed !== "DELETE") return toast("Nothing was cleared.");
    try {
      download(await build(), `ThangamOS-before-clear_${stamp()}.json`);
      for (const d of defs()) if (d.name !== "settings") { try { await dbService.clear(d.name); } catch (_) {} }
      for (const n of ["sync_queue", "pos_drafts", "sync_conflicts"]) { try { await dbService.clear(n); } catch (_) {} }
      const cur = window.CRMData?.exportAll?.() || {}, empty = {};
      for (const [k, v] of Object.entries(cur)) {
        if (!Array.isArray(v)) { empty[k] = k === "queue" ? null : v; continue; }
        empty[k] = k === "staff" ? v : k === "groups" ? v.map(g => Array.isArray(g.members) ? { ...g, members: [] } : g) : [];
      }
      try { localStorage.setItem(CRM_KEY, JSON.stringify(empty)); } catch (_) {}
      ["thangamos_vcf_imports", "thangamos_reminder_alert_day", "thangamos_pc_rate10", "thangamos_sync_refused"].forEach(k => { try { localStorage.removeItem(k); } catch (_) {} });
      toast("Test data cleared. Reloading…");
      setTimeout(() => location.reload(), 1200);
    } catch (e) { console.error(e); toast("Could not clear: " + e.message); }
  }

  /* ---------- buttons: Settings card and Home page ---------- */
  function renderLast(){
    const el = $("fbLast"); if (!el) return;
    let t = null; try { t = localStorage.getItem("thangamos_last_full_backup"); } catch (_) {}
    const days = t ? Math.floor((Date.now() - new Date(t)) / 864e5) : null;
    el.innerHTML = t ? `Last full backup: ${new Date(t).toLocaleString("en-IN")}${days >= 7 ? ` · <b class="fb-warn">${days} days ago — take a new one</b>` : ""}` : `<b class="fb-warn">No full backup taken on this device yet</b>`;
  }
  function wire(){
    const bk = $("bl-backupBtn"), rs = $("bl-restoreBtn");
    if (bk) { bk.textContent = "Download full backup"; bk.onclick = backup; }
    if (rs) { rs.textContent = "Restore backup"; rs.onclick = pickRestore; }
    const card = bk?.closest(".settings-card");
    if (rs && !$("fbClear") && !cloudOn() && isOwner()) {
      const c = document.createElement("button"); c.className = "button secondary fb-danger"; c.id = "fbClear"; c.dataset.fb = "clear"; c.textContent = "Clear test data";
      c.title = "Offline testing only: removes bills, customers and other entries on this device";
      rs.insertAdjacentElement("afterend", c);
    }
    if (card && !$("fbLast")) {
      const note = card.querySelector(".setting-note");
      if (note) note.textContent = "One file with every module: sales, customers, repairs, orders, day-end, day rates and settings. Owner or manager only. Sign-in details are never included.";
      const p = document.createElement("div"); p.className = "setting-note"; p.id = "fbLast"; card.appendChild(p);
    }
    const heading = $("todayPage")?.querySelector(".heading-actions");
    if (heading && !heading.querySelector('[data-fb="backup"]') && isOwner()) {
      const b = document.createElement("button"); b.className = "button secondary"; b.dataset.fb = "backup"; b.textContent = "Backup all data";
      heading.appendChild(b);
    }
    renderLast();
  }
  document.addEventListener("click", e => {
    const t = e.target.closest("[data-fb]"); if (!t) return;
    const a = t.dataset.fb;
    if (a === "backup") backup();
    else if (a === "close") $("fbModal")?.classList.remove("open");
    else if (a === "go") restore();
    else if (a === "clear") clearTestData();
  });
  // settings-extra.js wires its own (older) buttons at +100 ms; take them over after that.
  const start = () => setTimeout(wire, 400);
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
  window.addEventListener("jewelcloud-context", () => setTimeout(wire, 50));
  window.FullBackup = { backup, pickRestore, build, clearTestData };
})();
