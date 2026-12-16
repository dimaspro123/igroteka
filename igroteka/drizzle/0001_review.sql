CREATE TABLE ordered_comparisons (
  position INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  game_id INTEGER NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  UNIQUE(user_id, game_id)
);
--> statement-breakpoint
INSERT INTO ordered_comparisons(user_id, game_id) SELECT user_id, game_id FROM comparisons ORDER BY rowid;
--> statement-breakpoint
DROP TABLE comparisons;
--> statement-breakpoint
ALTER TABLE ordered_comparisons RENAME TO comparisons;
--> statement-breakpoint
CREATE TABLE preferences (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  game_id INTEGER NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  rating INTEGER CHECK (rating BETWEEN 1 AND 5),
  favorite INTEGER NOT NULL DEFAULT 0 CHECK (favorite IN (0, 1)),
  PRIMARY KEY (user_id, game_id)
);
--> statement-breakpoint
CREATE INDEX feedback_email_time ON feedback(lower(email), created_at);
