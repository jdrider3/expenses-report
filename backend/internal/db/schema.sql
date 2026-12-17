PRAGMA foreign_keys = ON;

-- Accounts. The admin only manages accounts; every financial row below belongs to a board of a user.
-- email is NULL for password-only accounts (the admin). password_hash '' means no password (Google only).
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL COLLATE NOCASE UNIQUE,
  email TEXT COLLATE NOCASE UNIQUE,
  password_hash TEXT NOT NULL DEFAULT '',
  google_sub TEXT UNIQUE,
  role TEXT NOT NULL CHECK (role IN ('admin','user')),
  active INTEGER NOT NULL DEFAULT 1,
  must_change_password INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Login sessions. The token is stored hashed; times are Unix seconds.
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  last_seen INTEGER NOT NULL
);

-- What happened, for the admin to read: account changes and sign-ins. Names are copied as text and target_id has no
-- foreign key, so the record outlives a deleted account. Never holds passwords, hashes or tokens. Times are Unix seconds.
CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at INTEGER NOT NULL,
  actor_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  actor TEXT NOT NULL DEFAULT '',
  action TEXT NOT NULL,
  target_id INTEGER,
  target TEXT NOT NULL DEFAULT '',
  detail TEXT NOT NULL DEFAULT '',
  ip TEXT NOT NULL DEFAULT ''
);

-- A board is a separate set of finances (for example "Casa" or "Personal"): months, plantillas and debts belong to
-- one board, and the board belongs to a user.
CREATE TABLE IF NOT EXISTS boards (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  icon TEXT NOT NULL DEFAULT 'personal', -- one of store.BoardIcons
  UNIQUE (user_id, name)
);

-- Who else can open a board. grantee is the email the owner typed (a username when there is no Google or Microsoft
-- login), deliberately not a user id: a share is stored the same whether or not such an account exists, so nothing
-- reveals who has one, and it applies once one does.
CREATE TABLE IF NOT EXISTS board_shares (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  board_id INTEGER NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
  grantee TEXT NOT NULL COLLATE NOCASE,
  mode TEXT NOT NULL CHECK (mode IN ('view','edit')),
  UNIQUE (board_id, grantee)
);

CREATE TABLE IF NOT EXISTS months (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  board_id INTEGER NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
  year INTEGER NOT NULL,
  month INTEGER NOT NULL CHECK (month BETWEEN 1 AND 12),
  savings_base INTEGER NOT NULL DEFAULT 0,
  savings_goal INTEGER NOT NULL DEFAULT 0,
  closed_at TEXT,
  close_destination TEXT,
  close_snapshot TEXT,
  UNIQUE (board_id, year, month)
);
CREATE TABLE IF NOT EXISTS fixed_templates (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  board_id INTEGER NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
  category TEXT NOT NULL,
  concept TEXT NOT NULL,
  due_day INTEGER NOT NULL CHECK (due_day BETWEEN 1 AND 31),
  default_amount INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS income_templates (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  board_id INTEGER NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
  source TEXT NOT NULL,
  default_amount INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS fixed_expenses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  month_id INTEGER NOT NULL REFERENCES months(id) ON DELETE CASCADE,
  template_id INTEGER,
  category TEXT NOT NULL,
  concept TEXT NOT NULL,
  due_date TEXT NOT NULL,
  amount INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'Pendiente' CHECK (status IN ('Pendiente','Pagado','N/A'))
);
CREATE TABLE IF NOT EXISTS incomes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  month_id INTEGER NOT NULL REFERENCES months(id) ON DELETE CASCADE,
  template_id INTEGER,
  source TEXT NOT NULL,
  amount INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'Pendiente' CHECK (status IN ('Pendiente','Recibido','N/A')),
  carry_from_month_id INTEGER
);
CREATE TABLE IF NOT EXISTS fund_contributions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  month_id INTEGER NOT NULL REFERENCES months(id) ON DELETE CASCADE,
  quincena INTEGER NOT NULL CHECK (quincena IN (1,2)),
  amount INTEGER NOT NULL DEFAULT 0,
  UNIQUE (month_id, quincena)
);
CREATE TABLE IF NOT EXISTS variable_expenses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  month_id INTEGER NOT NULL REFERENCES months(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  concept TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT '',
  amount INTEGER NOT NULL DEFAULT 0
);

-- Each board's default budget for Otros gastos, copied into each new month (one row per board, created on first save).
-- Quincenal: two contributions (aporte1, aporte2). Mensual: one contribution (aporte1).
CREATE TABLE IF NOT EXISTS fund_settings (
  board_id INTEGER PRIMARY KEY REFERENCES boards(id) ON DELETE CASCADE,
  frequency TEXT NOT NULL DEFAULT 'Quincenal' CHECK (frequency IN ('Quincenal','Mensual')),
  aporte1 INTEGER NOT NULL DEFAULT 0,
  aporte2 INTEGER NOT NULL DEFAULT 0
);

-- Each board's Ahorro defaults: base amount for each new month and the savings goal (one row per board, created on first save).
CREATE TABLE IF NOT EXISTS savings_settings (
  board_id INTEGER PRIMARY KEY REFERENCES boards(id) ON DELETE CASCADE,
  default_base INTEGER NOT NULL DEFAULT 0,
  goal INTEGER NOT NULL DEFAULT 0
);

-- Debts with a fixed cuota, independent of the months. balance, next_number and next_month ("YYYY-MM") are the
-- current state: they move with each registered cuota or abono. rate is a percent (EA or MV); money is integer.
CREATE TABLE IF NOT EXISTS debts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  board_id INTEGER NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  entity TEXT NOT NULL DEFAULT '',
  original_amount INTEGER NOT NULL,
  balance INTEGER NOT NULL,
  rate REAL NOT NULL,
  rate_type TEXT NOT NULL CHECK (rate_type IN ('EA','MV')),
  payment INTEGER NOT NULL,
  insurance INTEGER NOT NULL DEFAULT 0,
  next_number INTEGER NOT NULL,
  total_installments INTEGER NOT NULL,
  due_day INTEGER NOT NULL CHECK (due_day BETWEEN 1 AND 31),
  next_month TEXT NOT NULL
);

-- History of a debt. The prev_* columns are the state before the entry, to undo it; locked entries predate an
-- edit of the debt and can no longer be undone.
CREATE TABLE IF NOT EXISTS debt_entries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  debt_id INTEGER NOT NULL REFERENCES debts(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('cuota','abono')),
  date TEXT NOT NULL,
  number INTEGER NOT NULL DEFAULT 0,
  amount INTEGER NOT NULL,
  interest INTEGER NOT NULL DEFAULT 0,
  strategy TEXT NOT NULL DEFAULT '',
  locked INTEGER NOT NULL DEFAULT 0,
  prev_balance INTEGER NOT NULL,
  prev_payment INTEGER NOT NULL,
  prev_next_number INTEGER NOT NULL,
  prev_total INTEGER NOT NULL,
  prev_next_month TEXT NOT NULL
);

-- In-app notifications: one row per notice and account. The hourly generator (store/notifications.go) inserts them,
-- and dedupe_key keeps it from adding the same notice twice (a dismissed row stays so it does not come back).
-- Whoever lost access to the board never sees its rows (checked on every read), and the generator deletes them.
CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  board_id INTEGER NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('due_soon','due_today','ready_to_close','month_closed','shared')),
  severity TEXT NOT NULL CHECK (severity IN ('info','warning','danger')),
  title TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT '',
  month_id INTEGER REFERENCES months(id) ON DELETE CASCADE,
  debt_id INTEGER REFERENCES debts(id) ON DELETE CASCADE,
  expense_id INTEGER REFERENCES fixed_expenses(id) ON DELETE CASCADE,
  due_on TEXT NOT NULL DEFAULT '',
  dedupe_key TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  read_at INTEGER,
  dismissed_at INTEGER,
  UNIQUE (user_id, dedupe_key)
);
CREATE INDEX IF NOT EXISTS notifications_user ON notifications(user_id, created_at);
