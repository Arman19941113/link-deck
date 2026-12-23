-- Run after 0001, while writes are paused and before retiring legacy_decks.
-- An empty result means all accounts, row counts and stored fields match.
SELECT d.user_id, 'deck' AS mismatch
FROM legacy_decks d LEFT JOIN decks n ON n.user_id = d.user_id
WHERE d.revision IS NOT n.revision OR d.committed_at IS NOT n.committed_at
   OR (d.payload_json ->> '$.schemaVersion') IS NOT 1
   OR json_array_length(d.payload_json, '$.categories') IS NOT (SELECT count(*) FROM categories WHERE user_id = d.user_id)
   OR json_array_length(d.payload_json, '$.links') IS NOT (SELECT count(*) FROM links WHERE user_id = d.user_id)
   OR json_array_length(d.payload_json, '$.iconFiles') IS NOT (SELECT count(*) FROM icon_files WHERE user_id = d.user_id)
UNION
SELECT user_id, 'unexpected account' FROM decks WHERE user_id NOT IN (SELECT user_id FROM legacy_decks)
UNION
SELECT d.user_id, 'category'
FROM legacy_decks d JOIN json_each(d.payload_json, '$.categories') old
LEFT JOIN categories c ON c.user_id = d.user_id AND c.id = old.value ->> '$.id'
WHERE c.id IS NULL OR c.name IS NOT old.value ->> '$.name'
   OR c.sort_order IS NOT old.value ->> '$.order'
   OR c.created_at IS NOT old.value ->> '$.createdAt' OR c.updated_at IS NOT old.value ->> '$.updatedAt'
UNION
SELECT d.user_id, 'link'
FROM legacy_decks d JOIN json_each(d.payload_json, '$.links') old
LEFT JOIN links l ON l.user_id = d.user_id AND l.id = old.value ->> '$.id'
WHERE l.id IS NULL OR l.category_id IS NOT old.value ->> '$.categoryId'
   OR l.name IS NOT old.value ->> '$.name' OR l.url IS NOT old.value ->> '$.url'
   OR l.note IS NOT old.value ->> '$.note' OR l.icon_json IS NOT old.value -> '$.icon'
   OR l.icon_file_id IS NOT old.value ->> '$.icon.fileId'
   OR l.sort_order IS NOT old.value ->> '$.order'
   OR l.created_at IS NOT old.value ->> '$.createdAt' OR l.updated_at IS NOT old.value ->> '$.updatedAt'
UNION
SELECT d.user_id, 'icon'
FROM legacy_decks d JOIN json_each(d.payload_json, '$.iconFiles') old
LEFT JOIN icon_files f ON f.user_id = d.user_id AND f.id = old.value ->> '$.id'
WHERE f.id IS NULL OR f.sha256 IS NOT old.value ->> '$.sha256'
   OR f.name IS NOT old.value ->> '$.name' OR f.mime_type IS NOT old.value ->> '$.mimeType'
   OR f.size IS NOT old.value ->> '$.size' OR f.created_at IS NOT old.value ->> '$.createdAt'
ORDER BY 1, 2;
