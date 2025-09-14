export interface RedisConfig {
  host: string;
  port: number;
  password?: string;
  db?: number;
  keyPrefix?: string;
}

export interface CacheOptions {
  ttl?: number; // Time to live in seconds
  keyPrefix?: string;
}

export interface QueueOptions {
  removeOnComplete?: number;
  removeOnFail?: number;
  attempts?: number;
  backoff?: {
    type: 'fixed' | 'exponential';
    delay: number;
  };
}

export interface PubSubMessage {
  channel: string;
  message: string;
  timestamp?: number;
}

export interface MemoryEntry {
  id: string;
  content: any;
  timestamp: number;
  importance: number;
  tags?: string[];
  sessionId?: string;
}

export interface MemoryQuery {
  sessionId?: string;
  tags?: string[];
  limit?: number;
  minImportance?: number;
  timeRange?: {
    start: number;
    end: number;
  };
}