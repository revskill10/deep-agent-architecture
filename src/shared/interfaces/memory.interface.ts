export interface MemoryEntry {
  id: string;
  content: any;
  type: MemoryType;
  timestamp: number;
  importance: number;
  accessCount: number;
  lastAccessed: number;
  tags: string[];
  sessionId?: string;
  context?: Record<string, any>;
  embedding?: number[];
  consolidated?: boolean;
}

export enum MemoryType {
  SHORT_TERM = 'short_term',
  LONG_TERM = 'long_term',
  EPISODIC = 'episodic',
  SEMANTIC = 'semantic',
}

export interface MemoryQuery {
  type?: MemoryType;
  sessionId?: string;
  tags?: string[];
  limit?: number;
  minImportance?: number;
  timeRange?: {
    start: number;
    end: number;
  };
  semanticQuery?: string;
  threshold?: number;
}

export interface MemoryStats {
  totalEntries: number;
  entriesByType: Record<MemoryType, number>;
  averageImportance: number;
  oldestEntry: number;
  newestEntry: number;
  totalAccessCount: number;
}

export interface MemoryConsolidationRule {
  type: MemoryType;
  minImportance: number;
  maxAge: number; // in milliseconds
  minAccessCount: number;
  consolidationStrategy: 'merge' | 'summarize' | 'archive';
}

export interface MemoryConfig {
  shortTermCapacity: number;
  longTermCapacity: number;
  episodicCapacity: number;
  semanticCapacity: number;
  consolidationInterval: number; // in milliseconds
  decayRate: number;
  importanceThreshold: number;
}