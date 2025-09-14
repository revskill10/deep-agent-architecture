export interface VectorDocument {
  id: string;
  content: string;
  metadata?: Record<string, any>;
  embedding?: number[];
  timestamp?: number;
}

export interface VectorSearchResult {
  document: VectorDocument;
  score: number;
  metadata?: Record<string, any>;
}

export interface VectorSearchOptions {
  limit?: number;
  threshold?: number;
  includeMetadata?: boolean;
  filter?: Record<string, any>;
}

export interface VectorStoreConfig {
  host?: string;
  port?: number;
  collection?: string;
  dimension?: number;
}

export interface SimilaritySearchQuery {
  query?: string;
  embedding?: number[];
  options?: VectorSearchOptions;
}

export interface BatchInsertRequest {
  documents: VectorDocument[];
  collection?: string;
}

export interface CollectionInfo {
  name: string;
  count: number;
  dimension: number;
  metadata?: Record<string, any>;
}