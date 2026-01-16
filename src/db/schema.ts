import Database from 'better-sqlite3';

export function initializeDatabase(db: Database.Database): void {
  // Enable WAL mode for better concurrent access
  db.pragma('journal_mode = WAL');

  // Create memories table
  db.exec(`
    CREATE TABLE IF NOT EXISTS memories (
      id TEXT PRIMARY KEY,
      content TEXT NOT NULL,
      embedding TEXT,
      metadata TEXT DEFAULT '{}',
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now'))
    )
  `);

  // Create FTS5 virtual table for full-text search
  // Note: We store content directly (not external content table) to avoid sync issues on delete
  db.exec(`
    CREATE VIRTUAL TABLE IF NOT EXISTS memories_fts USING fts5(
      id,
      content,
      metadata
    )
  `);

  // Triggers to keep FTS index in sync
  db.exec(`
    CREATE TRIGGER IF NOT EXISTS memories_ai AFTER INSERT ON memories BEGIN
      INSERT INTO memories_fts(id, content, metadata)
      VALUES (new.id, new.content, new.metadata);
    END
  `);

  db.exec(`
    CREATE TRIGGER IF NOT EXISTS memories_ad AFTER DELETE ON memories BEGIN
      DELETE FROM memories_fts WHERE id = old.id;
    END
  `);

  db.exec(`
    CREATE TRIGGER IF NOT EXISTS memories_au AFTER UPDATE ON memories BEGIN
      DELETE FROM memories_fts WHERE id = old.id;
      INSERT INTO memories_fts(id, content, metadata)
      VALUES (new.id, new.content, new.metadata);
    END
  `);

  // Create index for project filtering
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_memories_metadata
    ON memories(json_extract(metadata, '$.project'))
  `);
}
