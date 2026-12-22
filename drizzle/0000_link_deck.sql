CREATE TABLE decks (
  user_id TEXT PRIMARY KEY NOT NULL,
  revision INTEGER NOT NULL CHECK (revision > 0),
  payload_json TEXT NOT NULL CHECK (json_valid(payload_json) AND json_type(payload_json) = 'object'),
  committed_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE sync_clients (
  user_id TEXT NOT NULL REFERENCES decks(user_id) ON DELETE CASCADE,
  client_id TEXT NOT NULL,
  last_seq INTEGER NOT NULL CHECK (last_seq > 0),
  PRIMARY KEY (user_id, client_id)
);
