import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { GeminiModule } from '../gemini/gemini.module';
import { RagModule } from '../rag/rag.module';
import { MemoryModule } from '../memory/memory.module';
import { RedisModule } from '../redis/redis.module';
import { VectorStoreModule } from '../vector-store/vector-store.module';
import { ToolRegistryService } from './tool-registry.service';
import { ToolOrchestratorService } from './tool-orchestrator.service';
import { GeminiTool } from './tools/gemini.tool';
import { RagTool } from './tools/rag.tool';
import { VectorSearchTool } from './tools/vector-search.tool';
import { MemoryTool } from './tools/memory.tool';
import { HttpTool } from './tools/http.tool';

@Module({
  imports: [
    ConfigModule,
    GeminiModule,
    RagModule,
    MemoryModule,
    RedisModule,
    VectorStoreModule,
  ],
  providers: [
    ToolRegistryService,
    ToolOrchestratorService,
    GeminiTool,
    RagTool,
    VectorSearchTool,
    MemoryTool,
    HttpTool,
  ],
  exports: [ToolRegistryService, ToolOrchestratorService],
})
export class ToolOrchestrationModule {}
