"use strict";
/* Shop identity on screen and on bills.
   - The round badge shows the shop's initials (from Settings → Shop name).
   - Home page banner when the bill heading is missing the address or phone.
   - "Shop details for bills" form gets a live preview of the A4 bill heading.
   Bills read name, address, phone, GSTIN and logo from Settings every time
   they print, so a change there shows on new bills and reprints. */
(function(){
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[c]));
  const settings = () => window.Billing?.settings || {};
  function initials(name){
    const w = String(name || "").replace(/[^A-Za-z஀-௿\s]/g, " ").split(/\s+/).filter(x => x && !/^(jewell?ery|jewellers?|and|&)$/i.test(x));
    return ((w[0] || "S")[0] + (w[1] ? w[1][0] : "")).toUpperCase();
  }
  function isOwner(){ const c = window.JewelCloud?.context?.() || {}; return !c.configured || c.mode === "admin" || c.role === "owner" || c.role === "manager"; }
  function missing(s){
    const out = [];
    if (!String(s.shop || "").trim()) out.push("shop name");
    if (!String(s.address || "").trim() || /^tamil nadu$/i.test(String(s.address).trim())) out.push("address");
    if (!String(s.phone || "").trim()) out.push("phone");
    return out;
  }
  function refresh(){
    const s = settings(), ini = initials(s.shop);
    document.querySelectorAll(".brand-mark, .simple-mark, .login-brand > span").forEach(el => { el.textContent = ini; el.title = s.shop || ""; });
    // The "Complete the bill heading" banner is switched off for now (A4 bill not in use).
    // Shop details can still be added any time from Settings → Shop details & billing.
    $("shopSetup")?.remove();
  }

  /* ---------- live preview inside "Shop details for bills" ---------- */
  function preview(form){
    const v = n => form.querySelector(`[name="${n}"]`)?.value?.trim() || "";
    const box = form.querySelector("#shopPreview"); if (!box) return;
    const gst = v("gstin");
    box.innerHTML = `<p class="sp-kicker">How the bill heading will print</p>
      <div class="sp-head"><div class="sp-name">${esc(v("shop") || "Shop name")}</div>
        ${v("address") ? `<div>${esc(v("address"))}</div>` : `<div class="sp-miss">Address not added</div>`}
        ${v("phone") ? `<div>Ph: ${esc(v("phone"))}</div>` : `<div class="sp-miss">Phone not added</div>`}
        ${gst ? `<div class="sp-gst">GSTIN: ${esc(gst)}</div>` : `<div class="sp-note">No GSTIN — none is printed. GST bills need one.</div>`}
        ${gst && !/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/i.test(gst) ? `<div class="sp-miss">This GSTIN doesn't look complete (15 characters, like 33ABCDE1234F1Z5).</div>` : ""}
      </div>`;
  }
  new MutationObserver(() => {
    const shop = document.querySelector('.modal input[name="shop"]');
    const grid = shop?.closest(".form-grid");
    if (!grid || grid.querySelector("#shopPreview")) return;
    const box = document.createElement("div"); box.id = "shopPreview"; box.className = "full shop-preview";
    grid.prepend(box);
    grid.addEventListener("input", () => preview(grid));
    preview(grid);
  }).observe(document.body, { childList: true, subtree: true });

  document.addEventListener("click", e => { if (e.target.closest('[data-shopsetup="open"]')) window.BillingSettings?.openBilling?.(); });
  window.addEventListener("shop-settings-changed", () => setTimeout(refresh, 30));
  const start = () => { refresh(); setTimeout(refresh, 1500); };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
  window.ShopIdentity = { refresh, initials };
})();
