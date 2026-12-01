PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS months (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  year INTEGER NOT NULL,
  month INTEGER NOT NULL CHECK (month BETWEEN 1 AND 12),
  UNIQUE (year, month)
);
CREATE TABLE IF NOT EXISTS fixed_templates (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  category TEXT NOT NULL,
  concept TEXT NOT NULL,
  due_day INTEGER NOT NULL CHECK (due_day BETWEEN 1 AND 31),
  default_amount INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS income_templates (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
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
  status TEXT NOT NULL DEFAULT 'Pendiente' CHECK (status IN ('Pendiente','Recibido','N/A'))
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

-- Default budget for Otros gastos, copied into each new month (a single row, id = 1).
-- Quincenal: two contributions (aporte1, aporte2). Mensual: one contribution (aporte1).
CREATE TABLE IF NOT EXISTS fund_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  frequency TEXT NOT NULL DEFAULT 'Quincenal' CHECK (frequency IN ('Quincenal','Mensual')),
  aporte1 INTEGER NOT NULL DEFAULT 0,
  aporte2 INTEGER NOT NULL DEFAULT 0
);
INSERT OR IGNORE INTO fund_settings(id) VALUES (1);

-- Ahorro: default base amount for each new month and the savings goal (a single row, id = 1).
CREATE TABLE IF NOT EXISTS savings_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  default_base INTEGER NOT NULL DEFAULT 0,
  goal INTEGER NOT NULL DEFAULT 0
);
INSERT OR IGNORE INTO savings_settings(id) VALUES (1);

-- Columns that the pre-auth migrations added to existing databases.
ALTER TABLE months ADD COLUMN savings_base INTEGER NOT NULL DEFAULT 0;
ALTER TABLE months ADD COLUMN closed_at TEXT;
ALTER TABLE months ADD COLUMN close_destination TEXT;
ALTER TABLE months ADD COLUMN close_snapshot TEXT;
ALTER TABLE incomes ADD COLUMN carry_from_month_id INTEGER;
