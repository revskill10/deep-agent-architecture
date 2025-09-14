import { Controller, Get, Post, Query, HttpStatus, HttpException } from '@nestjs/common';
import { HealthCheck } from '@nestjs/terminus';
import { MonitoringService } from './monitoring.service';
import { HealthService } from './health.service';

@Controller('monitoring')
export class MonitoringController {
  constructor(
    private readonly monitoringService: MonitoringService,
    private readonly healthService: HealthService,
  ) {}

  // Health Check Endpoints
  @Get('health')
  @HealthCheck()
  async getHealth() {
    try {
      return await this.healthService.check();
    } catch (error) {
      throw new HttpException(
        {
          success: false,
          message: 'Health check failed',
          error: error.message,
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Get('health/liveness')
  @HealthCheck()
  async getLiveness() {
    try {
      return await this.healthService.checkLiveness();
    } catch (error) {
      throw new HttpException(
        {
          success: false,
          message: 'Liveness check failed',
          error: error.message,
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Get('health/readiness')
  @HealthCheck()
  async getReadiness() {
    try {
      return await this.healthService.checkReadiness();
    } catch (error) {
      throw new HttpException(
        {
          success: false,
          message: 'Readiness check failed',
          error: error.message,
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Get('health/detailed')
  @HealthCheck()
  async getDetailedHealth() {
    try {
      return await this.healthService.checkDetailed();
    } catch (error) {
      throw new HttpException(
        {
          success: false,
          message: 'Detailed health check failed',
          error: error.message,
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Get('health/status')
  async getHealthStatus() {
    try {
      const status = await this.monitoringService.getHealthStatus();
      return {
        success: true,
        data: status,
      };
    } catch (error) {
      throw new HttpException(
        {
          success: false,
          message: 'Failed to get health status',
          error: error.message,
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  // Metrics Endpoints
  @Get('metrics')
  async getMetrics() {
    try {
      const metrics = await this.monitoringService.getMetrics();
      return metrics;
    } catch (error) {
      throw new HttpException(
        {
          success: false,
          message: 'Failed to get metrics',
          error: error.message,
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Get('metrics/performance')
  async getPerformanceStats() {
    try {
      const stats = await this.monitoringService.getPerformanceStats();
      return {
        success: true,
        data: stats,
      };
    } catch (error) {
      throw new HttpException(
        {
          success: false,
          message: 'Failed to get performance stats',
          error: error.message,
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  // System Information
  @Get('system')
  async getSystemInfo() {
    try {
      const info = await this.monitoringService.getSystemInfo();
      return {
        success: true,
        data: info,
      };
    } catch (error) {
      throw new HttpException(
        {
          success: false,
          message: 'Failed to get system info',
          error: error.message,
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  // Alerts and Logs
  @Get('alerts')
  async getAlerts() {
    try {
      const alerts = await this.monitoringService.getAlerts();
      return {
        success: true,
        data: alerts,
        count: alerts.length,
      };
    } catch (error) {
      throw new HttpException(
        {
          success: false,
          message: 'Failed to get alerts',
          error: error.message,
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Get('logs')
  async getLogs(
    @Query('level') level?: string,
    @Query('limit') limit?: number,
  ) {
    try {
      const logs = await this.monitoringService.getLogs(level, limit || 100);
      return {
        success: true,
        data: logs,
        count: logs.length,
      };
    } catch (error) {
      throw new HttpException(
        {
          success: false,
          message: 'Failed to get logs',
          error: error.message,
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  // Prometheus-compatible metrics endpoint
  @Get('prometheus')
  async getPrometheusMetrics() {
    try {
      const metrics = await this.monitoringService.getMetrics();
      return metrics;
    } catch (error) {
      throw new HttpException(
        {
          success: false,
          message: 'Failed to get Prometheus metrics',
          error: error.message,
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  // Management Endpoints
  @Post('metrics/clear')
  async clearMetrics() {
    try {
      await this.monitoringService.clearMetrics();
      return {
        success: true,
        message: 'Metrics cleared successfully',
      };
    } catch (error) {
      throw new HttpException(
        {
          success: false,
          message: 'Failed to clear metrics',
          error: error.message,
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  // Kubernetes probe endpoints
  @Get('ready')
  async readinessProbe() {
    try {
      const readiness = await this.healthService.checkReadiness();
      if (readiness.status === 'ok') {
        return { status: 'ready' };
      } else {
        throw new HttpException(
          { status: 'not ready', details: readiness },
          HttpStatus.SERVICE_UNAVAILABLE,
        );
      }
    } catch (error) {
      throw new HttpException(
        { status: 'not ready', error: error.message },
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }
  }

  @Get('live')
  async livenessProbe() {
    try {
      const liveness = await this.healthService.checkLiveness();
      if (liveness.status === 'ok') {
        return { status: 'alive' };
      } else {
        throw new HttpException(
          { status: 'not alive', details: liveness },
          HttpStatus.SERVICE_UNAVAILABLE,
        );
      }
    } catch (error) {
      throw new HttpException(
        { status: 'not alive', error: error.message },
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }
  }

  // Dashboard data endpoint
  @Get('dashboard')
  async getDashboardData() {
    try {
      const [health, performance, alerts, systemInfo] = await Promise.all([
        this.monitoringService.getHealthStatus(),
        this.monitoringService.getPerformanceStats(),
        this.monitoringService.getAlerts(),
        this.monitoringService.getSystemInfo(),
      ]);

      return {
        success: true,
        data: {
          health,
          performance,
          alerts: {
            count: alerts.length,
            critical: alerts.filter(a => a.level === 'critical').length,
            warning: alerts.filter(a => a.level === 'warning').length,
            items: alerts.slice(0, 10), // Last 10 alerts
          },
          system: systemInfo,
          timestamp: new Date().toISOString(),
        },
      };
    } catch (error) {
      throw new HttpException(
        {
          success: false,
          message: 'Failed to get dashboard data',
          error: error.message,
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }
}