import { Injectable, Logger } from '@nestjs/common';
import { RedisService } from '../redis/redis.service';
import { MultiAgentService } from '../multi-agent/multi-agent.service';
import { MCPClientService } from '../mcp/mcp-client.service';
import { ToolOrchestratorService } from '../tool-orchestration/tool-orchestrator.service';
import { MemoryService } from '../memory/memory.service';

export interface RuntimeAgent {
  id: string;
  name: string;
  type: string;
  description: string;
  capabilities: string[];
  config: Record<string, any>;
  status: 'active' | 'inactive' | 'error';
  createdAt: Date;
  updatedAt: Date;
  lastUsed?: Date;
  usageCount: number;
  performance: {
    successRate: number;
    averageResponseTime: number;
    totalRequests: number;
  };
}

export interface RuntimeMCPServer {
  name: string;
  transport: 'http' | 'stdio' | 'sse';
  endpoint?: string;
  config: Record<string, any>;
  status: 'connected' | 'disconnected' | 'error';
  tools: RuntimeMCPTool[];
  resources: any[];
  prompts: any[];
  lastConnected?: Date;
  connectionAttempts: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface RuntimeMCPTool {
  name: string;
  description: string;
  inputSchema: any;
  status: 'available' | 'unavailable' | 'error';
  lastUsed?: Date;
  usageCount: number;
}

export interface RuntimeTool {
  id: string;
  name: string;
  category: string;
  description: string;
  config: Record<string, any>;
  status: 'active' | 'inactive' | 'error';
  type: 'built-in' | 'custom' | 'mcp';
  createdAt: Date;
  updatedAt: Date;
  lastUsed?: Date;
  usageCount: number;
  performance: {
    successRate: number;
    averageExecutionTime: number;
    totalExecutions: number;
  };
}

@Injectable()
export class RuntimeManagementService {
  private readonly logger = new Logger(RuntimeManagementService.name);

  // In-memory registries for runtime management
  private agents: Map<string, RuntimeAgent> = new Map();
  private mcpServers: Map<string, RuntimeMCPServer> = new Map();
  private tools: Map<string, RuntimeTool> = new Map();

  constructor(
    private redisService: RedisService,
    private multiAgentService: MultiAgentService,
    private mcpClientService: MCPClientService,
    private toolOrchestrator: ToolOrchestratorService,
    private memoryService: MemoryService,
  ) {
    this.initializeDefaultRegistries();
  }

  private async initializeDefaultRegistries() {
    // Initialize with default agents
    const defaultAgents: RuntimeAgent[] = [
      {
        id: 'planner',
        name: 'Task Planner',
        type: 'planner',
        description: 'Plans and orchestrates complex multi-step tasks',
        capabilities: ['planning', 'task_decomposition', 'workflow_creation'],
        config: { maxSteps: 10, complexityThreshold: 'medium' },
        status: 'active',
        createdAt: new Date(),
        updatedAt: new Date(),
        usageCount: 0,
        performance: { successRate: 0, averageResponseTime: 0, totalRequests: 0 },
      },
      {
        id: 'researcher',
        name: 'Research Agent',
        type: 'researcher',
        description: 'Conducts research and information gathering',
        capabilities: ['research', 'data_collection', 'analysis'],
        config: { sources: ['web', 'database'], maxResults: 5 },
        status: 'active',
        createdAt: new Date(),
        updatedAt: new Date(),
        usageCount: 0,
        performance: { successRate: 0, averageResponseTime: 0, totalRequests: 0 },
      },
      {
        id: 'coder',
        name: 'Code Agent',
        type: 'coder',
        description: 'Handles code generation and analysis',
        capabilities: ['code_generation', 'code_review', 'debugging'],
        config: { languages: ['typescript', 'python', 'javascript'] },
        status: 'active',
        createdAt: new Date(),
        updatedAt: new Date(),
        usageCount: 0,
        performance: { successRate: 0, averageResponseTime: 0, totalRequests: 0 },
      },
      {
        id: 'reviewer',
        name: 'Review Agent',
        type: 'reviewer',
        description: 'Reviews and validates outputs',
        capabilities: ['validation', 'quality_assurance', 'feedback'],
        config: { validationRules: ['accuracy', 'completeness'] },
        status: 'active',
        createdAt: new Date(),
        updatedAt: new Date(),
        usageCount: 0,
        performance: { successRate: 0, averageResponseTime: 0, totalRequests: 0 },
      },
      {
        id: 'validator',
        name: 'Validation Agent',
        type: 'validator',
        description: 'Validates results and ensures quality',
        capabilities: ['validation', 'verification', 'quality_check'],
        config: { strictness: 'medium' },
        status: 'active',
        createdAt: new Date(),
        updatedAt: new Date(),
        usageCount: 0,
        performance: { successRate: 0, averageResponseTime: 0, totalRequests: 0 },
      },
    ];

    for (const agent of defaultAgents) {
      this.agents.set(agent.id, agent);
      await this.persistAgent(agent);
    }

    // Initialize with default MCP servers
    const defaultMCPServers: RuntimeMCPServer[] = [
      {
        name: 'filesystem',
        transport: 'stdio',
        config: {
          args: ['-y', '@modelcontextprotocol/server-filesystem', '/tmp'],
        },
        status: 'disconnected',
        tools: [],
        resources: [],
        prompts: [],
        connectionAttempts: 0,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      {
        name: 'git',
        transport: 'stdio',
        config: {
          args: ['-y', '@modelcontextprotocol/server-git', '--repository', '/tmp/repo'],
        },
        status: 'disconnected',
        tools: [],
        resources: [],
        prompts: [],
        connectionAttempts: 0,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ];

    for (const server of defaultMCPServers) {
      this.mcpServers.set(server.name, server);
      await this.persistMCPServer(server);
    }
  }

  // ===== AGENT MANAGEMENT =====

  async registerAgent(agentConfig: Partial<RuntimeAgent>): Promise<RuntimeAgent> {
    const agent: RuntimeAgent = {
      id: agentConfig.id || `agent_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      name: agentConfig.name || 'Unnamed Agent',
      type: agentConfig.type || 'custom',
      description: agentConfig.description || '',
      capabilities: agentConfig.capabilities || [],
      config: agentConfig.config || {},
      status: 'active',
      createdAt: new Date(),
      updatedAt: new Date(),
      usageCount: 0,
      performance: {
        successRate: 0,
        averageResponseTime: 0,
        totalRequests: 0,
      },
      ...agentConfig,
    };

    this.agents.set(agent.id, agent);
    await this.persistAgent(agent);

    this.logger.log(`Agent registered: ${agent.name} (${agent.id})`);
    return agent;
  }

  async listAgents(type?: string, status?: string): Promise<RuntimeAgent[]> {
    let agents = Array.from(this.agents.values());

    if (type) {
      agents = agents.filter(agent => agent.type === type);
    }

    if (status) {
      agents = agents.filter(agent => agent.status === status);
    }

    return agents.sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
  }

  async getAgent(agentId: string): Promise<RuntimeAgent | null> {
    return this.agents.get(agentId) || null;
  }

  async updateAgent(agentId: string, updates: Partial<RuntimeAgent>): Promise<RuntimeAgent | null> {
    const agent = this.agents.get(agentId);
    if (!agent) {
      return null;
    }

    const updatedAgent: RuntimeAgent = {
      ...agent,
      ...updates,
      updatedAt: new Date(),
    };

    this.agents.set(agentId, updatedAgent);
    await this.persistAgent(updatedAgent);

    this.logger.log(`Agent updated: ${agentId}`);
    return updatedAgent;
  }

  async updateAgentStatus(agentId: string, status: string): Promise<RuntimeAgent | null> {
    return this.updateAgent(agentId, { status: status as any });
  }

  async unregisterAgent(agentId: string): Promise<boolean> {
    const agent = this.agents.get(agentId);
    if (!agent) {
      return false;
    }

    this.agents.delete(agentId);
    await this.redisService.del(`agent:${agentId}`);

    this.logger.log(`Agent unregistered: ${agentId}`);
    return true;
  }

  async testAgent(agentId: string, testData: any): Promise<any> {
    const agent = this.agents.get(agentId);
    if (!agent) {
      throw new Error(`Agent ${agentId} not found`);
    }

    const startTime = Date.now();

    try {
      // Test the agent with sample data
      const result = await this.multiAgentService.testAgent(agent.type, testData);
      const executionTime = Date.now() - startTime;

      // Update agent performance metrics
      await this.updateAgentPerformance(agentId, true, executionTime);

      return {
        agentId,
        success: true,
        result,
        executionTime,
        timestamp: new Date(),
      };
    } catch (error) {
      const executionTime = Date.now() - startTime;
      await this.updateAgentPerformance(agentId, false, executionTime);

      return {
        agentId,
        success: false,
        error: error.message,
        executionTime,
        timestamp: new Date(),
      };
    }
  }

  // ===== MCP SERVER MANAGEMENT =====

  async registerMCPServer(serverConfig: Partial<RuntimeMCPServer>): Promise<RuntimeMCPServer> {
    const server: RuntimeMCPServer = {
      name: serverConfig.name || `server_${Date.now()}`,
      transport: serverConfig.transport || 'stdio',
      endpoint: serverConfig.endpoint,
      config: serverConfig.config || {},
      status: 'disconnected',
      tools: [],
      resources: [],
      prompts: [],
      connectionAttempts: 0,
      createdAt: new Date(),
      updatedAt: new Date(),
      ...serverConfig,
    };

    this.mcpServers.set(server.name, server);
    await this.persistMCPServer(server);

    this.logger.log(`MCP server registered: ${server.name}`);
    return server;
  }

  async listMCPServers(status?: string): Promise<RuntimeMCPServer[]> {
    let servers = Array.from(this.mcpServers.values());

    if (status) {
      servers = servers.filter(server => server.status === status);
    }

    return servers.sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
  }

  async getMCPServer(serverName: string): Promise<RuntimeMCPServer | null> {
    return this.mcpServers.get(serverName) || null;
  }

  async updateMCPServer(serverName: string, updates: Partial<RuntimeMCPServer>): Promise<RuntimeMCPServer | null> {
    const server = this.mcpServers.get(serverName);
    if (!server) {
      return null;
    }

    const updatedServer: RuntimeMCPServer = {
      ...server,
      ...updates,
      updatedAt: new Date(),
    };

    this.mcpServers.set(serverName, updatedServer);
    await this.persistMCPServer(updatedServer);

    this.logger.log(`MCP server updated: ${serverName}`);
    return updatedServer;
  }

  async connectMCPServer(serverName: string): Promise<RuntimeMCPServer | null> {
    const server = this.mcpServers.get(serverName);
    if (!server) {
      return null;
    }

    try {
      await this.mcpClientService.connectServer(serverName);
      const updatedServer = await this.updateMCPServer(serverName, {
        status: 'connected',
        lastConnected: new Date(),
        connectionAttempts: server.connectionAttempts + 1,
      });

      // Discover tools after connection
      await this.discoverMCPServerTools(serverName);

      this.logger.log(`MCP server connected: ${serverName}`);
      return updatedServer;
    } catch (error) {
      await this.updateMCPServer(serverName, {
        status: 'error',
        connectionAttempts: server.connectionAttempts + 1,
      });
      throw error;
    }
  }

  async disconnectMCPServer(serverName: string): Promise<RuntimeMCPServer | null> {
    const server = this.mcpServers.get(serverName);
    if (!server) {
      return null;
    }

    try {
      await this.mcpClientService.disconnectServer(serverName);
      const updatedServer = await this.updateMCPServer(serverName, {
        status: 'disconnected',
      });

      this.logger.log(`MCP server disconnected: ${serverName}`);
      return updatedServer;
    } catch (error) {
      this.logger.error(`Failed to disconnect MCP server ${serverName}:`, error);
      return server;
    }
  }

  async unregisterMCPServer(serverName: string): Promise<boolean> {
    const server = this.mcpServers.get(serverName);
    if (!server) {
      return false;
    }

    // Disconnect first if connected
    if (server.status === 'connected') {
      await this.disconnectMCPServer(serverName);
    }

    this.mcpServers.delete(serverName);
    await this.redisService.del(`mcp_server:${serverName}`);

    this.logger.log(`MCP server unregistered: ${serverName}`);
    return true;
  }

  async getMCPServerTools(serverName: string): Promise<RuntimeMCPTool[]> {
    const server = this.mcpServers.get(serverName);
    if (!server) {
      throw new Error(`MCP server ${serverName} not found`);
    }

    if (server.status !== 'connected') {
      throw new Error(`MCP server ${serverName} is not connected`);
    }

    try {
      const tools = await this.mcpClientService.discoverTools(serverName);
      const runtimeTools: RuntimeMCPTool[] = tools.map(tool => ({
        name: tool.name,
        description: tool.description,
        inputSchema: tool.inputSchema,
        status: 'available',
        usageCount: 0,
      }));

      // Update server with discovered tools
      server.tools = runtimeTools;
      await this.persistMCPServer(server);

      return runtimeTools;
    } catch (error) {
      this.logger.error(`Failed to discover tools for MCP server ${serverName}:`, error);
      throw error;
    }
  }

  async testMCPServer(serverName: string): Promise<any> {
    const server = this.mcpServers.get(serverName);
    if (!server) {
      throw new Error(`MCP server ${serverName} not found`);
    }

    const startTime = Date.now();

    try {
      // Test connection
      const isConnected = await this.mcpClientService.isServerConnected(serverName);
      const connectionTime = Date.now() - startTime;

      // Test tool discovery
      const tools = await this.mcpClientService.discoverTools(serverName);
      const discoveryTime = Date.now() - startTime;

      return {
        serverName,
        success: true,
        connection: {
          status: isConnected ? 'connected' : 'disconnected',
          time: connectionTime,
        },
        discovery: {
          toolsCount: tools.length,
          time: discoveryTime,
        },
        timestamp: new Date(),
      };
    } catch (error) {
      return {
        serverName,
        success: false,
        error: error.message,
        time: Date.now() - startTime,
        timestamp: new Date(),
      };
    }
  }

  // ===== TOOL MANAGEMENT =====

  async registerTool(toolConfig: Partial<RuntimeTool>): Promise<RuntimeTool> {
    const tool: RuntimeTool = {
      id: toolConfig.id || `tool_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      name: toolConfig.name || 'Unnamed Tool',
      category: toolConfig.category || 'custom',
      description: toolConfig.description || '',
      config: toolConfig.config || {},
      status: 'active',
      type: toolConfig.type || 'custom',
      createdAt: new Date(),
      updatedAt: new Date(),
      usageCount: 0,
      performance: {
        successRate: 0,
        averageExecutionTime: 0,
        totalExecutions: 0,
      },
      ...toolConfig,
    };

    this.tools.set(tool.id, tool);
    await this.persistTool(tool);

    this.logger.log(`Tool registered: ${tool.name} (${tool.id})`);
    return tool;
  }

  async listTools(category?: string, status?: string): Promise<RuntimeTool[]> {
    let tools = Array.from(this.tools.values());

    if (category) {
      tools = tools.filter(tool => tool.category === category);
    }

    if (status) {
      tools = tools.filter(tool => tool.status === status);
    }

    return tools.sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
  }

  async getTool(toolId: string): Promise<RuntimeTool | null> {
    return this.tools.get(toolId) || null;
  }

  async updateTool(toolId: string, updates: Partial<RuntimeTool>): Promise<RuntimeTool | null> {
    const tool = this.tools.get(toolId);
    if (!tool) {
      return null;
    }

    const updatedTool: RuntimeTool = {
      ...tool,
      ...updates,
      updatedAt: new Date(),
    };

    this.tools.set(toolId, updatedTool);
    await this.persistTool(updatedTool);

    this.logger.log(`Tool updated: ${toolId}`);
    return updatedTool;
  }

  async updateToolStatus(toolId: string, status: string): Promise<RuntimeTool | null> {
    return this.updateTool(toolId, { status: status as any });
  }

  async unregisterTool(toolId: string): Promise<boolean> {
    const tool = this.tools.get(toolId);
    if (!tool) {
      return false;
    }

    this.tools.delete(toolId);
    await this.redisService.del(`tool:${toolId}`);

    this.logger.log(`Tool unregistered: ${toolId}`);
    return true;
  }

  async testTool(toolId: string, testData: any): Promise<any> {
    const tool = this.tools.get(toolId);
    if (!tool) {
      throw new Error(`Tool ${toolId} not found`);
    }

    const startTime = Date.now();

    try {
      // Test the tool with sample data
      const result = await this.toolOrchestrator.executeTool(tool.category, testData);
      const executionTime = Date.now() - startTime;

      // Update tool performance metrics
      await this.updateToolPerformance(toolId, true, executionTime);

      return {
        toolId,
        success: true,
        result,
        executionTime,
        timestamp: new Date(),
      };
    } catch (error) {
      const executionTime = Date.now() - startTime;
      await this.updateToolPerformance(toolId, false, executionTime);

      return {
        toolId,
        success: false,
        error: error.message,
        executionTime,
        timestamp: new Date(),
      };
    }
  }

  // ===== SYSTEM MANAGEMENT =====

  async getSystemStatus(): Promise<any> {
    const agents = Array.from(this.agents.values());
    const mcpServers = Array.from(this.mcpServers.values());
    const tools = Array.from(this.tools.values());

    return {
      timestamp: new Date(),
      agents: {
        total: agents.length,
        active: agents.filter(a => a.status === 'active').length,
        inactive: agents.filter(a => a.status === 'inactive').length,
        error: agents.filter(a => a.status === 'error').length,
      },
      mcpServers: {
        total: mcpServers.length,
        connected: mcpServers.filter(s => s.status === 'connected').length,
        disconnected: mcpServers.filter(s => s.status === 'disconnected').length,
        error: mcpServers.filter(s => s.status === 'error').length,
      },
      tools: {
        total: tools.length,
        active: tools.filter(t => t.status === 'active').length,
        inactive: tools.filter(t => t.status === 'inactive').length,
        error: tools.filter(t => t.status === 'error').length,
      },
      system: {
        uptime: process.uptime(),
        memory: process.memoryUsage(),
        version: process.version,
      },
    };
  }

  async reloadSystem(): Promise<any> {
    this.logger.log('Initiating system reload...');

    // Reinitialize default registries
    await this.initializeDefaultRegistries();

    // Reconnect MCP servers that were previously connected
    for (const [serverName, server] of this.mcpServers) {
      if (server.status === 'connected') {
        try {
          await this.connectMCPServer(serverName);
        } catch (error) {
          this.logger.error(`Failed to reconnect MCP server ${serverName}:`, error);
        }
      }
    }

    return {
      timestamp: new Date(),
      message: 'System reload completed',
      agentsReloaded: this.agents.size,
      mcpServersReloaded: this.mcpServers.size,
      toolsReloaded: this.tools.size,
    };
  }

  async getSystemCapabilities(): Promise<any> {
    return {
      agents: {
        types: ['planner', 'researcher', 'coder', 'reviewer', 'validator', 'custom'],
        capabilities: [
          'goal_execution',
          'task_planning',
          'research',
          'code_generation',
          'validation',
          'multi_agent_orchestration',
        ],
      },
      mcp: {
        transports: ['http', 'stdio', 'sse'],
        features: [
          'dynamic_server_registration',
          'tool_discovery',
          'resource_access',
          'prompt_management',
        ],
      },
      tools: {
        categories: ['ai', 'search', 'computation', 'data', 'communication', 'custom'],
        orchestration: ['parallel', 'sequential', 'conditional'],
      },
      memory: {
        tiers: ['short-term', 'long-term', 'episodic', 'semantic'],
        features: ['consolidation', 'decay', 'importance_scoring'],
      },
      jobs: {
        types: ['agent-jobs', 'rag-jobs', 'mcp-jobs', 'monitoring-jobs'],
        features: ['persistence', 'retry', 'progress_tracking', 'timeout'],
      },
    };
  }

  // ===== PRIVATE METHODS =====

  private async persistAgent(agent: RuntimeAgent): Promise<void> {
    await this.redisService.set(
      `agent:${agent.id}`,
      JSON.stringify(agent),
      86400, // 24 hours
    );
  }

  private async persistMCPServer(server: RuntimeMCPServer): Promise<void> {
    await this.redisService.set(
      `mcp_server:${server.name}`,
      JSON.stringify(server),
      86400, // 24 hours
    );
  }

  private async persistTool(tool: RuntimeTool): Promise<void> {
    await this.redisService.set(
      `tool:${tool.id}`,
      JSON.stringify(tool),
      86400, // 24 hours
    );
  }

  private async discoverMCPServerTools(serverName: string): Promise<void> {
    try {
      const tools = await this.mcpClientService.discoverTools(serverName);
      const server = this.mcpServers.get(serverName);

      if (server) {
        server.tools = tools.map(tool => ({
          name: tool.name,
          description: tool.description,
          inputSchema: tool.inputSchema,
          status: 'available' as const,
          usageCount: 0,
        }));

        await this.persistMCPServer(server);
      }
    } catch (error) {
      this.logger.error(`Failed to discover tools for MCP server ${serverName}:`, error);
    }
  }

  private async updateAgentPerformance(agentId: string, success: boolean, executionTime: number): Promise<void> {
    const agent = this.agents.get(agentId);
    if (!agent) return;

    agent.usageCount++;
    agent.lastUsed = new Date();

    const totalRequests = agent.performance.totalRequests + 1;
    const successRate = success
      ? ((agent.performance.successRate * agent.performance.totalRequests) + 1) / totalRequests
      : (agent.performance.successRate * agent.performance.totalRequests) / totalRequests;

    const averageResponseTime = agent.performance.averageResponseTime === 0
      ? executionTime
      : (agent.performance.averageResponseTime * agent.performance.totalRequests + executionTime) / totalRequests;

    agent.performance = {
      successRate: Math.round(successRate * 100) / 100,
      averageResponseTime: Math.round(averageResponseTime),
      totalRequests,
    };

    await this.persistAgent(agent);
  }

  private async updateToolPerformance(toolId: string, success: boolean, executionTime: number): Promise<void> {
    const tool = this.tools.get(toolId);
    if (!tool) return;

    tool.usageCount++;
    tool.lastUsed = new Date();

    const totalExecutions = tool.performance.totalExecutions + 1;
    const successRate = success
      ? ((tool.performance.successRate * tool.performance.totalExecutions) + 1) / totalExecutions
      : (tool.performance.successRate * tool.performance.totalExecutions) / totalExecutions;

    const averageExecutionTime = tool.performance.averageExecutionTime === 0
      ? executionTime
      : (tool.performance.averageExecutionTime * tool.performance.totalExecutions + executionTime) / totalExecutions;

    tool.performance = {
      successRate: Math.round(successRate * 100) / 100,
      averageExecutionTime: Math.round(averageExecutionTime),
      totalExecutions,
    };

    await this.persistTool(tool);
  }
}