import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  Query,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { MCPGatewayService } from './mcp-gateway.service';
import {
  ToolCallRequest,
  ResourceRequest,
  PromptRequest,
  MCPClientConfig,
} from '../../shared/interfaces/mcp.interface';

@Controller('mcp')
export class MCPController {
  constructor(private readonly gateway: MCPGatewayService) {}

  // Health check
  @Get('health')
  async healthCheck() {
    return await this.gateway.healthCheck();
  }

  // Server management
  @Get('servers')
  async getServers() {
    return await this.gateway.getServers();
  }

  @Get('servers/:endpoint')
  async getServer(@Param('endpoint') endpoint: string) {
    try {
      return await this.gateway.getServer(endpoint);
    } catch (error) {
      throw new HttpException(error.message, HttpStatus.NOT_FOUND);
    }
  }

  @Post('servers')
  async registerServer(@Body() config: MCPClientConfig & { endpoint: string }) {
    try {
      const { endpoint, ...clientConfig } = config;
      const serverId = await this.gateway.registerServer(endpoint, clientConfig);
      return { serverId, endpoint };
    } catch (error) {
      throw new HttpException(error.message, HttpStatus.BAD_REQUEST);
    }
  }

  @Delete('servers/:endpoint')
  async unregisterServer(@Param('endpoint') endpoint: string) {
    try {
      await this.gateway.unregisterServer(endpoint);
      return { message: 'Server unregistered successfully' };
    } catch (error) {
      throw new HttpException(error.message, HttpStatus.BAD_REQUEST);
    }
  }

  @Post('servers/:endpoint/reconnect')
  async reconnectServer(@Param('endpoint') endpoint: string) {
    try {
      await this.gateway.reconnectServer(endpoint);
      return { message: 'Server reconnection initiated' };
    } catch (error) {
      throw new HttpException(error.message, HttpStatus.BAD_REQUEST);
    }
  }

  // Tool operations
  @Get('tools')
  async listAllTools(@Query('endpoint') endpoint?: string) {
    return await this.gateway.listTools(endpoint);
  }

  @Get('servers/:endpoint/tools')
  async listServerTools(@Param('endpoint') endpoint: string) {
    return await this.gateway.listTools(endpoint);
  }

  @Post('servers/:endpoint/tools/execute')
  async executeTool(
    @Param('endpoint') endpoint: string,
    @Body() toolRequest: ToolCallRequest,
  ) {
    try {
      return await this.gateway.executeTool(endpoint, toolRequest);
    } catch (error) {
      throw new HttpException(error.message, HttpStatus.BAD_REQUEST);
    }
  }

  @Post('servers/:endpoint/tools/execute-batch')
  async executeBatchTools(
    @Param('endpoint') endpoint: string,
    @Body() toolRequests: ToolCallRequest[],
  ) {
    try {
      return await this.gateway.executeBatch(endpoint, toolRequests);
    } catch (error) {
      throw new HttpException(error.message, HttpStatus.BAD_REQUEST);
    }
  }

  // Resource operations
  @Get('resources')
  async listAllResources(@Query('endpoint') endpoint?: string) {
    return await this.gateway.listResources(endpoint);
  }

  @Get('servers/:endpoint/resources')
  async listServerResources(@Param('endpoint') endpoint: string) {
    return await this.gateway.listResources(endpoint);
  }

  @Post('servers/:endpoint/resources/read')
  async getResource(
    @Param('endpoint') endpoint: string,
    @Body() resourceRequest: ResourceRequest,
  ) {
    try {
      return await this.gateway.getResource(endpoint, resourceRequest);
    } catch (error) {
      throw new HttpException(error.message, HttpStatus.BAD_REQUEST);
    }
  }

  // Prompt operations
  @Get('prompts')
  async listAllPrompts(@Query('endpoint') endpoint?: string) {
    return await this.gateway.listPrompts(endpoint);
  }

  @Get('servers/:endpoint/prompts')
  async listServerPrompts(@Param('endpoint') endpoint: string) {
    return await this.gateway.listPrompts(endpoint);
  }

  @Post('servers/:endpoint/prompts/get')
  async getPrompt(
    @Param('endpoint') endpoint: string,
    @Body() promptRequest: PromptRequest,
  ) {
    try {
      return await this.gateway.getPrompt(endpoint, promptRequest);
    } catch (error) {
      throw new HttpException(error.message, HttpStatus.BAD_REQUEST);
    }
  }

  // Discovery
  @Get('discovery')
  async discoverServices() {
    return await this.gateway.discoverServices();
  }

  // Configuration
  @Get('config')
  getConfig() {
    return this.gateway.getConfig();
  }

  @Put('config')
  updateConfig(@Body() newConfig: any) {
    try {
      this.gateway.updateConfig(newConfig);
      return { message: 'Configuration updated successfully' };
    } catch (error) {
      throw new HttpException(error.message, HttpStatus.BAD_REQUEST);
    }
  }
}