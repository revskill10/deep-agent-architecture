import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bull';
import { BackgroundJobsService } from './background-jobs.service';
import { BackgroundJobsController } from './background-jobs.controller';
import { AgentJobProcessor } from './processors/agent-job.processor';
import { RAGJobProcessor } from './processors/rag-job.processor';
import { MCPJobProcessor } from './processors/mcp-job.processor';
import { MonitoringJobProcessor } from './processors/monitoring-job.processor';
import { RedisModule } from '../redis/redis.module';
import { GeminiModule } from '../gemini/gemini.module';
import { VectorStoreModule } from '../vector-store/vector-store.module';
import { MemoryModule } from '../memory/memory.module';
import { RagModule } from '../rag/rag.module';
import { MultiAgentModule } from '../multi-agent/multi-agent.module';
import { ToolOrchestrationModule } from '../tool-orchestration/tool-orchestration.module';
import { MCPModule } from '../mcp/mcp.module';

@Module({
  imports: [
    // Redis dependency
    RedisModule,

    // AI and data services
    GeminiModule,
    VectorStoreModule,
    MemoryModule,
    RagModule,
    MultiAgentModule,
    ToolOrchestrationModule,
    MCPModule,

    // Queue definitions
    BullModule.registerQueue(
      {
        name: 'agent-jobs',
        defaultJobOptions: {
          removeOnComplete: 50,
          removeOnFail: 10,
          attempts: 3,
          backoff: {
            type: 'exponential',
            delay: 2000,
          },
        },
      },
      {
        name: 'rag-jobs',
        defaultJobOptions: {
          removeOnComplete: 20,
          removeOnFail: 5,
          attempts: 2,
          backoff: {
            type: 'exponential',
            delay: 1000,
          },
        },
      },
      {
        name: 'mcp-jobs',
        defaultJobOptions: {
          removeOnComplete: 30,
          removeOnFail: 8,
          attempts: 3,
          backoff: {
            type: 'exponential',
            delay: 3000,
          },
        },
      },
      {
        name: 'monitoring-jobs',
        defaultJobOptions: {
          removeOnComplete: 100,
          removeOnFail: 20,
          attempts: 2,
          backoff: {
            type: 'fixed',
            delay: 60000,
          },
          repeat: {
            every: 300000, // 5 minutes
          },
        },
      },
    ),
  ],
  controllers: [BackgroundJobsController],
  providers: [
    BackgroundJobsService,
    AgentJobProcessor,
    RAGJobProcessor,
    MCPJobProcessor,
    MonitoringJobProcessor,
  ],
  exports: [BackgroundJobsService],
})
export class BackgroundJobsModule {}