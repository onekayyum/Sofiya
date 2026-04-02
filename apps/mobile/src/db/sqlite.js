import * as SQLite from 'expo-sqlite';

const dbPromise = SQLite.openDatabaseAsync('udhaar.db');
const now = () => new Date().toISOString();
const id = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

export async function initDb() {
  const db = await dbPromise;
  await db.execAsync(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS customers (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      mobile TEXT UNIQUE NOT NULL,
      photo TEXT,
      unique_id TEXT UNIQUE NOT NULL,
      index_number INTEGER UNIQUE,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      sync_status TEXT NOT NULL CHECK (sync_status IN ('pending','synced'))
    );
    CREATE TABLE IF NOT EXISTS products (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      barcode TEXT UNIQUE NOT NULL,
      price REAL NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      sync_status TEXT NOT NULL CHECK (sync_status IN ('pending','synced'))
    );
    CREATE TABLE IF NOT EXISTS transactions (
      id TEXT PRIMARY KEY,
      customer_id TEXT NOT NULL,
      type TEXT NOT NULL CHECK (type IN ('credit','payment')),
      total_amount REAL NOT NULL,
      note TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      sync_status TEXT NOT NULL CHECK (sync_status IN ('pending','synced')),
      FOREIGN KEY (customer_id) REFERENCES customers(id)
    );
    CREATE TABLE IF NOT EXISTS transaction_items (
      id TEXT PRIMARY KEY,
      transaction_id TEXT NOT NULL,
      product_id TEXT NOT NULL,
      quantity REAL NOT NULL,
      price REAL NOT NULL,
      FOREIGN KEY (transaction_id) REFERENCES transactions(id),
      FOREIGN KEY (product_id) REFERENCES products(id)
    );
    CREATE TABLE IF NOT EXISTS conflict_log (
      id INTEGER PRIMARY KEY,
      table_name TEXT NOT NULL,
      record_id TEXT NOT NULL,
      local_payload TEXT NOT NULL,
      incoming_payload TEXT NOT NULL,
      conflict_time TEXT NOT NULL,
      reason TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS app_meta (k TEXT PRIMARY KEY, v TEXT);
    CREATE INDEX IF NOT EXISTS idx_customers_mobile ON customers(mobile);
    CREATE INDEX IF NOT EXISTS idx_customers_unique_id ON customers(unique_id);
    CREATE INDEX IF NOT EXISTS idx_products_barcode ON products(barcode);
    CREATE INDEX IF NOT EXISTS idx_transactions_customer ON transactions(customer_id);
  `);
}

export async function queryAll(sql, params = []) { const db = await dbPromise; return db.getAllAsync(sql, params); }
export async function queryOne(sql, params = []) { const db = await dbPromise; return db.getFirstAsync(sql, params); }
export async function run(sql, params = []) { const db = await dbPromise; return db.runAsync(sql, params); }

export async function createCustomer(data) {
  const created = now();
  const idxRow = await queryOne('SELECT COALESCE(MAX(index_number),0)+1 idx FROM customers');
  const record = { id: id(), ...data, index_number: idxRow.idx, created_at: created, updated_at: created, sync_status: 'pending' };
  await run('INSERT INTO customers (id,name,mobile,photo,unique_id,index_number,created_at,updated_at,sync_status) VALUES (?,?,?,?,?,?,?,?,?)', [record.id, record.name, record.mobile, record.photo || null, record.unique_id, record.index_number, record.created_at, record.updated_at, record.sync_status]);
  return record;
}

export async function saveProduct(data) {
  const t = now();
  if (data.id) {
    await run('UPDATE products SET name=?, barcode=?, price=?, updated_at=?, sync_status=? WHERE id=?', [data.name, data.barcode, data.price, t, 'pending', data.id]);
    return { ...data, updated_at: t, sync_status: 'pending' };
  }
  const record = { id: id(), ...data, created_at: t, updated_at: t, sync_status: 'pending' };
  await run('INSERT INTO products (id,name,barcode,price,created_at,updated_at,sync_status) VALUES (?,?,?,?,?,?,?)', [record.id, record.name, record.barcode, Number(record.price), record.created_at, record.updated_at, record.sync_status]);
  return record;
}

export async function savePayment(customer_id, amount, note = null) {
  const t = now();
  const txId = id();
  await run('INSERT INTO transactions (id, customer_id, type, total_amount, note, created_at, updated_at, sync_status) VALUES (?,?,?,?,?,?,?,?)', [txId, customer_id, 'payment', amount, note, t, t, 'pending']);
}

export async function saveCredit(customer_id, batch, note = null) {
  const t = now();
  const txId = id();
  const total = batch.reduce((s, b) => s + b.quantity * b.price, 0);
  await run('INSERT INTO transactions (id, customer_id, type, total_amount, note, created_at, updated_at, sync_status) VALUES (?,?,?,?,?,?,?,?)', [txId, customer_id, 'credit', total, note, t, t, 'pending']);
  for (const item of batch) {
    await run('INSERT INTO transaction_items (id, transaction_id, product_id, quantity, price) VALUES (?,?,?,?,?)', [id(), txId, item.product_id, item.quantity, item.price]);
  }
}

export async function getCustomerBalance(customer_id) {
  const r = await queryOne(`SELECT
    COALESCE(SUM(CASE WHEN type='credit' THEN total_amount ELSE 0 END),0) as c,
    COALESCE(SUM(CASE WHEN type='payment' THEN total_amount ELSE 0 END),0) as p
    FROM transactions WHERE customer_id=?`, [customer_id]);
  return Number(r.c) - Number(r.p);
}

export async function getPendingData() {
  return {
    customers: await queryAll("SELECT * FROM customers WHERE sync_status='pending'"),
    products: await queryAll("SELECT * FROM products WHERE sync_status='pending'"),
    transactions: await queryAll("SELECT * FROM transactions WHERE sync_status='pending'"),
    transaction_items: await queryAll('SELECT * FROM transaction_items WHERE transaction_id IN (SELECT id FROM transactions WHERE sync_status=\'pending\')')
  };
}

export async function markSynced(table, ids) {
  if (!ids.length) return;
  await run(`UPDATE ${table} SET sync_status='synced' WHERE id IN (${ids.map(() => '?').join(',')})`, ids);
}

export async function logConflict(table, recordId, localPayload, incomingPayload, reason) {
  await run('INSERT INTO conflict_log (table_name, record_id, local_payload, incoming_payload, conflict_time, reason) VALUES (?,?,?,?,?,?)', [table, recordId, JSON.stringify(localPayload), JSON.stringify(incomingPayload), now(), reason]);
}

export async function upsertRows(table, rows) {
  for (const row of rows) {
    const exists = await queryOne(`SELECT * FROM ${table} WHERE id=?`, [row.id]);
    if (!exists) {
      const cols = Object.keys(row);
      await run(`INSERT INTO ${table} (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`, cols.map((k) => row[k]));
    } else if (new Date(row.updated_at).getTime() > new Date(exists.updated_at).getTime()) {
      await logConflict(table, row.id, exists, row, 'both-updated-last-write-wins');
      const cols = Object.keys(row).filter((c) => c !== 'id');
      await run(`UPDATE ${table} SET ${cols.map((c) => `${c}=?`).join(',')} WHERE id=?`, [...cols.map((c) => row[c]), row.id]);
    } else if (new Date(row.updated_at).getTime() < new Date(exists.updated_at).getTime()) {
      await logConflict(table, row.id, exists, row, 'incoming-stale-ignored');
    }
  }
}

export async function getMeta(key) { const row = await queryOne('SELECT v FROM app_meta WHERE k=?', [key]); return row?.v || null; }
export async function setMeta(key, value) { await run('INSERT OR REPLACE INTO app_meta (k,v) VALUES (?,?)', [key, value]); }

export async function exportAllData() {
  return {
    customers: await queryAll('SELECT * FROM customers'),
    products: await queryAll('SELECT * FROM products'),
    transactions: await queryAll('SELECT * FROM transactions'),
    transaction_items: await queryAll('SELECT * FROM transaction_items'),
    exported_at: now()
  };
}

export async function restoreAllData(payload) {
  if (!Array.isArray(payload.customers) || !Array.isArray(payload.products) || !Array.isArray(payload.transactions) || !Array.isArray(payload.transaction_items)) {
    throw new Error('Invalid backup format');
  }
  await upsertRows('customers', payload.customers);
  await upsertRows('products', payload.products);
  await upsertRows('transactions', payload.transactions);
  await upsertRows('transaction_items', payload.transaction_items);
}
