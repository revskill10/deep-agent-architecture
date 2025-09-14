import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron, CronExpression } from '@nestjs/schedule';
import { HTTPTransport } from './transports/http.transport';
import { StdioTransport } from './transports/stdio.transport';
import { SSETransport } from './transports/sse.transport';
import { BaseTransport } from './transports/base.transport';
import {
  MCPServer,
  MCPClientConfig,
  MCPRequest,
  MCPResponse,
  MCPNotification,
  ToolCallRequest,
  ToolCallResult,
  ResourceRequest,
  ResourceResponse,
  PromptRequest,
  PromptResponse,
  TransportConfig,
} from '../../shared/interfaces/mcp.interface';

@Injectable()
export class MCPClientService {
  private readonly logger = new Logger(MCPClientService.name);
  private servers = new Map<string, MCPServer>();
  private transports = new Map<string, BaseTransport>();
  private requestCounter = 0;

  constructor(private configService: ConfigService) {}

  async registerServer(config: MCPClientConfig): Promise<string> {
    try {
      const serverId = `mcp_${config.serverName}_${Date.now()}`;
      const transport = this.createTransport(config.transport);

      const server: MCPServer = {
        name: config.serverName,
        transport: config.transport,
        status: 'disconnected',
        capabilities: [],
        tools: [],
      };

      this.servers.set(serverId, server);
      this.transports.set(serverId, transport);

      // Setup transport event handlers
      transport.on('connected', () => this.handleServerConnected(serverId));
      transport.on('disconnected', () => this.handleServerDisconnected(serverId));
      transport.on('error', (error) => this.handleServerError(serverId, error));
      transport.on('notification', (notification) => this.handleNotification(serverId, notification));

      // Attempt initial connection
      try {
        await transport.connect();
      } catch (error) {
        this.logger.warn(`Initial connection to ${config.serverName} failed: ${error.message}`);
      }

      this.logger.log(`Registered MCP server: ${config.serverName} (${serverId})`);
      return serverId;
    } catch (error) {
      this.logger.error(`Failed to register MCP server ${config.serverName}`, error);
      throw error;
    }
  }

  async unregisterServer(serverId: string): Promise<void> {
    const transport = this.transports.get(serverId);
    if (transport) {
      await transport.disconnect();
      this.transports.delete(serverId);
    }
    this.servers.delete(serverId);
    this.logger.log(`Unregistered MCP server: ${serverId}`);
  }

  private createTransport(config: TransportConfig): BaseTransport {
    switch (config.type) {
      case 'http':
        return new HTTPTransport(config as any);
      case 'stdio':
        return new StdioTransport(config as any);
      case 'sse':
        return new SSETransport(config as any);
      default:
        throw new Error(`Unsupported transport type: ${config.type}`);
    }
  }

  private async handleServerConnected(serverId: string): Promise<void> {
    const server = this.servers.get(serverId);
    if (!server) return;

    server.status = 'connected';
    server.lastHeartbeat = Date.now();

    try {
      // Discover server capabilities
      await this.discoverServerCapabilities(serverId);
      this.logger.log(`MCP server ${server.name} connected and capabilities discovered`);
    } catch (error) {
      this.logger.error(`Failed to discover capabilities for ${server.name}`, error);
      server.status = 'error';
    }
  }

  private handleServerDisconnected(serverId: string): void {
    const server = this.servers.get(serverId);
    if (server) {
      server.status = 'disconnected';
      this.logger.log(`MCP server ${server.name} disconnected`);
    }
  }

  private handleServerError(serverId: string, error: Error): void {
    const server = this.servers.get(serverId);
    if (server) {
      server.status = 'error';
      this.logger.error(`MCP server ${server.name} error: ${error.message}`);
    }
  }

  private handleNotification(serverId: string, notification: MCPNotification): void {
    this.logger.debug(`Notification from ${serverId}: ${notification.method}`);
    // Handle different notification types
    switch (notification.method) {
      case 'notifications/tools/list_changed':
        this.handleToolsListChanged(serverId);
        break;
      case 'notifications/resources/list_changed':
        this.handleResourcesListChanged(serverId);
        break;
      default:
        this.logger.debug(`Unhandled notification: ${notification.method}`);
    }
  }

  private async discoverServerCapabilities(serverId: string): Promise<void> {
    const server = this.servers.get(serverId);
    if (!server) return;

    try {
      // Get server info
      const infoResponse = await this.sendRequest(serverId, {
        method: 'initialize',
        params: {
          protocolVersion: '2024-11-05',
          capabilities: {},
          clientInfo: {
            name: 'deep-agent-architecture',
            version: '1.0.0',
          },
        },
      });

      if (infoResponse.result) {
        server.capabilities = infoResponse.result.capabilities || [];
        server.version = infoResponse.result.serverInfo?.version;
        server.description = infoResponse.result.serverInfo?.name;
      }

      // Discover tools
      if (server.capabilities.some((cap: any) => cap.type === 'tools')) {
        await this.discoverTools(serverId);
      }

      // Discover resources
      if (server.capabilities.some((cap: any) => cap.type === 'resources')) {
        await this.discoverResources(serverId);
      }

      // Discover prompts
      if (server.capabilities.some((cap: any) => cap.type === 'prompts')) {
        await this.discoverPrompts(serverId);
      }

    } catch (error) {
      this.logger.error(`Failed to discover capabilities for ${server.name}`, error);
      throw error;
    }
  }

  private async discoverTools(serverId: string): Promise<void> {
    try {
      const response = await this.sendRequest(serverId, { method: 'tools/list' });
      const server = this.servers.get(serverId);
      if (server && response.result) {
        server.tools = response.result.tools || [];
        this.logger.log(`Discovered ${server.tools.length} tools from ${server.name}`);
      }
    } catch (error) {
      this.logger.error(`Failed to discover tools for ${serverId}`, error);
    }
  }

  private async discoverResources(serverId: string): Promise<void> {
    try {
      const response = await this.sendRequest(serverId, { method: 'resources/list' });
      const server = this.servers.get(serverId);
      if (server && response.result) {
        server.resources = response.result.resources || [];
        this.logger.log(`Discovered ${server.resources!.length} resources from ${server.name}`);
      }
    } catch (error) {
      this.logger.error(`Failed to discover resources for ${serverId}`, error);
    }
  }

  private async discoverPrompts(serverId: string): Promise<void> {
    try {
      const response = await this.sendRequest(serverId, { method: 'prompts/list' });
      const server = this.servers.get(serverId);
      if (server && response.result) {
        server.prompts = response.result.prompts || [];
        this.logger.log(`Discovered ${server.prompts!.length} prompts from ${server.name}`);
      }
    } catch (error) {
      this.logger.error(`Failed to discover prompts for ${serverId}`, error);
    }
  }

  private async handleToolsListChanged(serverId: string): Promise<void> {
    await this.discoverTools(serverId);
  }

  private async handleResourcesListChanged(serverId: string): Promise<void> {
    await this.discoverResources(serverId);
  }

  async callTool(serverId: string, toolName: string, args: Record<string, any>): Promise<ToolCallResult> {
    try {
      const response = await this.sendRequest(serverId, {
        method: 'tools/call',
        params: {
          name: toolName,
          arguments: args,
        },
      });

      if (response.error) {
        return {
          content: [{ type: 'text', text: `Error: ${response.error.message}` }],
          isError: true,
        };
      }

      return response.result || { content: [] };
    } catch (error) {
      this.logger.error(`Tool call failed: ${toolName}`, error);
      return {
        content: [{ type: 'text', text: `Tool execution failed: ${error.message}` }],
        isError: true,
      };
    }
  }

  async getResource(serverId: string, uri: string): Promise<ResourceResponse> {
    try {
      const response = await this.sendRequest(serverId, {
        method: 'resources/read',
        params: { uri },
      });

      return response.result || { contents: [] };
    } catch (error) {
      this.logger.error(`Resource read failed: ${uri}`, error);
      throw error;
    }
  }

  async getPrompt(serverId: string, promptName: string, args?: Record<string, any>): Promise<PromptResponse> {
    try {
      const response = await this.sendRequest(serverId, {
        method: 'prompts/get',
        params: {
          name: promptName,
          arguments: args,
        },
      });

      return response.result || { messages: [] };
    } catch (error) {
      this.logger.error(`Prompt get failed: ${promptName}`, error);
      throw error;
    }
  }

  private async sendRequest(serverId: string, params: Omit<MCPRequest, 'jsonrpc' | 'id'>): Promise<MCPResponse> {
    const transport = this.transports.get(serverId);
    if (!transport) {
      throw new Error(`Transport not found for server ${serverId}`);
    }

    const request: MCPRequest = {
      jsonrpc: '2.0',
      id: ++this.requestCounter,
      ...params,
    };

    return await transport.send(request);
  }

  // Server management methods
  getServer(serverId: string): MCPServer | null {
    return this.servers.get(serverId) || null;
  }

  getAllServers(): MCPServer[] {
    return Array.from(this.servers.values());
  }

  getServersByStatus(status: string): MCPServer[] {
    return this.getAllServers().filter(server => server.status === status);
  }

  getToolsByServer(serverId: string): any[] {
    const server = this.servers.get(serverId);
    return server?.tools || [];
  }

  getAllTools(): { serverId: string; serverName: string; tool: any }[] {
    const allTools: { serverId: string; serverName: string; tool: any }[] = [];

    for (const [serverId, server] of this.servers) {
      for (const tool of server.tools) {
        allTools.push({
          serverId,
          serverName: server.name,
          tool,
        });
      }
    }

    return allTools;
  }

  // Health monitoring
  @Cron(CronExpression.EVERY_30_SECONDS)
  async healthCheck(): Promise<void> {
    for (const [serverId, server] of this.servers) {
      if (server.status === 'connected') {
        try {
          await this.sendRequest(serverId, { method: 'ping' });
          server.lastHeartbeat = Date.now();
        } catch (error) {
          this.logger.warn(`Health check failed for ${server.name}`);
          server.status = 'error';
        }
      }
    }
  }

  async reconnectServer(serverId: string): Promise<void> {
    const transport = this.transports.get(serverId);
    if (transport) {
      await transport.disconnect();
      await transport.connect();
    }
  }

  // Statistics and monitoring
  getStats(): any {
    const servers = this.getAllServers();
    const stats = {
      totalServers: servers.length,
      connectedServers: servers.filter(s => s.status === 'connected').length,
      disconnectedServers: servers.filter(s => s.status === 'disconnected').length,
      errorServers: servers.filter(s => s.status === 'error').length,
      totalTools: 0,
      totalResources: 0,
      totalPrompts: 0,
    };

    for (const server of servers) {
      stats.totalTools += server.tools.length;
      stats.totalResources += (server.resources || []).length;
      stats.totalPrompts += (server.prompts || []).length;
    }

    return stats;
  }

  // Runtime management support
  async testTool(serverId: string, toolName: string, testData: any): Promise<any> {
    this.logger.log(`Testing MCP tool: ${serverId}:${toolName}`);

    try {
      // Ensure server is connected
      if (!this.isServerConnected(serverId)) {
        await this.connectServer(serverId);
      }

      // Get tool information to validate test data
      const tools = await this.discoverTools(serverId);
      const tool = tools.find(t => t.name === toolName);

      if (!tool) {
        throw new Error(`Tool ${toolName} not found on server ${serverId}`);
      }

      // Execute the tool with test data
      const result = await this.callTool(serverId, toolName, testData);

      return {
        serverId,
        toolName,
        testData,
        result,
        success: !result.isError,
      };
    } catch (error) {
      this.logger.error(`MCP tool test failed for ${serverId}:${toolName}:`, error);
      return {
        serverId,
        toolName,
        testData,
        error: error.message,
        success: false,
      };
    }
  }
}