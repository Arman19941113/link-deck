-- Keep the old snapshots available for verification until the separate cleanup.
ALTER TABLE decks RENAME TO legacy_decks;
--> statement-breakpoint
CREATE TABLE decks (
  user_id TEXT PRIMARY KEY NOT NULL,
  revision INTEGER NOT NULL CHECK (revision > 0),
  committed_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE categories (
  user_id TEXT NOT NULL REFERENCES decks(user_id),
  id TEXT NOT NULL,
  name TEXT NOT NULL,
  sort_order REAL NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (user_id, id)
);
--> statement-breakpoint
CREATE TABLE icon_files (
  user_id TEXT NOT NULL REFERENCES decks(user_id),
  id TEXT NOT NULL,
  sha256 TEXT NOT NULL,
  name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size INTEGER NOT NULL CHECK (size > 0),
  created_at TEXT NOT NULL,
  PRIMARY KEY (user_id, id)
);
--> statement-breakpoint
CREATE TABLE links (
  user_id TEXT NOT NULL REFERENCES decks(user_id),
  id TEXT NOT NULL,
  category_id TEXT NOT NULL,
  name TEXT NOT NULL,
  url TEXT NOT NULL,
  note TEXT,
  icon_json TEXT NOT NULL CHECK (json_valid(icon_json)),
  icon_file_id TEXT GENERATED ALWAYS AS (
    CASE WHEN json_extract(icon_json, '$.type') = 'file' THEN json_extract(icon_json, '$.fileId') END
  ) STORED,
  sort_order REAL NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (user_id, id),
  FOREIGN KEY (user_id, category_id) REFERENCES categories(user_id, id),
  FOREIGN KEY (user_id, icon_file_id) REFERENCES icon_files(user_id, id)
);
--> statement-breakpoint
CREATE INDEX categories_by_order ON categories(user_id, sort_order);
--> statement-breakpoint
CREATE INDEX links_by_category ON links(user_id, category_id, sort_order);
--> statement-breakpoint
CREATE INDEX links_by_icon ON links(user_id, icon_file_id);
--> statement-breakpoint
CREATE INDEX icons_by_hash ON icon_files(user_id, sha256);
