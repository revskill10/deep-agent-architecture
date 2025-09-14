import { Module } from '@nestjs/common';
import { AgentController } from './agent.controller';
import { AgentService } from './agent.service';
import { RuntimeManagementController } from './runtime-management.controller';
import { RuntimeManagementService } from './runtime-management.service';
import { GeminiModule } from '../gemini/gemini.module';
import { RedisModule } from '../redis/redis.module';
import { VectorStoreModule } from '../vector-store/vector-store.module';
import { MemoryModule } from '../memory/memory.module';
import { RagModule } from '../rag/rag.module';
import { MultiAgentModule } from '../multi-agent/multi-agent.module';
import { ToolOrchestrationModule } from '../tool-orchestration/tool-orchestration.module';
import { MCPModule } from '../mcp/mcp.module';
import { BackgroundJobsModule } from '../background-jobs/background-jobs.module';

@Module({
  imports: [
    GeminiModule,
    RedisModule,
    VectorStoreModule,
    MemoryModule,
    RagModule,
    MultiAgentModule,
    ToolOrchestrationModule,
    MCPModule,
    BackgroundJobsModule,
  ],
  controllers: [AgentController, RuntimeManagementController],
  providers: [AgentService, RuntimeManagementService],
  exports: [AgentService, RuntimeManagementService],
})
export class AgentModule {}