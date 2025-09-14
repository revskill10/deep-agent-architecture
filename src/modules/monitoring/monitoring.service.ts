import { Injectable, Logger } from '@nestjs/common';
import { HealthService } from './health.service';
import { MetricsService } from './metrics.service';
import { RedisService } from '../redis/redis.service';

@Injectable()
export class MonitoringService {
  private readonly logger = new Logger(MonitoringService.name);

  constructor(
    private healthService: HealthService,
    private metricsService: MetricsService,
    private redisService: RedisService,
  ) {}

  async getHealthStatus(): Promise<any> {
    return this.healthService.getHealthSummary();
  }

  async getDetailedHealth(): Promise<any> {
    return this.healthService.checkDetailed();
  }

  async getLivenessStatus(): Promise<any> {
    return this.healthService.checkLiveness();
  }

  async getReadinessStatus(): Promise<any> {
    return this.healthService.checkReadiness();
  }

  async getMetrics(): Promise<string> {
    return this.metricsService.getMetrics();
  }

  async getSystemInfo(): Promise<any> {
    try {
      const [redisInfo, queueStats, memoryInfo] = await Promise.all([
        this.getRedisInfo(),
        this.getQueueStats(),
        this.getMemoryInfo(),
      ]);

      return {
        timestamp: new Date().toISOString(),
        system: {
          platform: process.platform,
          arch: process.arch,
          nodeVersion: process.version,
          uptime: Math.floor(process.uptime()),
          pid: process.pid,
          memory: memoryInfo,
        },
        services: {
          redis: redisInfo,
          queues: queueStats,
        },
        environment: {
          nodeEnv: process.env.NODE_ENV || 'development',
          version: process.env.npm_package_version || '1.0.0',
        },
      };
    } catch (error) {
      this.logger.error('Failed to get system info:', error);
      throw error;
    }
  }

  async getPerformanceStats(): Promise<any> {
    try {
      const metrics = await this.metricsService.getMetrics();
      const lines = metrics.split('\n');

      const stats = {
        timestamp: new Date().toISOString(),
        http: this.extractMetricStats(lines, 'http_'),
        agent: this.extractMetricStats(lines, 'agent_'),
        ai: this.extractMetricStats(lines, 'gemini_|vector_store_'),
        queues: this.extractMetricStats(lines, 'queue_'),
        memory: this.extractMetricStats(lines, 'memory_'),
        system: this.extractMetricStats(lines, 'system_'),
      };

      return stats;
    } catch (error) {
      this.logger.error('Failed to get performance stats:', error);
      throw error;
    }
  }

  async getAlerts(): Promise<any[]> {
    const alerts = [];

    try {
      // Check system health
      const health = await this.healthService.getHealthSummary();

      if (health.status !== 'ok') {
        alerts.push({
          level: 'critical',
          type: 'system_health',
          message: 'System health check failed',
          details: health,
          timestamp: new Date().toISOString(),
        });
      }

      // Check memory usage
      const memUsage = process.memoryUsage();
      const heapUsagePercent = (memUsage.heapUsed / memUsage.heapTotal) * 100;

      if (heapUsagePercent > 85) {
        alerts.push({
          level: 'warning',
          type: 'memory_usage',
          message: `High memory usage: ${heapUsagePercent.toFixed(1)}%`,
          details: {
            heapUsed: Math.round(memUsage.heapUsed / 1024 / 1024),
            heapTotal: Math.round(memUsage.heapTotal / 1024 / 1024),
            usagePercent: heapUsagePercent.toFixed(1),
          },
          timestamp: new Date().toISOString(),
        });
      }

      // Check Redis connectivity
      try {
        await this.redisService.ping();
      } catch (error) {
        alerts.push({
          level: 'critical',
          type: 'redis_connectivity',
          message: 'Redis connection failed',
          details: { error: error.message },
          timestamp: new Date().toISOString(),
        });
      }

      // Check for failed jobs in queues
      const queues = ['agent-jobs', 'rag-jobs', 'mcp-jobs', 'monitoring-jobs'];
      for (const queue of queues) {
        try {
          // This would need access to queue stats
          // For now, we'll skip this check
        } catch (error) {
          this.logger.error(`Failed to check queue ${queue}:`, error);
        }
      }

    } catch (error) {
      this.logger.error('Failed to check alerts:', error);
      alerts.push({
        level: 'error',
        type: 'monitoring_error',
        message: 'Failed to perform health checks',
        details: { error: error.message },
        timestamp: new Date().toISOString(),
      });
    }

    return alerts;
  }

  async getLogs(level?: string, limit = 100): Promise<any[]> {
    try {
      // This is a simplified log retrieval
      // In a real implementation, you would integrate with a logging system
      const logs = [];

      // Get recent logs from Redis (if stored)
      const logKeys = await this.redisService.keys('logs:*');
      const recentLogKeys = logKeys.slice(-limit);

      for (const key of recentLogKeys) {
        const logData = await this.redisService.get(key);
        if (logData) {
          const log = JSON.parse(logData);
          if (!level || log.level === level) {
            logs.push(log);
          }
        }
      }

      return logs.reverse(); // Most recent first
    } catch (error) {
      this.logger.error('Failed to get logs:', error);
      throw error;
    }
  }

  async clearMetrics(): Promise<void> {
    await this.metricsService.resetMetrics();
    this.logger.log('Metrics cleared');
  }

  // Helper methods
  private async getRedisInfo(): Promise<any> {
    try {
      const info = await this.redisService.info('server');
      return {
        version: info.redis_version,
        uptime: parseInt(info.uptime_in_seconds || '0'),
        connectedClients: parseInt(info.connected_clients || '0'),
        usedMemory: parseInt(info.used_memory || '0'),
        totalConnectionsReceived: parseInt(info.total_connections_received || '0'),
      };
    } catch (error) {
      return { error: error.message };
    }
  }

  private async getQueueStats(): Promise<any> {
    // This would need to be implemented with access to queue stats
    return {
      note: 'Queue stats implementation requires access to BullMQ stats',
      placeholder: true,
    };
  }

  private getMemoryInfo(): any {
    const memUsage = process.memoryUsage();
    return {
      rss: Math.round(memUsage.rss / 1024 / 1024), // MB
      heapTotal: Math.round(memUsage.heapTotal / 1024 / 1024),
      heapUsed: Math.round(memUsage.heapUsed / 1024 / 1024),
      external: Math.round(memUsage.external / 1024 / 1024),
      heapUsagePercent: Math.round((memUsage.heapUsed / memUsage.heapTotal) * 100),
    };
  }

  private extractMetricStats(lines: string[], prefix: string): any {
    const stats = {};

    for (const line of lines) {
      if (line.startsWith('#')) continue;

      const parts = line.split(' ');
      if (parts.length >= 2) {
        const metricName = parts[0];
        const value = parseFloat(parts[1]);

        if (metricName.includes(prefix.replace('|', '')) ||
            prefix.split('|').some(p => metricName.includes(p))) {
          stats[metricName] = value;
        }
      }
    }

    return stats;
  }

  // Metrics recording helpers
  recordHttpRequest(method: string, route: string, statusCode: number, duration: number) {
    this.metricsService.incrementHttpRequests(method, route, statusCode);
    this.metricsService.recordHttpRequestDuration(method, route, duration / 1000); // Convert to seconds
  }

  recordAgentGoal(type: string, priority: string, status: string, duration?: number) {
    this.metricsService.incrementAgentGoals(type, priority, status);
    if (duration) {
      this.metricsService.recordAgentGoalDuration(type, 'unknown', duration / 1000);
    }
  }

  recordChatMessage(type: string, sessionType: string) {
    this.metricsService.incrementChatMessages(type, sessionType);
  }

  recordGeminiRequest(operation: string, status: string, duration: number, tokens?: number) {
    this.metricsService.incrementGeminiRequests(operation, status);
    this.metricsService.recordGeminiRequestDuration(operation, duration / 1000);
    if (tokens) {
      this.metricsService.incrementGeminiTokens(operation, tokens);
    }
  }

  recordVectorStoreQuery(operation: string, status: string, duration: number) {
    this.metricsService.incrementVectorStoreQueries(operation, status);
    this.metricsService.recordVectorStoreQueryDuration(operation, duration / 1000);
  }

  recordQueueJob(queue: string, jobType: string, status: string, duration?: number) {
    if (status === 'completed') {
      this.metricsService.incrementQueueJobsCompleted(queue);
    } else if (status === 'failed') {
      this.metricsService.incrementQueueJobsFailed(queue);
    }

    if (duration) {
      this.metricsService.recordQueueJobDuration(queue, jobType, duration / 1000);
    }
  }
}