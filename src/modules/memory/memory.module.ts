import { Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { ConfigModule } from '@nestjs/config';
import { RedisModule } from '../redis/redis.module';
import { VectorStoreModule } from '../vector-store/vector-store.module';
import { GeminiModule } from '../gemini/gemini.module';
import { MemoryService } from './memory.service';

@Module({
  imports: [
    ConfigModule,
    ScheduleModule.forRoot(),
    RedisModule,
    VectorStoreModule,
    GeminiModule,
  ],
  providers: [MemoryService],
  exports: [MemoryService],
})
export class MemoryModule {}