/* Haqiqiy SMM provayder (panel API v2) bilan ishlash.
   Provayder kalitlari env orqali beriladi: SMM_PROVIDER_URL, SMM_PROVIDER_KEY.
   Standart protokol: POST form-urlencoded, javob JSON. */

export function providerConfigured(env) {
  return Boolean(env.SMM_PROVIDER_URL && env.SMM_PROVIDER_KEY);
}

export async function providerCall(env, params) {
  if (!providerConfigured(env)) throw new Error("Provayder sozlanmagan");
  const body = new URLSearchParams({ key: env.SMM_PROVIDER_KEY, ...params });
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  let text = "";
  try {
    const res = await fetch(env.SMM_PROVIDER_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
      body,
      signal: controller.signal,
    });
    text = await res.text();
  } finally {
    clearTimeout(timer);
  }

  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error("Provayder javobi JSON emas: " + String(text).slice(0, 160));
  }
  if (data && data.error) throw new Error(String(data.error));
  return data;
}

export async function providerBalance(env) {
  const data = await providerCall(env, { action: "balance" });
  return { balance: Number(data.balance), currency: data.currency || "" };
}

export async function providerServices(env) {
  const data = await providerCall(env, { action: "services" });
  return Array.isArray(data) ? data : [];
}

export async function providerAddOrder(env, { providerServiceId, link, quantity }) {
  const data = await providerCall(env, {
    action: "add",
    service: String(providerServiceId),
    link,
    quantity: String(quantity),
  });
  if (!data || !data.order) throw new Error("Provayder buyurtmani qabul qilmadi");
  return String(data.order);
}

export async function providerStatus(env, providerOrderIds) {
  if (!providerOrderIds.length) return {};
  const data = await providerCall(env, { action: "status", orders: providerOrderIds.join(",") });
  const out = {};
  if (!data || typeof data !== "object") return out;
  for (const [id, value] of Object.entries(data)) {
    if (!value || typeof value !== "object") continue;
    out[String(id)] = {
      status: value.status || "",
      remains: Number.isFinite(Number(value.remains)) ? Number(value.remains) : null,
      start_count: Number.isFinite(Number(value.start_count)) ? Number(value.start_count) : null,
      charge: Number.isFinite(Number(value.charge)) ? Number(value.charge) : null,
    };
  }
  return out;
}

export async function providerCancel(env, providerOrderId) {
  return providerCall(env, { action: "cancel", orders: String(providerOrderId) });
}

const STATUS_MAP = {
  pending: "pending",
  "in progress": "processing",
  processing: "processing",
  completed: "completed",
  partial: "partial",
  canceled: "canceled",
  cancelled: "canceled",
  "fail": "canceled",
  failed: "canceled",
};

export function mapProviderStatus(raw) {
  return STATUS_MAP[String(raw || "").trim().toLowerCase()] || null;
}

export async function logProvider(env, action, ok, message, orderId = null, providerOrderId = null) {
  try {
    await env.DB.prepare(
      "INSERT INTO provider_log (action, order_id, provider_order_id, ok, message, created_at) VALUES (?, ?, ?, ?, ?, ?)"
    )
      .bind(action, orderId, providerOrderId, ok ? 1 : 0, String(message || "").slice(0, 400), new Date().toISOString())
      .run();
  } catch {
    /* log yozilmasa ham asosiy oqim to'xtamaydi */
  }
}
