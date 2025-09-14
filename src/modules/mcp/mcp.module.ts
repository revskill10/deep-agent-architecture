import { Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { ConfigModule } from '@nestjs/config';
import { MCPClientService } from './mcp-client.service';
import { MCPGatewayService } from './mcp-gateway.service';
import { MCPController } from './mcp.controller';

@Module({
  imports: [
    ConfigModule,
    ScheduleModule.forRoot(),
  ],
  controllers: [MCPController],
  providers: [MCPClientService, MCPGatewayService],
  exports: [MCPClientService, MCPGatewayService],
})
export class MCPModule {}