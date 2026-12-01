import { Hono } from "hono";
import { getCookie, setCookie, deleteCookie } from "hono/cookie";
import { ensureSchema } from "./schema.js";
import {
  SESSION_COOKIE,
  createSession,
  getUserFromRequest,
  hashPassword,
  verifyPassword,
} from "./auth.js";
import { approveDeposit, refundOrder, rejectDeposit } from "./ledger.js";
import { paymentDetails, handlePayme, handleClickPrepare, handleClickComplete, paymeConfigured, clickConfigured } from "./payments.js";
import { reviewDeposit, sweepPendingDeposits } from "./review.js";
import {
  providerConfigured,
  providerAddOrder,
  providerBalance,
  providerCancel,
  providerServices,
  providerStatus,
  mapProviderStatus,
  logProvider,
} from "./provider.js";

const app = new Hono();

const PUBLIC_SETTING_KEYS = [
  "site_name",
  "support_telegram",
  "support_phone",
  "card_number",
  "card_holder",
  "usdt_address",
  "min_deposit",
  "order_note",
  "card_payment_note",
];

const PRIVATE_SETTING_KEYS = [
  "payme_merchant_id",
  "payme_account_field",
  "click_service_id",
  "click_merchant_id",
  "auto_review_engine",
  "auto_approve_limit",
];

const PLATFORM_LINKS = {
  instagram: /instagram\.com|instagr\.am/i,
  tiktok: /tiktok\.com/i,
  youtube: /youtube\.com|youtu\.be/i,
  telegram: /t\.me|telegram\.me|telegram\.org|tg\.me/i,
};

const STATUSES = ["pending", "processing", "completed", "partial", "canceled"];

const nowIso = () => new Date().toISOString();
const int = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.round(n) : NaN;
};

/* ------------------------------ middlewares ------------------------------ */

const buckets = new Map();
function rateLimit(key, limit, windowMs) {
  const now = Date.now();
  const entry = buckets.get(key);
  if (!entry || now > entry.reset) {
    buckets.set(key, { count: 1, reset: now + windowMs });
    return true;
  }
  entry.count += 1;
  return entry.count <= limit;
}

app.use("*", async (c, next) => {
  await ensureSchema(c.env);
  await next();
  c.header("X-Content-Type-Options", "nosniff");
  c.header("Referrer-Policy", "strict-origin-when-cross-origin");
  if (c.req.path.startsWith("/api/")) c.header("Cache-Control", "no-store");
});

async function currentUser(c) {
  return getUserFromRequest(c.env, getCookie(c, SESSION_COOKIE));
}

async function requireUser(c, next) {
  const user = await currentUser(c);
  if (!user) return c.json({ error: "Avval tizimga kiring." }, 401);
  c.set("user", user);
  await next();
}

async function requireAdmin(c, next) {
  const user = await currentUser(c);
  if (!user) return c.json({ error: "Avval tizimga kiring." }, 401);
  if (user.role !== "admin") return c.json({ error: "Ruxsat yo'q." }, 403);
  c.set("user", user);
  await next();
}

function setSessionCookie(c, token, expires) {
  const secure = new URL(c.req.url).protocol === "https:";
  setCookie(c, SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "Lax",
    path: "/",
    secure,
    expires: new Date(expires),
  });
}

function publicUser(user) {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    balance: user.balance,
    role: user.role,
    created_at: user.created_at,
  };
}

async function getSettings(env) {
  const rows = await env.DB.prepare("SELECT key, value FROM settings").all();
  const map = {};
  for (const row of rows.results || []) map[row.key] = row.value;
  return map;
}

async function getUser(env, id) {
  return env.DB.prepare("SELECT * FROM users WHERE id = ?").bind(id).first();
}

/* ---------------------------------- auth ---------------------------------- */

app.post("/api/auth/register", async (c) => {
  const ip = c.req.header("cf-connecting-ip") || "local";
  if (!rateLimit("reg:" + ip, 10, 60 * 60 * 1000)) {
    return c.json({ error: "Juda ko'p urinish. Bir soatdan so'ng qayta urinib ko'ring." }, 429);
  }
  const body = await c.req.json().catch(() => ({}));
  const email = String(body.email || "").trim().toLowerCase();
  const password = String(body.password || "");
  const name = String(body.name || "").trim();

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    return c.json({ error: "Email manzil noto'g'ri." }, 400);
  }
  if (password.length < 6) {
    return c.json({ error: "Parol kamida 6 belgidan iborat bo'lishi kerak." }, 400);
  }
  const existing = await c.env.DB.prepare("SELECT id FROM users WHERE email = ?").bind(email).first();
  if (existing) return c.json({ error: "Bu email allaqachon ro'yxatdan o'tgan." }, 409);

  const { hash, salt } = await hashPassword(password);
  const result = await c.env.DB.prepare(
    "INSERT INTO users (email, name, password_hash, password_salt, balance, role, created_at) VALUES (?, ?, ?, ?, 0, 'user', ?)"
  )
    .bind(email, name || email.split("@")[0], hash, salt, nowIso())
    .run();

  const userId = result.meta.last_row_id;
  const session = await createSession(c.env, userId);
  setSessionCookie(c, session.token, session.expires);
  const user = await getUser(c.env, userId);
  return c.json({ user: publicUser(user) });
});

app.post("/api/auth/login", async (c) => {
  const ip = c.req.header("cf-connecting-ip") || "local";
  if (!rateLimit("login:" + ip, 20, 10 * 60 * 1000)) {
    return c.json({ error: "Juda ko'p urinish. 10 daqiqadan so'ng qayta urinib ko'ring." }, 429);
  }
  const body = await c.req.json().catch(() => ({}));
  const email = String(body.email || "").trim().toLowerCase();
  const password = String(body.password || "");
  const user = await c.env.DB.prepare("SELECT * FROM users WHERE email = ?").bind(email).first();
  if (!user) return c.json({ error: "Email yoki parol xato." }, 401);
  const ok = await verifyPassword(password, user.password_salt, user.password_hash);
  if (!ok) return c.json({ error: "Email yoki parol xato." }, 401);

  const session = await createSession(c.env, user.id);
  setSessionCookie(c, session.token, session.expires);
  return c.json({ user: publicUser(user) });
});

app.post("/api/auth/logout", async (c) => {
  const token = getCookie(c, SESSION_COOKIE);
  if (token) {
    await c.env.DB.prepare("DELETE FROM sessions WHERE token = ?").bind(token).run();
  }
  deleteCookie(c, SESSION_COOKIE, { path: "/" });
  return c.json({ ok: true });
});

app.get("/api/me", async (c) => {
  const user = await currentUser(c);
  return c.json({ user: user ? publicUser(user) : null });
});

app.post("/api/me/password", requireUser, async (c) => {
  const user = c.get("user");
  const body = await c.req.json().catch(() => ({}));
  const current = String(body.current || "");
  const next = String(body.next || "");
  if (next.length < 6) return c.json({ error: "Yangi parol kamida 6 belgi bo'lishi kerak." }, 400);
  const dbUser = await getUser(c.env, user.id);
  const ok = await verifyPassword(current, dbUser.password_salt, dbUser.password_hash);
  if (!ok) return c.json({ error: "Joriy parol xato." }, 400);
  const { hash, salt } = await hashPassword(next);
  await c.env.DB.prepare("UPDATE users SET password_hash = ?, password_salt = ? WHERE id = ?")
    .bind(hash, salt, user.id)
    .run();
  return c.json({ ok: true });
});

/* -------------------------------- catalogue ------------------------------- */

app.get("/api/services", async (c) => {
  const rows = await c.env.DB.prepare(
    "SELECT id, platform, category, name, rate, min, max, description FROM services WHERE active = 1 ORDER BY id"
  ).all();
  return c.json({ services: rows.results || [] });
});

app.get("/api/settings", async (c) => {
  const map = await getSettings(c.env);
  const settings = {};
  for (const k of PUBLIC_SETTING_KEYS) settings[k] = map[k] ?? "";
  return c.json({ settings });
});

app.get("/api/payments/config", async (c) => {
  const settings = await getSettings(c.env);
  return c.json({
    payme: { merchant: Boolean(settings.payme_merchant_id), live: paymeConfigured(c.env) },
    click: { merchant: Boolean(settings.click_service_id && settings.click_merchant_id), live: clickConfigured(c.env, settings) },
    card: { live: Boolean(settings.card_number) },
    crypto: { live: Boolean(settings.usdt_address) },
    provider: { live: providerConfigured(c.env) },
    auto_review: settings.auto_review_engine || "auto",
  });
});

/* --------------------------------- orders --------------------------------- */

function progressOf(order) {
  const elapsed = (Date.now() - new Date(order.created_at).getTime()) / 1000;
  const duration = Math.max(120, Math.min(3600, 120 + order.quantity / 20));
  return Math.min(1, elapsed / duration);
}

async function refreshOrderProgress(env, orders) {
  for (const order of orders) {
    if (order.status !== "pending" && order.status !== "processing") continue;
    if (order.provider_order_id) continue;
    const progress = progressOf(order);
    const status = progress >= 1 ? "completed" : "processing";
    const remains = Math.max(0, Math.round(order.quantity * (1 - progress)));
    if (status !== order.status || remains !== order.remains) {
      await env.DB.prepare("UPDATE orders SET status = ?, remains = ?, updated_at = ? WHERE id = ?")
        .bind(status, remains, nowIso(), order.id)
        .run();
      order.status = status;
      order.remains = remains;
    }
  }
}

async function partialRefund(env, order, remains, note) {
  if (order.refunded) return;
  const refund = Math.max(0, Math.round((order.charge * remains) / order.quantity));
  await env.DB.batch([
    env.DB.prepare(
      "UPDATE orders SET status = 'partial', remains = 0, refunded = 1, updated_at = ?, note = ? WHERE id = ?"
    ).bind(nowIso(), note, order.id),
    refund > 0
      ? env.DB.prepare("UPDATE users SET balance = balance + ? WHERE id = ?").bind(refund, order.user_id)
      : env.DB.prepare("SELECT 1"),
  ]);
}

async function syncProviderOrders(env, orders) {
  if (!providerConfigured(env)) return;
  const withProvider = orders.filter(
    (o) => o.provider_order_id && ["pending", "processing"].includes(o.status)
  );
  if (withProvider.length) {
    try {
      const statuses = await providerStatus(env, withProvider.map((o) => o.provider_order_id));
      for (const order of withProvider) {
        const remote = statuses[order.provider_order_id];
        if (!remote) continue;
        const status = mapProviderStatus(remote.status) || order.status;
        const remains = remote.remains !== null ? remote.remains : order.remains;
        const startCount = remote.start_count !== null ? remote.start_count : order.start_count;

        if (status === "canceled") {
          await refundOrder(env, order, "provayder bekor qildi");
          order.status = "canceled";
          order.remains = 0;
          continue;
        }
        if (status === "partial") {
          await partialRefund(env, order, remains, "provayder qismiy bajardi");
          order.status = "partial";
          order.remains = 0;
          continue;
        }
        if (status !== order.status || remains !== order.remains || startCount !== order.start_count) {
          await env.DB.prepare(
            "UPDATE orders SET status = ?, remains = ?, start_count = ?, updated_at = ? WHERE id = ?"
          )
            .bind(status, remains, startCount, nowIso(), order.id)
            .run();
          order.status = status;
          order.remains = remains;
          order.start_count = startCount;
        }
      }
    } catch (err) {
      await logProvider(env, "status", false, String(err.message || err));
    }
  }

  // Provayderga yuborilmagan buyurtmalarni qayta urinish
  const unsent = orders.filter(
    (o) => !o.provider_order_id && o.status === "pending" && o.provider_service_id && Number(o.provider_attempts || 0) < 5
  );
  for (const order of unsent) {
    try {
      const providerOrderId = await providerAddOrder(env, {
        providerServiceId: order.provider_service_id,
        link: order.link,
        quantity: order.quantity,
      });
      await env.DB.prepare(
        "UPDATE orders SET provider_order_id = ?, provider_error = NULL, provider_attempts = provider_attempts + 1, status = 'processing', updated_at = ? WHERE id = ?"
      )
        .bind(providerOrderId, nowIso(), order.id)
        .run();
      order.provider_order_id = providerOrderId;
      order.status = "processing";
      await logProvider(env, "add", true, "qayta yuborildi", order.id, providerOrderId);
    } catch (err) {
      await env.DB.prepare(
        "UPDATE orders SET provider_error = ?, provider_attempts = provider_attempts + 1 WHERE id = ?"
      )
        .bind(String(err.message || err).slice(0, 300), order.id)
        .run();
      await logProvider(env, "add", false, String(err.message || err), order.id);
    }
  }
}

app.post("/api/orders", requireUser, async (c) => {
  const user = c.get("user");
  const body = await c.req.json().catch(() => ({}));
  const serviceId = int(body.serviceId);
  const quantity = int(body.quantity);
  const link = String(body.link || "").trim().slice(0, 500);

  const service = await c.env.DB.prepare("SELECT * FROM services WHERE id = ? AND active = 1").bind(serviceId).first();
  if (!service) return c.json({ error: "Xizmat topilmadi." }, 404);
  if (!link) return c.json({ error: "Havola (link) kiritilmadi." }, 400);
  const pattern = PLATFORM_LINKS[service.platform];
  if (pattern && !pattern.test(link)) {
    return c.json({ error: `Havola ${service.platform} uchun mos emas. Masalan: https://...` }, 400);
  }
  if (!Number.isFinite(quantity) || quantity < service.min || quantity > service.max) {
    return c.json({ error: `Miqdor ${service.min} va ${service.max} orasida bo'lishi kerak.` }, 400);
  }

  const charge = Math.max(100, Math.ceil((service.rate * quantity) / 1000));
  const fresh = await getUser(c.env, user.id);
  if (fresh.balance < charge) {
    return c.json({ error: "Balans yetarli emas. Iltimos, balansni to'ldiring.", needDeposit: true }, 400);
  }

  const useProvider = providerConfigured(c.env);
  if (useProvider && !service.provider_service_id) {
    return c.json(
      { error: "Bu xizmat provayderga ulanmagan. Administrator xizmatni provayder bilan bog'lashi kerak." },
      409
    );
  }

  let providerOrderId = null;
  if (useProvider) {
    try {
      providerOrderId = await providerAddOrder(c.env, {
        providerServiceId: service.provider_service_id,
        link,
        quantity,
      });
    } catch (err) {
      await logProvider(c.env, "add", false, String(err.message || err));
      return c.json({ error: `Provayder buyurtmani qabul qilmadi: ${err.message}` }, 502);
    }
  }

  const timestamp = nowIso();
  await c.env.DB.batch([
    c.env.DB.prepare("UPDATE users SET balance = balance - ? WHERE id = ?").bind(charge, user.id),
    c.env.DB.prepare(
      "INSERT INTO orders (user_id, service_id, link, quantity, charge, status, start_count, remains, provider_order_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?)"
    ).bind(
      user.id,
      service.id,
      link,
      quantity,
      charge,
      providerOrderId ? "processing" : "pending",
      quantity,
      providerOrderId,
      timestamp,
      timestamp
    ),
  ]);
  if (providerOrderId) await logProvider(c.env, "add", true, "buyurtma yaratildi", null, providerOrderId);

  const order = await c.env.DB.prepare("SELECT * FROM orders WHERE user_id = ? ORDER BY id DESC LIMIT 1")
    .bind(user.id)
    .first();
  const updated = await getUser(c.env, user.id);
  return c.json({ order, balance: updated.balance, provider: useProvider });
});

app.get("/api/orders", requireUser, async (c) => {
  const user = c.get("user");
  const rows = await c.env.DB.prepare(
    `SELECT o.*, s.name AS service_name, s.platform AS platform, s.provider_service_id AS provider_service_id
     FROM orders o JOIN services s ON s.id = o.service_id
     WHERE o.user_id = ? ORDER BY o.id DESC LIMIT 200`
  )
    .bind(user.id)
    .all();
  const orders = rows.results || [];
  if (providerConfigured(c.env)) {
    await syncProviderOrders(c.env, orders);
  } else {
    await refreshOrderProgress(c.env, orders);
  }
  return c.json({ orders });
});

/* -------------------------------- deposits -------------------------------- */

app.post("/api/deposits", requireUser, async (c) => {
  const user = c.get("user");
  const body = await c.req.json().catch(() => ({}));
  const amount = int(body.amount);
  const method = String(body.method || "");
  const reference = String(body.reference || "").trim().slice(0, 200);
  const settings = await getSettings(c.env);
  const minDeposit = Number(settings.min_deposit || 5000);

  if (!["payme", "click", "uzum", "card", "crypto"].includes(method)) {
    return c.json({ error: "To'lov usuli noto'g'ri." }, 400);
  }
  if (!Number.isFinite(amount) || amount < minDeposit || amount > 100000000) {
    return c.json({ error: `To'lov summasi ${minDeposit.toLocaleString("ru-RU")} so'mdan kam bo'lmasligi kerak.` }, 400);
  }

  const existing = await c.env.DB.prepare(
    "SELECT id FROM deposits WHERE user_id = ? AND status = 'pending' AND method = ? AND amount = ? ORDER BY id DESC LIMIT 1"
  )
    .bind(user.id, method, amount)
    .first();

  let id = existing?.id;
  if (!id) {
    const result = await c.env.DB.prepare(
      "INSERT INTO deposits (user_id, amount, method, status, reference, created_at) VALUES (?, ?, ?, 'pending', ?, ?)"
    )
      .bind(user.id, amount, method, reference || null, nowIso())
      .run();
    id = result.meta.last_row_id;
  } else if (reference) {
    await c.env.DB.prepare("UPDATE deposits SET reference = ? WHERE id = ?").bind(reference, id).run();
  }

  // Karta / Uzum / USDT uchun avtomatik tekshiruv (qoidalar + AI).
  // Payme va Click to'lovni gateway callback orqali o'zi tasdiqlaydi.
  let auto = null;
  if (["card", "uzum", "crypto"].includes(method)) {
    try {
      const verdict = await reviewDeposit(c.env, id, settings);
      if (verdict?.verdict) {
        auto = {
          status: verdict.applied,
          decision: verdict.verdict.decision,
          confidence: verdict.verdict.confidence,
          reason: verdict.verdict.reason,
          engine: verdict.verdict.engine,
        };
      }
    } catch (err) {
      console.error("auto review error:", err);
    }
  }

  const origin = new URL(c.req.url).origin;
  const details = paymentDetails(c.env, id, amount, settings, origin);
  const deposit = await c.env.DB.prepare("SELECT status, auto_status, auto_confidence, auto_reason FROM deposits WHERE id = ?")
    .bind(id)
    .first();

  return c.json({
    deposit: { id, amount, method, status: deposit?.status || "pending", auto_status: deposit?.auto_status || null },
    payment: details[method],
    auto,
  });
});

app.get("/api/deposits", requireUser, async (c) => {
  const user = c.get("user");
  const rows = await c.env.DB.prepare(
    `SELECT id, amount, method, status, reference, created_at, confirmed_at,
            auto_status, auto_confidence, auto_reason, reviewed_by
     FROM deposits WHERE user_id = ? ORDER BY id DESC LIMIT 100`
  )
    .bind(user.id)
    .all();
  return c.json({ deposits: rows.results || [] });
});

app.get("/api/deposits/:id", requireUser, async (c) => {
  const user = c.get("user");
  const id = int(c.req.param("id"));
  const deposit = await c.env.DB.prepare(
    "SELECT id, amount, method, status, reference, created_at, confirmed_at, auto_status, auto_confidence, auto_reason FROM deposits WHERE id = ? AND user_id = ?"
  )
    .bind(id, user.id)
    .first();
  if (!deposit) return c.json({ error: "To'lov topilmadi." }, 404);
  const fresh = await getUser(c.env, user.id);
  return c.json({ deposit, balance: fresh.balance });
});

/* --------------------------- payment gateways ----------------------------- */

app.post("/api/payme", async (c) => {
  const settings = await getSettings(c.env);
  const body = await handlePayme(c.env, c.req.raw, settings);
  return c.json(body);
});

app.post("/api/click/prepare", async (c) => {
  const settings = await getSettings(c.env);
  const body = await handleClickPrepare(c.env, c.req.raw, settings);
  return c.json(body);
});

app.post("/api/click/complete", async (c) => {
  const settings = await getSettings(c.env);
  const body = await handleClickComplete(c.env, c.req.raw, settings);
  return c.json(body);
});

app.get("/api/click/return", (c) => {
  return c.redirect("/#/dashboard/deposit");
});

/* --------------------------------- admin ---------------------------------- */

app.get("/api/admin/summary", requireAdmin, async (c) => {
  const row = await c.env.DB.prepare(
    `SELECT
      (SELECT COUNT(*) FROM users) AS users,
      (SELECT COUNT(*) FROM orders) AS orders,
      (SELECT COUNT(*) FROM deposits WHERE status = 'pending') AS pending_deposits,
      (SELECT COUNT(*) FROM deposits WHERE status = 'approved' AND reviewed_by IN ('ai','rules')) AS auto_approved,
      (SELECT COALESCE(SUM(charge), 0) FROM orders WHERE status != 'canceled') AS revenue,
      (SELECT COALESCE(SUM(amount), 0) FROM deposits WHERE status = 'approved') AS deposits_total`
  ).first();
  return c.json({ summary: row });
});

app.get("/api/admin/deposits", requireAdmin, async (c) => {
  const status = c.req.query("status");
  const sql = `SELECT d.*, u.email AS user_email, u.balance AS user_balance
    FROM deposits d JOIN users u ON u.id = d.user_id
    ${status ? "WHERE d.status = ?" : ""} ORDER BY d.id DESC LIMIT 200`;
  const stmt = c.env.DB.prepare(sql);
  const rows = await (status ? stmt.bind(status) : stmt).all();
  return c.json({ deposits: rows.results || [] });
});

app.post("/api/admin/deposits/:id/approve", requireAdmin, async (c) => {
  const id = int(c.req.param("id"));
  const ok = await approveDeposit(c.env, id, "admin", "Administrator tasdiqladi");
  if (!ok) return c.json({ error: "To'lov topilmadi yoki allaqachon ko'rib chiqilgan." }, 400);
  return c.json({ ok: true });
});

app.post("/api/admin/deposits/:id/reject", requireAdmin, async (c) => {
  const id = int(c.req.param("id"));
  const ok = await rejectDeposit(c.env, id, "admin", "Administrator rad etdi");
  if (!ok) return c.json({ error: "To'lov topilmadi yoki allaqachon ko'rib chiqilgan." }, 400);
  return c.json({ ok: true });
});

app.post("/api/admin/deposits/:id/review", requireAdmin, async (c) => {
  const id = int(c.req.param("id"));
  const settings = await getSettings(c.env);
  const deposit = await c.env.DB.prepare("SELECT * FROM deposits WHERE id = ?").bind(id).first();
  if (!deposit) return c.json({ error: "To'lov topilmadi." }, 404);
  if (deposit.status !== "pending") {
    await c.env.DB.prepare("UPDATE deposits SET status = 'pending', confirmed_at = NULL WHERE id = ?").bind(id).run();
  }
  const res = await reviewDeposit(c.env, id, settings);
  if (!res) return c.json({ error: "Tekshirib bo'lmadi." }, 400);

  if (res.verdict.decision === "approve" && res.verdict.confidence >= 0.6 && res.applied === "pending") {
    const ok = await approveDeposit(c.env, id, res.verdict.engine, res.verdict.reason);
    if (ok) res.applied = "approved";
  } else if (res.verdict.decision === "reject" && res.applied === "pending") {
    const ok = await rejectDeposit(c.env, id, res.verdict.engine, res.verdict.reason);
    if (ok) res.applied = "rejected";
  }

  return c.json({
    verdict: res.verdict,
    applied: res.applied,
    signals: res.signals,
  });
});

app.post("/api/admin/auto-review", requireAdmin, async (c) => {
  const settings = await getSettings(c.env);
  const results = await sweepPendingDeposits(c.env, settings);
  return c.json({ results, engine: settings.auto_review_engine || "auto", ai: Boolean(c.env.AI_API_KEY) });
});

app.get("/api/admin/reviews", requireAdmin, async (c) => {
  const rows = await c.env.DB.prepare(
    `SELECT r.*, d.amount, d.method, d.status AS deposit_status, u.email AS user_email
     FROM review_log r JOIN deposits d ON d.id = r.deposit_id JOIN users u ON u.id = d.user_id
     ORDER BY r.id DESC LIMIT 100`
  ).all();
  return c.json({ reviews: rows.results || [] });
});

app.get("/api/admin/orders", requireAdmin, async (c) => {
  const status = c.req.query("status");
  const sql = `SELECT o.*, s.name AS service_name, s.platform AS platform, u.email AS user_email
    FROM orders o JOIN services s ON s.id = o.service_id JOIN users u ON u.id = o.user_id
    ${status ? "WHERE o.status = ?" : ""} ORDER BY o.id DESC LIMIT 200`;
  const stmt = c.env.DB.prepare(sql);
  const rows = await (status ? stmt.bind(status) : stmt).all();
  return c.json({ orders: rows.results || [] });
});

app.post("/api/admin/orders/:id/status", requireAdmin, async (c) => {
  const id = int(c.req.param("id"));
  const body = await c.req.json().catch(() => ({}));
  const status = String(body.status || "");
  if (!STATUSES.includes(status)) return c.json({ error: "Holat noto'g'ri." }, 400);

  const order = await c.env.DB.prepare("SELECT * FROM orders WHERE id = ?").bind(id).first();
  if (!order) return c.json({ error: "Buyurtma topilmadi." }, 404);

  if (status === "canceled") {
    if (order.refunded) return c.json({ error: "Bu buyurtma allaqachon qaytarilgan." }, 400);
    if (order.provider_order_id && providerConfigured(c.env)) {
      try {
        await providerCancel(c.env, order.provider_order_id);
        await logProvider(c.env, "cancel", true, "admin bekor qildi", order.id, order.provider_order_id);
      } catch (err) {
        await logProvider(c.env, "cancel", false, String(err.message || err), order.id, order.provider_order_id);
        return c.json({ error: `Provayder bekor qilishni rad etdi: ${err.message}` }, 502);
      }
    }
    await refundOrder(c.env, order, "admin bekor qildi");
    return c.json({ ok: true, refunded: true });
  }

  const remains = status === "completed" ? 0 : order.remains;
  await c.env.DB.prepare("UPDATE orders SET status = ?, remains = ?, updated_at = ? WHERE id = ?")
    .bind(status, remains, nowIso(), id)
    .run();
  return c.json({ ok: true });
});

app.get("/api/admin/users", requireAdmin, async (c) => {
  const rows = await c.env.DB.prepare(
    "SELECT id, email, name, balance, role, created_at FROM users ORDER BY id DESC LIMIT 200"
  ).all();
  return c.json({ users: rows.results || [] });
});

app.post("/api/admin/users/:id/balance", requireAdmin, async (c) => {
  const id = int(c.req.param("id"));
  const body = await c.req.json().catch(() => ({}));
  const amount = int(body.amount);
  if (!Number.isFinite(amount) || amount === 0) return c.json({ error: "Summa noto'g'ri." }, 400);
  const user = await getUser(c.env, id);
  if (!user) return c.json({ error: "Foydalanuvchi topilmadi." }, 404);
  if (user.balance + amount < 0) return c.json({ error: "Balans manfiy bo'lib qoladi." }, 400);
  await c.env.DB.prepare("UPDATE users SET balance = balance + ? WHERE id = ?").bind(amount, id).run();
  return c.json({ ok: true });
});

app.get("/api/admin/services", requireAdmin, async (c) => {
  const rows = await c.env.DB.prepare("SELECT * FROM services ORDER BY id").all();
  return c.json({ services: rows.results || [] });
});

app.post("/api/admin/services/:id", requireAdmin, async (c) => {
  const id = int(c.req.param("id"));
  const body = await c.req.json().catch(() => ({}));
  const service = await c.env.DB.prepare("SELECT * FROM services WHERE id = ?").bind(id).first();
  if (!service) return c.json({ error: "Xizmat topilmadi." }, 404);

  const rate = body.rate === undefined ? service.rate : int(body.rate);
  const min = body.min === undefined ? service.min : int(body.min);
  const max = body.max === undefined ? service.max : int(body.max);
  const active = body.active === undefined ? service.active : body.active ? 1 : 0;
  const name = body.name === undefined ? service.name : String(body.name).trim().slice(0, 160);
  const providerServiceId =
    body.provider_service_id === undefined
      ? service.provider_service_id
      : String(body.provider_service_id).trim().slice(0, 60) || null;

  if (!Number.isFinite(rate) || rate < 100) return c.json({ error: "Narx noto'g'ri (min 100 so'm)." }, 400);
  if (!Number.isFinite(min) || min < 1) return c.json({ error: "Minimal miqdor noto'g'ri." }, 400);
  if (!Number.isFinite(max) || max < min) return c.json({ error: "Maksimal miqdor noto'g'ri." }, 400);
  if (!name) return c.json({ error: "Nom bo'sh bo'lmasligi kerak." }, 400);

  await c.env.DB.prepare(
    "UPDATE services SET rate = ?, min = ?, max = ?, active = ?, name = ?, provider_service_id = ? WHERE id = ?"
  )
    .bind(rate, min, max, active, name, providerServiceId, id)
    .run();
  return c.json({ ok: true });
});

app.get("/api/admin/provider", requireAdmin, async (c) => {
  const configured = providerConfigured(c.env);
  if (!configured) {
    return c.json({ configured: false, balance: null, message: "SMM_PROVIDER_URL va SMM_PROVIDER_KEY sozlanmagan." });
  }
  try {
    const balance = await providerBalance(c.env);
    const mapped = await c.env.DB.prepare("SELECT COUNT(*) AS n FROM services WHERE provider_service_id IS NOT NULL").first();
    return c.json({ configured: true, balance: balance.balance, currency: balance.currency, mapped: mapped.n });
  } catch (err) {
    return c.json({ configured: true, balance: null, message: String(err.message || err) });
  }
});

app.post("/api/admin/provider/sync", requireAdmin, async (c) => {
  if (!providerConfigured(c.env)) return c.json({ error: "Provayder sozlanmagan." }, 400);
  try {
    const services = await providerServices(c.env);
    return c.json({ services: services.slice(0, 500) });
  } catch (err) {
    return c.json({ error: String(err.message || err) }, 502);
  }
});

app.get("/api/admin/settings", requireAdmin, async (c) => {
  return c.json({ settings: await getSettings(c.env) });
});

app.post("/api/admin/settings", requireAdmin, async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const allowed = [...PUBLIC_SETTING_KEYS, ...PRIVATE_SETTING_KEYS];
  const entries = Object.entries(body).filter(([key]) => allowed.includes(key));
  if (!entries.length) return c.json({ error: "Saqlash uchun ma'lumot yo'q." }, 400);
  const stmts = entries.map(([key, value]) =>
    c.env.DB.prepare("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
      .bind(key, String(value ?? "").slice(0, 500))
  );
  await c.env.DB.batch(stmts);
  return c.json({ ok: true, settings: await getSettings(c.env) });
});

app.notFound((c) => {
  if (c.req.path.startsWith("/api/")) return c.json({ error: "Route topilmadi." }, 404);
  return c.env.ASSETS.fetch(c.req.raw);
});

app.onError((err, c) => {
  console.error("Worker error:", err);
  return c.json({ error: "Server xatosi. Birozdan so'ng qayta urinib ko'ring." }, 500);
});

export default app;
