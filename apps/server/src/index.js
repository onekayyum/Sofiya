require('dotenv').config();
const express = require('express');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const { z } = require('zod');
const { db, initDb, now, nextCustomerIndex } = require('./db');
const { signToken, authRequired } = require('./auth');

initDb();
const app = express();
app.use(cors());
app.use(express.json({ limit: '2mb' }));

const signupSchema = z.object({ username: z.string().min(3), password: z.string().min(6) });
app.post('/auth/signup', (req, res) => {
  const parsed = signupSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: parsed.error.issues[0].message });
  const { username, password } = parsed.data;
  try {
    const password_hash = bcrypt.hashSync(password, 10);
    const info = db.prepare('INSERT INTO users (username, password_hash, created_at) VALUES (?,?,?)').run(username, password_hash, now());
    const user = { id: info.lastInsertRowid, username };
    return res.json({ token: signToken(user), user });
  } catch (e) {
    if (String(e.message).includes('UNIQUE')) return res.status(409).json({ message: 'Username already exists' });
    return res.status(500).json({ message: 'Server error' });
  }
});

app.post('/auth/login', (req, res) => {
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
    if (new Date(row.updated_at).getTime() >= new Date(existing.updated_at).getTime()) {
      const cols = Object.keys(row);
      const set = cols.map((c) => `${c}=@${c}`).join(', ');
      db.prepare(`UPDATE ${table} SET ${set} WHERE id=@id`).run(row);
    }
    return;
  }

  if (uniqueCols.length) {
    for (const col of uniqueCols) {
      const conflict = db.prepare(`SELECT * FROM ${table} WHERE ${col} = ?`).get(row[col]);
      if (conflict && new Date(row.updated_at).getTime() > new Date(conflict.updated_at).getTime()) {
        db.prepare(`DELETE FROM ${table} WHERE id = ?`).run(conflict.id);
      } else if (conflict) {
        return;
      }
    }
  }

  const cols = Object.keys(row);
  const placeholders = cols.map((c) => `@${c}`).join(', ');
  db.prepare(`INSERT INTO ${table} (${cols.join(',')}) VALUES (${placeholders})`).run(row);
}

app.post('/sync/push', authRequired, (req, res) => {
  const payload = req.body;
  const tx = db.transaction(() => {
    (payload.customers || []).forEach((c) => {
      if (!c.index_number) c.index_number = nextCustomerIndex();
      upsertWithConflict('customers', c, ['mobile', 'unique_id']);
    });
    (payload.products || []).forEach((p) => upsertWithConflict('products', p, ['barcode']));
    (payload.transactions || []).forEach((t) => upsertWithConflict('transactions', t));
    (payload.transaction_items || []).forEach((i) => upsertWithConflict('transaction_items', i));
  });

  try {
    tx();
    res.json({ message: 'Synced' });
  } catch (e) {
    res.status(500).json({ message: `Sync failed: ${e.message}` });
  }
});

app.get('/sync/pull', authRequired, (req, res) => {
  const since = req.query.since || '1970-01-01T00:00:00.000Z';
  const gt = (table) => db.prepare(`SELECT * FROM ${table} WHERE updated_at > ?`).all(since);
  res.json({
    server_time: now(),
    customers: gt('customers'),
    products: gt('products'),
    transactions: gt('transactions'),
    transaction_items: gt('transaction_items')
  });
});

app.get('/dashboard', authRequired, (_, res) => {
  const stats = db.prepare(`
    SELECT
      SUM(CASE WHEN type='credit' THEN total_amount ELSE 0 END) AS total_credit,
      SUM(CASE WHEN type='payment' THEN total_amount ELSE 0 END) AS total_recovered
    FROM transactions
  `).get();

  const topDebtor = db.prepare(`
    SELECT c.id, c.name,
      COALESCE(SUM(CASE WHEN t.type='credit' THEN t.total_amount ELSE -t.total_amount END),0) AS balance
    FROM customers c
    LEFT JOIN transactions t ON t.customer_id = c.id
    GROUP BY c.id
    ORDER BY balance DESC
    LIMIT 1
  `).get();

  const totalCustomers = db.prepare('SELECT COUNT(*) c FROM customers').get().c;
  const total_credit = stats.total_credit || 0;
  const total_recovered = stats.total_recovered || 0;
  res.json({
    total_credit,
    total_recovered,
    pending_amount: total_credit - total_recovered,
    total_customers: totalCustomers,
    top_debtor: topDebtor || null
  });
});

const port = process.env.PORT || 4000;
app.listen(port, () => console.log(`Server running on http://localhost:${port}`));
