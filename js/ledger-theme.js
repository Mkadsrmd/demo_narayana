/* ThangamOS Ledger theme helper.
   1. Desktop: builds a top bar of module tabs. The left panel shows only the
      active module's pages. Clicks reuse the existing #mainNav buttons, so
      navigation logic in bridge.js is unchanged.
   2. Phones: tables are stacked cards, using each column name as data-label
      copied from the header row. Tables are rendered by JS and re-rendered
      often, so the DOM is watched and re-labelled. */
(function(){
  "use strict";

  /* ---------- module map (desktop tabs) ---------- */
  const MODULES = [
    { id:"home",      label:"Home",      pages:["home","daybook"] },
    { id:"sales",     label:"Sales",     pages:["pos","sales","accounts","places","estimates","orders","repairs","dayend"] },
    { id:"customers", label:"Customers", pages:["crmhub","customers","visit","followups","paymentfollowups","groups","campaigns"] },
    { id:"reports",   label:"Reports",   pages:["reports"] },
    { id:"settings",  label:"Settings",  pages:["settings"] }
  ];
  const DESKTOP = window.matchMedia("(min-width:761px)");
  let currentModule = "home";
  let lastPage = null;

  const navItem = page => document.querySelector('#mainNav .nav-item[data-page="' + page + '"]');
  const moduleOf = page => MODULES.find(m => m.pages.includes(page)) || null;
  /* Each module lives on its own HTML page; a tab for another module opens that page. */
  const MODULE_FILE = { home:"index.html", sales:"sales.html", customers:"crm.html", reports:"reports.html", settings:"reports.html" };

  /* ---------- module bar ---------- */
  function buildBar(){
    if (document.getElementById("ldModBar")) return;
    const bar = document.createElement("header");
    bar.id = "ldModBar";
    bar.className = "mod-bar";
    const brand = document.querySelector(".sidebar .brand");
    if (brand) bar.appendChild(brand.cloneNode(true));
    const tabs = document.createElement("nav");
    tabs.id = "ldModTabs";
    tabs.className = "mod-tabs";
    tabs.setAttribute("aria-label", "Modules");
    tabs.addEventListener("click", e => {
      const btn = e.target.closest("[data-mod]");
      if (btn) openModule(btn.dataset.mod);
    });
    bar.appendChild(tabs);
    document.body.prepend(bar);
  }

  function renderTabs(){
    const tabs = document.getElementById("ldModTabs");
    if (!tabs) return;
    const html = MODULES.map(m =>
      '<button type="button" class="mod-tab' + (m.id === currentModule ? ' active' : '') +
      '" data-mod="' + m.id + '">' + m.label + '</button>').join("");
    if (tabs.dataset.sig !== html) { tabs.dataset.sig = html; tabs.innerHTML = html; }
  }

  /* Show only the active module's pages in the panel. Only touch classes that
     actually change, so the class observer does not loop. */
  function filterPanel(){
    document.querySelectorAll("#mainNav .nav-item").forEach(n => {
      const m = moduleOf(n.dataset.page);
      const want = DESKTOP.matches && !!m && m.id !== currentModule;
      if (n.classList.contains("ld-hidden") !== want) n.classList.toggle("ld-hidden", want);
    });
  }

  function openModule(id){
    currentModule = id;
    const m = MODULES.find(x => x.id === id);
    const active = document.querySelector("#mainNav .nav-item.active")?.dataset.page;
    if (m && !m.pages.includes(active)) {
      const first = m.pages.map(navItem).find(n => n && !n.hidden);
      if (first) first.click();
      else { location.href = MODULE_FILE[m.id] + "?page=" + m.pages[0]; return; }
    }
    renderTabs();
    filterPanel();
  }

  function syncFromActive(){
    const page = document.querySelector("#mainNav .nav-item.active")?.dataset.page || null;
    if (page !== lastPage) {
      lastPage = page;
      const m = moduleOf(page);
      if (m) currentModule = m.id;
    }
    if (DESKTOP.matches) { buildBar(); renderTabs(); }
    else { const bar = document.getElementById("ldModBar"); if (bar) bar.hidden = true; }
    filterPanel();
  }

  /* ---------- tables as stacked cards (phones) ---------- */
  function labelTable(table){
    const heads = Array.from(table.querySelectorAll(":scope > thead th"))
      .map(th => th.textContent.trim());
    if (!heads.length) return;
    table.querySelectorAll(":scope > tbody > tr").forEach(tr => {
      Array.from(tr.children).forEach((td, i) => {
        if (td.tagName !== "TD" || td.hasAttribute("colspan")) return;
        if (!td.hasAttribute("data-label") && heads[i]) td.setAttribute("data-label", heads[i]);
      });
    });
  }

  function labelAll(){
    document.querySelectorAll(".table-scroll table, .table-card table").forEach(labelTable);
  }

  /* ---------- scheduling ---------- */
  let queued = false;
  function schedule(){
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; labelAll(); });
  }

  function start(){
    buildBar();
    syncFromActive();
    labelAll();

    // Re-label tables when pages re-render.
    new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true });

    // Follow navigation: react only when the active page changes.
    const nav = document.getElementById("mainNav");
    if (nav) new MutationObserver(syncFromActive)
      .observe(nav, { attributes: true, attributeFilter: ["class"], subtree: true });

    DESKTOP.addEventListener("change", syncFromActive);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
