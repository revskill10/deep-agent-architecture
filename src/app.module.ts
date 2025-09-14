import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BullModule } from '@nestjs/bull';
import { TerminusModule } from '@nestjs/terminus';
import { AppController } from './app.controller';
import { AppService } from './app.service';

// Import our custom modules
import { GeminiModule } from './modules/gemini/gemini.module';
import { RedisModule } from './modules/redis/redis.module';
import { VectorStoreModule } from './modules/vector-store/vector-store.module';
import { MemoryModule } from './modules/memory/memory.module';
import { RagModule } from './modules/rag/rag.module';
import { MultiAgentModule } from './modules/multi-agent/multi-agent.module';
import { ToolOrchestrationModule } from './modules/tool-orchestration/tool-orchestration.module';
import { MCPModule } from './modules/mcp/mcp.module';
import { BackgroundJobsModule } from './modules/background-jobs/background-jobs.module';
import { AgentModule } from './modules/agent/agent.module';
import { MonitoringModule } from './modules/monitoring/monitoring.module';

@Module({
  imports: [
    // Global configuration
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env.local', '.env'],
    }),

    // Database configuration
    TypeOrmModule.forRoot({
      type: 'postgres',
      host: process.env.DATABASE_HOST || 'localhost',
      port: parseInt(process.env.DATABASE_PORT || '5432'),
      username: process.env.DATABASE_USERNAME || 'postgres',
      password: process.env.DATABASE_PASSWORD || 'password',
      database: process.env.DATABASE_NAME || 'deep_agent',
      entities: ['dist/**/*.entity{.ts,.js}'],
      synchronize: process.env.NODE_ENV !== 'production',
      logging: process.env.NODE_ENV === 'development',
    }),

    // Queue configuration
    BullModule.forRoot({
      redis: {
        host: process.env.BULLMQ_REDIS_HOST || process.env.REDIS_HOST || 'localhost',
        port: parseInt(process.env.BULLMQ_REDIS_PORT || process.env.REDIS_PORT || '6379'),
        password: process.env.BULLMQ_REDIS_PASSWORD || process.env.REDIS_PASSWORD,
      },
    }),

    // Health checks
    TerminusModule,

    // Our custom modules
    GeminiModule,
    RedisModule,
    VectorStoreModule,
    MemoryModule,
    RagModule,
    MultiAgentModule,
    ToolOrchestrationModule,
    MCPModule,
    BackgroundJobsModule,
    AgentModule,
    MonitoringModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
