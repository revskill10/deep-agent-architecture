import { Processor, WorkerHost, OnWorkerEvent } from '@nestjs/bull';
import { Injectable, Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { RedisService } from '../../redis/redis.service';
import { BackgroundJobsService } from '../background-jobs.service';

@Injectable()
@Processor('monitoring-jobs')
export class MonitoringJobProcessor extends WorkerHost {
  private readonly logger = new Logger(MonitoringJobProcessor.name);

  constructor(
    private redisService: RedisService,
    private backgroundJobsService: BackgroundJobsService,
  ) {
    super();
  }

  async process(job: Job<any>): Promise<any> {
    const { data } = job;
    this.logger.log(`Processing monitoring job ${job.id}: ${data.metricType}:${data.target}`);

    try {
      await job.updateProgress(10);

      let result;

      switch (data.metricType) {
        case 'queue_stats':
          result = await this.collectQueueStats(data.target);
          break;

        case 'system_health':
          result = await this.checkSystemHealth();
          break;

        case 'performance_metrics':
          result = await this.collectPerformanceMetrics(data.target);
          break;

        case 'memory_usage':
          result = await this.monitorMemoryUsage();
          break;

        case 'job_cleanup':
          result = await this.cleanupOldJobs(data.target);
          break;

        default:
          throw new Error(`Unknown metric type: ${data.metricType}`);
      }

      await job.updateProgress(90);

      // Store metrics in Redis for historical tracking
      const metricKey = `metrics:${data.metricType}:${data.target}:${Date.now()}`;
      await this.redisService.set(metricKey, JSON.stringify({
        ...result,
        timestamp: new Date(),
        jobId: job.id,
      }), 604800); // 7 days retention

      await job.updateProgress(100);

      this.logger.log(`Monitoring job ${job.id} completed successfully`);
      return result;

    } catch (error) {
      this.logger.error(`Monitoring job ${job.id} failed:`, error);
      throw error;
    }
  }

  private async collectQueueStats(queueName?: string): Promise<any> {
    const queues = queueName ? [queueName] : ['agent-jobs', 'rag-jobs', 'mcp-jobs', 'monitoring-jobs'];
    const stats = {};

    for (const queue of queues) {
      try {
        stats[queue] = await this.backgroundJobsService.getQueueStats(queue);
      } catch (error) {
        this.logger.error(`Failed to collect stats for queue ${queue}:`, error);
        stats[queue] = { error: error.message };
      }
    }

    return {
      type: 'queue_stats',
      timestamp: new Date(),
      queues: stats,
      summary: this.calculateQueueSummary(stats),
    };
  }

  private async checkSystemHealth(): Promise<any> {
    const healthChecks = {
      redis: await this.checkRedisHealth(),
      queues: await this.checkQueuesHealth(),
      memory: await this.checkMemoryHealth(),
      timestamp: new Date(),
    };

    return {
      type: 'system_health',
      status: this.determineOverallHealth(healthChecks),
      checks: healthChecks,
    };
  }

  private async collectPerformanceMetrics(target: string): Promise<any> {
    const metrics = {
      responseTimes: await this.measureResponseTimes(target),
      throughput: await this.measureThroughput(target),
      errorRates: await this.calculateErrorRates(target),
      timestamp: new Date(),
    };

    return {
      type: 'performance_metrics',
      target,
      metrics,
    };
  }

  private async monitorMemoryUsage(): Promise<any> {
    const memoryStats = {
      redis: await this.getRedisMemoryStats(),
      system: this.getSystemMemoryStats(),
      timestamp: new Date(),
    };

    return {
      type: 'memory_usage',
      stats: memoryStats,
    };
  }

  private async cleanupOldJobs(queueName?: string): Promise<any> {
    const queues = queueName ? [queueName] : ['agent-jobs', 'rag-jobs', 'mcp-jobs', 'monitoring-jobs'];
    const cleanupResults = {};

    for (const queue of queues) {
      try {
        const stats = await this.backgroundJobsService.getQueueStats(queue);
        cleanupResults[queue] = {
          before: stats,
          cleaned: await this.performJobCleanup(queue),
          after: await this.backgroundJobsService.getQueueStats(queue),
        };
      } catch (error) {
        this.logger.error(`Failed to cleanup jobs for queue ${queue}:`, error);
        cleanupResults[queue] = { error: error.message };
      }
    }

    return {
      type: 'job_cleanup',
      timestamp: new Date(),
      results: cleanupResults,
    };
  }

  private calculateQueueSummary(stats: any): any {
    const summary = {
      totalWaiting: 0,
      totalActive: 0,
      totalCompleted: 0,
      totalFailed: 0,
      totalDelayed: 0,
      totalPaused: 0,
    };

    for (const queueStats of Object.values(stats)) {
      if (typeof queueStats === 'object' && queueStats !== null) {
        summary.totalWaiting += (queueStats as any).waiting || 0;
        summary.totalActive += (queueStats as any).active || 0;
        summary.totalCompleted += (queueStats as any).completed || 0;
        summary.totalFailed += (queueStats as any).failed || 0;
        summary.totalDelayed += (queueStats as any).delayed || 0;
        summary.totalPaused += (queueStats as any).paused || 0;
      }
    }

    return summary;
  }

  private async checkRedisHealth(): Promise<any> {
    try {
      await this.redisService.ping();
      return { status: 'healthy', responseTime: await this.measureRedisResponseTime() };
    } catch (error) {
      return { status: 'unhealthy', error: error.message };
    }
  }

  private async checkQueuesHealth(): Promise<any> {
    try {
      const queueHealth = {};
      const queues = ['agent-jobs', 'rag-jobs', 'mcp-jobs', 'monitoring-jobs'];

      for (const queue of queues) {
        try {
          const stats = await this.backgroundJobsService.getQueueStats(queue);
          queueHealth[queue] = {
            status: 'healthy',
            stats: stats,
          };
        } catch (error) {
          queueHealth[queue] = {
            status: 'unhealthy',
            error: error.message,
          };
        }
      }

      return {
        status: Object.values(queueHealth).every(h => (h as any).status === 'healthy') ? 'healthy' : 'degraded',
        queues: queueHealth,
      };
    } catch (error) {
      return { status: 'unhealthy', error: error.message };
    }
  }

  private async checkMemoryHealth(): Promise<any> {
    try {
      const memoryInfo = await this.redisService.info('memory');
      const usedMemory = parseInt(memoryInfo.used_memory || '0');
      const maxMemory = parseInt(memoryInfo.maxmemory || '0');

      if (maxMemory > 0) {
        const usagePercentage = (usedMemory / maxMemory) * 100;
        return {
          status: usagePercentage > 90 ? 'critical' : usagePercentage > 75 ? 'warning' : 'healthy',
          usedMemory,
          maxMemory,
          usagePercentage: Math.round(usagePercentage * 100) / 100,
        };
      }

      return {
        status: 'healthy',
        usedMemory,
        maxMemory: null,
        note: 'No memory limit configured',
      };
    } catch (error) {
      return { status: 'unknown', error: error.message };
    }
  }

  private determineOverallHealth(healthChecks: any): string {
    const statuses = Object.values(healthChecks)
      .filter(check => typeof check === 'object' && check !== null && (check as any).status)
      .map(check => (check as any).status);

    if (statuses.includes('unhealthy') || statuses.includes('critical')) {
      return 'unhealthy';
    }

    if (statuses.includes('warning') || statuses.includes('degraded')) {
      return 'degraded';
    }

    return 'healthy';
  }

  private async measureResponseTimes(target: string): Promise<any> {
    // Implement response time measurement logic
    const startTime = Date.now();
    // Simulate measurement
    const endTime = Date.now();
    return {
      target,
      responseTime: endTime - startTime,
      unit: 'milliseconds',
    };
  }

  private async measureThroughput(target: string): Promise<any> {
    // Implement throughput measurement logic
    return {
      target,
      requestsPerSecond: 0, // Placeholder
      totalRequests: 0,
    };
  }

  private async calculateErrorRates(target: string): Promise<any> {
    try {
      const stats = await this.backgroundJobsService.getQueueStats(target);
      const totalJobs = stats.completed + stats.failed;
      const errorRate = totalJobs > 0 ? (stats.failed / totalJobs) * 100 : 0;

      return {
        target,
        errorRate: Math.round(errorRate * 100) / 100,
        failedJobs: stats.failed,
        totalJobs,
      };
    } catch (error) {
      return { target, error: error.message };
    }
  }

  private async getRedisMemoryStats(): Promise<any> {
    try {
      const memoryInfo = await this.redisService.info('memory');
      return {
        used_memory: parseInt(memoryInfo.used_memory || '0'),
        used_memory_human: memoryInfo.used_memory_human,
        used_memory_peak: parseInt(memoryInfo.used_memory_peak || '0'),
        used_memory_peak_human: memoryInfo.used_memory_peak_human,
        total_system_memory: parseInt(memoryInfo.total_system_memory || '0'),
        total_system_memory_human: memoryInfo.total_system_memory_human,
      };
    } catch (error) {
      return { error: error.message };
    }
  }

  private getSystemMemoryStats(): any {
    // In a real implementation, you would use system monitoring libraries
    return {
      note: 'System memory monitoring requires additional libraries like systeminformation',
      placeholder: true,
    };
  }

  private async measureRedisResponseTime(): Promise<number> {
    const start = Date.now();
    await this.redisService.ping();
    return Date.now() - start;
  }

  private async performJobCleanup(queueName: string): Promise<any> {
    // In a real implementation, you would clean up old completed/failed jobs
    // For now, return a placeholder
    return {
      cleanedJobs: 0,
      note: 'Job cleanup implementation requires additional BullMQ cleanup methods',
    };
  }

  @OnWorkerEvent('completed')
  onCompleted(job: Job<any>) {
    this.logger.log(`Monitoring job ${job.id} completed successfully`);
  }

  @OnWorkerEvent('failed')
  onFailed(job: Job<any>, err: Error) {
    this.logger.error(`Monitoring job ${job.id} failed with error: ${err.message}`);
  }

  @OnWorkerEvent('active')
  onActive(job: Job<any>) {
    this.logger.debug(`Monitoring job ${job.id} is now active`);
  }
}