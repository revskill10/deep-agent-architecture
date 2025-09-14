import { Processor, WorkerHost, OnWorkerEvent } from '@nestjs/bull';
import { Injectable, Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { MCPClientService } from '../../mcp/mcp-client.service';
import { MemoryService } from '../../memory/memory.service';

@Injectable()
@Processor('mcp-jobs')
export class MCPJobProcessor extends WorkerHost {
  private readonly logger = new Logger(MCPJobProcessor.name);

  constructor(
    private mcpClientService: MCPClientService,
    private memoryService: MemoryService,
  ) {
    super();
  }

  async process(job: Job<any>): Promise<any> {
    const { data } = job;
    this.logger.log(`Processing MCP job ${job.id}: ${data.serverName}:${data.toolName}`);

    try {
      await job.updateProgress(10);

      // Ensure server is connected
      const isConnected = await this.mcpClientService.isServerConnected(data.serverName);
      if (!isConnected) {
        await job.updateProgress(20);
        await this.mcpClientService.connectServer(data.serverName);
        await job.updateProgress(30);
      }

      // Get tool information
      const tool = await this.mcpClientService.getTool(data.serverName, data.toolName);
      if (!tool) {
        throw new Error(`Tool ${data.toolName} not found on server ${data.serverName}`);
      }

      await job.updateProgress(40);

      // Execute the tool
      const result = await this.mcpClientService.callTool(
        data.serverName,
        data.toolName,
        data.parameters,
      );

      await job.updateProgress(80);

      // Store execution result in memory if session exists
      if (data.sessionId) {
        await this.memoryService.storeShortTermMemory(data.sessionId, {
          type: 'mcp_execution',
          serverName: data.serverName,
          toolName: data.toolName,
          parameters: data.parameters,
          result: result,
          timestamp: new Date(),
          importance: this.calculateImportance(result),
        });
      }

      await job.updateProgress(100);

      this.logger.log(`MCP job ${job.id} completed successfully`);
      return result;

    } catch (error) {
      this.logger.error(`MCP job ${job.id} failed:`, error);
      throw error;
    }
  }

  async processBatchMCP(job: Job<any>): Promise<any> {
    const { data } = job;
    const { serverName, toolCalls, sequential = false } = data;

    this.logger.log(`Processing batch MCP job ${job.id} with ${toolCalls.length} tool calls`);

    const results = [];

    if (sequential) {
      // Execute tools sequentially
      for (let i = 0; i < toolCalls.length; i++) {
        const toolCall = toolCalls[i];

        try {
          const result = await this.mcpClientService.callTool(
            serverName,
            toolCall.toolName,
            toolCall.parameters,
          );

          results.push({
            toolName: toolCall.toolName,
            status: 'success',
            result: result,
          });

        } catch (error) {
          this.logger.error(`Batch tool call failed for ${toolCall.toolName}:`, error);
          results.push({
            toolName: toolCall.toolName,
            status: 'failed',
            error: error.message,
          });
        }

        // Update progress
        const progress = Math.round(((i + 1) / toolCalls.length) * 100);
        await job.updateProgress(progress);
      }
    } else {
      // Execute tools in parallel
      const promises = toolCalls.map(async (toolCall, index) => {
        try {
          const result = await this.mcpClientService.callTool(
            serverName,
            toolCall.toolName,
            toolCall.parameters,
          );

          return {
            toolName: toolCall.toolName,
            status: 'success',
            result: result,
          };

        } catch (error) {
          this.logger.error(`Parallel tool call failed for ${toolCall.toolName}:`, error);
          return {
            toolName: toolCall.toolName,
            status: 'failed',
            error: error.message,
          };
        }
      });

      results.push(...(await Promise.all(promises)));
      await job.updateProgress(100);
    }

    return {
      totalCalls: toolCalls.length,
      successfulCalls: results.filter(r => r.status === 'success').length,
      failedCalls: results.filter(r => r.status === 'failed').length,
      results: results,
    };
  }

  async processServerDiscovery(job: Job<any>): Promise<any> {
    const { data } = job;
    const { serverName, discoveryOptions = {} } = data;

    this.logger.log(`Processing server discovery job ${job.id} for ${serverName}`);

    try {
      await job.updateProgress(10);

      // Ensure server is connected
      const isConnected = await this.mcpClientService.isServerConnected(serverName);
      if (!isConnected) {
        await this.mcpClientService.connectServer(serverName);
      }

      await job.updateProgress(30);

      // Discover available tools
      const tools = await this.mcpClientService.discoverTools(serverName, discoveryOptions);

      await job.updateProgress(60);

      // Discover available resources
      const resources = await this.mcpClientService.discoverResources(serverName);

      await job.updateProgress(80);

      // Discover available prompts
      const prompts = await this.mcpClientService.discoverPrompts(serverName);

      await job.updateProgress(100);

      const discoveryResult = {
        serverName,
        tools: tools.length,
        resources: resources.length,
        prompts: prompts.length,
        discoveredAt: new Date(),
        toolsList: tools,
        resourcesList: resources,
        promptsList: prompts,
      };

      // Store discovery results in memory
      if (data.sessionId) {
        await this.memoryService.storeLongTermMemory({
          type: 'mcp_discovery',
          serverName: serverName,
          discoveryResult: discoveryResult,
          timestamp: new Date(),
          importance: 0.8, // High importance for server capabilities
        });
      }

      this.logger.log(`Server discovery completed for ${serverName}: ${tools.length} tools, ${resources.length} resources, ${prompts.length} prompts`);
      return discoveryResult;

    } catch (error) {
      this.logger.error(`Server discovery failed for ${serverName}:`, error);
      throw error;
    }
  }

  async processResourceAccess(job: Job<any>): Promise<any> {
    const { data } = job;
    const { serverName, resourceUri, parameters = {} } = data;

    this.logger.log(`Processing resource access job ${job.id} for ${serverName}:${resourceUri}`);

    try {
      await job.updateProgress(20);

      // Ensure server is connected
      const isConnected = await this.mcpClientService.isServerConnected(serverName);
      if (!isConnected) {
        await this.mcpClientService.connectServer(serverName);
      }

      await job.updateProgress(40);

      // Read resource
      const resource = await this.mcpClientService.readResource(serverName, resourceUri, parameters);

      await job.updateProgress(80);

      // Store resource access in memory
      if (data.sessionId) {
        await this.memoryService.storeShortTermMemory(data.sessionId, {
          type: 'mcp_resource_access',
          serverName: serverName,
          resourceUri: resourceUri,
          resource: resource,
          timestamp: new Date(),
          importance: 0.6,
        });
      }

      await job.updateProgress(100);

      return resource;

    } catch (error) {
      this.logger.error(`Resource access failed for ${serverName}:${resourceUri}:`, error);
      throw error;
    }
  }

  private calculateImportance(result: any): number {
    let importance = 0.4; // default medium importance for MCP executions

    if (result.success && result.success === true) {
      importance += 0.2;
    }

    if (result.data && typeof result.data === 'object' && Object.keys(result.data).length > 5) {
      importance += 0.2; // Complex results are more important
    }

    if (result.metadata && result.metadata.confidence > 0.8) {
      importance += 0.2;
    }

    return Math.min(1.0, importance);
  }

  @OnWorkerEvent('completed')
  onCompleted(job: Job<any>) {
    this.logger.log(`MCP job ${job.id} completed successfully`);
  }

  @OnWorkerEvent('failed')
  onFailed(job: Job<any>, err: Error) {
    this.logger.error(`MCP job ${job.id} failed with error: ${err.message}`);
  }

  @OnWorkerEvent('active')
  onActive(job: Job<any>) {
    this.logger.debug(`MCP job ${job.id} is now active`);
  }
}