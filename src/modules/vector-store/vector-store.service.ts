import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { GeminiService } from '../gemini/gemini.service';
import {
  VectorDocument,
  VectorSearchResult,
  VectorSearchOptions,
  VectorStoreConfig,
  SimilaritySearchQuery,
  BatchInsertRequest,
  CollectionInfo
} from '../../shared/interfaces/vector-store.interface';

@Injectable()
export class VectorStoreService {
  private readonly logger = new Logger(VectorStoreService.name);
  private documents: Map<string, VectorDocument> = new Map();
  private collections: Map<string, Set<string>> = new Map(); // collection -> documentIds
  private readonly defaultConfig: VectorStoreConfig = {
    collection: 'default',
    dimension: 768, // Gemini embedding dimension
  };

  constructor(
    private configService: ConfigService,
    private geminiService: GeminiService,
  ) {
    this.initializeStore();
  }

  private initializeStore() {
    const defaultCollection = this.configService.get<string>('VECTOR_COLLECTION') || this.defaultConfig.collection!;
    this.collections.set(defaultCollection, new Set());
    this.logger.log(`Initialized vector store with collection: ${defaultCollection}`);
  }

  async insertDocument(document: VectorDocument, collection?: string): Promise<void> {
    try {
      const collectionName = collection || this.defaultConfig.collection!;
      this.ensureCollection(collectionName);

      // Generate embedding if not provided
      if (!document.embedding) {
        document.embedding = await this.geminiService.embedText(document.content);
      }

      // Set timestamp if not provided
      if (!document.timestamp) {
        document.timestamp = Date.now();
      }

      // Store document
      this.documents.set(document.id, document);
      this.collections.get(collectionName)!.add(document.id);

      this.logger.debug(`Inserted document ${document.id} into collection ${collectionName}`);
    } catch (error) {
      this.logger.error(`Error inserting document ${document.id}: ${error.message}`, error.stack);
      throw new Error(`Vector store insert failed: ${error.message}`);
    }
  }

  async insertBatch(request: BatchInsertRequest): Promise<void> {
    try {
      const collectionName = request.collection || this.defaultConfig.collection!;
      this.ensureCollection(collectionName);

      const documents = request.documents;

      // Generate embeddings for documents that don't have them
      const textsToEmbed = documents
        .filter(doc => !doc.embedding)
        .map(doc => doc.content);

      if (textsToEmbed.length > 0) {
        const embeddings = await this.geminiService.embedBatch(textsToEmbed);
        let embeddingIndex = 0;

        for (const document of documents) {
          if (!document.embedding) {
            document.embedding = embeddings[embeddingIndex++];
          }
          if (!document.timestamp) {
            document.timestamp = Date.now();
          }
        }
      }

      // Store all documents
      for (const document of documents) {
        this.documents.set(document.id, document);
        this.collections.get(collectionName)!.add(document.id);
      }

      this.logger.debug(`Inserted ${documents.length} documents into collection ${collectionName}`);
    } catch (error) {
      this.logger.error(`Error inserting batch: ${error.message}`, error.stack);
      throw new Error(`Vector store batch insert failed: ${error.message}`);
    }
  }

  async search(query: SimilaritySearchQuery, collection?: string): Promise<VectorSearchResult[]> {
    try {
      const options = query.options || {};
      const limit = options.limit || 10;
      const threshold = options.threshold || 0.0;

      // Generate embedding for query if not provided
      let queryEmbedding: number[];
      if (query.embedding) {
        queryEmbedding = query.embedding;
      } else if (query.query) {
        queryEmbedding = await this.geminiService.embedText(query.query);
      } else {
        throw new Error('Vector search requires either a query string or an embedding');
      }

      // Calculate similarities for matching documents
      const results: VectorSearchResult[] = [];

      const idsToSearch = collection && this.collections.get(collection)
        ? Array.from(this.collections.get(collection)!)
        : Array.from(this.documents.keys());

      for (const id of idsToSearch) {
        const document = this.documents.get(id)!;
        if (!document.embedding) continue;

        const similarity = this.cosineSimilarity(queryEmbedding, document.embedding);

        if (similarity >= threshold) {
          results.push({
            document: {
              ...document,
              metadata: options.includeMetadata ? document.metadata : undefined,
            },
            score: similarity,
            metadata: options.includeMetadata ? {
              collection: this.getCollectionForDocument(id),
              timestamp: document.timestamp,
            } : undefined,
          });
        }
      }

      // Sort by similarity score (descending)
      results.sort((a, b) => b.score - a.score);

      // Apply limit
      return results.slice(0, limit);
    } catch (error) {
      this.logger.error(`Error searching vectors: ${error.message}`, error.stack);
      throw new Error(`Vector search failed: ${error.message}`);
    }
  }

  async getDocument(id: string): Promise<VectorDocument | null> {
    try {
      return this.documents.get(id) || null;
    } catch (error) {
      this.logger.error(`Error getting document ${id}: ${error.message}`, error.stack);
      throw new Error(`Vector store get document failed: ${error.message}`);
    }
  }

  async updateDocument(id: string, updates: Partial<VectorDocument>): Promise<void> {
    try {
      const existingDoc = this.documents.get(id);
      if (!existingDoc) {
        throw new Error(`Document ${id} not found`);
      }

      const updatedDoc: VectorDocument = {
        ...existingDoc,
        ...updates,
        id, // Ensure ID doesn't change
      };

      // Regenerate embedding if content changed
      if (updates.content && updates.content !== existingDoc.content) {
        updatedDoc.embedding = await this.geminiService.embedText(updates.content);
      }

      this.documents.set(id, updatedDoc);
      this.logger.debug(`Updated document ${id}`);
    } catch (error) {
      this.logger.error(`Error updating document ${id}: ${error.message}`, error.stack);
      throw new Error(`Vector store update failed: ${error.message}`);
    }
  }

  async deleteDocument(id: string): Promise<boolean> {
    try {
      const deleted = this.documents.delete(id);
      if (deleted) {
        // Remove from all collections
        for (const [collectionName, documentIds] of this.collections) {
          documentIds.delete(id);
        }
      }
      this.logger.debug(`Deleted document ${id}`);
      return deleted;
    } catch (error) {
      this.logger.error(`Error deleting document ${id}: ${error.message}`, error.stack);
      throw new Error(`Vector store delete failed: ${error.message}`);
    }
  }

  async getCollectionInfo(collection?: string): Promise<CollectionInfo> {
    try {
      const collectionName = collection || this.defaultConfig.collection!;
      const documentIds = this.collections.get(collectionName);

      if (!documentIds) {
        throw new Error(`Collection ${collectionName} not found`);
      }

      return {
        name: collectionName,
        count: documentIds.size,
        dimension: this.defaultConfig.dimension!,
      };
    } catch (error) {
      this.logger.error(`Error getting collection info: ${error.message}`, error.stack);
      throw new Error(`Vector store collection info failed: ${error.message}`);
    }
  }

  async createCollection(name: string): Promise<void> {
    try {
      if (this.collections.has(name)) {
        throw new Error(`Collection ${name} already exists`);
      }

      this.collections.set(name, new Set());
      this.logger.log(`Created collection ${name}`);
    } catch (error) {
      this.logger.error(`Error creating collection ${name}: ${error.message}`, error.stack);
      throw new Error(`Vector store create collection failed: ${error.message}`);
    }
  }

  async deleteCollection(name: string): Promise<void> {
    try {
      const documentIds = this.collections.get(name);
      if (!documentIds) {
        throw new Error(`Collection ${name} not found`);
      }

      // Delete all documents in the collection
      for (const id of documentIds) {
        this.documents.delete(id);
      }

      this.collections.delete(name);
      this.logger.log(`Deleted collection ${name}`);
    } catch (error) {
      this.logger.error(`Error deleting collection ${name}: ${error.message}`, error.stack);
      throw new Error(`Vector store delete collection failed: ${error.message}`);
    }
  }

  async listCollections(): Promise<string[]> {
    try {
      return Array.from(this.collections.keys());
    } catch (error) {
      this.logger.error(`Error listing collections: ${error.message}`, error.stack);
      throw new Error(`Vector store list collections failed: ${error.message}`);
    }
  }

  async clearCollection(collection?: string): Promise<void> {
    try {
      const collectionName = collection || this.defaultConfig.collection!;
      const documentIds = this.collections.get(collectionName);

      if (!documentIds) {
        throw new Error(`Collection ${collectionName} not found`);
      }

      // Delete all documents in the collection
      for (const id of documentIds) {
        this.documents.delete(id);
      }

      documentIds.clear();
      this.logger.log(`Cleared collection ${collectionName}`);
    } catch (error) {
      this.logger.error(`Error clearing collection ${collection || 'default'}: ${error.message}`, (error as any).stack);
      throw new Error(`Vector store clear collection failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  private ensureCollection(name: string): void {
    if (!this.collections.has(name)) {
      this.collections.set(name, new Set());
    }
  }

  private getCollectionForDocument(documentId: string): string | null {
    for (const [collectionName, documentIds] of this.collections) {
      if (documentIds.has(documentId)) {
        return collectionName;
      }
    }
    return null;
  }

  private cosineSimilarity(a: number[], b: number[]): number {
    if (a.length !== b.length) {
      throw new Error('Vectors must have the same dimension');
    }

    let dotProduct = 0;
    let normA = 0;
    let normB = 0;

    for (let i = 0; i < a.length; i++) {
      dotProduct += a[i] * b[i];
      normA += a[i] * a[i];
      normB += b[i] * b[i];
    }

    normA = Math.sqrt(normA);
    normB = Math.sqrt(normB);

    if (normA === 0 || normB === 0) {
      return 0;
    }

    return dotProduct / (normA * normB);
  }
}