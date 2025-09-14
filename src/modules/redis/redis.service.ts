import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import {
  RedisConfig,
  CacheOptions,
  QueueOptions,
  PubSubMessage,
  MemoryEntry,
  MemoryQuery
} from '../../shared/interfaces/redis.interface';

@Injectable()
export class RedisService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);
  private client: Redis;
  private subscriber: Redis;
  private publisher: Redis;
  private readonly defaultConfig: Partial<RedisConfig> = {
    host: 'localhost',
    port: 6379,
    db: 0,
    keyPrefix: 'deep-agent:',
  };

  constructor(private configService: ConfigService) {}

  async onModuleInit() {
    await this.initializeRedis();
  }

  async onModuleDestroy() {
    await this.closeConnections();
  }

  private async initializeRedis() {
    const config: RedisConfig = {
      ...this.defaultConfig,
      host: this.configService.get<string>('REDIS_HOST') || this.defaultConfig.host!,
      port: this.configService.get<number>('REDIS_PORT') || this.defaultConfig.port!,
      password: this.configService.get<string>('REDIS_PASSWORD'),
      db: this.configService.get<number>('REDIS_DB') || this.defaultConfig.db!,
      keyPrefix: this.configService.get<string>('REDIS_KEY_PREFIX') || this.defaultConfig.keyPrefix!,
    };

    this.client = new Redis({
      host: config.host,
      port: config.port,
      password: config.password,
      db: config.db,
      keyPrefix: config.keyPrefix,
      maxRetriesPerRequest: 3,
    });

    this.subscriber = this.client.duplicate();
    this.publisher = this.client.duplicate();

    this.client.on('connect', () => this.logger.log('Redis client connected'));
    this.client.on('error', (error) => this.logger.error(`Redis client error: ${error.message}`));

    this.subscriber.on('connect', () => this.logger.log('Redis subscriber connected'));
    this.publisher.on('connect', () => this.logger.log('Redis publisher connected'));
  }

  private async closeConnections() {
    if (this.client) {
      await this.client.quit();
    }
    if (this.subscriber) {
      await this.subscriber.quit();
    }
    if (this.publisher) {
      await this.publisher.quit();
    }
  }

  // Cache Operations
  async set(key: string, value: any, options: CacheOptions = {}): Promise<void> {
    try {
      const serializedValue = JSON.stringify(value);
      const prefixedKey = options.keyPrefix ? `${options.keyPrefix}:${key}` : key;

      if (options.ttl) {
        await this.client.setex(prefixedKey, options.ttl, serializedValue);
      } else {
        await this.client.set(prefixedKey, serializedValue);
      }
    } catch (error) {
      this.logger.error(`Error setting cache key ${key}: ${error.message}`, error.stack);
      throw error;
    }
  }

  async get<T = any>(key: string, options: CacheOptions = {}): Promise<T | null> {
    try {
      const prefixedKey = options.keyPrefix ? `${options.keyPrefix}:${key}` : key;
      const value = await this.client.get(prefixedKey);

      if (!value) {
        return null;
      }

      return JSON.parse(value) as T;
    } catch (error) {
      this.logger.error(`Error getting cache key ${key}: ${error.message}`, error.stack);
      throw error;
    }
  }

  async delete(key: string, options: CacheOptions = {}): Promise<boolean> {
    try {
      const prefixedKey = options.keyPrefix ? `${options.keyPrefix}:${key}` : key;
      const result = await this.client.del(prefixedKey);
      return result > 0;
    } catch (error) {
      this.logger.error(`Error deleting cache key ${key}: ${error.message}`, error.stack);
      throw error;
    }
  }

  async exists(key: string, options: CacheOptions = {}): Promise<boolean> {
    try {
      const prefixedKey = options.keyPrefix ? `${options.keyPrefix}:${key}` : key;
      const result = await this.client.exists(prefixedKey);
      return result > 0;
    } catch (error) {
      this.logger.error(`Error checking existence of cache key ${key}: ${error.message}`, error.stack);
      throw error;
    }
  }

  async expire(key: string, ttl: number, options: CacheOptions = {}): Promise<boolean> {
    try {
      const prefixedKey = options.keyPrefix ? `${options.keyPrefix}:${key}` : key;
      const result = await this.client.expire(prefixedKey, ttl);
      return result > 0;
    } catch (error) {
      this.logger.error(`Error setting expiration for cache key ${key}: ${error.message}`, error.stack);
      throw error;
    }
  }

  // Queue Operations
  async enqueue(queueName: string, jobData: any, options: QueueOptions = {}): Promise<string> {
    try {
      const jobId = `job_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
      const queueKey = `queue:${queueName}`;

      const job = {
        id: jobId,
        data: jobData,
        timestamp: Date.now(),
        attempts: 0,
        maxAttempts: options.attempts || 3,
        removeOnComplete: options.removeOnComplete || 100,
        removeOnFail: options.removeOnFail || 50,
        backoff: options.backoff || { type: 'exponential', delay: 1000 },
      };

      await this.client.lpush(queueKey, JSON.stringify(job));
      return jobId;
    } catch (error) {
      this.logger.error(`Error enqueuing job to ${queueName}: ${error.message}`, error.stack);
      throw error;
    }
  }

  async dequeue(queueName: string): Promise<any | null> {
    try {
      const queueKey = `queue:${queueName}`;
      const jobData = await this.client.rpop(queueKey);

      if (!jobData) {
        return null;
      }

      return JSON.parse(jobData);
    } catch (error) {
      this.logger.error(`Error dequeuing job from ${queueName}: ${error.message}`, error.stack);
      throw error;
    }
  }

  async getQueueLength(queueName: string): Promise<number> {
    try {
      const queueKey = `queue:${queueName}`;
      return await this.client.llen(queueKey);
    } catch (error) {
      this.logger.error(`Error getting queue length for ${queueName}: ${error.message}`, error.stack);
      throw error;
    }
  }

  // Pub/Sub Operations
  async publish(channel: string, message: string): Promise<number> {
    try {
      const result = await this.publisher.publish(channel, message);
      this.logger.debug(`Published message to channel ${channel}`);
      return result;
    } catch (error) {
      this.logger.error(`Error publishing to channel ${channel}: ${error.message}`, error.stack);
      throw error;
    }
  }

  async subscribe(channel: string, callback: (message: PubSubMessage) => void): Promise<void> {
    try {
      await this.subscriber.subscribe(channel);
      this.subscriber.on('message', (ch, message) => {
        if (ch === channel) {
          callback({
            channel: ch,
            message,
            timestamp: Date.now(),
          });
        }
      });
      this.logger.debug(`Subscribed to channel ${channel}`);
    } catch (error) {
      this.logger.error(`Error subscribing to channel ${channel}: ${error.message}`, error.stack);
      throw error;
    }
  }

  async unsubscribe(channel: string): Promise<void> {
    try {
      await this.subscriber.unsubscribe(channel);
      this.logger.debug(`Unsubscribed from channel ${channel}`);
    } catch (error) {
      this.logger.error(`Error unsubscribing from channel ${channel}: ${error.message}`, error.stack);
      throw error;
    }
  }

  // Memory Operations (Short-term Memory)
  async storeMemory(entry: MemoryEntry): Promise<void> {
    try {
      const memoryKey = `memory:${entry.sessionId || 'global'}:${entry.id}`;
      const memoryData = {
        ...entry,
        vectorized: false, // Will be handled by vector store
      };

      await this.client.setex(memoryKey, 3600 * 24 * 7, JSON.stringify(memoryData)); // 7 days TTL
      await this.client.zadd(`memory_index:${entry.sessionId || 'global'}`, entry.timestamp, entry.id);

      // Add to tag indices
      if (entry.tags) {
        for (const tag of entry.tags) {
          await this.client.sadd(`memory_tags:${tag}`, `${entry.sessionId || 'global'}:${entry.id}`);
        }
      }

      this.logger.debug(`Stored memory entry ${entry.id}`);
    } catch (error) {
      this.logger.error(`Error storing memory entry ${entry.id}: ${error.message}`, error.stack);
      throw error;
    }
  }

  async retrieveMemory(query: MemoryQuery): Promise<MemoryEntry[]> {
    try {
      const sessionId = query.sessionId || 'global';
      const indexKey = `memory_index:${sessionId}`;

      let memoryIds: string[];

      if (query.timeRange) {
        memoryIds = await this.client.zrangebyscore(
          indexKey,
          query.timeRange.start,
          query.timeRange.end
        );
      } else {
        memoryIds = await this.client.zrevrange(indexKey, 0, (query.limit || 50) - 1);
      }

      const memories: MemoryEntry[] = [];

      for (const id of memoryIds) {
        const memoryKey = `memory:${sessionId}:${id}`;
        const memoryData = await this.client.get(memoryKey);

        if (memoryData) {
          const memory = JSON.parse(memoryData) as MemoryEntry;

          // Filter by importance and tags
          if (query.minImportance && memory.importance < query.minImportance) {
            continue;
          }

          if (query.tags && query.tags.length > 0) {
            const hasMatchingTag = query.tags.some(tag =>
              memory.tags?.includes(tag)
            );
            if (!hasMatchingTag) {
              continue;
            }
          }

          memories.push(memory);
        }
      }

      return memories.sort((a, b) => b.timestamp - a.timestamp);
    } catch (error) {
      this.logger.error(`Error retrieving memories: ${error.message}`, error.stack);
      throw error;
    }
  }

  async deleteMemory(sessionId: string, memoryId: string): Promise<boolean> {
    try {
      const memoryKey = `memory:${sessionId}:${memoryId}`;
      const deleted = await this.client.del(memoryKey);

      if (deleted > 0) {
        await this.client.zrem(`memory_index:${sessionId}`, memoryId);

        // Remove from tag indices
        const memoryData = await this.client.get(memoryKey);
        if (memoryData) {
          const memory = JSON.parse(memoryData) as MemoryEntry;
          if (memory.tags) {
            for (const tag of memory.tags) {
              await this.client.srem(`memory_tags:${tag}`, `${sessionId}:${memoryId}`);
            }
          }
        }
      }

      return deleted > 0;
    } catch (error) {
      this.logger.error(`Error deleting memory ${memoryId}: ${error.message}`, error.stack);
      throw error;
    }
  }

  // Utility Operations
  async flushDb(): Promise<void> {
    try {
      await this.client.flushdb();
      this.logger.warn('Flushed Redis database');
    } catch (error) {
      this.logger.error(`Error flushing database: ${error.message}`, error.stack);
      throw error;
    }
  }

  async getStats(): Promise<any> {
    try {
      const info = await this.client.info();
      const dbSize = await this.client.dbsize();

      return {
        info,
        dbSize,
        connected: this.client.status === 'ready',
      };
    } catch (error) {
      this.logger.error(`Error getting Redis stats: ${error.message}`, error.stack);
      throw error;
    }
  }
}