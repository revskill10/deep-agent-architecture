import { Injectable, Logger } from '@nestjs/common';
import {
  HealthCheckService,
  HealthIndicator,
  HealthIndicatorResult,
  HealthCheck,
  MemoryHealthIndicator,
  DiskHealthIndicator,
} from '@nestjs/terminus';
import { RedisService } from '../redis/redis.service';
import { BackgroundJobsService } from '../background-jobs/background-jobs.service';
import { GeminiService } from '../gemini/gemini.service';
import { VectorStoreService } from '../vector-store/vector-store.service';

@Injectable()
export class RedisHealthIndicator extends HealthIndicator {
  constructor(private redisService: RedisService) {
    super();
  }

  async isHealthy(key: string): Promise<HealthIndicatorResult> {
    try {
      const start = Date.now();
      await this.redisService.ping();
      const responseTime = Date.now() - start;

      const info = await this.redisService.info('server');
      const uptime = parseInt(info.uptime_in_seconds || '0');

      return this.getStatus(key, true, {
        responseTime: `${responseTime}ms`,
        uptime: `${Math.floor(uptime / 3600)}h ${Math.floor((uptime % 3600) / 60)}m`,
        version: info.redis_version,
      });
    } catch (error) {
      return this.getStatus(key, false, {
        error: error.message,
      });
    }
  }
}

@Injectable()
export class QueueHealthIndicator extends HealthIndicator {
  constructor(private backgroundJobsService: BackgroundJobsService) {
    super();
  }

  async isHealthy(key: string): Promise<HealthIndicatorResult> {
    try {
      const queues = ['agent-jobs', 'rag-jobs', 'mcp-jobs', 'monitoring-jobs'];
      const queueHealth = {};

      for (const queueName of queues) {
        const stats = await this.backgroundJobsService.getQueueStats(queueName);
        queueHealth[queueName] = {
          status: 'healthy',
          stats,
          totalJobs: stats.waiting + stats.active + stats.completed + stats.failed,
        };
      }

      const totalJobs = Object.values(queueHealth).reduce(
        (sum, q: any) => sum + q.totalJobs,
        0,
      );

      return this.getStatus(key, true, {
        queues: queueHealth,
        totalJobs,
        activeQueues: queues.length,
      });
    } catch (error) {
      return this.getStatus(key, false, {
        error: error.message,
      });
    }
  }
}

@Injectable()
export class AIServicesHealthIndicator extends HealthIndicator {
  constructor(
    private geminiService: GeminiService,
    private vectorStoreService: VectorStoreService,
  ) {
    super();
  }

  async isHealthy(key: string): Promise<HealthIndicatorResult> {
    try {
      const aiHealth = {
        gemini: await this.checkGeminiHealth(),
        vectorStore: await this.checkVectorStoreHealth(),
      };

      const allHealthy = Object.values(aiHealth).every(
        (service: any) => service.status === 'healthy',
      );

      return this.getStatus(key, allHealthy, aiHealth);
    } catch (error) {
      return this.getStatus(key, false, {
        error: error.message,
      });
    }
  }

  private async checkGeminiHealth(): Promise<any> {
    try {
      const start = Date.now();
      // Simple test generation
      await this.geminiService.generateContent('Health check test', { maxTokens: 10 });
      const responseTime = Date.now() - start;

      return {
        status: 'healthy',
        responseTime: `${responseTime}ms`,
        model: 'gemini-pro',
      };
    } catch (error) {
      return {
        status: 'unhealthy',
        error: error.message,
      };
    }
  }

  private async checkVectorStoreHealth(): Promise<any> {
    try {
      const start = Date.now();
      // Test vector store connectivity
      const testEmbedding = await this.vectorStoreService.generateEmbedding('health check');
      const responseTime = Date.now() - start;

      return {
        status: 'healthy',
        responseTime: `${responseTime}ms`,
        embeddingDimensions: testEmbedding.length,
      };
    } catch (error) {
      return {
        status: 'unhealthy',
        error: error.message,
      };
    }
  }
}

@Injectable()
export class SystemResourcesHealthIndicator extends HealthIndicator {
  constructor() {
    super();
  }

  async isHealthy(key: string): Promise<HealthIndicatorResult> {
    try {
      const memUsage = process.memoryUsage();
      const cpuUsage = process.cpuUsage();

      // Convert bytes to MB
      const memoryUsageMB = {
        rss: Math.round(memUsage.rss / 1024 / 1024),
        heapTotal: Math.round(memUsage.heapTotal / 1024 / 1024),
        heapUsed: Math.round(memUsage.heapUsed / 1024 / 1024),
        external: Math.round(memUsage.external / 1024 / 1024),
      };

      const heapUsagePercent = Math.round((memUsage.heapUsed / memUsage.heapTotal) * 100);

      // Check if memory usage is within acceptable limits (90% heap usage threshold)
      const memoryHealthy = heapUsagePercent < 90;

      return this.getStatus(key, memoryHealthy, {
        memory: {
          ...memoryUsageMB,
          heapUsagePercent: `${heapUsagePercent}%`,
        },
        cpu: {
          user: `${Math.round(cpuUsage.user / 1000)}ms`,
          system: `${Math.round(cpuUsage.system / 1000)}ms`,
        },
        uptime: `${Math.round(process.uptime())}s`,
        pid: process.pid,
      });
    } catch (error) {
      return this.getStatus(key, false, {
        error: error.message,
      });
    }
  }
}

@Injectable()
export class HealthService {
  private readonly logger = new Logger(HealthService.name);

  constructor(
    private health: HealthCheckService,
    private redisHealth: RedisHealthIndicator,
    private queueHealth: QueueHealthIndicator,
    private aiHealth: AIServicesHealthIndicator,
    private systemHealth: SystemResourcesHealthIndicator,
    private memory: MemoryHealthIndicator,
    private disk: DiskHealthIndicator,
  ) {}

  @HealthCheck()
  async check() {
    return this.health.check([
      () => this.redisHealth.isHealthy('redis'),
      () => this.queueHealth.isHealthy('queues'),
      () => this.aiHealth.isHealthy('ai-services'),
      () => this.systemHealth.isHealthy('system-resources'),
      () =>
        this.memory.checkHeap('memory_heap', 150 * 1024 * 1024), // 150MB
      () =>
        this.memory.checkRSS('memory_rss', 300 * 1024 * 1024), // 300MB
      () => this.disk.checkStorage('storage', { path: '/', thresholdPercent: 0.9 }),
    ]);
  }

  @HealthCheck()
  async checkLiveness() {
    // Liveness probe - basic health check
    return this.health.check([
      () => this.redisHealth.isHealthy('redis'),
      () => this.systemHealth.isHealthy('system'),
    ]);
  }

  @HealthCheck()
  async checkReadiness() {
    // Readiness probe - comprehensive health check
    return this.health.check([
      () => this.redisHealth.isHealthy('redis'),
      () => this.queueHealth.isHealthy('queues'),
      () => this.aiHealth.isHealthy('ai-services'),
      () => this.systemHealth.isHealthy('system-resources'),
    ]);
  }

  @HealthCheck()
  async checkDetailed() {
    // Detailed health check with additional metrics
    const basicHealth = await this.check();

    try {
      const additionalMetrics = {
        timestamp: new Date().toISOString(),
        version: process.env.npm_package_version || '1.0.0',
        environment: process.env.NODE_ENV || 'development',
        nodeVersion: process.version,
        platform: process.platform,
        architecture: process.arch,
        processId: process.pid,
        parentProcessId: process.ppid,
      };

      return {
        ...basicHealth,
        details: {
          ...basicHealth.details,
          metadata: additionalMetrics,
        },
      };
    } catch (error) {
      this.logger.error('Failed to collect detailed health metrics:', error);
      return basicHealth;
    }
  }

  async getHealthSummary(): Promise<{
    status: string;
    services: Record<string, any>;
    timestamp: string;
  }> {
    try {
      const health = await this.check();

      const services = {};
      const indicators = health.details || {};

      for (const [key, value] of Object.entries(indicators)) {
        if (typeof value === 'object' && value !== null) {
          const indicator = value as any;
          services[key] = {
            status: indicator.status || 'unknown',
            details: indicator,
          };
        }
      }

      return {
        status: health.status,
        services,
        timestamp: new Date().toISOString(),
      };
    } catch (error) {
      this.logger.error('Failed to get health summary:', error);
      return {
        status: 'error',
        services: {},
        timestamp: new Date().toISOString(),
      };
    }
  }
}