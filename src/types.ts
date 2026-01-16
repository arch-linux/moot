export interface Memory {
  id: string;
  content: string;
  embedding?: number[];
  metadata: MemoryMetadata;
  createdAt: string;
  updatedAt: string;
}

export interface MemoryMetadata {
  project?: string;
  tags?: string[];
  source?: string;
  importance?: 'low' | 'medium' | 'high';
}

export interface MemoryRow {
  id: string;
  content: string;
  embedding: string | null;
  metadata: string;
  created_at: string;
  updated_at: string;
}

export interface SearchResult {
  memory: Memory;
  score: number;
}

export interface MootConfig {
  dataDir: string;
  defaultProject?: string;
}
