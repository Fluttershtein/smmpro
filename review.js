/* To'lovni avtomatik tekshirish: qoidalar + AI (agar AI_API_KEY bo'lsa).
   Natija: approve | reject | manual. Har bir qaror review_log ga yoziladi. */

import { approveDeposit, rejectDeposit } from "./ledger.js";

const nowIso = () => new Date().toISOString();

const digitsOf = (value) => String(value || "").replace(/\D/g, "");

export async function collectSignals(env, deposit, settings) {
  const reference = String(deposit.reference || "").trim();
  const refDigits = digitsOf(reference);
  const cardDigits = digitsOf(settings.card_number);
  const limit = Number(settings.auto_approve_limit || 1000000);

  const dup = reference.length >= 4
    ? await env.DB.prepare(
        "SELECT COUNT(*) AS n FROM deposits WHERE reference = ? AND id != ? AND status IN ('approved','pending')"
      )
        .bind(reference, deposit.id)
        .first()
    : { n: 0 };

  const stats = await env.DB.prepare(
    `SELECT
       (SELECT COUNT(*) FROM deposits WHERE user_id = ? AND status = 'approved') AS approved,
       (SELECT COUNT(*) FROM deposits WHERE user_id = ? AND status = 'rejected') AS rejected,
       (SELECT COUNT(*) FROM deposits WHERE user_id = ? AND created_at > ?) AS recent`
  )
    .bind(deposit.user_id, deposit.user_id, deposit.user_id, new Date(Date.now() - 3600 * 1000).toISOString())
    .first();

  const user = await env.DB.prepare("SELECT created_at FROM users WHERE id = ?").bind(deposit.user_id).first();

  return {
    method: deposit.method,
    amount: deposit.amount,
    auto_limit: limit,
    within_limit: deposit.amount <= limit,
    reference_empty: !reference,
    reference_length: reference.length,
    reference_has_digits: refDigits.length >= 4,
    reference_mentions_amount: refDigits.includes(String(deposit.amount)),
    card_last4_match: Boolean(cardDigits) && refDigits.includes(cardDigits.slice(-4)),
    duplicate_reference: Number(dup?.n || 0) > 0,
    user_approved_count: Number(stats?.approved || 0),
    user_rejected_count: Number(stats?.rejected || 0),
    recent_hour_count: Number(stats?.recent || 0),
    account_age_minutes: user?.created_at
      ? Math.round((Date.now() - new Date(user.created_at).getTime()) / 60000)
      : 0,
  };
}

export function ruleVerdict(signals) {
  let score = 0.45;
  const why = [];

  if (signals.method === "payme" || signals.method === "click") score += 0.2;

  if (signals.reference_empty) {
    score -= 0.45;
    why.push("to'lov izohi (chek) kiritilmagan");
  } else if (!signals.reference_has_digits) {
    score -= 0.15;
    why.push("chekda raqamli ma'lumot yo'q");
  }

  if (signals.reference_mentions_amount) {
    score += 0.25;
    why.push("chekda summa to'g'ri ko'rsatilgan");
  }
  if (signals.card_last4_match) {
    score += 0.2;
    why.push("karta oxirgi 4 raqami mos");
  }
  if (signals.duplicate_reference) {
    score -= 0.6;
    why.push("bu chek avval ishlatilgan");
  }
  if (signals.user_rejected_count > 0) {
    score -= 0.3;
    why.push("mijozda rad etilgan to'lov bor");
  }
  if (signals.user_approved_count > 0) {
    score += 0.15;
    why.push(`mijozning ${signals.user_approved_count} ta to'lovi tasdiqlangan`);
  }
  if (signals.recent_hour_count > 2) {
    score -= 0.2;
    why.push("so'nggi soatda juda ko'p so'rov");
  }
  if (!signals.within_limit) {
    score -= 0.35;
    why.push("summa avtomatik tasdiqlash limitidan katta");
  }

  score = Math.max(0, Math.min(1, score));
  if (signals.reference_empty) {
    return {
      engine: "rules",
      decision: "manual",
      confidence: 0.3,
      reason: "to'lov cheki kiritilmagan — administrator tekshirishi kerak",
    };
  }
  const decision = score >= 0.8 ? "approve" : score <= 0.2 ? "reject" : "manual";
  return {
    engine: "rules",
    decision,
    confidence: Number(score.toFixed(2)),
    reason: why.join("; ") || "qo'shimcha ma'lumot yo'q",
  };
}

export async function aiVerdict(env, deposit, signals) {
  const key = env.AI_API_KEY;
  if (!key) return null;
  const base = (env.AI_BASE_URL || "https://freebuff.com/api/v1/paid").replace(/\/+$/, "");
  const model = env.AI_MODEL || "gpt-4o-mini";

  const prompt = [
    "Sen SMM panel uchun to'lov tekshiruvchisan. Mijoz karta o'tkazmasi yoki kripto orqali balans to'ldirmoqda.",
    "Senga to'lov so'rovi va signal'lar beriladi. Vazifa: to'lovni tasdiqlash (approve), rad etish (reject) yoki administratorga qoldirish (manual).",
    "Faqat JSON qaytar: {\"decision\":\"approve|reject|manual\",\"confidence\":0..1,\"reason\":\"qisqa izoh o'zbek tilida\"}.",
    "",
    "To'lov: " + JSON.stringify({
      id: deposit.id,
      amount: deposit.amount,
      method: deposit.method,
      reference: String(deposit.reference || "").slice(0, 300),
      created_at: deposit.created_at,
    }),
    "Signal'lar: " + JSON.stringify(signals),
    "",
    "Qoidalar: chek raqami yo'q bo'lsa approve qilma. Takroriy chek — reject. Summa limitdan katta bo'lsa manual.",
  ].join("\n");

  try {
    const res = await fetch(base + "/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + key },
      body: JSON.stringify({
        model,
        temperature: 0,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: "You are a strict payment verification assistant. Reply with JSON only." },
          { role: "user", content: prompt },
        ],
      }),
      signal: AbortSignal.timeout(9000),
    });
    if (!res.ok) return null;
    const data = await res.json();
    const text = data?.choices?.[0]?.message?.content || "";
    const match = text.match(/\{[\s\S]*\}/);
    if (!match) return null;
    const parsed = JSON.parse(match[0]);
    const decision = ["approve", "reject", "manual"].includes(parsed.decision) ? parsed.decision : "manual";
    const confidence = Math.max(0, Math.min(1, Number(parsed.confidence) || 0));
    return { engine: "ai", decision, confidence: Number(confidence.toFixed(2)), reason: String(parsed.reason || "").slice(0, 300) };
  } catch {
    return null;
  }
}

function combine(rules, ai) {
  if (!ai) return rules;
  // AI qarori faqat aniq bo'lsa qabul qilinadi, aks holda qoidalar hal qiladi
  const decisive = Math.abs(ai.confidence - 0.5) >= 0.3;
  const decision = decisive ? ai.decision : rules.decision;
  return {
    engine: "ai",
    decision,
    confidence: Number(((ai.confidence + rules.confidence) / 2).toFixed(2)),
    reason: [ai.reason, rules.reason].filter(Boolean).join(" | ").slice(0, 400),
  };
}

export async function reviewDeposit(env, depositId, settings, opts = {}) {
  const deposit = await env.DB.prepare("SELECT * FROM deposits WHERE id = ?").bind(depositId).first();
  if (!deposit) return null;
  if (deposit.status !== "pending") return { deposit, verdict: null, skipped: true };

  const engineSetting = settings.auto_review_engine || "auto";
  const signals = await collectSignals(env, deposit, settings);
  let verdict = ruleVerdict(signals);

  if (engineSetting === "auto" && env.AI_API_KEY) {
    const ai = await aiVerdict(env, deposit, signals);
    verdict = combine(verdict, ai);
  }

  const enabled = engineSetting !== "off";
  let applied = "pending";

  if (engineSetting !== "off") {
    if (verdict.decision === "approve" && signals.within_limit) {
      const ok = await approveDeposit(env, deposit.id, verdict.engine, verdict.reason);
      if (ok) applied = "approved";
    } else if (verdict.decision === "reject") {
      const ok = await rejectDeposit(env, deposit.id, verdict.engine, verdict.reason);
      if (ok) applied = "rejected";
    }
  }

  await env.DB.batch([
    env.DB.prepare("UPDATE deposits SET auto_status = ?, auto_confidence = ?, auto_reason = ? WHERE id = ?")
      .bind(verdict.decision, verdict.confidence, verdict.reason, deposit.id),
    env.DB.prepare(
      "INSERT INTO review_log (deposit_id, engine, decision, confidence, reason, signals, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)"
    ).bind(
      deposit.id,
      verdict.engine,
      verdict.decision,
      verdict.confidence,
      verdict.reason,
      JSON.stringify(signals).slice(0, 2000),
      nowIso()
    ),
  ]);

  return { deposit, verdict, applied, signals, enabled };
}

export async function sweepPendingDeposits(env, settings, limit = 25) {
  const rows = await env.DB.prepare(
    "SELECT id FROM deposits WHERE status = 'pending' AND (auto_status IS NULL OR auto_status = 'manual') ORDER BY id ASC LIMIT ?"
  )
    .bind(limit)
    .all();
  const results = [];
  for (const row of rows.results || []) {
    try {
      const res = await reviewDeposit(env, row.id, settings);
      if (res) results.push({ id: row.id, applied: res.applied, confidence: res.verdict?.confidence });
    } catch (err) {
      results.push({ id: row.id, error: String(err.message || err) });
    }
  }
  return results;
}
