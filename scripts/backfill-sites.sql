-- Run once as a single D1 batch after 0001, before enabling writes.
INSERT INTO decks (user_id, revision, committed_at)
SELECT user_id, revision, committed_at FROM legacy_decks;
--> statement-breakpoint
INSERT INTO categories (user_id, id, name, sort_order, created_at, updated_at)
SELECT d.user_id, c.value ->> '$.id', c.value ->> '$.name', c.value ->> '$.order',
       c.value ->> '$.createdAt', c.value ->> '$.updatedAt'
FROM legacy_decks d, json_each(d.payload_json, '$.categories') c;
--> statement-breakpoint
INSERT INTO icon_files (user_id, id, sha256, name, mime_type, size, created_at)
SELECT d.user_id, f.value ->> '$.id', f.value ->> '$.sha256', f.value ->> '$.name',
       f.value ->> '$.mimeType', f.value ->> '$.size', f.value ->> '$.createdAt'
FROM legacy_decks d, json_each(d.payload_json, '$.iconFiles') f;
--> statement-breakpoint
INSERT INTO links (user_id, id, category_id, name, url, note, icon_json, sort_order, created_at, updated_at)
SELECT d.user_id, l.value ->> '$.id', l.value ->> '$.categoryId', l.value ->> '$.name',
       l.value ->> '$.url', l.value ->> '$.note', l.value -> '$.icon', l.value ->> '$.order',
       l.value ->> '$.createdAt', l.value ->> '$.updatedAt'
FROM legacy_decks d, json_each(d.payload_json, '$.links') l;
