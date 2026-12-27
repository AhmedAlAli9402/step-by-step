package database

import "database/sql"

const schema = `
CREATE TABLE IF NOT EXISTS users (
	id SERIAL PRIMARY KEY,
	username TEXT NOT NULL UNIQUE,
	password_hash TEXT NOT NULL,
	created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS todos (
	id SERIAL PRIMARY KEY,
	title TEXT NOT NULL,
	completed BOOLEAN NOT NULL DEFAULT FALSE,
	due_date DATE NOT NULL,
	score INTEGER NOT NULL DEFAULT 0,
	score_max INTEGER NOT NULL DEFAULT 10,
	weekly_group_id TEXT,
	user_id INTEGER REFERENCES users(id) ON DELETE SET NULL
);

ALTER TABLE todos
	ADD COLUMN IF NOT EXISTS score INTEGER NOT NULL DEFAULT 0;

ALTER TABLE todos
	ADD COLUMN IF NOT EXISTS score_max INTEGER NOT NULL DEFAULT 10;

ALTER TABLE todos
	ADD COLUMN IF NOT EXISTS weekly_group_id TEXT;

ALTER TABLE todos
	ADD COLUMN IF NOT EXISTS user_id INTEGER REFERENCES users(id) ON DELETE SET NULL;

ALTER TABLE todos
	ADD COLUMN IF NOT EXISTS period TEXT NOT NULL DEFAULT 'day';

CREATE INDEX IF NOT EXISTS idx_todos_user_date ON todos(user_id, due_date);

CREATE INDEX IF NOT EXISTS idx_todos_due_date ON todos(due_date);

CREATE TABLE IF NOT EXISTS daily_results (
	date DATE PRIMARY KEY,
	total_score INTEGER NOT NULL,
	total_max INTEGER NOT NULL,
	percent DOUBLE PRECISION NOT NULL,
	delta DOUBLE PRECISION NOT NULL
);

CREATE TABLE IF NOT EXISTS user_daily_results (
	user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
	date DATE NOT NULL,
	total_score INTEGER NOT NULL,
	total_max INTEGER NOT NULL,
	percent DOUBLE PRECISION NOT NULL,
	delta DOUBLE PRECISION NOT NULL,
	PRIMARY KEY (user_id, date)
);

CREATE INDEX IF NOT EXISTS idx_user_daily_results_date ON user_daily_results(date);`

// EnsureSchema creates the todos table/index if they are missing.
func EnsureSchema(db *sql.DB) error {
	_, err := db.Exec(schema)
	return err
}
