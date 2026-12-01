/* SMMPRO — frontend */

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const fmt = (n) => String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
const money = (n) => fmt(n) + " so'm";

const dt = (s) =>
  s
    ? new Date(s).toLocaleString("ru-RU", { day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" })
    : "—";

const IG_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r="1.2" fill="currentColor" stroke="none"/></svg>';
const TT_SVG = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M16 3c.4 2.5 2 4.2 4.5 4.4v3c-1.7.1-3.2-.4-4.6-1.4v6.6c0 4.2-3.2 6.7-6.7 5.9-2.6-.6-4.4-3-4.1-5.7.3-3 3-5.1 6-4.8v3.1c-.5-.2-1-.3-1.5-.3-1.6 0-2.8 1.2-2.8 2.8s1.3 2.8 2.9 2.7c1.5 0 2.5-1.1 2.5-2.7V3h3.8z"/></svg>';
const YT_SVG = '<svg viewBox="0 0 24 24"><rect x="2" y="5" width="20" height="14" rx="4.5" fill="currentColor"/><path d="M10 9.2l5.5 2.8L10 14.8z" fill="#fff"/></svg>';
const TG_SVG = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M21.9 4.3 18.7 20c-.2 1-.9 1.3-1.8.8l-5-3.7-2.4 2.3c-.3.3-.5.5-1 .5l.4-5.1L18 6.4c.4-.4-.1-.6-.6-.2L6.5 13.2l-4.9-1.5c-1-.3-1-1 .2-1.5L20.5 3c.9-.3 1.7.2 1.4 1.3z"/></svg>';

const PLATFORMS = {
  instagram: { label: "Instagram", cls: "ig", icon: IG_SVG, hint: "Masalan: https://instagram.com/p/..." },
  tiktok: { label: "TikTok", cls: "tt", icon: TT_SVG, hint: "Masalan: https://tiktok.com/@profil/video/..." },
  youtube: { label: "YouTube", cls: "yt", icon: YT_SVG, hint: "Masalan: https://youtube.com/watch?v=..." },
  telegram: { label: "Telegram", cls: "tg", icon: TG_SVG, hint: "Masalan: https://t.me/kanal yoki https://t.me/kanal/12" },
};

const STATUS_LABELS = {
  pending: "Kutilmoqda",
  processing: "Bajarilmoqda",
  completed: "Bajarildi",
  partial: "Qismiy",
  canceled: "Bekor qilindi",
  approved: "Tasdiqlandi",
  rejected: "Rad etildi",
};

const METHOD_LABELS = { payme: "Payme", click: "Click", uzum: "Uzum Bank", card: "Karta o'tkazmasi", crypto: "USDT (TRC20)" };

const state = {
  user: null,
  services: [],
  settings: {},
  tab: "new",
  adminTab: "deposits",
  filter: { platform: "instagram", category: "all" },
  pendingService: null,
};

/* ---------------------------------- api ---------------------------------- */

async function api(path, options = {}) {
  const opts = { method: options.method || "GET", headers: {}, credentials: "same-origin" };
  if (options.body !== undefined) {
    opts.headers["Content-Type"] = "application/json";
    opts.body = JSON.stringify(options.body);
  }
  const res = await fetch(path, opts);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || "Xatolik yuz berdi.");
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

function toast(message, type = "") {
  const root = $("#toast-root");
  const node = document.createElement("div");
  node.className = "toast " + type;
  node.textContent = message;
  root.appendChild(node);
  setTimeout(() => node.remove(), 4200);
}

/* -------------------------------- modal ---------------------------------- */

function openModal(html, wide = false) {
  $("#modal-root").innerHTML = `<div class="modal-backdrop"><div class="modal ${wide ? "wide" : ""}">${html}</div></div>`;
  $("#modal-root .modal-backdrop").addEventListener("click", (e) => {
    if (e.target.classList.contains("modal-backdrop")) closeModal();
  });
  $$("[data-close]", $("#modal-root")).forEach((b) => b.addEventListener("click", closeModal));
}

function closeModal() {
  $("#modal-root").innerHTML = "";
}

/* -------------------------------- header --------------------------------- */

function renderHeader() {
  const box = $("#header-actions");
  if (state.user) {
    box.innerHTML = `
      <a class="btn btn-ghost btn-sm" href="#/dashboard">${money(state.user.balance)}</a>
      <a class="btn btn-primary btn-sm" href="#/dashboard">Kabinet</a>
      ${state.user.role === "admin" ? '<a class="btn btn-soft btn-sm" href="#/admin">Admin</a>' : ""}
    `;
  } else {
    box.innerHTML = `
      <button class="btn btn-ghost btn-sm" data-auth="login">Kirish</button>
      <button class="btn btn-primary btn-sm" data-auth="register">Ro'yxatdan o'tish</button>
    `;
  }
}

/* ---------------------------- auth modals -------------------------------- */

function openAuth(mode = "login") {
  const isLogin = mode === "login";
  openModal(`
    <div class="modal-head">
      <h3>${isLogin ? "Kabinetga kirish" : "Ro'yxatdan o'tish"}</h3>
      <button class="modal-close" data-close>&times;</button>
    </div>
    <div id="auth-error"></div>
    <form id="auth-form">
      ${isLogin ? "" : '<div class="field"><label>Ism</label><input class="input" name="name" placeholder="Ismingiz" /></div>'}
      <div class="field"><label>Email</label><input class="input" name="email" type="email" required placeholder="email@misol.uz" /></div>
      <div class="field"><label>Parol</label><input class="input" name="password" type="password" required minlength="6" placeholder="Kamida 6 belgi" /></div>
      <button class="btn btn-primary btn-block" type="submit">${isLogin ? "Kirish" : "Hisob yaratish"}</button>
    </form>
    <div class="auth-switch">
      ${isLogin ? "Hisobingiz yo'qmi?" : "Hisobingiz bormi?"}
      <button data-switch="${isLogin ? "register" : "login"}">${isLogin ? "Ro'yxatdan o'tish" : "Kirish"}</button>
    </div>
  `);

  $("[data-switch]", $("#modal-root")).addEventListener("click", (e) => openAuth(e.target.dataset.switch));

  $("#auth-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const form = new FormData(e.target);
    const btn = $("button[type=submit]", e.target);
    btn.disabled = true;
    try {
      const body = Object.fromEntries(form.entries());
      const data = await api("/api/auth/" + (isLogin ? "login" : "register"), { method: "POST", body });
      state.user = data.user;
      closeModal();
      renderHeader();
      toast(isLogin ? "Xush kelibsiz!" : "Hisobingiz yaratildi!", "ok");
      if (state.pendingService) {
        const service = state.pendingService;
        state.pendingService = null;
        openOrderModal(service);
      } else if (location.hash.startsWith("#/")) {
        route();
      }
    } catch (err) {
      $("#auth-error").innerHTML = `<div class="form-error">${esc(err.message)}</div>`;
      btn.disabled = false;
    }
  });
}

/* --------------------------- landing catalogue ---------------------------- */

function renderLandingServices() {
  const tabs = $("#platform-tabs");
  const chips = $("#category-chips");
  const grid = $("#service-grid");
  if (!grid) return;

  $("#stat-services").textContent = state.services.length || 34;

  const platforms = Object.keys(PLATFORMS);
  tabs.innerHTML = platforms
    .map(
      (p) => `<button class="tab ${state.filter.platform === p ? "active" : ""}" data-platform="${p}">
        <span class="ico ico-${PLATFORMS[p].cls}">${PLATFORMS[p].icon}</span>${PLATFORMS[p].label}</button>`
    )
    .join("");

  const platformServices = state.services.filter((s) => s.platform === state.filter.platform);
  const categories = ["all", ...new Set(platformServices.map((s) => s.category))];
  chips.innerHTML = categories
    .map(
      (c) => `<button class="chip ${state.filter.category === c ? "active" : ""}" data-category="${esc(c)}">${
        c === "all" ? "Barchasi" : esc(c)
      }</button>`
    )
    .join("");

  const visible = platformServices.filter(
    (s) => state.filter.category === "all" || s.category === state.filter.category
  );

  grid.innerHTML = visible.length
    ? visible
        .map(
          (s) => `
      <article class="service-card">
        <div class="service-top">
          <span class="ico ico-${PLATFORMS[s.platform].cls}">${PLATFORMS[s.platform].icon}</span>
          <h3>${esc(s.name)}</h3>
        </div>
        <p class="service-desc">${esc(s.description || "")}</p>
        <div class="service-meta">
          <div class="service-price">${money(s.rate)}<small>1 000 dona uchun</small></div>
          <div class="service-limits">min ${fmt(s.min)}<br />maks ${fmt(s.max)}</div>
        </div>
        <button class="btn btn-soft btn-sm btn-block" data-order="${s.id}">Buyurtma berish</button>
      </article>`
        )
        .join("")
    : '<div class="empty-state">Bu bo\'limda xizmat topilmadi.</div>';

  tabs.onclick = (e) => {
    const btn = e.target.closest("[data-platform]");
    if (!btn) return;
    state.filter = { platform: btn.dataset.platform, category: "all" };
    renderLandingServices();
  };
  chips.onclick = (e) => {
    const btn = e.target.closest("[data-category]");
    if (!btn) return;
    state.filter.category = btn.dataset.category;
    renderLandingServices();
  };
  grid.onclick = (e) => {
    const btn = e.target.closest("[data-order]");
    if (!btn) return;
    const service = state.services.find((s) => s.id === Number(btn.dataset.order));
    if (service) startOrder(service);
  };
}

function startOrder(service) {
  if (!state.user) {
    state.pendingService = service;
    toast("Buyurtma berish uchun avval tizimga kiring", "");
    openAuth("login");
    return;
  }
  openOrderModal(service);
}

function openOrderModal(service) {
  const platform = PLATFORMS[service.platform];
  openModal(`
    <div class="modal-head">
      <div>
        <h3>${esc(service.name)}</h3>
        <p class="muted small" style="margin:4px 0 0">${money(service.rate)} / 1 000 dona</p>
      </div>
      <button class="modal-close" data-close>&times;</button>
    </div>
    <div id="order-modal-error"></div>
    <form id="quick-order">
      <div class="field">
        <label>Havola</label>
        <input class="input" name="link" required placeholder="${esc(platform.hint)}" />
      </div>
      <div class="field">
        <label>Miqdor (${fmt(service.min)} — ${fmt(service.max)})</label>
        <input class="input" name="quantity" type="number" min="${service.min}" max="${service.max}" value="${service.min}" required />
      </div>
      <div class="price-preview"><span>Jami:</span><b id="qo-price">${money(Math.ceil((service.rate * service.min) / 1000))}</b></div>
      <div class="hint" style="margin-bottom:12px">Balans: <b>${money(state.user.balance)}</b></div>
      <button class="btn btn-primary btn-block" type="submit">Buyurtma berish</button>
    </form>
  `);

  const form = $("#quick-order");
  form.quantity.addEventListener("input", () => {
    const qty = Number(form.quantity.value) || 0;
    $("#qo-price").textContent = money(Math.ceil((service.rate * qty) / 1000));
  });

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = $("button[type=submit]", form);
    btn.disabled = true;
    try {
      const data = await api("/api/orders", {
        method: "POST",
        body: { serviceId: service.id, link: form.link.value.trim(), quantity: Number(form.quantity.value) },
      });
      state.user.balance = data.balance;
      closeModal();
      toast(`Buyurtma #${data.order.id} qabul qilindi!`, "ok");
      renderHeader();
      if (location.hash.includes("dashboard")) {
        state.tab = "orders";
        route();
      }
    } catch (err) {
      $("#order-modal-error").innerHTML = `<div class="form-error">${esc(err.message)}</div>`;
      btn.disabled = false;
    }
  });
}

/* -------------------------------- dashboard ------------------------------- */

const TITLES = {
  new: "Yangi buyurtma",
  orders: "Buyurtmalarim",
  deposit: "Balansni to'ldirish",
  profile: "Profil",
  admin: "Admin panel",
};

function sidebar() {
  const tab = state.tab;
  const items = [
    ["new", "＋", "Yangi buyurtma"],
    ["orders", "▤", "Buyurtmalarim"],
    ["deposit", "₸", "Balansni to'ldirish"],
    ["profile", "◍", "Profil"],
  ];
  if (state.user.role === "admin") items.push(["admin", "⚙", "Admin panel"]);

  return `
    <aside class="dash-side">
      <div class="dash-user">
        <span class="avatar">${esc((state.user.name || state.user.email)[0].toUpperCase())}</span>
        <div><b>${esc(state.user.name || "Mijoz")}</b><small>${esc(state.user.email)}</small></div>
      </div>
      <nav class="dash-nav">
        ${items.map(([key, icon, label]) => `<a href="#/dashboard/${key}" class="${tab === key ? "active" : ""}" data-goto="${key}"><span class="ni">${icon}</span>${label}</a>`).join("")}
      </nav>
      <div class="dash-side-foot">
        <a class="btn btn-ghost btn-sm btn-block" href="#/">← Saytga qaytish</a>
        <button class="btn btn-ghost btn-sm btn-block" id="logout-btn" style="margin-top:8px">Chiqish</button>
      </div>
    </aside>`;
}

function renderDashboard() {
  if (!state.user) {
    location.hash = "#/";
    openAuth("login");
    return;
  }
  const tab = state.tab;
  $("#landing").hidden = true;
  const app = $("#app");
  app.hidden = false;
  app.innerHTML = `
    <div class="dash">
      ${sidebar()}
      <div class="dash-main">
        <div class="dash-top">
          <h1>${TITLES[tab] || "Kabinet"}</h1>
          <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center">
            <div class="balance-chip"><div><small>Balans</small><b>${money(state.user.balance)}</b></div></div>
            <button class="btn btn-primary btn-sm" data-goto="deposit">+ To'ldirish</button>
          </div>
        </div>
        <div id="dash-body"></div>
      </div>
    </div>`;

  const body = $("#dash-body");
  if (tab === "admin") return renderAdmin(body);
  if (tab === "orders") return renderOrders(body);
  if (tab === "deposit") return renderDeposit(body);
  if (tab === "profile") return renderProfile(body);
  return renderNewOrder(body);
}

function bindDashNav() {
  $("#app").addEventListener("click", (e) => {
    const go = e.target.closest("[data-goto]");
    if (go) {
      e.preventDefault();
      state.tab = go.dataset.goto;
      location.hash = "#/dashboard/" + state.tab;
      renderDashboard();
    }
    if (e.target.id === "logout-btn") doLogout();
  });
}

async function doLogout() {
  try {
    await api("/api/auth/logout", { method: "POST" });
  } catch {}
  state.user = null;
  renderHeader();
  location.hash = "#/";
  route();
  toast("Tizimdan chiqdingiz.");
}

/* ------------------------------ new order -------------------------------- */

function renderNewOrder(body) {
  const platforms = Object.keys(PLATFORMS);
  body.innerHTML = `
    <div class="panel">
      <div class="panel-head"><h2>Buyurtma ma'lumotlari</h2><span class="muted small">${esc(state.settings.order_note || "")}</span></div>
      <form id="order-form">
        <div id="order-error"></div>
        <div class="panel-grid">
          <div class="field">
            <label>Platforma</label>
            <select class="select" id="of-platform">${platforms.map((p) => `<option value="${p}">${PLATFORMS[p].label}</option>`).join("")}</select>
          </div>
          <div class="field">
            <label>Xizmat</label>
            <select class="select" id="of-service"></select>
          </div>
        </div>
        <div class="field">
          <label>Havola (link)</label>
          <input class="input" id="of-link" placeholder="${esc(PLATFORMS.instagram.hint)}" required />
          <div class="hint" id="of-hint">${esc(PLATFORMS.instagram.hint)}</div>
        </div>
        <div class="panel-grid">
          <div class="field">
            <label>Miqdor</label>
            <input class="input" id="of-qty" type="number" required />
            <div class="hint" id="of-limits"></div>
          </div>
          <div class="field">
            <label>Narx</label>
            <div class="price-preview"><span><b id="of-price">0 so'm</b></span><span class="small muted" id="of-rate"></span></div>
          </div>
        </div>
        <button class="btn btn-primary btn-block" type="submit">Buyurtma berish</button>
      </form>
    </div>
    <div class="panel">
      <div class="panel-head"><h2>Foydali ma'lumot</h2></div>
      <ul class="muted small" style="margin:0;padding-left:18px;display:grid;gap:6px">
        <li>Buyurtma uchun akkaunt paroli kerak emas — faqat ochiq havola.</li>
        <li>Havola profilingiz ochiq (private emas) bo'lishi kerak.</li>
        <li>Buyurtma boshlangach bekor qilish uchun qo'llab-quvvatlashga yozing.</li>
        <li>Bajarilmagan buyurtma summasi balansga qaytariladi.</li>
      </ul>
    </div>`;

  const platformSel = $("#of-platform");
  const serviceSel = $("#of-service");
  const qty = $("#of-qty");
  const link = $("#of-link");

  function fillServices() {
    const platform = platformSel.value;
    const list = state.services.filter((s) => s.platform === platform);
    const groups = {};
    for (const s of list) (groups[s.category] ||= []).push(s);
    serviceSel.innerHTML = Object.entries(groups)
      .map(
        ([cat, items]) =>
          `<optgroup label="${esc(cat)}">${items
            .map((s) => `<option value="${s.id}">${esc(s.name)} — ${money(s.rate)}/1000</option>`)
            .join("")}</optgroup>`
      )
      .join("");
    link.placeholder = PLATFORMS[platform].hint;
    $("#of-hint").textContent = PLATFORMS[platform].hint;
    const first = list[0];
    if (first) {
      qty.min = first.min;
      qty.max = first.max;
      qty.value = first.min;
      $("#of-limits").textContent = `Min ${fmt(first.min)} — Maks ${fmt(first.max)}`;
    }
    updatePrice();
  }

  function updatePrice() {
    const service = state.services.find((s) => s.id === Number(serviceSel.value));
    if (!service) return;
    qty.min = service.min;
    qty.max = service.max;
    $("#of-limits").textContent = `Min ${fmt(service.min)} — Maks ${fmt(service.max)}`;
    const amount = Math.ceil((service.rate * (Number(qty.value) || 0)) / 1000);
    $("#of-price").textContent = money(amount);
    $("#of-rate").textContent = `${money(service.rate)} / 1000`;
  }

  platformSel.addEventListener("change", fillServices);
  serviceSel.addEventListener("change", updatePrice);
  qty.addEventListener("input", updatePrice);
  fillServices();

  $("#order-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = $("button[type=submit]", e.target);
    btn.disabled = true;
    try {
      const data = await api("/api/orders", {
        method: "POST",
        body: { serviceId: Number(serviceSel.value), link: link.value.trim(), quantity: Number(qty.value) },
      });
      state.user.balance = data.balance;
      renderHeader();
      toast(`Buyurtma #${data.order.id} qabul qilindi!`, "ok");
      state.tab = "orders";
      location.hash = "#/dashboard/orders";
      renderDashboard();
    } catch (err) {
      $("#order-error").innerHTML = `<div class="form-error">${esc(err.message)}</div>`;
      btn.disabled = false;
      if (err.data && err.data.needDeposit) {
        setTimeout(() => {
          state.tab = "deposit";
          location.hash = "#/dashboard/deposit";
          renderDashboard();
        }, 900);
      }
    }
  });
}

/* -------------------------------- orders --------------------------------- */

function statusPill(status) {
  return `<span class="pill ${esc(status)}">${esc(STATUS_LABELS[status] || status)}</span>`;
}

async function renderOrders(body) {
  body.innerHTML = '<div class="panel"><div class="muted">Yuklanmoqda...</div></div>';
  let orders = [];
  try {
    const data = await api("/api/orders");
    orders = data.orders;
  } catch (err) {
    body.innerHTML = `<div class="panel"><div class="form-error">${esc(err.message)}</div></div>`;
    return;
  }

  body.innerHTML = `
    <div class="panel">
      <div class="panel-head">
        <h2>Barcha buyurtmalar (${orders.length})</h2>
        <button class="btn btn-ghost btn-sm" id="refresh-orders">↻ Yangilash</button>
      </div>
      ${
        orders.length
          ? `<div class="table-wrap"><table class="tbl">
        <thead><tr><th>#</th><th>Xizmat</th><th>Havola</th><th>Miqdor</th><th>Summa</th><th>Holat</th><th>Sana</th></tr></thead>
        <tbody>${orders
          .map((o) => {
            const done = o.quantity - o.remains;
            const pct = o.status === "completed" ? 100 : Math.round((done / o.quantity) * 100);
            return `<tr>
              <td class="num">#${o.id}</td>
              <td>${esc(o.service_name)}</td>
              <td class="link-cell" title="${esc(o.link)}">${esc(o.link)}</td>
              <td class="num">${fmt(o.quantity)}</td>
              <td class="num">${money(o.charge)}</td>
              <td>${statusPill(o.status)}<div class="progress" style="margin-top:5px"><i style="width:${Math.min(100, pct)}%"></i></div><div class="progress-meta">${fmt(done)} / ${fmt(o.quantity)}</div></td>
              <td class="muted small">${dt(o.created_at)}</td>
            </tr>`;
          })
          .join("")}</tbody></table></div>`
          : '<div class="empty-state">Hali buyurtma berilmagan. «Yangi buyurtma» bo\'limidan boshlang.</div>'
      }
    </div>`;

  const refresh = $("#refresh-orders");
  if (refresh) refresh.addEventListener("click", () => renderOrders(body));
}

/* -------------------------------- deposit -------------------------------- */

const PAY_META = {
  payme: { sub: "onlayn to'lov", hint: "Payme ilovasi yoki karta orqali" },
  click: { sub: "onlayn to'lov", hint: "Click ilovasi orqali" },
  uzum: { sub: "karta o'tkazmasi", hint: "Uzum Bank kartasiga" },
  card: { sub: "karta o'tkazmasi", hint: "Uzcard / Humo kartasiga" },
  crypto: { sub: "kripto hamyon", hint: "USDT TRC20 tarmog'i" },
};

async function copyText(value, label = "Nusxa olindi") {
  try {
    await navigator.clipboard.writeText(String(value));
    toast(label, "ok");
  } catch {
    toast("Nusxalab bo'lmadi — qo'lda belgilang", "err");
  }
}

async function renderDeposit(body) {
  const minDeposit = Number(state.settings.min_deposit || 5000);
  let cfg = {};
  try {
    cfg = await api("/api/payments/config");
  } catch {}
  const methods = ["payme", "click", "uzum", "card", "crypto"];
  let currentMethod = cfg.payme?.live ? "payme" : cfg.click?.live ? "click" : "card";
  let pollTimer = null;

  const isOnline = (m) => m === "payme" || m === "click";
  const methodBadge = (m) => {
    if (m === "payme") return cfg.payme?.live ? "avtomatik" : "sozlanmagan";
    if (m === "click") return cfg.click?.live ? "avtomatik" : "sozlanmagan";
    return "avtomatik tekshiruv";
  };

  body.innerHTML = `
    <div class="panel">
      <div class="panel-head">
        <div><h2>Balansni to'ldirish</h2><span class="muted small">Minimal: ${money(minDeposit)}</span></div>
        <span class="pill approved" title="To'lovlar avtomatik tekshiriladi">🤖 Avtomatik tasdiqlash yoqilgan</span>
      </div>
      <form id="deposit-form">
        <div id="deposit-error"></div>
        <div class="field">
          <label>Summa (so'm)</label>
          <div class="amount-presets">
            ${[10000, 25000, 50000, 100000, 250000, 500000]
              .map((a) => `<button type="button" data-amount="${a}">${fmt(a)}</button>`)
              .join("")}
          </div>
          <input class="input" id="dep-amount" type="number" min="${minDeposit}" value="50000" required />
        </div>
        <div class="field">
          <label>To'lov usuli</label>
          <div class="method-grid" id="dep-methods">
            ${methods
              .map(
                (m) => `<button type="button" class="method ${m === currentMethod ? "active" : ""}" data-method="${m}">
                  <span class="method-dot ${isOnline(m) ? (m === "payme" ? "payme" : "click") : "manual"}"></span>
                  <b>${METHOD_LABELS[m]}</b>
                  <small>${PAY_META[m].sub}</small>
                  <em>${methodBadge(m)}</em></button>`
              )
              .join("")}
          </div>
        </div>
        <div class="field" id="dep-ref-field">
          <label>To'lov izohi / chek raqami</label>
          <input class="input" id="dep-ref" placeholder="Masalan: chek raqami, karta oxirgi 4 raqami va summa" />
          <div class="hint">Chek raqami va summani yozsangiz, tizim to'lovni avtomatik tasdiqlaydi.</div>
        </div>
        <button class="btn btn-primary btn-block" type="submit">To'lovni yaratish</button>
      </form>
      <div id="deposit-result"></div>
    </div>
    <div class="panel">
      <div class="panel-head"><h2>To'lovlar tarixi</h2><button class="btn btn-ghost btn-sm" id="dep-history-refresh">↻ Yangilash</button></div>
      <div id="deposit-history"><span class="muted small">Yuklanmoqda...</span></div>
    </div>`;

  function syncRefField() {
    const field = $("#dep-ref-field");
    if (!field) return;
    field.style.display = isOnline(currentMethod) ? "none" : "";
  }
  syncRefField();

  $("#dep-methods").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-method]");
    if (!btn) return;
    currentMethod = btn.dataset.method;
    $$("#dep-methods .method").forEach((m) => m.classList.toggle("active", m === btn));
    syncRefField();
  });
  $$(".amount-presets button").forEach((b) =>
    b.addEventListener("click", () => {
      $("#dep-amount").value = b.dataset.amount;
    })
  );

  function stopPolling() {
    if (pollTimer) clearInterval(pollTimer);
    pollTimer = null;
  }

  function paintStatus(id, status, autoReason) {
    const pill = $("#pay-status-pill");
    if (pill) pill.outerHTML = `<span id="pay-status-pill" class="pill ${esc(status)}">${esc(STATUS_LABELS[status] || status)}</span>`;
    const note = $("#pay-auto-note");
    if (note && autoReason) note.textContent = autoReason;
    if (status === "approved" || status === "rejected") {
      stopPolling();
      loadHistory();
      if (status === "approved") toast("To'lov tasdiqlandi — balans yangilandi", "ok");
    }
  }

  function startPolling(id) {
    stopPolling();
    let ticks = 0;
    pollTimer = setInterval(async () => {
      ticks += 1;
      try {
        const data = await api("/api/deposits/" + id);
        state.user.balance = data.balance;
        renderHeader();
        paintStatus(id, data.deposit.status, data.deposit.auto_reason);
        const chip = $(".dash-top .balance-chip b");
        if (chip) chip.textContent = money(state.user.balance);
      } catch {}
      if (ticks > 45) stopPolling();
    }, 4000);
  }

  $("#deposit-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = $("button[type=submit]", e.target);
    btn.disabled = true;
    $("#deposit-error").innerHTML = "";
    try {
      const data = await api("/api/deposits", {
        method: "POST",
        body: {
          amount: Number($("#dep-amount").value),
          method: currentMethod,
          reference: isOnline(currentMethod) ? "" : $("#dep-ref").value.trim(),
        },
      });
      const payment = data.payment;
      const auto = data.auto;
      const approved = data.deposit.status === "approved";
      const autoBox = auto
        ? `<div class="auto-verdict ${auto.status === "approved" ? "ok" : auto.status === "rejected" ? "err" : "wait"}">
             <b>${auto.status === "approved" ? "✓ Avtomatik tasdiqlandi" : auto.status === "rejected" ? "✕ Avtomatik rad etildi" : "⏳ Administrator tekshiruvi"}</b>
             <span>Ishonch: ${Math.round((auto.confidence || 0) * 100)}% · ${auto.engine === "ai" ? "AI" : "qoidalar"}</span>
             <small>${esc(auto.reason || "")}</small>
           </div>`
        : "";

      $("#deposit-result").innerHTML = `
        <div class="pay-card">
          <div class="pay-card-head">
            <div><small>To'lov raqami</small><b>#${data.deposit.id}</b></div>
            <span id="pay-status-pill" class="pill ${esc(data.deposit.status)}">${esc(STATUS_LABELS[data.deposit.status] || data.deposit.status)}</span>
          </div>
          <div class="pay-amount">${money(data.deposit.amount)}</div>
          ${payment.link ? `<a class="btn btn-primary btn-block" target="_blank" rel="noopener" href="${esc(payment.link)}">${esc(payment.label)} orqali to'lash →</a>` : ""}
          ${payment.account ? `<div class="copy-row"><code>${esc(payment.account)}</code><button class="btn btn-ghost btn-sm" id="copy-account">Nusxa olish</button></div>` : ""}
          <p class="pay-note">${esc(payment.note)}</p>
          ${autoBox}
          <p class="small muted" id="pay-auto-note"></p>
          <p class="small muted">To'lov holati har 4 soniyada avtomatik tekshiriladi. Balans tasdiqlangach yangilanadi.</p>
        </div>`;

      const copyBtn = $("#copy-account");
      if (copyBtn) copyBtn.addEventListener("click", () => copyText(payment.account));

      loadHistory();
      if (!approved) startPolling(data.deposit.id);
      state.user.balance += approved ? data.deposit.amount : 0;
      if (approved) {
        const me = await api("/api/me").catch(() => null);
        if (me) state.user = me.user;
        renderHeader();
        renderDashboard();
        return;
      }
    } catch (err) {
      $("#deposit-error").innerHTML = `<div class="form-error">${esc(err.message)}</div>`;
    }
    btn.disabled = false;
  });

  async function loadHistory() {
    try {
      const { deposits } = await api("/api/deposits");
      $("#deposit-history").innerHTML = deposits.length
        ? `<div class="table-wrap"><table class="tbl">
            <thead><tr><th>#</th><th>Summa</th><th>Usul</th><th>Holat</th><th>Kim tasdiqladi</th><th>Sana</th></tr></thead>
            <tbody>${deposits
              .map(
                (d) => `<tr><td class="num">#${d.id}</td><td class="num">${money(d.amount)}</td>
                <td>${METHOD_LABELS[d.method] || d.method}</td><td>${statusPill(d.status)}</td>
                <td class="small muted">${esc(
                  d.reviewed_by === "ai" ? "AI" : d.reviewed_by === "rules" ? "Qoidalar" : d.reviewed_by === "payme" ? "Payme" : d.reviewed_by === "click" ? "Click" : d.reviewed_by === "admin" ? "Admin" : "—"
                )}</td>
                <td class="muted small">${dt(d.created_at)}</td></tr>`
              )
              .join("")}</tbody></table></div>`
        : '<div class="empty-state">Hali to\'lov qilinmagan.</div>';
    } catch (err) {
      $("#deposit-history").innerHTML = `<div class="form-error">${esc(err.message)}</div>`;
    }
  }

  $("#dep-history-refresh").addEventListener("click", loadHistory);
  loadHistory();
}

/* -------------------------------- profile -------------------------------- */

function renderProfile(body) {
  body.innerHTML = `
    <div class="panel">
      <div class="panel-head"><h2>Profil ma'lumotlari</h2></div>
      <div class="panel-grid">
        <div><label class="muted small">Ism</label><div>${esc(state.user.name || "—")}</div></div>
        <div><label class="muted small">Email</label><div>${esc(state.user.email)}</div></div>
        <div><label class="muted small">Balans</label><div>${money(state.user.balance)}</div></div>
        <div><label class="muted small">Ro'yxatdan o'tgan</label><div>${dt(state.user.created_at)}</div></div>
      </div>
    </div>
    <div class="panel">
      <div class="panel-head"><h2>Parolni o'zgartirish</h2></div>
      <form id="password-form">
        <div id="pwd-msg"></div>
        <div class="panel-grid">
          <div class="field"><label>Joriy parol</label><input class="input" name="current" type="password" required /></div>
          <div class="field"><label>Yangi parol</label><input class="input" name="next" type="password" minlength="6" required /></div>
        </div>
        <button class="btn btn-primary" type="submit">Saqlash</button>
      </form>
    </div>`;

  $("#password-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const form = new FormData(e.target);
    try {
      await api("/api/me/password", { method: "POST", body: Object.fromEntries(form.entries()) });
      $("#pwd-msg").innerHTML = '<div class="form-success">Parol yangilandi.</div>';
      e.target.reset();
    } catch (err) {
      $("#pwd-msg").innerHTML = `<div class="form-error">${esc(err.message)}</div>`;
    }
  });
}

/* --------------------------------- admin --------------------------------- */

async function renderAdmin(body) {
  body.innerHTML = '<div class="panel"><div class="muted">Yuklanmoqda...</div></div>';
  let summary = {};
  try {
    const data = await api("/api/admin/summary");
    summary = data.summary;
  } catch (err) {
    body.innerHTML = `<div class="panel"><div class="form-error">${esc(err.message)}</div></div>`;
    return;
  }

  body.innerHTML = `
    <div class="stat-grid">
      <div class="stat"><small>Foydalanuvchilar</small><b>${fmt(summary.users)}</b></div>
      <div class="stat"><small>Buyurtmalar</small><b>${fmt(summary.orders)}</b></div>
      <div class="stat"><small>Kutilayotgan to'lovlar</small><b>${fmt(summary.pending_deposits)}</b></div>
      <div class="stat"><small>Umumiy aylanma</small><b>${money(summary.revenue)}</b></div>
    </div>
    <div class="panel">
      <div class="admin-tabs">
        ${[
          ["deposits", "To'lovlar"],
          ["orders", "Buyurtmalar"],
          ["users", "Foydalanuvchilar"],
          ["services", "Xizmatlar"],
          ["provider", "Provayder"],
          ["settings", "Sozlamalar"],
        ]
          .map(
            ([key, label]) => `<button data-admin-tab="${key}" class="${state.adminTab === key ? "active" : ""}">${label}</button>`
          )
          .join("")}
      </div>
      <div id="admin-body"><span class="muted small">Yuklanmoqda...</span></div>
    </div>`;

  $(".admin-tabs").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-admin-tab]");
    if (!btn) return;
    state.adminTab = btn.dataset.adminTab;
    $$("[data-admin-tab]").forEach((b) => b.classList.toggle("active", b === btn));
    renderAdminTab($("#admin-body"));
  });

  renderAdminTab($("#admin-body"));
}

async function renderAdminTab(box) {
  const tab = state.adminTab;
  box.innerHTML = '<span class="muted small">Yuklanmoqda...</span>';

  try {
    if (tab === "deposits") {
      const { deposits } = await api("/api/admin/deposits");
      const pending = deposits.filter((d) => d.status === "pending").length;
      box.innerHTML = `
        <div class="admin-toolbar">
          <span class="muted small">${pending} ta to'lov ko'rib chiqilishini kutmoqda</span>
          <button class="btn btn-soft btn-sm" id="ai-sweep">🤖 AI tekshiruvini ishga tushirish</button>
        </div>
        <div id="ai-sweep-result"></div>
        ${deposits.length
          ? `<div class="table-wrap"><table class="tbl">
          <thead><tr><th>#</th><th>Mijoz</th><th>Summa</th><th>Usul</th><th>Chek</th><th>Avto baho</th><th>Holat</th><th>Amallar</th></tr></thead>
          <tbody>${deposits
            .map((d) => {
              const conf = d.auto_confidence === null || d.auto_confidence === undefined ? null : Math.round(d.auto_confidence * 100);
              return `<tr>
              <td class="num">#${d.id}</td>
              <td class="small">${esc(d.user_email)}</td>
              <td class="num">${money(d.amount)}</td>
              <td>${METHOD_LABELS[d.method] || d.method}</td>
              <td class="small muted" title="${esc(d.auto_reason || "")}">${esc((d.reference || "—").slice(0, 40))}</td>
              <td class="small">${conf === null ? '<span class="muted">—</span>' : `<span class="ai-score ${d.auto_status}">${esc(d.auto_status || "?")} ${conf}%</span>`}</td>
              <td>${statusPill(d.status)}</td>
              <td>${
                d.status === "pending"
                  ? `<div class="row-actions">
                      <button class="btn btn-soft btn-sm" data-approve="${d.id}">Tasdiqlash</button>
                      <button class="btn btn-danger btn-sm" data-reject="${d.id}">Rad etish</button>
                      <button class="btn btn-ghost btn-sm" data-review="${d.id}">AI</button>
                     </div>`
                  : `<span class="muted small">${dt(d.confirmed_at)}</span>`
              }</td></tr>`;
            })
            .join("")}</tbody></table></div>`
          : '<div class="empty-state">To\'lovlar yo\'q.</div>'}`;

      const sweep = $("#ai-sweep");
      if (sweep)
        sweep.addEventListener("click", async () => {
          sweep.disabled = true;
          try {
            const data = await api("/api/admin/auto-review", { method: "POST" });
            const auto = data.results.filter((r) => r.applied && r.applied !== "pending").length;
            $("#ai-sweep-result").innerHTML = `<div class="form-success">Tekshirildi: ${data.results.length} ta so'rov, ${auto} tasi avtomatik hal qilindi (${data.ai ? "AI + qoidalar" : "qoidalar"}).</div>`;
            renderAdminTab(box);
          } catch (err) {
            toast(err.message, "err");
            sweep.disabled = false;
          }
        });

      box.onclick = async (e) => {
        const approve = e.target.closest("[data-approve]");
        const reject = e.target.closest("[data-reject]");
        const review = e.target.closest("[data-review]");
        if (!approve && !reject && !review) return;
        const el = approve || reject || review;
        const id = el.dataset.approve || el.dataset.reject || el.dataset.review;
        try {
          if (review) {
            const data = await api(`/api/admin/deposits/${id}/review`, { method: "POST" });
            toast(`AI qarori: ${data.verdict.decision} (${Math.round(data.verdict.confidence * 100)}%) — ${data.applied}`, "ok");
          } else {
            await api(`/api/admin/deposits/${id}/${approve ? "approve" : "reject"}`, { method: "POST" });
            toast(approve ? "To'lov tasdiqlandi, balans qo'shildi" : "To'lov rad etildi", "ok");
          }
          renderAdminTab(box);
        } catch (err) {
          toast(err.message, "err");
        }
      };
      return;
    }

    if (tab === "orders") {
      const { orders } = await api("/api/admin/orders");
      box.innerHTML = orders.length
        ? `<div class="table-wrap"><table class="tbl">
          <thead><tr><th>#</th><th>Mijoz</th><th>Xizmat</th><th>Miqdor</th><th>Summa</th><th>Holat</th><th>O'zgartirish</th></tr></thead>
          <tbody>${orders
            .map(
              (o) => `<tr>
              <td class="num">#${o.id}</td>
              <td class="small">${esc(o.user_email)}</td>
              <td class="small">${esc(o.service_name)}<div class="muted" style="font-size:11px">${esc(o.link)}</div></td>
              <td class="num">${fmt(o.quantity)}</td>
              <td class="num">${money(o.charge)}</td>
              <td>${statusPill(o.status)}<div class="progress" style="margin-top:5px"><i style="width:${Math.round(((o.quantity - o.remains) / o.quantity) * 100)}%"></i></div></td>
              <td><select class="mini-input" data-order-status="${o.id}">
                ${["pending", "processing", "completed", "partial", "canceled"]
                  .map((s) => `<option value="${s}" ${o.status === s ? "selected" : ""}>${STATUS_LABELS[s]}</option>`)
                  .join("")}
              </select></td></tr>`
            )
            .join("")}</tbody></table></div>`
        : '<div class="empty-state">Buyurtmalar yo\'q.</div>';

      box.onchange = async (e) => {
        const sel = e.target.closest("[data-order-status]");
        if (!sel) return;
        try {
          await api(`/api/admin/orders/${sel.dataset.orderStatus}/status`, {
            method: "POST",
            body: { status: sel.value },
          });
          toast("Buyurtma holati yangilandi", "ok");
        } catch (err) {
          toast(err.message, "err");
        }
      };
      return;
    }

    if (tab === "users") {
      const { users } = await api("/api/admin/users");
      box.innerHTML = `<div class="table-wrap"><table class="tbl">
        <thead><tr><th>#</th><th>Email</th><th>Ism</th><th>Balans</th><th>Rol</th><th>Balansni o'zgartirish</th></tr></thead>
        <tbody>${users
          .map(
            (u) => `<tr>
            <td class="num">${u.id}</td>
            <td class="small">${esc(u.email)}</td>
            <td class="small">${esc(u.name || "—")}</td>
            <td class="num">${money(u.balance)}</td>
            <td><span class="pill ${u.role === "admin" ? "approved" : "processing"}">${u.role}</span></td>
            <td><div class="row-actions">
              <input class="mini-input" type="number" placeholder="± summa" id="ub-${u.id}" />
              <button class="btn btn-ghost btn-sm" data-user-balance="${u.id}">Qo'llash</button>
            </div></td></tr>`
          )
          .join("")}</tbody></table></div>`;

      box.onclick = async (e) => {
        const btn = e.target.closest("[data-user-balance]");
        if (!btn) return;
        const id = btn.dataset.userBalance;
        const amount = Number($("#ub-" + id).value);
        if (!amount) return toast("Summa kiriting", "err");
        try {
          await api(`/api/admin/users/${id}/balance`, { method: "POST", body: { amount } });
          toast("Balans yangilandi", "ok");
          renderAdminTab(box);
        } catch (err) {
          toast(err.message, "err");
        }
      };
      return;
    }

    if (tab === "services") {
      const { services } = await api("/api/admin/services");
      box.innerHTML = `<div class="table-wrap"><table class="tbl">
        <thead><tr><th>#</th><th>Nomi</th><th>Provayder ID</th><th>Narx / 1000</th><th>Min</th><th>Maks</th><th>Faol</th><th></th></tr></thead>
        <tbody>${services
          .map(
            (s) => `<tr>
            <td class="num">${s.id}</td>
            <td class="small"><input class="mini-input" style="width:230px" value="${esc(s.name)}" id="sn-${s.id}" /></td>
            <td><input class="mini-input" style="width:110px" value="${esc(s.provider_service_id || "")}" id="sp-${s.id}" placeholder="provayder ID" /></td>
            <td><input class="mini-input" type="number" value="${s.rate}" id="sr-${s.id}" /></td>
            <td><input class="mini-input" style="width:80px" type="number" value="${s.min}" id="smin-${s.id}" /></td>
            <td><input class="mini-input" style="width:90px" type="number" value="${s.max}" id="smax-${s.id}" /></td>
            <td><input type="checkbox" ${s.active ? "checked" : ""} id="sa-${s.id}" /></td>
            <td><button class="btn btn-ghost btn-sm" data-save-service="${s.id}">Saqlash</button></td>
          </tr>`
          )
          .join("")}</tbody></table></div>`;

      box.onclick = async (e) => {
        const btn = e.target.closest("[data-save-service]");
        if (!btn) return;
        const id = btn.dataset.saveService;
        try {
          await api(`/api/admin/services/${id}`, {
            method: "POST",
            body: {
              name: $("#sn-" + id).value,
              provider_service_id: $("#sp-" + id).value.trim(),
              rate: Number($("#sr-" + id).value),
              min: Number($("#smin-" + id).value),
              max: Number($("#smax-" + id).value),
              active: $("#sa-" + id).checked,
            },
          });
          toast("Xizmat saqlandi", "ok");
          state.services = (await api("/api/services")).services;
          renderLandingServices();
        } catch (err) {
          toast(err.message, "err");
        }
      };
      return;
    }

    if (tab === "provider") {
      const info = await api("/api/admin/provider");
      box.innerHTML = `
        <div class="provider-card ${info.configured ? "on" : "off"}">
          <div>
            <b>${info.configured ? "Provayder ulangan" : "Provayder ulanmagan"}</b>
            <p class="small muted">${
              info.configured
                ? `Balans: ${info.balance !== null ? money(info.balance) : "—"} ${info.currency || ""} · Bog'langan xizmatlar: ${info.mapped ?? 0}`
                : "SMM_PROVIDER_URL va SMM_PROVIDER_KEY muhit o'zgaruvchilari orqali ulanadi."
            }</p>
            ${info.message ? `<p class="form-error">${esc(info.message)}</p>` : ""}
          </div>
          <button class="btn btn-soft btn-sm" id="provider-sync">Provayder xizmatlarini ko'rish</button>
        </div>
        <p class="hint">Buyurtmalar Provayder ulanganda real yetkaziladi. Har bir xizmatni «Xizmatlar» bo'limida provayder ID'si bilan bog'lang.</p>
        <div id="provider-services"></div>`;

      $("#provider-sync").addEventListener("click", async () => {
        const out = $("#provider-services");
        out.innerHTML = '<span class="muted small">Yuklanmoqda...</span>';
        try {
          const { services } = await api("/api/admin/provider/sync", { method: "POST" });
          out.innerHTML = `<div class="table-wrap"><table class="tbl">
            <thead><tr><th>ID</th><th>Nomi</th><th>Narx / 1000</th><th>Min</th><th>Maks</th></tr></thead>
            <tbody>${services
              .slice(0, 100)
              .map(
                (s) => `<tr><td class="num">${esc(s.service)}</td><td class="small">${esc(s.name)}</td>
                <td class="num">${esc(s.rate)}</td><td class="num">${esc(s.min)}</td><td class="num">${esc(s.max)}</td></tr>`
              )
              .join("")}</tbody></table></div>`;
        } catch (err) {
          out.innerHTML = `<div class="form-error">${esc(err.message)}</div>`;
        }
      });
      return;
    }

    if (tab === "settings") {
      const { settings } = await api("/api/admin/settings");
      const fields = [
        ["site_name", "Sayt nomi"],
        ["support_telegram", "Telegram (username)"],
        ["support_phone", "Telefon"],
        ["card_number", "Karta raqami (Uzcard/Humo)"],
        ["card_holder", "Karta egasi"],
        ["usdt_address", "USDT TRC20 hamyon"],
        ["min_deposit", "Minimal to'lov (so'm)"],
        ["payme_merchant_id", "Payme merchant ID"],
        ["payme_account_field", "Payme account maydoni (order_id)"],
        ["click_service_id", "Click service ID"],
        ["click_merchant_id", "Click merchant ID"],
        ["auto_approve_limit", "Avtomatik tasdiqlash limiti (so'm)"],
        ["auto_review_engine", "Avto tekshiruv: auto | rules | off"],
      ];
      box.innerHTML = `<form id="settings-form">
        <div class="settings-grid">
          ${fields
            .map(
              ([key, label]) =>
                `<div class="field"><label>${label}</label><input class="input" name="${key}" value="${esc(settings[key] || "")}" /></div>`
            )
            .join("")}
        </div>
        <div class="field"><label>Buyurtmalar haqida eslatma</label><textarea class="input" name="order_note" rows="2">${esc(settings.order_note || "")}</textarea></div>
        <button class="btn btn-primary" type="submit">Saqlash</button>
      </form>
      <p class="hint">Payme va Click merchant ma'lumotlari kiritilgach, to'lov sahifalariga havolalar avtomatik yaratiladi.</p>`;

      $("#settings-form").addEventListener("submit", async (e) => {
        e.preventDefault();
        try {
          const data = await api("/api/admin/settings", {
            method: "POST",
            body: Object.fromEntries(new FormData(e.target).entries()),
          });
          state.settings = data.settings;
          applySettings();
          toast("Sozlamalar saqlandi", "ok");
        } catch (err) {
          toast(err.message, "err");
        }
      });
    }
  } catch (err) {
    box.innerHTML = `<div class="form-error">${esc(err.message)}</div>`;
  }
}

/* -------------------------------- routing -------------------------------- */

function applySettings() {
  const s = state.settings || {};
  if (s.site_name) {
    $("#logo-text").textContent = s.site_name;
    const fl = $(".footer-logo");
    if (fl) fl.textContent = s.site_name;
  }
  if (s.support_phone) $("#footer-phone").textContent = s.support_phone;
  if (s.support_telegram) {
    const link = $("#footer-support");
    link.href = "https://t.me/" + s.support_telegram.replace(/^@/, "");
    link.target = "_blank";
    link.rel = "noopener";
  }
}

function showLanding() {
  $("#landing").hidden = false;
  $("#app").hidden = true;
  $("#app").innerHTML = "";
}

async function route() {
  const raw = location.hash.replace(/^#/, "").replace(/^\//, "");
  if (raw.includes("register")) {
    history.replaceState(null, "", "#/");
    showLanding();
    openAuth("register");
    return;
  }
  if (raw.includes("order")) {
    history.replaceState(null, "", "#/");
    showLanding();
    if (state.user) {
      state.tab = "new";
      location.hash = "#/dashboard/new";
    } else {
      openAuth("login");
    }
    return;
  }

  if (raw.startsWith("admin")) {
    if (!state.user) return openAuth("login");
    if (state.user.role !== "admin") {
      toast("Bu bo'lim faqat administrator uchun", "err");
      location.hash = "#/dashboard";
      return;
    }
    state.tab = "admin";
    renderDashboard();
    return;
  }

  if (raw.startsWith("dashboard")) {
    if (!state.user) {
      showLanding();
      openAuth("login");
      location.hash = "#/";
      return;
    }
    const tab = raw.split("/")[1];
    if (["new", "orders", "deposit", "profile"].includes(tab)) state.tab = tab;
    renderDashboard();
    return;
  }

  showLanding();
}

/* --------------------------------- init ---------------------------------- */

async function boot() {
  document.addEventListener("click", (e) => {
    const auth = e.target.closest("[data-auth]");
    if (auth) openAuth(auth.dataset.auth);
  });
  $$("#hero-order").forEach((b) =>
    b.addEventListener("click", (e) => {
      e.preventDefault();
      if (state.user) {
        state.tab = "new";
        location.hash = "#/dashboard/new";
      } else openAuth("register");
    })
  );
  $$("#cta-register").forEach((b) =>
    b.addEventListener("click", (e) => {
      e.preventDefault();
      if (state.user) {
        location.hash = "#/dashboard/new";
      } else openAuth("register");
    })
  );
  $$("[data-platform].platform-card").forEach((card) =>
    card.addEventListener("click", (e) => {
      e.preventDefault();
      state.filter = { platform: card.dataset.platform, category: "all" };
      renderLandingServices();
      document.getElementById("xizmatlar").scrollIntoView({ behavior: "smooth" });
    })
  );

  $("#year").textContent = new Date().getFullYear();

  try {
    const [me, services, settings] = await Promise.all([
      api("/api/me"),
      api("/api/services"),
      api("/api/settings"),
    ]);
    state.user = me.user;
    state.services = services.services;
    state.settings = settings.settings;
  } catch (err) {
    toast("Ma'lumotlarni yuklab bo'lmadi: " + err.message, "err");
  }

  applySettings();
  renderHeader();
  renderLandingServices();
  bindDashNav();
  window.addEventListener("hashchange", route);
  route();
}

boot();
