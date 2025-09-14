import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { GeminiModule } from '../gemini/gemini.module';
import { RagModule } from '../rag/rag.module';
import { MemoryModule } from '../memory/memory.module';
import { RedisModule } from '../redis/redis.module';
import { MultiAgentService } from './multi-agent.service';

@Module({
  imports: [
    ConfigModule,
    GeminiModule,
    RagModule,
    MemoryModule,
    RedisModule,
  ],
  providers: [MultiAgentService],
  exports: [MultiAgentService],
})
export class MultiAgentModule {}