const Database = require('better-sqlite3');
const path = require('path');

const dbPath = process.env.DB_PATH || path.join(__dirname, '..', 'data.sqlite');
const db = new Database(dbPath);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

const now = () => new Date().toISOString();

function initDb() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY,
      username TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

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
      price REAL NOT NULL CHECK (price >= 0),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      sync_status TEXT NOT NULL CHECK (sync_status IN ('pending','synced'))
    );

    CREATE TABLE IF NOT EXISTS transactions (
      id TEXT PRIMARY KEY,
      customer_id TEXT NOT NULL,
      type TEXT NOT NULL CHECK (type IN ('credit','payment')),
      total_amount REAL NOT NULL CHECK (total_amount >= 0),
      note TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      sync_status TEXT NOT NULL CHECK (sync_status IN ('pending','synced')),
      FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS transaction_items (
      id TEXT PRIMARY KEY,
      transaction_id TEXT NOT NULL,
      product_id TEXT NOT NULL,
      quantity REAL NOT NULL CHECK (quantity > 0),
      price REAL NOT NULL CHECK (price >= 0),
      FOREIGN KEY (transaction_id) REFERENCES transactions(id) ON DELETE CASCADE,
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

    CREATE INDEX IF NOT EXISTS idx_customers_search ON customers(name, mobile, unique_id, index_number);
    CREATE INDEX IF NOT EXISTS idx_products_search ON products(name, barcode);
    CREATE INDEX IF NOT EXISTS idx_transactions_customer ON transactions(customer_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_customers_mobile ON customers(mobile);
    CREATE INDEX IF NOT EXISTS idx_customers_unique_id ON customers(unique_id);
    CREATE INDEX IF NOT EXISTS idx_products_barcode ON products(barcode);
    CREATE INDEX IF NOT EXISTS idx_transactions_customer_only ON transactions(customer_id);
  `);

  const txColumns = db.prepare('PRAGMA table_info(transactions)').all();
  if (!txColumns.some((c) => c.name === 'note')) {
    db.exec('ALTER TABLE transactions ADD COLUMN note TEXT');
  }

  const missing = db.prepare('SELECT COUNT(*) c FROM customers WHERE index_number IS NULL').get().c;
  if (missing > 0) {
    const rows = db.prepare('SELECT id FROM customers WHERE index_number IS NULL ORDER BY created_at').all();
    const max = db.prepare('SELECT COALESCE(MAX(index_number), 0) m FROM customers').get().m;
    const up = db.prepare('UPDATE customers SET index_number = ? WHERE id = ?');
    const tx = db.transaction(() => {
      rows.forEach((r, i) => up.run(max + i + 1, r.id));
    });
    tx();
  }
}

function nextCustomerIndex() {
  return db.prepare('SELECT COALESCE(MAX(index_number), 0) + 1 AS idx FROM customers').get().idx;
}

function logConflict(table, recordId, localRow, incomingRow, reason) {
  db.prepare('INSERT INTO conflict_log (table_name, record_id, local_payload, incoming_payload, conflict_time, reason) VALUES (?,?,?,?,?,?)')
    .run(table, recordId, JSON.stringify(localRow), JSON.stringify(incomingRow), now(), reason);
}

module.exports = { db, initDb, now, nextCustomerIndex, logConflict };
