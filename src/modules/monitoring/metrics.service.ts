import { Injectable, Logger, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { register, collectDefaultMetrics, Gauge, Counter, Histogram, Summary } from 'prom-client';
import { RedisService } from '../redis/redis.service';
import { BackgroundJobsService } from '../background-jobs/background-jobs.service';

@Injectable()
export class MetricsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(MetricsService.name);

  // Request metrics
  private readonly httpRequestsTotal: Counter<string>;
  private readonly httpRequestDuration: Histogram<string>;
  private readonly activeConnections: Gauge<string>;

  // Agent metrics
  private readonly agentGoalsTotal: Counter<string>;
  private readonly agentGoalsActive: Gauge<string>;
  private readonly agentGoalDuration: Histogram<string>;
  private readonly agentChatMessagesTotal: Counter<string>;

  // AI Service metrics
  private readonly geminiRequestsTotal: Counter<string>;
  private readonly geminiRequestDuration: Histogram<string>;
  private readonly geminiTokensUsed: Counter<string>;
  private readonly vectorStoreQueriesTotal: Counter<string>;
  private readonly vectorStoreQueryDuration: Histogram<string>;

  // Memory metrics
  private readonly memoryUsage: Gauge<string>;
  private readonly memoryOperationsTotal: Counter<string>;

  // Queue metrics
  private readonly queueJobsTotal: Gauge<string>;
  private readonly queueJobsActive: Gauge<string>;
  private readonly queueJobsCompleted: Counter<string>;
  private readonly queueJobsFailed: Counter<string>;
  private readonly queueJobDuration: Histogram<string>;

  // MCP metrics
  private readonly mcpToolsExecutedTotal: Counter<string>;
  private readonly mcpToolExecutionDuration: Histogram<string>;
  private readonly mcpServersConnected: Gauge<string>;

  // System metrics
  private readonly systemCpuUsage: Gauge<string>;
  private readonly systemMemoryUsage: Gauge<string>;

  // Business metrics
  private readonly userSessionsActive: Gauge<string>;
  private readonly userSessionsTotal: Counter<string>;

  private metricsInterval: NodeJS.Timeout;

  constructor(
    private redisService: RedisService,
    private backgroundJobsService: BackgroundJobsService,
  ) {
    // HTTP metrics
    this.httpRequestsTotal = new Counter({
      name: 'http_requests_total',
      help: 'Total number of HTTP requests',
      labelNames: ['method', 'route', 'status_code'],
    });

    this.httpRequestDuration = new Histogram({
      name: 'http_request_duration_seconds',
      help: 'Duration of HTTP requests in seconds',
      labelNames: ['method', 'route'],
      buckets: [0.1, 0.5, 1, 2, 5, 10],
    });

    this.activeConnections = new Gauge({
      name: 'http_active_connections',
      help: 'Number of active HTTP connections',
    });

    // Agent metrics
    this.agentGoalsTotal = new Counter({
      name: 'agent_goals_total',
      help: 'Total number of agent goals executed',
      labelNames: ['type', 'priority', 'status'],
    });

    this.agentGoalsActive = new Gauge({
      name: 'agent_goals_active',
      help: 'Number of currently active agent goals',
    });

    this.agentGoalDuration = new Histogram({
      name: 'agent_goal_duration_seconds',
      help: 'Duration of agent goal execution in seconds',
      labelNames: ['type', 'complexity'],
      buckets: [1, 5, 10, 30, 60, 300, 600],
    });

    this.agentChatMessagesTotal = new Counter({
      name: 'agent_chat_messages_total',
      help: 'Total number of chat messages processed',
      labelNames: ['type', 'session_type'],
    });

    // AI Service metrics
    this.geminiRequestsTotal = new Counter({
      name: 'gemini_requests_total',
      help: 'Total number of Gemini API requests',
      labelNames: ['operation', 'status'],
    });

    this.geminiRequestDuration = new Histogram({
      name: 'gemini_request_duration_seconds',
      help: 'Duration of Gemini API requests in seconds',
      labelNames: ['operation'],
      buckets: [0.1, 0.5, 1, 2, 5, 10],
    });

    this.geminiTokensUsed = new Counter({
      name: 'gemini_tokens_used_total',
      help: 'Total number of tokens used by Gemini API',
      labelNames: ['operation'],
    });

    this.vectorStoreQueriesTotal = new Counter({
      name: 'vector_store_queries_total',
      help: 'Total number of vector store queries',
      labelNames: ['operation', 'status'],
    });

    this.vectorStoreQueryDuration = new Histogram({
      name: 'vector_store_query_duration_seconds',
      help: 'Duration of vector store queries in seconds',
      labelNames: ['operation'],
      buckets: [0.01, 0.05, 0.1, 0.5, 1, 2],
    });

    // Memory metrics
    this.memoryUsage = new Gauge({
      name: 'memory_usage_bytes',
      help: 'Memory usage in bytes',
      labelNames: ['type'],
    });

    this.memoryOperationsTotal = new Counter({
      name: 'memory_operations_total',
      help: 'Total number of memory operations',
      labelNames: ['operation', 'tier'],
    });

    // Queue metrics
    this.queueJobsTotal = new Gauge({
      name: 'queue_jobs_total',
      help: 'Total number of jobs in queues',
      labelNames: ['queue', 'state'],
    });

    this.queueJobsActive = new Gauge({
      name: 'queue_jobs_active',
      help: 'Number of active jobs in queues',
      labelNames: ['queue'],
    });

    this.queueJobsCompleted = new Counter({
      name: 'queue_jobs_completed_total',
      help: 'Total number of completed jobs',
      labelNames: ['queue'],
    });

    this.queueJobsFailed = new Counter({
      name: 'queue_jobs_failed_total',
      help: 'Total number of failed jobs',
      labelNames: ['queue'],
    });

    this.queueJobDuration = new Histogram({
      name: 'queue_job_duration_seconds',
      help: 'Duration of job execution in seconds',
      labelNames: ['queue', 'job_type'],
      buckets: [1, 5, 10, 30, 60, 300, 600, 1800],
    });

    // MCP metrics
    this.mcpToolsExecutedTotal = new Counter({
      name: 'mcp_tools_executed_total',
      help: 'Total number of MCP tools executed',
      labelNames: ['server', 'tool', 'status'],
    });

    this.mcpToolExecutionDuration = new Histogram({
      name: 'mcp_tool_execution_duration_seconds',
      help: 'Duration of MCP tool execution in seconds',
      labelNames: ['server', 'tool'],
      buckets: [0.1, 0.5, 1, 2, 5, 10],
    });

    this.mcpServersConnected = new Gauge({
      name: 'mcp_servers_connected',
      help: 'Number of connected MCP servers',
    });

    // System metrics
    this.systemCpuUsage = new Gauge({
      name: 'system_cpu_usage_percent',
      help: 'System CPU usage percentage',
    });

    this.systemMemoryUsage = new Gauge({
      name: 'system_memory_usage_bytes',
      help: 'System memory usage in bytes',
      labelNames: ['type'],
    });

    // Business metrics
    this.userSessionsActive = new Gauge({
      name: 'user_sessions_active',
      help: 'Number of active user sessions',
    });

    this.userSessionsTotal = new Counter({
      name: 'user_sessions_total',
      help: 'Total number of user sessions created',
      labelNames: ['type'],
    });
  }

  async onModuleInit() {
    // Enable default metrics collection
    collectDefaultMetrics({
      prefix: 'deep_agent_',
      gcDurationBuckets: [0.001, 0.01, 0.1, 1, 2, 5],
    });

    // Start periodic metrics collection
    this.metricsInterval = setInterval(() => {
      this.collectPeriodicMetrics();
    }, 30000); // Every 30 seconds

    this.logger.log('Metrics collection initialized');
  }

  async onModuleDestroy() {
    if (this.metricsInterval) {
      clearInterval(this.metricsInterval);
    }
  }

  // HTTP Metrics
  incrementHttpRequests(method: string, route: string, statusCode: number) {
    this.httpRequestsTotal.inc({ method, route, status_code: statusCode.toString() });
  }

  recordHttpRequestDuration(method: string, route: string, duration: number) {
    this.httpRequestDuration.observe({ method, route }, duration);
  }

  setActiveConnections(count: number) {
    this.activeConnections.set(count);
  }

  // Agent Metrics
  incrementAgentGoals(type: string, priority: string, status: string) {
    this.agentGoalsTotal.inc({ type, priority, status });
  }

  setActiveAgentGoals(count: number) {
    this.agentGoalsActive.set(count);
  }

  recordAgentGoalDuration(type: string, complexity: string, duration: number) {
    this.agentGoalDuration.observe({ type, complexity }, duration);
  }

  incrementChatMessages(type: string, sessionType: string) {
    this.agentChatMessagesTotal.inc({ type, session_type: sessionType });
  }

  // AI Service Metrics
  incrementGeminiRequests(operation: string, status: string) {
    this.geminiRequestsTotal.inc({ operation, status });
  }

  recordGeminiRequestDuration(operation: string, duration: number) {
    this.geminiRequestDuration.observe({ operation }, duration);
  }

  incrementGeminiTokens(operation: string, tokens: number) {
    this.geminiTokensUsed.inc({ operation }, tokens);
  }

  incrementVectorStoreQueries(operation: string, status: string) {
    this.vectorStoreQueriesTotal.inc({ operation, status });
  }

  recordVectorStoreQueryDuration(operation: string, duration: number) {
    this.vectorStoreQueryDuration.observe({ operation }, duration);
  }

  // Memory Metrics
  setMemoryUsage(type: string, bytes: number) {
    this.memoryUsage.set({ type }, bytes);
  }

  incrementMemoryOperations(operation: string, tier: string) {
    this.memoryOperationsTotal.inc({ operation, tier });
  }

  // Queue Metrics
  setQueueJobsTotal(queue: string, state: string, count: number) {
    this.queueJobsTotal.set({ queue, state }, count);
  }

  setQueueJobsActive(queue: string, count: number) {
    this.queueJobsActive.set({ queue }, count);
  }

  incrementQueueJobsCompleted(queue: string) {
    this.queueJobsCompleted.inc({ queue });
  }

  incrementQueueJobsFailed(queue: string) {
    this.queueJobsFailed.inc({ queue });
  }

  recordQueueJobDuration(queue: string, jobType: string, duration: number) {
    this.queueJobDuration.observe({ queue, job_type: jobType }, duration);
  }

  // MCP Metrics
  incrementMCPToolsExecuted(server: string, tool: string, status: string) {
    this.mcpToolsExecutedTotal.inc({ server, tool, status });
  }

  recordMCPToolExecutionDuration(server: string, tool: string, duration: number) {
    this.mcpToolExecutionDuration.observe({ server, tool }, duration);
  }

  setMCPServersConnected(count: number) {
    this.mcpServersConnected.set(count);
  }

  // System Metrics
  setSystemCpuUsage(percentage: number) {
    this.systemCpuUsage.set(percentage);
  }

  setSystemMemoryUsage(type: string, bytes: number) {
    this.systemMemoryUsage.set({ type }, bytes);
  }

  // Business Metrics
  setActiveUserSessions(count: number) {
    this.userSessionsActive.set(count);
  }

  incrementUserSessions(type: string) {
    this.userSessionsTotal.inc({ type });
  }

  // Metrics Collection
  private async collectPeriodicMetrics() {
    try {
      await this.collectQueueMetrics();
      await this.collectMemoryMetrics();
      await this.collectSystemMetrics();
      await this.collectBusinessMetrics();
    } catch (error) {
      this.logger.error('Failed to collect periodic metrics:', error);
    }
  }

  private async collectQueueMetrics() {
    const queues = ['agent-jobs', 'rag-jobs', 'mcp-jobs', 'monitoring-jobs'];

    for (const queue of queues) {
      try {
        const stats = await this.backgroundJobsService.getQueueStats(queue);

        this.setQueueJobsTotal(queue, 'waiting', stats.waiting);
        this.setQueueJobsTotal(queue, 'active', stats.active);
        this.setQueueJobsTotal(queue, 'completed', stats.completed);
        this.setQueueJobsTotal(queue, 'failed', stats.failed);
        this.setQueueJobsTotal(queue, 'delayed', stats.delayed);
        this.setQueueJobsTotal(queue, 'paused', stats.paused);

        this.setQueueJobsActive(queue, stats.active);
      } catch (error) {
        this.logger.error(`Failed to collect metrics for queue ${queue}:`, error);
      }
    }
  }

  private async collectMemoryMetrics() {
    try {
      const memUsage = process.memoryUsage();

      this.setMemoryUsage('rss', memUsage.rss);
      this.setMemoryUsage('heap_total', memUsage.heapTotal);
      this.setMemoryUsage('heap_used', memUsage.heapUsed);
      this.setMemoryUsage('external', memUsage.external);
      this.setMemoryUsage('array_buffers', memUsage.arrayBuffers || 0);
    } catch (error) {
      this.logger.error('Failed to collect memory metrics:', error);
    }
  }

  private async collectSystemMetrics() {
    try {
      // CPU usage (simplified)
      const cpuUsage = process.cpuUsage();
      const cpuPercent = (cpuUsage.user + cpuUsage.system) / 1000000; // Convert to seconds
      this.setSystemCpuUsage(cpuPercent);

      // System memory (if available)
      const totalMemory = require('os').totalmem();
      const freeMemory = require('os').freemem();
      const usedMemory = totalMemory - freeMemory;

      this.setSystemMemoryUsage('total', totalMemory);
      this.setSystemMemoryUsage('used', usedMemory);
      this.setSystemMemoryUsage('free', freeMemory);
    } catch (error) {
      this.logger.error('Failed to collect system metrics:', error);
    }
  }

  private async collectBusinessMetrics() {
    try {
      // Count active user sessions
      const sessionKeys = await this.redisService.keys('session:*');
      this.setActiveUserSessions(sessionKeys.length);

      // This would be expanded with more business metrics
    } catch (error) {
      this.logger.error('Failed to collect business metrics:', error);
    }
  }

  // Get metrics in Prometheus format
  async getMetrics(): Promise<string> {
    return register.metrics();
  }

  // Reset all metrics (useful for testing)
  async resetMetrics(): Promise<void> {
    register.resetMetrics();
    collectDefaultMetrics({
      prefix: 'deep_agent_',
      gcDurationBuckets: [0.001, 0.01, 0.1, 1, 2, 5],
    });
  }

  // Get metrics registry
  getRegistry() {
    return register;
  }
}