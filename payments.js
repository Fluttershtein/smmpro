/* Haqiqiy to'lov integratsiyasi: Payme (Paycom Merchant API) va Click SHOP API.
   Ikkalasi ham merchant kalitlari env orqali berilganda to'lovni o'zi tasdiqlaydi. */

import { approveDeposit, rejectDeposit, reverseDeposit } from "./ledger.js";

const nowIso = () => new Date().toISOString();

/* ------------------------------- helpers -------------------------------- */

export function md5(input) {
  const bytes = new TextEncoder().encode(String(input));
  const len = bytes.length;
  const bitLen = len * 8;
  const total = (((len + 8) >> 6) + 1) * 64;
  const buf = new Uint8Array(total);
  buf.set(bytes);
  buf[len] = 0x80;
  const dv = new DataView(buf.buffer);
  dv.setUint32(total - 8, bitLen >>> 0, true);
  dv.setUint32(total - 4, Math.floor(bitLen / 4294967296), true);

  const S = [
    7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
    5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
    4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
    6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
  ];
  const K = new Uint32Array(64);
  for (let i = 0; i < 64; i++) K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296) >>> 0;

  let a0 = 0x67452301;
  let b0 = 0xefcdab89;
  let c0 = 0x98badcfe;
  let d0 = 0x10325476;
  const M = new Uint32Array(16);

  for (let off = 0; off < total; off += 64) {
    for (let i = 0; i < 16; i++) M[i] = dv.getUint32(off + i * 4, true);
    let A = a0;
    let B = b0;
    let C = c0;
    let D = d0;
    for (let i = 0; i < 64; i++) {
      let F;
      let g;
      if (i < 16) {
        F = (B & C) | (~B & D);
        g = i;
      } else if (i < 32) {
        F = (D & B) | (~D & C);
        g = (5 * i + 1) % 16;
      } else if (i < 48) {
        F = B ^ C ^ D;
        g = (3 * i + 5) % 16;
      } else {
        F = C ^ (B | ~D);
        g = (7 * i) % 16;
      }
      F = (F + A + K[i] + M[g]) >>> 0;
      A = D;
      D = C;
      C = B;
      B = (B + ((F << S[i]) | (F >>> (32 - S[i])))) >>> 0;
    }
    a0 = (a0 + A) >>> 0;
    b0 = (b0 + B) >>> 0;
    c0 = (c0 + C) >>> 0;
    d0 = (d0 + D) >>> 0;
  }

  const out = new Uint8Array(16);
  const odv = new DataView(out.buffer);
  odv.setUint32(0, a0, true);
  odv.setUint32(4, b0, true);
  odv.setUint32(8, c0, true);
  odv.setUint32(12, d0, true);
  return [...out].map((b) => b.toString(16).padStart(2, "0")).join("");
}

const b64 = (str) => btoa(String.fromCharCode(...new TextEncoder().encode(str)));

export function paymeConfigured(env) {
  return Boolean(env.PAYME_KEY);
}

export function clickConfigured(env, settings) {
  return Boolean(env.CLICK_SECRET_KEY && settings.click_service_id && settings.click_merchant_id);
}

/* -------------------------- Payme merchant api --------------------------- */

const PAYME_ERR = {
  auth: { code: -32504, message: { uz: "Ruxsat yo'q", ru: "Недостаточно привилегий", en: "Access denied" } },
  orderNotFound: { code: -31050, message: { uz: "Buyurtma topilmadi", ru: "Заказ не найден", en: "Order not found" } },
  orderPaid: { code: -31051, message: { uz: "Buyurtma allaqachon to'langan", ru: "Заказ уже оплачен", en: "Order already paid" } },
  badAmount: { code: -31001, message: { uz: "Summa noto'g'ri", ru: "Неверная сумма", en: "Invalid amount" } },
  txnNotFound: { code: -31003, message: { uz: "Tranzaksiya topilmadi", ru: "Транзакция не найдена", en: "Transaction not found" } },
  cannotPerform: { code: -31008, message: { uz: "Amalni bajarib bo'lmaydi", ru: "Невозможно выполнить операцию", en: "Unable to perform operation" } },
  method: { code: -32601, message: { uz: "Metod topilmadi", ru: "Метод не найден", en: "Method not found" } },
};

function paymeError(id, err, data = null) {
  const error = { code: err.code, message: err.message };
  if (data) error.data = data;
  return { jsonrpc: "2.0", id: id ?? null, error };
}

function paymeResult(id, result) {
  return { jsonrpc: "2.0", id: id ?? null, result };
}

function accountOrderId(account, settings) {
  if (!account || typeof account !== "object") return NaN;
  const field = settings.payme_account_field || "order_id";
  const value = account[field] ?? Object.values(account)[0];
  const n = Number(value);
  return Number.isFinite(n) ? Math.round(n) : NaN;
}

export async function handlePayme(env, request, settings) {
  const key = env.PAYME_KEY;
  const expectedAuth = "Basic " + b64("Paycom:" + key);
  const auth = request.headers.get("authorization") || "";
  if (!key || auth.replace(/\s+/g, "") !== expectedAuth.replace(/\s+/g, "")) {
    return paymeError(null, PAYME_ERR.auth);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return paymeError(null, PAYME_ERR.method);
  }
  const id = body?.id ?? null;
  const method = String(body?.method || "");
  const params = body?.params || {};

  if (method === "CheckPerformTransaction") {
    const depositId = accountOrderId(params.account, settings);
    const deposit = await env.DB.prepare("SELECT * FROM deposits WHERE id = ?").bind(depositId).first();
    if (!deposit) return paymeError(id, PAYME_ERR.orderNotFound, "order_id");
    if (deposit.status === "approved") return paymeError(id, PAYME_ERR.orderPaid);
    if (deposit.status === "rejected" || deposit.status === "canceled") return paymeError(id, PAYME_ERR.orderNotFound, "order_id");
    if (Number(params.amount) !== deposit.amount * 100) return paymeError(id, PAYME_ERR.badAmount);
    return paymeResult(id, { allow: true });
  }

  if (method === "CreateTransaction") {
    const txnId = String(params.id || "");
    const existing = await env.DB.prepare("SELECT * FROM payme_transactions WHERE payme_id = ?").bind(txnId).first();
    if (existing) {
      if (existing.amount !== Number(params.amount)) return paymeError(id, PAYME_ERR.badAmount);
      return paymeResult(id, {
        create_time: existing.create_time,
        transaction: String(existing.id),
        state: existing.state,
      });
    }

    const depositId = accountOrderId(params.account, settings);
    const deposit = await env.DB.prepare("SELECT * FROM deposits WHERE id = ?").bind(depositId).first();
    if (!deposit) return paymeError(id, PAYME_ERR.orderNotFound, "order_id");
    if (deposit.status !== "pending") return paymeError(id, PAYME_ERR.orderPaid);
    if (Number(params.amount) !== deposit.amount * 100) return paymeError(id, PAYME_ERR.badAmount);

    const createTime = Number(params.time) || Date.now();
    const res = await env.DB.prepare(
      "INSERT INTO payme_transactions (payme_id, deposit_id, amount, state, create_time, created_at) VALUES (?, ?, ?, 1, ?, ?)"
    )
      .bind(txnId, deposit.id, Number(params.amount), createTime, nowIso())
      .run();

    await env.DB.prepare("UPDATE deposits SET provider_txn = ?, reference = COALESCE(reference, ?) WHERE id = ?")
      .bind(txnId, "payme:" + txnId, deposit.id)
      .run();

    return paymeResult(id, { create_time: createTime, transaction: String(res.meta.last_row_id), state: 1 });
  }

  if (method === "PerformTransaction") {
    const txnId = String(params.id || "");
    const txn = await env.DB.prepare("SELECT * FROM payme_transactions WHERE payme_id = ?").bind(txnId).first();
    if (!txn) return paymeError(id, PAYME_ERR.txnNotFound);
    if (txn.state === 2) {
      return paymeResult(id, { transaction: String(txn.id), perform_time: txn.perform_time, state: 2 });
    }
    if (txn.state < 0) return paymeError(id, PAYME_ERR.cannotPerform);

    const performTime = Date.now();
    await env.DB.prepare("UPDATE payme_transactions SET state = 2, perform_time = ? WHERE id = ?")
      .bind(performTime, txn.id)
      .run();
    await approveDeposit(env, txn.deposit_id, "payme", "Payme to'lovi avtomatik tasdiqlandi");

    return paymeResult(id, { transaction: String(txn.id), perform_time: performTime, state: 2 });
  }

  if (method === "CancelTransaction") {
    const txnId = String(params.id || "");
    const txn = await env.DB.prepare("SELECT * FROM payme_transactions WHERE payme_id = ?").bind(txnId).first();
    if (!txn) return paymeError(id, PAYME_ERR.txnNotFound);
    if (txn.state < 0) {
      return paymeResult(id, { transaction: String(txn.id), cancel_time: txn.cancel_time, state: txn.state });
    }
    const wasPerformed = txn.state === 2;
    const state = wasPerformed ? -2 : -1;
    const cancelTime = Date.now();
    await env.DB.prepare("UPDATE payme_transactions SET state = ?, cancel_time = ?, reason = ? WHERE id = ?")
      .bind(state, cancelTime, Number(params.reason) || null, txn.id)
      .run();
    if (wasPerformed) {
      await reverseDeposit(env, txn.deposit_id, "payme", "Payme tranzaksiyasi bekor qilindi");
    } else {
      await rejectDeposit(env, txn.deposit_id, "payme", "Payme tranzaksiyasi bekor qilindi");
    }
    return paymeResult(id, { transaction: String(txn.id), cancel_time: cancelTime, state });
  }

  if (method === "CheckTransaction") {
    const txn = await env.DB.prepare("SELECT * FROM payme_transactions WHERE payme_id = ?")
      .bind(String(params.id || ""))
      .first();
    if (!txn) return paymeError(id, PAYME_ERR.txnNotFound);
    return paymeResult(id, {
      create_time: txn.create_time,
      perform_time: txn.perform_time,
      cancel_time: txn.cancel_time,
      transaction: String(txn.id),
      state: txn.state,
      reason: txn.reason,
    });
  }

  if (method === "GetStatement") {
    const from = Number(params.from) || 0;
    const to = Number(params.to) || Date.now();
    const rows = await env.DB.prepare(
      "SELECT * FROM payme_transactions WHERE create_time >= ? AND create_time <= ? ORDER BY id"
    )
      .bind(from, to)
      .all();
    const transactions = (rows.results || []).map((t) => ({
      id: t.payme_id,
      time: t.create_time,
      amount: t.amount,
      account: { [settings.payme_account_field || "order_id"]: String(t.deposit_id) },
      create_time: t.create_time,
      perform_time: t.perform_time,
      cancel_time: t.cancel_time,
      transaction: String(t.id),
      state: t.state,
      reason: t.reason,
    }));
    return paymeResult(id, { transactions });
  }

  return paymeError(id, PAYME_ERR.method);
}

/* ------------------------------- Click api ------------------------------- */

const CLICK_ERR = {
  sign: -1,
  badRequest: -2,
  notFound: -5,
  alreadyPaid: -4,
  txnNotFound: -6,
  updateFailed: -7,
  canceled: -9,
};

function clickSign(env, { clickTransId, serviceId, merchantTransId, amount, action, signTime }) {
  return md5(
    String(clickTransId) +
      String(serviceId) +
      String(env.CLICK_SECRET_KEY || "") +
      String(merchantTransId) +
      String(amount) +
      String(action) +
      String(signTime)
  );
}

function clickResponse(fields, error, note) {
  return { ...fields, error, error_note: note };
}

async function readClickForm(request) {
  const text = await request.text();
  const params = new URLSearchParams(text);
  const out = {};
  for (const [key, value] of params.entries()) out[key] = value;
  return out;
}

export async function handleClickPrepare(env, request, settings) {
  const form = await readClickForm(request);
  const fields = {
    click_trans_id: form.click_trans_id || "",
    merchant_trans_id: form.merchant_trans_id || "",
    merchant_prepare_id: "",
  };

  if (!env.CLICK_SECRET_KEY) return clickResponse(fields, CLICK_ERR.badRequest, "Click secret key sozlanmagan");
  if (String(form.action) !== "0") return clickResponse(fields, CLICK_ERR.badRequest, "Action noto'g'ri");

  const expected = clickSign(env, {
    clickTransId: form.click_trans_id,
    serviceId: form.service_id,
    merchantTransId: form.merchant_trans_id,
    amount: form.amount,
    action: form.action,
    signTime: form.sign_time,
  });
  if (String(form.sign_string || "").toLowerCase() !== expected) {
    return clickResponse(fields, CLICK_ERR.sign, "Imzo noto'g'ri");
  }
  if (settings.click_service_id && String(form.service_id) !== String(settings.click_service_id)) {
    return clickResponse(fields, CLICK_ERR.badRequest, "Service ID mos emas");
  }

  const depositId = Math.round(Number(form.merchant_trans_id));
  const deposit = await env.DB.prepare("SELECT * FROM deposits WHERE id = ?").bind(depositId).first();
  if (!deposit) return clickResponse(fields, CLICK_ERR.notFound, "Buyurtma topilmadi");
  if (deposit.status === "approved") return clickResponse(fields, CLICK_ERR.alreadyPaid, "Allaqachon to'langan");
  if (Number(form.amount) !== deposit.amount) return clickResponse(fields, CLICK_ERR.badRequest, "Summa noto'g'ri");

  const existing = await env.DB.prepare("SELECT * FROM click_transactions WHERE click_trans_id = ?")
    .bind(String(form.click_trans_id))
    .first();
  if (existing) {
    fields.merchant_prepare_id = String(existing.id);
    return clickResponse(fields, 0, "Success");
  }

  const res = await env.DB.prepare(
    "INSERT INTO click_transactions (click_trans_id, deposit_id, amount, state, sign_time, created_at) VALUES (?, ?, ?, 'prepared', ?, ?)"
  )
    .bind(String(form.click_trans_id), deposit.id, deposit.amount, form.sign_time || "", nowIso())
    .run();

  fields.merchant_prepare_id = String(res.meta.last_row_id);
  return clickResponse(fields, 0, "Success");
}

export async function handleClickComplete(env, request, settings) {
  const form = await readClickForm(request);
  const fields = {
    click_trans_id: form.click_trans_id || "",
    merchant_trans_id: form.merchant_trans_id || "",
    merchant_confirm_id: form.merchant_prepare_id || "",
  };

  if (!env.CLICK_SECRET_KEY) return clickResponse(fields, CLICK_ERR.badRequest, "Click secret key sozlanmagan");
  if (String(form.action) !== "1") return clickResponse(fields, CLICK_ERR.badRequest, "Action noto'g'ri");

  const expected = clickSign(env, {
    clickTransId: form.click_trans_id,
    serviceId: form.service_id,
    merchantTransId: form.merchant_trans_id,
    amount: form.amount,
    action: form.action,
    signTime: form.sign_time,
  });
  if (String(form.sign_string || "").toLowerCase() !== expected) {
    return clickResponse(fields, CLICK_ERR.sign, "Imzo noto'g'ri");
  }
  if (settings.click_service_id && String(form.service_id) !== String(settings.click_service_id)) {
    return clickResponse(fields, CLICK_ERR.badRequest, "Service ID mos emas");
  }

  const txn = await env.DB.prepare("SELECT * FROM click_transactions WHERE click_trans_id = ?")
    .bind(String(form.click_trans_id))
    .first();
  if (!txn) return clickResponse(fields, CLICK_ERR.txnNotFound, "Tranzaksiya topilmadi");

  if (Number(form.error) < 0) {
    await env.DB.prepare("UPDATE click_transactions SET state = 'canceled' WHERE id = ?").bind(txn.id).run();
    await rejectDeposit(env, txn.deposit_id, "click", "Click to'lovi bekor qilindi");
    return clickResponse(fields, CLICK_ERR.canceled, "To'lov bekor qilindi");
  }
  if (txn.state === "performed") return clickResponse(fields, 0, "Success");

  await env.DB.prepare("UPDATE click_transactions SET state = 'performed', performed_at = ? WHERE id = ?")
    .bind(nowIso(), txn.id)
    .run();
  await env.DB.prepare("UPDATE deposits SET provider_txn = ?, reference = COALESCE(reference, ?) WHERE id = ?")
    .bind(String(form.click_trans_id), "click:" + form.click_trans_id, txn.deposit_id)
    .run();
  await approveDeposit(env, txn.deposit_id, "click", "Click to'lovi avtomatik tasdiqlandi");

  return clickResponse(fields, 0, "Success");
}

/* ---------------------------- checkout links ----------------------------- */

export function paymentDetails(env, id, amount, settings, origin) {
  const details = {
    payme: { label: "Payme", link: null, live: false, note: "", account: null },
    click: { label: "Click", link: null, live: false, note: "", account: null },
    uzum: { label: "Uzum Bank", link: null, live: false, note: "", account: null },
    card: { label: "Karta o'tkazmasi", link: null, live: false, note: "", account: null },
    crypto: { label: "USDT (TRC20)", link: null, live: false, note: "", account: null },
  };

  if (settings.payme_merchant_id) {
    const raw = [
      "m=" + settings.payme_merchant_id,
      "ac." + (settings.payme_account_field || "order_id") + "=" + id,
      "a=" + amount * 100,
      "l=uz",
      "c=" + origin,
    ].join(";");
    details.payme.link = "https://checkout.paycom.uz/" + b64(raw);
    details.payme.live = paymeConfigured(env);
    details.payme.note = paymeConfigured(env)
      ? "Payme sahifasida to'lovni yakunlang — balans avtomatik to'ladi."
      : "Payme merchant ID kiritilgan, lekin server kaliti (PAYME_KEY) sozlanmagan.";
    details.payme.account = id;
  } else {
    details.payme.note = "Payme merchant ID admin panel → Sozlamalar bo'limida kiritiladi.";
  }

  if (settings.click_service_id && settings.click_merchant_id) {
    const returnUrl = origin + "/api/click/return?deposit=" + id;
    details.click.link =
      "https://my.click.uz/services/pay" +
      `?service_id=${encodeURIComponent(settings.click_service_id)}` +
      `&merchant_id=${encodeURIComponent(settings.click_merchant_id)}` +
      `&amount=${amount}` +
      `&transaction_param=${id}` +
      `&return_url=${encodeURIComponent(returnUrl)}`;
    details.click.live = clickConfigured(env, settings);
    details.click.note = clickConfigured(env, settings)
      ? "Click sahifasida to'lovni yakunlang — balans avtomatik to'ladi."
      : "Click ID'lari kiritilgan, lekin server kaliti (CLICK_SECRET_KEY) sozlanmagan.";
    details.click.account = id;
  } else {
    details.click.note = "Click service ID va merchant ID admin panel → Sozlamalar bo'limida kiritiladi.";
  }

  const card = settings.card_number || "—";
  const holder = settings.card_holder || "—";
  details.card.note = `Karta: ${card} (${holder}). To'lov izohida #${id} raqamini va summani yozing.`;
  details.card.account = card;
  details.uzum.note = `Uzum Bank: ${card} (${holder}). To'lov izohida #${id} raqamini yozing.`;
  details.uzum.account = card;
  details.crypto.note = `USDT TRC20: ${settings.usdt_address || "—"}. To'lov izohida #${id} raqamini yozing.`;
  details.crypto.account = settings.usdt_address || "";

  return details;
}
