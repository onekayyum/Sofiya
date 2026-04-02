require('dotenv').config();
const express = require('express');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const { z } = require('zod');
const { db, initDb, now, nextCustomerIndex, logConflict } = require('./db');
const { signToken, authRequired } = require('./auth');

initDb();
const app = express();
app.use(cors());
app.use(express.json({ limit: '2mb' }));

const authAttempts = new Map();
function loginRateLimit(req, res, next) {
  const key = req.ip;
  const current = authAttempts.get(key) || { count: 0, started: Date.now() };
  if (Date.now() - current.started > 15 * 60 * 1000) {
    authAttempts.set(key, { count: 1, started: Date.now() });
    return next();
  }
  if (current.count >= 10) return res.status(429).json({ message: 'Too many login attempts. Try again later.' });
  current.count += 1;
  authAttempts.set(key, current);
  next();
}

const signupSchema = z.object({ username: z.string().min(3).max(40), password: z.string().min(6).max(120) });
const customerSchema = z.object({
  id: z.string(), name: z.string().min(1), mobile: z.string().min(8), photo: z.string().nullable().optional(),
  unique_id: z.string().regex(/^\d{10}$/), index_number: z.number().int().positive().nullable().optional(),
  created_at: z.string(), updated_at: z.string(), sync_status: z.enum(['pending', 'synced'])
});
const productSchema = z.object({
  id: z.string(), name: z.string().min(1), barcode: z.string().min(3), price: z.number().nonnegative(),
  created_at: z.string(), updated_at: z.string(), sync_status: z.enum(['pending', 'synced'])
});
const transactionSchema = z.object({
  id: z.string(), customer_id: z.string(), type: z.enum(['credit', 'payment']), total_amount: z.number().nonnegative(),
  note: z.string().max(500).nullable().optional(), created_at: z.string(), updated_at: z.string(), sync_status: z.enum(['pending', 'synced'])
});
const transactionItemSchema = z.object({ id: z.string(), transaction_id: z.string(), product_id: z.string(), quantity: z.number().positive(), price: z.number().nonnegative() });

app.post('/auth/signup', (req, res) => {
  const parsed = signupSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: parsed.error.issues[0].message });
  const { username, password } = parsed.data;
  try {
    const password_hash = bcrypt.hashSync(password, 10);
    const info = db.prepare('INSERT INTO users (username, password_hash, created_at) VALUES (?,?,?)').run(username, password_hash, now());
    return res.json({ token: signToken({ id: info.lastInsertRowid, username }), user: { id: info.lastInsertRowid, username } });
  } catch (e) {
    if (String(e.message).includes('UNIQUE')) return res.status(409).json({ message: 'Username already exists' });
    return res.status(500).json({ message: 'Server error' });
  }
});

app.post('/auth/login', loginRateLimit, (req, res) => {
  const parsed = signupSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: parsed.error.issues[0].message });
  const { username, password } = parsed.data;
  const user = db.prepare('SELECT * FROM users WHERE username = ?').get(username);
  if (!user || !bcrypt.compareSync(password, user.password_hash)) {
    return res.status(401).json({ message: 'Invalid credentials' });
  }
  return res.json({ token: signToken(user), user: { id: user.id, username: user.username } });
});

app.get('/health', (_, res) => res.json({ ok: true }));

function upsertWithConflict(table, row, uniqueCols = []) {
  const existing = db.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(row.id);
  if (existing) {
    if (new Date(row.updated_at).getTime() > new Date(existing.updated_at).getTime()) {
      logConflict(table, row.id, existing, row, 'both-updated-last-write-wins');
      const cols = Object.keys(row);
      db.prepare(`UPDATE ${table} SET ${cols.map((c) => `${c}=@${c}`).join(', ')} WHERE id=@id`).run(row);
    } else if (new Date(row.updated_at).getTime() < new Date(existing.updated_at).getTime()) {
      logConflict(table, row.id, existing, row, 'incoming-stale-ignored');
    }
    return;
  }

  for (const col of uniqueCols) {
    const conflict = db.prepare(`SELECT * FROM ${table} WHERE ${col} = ?`).get(row[col]);
    if (conflict) {
      if (new Date(row.updated_at).getTime() > new Date(conflict.updated_at).getTime()) {
        logConflict(table, conflict.id, conflict, row, `unique-${col}-replaced`);
        db.prepare(`DELETE FROM ${table} WHERE id = ?`).run(conflict.id);
      } else {
        logConflict(table, conflict.id, conflict, row, `unique-${col}-ignored`);
        return;
      }
    }
  }

  const cols = Object.keys(row);
  db.prepare(`INSERT INTO ${table} (${cols.join(',')}) VALUES (${cols.map((c) => `@${c}`).join(', ')})`).run(row);
}

app.post('/sync/push', authRequired, (req, res) => {
  const schema = z.object({
    customers: z.array(customerSchema).default([]),
    products: z.array(productSchema).default([]),
    transactions: z.array(transactionSchema).default([]),
    transaction_items: z.array(transactionItemSchema).default([])
  });
  const parsed = schema.safeParse(req.body || {});
  if (!parsed.success) return res.status(400).json({ message: parsed.error.issues[0].message });

  const payload = parsed.data;
  const tx = db.transaction(() => {
    payload.customers.forEach((c) => {
      if (!c.index_number) c.index_number = nextCustomerIndex();
      upsertWithConflict('customers', c, ['mobile', 'unique_id']);
    });
    payload.products.forEach((p) => upsertWithConflict('products', p, ['barcode']));
    payload.transactions.forEach((t) => upsertWithConflict('transactions', t));
    payload.transaction_items.forEach((i) => upsertWithConflict('transaction_items', i));
  });

  try { tx(); return res.json({ message: 'Synced' }); }
  catch (e) { return res.status(500).json({ message: `Sync failed: ${e.message}` }); }
});

app.get('/sync/pull', authRequired, (req, res) => {
  const since = typeof req.query.since === 'string' ? req.query.since : '1970-01-01T00:00:00.000Z';
  const gt = (table) => db.prepare(`SELECT * FROM ${table} WHERE updated_at > ?`).all(since);
  res.json({ server_time: now(), customers: gt('customers'), products: gt('products'), transactions: gt('transactions'), transaction_items: gt('transaction_items') });
});

app.get('/dashboard', authRequired, (req, res) => {
  const overdueDays = Number(req.query.overdue_days || 7);
  const start = new Date(); start.setHours(0, 0, 0, 0);

  const stats = db.prepare(`SELECT
      COALESCE(SUM(CASE WHEN type='credit' THEN total_amount ELSE 0 END),0) AS total_credit,
      COALESCE(SUM(CASE WHEN type='payment' THEN total_amount ELSE 0 END),0) AS total_recovered,
      COALESCE(SUM(CASE WHEN type='credit' AND created_at >= ? THEN total_amount ELSE 0 END),0) AS today_credit,
      COALESCE(SUM(CASE WHEN type='payment' AND created_at >= ? THEN total_amount ELSE 0 END),0) AS today_payments
    FROM transactions`).get(start.toISOString(), start.toISOString());

  const topDebtor = db.prepare(`SELECT c.id, c.name,
      COALESCE(SUM(CASE WHEN t.type='credit' THEN t.total_amount ELSE -t.total_amount END),0) AS balance
    FROM customers c LEFT JOIN transactions t ON t.customer_id = c.id
    GROUP BY c.id ORDER BY balance DESC LIMIT 1`).get();

  const overdueCutoff = new Date(Date.now() - overdueDays * 24 * 3600 * 1000).toISOString();
  const overdueCustomers = db.prepare(`
    SELECT c.id, c.name, c.mobile, MAX(t.created_at) AS last_activity
    FROM customers c
    LEFT JOIN transactions t ON t.customer_id = c.id
    GROUP BY c.id
    HAVING COALESCE(MAX(t.created_at), c.created_at) < ?
    ORDER BY last_activity ASC
    LIMIT 20
  `).all(overdueCutoff);

  const totalCustomers = db.prepare('SELECT COUNT(*) c FROM customers').get().c;
  res.json({
    total_credit: stats.total_credit,
    total_recovered: stats.total_recovered,
    pending_amount: stats.total_credit - stats.total_recovered,
    today_credit: stats.today_credit,
    today_payments: stats.today_payments,
    total_customers: totalCustomers,
    top_debtor: topDebtor || null,
    overdue_customers: overdueCustomers
  });
});

const port = process.env.PORT || 4000;
app.listen(port, () => console.log(`Server running on http://localhost:${port}`));
