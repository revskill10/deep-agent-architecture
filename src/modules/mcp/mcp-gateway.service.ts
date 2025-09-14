import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MCPClientService } from './mcp-client.service';
import {
  MCPGatewayConfig,
  MCPClientConfig,
  ToolCallRequest,
  ToolCallResult,
  ResourceRequest,
  PromptRequest,
} from '../../shared/interfaces/mcp.interface';

@Injectable()
export class MCPGatewayService {
  private readonly logger = new Logger(MCPGatewayService.name);
  private config: MCPGatewayConfig;
  private registeredServers = new Map<string, string>(); // endpoint -> serverId

  constructor(
    private configService: ConfigService,
    private mcpClient: MCPClientService,
  ) {
    this.config = {
      port: this.configService.get<number>('MCP_GATEWAY_PORT') || 3001,
      host: this.configService.get<string>('MCP_GATEWAY_HOST') || 'localhost',
      cors: this.configService.get<boolean>('MCP_GATEWAY_CORS') || true,
      auth: this.configService.get('MCP_GATEWAY_AUTH') ? {
        enabled: true,
        secret: this.configService.get<string>('MCP_GATEWAY_SECRET') || 'default-secret',
      } : undefined,
      rateLimit: this.configService.get('MCP_GATEWAY_RATE_LIMIT') ? {
        enabled: true,
        windowMs: this.configService.get<number>('MCP_GATEWAY_RATE_LIMIT_WINDOW_MS') || 60000,
        maxRequests: this.configService.get<number>('MCP_GATEWAY_RATE_LIMIT_MAX_REQUESTS') || 100,
      } : undefined,
    };
  }

  // Server management
  async registerServer(endpoint: string, config: MCPClientConfig): Promise<string> {
    try {
      const serverId = await this.mcpClient.registerServer(config);
      this.registeredServers.set(endpoint, serverId);
      this.logger.log(`Registered MCP server at endpoint: ${endpoint}`);
      return serverId;
    } catch (error) {
      this.logger.error(`Failed to register server at ${endpoint}`, error);
      throw error;
    }
  }

  async unregisterServer(endpoint: string): Promise<void> {
    const serverId = this.registeredServers.get(endpoint);
    if (serverId) {
      await this.mcpClient.unregisterServer(serverId);
      this.registeredServers.delete(endpoint);
      this.logger.log(`Unregistered MCP server at endpoint: ${endpoint}`);
    }
  }

  // Tool execution endpoints
  async executeTool(endpoint: string, toolRequest: ToolCallRequest): Promise<ToolCallResult> {
    const serverId = this.registeredServers.get(endpoint);
    if (!serverId) {
      throw new Error(`No server registered for endpoint: ${endpoint}`);
    }

    return await this.mcpClient.callTool(serverId, toolRequest.name, toolRequest.arguments);
  }

  async listTools(endpoint?: string): Promise<any[]> {
    if (endpoint) {
      const serverId = this.registeredServers.get(endpoint);
      if (!serverId) {
        throw new Error(`No server registered for endpoint: ${endpoint}`);
      }
      return this.mcpClient.getToolsByServer(serverId);
    }

    return this.mcpClient.getAllTools();
  }

  // Resource endpoints
  async getResource(endpoint: string, resourceRequest: ResourceRequest): Promise<any> {
    const serverId = this.registeredServers.get(endpoint);
    if (!serverId) {
      throw new Error(`No server registered for endpoint: ${endpoint}`);
    }

    return await this.mcpClient.getResource(serverId, resourceRequest.uri);
  }

  async listResources(endpoint?: string): Promise<any[]> {
    if (endpoint) {
      const serverId = this.registeredServers.get(endpoint);
      if (!serverId) {
        throw new Error(`No server registered for endpoint: ${endpoint}`);
      }
      const server = this.mcpClient.getServer(serverId);
      return server?.resources || [];
    }

    const allResources: any[] = [];
    for (const server of this.mcpClient.getAllServers()) {
      if (server.resources) {
        allResources.push(...server.resources.map(resource => ({
          serverName: server.name,
          ...resource,
        })));
      }
    }
    return allResources;
  }

  // Prompt endpoints
  async getPrompt(endpoint: string, promptRequest: PromptRequest): Promise<any> {
    const serverId = this.registeredServers.get(endpoint);
    if (!serverId) {
      throw new Error(`No server registered for endpoint: ${endpoint}`);
    }

    return await this.mcpClient.getPrompt(serverId, promptRequest.name, promptRequest.arguments);
  }

  async listPrompts(endpoint?: string): Promise<any[]> {
    if (endpoint) {
      const serverId = this.registeredServers.get(endpoint);
      if (!serverId) {
        throw new Error(`No server registered for endpoint: ${endpoint}`);
      }
      const server = this.mcpClient.getServer(serverId);
      return server?.prompts || [];
    }

    const allPrompts: any[] = [];
    for (const server of this.mcpClient.getAllServers()) {
      if (server.prompts) {
        allPrompts.push(...server.prompts.map(prompt => ({
          serverName: server.name,
          ...prompt,
        })));
      }
    }
    return allPrompts;
  }

  // Server management endpoints
  async getServers(): Promise<any[]> {
    return this.mcpClient.getAllServers().map(server => ({
      id: Array.from(this.registeredServers.entries())
        .find(([, serverId]) => serverId === server.name)?.[0] || 'unknown',
      ...server,
    }));
  }

  async getServer(endpoint: string): Promise<any> {
    const serverId = this.registeredServers.get(endpoint);
    if (!serverId) {
      throw new Error(`No server registered for endpoint: ${endpoint}`);
    }

    return this.mcpClient.getServer(serverId);
  }

  async reconnectServer(endpoint: string): Promise<void> {
    const serverId = this.registeredServers.get(endpoint);
    if (!serverId) {
      throw new Error(`No server registered for endpoint: ${endpoint}`);
    }

    await this.mcpClient.reconnectServer(serverId);
  }

  // Health and monitoring
  async healthCheck(): Promise<any> {
    const stats = this.mcpClient.getStats();
    return {
      status: 'ok',
      timestamp: new Date().toISOString(),
      config: this.config,
      stats,
      endpoints: Array.from(this.registeredServers.keys()),
    };
  }

  // Discovery endpoints
  async discoverServices(): Promise<any> {
    // This would implement service discovery mechanisms
    // For now, return registered servers
    const servers = await this.getServers();
    return {
      services: servers,
      totalServices: servers.length,
      discoveryMethod: 'static',
    };
  }

  // Batch operations
  async executeBatch(endpoint: string, toolRequests: ToolCallRequest[]): Promise<ToolCallResult[]> {
    const results: ToolCallResult[] = [];

    for (const request of toolRequests) {
      try {
        const result = await this.executeTool(endpoint, request);
        results.push(result);
      } catch (error) {
        results.push({
          content: [{ type: 'text', text: `Batch execution error: ${error.message}` }],
          isError: true,
        });
      }
    }

    return results;
  }

  // Configuration management
  getConfig(): MCPGatewayConfig {
    return this.config;
  }

  updateConfig(newConfig: Partial<MCPGatewayConfig>): void {
    this.config = { ...this.config, ...newConfig };
    this.logger.log('MCP Gateway configuration updated');
  }

  // Cleanup
  async cleanup(): Promise<void> {
    for (const endpoint of this.registeredServers.keys()) {
      await this.unregisterServer(endpoint);
    }
    this.logger.log('MCP Gateway cleanup completed');
  }
}