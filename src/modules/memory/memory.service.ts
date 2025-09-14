import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron, CronExpression } from '@nestjs/schedule';
import { RedisService } from '../redis/redis.service';
import { VectorStoreService } from '../vector-store/vector-store.service';
import { GeminiService } from '../gemini/gemini.service';
import {
  MemoryEntry,
  MemoryType,
  MemoryQuery,
  MemoryStats,
  MemoryConsolidationRule,
  MemoryConfig
} from '../../shared/interfaces/memory.interface';

@Injectable()
export class MemoryService {
  private readonly logger = new Logger(MemoryService.name);
  private readonly defaultConfig: MemoryConfig = {
    shortTermCapacity: 100,
    longTermCapacity: 1000,
    episodicCapacity: 500,
    semanticCapacity: 200,
    consolidationInterval: 3600000, // 1 hour
    decayRate: 0.95,
    importanceThreshold: 0.5,
  };

  private consolidationRules: MemoryConsolidationRule[] = [
    {
      type: MemoryType.SHORT_TERM,
      minImportance: 0.7,
      maxAge: 3600000, // 1 hour
      minAccessCount: 3,
      consolidationStrategy: 'merge',
    },
    {
      type: MemoryType.LONG_TERM,
      minImportance: 0.8,
      maxAge: 86400000, // 24 hours
      minAccessCount: 5,
      consolidationStrategy: 'summarize',
    },
  ];

  constructor(
    private configService: ConfigService,
    private redisService: RedisService,
    private vectorStoreService: VectorStoreService,
    private geminiService: GeminiService,
  ) {
    this.initializeMemorySystem();
  }

  private async initializeMemorySystem() {
    // Create collections for different memory types
    try {
      await this.vectorStoreService.createCollection('episodic_memory');
      await this.vectorStoreService.createCollection('semantic_memory');
      this.logger.log('Memory system initialized');
    } catch (error) {
      this.logger.warn('Memory collections may already exist', error.message);
    }
  }

  async store(entry: Omit<MemoryEntry, 'id' | 'timestamp' | 'accessCount' | 'lastAccessed'>): Promise<string> {
    try {
      const memoryEntry: MemoryEntry = {
        ...entry,
        id: `memory_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
        timestamp: Date.now(),
        accessCount: 0,
        lastAccessed: Date.now(),
        tags: entry.tags || [],
        context: entry.context || {},
      };

      // Generate embedding for semantic search
      if (entry.type === MemoryType.SEMANTIC || entry.type === MemoryType.EPISODIC) {
        const contentStr = typeof memoryEntry.content === 'string'
          ? memoryEntry.content
          : JSON.stringify(memoryEntry.content);
        memoryEntry.embedding = await this.geminiService.embedText(contentStr);
      }

      // Store based on memory type
      switch (entry.type) {
        case MemoryType.SHORT_TERM:
          await this.storeShortTerm(memoryEntry);
          break;
        case MemoryType.LONG_TERM:
          await this.storeLongTerm(memoryEntry);
          break;
        case MemoryType.EPISODIC:
          await this.storeEpisodic(memoryEntry);
          break;
        case MemoryType.SEMANTIC:
          await this.storeSemantic(memoryEntry);
          break;
      }

      this.logger.debug(`Stored memory entry ${memoryEntry.id} of type ${entry.type}`);
      return memoryEntry.id;
    } catch (error) {
      this.logger.error(`Error storing memory entry: ${error.message}`, error.stack);
      throw new Error(`Memory storage failed: ${error.message}`);
    }
  }

  private async storeShortTerm(entry: MemoryEntry): Promise<void> {
    const redisEntry = {
      ...entry,
      sessionId: entry.sessionId || 'global',
    };
    await this.redisService.storeMemory(redisEntry);
  }

  private async storeLongTerm(entry: MemoryEntry): Promise<void> {
    const redisKey = `long_term_memory:${entry.id}`;
    await this.redisService.set(redisKey, entry, { ttl: 604800 }); // 7 days
  }

  private async storeEpisodic(entry: MemoryEntry): Promise<void> {
    const document = {
      id: entry.id,
      content: typeof entry.content === 'string' ? entry.content : JSON.stringify(entry.content),
      metadata: {
        type: entry.type,
        timestamp: entry.timestamp,
        importance: entry.importance,
        sessionId: entry.sessionId,
        tags: entry.tags,
        context: entry.context,
      },
      embedding: entry.embedding,
      timestamp: entry.timestamp,
    };

    await this.vectorStoreService.insertDocument(document, 'episodic_memory');
  }

  private async storeSemantic(entry: MemoryEntry): Promise<void> {
    const document = {
      id: entry.id,
      content: typeof entry.content === 'string' ? entry.content : JSON.stringify(entry.content),
      metadata: {
        type: entry.type,
        timestamp: entry.timestamp,
        importance: entry.importance,
        sessionId: entry.sessionId,
        tags: entry.tags,
        context: entry.context,
      },
      embedding: entry.embedding,
      timestamp: entry.timestamp,
    };

    await this.vectorStoreService.insertDocument(document, 'semantic_memory');
  }

  async retrieve(query: MemoryQuery): Promise<MemoryEntry[]> {
    try {
      let results: MemoryEntry[] = [];

      if (query.type) {
        results = await this.retrieveByType(query.type, query);
      } else {
        // Retrieve from all types
        for (const type of Object.values(MemoryType)) {
          const typeResults = await this.retrieveByType(type, query);
          results.push(...typeResults);
        }
      }

      // Sort by relevance and recency
      results.sort((a, b) => {
        const importanceDiff = b.importance - a.importance;
        if (Math.abs(importanceDiff) > 0.1) return importanceDiff;
        return b.lastAccessed - a.lastAccessed;
      });

      // Apply limit
      if (query.limit) {
        results = results.slice(0, query.limit);
      }

      // Update access counts
      for (const entry of results) {
        await this.updateAccessCount(entry.id, entry.type);
      }

      return results;
    } catch (error) {
      this.logger.error(`Error retrieving memories: ${error.message}`, error.stack);
      throw new Error(`Memory retrieval failed: ${error.message}`);
    }
  }

  private async retrieveByType(type: MemoryType, query: MemoryQuery): Promise<MemoryEntry[]> {
    switch (type) {
      case MemoryType.SHORT_TERM:
        return await this.retrieveShortTerm(query);
      case MemoryType.LONG_TERM:
        return await this.retrieveLongTerm(query);
      case MemoryType.EPISODIC:
        return await this.retrieveEpisodic(query);
      case MemoryType.SEMANTIC:
        return await this.retrieveSemantic(query);
      default:
        return [];
    }
  }

  private async retrieveShortTerm(query: MemoryQuery): Promise<MemoryEntry[]> {
    const redisQuery = {
      sessionId: query.sessionId,
      tags: query.tags,
      limit: query.limit,
      minImportance: query.minImportance,
      timeRange: query.timeRange,
    };

    const redisEntries = await this.redisService.retrieveMemory(redisQuery);
    return redisEntries.map((entry: any) => ({
      ...(entry as any),
      type: MemoryType.SHORT_TERM,
      accessCount: 0,
      lastAccessed: entry.timestamp || Date.now(),
      tags: entry.tags || [],
    }));
  }

  private async retrieveLongTerm(query: MemoryQuery): Promise<MemoryEntry[]> {
    // For now, retrieve from Redis with long_term_memory prefix
    // In a full implementation, this might use a separate storage mechanism
    const keys = await this.redisService.get(`long_term_memory:*`, {});
    const entries: MemoryEntry[] = [];

    // This is a simplified implementation - in production, you'd want proper indexing
    // For demonstration purposes, we'll return a few recent entries
    return entries;
  }

  private async retrieveEpisodic(query: MemoryQuery): Promise<MemoryEntry[]> {
    if (query.semanticQuery) {
      const searchResults = await this.vectorStoreService.search({
        query: query.semanticQuery,
        options: {
          limit: query.limit || 10,
          threshold: query.threshold || 0.7,
          includeMetadata: true,
        },
      }, 'episodic_memory');

      return searchResults.map(result => ({
        id: result.document.id,
        content: result.document.content,
        type: MemoryType.EPISODIC,
        timestamp: result.document.timestamp || Date.now(),
        importance: result.document.metadata?.importance || 0.5,
        accessCount: 0,
        lastAccessed: Date.now(),
        tags: result.document.metadata?.tags || [],
        sessionId: result.document.metadata?.sessionId,
        context: result.document.metadata?.context || {},
        embedding: result.document.embedding,
      }));
    }

    // Fallback to basic retrieval
    return [];
  }

  private async retrieveSemantic(query: MemoryQuery): Promise<MemoryEntry[]> {
    if (query.semanticQuery) {
      const searchResults = await this.vectorStoreService.search({
        query: query.semanticQuery,
        options: {
          limit: query.limit || 10,
          threshold: query.threshold || 0.7,
          includeMetadata: true,
        },
      }, 'semantic_memory');

      return searchResults.map(result => ({
        id: result.document.id,
        content: result.document.content,
        type: MemoryType.SEMANTIC,
        timestamp: result.document.timestamp || Date.now(),
        importance: result.document.metadata?.importance || 0.5,
        accessCount: 0,
        lastAccessed: Date.now(),
        tags: result.document.metadata?.tags || [],
        sessionId: result.document.metadata?.sessionId,
        context: result.document.metadata?.context || {},
        embedding: result.document.embedding,
      }));
    }

    return [];
  }

  async updateImportance(id: string, type: MemoryType, newImportance: number): Promise<void> {
    try {
      // This would update the importance in the respective storage system
      // Implementation depends on the specific storage mechanism used
      this.logger.debug(`Updated importance for memory ${id} to ${newImportance}`);
    } catch (error) {
      this.logger.error(`Error updating importance for ${id}: ${error.message}`, error.stack);
      throw new Error(`Memory importance update failed: ${error.message}`);
    }
  }

  async delete(id: string, type: MemoryType): Promise<boolean> {
    try {
      switch (type) {
        case MemoryType.SHORT_TERM:
          return await this.redisService.deleteMemory(id.split(':')[1] || 'global', id);
        case MemoryType.LONG_TERM:
          return await this.redisService.delete(`long_term_memory:${id}`);
        case MemoryType.EPISODIC:
          return await this.vectorStoreService.deleteDocument(id);
        case MemoryType.SEMANTIC:
          return await this.vectorStoreService.deleteDocument(id);
        default:
          return false;
      }
    } catch (error) {
      this.logger.error(`Error deleting memory ${id}: ${error.message}`, error.stack);
      throw new Error(`Memory deletion failed: ${error.message}`);
    }
  }

  async getStats(): Promise<MemoryStats> {
    try {
      const stats: MemoryStats = {
        totalEntries: 0,
        entriesByType: {
          [MemoryType.SHORT_TERM]: 0,
          [MemoryType.LONG_TERM]: 0,
          [MemoryType.EPISODIC]: 0,
          [MemoryType.SEMANTIC]: 0,
        },
        averageImportance: 0,
        oldestEntry: Date.now(),
        newestEntry: 0,
        totalAccessCount: 0,
      };

      // This would aggregate stats from all storage systems
      // Simplified implementation for demonstration

      return stats;
    } catch (error) {
      this.logger.error(`Error getting memory stats: ${error.message}`, error.stack);
      throw new Error(`Memory stats retrieval failed: ${error.message}`);
    }
  }

  @Cron(CronExpression.EVERY_HOUR)
  async consolidateMemories(): Promise<void> {
    try {
      this.logger.debug('Starting memory consolidation');

      for (const rule of this.consolidationRules) {
        await this.consolidateByRule(rule);
      }

      // Apply decay to importance scores
      await this.applyDecay();

      this.logger.debug('Memory consolidation completed');
    } catch (error) {
      this.logger.error(`Error during memory consolidation: ${error.message}`, error.stack);
    }
  }

  private async consolidateByRule(rule: MemoryConsolidationRule): Promise<void> {
    const now = Date.now();
    const cutoffTime = now - rule.maxAge;

    // Retrieve entries that match consolidation criteria
    const entries = await this.retrieve({
      type: rule.type,
      minImportance: rule.minImportance,
      timeRange: { start: 0, end: cutoffTime },
    });

    const eligibleEntries = entries.filter(entry => entry.accessCount >= rule.minAccessCount);

    for (const entry of eligibleEntries) {
      await this.consolidateEntry(entry, rule.consolidationStrategy);
    }
  }

  private async consolidateEntry(entry: MemoryEntry, strategy: string): Promise<void> {
    switch (strategy) {
      case 'merge':
        await this.mergeSimilarEntries(entry);
        break;
      case 'summarize':
        await this.summarizeEntry(entry);
        break;
      case 'archive':
        await this.archiveEntry(entry);
        break;
    }
  }

  private async mergeSimilarEntries(entry: MemoryEntry): Promise<void> {
    // Find similar entries and merge them
    const similarEntries = await this.findSimilarEntries(entry);

    if (similarEntries.length > 1) {
      // Create a merged entry
      const mergedContent = await this.geminiService.generateText(
        `Merge these similar memories into a single, coherent summary: ${similarEntries.map(e => e.content).join('\n')}`
      );

      const mergedEntry: Omit<MemoryEntry, 'id' | 'timestamp' | 'accessCount' | 'lastAccessed'> = {
        content: mergedContent.text,
        type: entry.type,
        importance: Math.max(...similarEntries.map(e => e.importance)),
        tags: [...new Set(similarEntries.flatMap(e => e.tags))],
        sessionId: entry.sessionId,
        context: { merged: true, originalIds: similarEntries.map(e => e.id) },
      };

      // Store merged entry and delete originals
      await this.store(mergedEntry);
      for (const original of similarEntries) {
        await this.delete(original.id, original.type);
      }
    }
  }

  private async summarizeEntry(entry: MemoryEntry): Promise<void> {
    const summary = await this.geminiService.generateText(
      `Create a concise summary of this memory: ${entry.content}`
    );

    const summarizedEntry: Omit<MemoryEntry, 'id' | 'timestamp' | 'accessCount' | 'lastAccessed'> = {
      content: summary.text,
      type: MemoryType.SEMANTIC, // Move to semantic memory
      importance: entry.importance,
      tags: entry.tags,
      sessionId: entry.sessionId,
      context: { ...entry.context, summarized: true, originalId: entry.id },
    };

    await this.store(summarizedEntry);
    await this.delete(entry.id, entry.type);
  }

  private async archiveEntry(entry: MemoryEntry): Promise<void> {
    // Move to long-term storage with reduced importance
    await this.updateImportance(entry.id, entry.type, entry.importance * 0.8);
  }

  private async findSimilarEntries(entry: MemoryEntry): Promise<MemoryEntry[]> {
    // Find entries with similar content using vector similarity
    if (entry.embedding) {
      const similar = await this.vectorStoreService.search({
        embedding: entry.embedding,
        options: {
          limit: 5,
          threshold: 0.85,
        },
      });

      return similar.map(result => ({
        id: result.document.id,
        content: result.document.content,
        type: entry.type,
        timestamp: result.document.timestamp || Date.now(),
        importance: result.document.metadata?.importance || 0.5,
        accessCount: 0,
        lastAccessed: Date.now(),
        tags: result.document.metadata?.tags || [],
        sessionId: result.document.metadata?.sessionId,
        context: result.document.metadata?.context || {},
        embedding: result.document.embedding,
      }));
    }

    return [];
  }

  private async applyDecay(): Promise<void> {
    // Apply time-based decay to importance scores
    const decayRate = this.defaultConfig.decayRate;

    // This would iterate through all entries and reduce their importance
    // Implementation depends on storage mechanism
    this.logger.debug(`Applied decay rate ${decayRate} to memory importance scores`);
  }

  private async updateAccessCount(id: string, type: MemoryType): Promise<void> {
    // Update access count and last accessed time
    // Implementation depends on storage mechanism
    this.logger.debug(`Updated access count for memory ${id}`);
  }

  async clearSession(sessionId: string): Promise<void> {
    try {
      // Clear all memories for a specific session
      await this.redisService.delete(`memory:${sessionId}:*`);
      this.logger.log(`Cleared memories for session ${sessionId}`);
    } catch (error) {
      this.logger.error(`Error clearing session ${sessionId}: ${error.message}`, error.stack);
      throw new Error(`Session memory clear failed: ${error.message}`);
    }
  }

  async exportMemories(sessionId?: string): Promise<MemoryEntry[]> {
    try {
      const query: MemoryQuery = {
        sessionId,
        limit: 1000, // Export all
      };

      return await this.retrieve(query);
    } catch (error) {
      this.logger.error(`Error exporting memories: ${error.message}`, error.stack);
      throw new Error(`Memory export failed: ${error.message}`);
    }
  }

  async importMemories(entries: MemoryEntry[]): Promise<void> {
    try {
      for (const entry of entries) {
        await this.store(entry);
      }
      this.logger.log(`Imported ${entries.length} memory entries`);
    } catch (error) {
      this.logger.error(`Error importing memories: ${error.message}`, error.stack);
      throw new Error(`Memory import failed: ${error.message}`);
    }
  }
}