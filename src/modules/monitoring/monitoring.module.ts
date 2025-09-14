import { Module } from '@nestjs/common';
import { TerminusModule } from '@nestjs/terminus';
import { MonitoringController } from './monitoring.controller';
import { MonitoringService } from './monitoring.service';
import { HealthService } from './health.service';
import { MetricsService } from './metrics.service';
import { RedisModule } from '../redis/redis.module';
import { BackgroundJobsModule } from '../background-jobs/background-jobs.module';
import { GeminiModule } from '../gemini/gemini.module';
import { VectorStoreModule } from '../vector-store/vector-store.module';

@Module({
  imports: [
    TerminusModule,
    RedisModule,
    BackgroundJobsModule,
    GeminiModule,
    VectorStoreModule,
  ],
  controllers: [MonitoringController],
  providers: [MonitoringService, HealthService, MetricsService],
  exports: [MonitoringService, HealthService, MetricsService],
})
export class MonitoringModule {}