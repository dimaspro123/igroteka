CREATE TABLE users (id INTEGER PRIMARY KEY, email TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE games (id INTEGER PRIMARY KEY, title TEXT NOT NULL, genre TEXT NOT NULL, players_min INTEGER NOT NULL, players_max INTEGER NOT NULL, time_min INTEGER NOT NULL, time_max INTEGER NOT NULL, age INTEGER NOT NULL, price INTEGER NOT NULL, description TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE comparisons (user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, game_id INTEGER NOT NULL REFERENCES games(id) ON DELETE CASCADE, PRIMARY KEY(user_id, game_id));
--> statement-breakpoint
CREATE TABLE sessions (token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires_at INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE feedback (id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL, message TEXT NOT NULL, created_at INTEGER NOT NULL);
