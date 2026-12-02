import { createHash, timingSafeEqual } from 'node:crypto';

// Both accounts refer to the same Brazilian UGC course. Retain the legacy ID
// for historical replays; bumps and Kit offers remain separate products.
export const caktoProduct = 'a7e4f068-c59b-4305-ba49-dba1039aadf0';
export const caktoMigratedProduct = 'bf19b812-2212-41ae-8ba1-64801dacd65d';
const caktoProducts = new Set([caktoProduct, caktoMigratedProduct]);
export const caktoOffer = 'eadac57a-f391-4956-9f72-681a7c3633e6';
const fail = (status, message) => Object.assign(Error(message), { status });
export const caktoConfigured = () => process.env.CAKTO_ENABLED === '1' && process.env.CAKTO_WEBHOOK_SECRET?.length >= 32;

export function validateCakto(data) {
  if (!caktoConfigured()) throw fail(503, 'Integração Cakto não configurada.');
  const supplied = typeof data.secret === 'string' ? data.secret : '';
  const expected = process.env.CAKTO_WEBHOOK_SECRET;
  // Hash both sides to make the comparison constant-size, including UTF-8 input.
  if (!timingSafeEqual(createHash('sha256').update(supplied).digest(), createHash('sha256').update(expected).digest())) throw fail(403, 'Autenticação inválida.');
  const order = data.data;
  if (!order || typeof order !== 'object' || Array.isArray(order)) throw fail(400, 'Pedido inválido.');
  if (!caktoProducts.has(order.product?.id)) return { ignored: true, reason: 'other-product' };
  if (data.event !== 'purchase_approved' || order.status !== 'paid') return { ignored: true, reason: 'not-approved' };
  if (order.offer_type !== 'main' || order.parent_order) return { ignored: true, reason: 'not-main-product' };
  // A provider test or a QA campaign must never become a real sale in the dashboard.
  if (data.test || data.is_test || order.test || order.is_test || /^qa/i.test(String(order.utm_source || ''))) return { ignored: true, reason: 'test' };
  const transaction = typeof order.id === 'string' ? order.id.trim() : '';
  const email = typeof order.customer?.email === 'string' ? order.customer.email.trim().toLowerCase() : '';
  const at = typeof order.paidAt === 'string' ? Date.parse(order.paidAt) : NaN;
  // Historical replays are legitimate; unlike browser events they are not restricted to 24h.
  if (!transaction || transaction.length > 160 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254 || !Number.isFinite(at) || at <= 0 || at > Date.now() + 60000) throw fail(400, 'Pagamento aprovado inválido.');
  return { offer: caktoOffer, transaction: 'cakto:' + transaction, email, at };
}

export async function recordCaktoPurchase(db, data) {
  const payment = validateCakto(data);
  if (payment.ignored) return payment;
  const receipt = createHash('sha256').update(payment.offer + ':' + payment.transaction).digest('hex');
  return db.transaction(async query => {
    const [lead] = await query('SELECT id FROM qa_leads WHERE offer_id=$1 AND email=$2 AND is_test=0', [payment.offer, payment.email]);
    const [visit] = lead ? await query('SELECT v.id FROM qa_lead_sessions s JOIN qa_visits v ON v.id=s.session_id AND v.offer_id=s.offer_id WHERE s.lead_id=$1 AND s.offer_id=$2 AND v.qa=0 AND v.first_at<=$3 ORDER BY v.last_at DESC LIMIT 1', [lead.id, payment.offer, payment.at]) : [];
    await query('INSERT INTO qa_purchases(id,offer_id,visit_id,lead_id,occurred_at,qa) VALUES($1,$2,$3,$4,$5,0) ON CONFLICT(id) DO UPDATE SET visit_id=COALESCE(qa_purchases.visit_id,excluded.visit_id),lead_id=COALESCE(qa_purchases.lead_id,excluded.lead_id)', [receipt, payment.offer, visit?.id || null, lead?.id || null, payment.at]);
    await query('INSERT INTO qa_checkout_receipts(id,offer_id,provider,received_at) VALUES($1,$2,$3,$4) ON CONFLICT(id) DO UPDATE SET received_at=excluded.received_at', [receipt, payment.offer, 'cakto', Date.now()]);
    // Never return the buyer's email, secret, or full Cakto payload.
    return { accepted: true, linked: !!visit };
  });
}

export async function caktoStatus(db, offer) {
  if (offer !== caktoOffer) return null;
  const [row] = await db.query('SELECT MAX(r.received_at) AS last_received,COUNT(*) AS total,SUM(CASE WHEN p.visit_id IS NULL THEN 1 ELSE 0 END) AS unmatched FROM qa_checkout_receipts r JOIN qa_purchases p ON p.id=r.id WHERE r.offer_id=$1 AND r.provider=$2', [offer, 'cakto']);
  return { provider: 'Cakto', configured: !!caktoConfigured(), lastReceivedAt: row.last_received ? Number(row.last_received) : null, approved: Number(row.total), unmatched: Number(row.unmatched || 0) };
}
