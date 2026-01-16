import Database from 'better-sqlite3';
import { randomUUID } from 'crypto';
import { initializeDatabase } from './schema.js';
import type { Memory, MemoryMetadata, MemoryRow, SearchResult } from '../types.js';

export class MootDB {
  private db: Database.Database;

  constructor(dbPath: string) {
    this.db = new Database(dbPath);
    initializeDatabase(this.db);
  }

  save(content: string, metadata: MemoryMetadata = {}): Memory {
    const id = randomUUID();
    const now = new Date().toISOString();
    const metadataJson = JSON.stringify(metadata);

    const stmt = this.db.prepare(`
      INSERT INTO memories (id, content, metadata, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?)
    `);

    stmt.run(id, content, metadataJson, now, now);

    return {
      id,
      content,
      metadata,
      createdAt: now,
      updatedAt: now,
    };
  }

  recall(query: string, options: { project?: string; limit?: number } = {}): SearchResult[] {
    const { project, limit = 10 } = options;

    let sql: string;
    let params: (string | number)[];

    if (project) {
      sql = `
        SELECT m.*,
               bm25(memories_fts) as score
        FROM memories_fts fts
        JOIN memories m ON fts.id = m.id
        WHERE memories_fts MATCH ?
          AND json_extract(m.metadata, '$.project') = ?
        ORDER BY score
        LIMIT ?
      `;
      params = [this.formatFTSQuery(query), project, limit];
    } else {
      sql = `
        SELECT m.*,
               bm25(memories_fts) as score
        FROM memories_fts fts
        JOIN memories m ON fts.id = m.id
        WHERE memories_fts MATCH ?
        ORDER BY score
        LIMIT ?
      `;
      params = [this.formatFTSQuery(query), limit];
    }

    const stmt = this.db.prepare(sql);
    const rows = stmt.all(...params) as (MemoryRow & { score: number })[];

    return rows.map((row) => ({
      memory: this.rowToMemory(row),
      score: Math.abs(row.score), // bm25 returns negative scores
    }));
  }

  getRecent(options: { project?: string; limit?: number } = {}): Memory[] {
    const { project, limit = 20 } = options;

    let sql: string;
    let params: (string | number)[];

    if (project) {
      sql = `
        SELECT * FROM memories
        WHERE json_extract(metadata, '$.project') = ?
        ORDER BY updated_at DESC
        LIMIT ?
      `;
      params = [project, limit];
    } else {
      sql = `SELECT * FROM memories ORDER BY updated_at DESC LIMIT ?`;
      params = [limit];
    }

    const stmt = this.db.prepare(sql);
    const rows = stmt.all(...params) as MemoryRow[];

    return rows.map((row) => this.rowToMemory(row));
  }

  get(id: string): Memory | null {
    const stmt = this.db.prepare('SELECT * FROM memories WHERE id = ?');
    const row = stmt.get(id) as MemoryRow | undefined;

    return row ? this.rowToMemory(row) : null;
  }

  update(id: string, content: string, metadata?: MemoryMetadata): Memory | null {
    const existing = this.get(id);
    if (!existing) return null;

    const now = new Date().toISOString();
    const newMetadata = metadata ?? existing.metadata;
    const metadataJson = JSON.stringify(newMetadata);

    const stmt = this.db.prepare(`
      UPDATE memories
      SET content = ?, metadata = ?, updated_at = ?
      WHERE id = ?
    `);

    stmt.run(content, metadataJson, now, id);

    return {
      ...existing,
      content,
      metadata: newMetadata,
      updatedAt: now,
    };
  }

  forget(id: string): boolean {
    const stmt = this.db.prepare('DELETE FROM memories WHERE id = ?');
    const result = stmt.run(id);
    return result.changes > 0;
  }

  forgetByContent(query: string, project?: string): number {
    // Find matching memories first
    const matches = this.recall(query, { project, limit: 100 });

    if (matches.length === 0) return 0;

    const ids = matches.map((m) => m.memory.id);
    const placeholders = ids.map(() => '?').join(',');

    const stmt = this.db.prepare(`DELETE FROM memories WHERE id IN (${placeholders})`);
    const result = stmt.run(...ids);

    return result.changes;
  }

  list(options: { project?: string; limit?: number; offset?: number } = {}): {
    memories: Memory[];
    total: number;
  } {
    const { project, limit = 50, offset = 0 } = options;

    let countSql: string;
    let listSql: string;
    let params: (string | number)[];

    if (project) {
      countSql = `SELECT COUNT(*) as count FROM memories WHERE json_extract(metadata, '$.project') = ?`;
      listSql = `
        SELECT * FROM memories
        WHERE json_extract(metadata, '$.project') = ?
        ORDER BY updated_at DESC
        LIMIT ? OFFSET ?
      `;
      params = [project];
    } else {
      countSql = `SELECT COUNT(*) as count FROM memories`;
      listSql = `SELECT * FROM memories ORDER BY updated_at DESC LIMIT ? OFFSET ?`;
      params = [];
    }

    const countStmt = this.db.prepare(countSql);
    const { count: total } = countStmt.get(...params) as { count: number };

    const listStmt = this.db.prepare(listSql);
    const rows = listStmt.all(...params, limit, offset) as MemoryRow[];

    return {
      memories: rows.map((row) => this.rowToMemory(row)),
      total,
    };
  }

  getStats(): { totalMemories: number; projects: string[] } {
    const countStmt = this.db.prepare('SELECT COUNT(*) as count FROM memories');
    const { count } = countStmt.get() as { count: number };

    const projectsStmt = this.db.prepare(`
      SELECT DISTINCT json_extract(metadata, '$.project') as project
      FROM memories
      WHERE json_extract(metadata, '$.project') IS NOT NULL
    `);
    const projectRows = projectsStmt.all() as { project: string }[];

    return {
      totalMemories: count,
      projects: projectRows.map((r) => r.project),
    };
  }

  close(): void {
    this.db.close();
  }

  private formatFTSQuery(query: string): string {
    // Escape special FTS5 characters and create a phrase query
    const escaped = query.replace(/['"]/g, '');
    // Split into words and join with OR for more flexible matching
    const words = escaped.split(/\s+/).filter(Boolean);
    if (words.length === 0) return '""';
    if (words.length === 1) return `"${words[0]}"*`;
    return words.map((w) => `"${w}"*`).join(' OR ');
  }

  private rowToMemory(row: MemoryRow): Memory {
    return {
      id: row.id,
      content: row.content,
      embedding: row.embedding ? JSON.parse(row.embedding) : undefined,
      metadata: JSON.parse(row.metadata),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }
}
