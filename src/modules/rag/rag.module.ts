import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { GeminiModule } from '../gemini/gemini.module';
import { VectorStoreModule } from '../vector-store/vector-store.module';
import { RedisModule } from '../redis/redis.module';
import { MemoryModule } from '../memory/memory.module';
import { RagService } from './rag.service';

@Module({
  imports: [
    ConfigModule,
    GeminiModule,
    VectorStoreModule,
    RedisModule,
    MemoryModule,
  ],
  providers: [RagService],
  exports: [RagService],
})
export class RagModule {}