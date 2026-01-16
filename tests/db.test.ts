import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { MootDB } from '../src/db/index.js';
import { mkdtempSync, rmSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';

describe('MootDB', () => {
  let db: MootDB;
  let tempDir: string;
  let dbPath: string;

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), 'moot-test-'));
    dbPath = join(tempDir, 'test.db');
    db = new MootDB(dbPath);
  });

  afterEach(() => {
    db.close();
    rmSync(tempDir, { recursive: true, force: true });
  });

  describe('save', () => {
    it('should save a memory and return it with an id', () => {
      const memory = db.save('Test content');

      expect(memory.id).toBeDefined();
      expect(memory.content).toBe('Test content');
      expect(memory.createdAt).toBeDefined();
      expect(memory.updatedAt).toBeDefined();
    });

    it('should save memory with metadata', () => {
      const memory = db.save('Test with metadata', {
        project: 'test-project',
        tags: ['important', 'testing'],
        importance: 'high',
      });

      expect(memory.metadata.project).toBe('test-project');
      expect(memory.metadata.tags).toEqual(['important', 'testing']);
      expect(memory.metadata.importance).toBe('high');
    });

    it('should generate unique ids for each memory', () => {
      const memory1 = db.save('Memory 1');
      const memory2 = db.save('Memory 2');

      expect(memory1.id).not.toBe(memory2.id);
    });
  });

  describe('get', () => {
    it('should retrieve a memory by id', () => {
      const saved = db.save('Retrievable content');
      const retrieved = db.get(saved.id);

      expect(retrieved).not.toBeNull();
      expect(retrieved!.content).toBe('Retrievable content');
    });

    it('should return null for non-existent id', () => {
      const result = db.get('non-existent-id');
      expect(result).toBeNull();
    });
  });

  describe('recall', () => {
    it('should find memories by search query', () => {
      db.save('The quick brown fox jumps over the lazy dog');
      db.save('A lazy cat sleeps all day');
      db.save('Programming is fun and creative');

      const results = db.recall('lazy');

      expect(results.length).toBeGreaterThan(0);
      expect(results.some((r) => r.memory.content.includes('lazy'))).toBe(true);
    });

    it('should filter by project when specified', () => {
      db.save('Project A memory', { project: 'project-a' });
      db.save('Project B memory', { project: 'project-b' });
      db.save('Global memory');

      const results = db.recall('memory', { project: 'project-a' });

      expect(results.length).toBe(1);
      expect(results[0].memory.metadata.project).toBe('project-a');
    });

    it('should respect limit option', () => {
      for (let i = 0; i < 20; i++) {
        db.save(`Test memory number ${i}`);
      }

      const results = db.recall('memory', { limit: 5 });

      expect(results.length).toBeLessThanOrEqual(5);
    });

    it('should return empty array for no matches', () => {
      db.save('Something completely different');

      const results = db.recall('nonexistent');

      expect(results).toEqual([]);
    });
  });

  describe('update', () => {
    it('should update memory content', () => {
      const original = db.save('Original content');
      const updated = db.update(original.id, 'Updated content');

      expect(updated).not.toBeNull();
      expect(updated!.content).toBe('Updated content');
      expect(updated!.id).toBe(original.id);
      expect(updated!.updatedAt).toBeDefined();
    });

    it('should update memory metadata', () => {
      const original = db.save('Content', { importance: 'low' });
      const updated = db.update(original.id, 'Content', { importance: 'high' });

      expect(updated!.metadata.importance).toBe('high');
    });

    it('should return null for non-existent id', () => {
      const result = db.update('non-existent', 'New content');
      expect(result).toBeNull();
    });
  });

  describe('forget', () => {
    it('should delete a memory by id', () => {
      const memory = db.save('To be forgotten');
      const deleted = db.forget(memory.id);

      expect(deleted).toBe(true);
      expect(db.get(memory.id)).toBeNull();
    });

    it('should return false for non-existent id', () => {
      const result = db.forget('non-existent');
      expect(result).toBe(false);
    });
  });

  describe('forgetByContent', () => {
    it('should delete memories matching a query', () => {
      db.save('Delete this memory');
      db.save('Keep this one');

      const count = db.forgetByContent('Delete');

      expect(count).toBe(1);
      expect(db.recall('Delete')).toEqual([]);
    });

    it('should scope deletion to project when specified', () => {
      db.save('Delete in project A', { project: 'project-a' });
      db.save('Delete in project B', { project: 'project-b' });

      const count = db.forgetByContent('Delete', 'project-a');

      expect(count).toBe(1);
      expect(db.recall('Delete', { project: 'project-b' }).length).toBe(1);
    });
  });

  describe('list', () => {
    it('should list all memories with pagination', () => {
      for (let i = 0; i < 10; i++) {
        db.save(`Memory ${i}`);
      }

      const page1 = db.list({ limit: 5, offset: 0 });
      const page2 = db.list({ limit: 5, offset: 5 });

      expect(page1.memories.length).toBe(5);
      expect(page2.memories.length).toBe(5);
      expect(page1.total).toBe(10);
    });

    it('should filter by project', () => {
      db.save('Project memory', { project: 'my-project' });
      db.save('Global memory');

      const result = db.list({ project: 'my-project' });

      expect(result.memories.length).toBe(1);
      expect(result.total).toBe(1);
    });
  });

  describe('getRecent', () => {
    it('should return memories ordered by update time', () => {
      const first = db.save('First');
      db.save('Second');
      db.update(first.id, 'First updated');

      const recent = db.getRecent({ limit: 2 });

      expect(recent[0].content).toBe('First updated');
    });
  });

  describe('getStats', () => {
    it('should return correct statistics', () => {
      db.save('Memory 1', { project: 'project-a' });
      db.save('Memory 2', { project: 'project-a' });
      db.save('Memory 3', { project: 'project-b' });
      db.save('Global memory');

      const stats = db.getStats();

      expect(stats.totalMemories).toBe(4);
      expect(stats.projects).toContain('project-a');
      expect(stats.projects).toContain('project-b');
      expect(stats.projects.length).toBe(2);
    });
  });
});
