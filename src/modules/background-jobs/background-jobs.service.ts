import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bull';
import { Queue, Job, JobId, JobOptions } from 'bullmq';
import { RedisService } from '../redis/redis.service';

export interface AgentJobData {
  goal: string;
  context?: Record<string, any>;
  priority?: 'low' | 'medium' | 'high' | 'critical';
  timeout?: number; // in milliseconds
  userId?: string;
  sessionId?: string;
}

export interface RAGJobData {
  query: string;
  sources?: string[];
  validationRules?: string[];
  refinementStrategy?: string;
  userId?: string;
  sessionId?: string;
}

export interface MCPJobData {
  serverName: string;
  toolName: string;
  parameters: Record<string, any>;
  transport?: 'http' | 'stdio' | 'sse';
  userId?: string;
  sessionId?: string;
}

export interface MonitoringJobData {
  metricType: string;
  target: string;
  parameters?: Record<string, any>;
}

export interface JobStatus {
  id: string;
  name: string;
  data: any;
  progress: number;
  attemptsMade: number;
  attemptsRemaining: number;
  finishedOn?: number;
  processedOn?: number;
  failedReason?: string;
  returnValue?: any;
  state: 'active' | 'waiting' | 'completed' | 'failed' | 'delayed' | 'paused';
  createdAt: Date;
  updatedAt: Date;
}

@Injectable()
export class BackgroundJobsService implements OnModuleDestroy {
  private readonly logger = new Logger(BackgroundJobsService.name);

  constructor(
    @InjectQueue('agent-jobs') private agentQueue: Queue,
    @InjectQueue('rag-jobs') private ragQueue: Queue,
    @InjectQueue('mcp-jobs') private mcpQueue: Queue,
    @InjectQueue('monitoring-jobs') private monitoringQueue: Queue,
    private redisService: RedisService,
  ) {}

  async onModuleDestroy() {
    await this.agentQueue.close();
    await this.ragQueue.close();
    await this.mcpQueue.close();
    await this.monitoringQueue.close();
  }

  // Agent Job Operations
  async addAgentJob(data: AgentJobData, options?: Partial<JobOptions>): Promise<Job> {
    const jobOptions: JobOptions = {
      priority: this.getPriorityValue(data.priority || 'medium'),
      delay: options?.delay,
      attempts: options?.attempts || 3,
      backoff: {
        type: 'exponential',
        delay: 2000,
      },
      removeOnComplete: 50,
      removeOnFail: 10,
      ...options,
    };

    if (data.timeout) {
      jobOptions.timeout = data.timeout;
    }

    const job = await this.agentQueue.add('process-agent-goal', data, jobOptions);

    // Store job metadata in Redis for tracking
    await this.redisService.set(
      `job:${job.id}`,
      JSON.stringify({
        type: 'agent',
        userId: data.userId,
        sessionId: data.sessionId,
        createdAt: new Date(),
        goal: data.goal.substring(0, 100), // truncated for storage
      }),
      86400, // 24 hours
    );

    this.logger.log(`Added agent job ${job.id} for goal: ${data.goal.substring(0, 50)}...`);
    return job;
  }

  async addAgentFlowJob(
    goal: string,
    steps: { name: string; data: any; dependsOn?: string[] }[],
    options?: Partial<JobOptions>,
  ): Promise<{ jobId: string; children: Job[] }> {
    const flow = {
      name: 'agent-workflow',
      data: { goal },
      queueName: 'agent-jobs',
      children: steps.map(step => ({
        name: step.name,
        data: step.data,
        queueName: 'agent-jobs',
        opts: {
          priority: this.getPriorityValue('high'),
          ...options,
        },
        ...(step.dependsOn && {
          children: step.dependsOn.map(dep => ({
            name: dep,
            data: step.data,
            queueName: 'agent-jobs',
          })),
        }),
      })),
    };

    const result = await this.flowProducer.add(flow);
    return result;
  }

  // RAG Job Operations
  async addRAGJob(data: RAGJobData, options?: Partial<JobOptions>): Promise<Job> {
    const jobOptions: JobOptions = {
      priority: this.getPriorityValue('medium'),
      delay: options?.delay,
      attempts: options?.attempts || 2,
      backoff: {
        type: 'exponential',
        delay: 1000,
      },
      removeOnComplete: 20,
      removeOnFail: 5,
      ...options,
    };

    const job = await this.ragQueue.add('process-rag-query', data, jobOptions);

    // Store job metadata
    await this.redisService.set(
      `job:${job.id}`,
      JSON.stringify({
        type: 'rag',
        userId: data.userId,
        sessionId: data.sessionId,
        query: data.query.substring(0, 100),
        createdAt: new Date(),
      }),
      3600, // 1 hour
    );

    this.logger.log(`Added RAG job ${job.id} for query: ${data.query.substring(0, 50)}...`);
    return job;
  }

  // MCP Job Operations
  async addMCPJob(data: MCPJobData, options?: Partial<JobOptions>): Promise<Job> {
    const jobOptions: JobOptions = {
      priority: this.getPriorityValue('high'),
      delay: options?.delay,
      attempts: options?.attempts || 3,
      backoff: {
        type: 'exponential',
        delay: 3000,
      },
      removeOnComplete: 30,
      removeOnFail: 8,
      ...options,
    };

    const job = await this.mcpQueue.add('execute-mcp-tool', data, jobOptions);

    // Store job metadata
    await this.redisService.set(
      `job:${job.id}`,
      JSON.stringify({
        type: 'mcp',
        serverName: data.serverName,
        toolName: data.toolName,
        userId: data.userId,
        sessionId: data.sessionId,
        createdAt: new Date(),
      }),
      1800, // 30 minutes
    );

    this.logger.log(`Added MCP job ${job.id} for ${data.serverName}:${data.toolName}`);
    return job;
  }

  // Monitoring Job Operations
  async addMonitoringJob(data: MonitoringJobData, options?: Partial<JobOptions>): Promise<Job> {
    const jobOptions: JobOptions = {
      priority: this.getPriorityValue('low'),
      delay: options?.delay,
      attempts: options?.attempts || 2,
      backoff: {
        type: 'fixed',
        delay: 60000,
      },
      removeOnComplete: 100,
      removeOnFail: 20,
      repeat: {
        every: 300000, // 5 minutes
      },
      ...options,
    };

    const job = await this.monitoringQueue.add('collect-metrics', data, jobOptions);
    this.logger.log(`Added monitoring job ${job.id} for ${data.metricType}:${data.target}`);
    return job;
  }

  // Job Management
  async getJobStatus(queueName: string, jobId: string): Promise<JobStatus | null> {
    let queue: Queue;

    switch (queueName) {
      case 'agent-jobs':
        queue = this.agentQueue;
        break;
      case 'rag-jobs':
        queue = this.ragQueue;
        break;
      case 'mcp-jobs':
        queue = this.mcpQueue;
        break;
      case 'monitoring-jobs':
        queue = this.monitoringQueue;
        break;
      default:
        throw new Error(`Unknown queue: ${queueName}`);
    }

    const job = await queue.getJob(jobId);
    if (!job) {
      return null;
    }

    const state = await job.getState();
    const progress = await job.progress();

    return {
      id: job.id,
      name: job.name,
      data: job.data,
      progress: typeof progress === 'number' ? progress : 0,
      attemptsMade: job.attemptsMade,
      attemptsRemaining: job.opts.attempts - job.attemptsMade,
      finishedOn: job.finishedOn,
      processedOn: job.processedOn,
      failedReason: job.failedReason,
      returnValue: job.returnvalue,
      state: state as any,
      createdAt: new Date(job.timestamp),
      updatedAt: new Date(),
    };
  }

  async getQueueStats(queueName: string): Promise<{
    waiting: number;
    active: number;
    completed: number;
    failed: number;
    delayed: number;
    paused: number;
  }> {
    let queue: Queue;

    switch (queueName) {
      case 'agent-jobs':
        queue = this.agentQueue;
        break;
      case 'rag-jobs':
        queue = this.ragQueue;
        break;
      case 'mcp-jobs':
        queue = this.mcpQueue;
        break;
      case 'monitoring-jobs':
        queue = this.monitoringQueue;
        break;
      default:
        throw new Error(`Unknown queue: ${queueName}`);
    }

    const [waiting, active, completed, failed, delayed, paused] = await Promise.all([
      queue.getWaiting(),
      queue.getActive(),
      queue.getCompleted(),
      queue.getFailed(),
      queue.getDelayed(),
      queue.getPaused(),
    ]);

    return {
      waiting: waiting.length,
      active: active.length,
      completed: completed.length,
      failed: failed.length,
      delayed: delayed.length,
      paused: paused.length,
    };
  }

  async cancelJob(queueName: string, jobId: string): Promise<boolean> {
    let queue: Queue;

    switch (queueName) {
      case 'agent-jobs':
        queue = this.agentQueue;
        break;
      case 'rag-jobs':
        queue = this.ragQueue;
        break;
      case 'mcp-jobs':
        queue = this.mcpQueue;
        break;
      case 'monitoring-jobs':
        queue = this.monitoringQueue;
        break;
      default:
        throw new Error(`Unknown queue: ${queueName}`);
    }

    const job = await queue.getJob(jobId);
    if (job) {
      await job.remove();
      await this.redisService.del(`job:${jobId}`);
      return true;
    }
    return false;
  }

  async retryJob(queueName: string, jobId: string): Promise<boolean> {
    let queue: Queue;

    switch (queueName) {
      case 'agent-jobs':
        queue = this.agentQueue;
        break;
      case 'rag-jobs':
        queue = this.ragQueue;
        break;
      case 'mcp-jobs':
        queue = this.mcpQueue;
        break;
      case 'monitoring-jobs':
        queue = this.monitoringQueue;
        break;
      default:
        throw new Error(`Unknown queue: ${queueName}`);
    }

    const job = await queue.getJob(jobId);
    if (job) {
      await job.retry();
      return true;
    }
    return false;
  }

  // Bulk operations
  async getJobsByUser(queueName: string, userId: string, limit = 50): Promise<JobStatus[]> {
    const pattern = `job:*`;
    const keys = await this.redisService.keys(pattern);
    const jobStatuses: JobStatus[] = [];

    for (const key of keys) {
      const metadata = await this.redisService.get(key);
      if (metadata) {
        const parsed = JSON.parse(metadata);
        if (parsed.userId === userId) {
          const jobId = key.split(':')[1];
          const status = await this.getJobStatus(queueName, jobId);
          if (status) {
            jobStatuses.push(status);
          }
        }
      }
    }

    return jobStatuses.slice(0, limit);
  }

  async pauseQueue(queueName: string): Promise<void> {
    let queue: Queue;

    switch (queueName) {
      case 'agent-jobs':
        queue = this.agentQueue;
        break;
      case 'rag-jobs':
        queue = this.ragQueue;
        break;
      case 'mcp-jobs':
        queue = this.mcpQueue;
        break;
      case 'monitoring-jobs':
        queue = this.monitoringQueue;
        break;
      default:
        throw new Error(`Unknown queue: ${queueName}`);
    }

    await queue.pause();
  }

  async resumeQueue(queueName: string): Promise<void> {
    let queue: Queue;

    switch (queueName) {
      case 'agent-jobs':
        queue = this.agentQueue;
        break;
      case 'rag-jobs':
        queue = this.ragQueue;
        break;
      case 'mcp-jobs':
        queue = this.mcpQueue;
        break;
      case 'monitoring-jobs':
        queue = this.monitoringQueue;
        break;
      default:
        throw new Error(`Unknown queue: ${queueName}`);
    }

    await queue.resume();
  }

  private getPriorityValue(priority: string): number {
    switch (priority) {
      case 'critical':
        return 100;
      case 'high':
        return 75;
      case 'medium':
        return 50;
      case 'low':
        return 25;
      default:
        return 50;
    }
  }
}