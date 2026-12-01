/* Pul harakati: to'lovni tasdiqlash / rad etish — idempotent (ikki marta pul qo'shilmaydi). */

const nowIso = () => new Date().toISOString();

export async function approveDeposit(env, depositId, engine = "admin", note = null) {
  const res = await env.DB.prepare(
    `UPDATE deposits SET status = 'approved', confirmed_at = ?, reviewed_by = ?,
       auto_reason = COALESCE(?, auto_reason)
     WHERE id = ? AND status = 'pending'`
  )
    .bind(nowIso(), engine, note, depositId)
    .run();
  if (!res.meta || !res.meta.changes) return false;

  const deposit = await env.DB.prepare("SELECT * FROM deposits WHERE id = ?").bind(depositId).first();
  if (!deposit) return false;
  await env.DB.prepare("UPDATE users SET balance = balance + ? WHERE id = ?")
    .bind(deposit.amount, deposit.user_id)
    .run();
  return true;
}

export async function rejectDeposit(env, depositId, engine = "admin", reason = null) {
  const res = await env.DB.prepare(
    `UPDATE deposits SET status = 'rejected', confirmed_at = ?, reviewed_by = ?,
       auto_reason = COALESCE(?, auto_reason)
     WHERE id = ? AND status = 'pending'`
  )
    .bind(nowIso(), engine, reason, depositId)
    .run();
  return Boolean(res.meta && res.meta.changes);
}

/** To'langan pulni qaytarish (Payme bekor qilganda). Balans manfiy bo'lib qolmaydi. */
export async function reverseDeposit(env, depositId, engine = "payme", reason = null) {
  const deposit = await env.DB.prepare("SELECT * FROM deposits WHERE id = ?").bind(depositId).first();
  if (!deposit || deposit.status !== "approved") return false;
  const user = await env.DB.prepare("SELECT balance FROM users WHERE id = ?").bind(deposit.user_id).first();
  const refund = Math.min(deposit.amount, Math.max(0, Number(user?.balance || 0)));
  await env.DB.batch([
    env.DB.prepare("UPDATE deposits SET status = 'canceled', confirmed_at = ?, reviewed_by = ?, auto_reason = ? WHERE id = ?")
      .bind(nowIso(), engine, reason, depositId),
    env.DB.prepare("UPDATE users SET balance = balance - ? WHERE id = ?").bind(refund, deposit.user_id),
  ]);
  return true;
}

export async function refundOrder(env, order, engine = "system") {
  if (order.refunded) return false;
  await env.DB.batch([
    env.DB.prepare(
      "UPDATE orders SET status = 'canceled', remains = quantity, refunded = 1, updated_at = ?, note = COALESCE(?, note) WHERE id = ?"
    )
      .bind(nowIso(), engine, order.id),
    env.DB.prepare("UPDATE users SET balance = balance + ? WHERE id = ?").bind(order.charge, order.user_id),
  ]);
  return true;
}

export { nowIso };
