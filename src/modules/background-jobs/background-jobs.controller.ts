import {
  Controller,
  Post,
  Get,
  Delete,
  Put,
  Body,
  Param,
  Query,
  HttpStatus,
  HttpException,
} from '@nestjs/common';
import { BackgroundJobsService } from './background-jobs.service';
import { AgentJobData, RAGJobData, MCPJobData, MonitoringJobData, JobStatus } from './background-jobs.service';

@Controller('jobs')
export class BackgroundJobsController {
  constructor(private readonly backgroundJobsService: BackgroundJobsService) {}

  // Agent Job Endpoints
  @Post('agent')
  async createAgentJob(@Body() data: AgentJobData) {
    try {
      const job = await this.backgroundJobsService.addAgentJob(data);
      return {
        success: true,
        jobId: job.id,
        message: 'Agent job created successfully',
        data: {
          id: job.id,
          name: job.name,
          data: job.data,
          priority: data.priority,
          createdAt: new Date(job.timestamp),
        },
      };
    } catch (error) {
      throw new HttpException(
        {
          success: false,
          message: 'Failed to create agent job',
          error: error.message,
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Post('agent/workflow')
  async createAgentWorkflow(
    @Body() body: { goal: string; steps: any[]; options?: any },
  ) {
    try {
      const { jobId, children } = await this.backgroundJobsService.addAgentFlowJob(
        body.goal,
        body.steps,
        body.options,
      );
      return {
        success: true,
        jobId,
        childrenCount: children.length,
        message: 'Agent workflow created successfully',
      };
    } catch (error) {
      throw new HttpException(
        {
          success: false,
          message: 'Failed to create agent workflow',
          error: error.message,
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  // RAG Job Endpoints
  @Post('rag')
  async createRAGJob(@Body() data: RAGJobData) {
    try {
      const job = await this.backgroundJobsService.addRAGJob(data);
      return {
        success: true,
        jobId: job.id,
        message: 'RAG job created successfully',
        data: {
          id: job.id,
          name: job.name,
          query: data.query.substring(0, 100),
          sources: data.sources,
          createdAt: new Date(job.timestamp),
        },
      };
    } catch (error) {
      throw new HttpException(
        {
          success: false,
          message: 'Failed to create RAG job',
          error: error.message,
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  // MCP Job Endpoints
  @Post('mcp')
  async createMCPJob(@Body() data: MCPJobData) {
    try {
      const job = await this.backgroundJobsService.addMCPJob(data);
      return {
        success: true,
        jobId: job.id,
        message: 'MCP job created successfully',
        data: {
          id: job.id,
          name: job.name,
          serverName: data.serverName,
          toolName: data.toolName,
          createdAt: new Date(job.timestamp),
        },
      };
    } catch (error) {
      throw new HttpException(
        {
          success: false,
          message: 'Failed to create MCP job',
          error: error.message,
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  // Monitoring Job Endpoints
  @Post('monitoring')
  async createMonitoringJob(@Body() data: MonitoringJobData) {
    try {
      const job = await this.backgroundJobsService.addMonitoringJob(data);
      return {
        success: true,
        jobId: job.id,
        message: 'Monitoring job created successfully',
        data: {
          id: job.id,
          name: job.name,
          metricType: data.metricType,
          target: data.target,
          createdAt: new Date(job.timestamp),
        },
      };
    } catch (error) {
      throw new HttpException(
        {
          success: false,
          message: 'Failed to create monitoring job',
          error: error.message,
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  // Job Status Endpoints
  @Get(':queueName/:jobId')
  async getJobStatus(
    @Param('queueName') queueName: string,
    @Param('jobId') jobId: string,
  ): Promise<JobStatus | null> {
    try {
      const status = await this.backgroundJobsService.getJobStatus(queueName, jobId);
      if (!status) {
        throw new HttpException(
          {
            success: false,
            message: 'Job not found',
          },
          HttpStatus.NOT_FOUND,
        );
      }
      return status;
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }
      throw new HttpException(
        {
          success: false,
          message: 'Failed to get job status',
          error: error.message,
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  // Queue Management Endpoints
  @Get('queue/:queueName/stats')
  async getQueueStats(@Param('queueName') queueName: string) {
    try {
      const stats = await this.backgroundJobsService.getQueueStats(queueName);
      return {
        success: true,
        queueName,
        stats,
        timestamp: new Date(),
      };
    } catch (error) {
      throw new HttpException(
        {
          success: false,
          message: 'Failed to get queue stats',
          error: error.message,
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Get('user/:userId')
  async getUserJobs(
    @Param('userId') userId: string,
    @Query('queue') queueName?: string,
    @Query('limit') limit?: number,
  ) {
    try {
      const jobs = await this.backgroundJobsService.getJobsByUser(
        queueName || 'agent-jobs',
        userId,
        limit || 50,
      );
      return {
        success: true,
        userId,
        count: jobs.length,
        jobs,
      };
    } catch (error) {
      throw new HttpException(
        {
          success: false,
          message: 'Failed to get user jobs',
          error: error.message,
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  // Job Control Endpoints
  @Delete(':queueName/:jobId')
  async cancelJob(
    @Param('queueName') queueName: string,
    @Param('jobId') jobId: string,
  ) {
    try {
      const cancelled = await this.backgroundJobsService.cancelJob(queueName, jobId);
      if (!cancelled) {
        throw new HttpException(
          {
            success: false,
            message: 'Job not found or could not be cancelled',
          },
          HttpStatus.NOT_FOUND,
        );
      }
      return {
        success: true,
        message: 'Job cancelled successfully',
        jobId,
      };
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }
      throw new HttpException(
        {
          success: false,
          message: 'Failed to cancel job',
          error: error.message,
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Put(':queueName/:jobId/retry')
  async retryJob(
    @Param('queueName') queueName: string,
    @Param('jobId') jobId: string,
  ) {
    try {
      const retried = await this.backgroundJobsService.retryJob(queueName, jobId);
      if (!retried) {
        throw new HttpException(
          {
            success: false,
            message: 'Job not found or could not be retried',
          },
          HttpStatus.NOT_FOUND,
        );
      }
      return {
        success: true,
        message: 'Job retry initiated successfully',
        jobId,
      };
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }
      throw new HttpException(
        {
          success: false,
          message: 'Failed to retry job',
          error: error.message,
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Put('queue/:queueName/pause')
  async pauseQueue(@Param('queueName') queueName: string) {
    try {
      await this.backgroundJobsService.pauseQueue(queueName);
      return {
        success: true,
        message: `Queue ${queueName} paused successfully`,
      };
    } catch (error) {
      throw new HttpException(
        {
          success: false,
          message: 'Failed to pause queue',
          error: error.message,
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Put('queue/:queueName/resume')
  async resumeQueue(@Param('queueName') queueName: string) {
    try {
      await this.backgroundJobsService.resumeQueue(queueName);
      return {
        success: true,
        message: `Queue ${queueName} resumed successfully`,
      };
    } catch (error) {
      throw new HttpException(
        {
          success: false,
          message: 'Failed to resume queue',
          error: error.message,
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  // Bulk Operations
  @Post('bulk/agent')
  async createBulkAgentJobs(@Body() body: { jobs: AgentJobData[] }) {
    try {
      const jobPromises = body.jobs.map(jobData =>
        this.backgroundJobsService.addAgentJob(jobData)
      );

      const results = await Promise.all(jobPromises);

      return {
        success: true,
        message: `${results.length} agent jobs created successfully`,
        jobs: results.map(job => ({
          id: job.id,
          name: job.name,
          createdAt: new Date(job.timestamp),
        })),
      };
    } catch (error) {
      throw new HttpException(
        {
          success: false,
          message: 'Failed to create bulk agent jobs',
          error: error.message,
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Get('queues/stats')
  async getAllQueuesStats() {
    try {
      const queues = ['agent-jobs', 'rag-jobs', 'mcp-jobs', 'monitoring-jobs'];
      const statsPromises = queues.map(queue =>
        this.backgroundJobsService.getQueueStats(queue)
      );

      const results = await Promise.all(statsPromises);

      const stats = {};
      queues.forEach((queue, index) => {
        stats[queue] = results[index];
      });

      return {
        success: true,
        stats,
        timestamp: new Date(),
      };
    } catch (error) {
      throw new HttpException(
        {
          success: false,
          message: 'Failed to get all queues stats',
          error: error.message,
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }
}