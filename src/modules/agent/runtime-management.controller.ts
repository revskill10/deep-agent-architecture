import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  Query,
  HttpStatus,
  HttpException,
} from '@nestjs/common';
import { RuntimeManagementService } from './runtime-management.service';

@Controller('runtime')
export class RuntimeManagementController {
  constructor(private readonly runtimeService: RuntimeManagementService) {}

  // ===== AGENT MANAGEMENT =====

  @Post('agents')
  async registerAgent(@Body() agentConfig: any) {
    try {
      const agent = await this.runtimeService.registerAgent(agentConfig);
      return {
        success: true,
        data: agent,
        message: 'Agent registered successfully',
      };
    } catch (error) {
      throw new HttpException(
        {
          success: false,
          message: 'Failed to register agent',
          error: error.message,
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Get('agents')
  async listAgents(@Query('type') type?: string, @Query('status') status?: string) {
    try {
      const agents = await this.runtimeService.listAgents(type, status);
      return {
        success: true,
        data: agents,
        count: agents.length,
      };
    } catch (error) {
      throw new HttpException(
        {
          success: false,
          message: 'Failed to list agents',
          error: error.message,
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Get('agents/:agentId')
  async getAgent(@Param('agentId') agentId: string) {
    try {
      const agent = await this.runtimeService.getAgent(agentId);
      if (!agent) {
        throw new HttpException(
          {
            success: false,
            message: 'Agent not found',
          },
          HttpStatus.NOT_FOUND,
        );
      }
      return {
        success: true,
        data: agent,
      };
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }
      throw new HttpException(
        {
          success: false,
          message: 'Failed to get agent',
          error: error.message,
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Put('agents/:agentId')
  async updateAgent(@Param('agentId') agentId: string, @Body() updates: any) {
    try {
      const agent = await this.runtimeService.updateAgent(agentId, updates);
      if (!agent) {
        throw new HttpException(
          {
            success: false,
            message: 'Agent not found',
          },
          HttpStatus.NOT_FOUND,
        );
      }
      return {
        success: true,
        data: agent,
        message: 'Agent updated successfully',
      };
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }
      throw new HttpException(
        {
          success: false,
          message: 'Failed to update agent',
          error: error.message,
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Put('agents/:agentId/status')
  async updateAgentStatus(@Param('agentId') agentId: string, @Body() body: { status: string }) {
    try {
      const agent = await this.runtimeService.updateAgentStatus(agentId, body.status);
      if (!agent) {
        throw new HttpException(
          {
            success: false,
            message: 'Agent not found',
          },
          HttpStatus.NOT_FOUND,
        );
      }
      return {
        success: true,
        data: agent,
        message: `Agent status updated to ${body.status}`,
      };
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }
      throw new HttpException(
        {
          success: false,
          message: 'Failed to update agent status',
          error: error.message,
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Delete('agents/:agentId')
  async unregisterAgent(@Param('agentId') agentId: string) {
    try {
      const success = await this.runtimeService.unregisterAgent(agentId);
      if (!success) {
        throw new HttpException(
          {
            success: false,
            message: 'Agent not found',
          },
          HttpStatus.NOT_FOUND,
        );
      }
      return {
        success: true,
        message: 'Agent unregistered successfully',
      };
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }
      throw new HttpException(
        {
          success: false,
          message: 'Failed to unregister agent',
          error: error.message,
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Post('agents/:agentId/test')
  async testAgent(@Param('agentId') agentId: string, @Body() testData: any) {
    try {
      const result = await this.runtimeService.testAgent(agentId, testData);
      return {
        success: true,
        data: result,
        message: 'Agent test completed',
      };
    } catch (error) {
      throw new HttpException(
        {
          success: false,
          message: 'Agent test failed',
          error: error.message,
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  // ===== MCP SERVER MANAGEMENT =====

  @Post('mcp/servers')
  async registerMCPServer(@Body() serverConfig: any) {
    try {
      const server = await this.runtimeService.registerMCPServer(serverConfig);
      return {
        success: true,
        data: server,
        message: 'MCP server registered successfully',
      };
    } catch (error) {
      throw new HttpException(
        {
          success: false,
          message: 'Failed to register MCP server',
          error: error.message,
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Get('mcp/servers')
  async listMCPServers(@Query('status') status?: string) {
    try {
      const servers = await this.runtimeService.listMCPServers(status);
      return {
        success: true,
        data: servers,
        count: servers.length,
      };
    } catch (error) {
      throw new HttpException(
        {
          success: false,
          message: 'Failed to list MCP servers',
          error: error.message,
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Get('mcp/servers/:serverName')
  async getMCPServer(@Param('serverName') serverName: string) {
    try {
      const server = await this.runtimeService.getMCPServer(serverName);
      if (!server) {
        throw new HttpException(
          {
            success: false,
            message: 'MCP server not found',
          },
          HttpStatus.NOT_FOUND,
        );
      }
      return {
        success: true,
        data: server,
      };
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }
      throw new HttpException(
        {
          success: false,
          message: 'Failed to get MCP server',
          error: error.message,
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Put('mcp/servers/:serverName')
  async updateMCPServer(@Param('serverName') serverName: string, @Body() updates: any) {
    try {
      const server = await this.runtimeService.updateMCPServer(serverName, updates);
      if (!server) {
        throw new HttpException(
          {
            success: false,
            message: 'MCP server not found',
          },
          HttpStatus.NOT_FOUND,
        );
      }
      return {
        success: true,
        data: server,
        message: 'MCP server updated successfully',
      };
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }
      throw new HttpException(
        {
          success: false,
          message: 'Failed to update MCP server',
          error: error.message,
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Put('mcp/servers/:serverName/connect')
  async connectMCPServer(@Param('serverName') serverName: string) {
    try {
      const server = await this.runtimeService.connectMCPServer(serverName);
      if (!server) {
        throw new HttpException(
          {
            success: false,
            message: 'MCP server not found',
          },
          HttpStatus.NOT_FOUND,
        );
      }
      return {
        success: true,
        data: server,
        message: 'MCP server connected successfully',
      };
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }
      throw new HttpException(
        {
          success: false,
          message: 'Failed to connect MCP server',
          error: error.message,
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Put('mcp/servers/:serverName/disconnect')
  async disconnectMCPServer(@Param('serverName') serverName: string) {
    try {
      const server = await this.runtimeService.disconnectMCPServer(serverName);
      if (!server) {
        throw new HttpException(
          {
            success: false,
            message: 'MCP server not found',
          },
          HttpStatus.NOT_FOUND,
        );
      }
      return {
        success: true,
        data: server,
        message: 'MCP server disconnected successfully',
      };
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }
      throw new HttpException(
        {
          success: false,
          message: 'Failed to disconnect MCP server',
          error: error.message,
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Delete('mcp/servers/:serverName')
  async unregisterMCPServer(@Param('serverName') serverName: string) {
    try {
      const success = await this.runtimeService.unregisterMCPServer(serverName);
      if (!success) {
        throw new HttpException(
          {
            success: false,
            message: 'MCP server not found',
          },
          HttpStatus.NOT_FOUND,
        );
      }
      return {
        success: true,
        message: 'MCP server unregistered successfully',
      };
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }
      throw new HttpException(
        {
          success: false,
          message: 'Failed to unregister MCP server',
          error: error.message,
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Get('mcp/servers/:serverName/tools')
  async getMCPServerTools(@Param('serverName') serverName: string) {
    try {
      const tools = await this.runtimeService.getMCPServerTools(serverName);
      return {
        success: true,
        data: tools,
        count: tools.length,
      };
    } catch (error) {
      throw new HttpException(
        {
          success: false,
          message: 'Failed to get MCP server tools',
          error: error.message,
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Post('mcp/servers/:serverName/test')
  async testMCPServer(@Param('serverName') serverName: string) {
    try {
      const result = await this.runtimeService.testMCPServer(serverName);
      return {
        success: true,
        data: result,
        message: 'MCP server test completed',
      };
    } catch (error) {
      throw new HttpException(
        {
          success: false,
          message: 'MCP server test failed',
          error: error.message,
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  // ===== TOOL MANAGEMENT =====

  @Post('tools')
  async registerTool(@Body() toolConfig: any) {
    try {
      const tool = await this.runtimeService.registerTool(toolConfig);
      return {
        success: true,
        data: tool,
        message: 'Tool registered successfully',
      };
    } catch (error) {
      throw new HttpException(
        {
          success: false,
          message: 'Failed to register tool',
          error: error.message,
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Get('tools')
  async listTools(@Query('category') category?: string, @Query('status') status?: string) {
    try {
      const tools = await this.runtimeService.listTools(category, status);
      return {
        success: true,
        data: tools,
        count: tools.length,
      };
    } catch (error) {
      throw new HttpException(
        {
          success: false,
          message: 'Failed to list tools',
          error: error.message,
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Get('tools/:toolId')
  async getTool(@Param('toolId') toolId: string) {
    try {
      const tool = await this.runtimeService.getTool(toolId);
      if (!tool) {
        throw new HttpException(
          {
            success: false,
            message: 'Tool not found',
          },
          HttpStatus.NOT_FOUND,
        );
      }
      return {
        success: true,
        data: tool,
      };
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }
      throw new HttpException(
        {
          success: false,
          message: 'Failed to get tool',
          error: error.message,
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Put('tools/:toolId')
  async updateTool(@Param('toolId') toolId: string, @Body() updates: any) {
    try {
      const tool = await this.runtimeService.updateTool(toolId, updates);
      if (!tool) {
        throw new HttpException(
          {
            success: false,
            message: 'Tool not found',
          },
          HttpStatus.NOT_FOUND,
        );
      }
      return {
        success: true,
        data: tool,
        message: 'Tool updated successfully',
      };
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }
      throw new HttpException(
        {
          success: false,
          message: 'Failed to update tool',
          error: error.message,
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Put('tools/:toolId/status')
  async updateToolStatus(@Param('toolId') toolId: string, @Body() body: { status: string }) {
    try {
      const tool = await this.runtimeService.updateToolStatus(toolId, body.status);
      if (!tool) {
        throw new HttpException(
          {
            success: false,
            message: 'Tool not found',
          },
          HttpStatus.NOT_FOUND,
        );
      }
      return {
        success: true,
        data: tool,
        message: `Tool status updated to ${body.status}`,
      };
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }
      throw new HttpException(
        {
          success: false,
          message: 'Failed to update tool status',
          error: error.message,
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Delete('tools/:toolId')
  async unregisterTool(@Param('toolId') toolId: string) {
    try {
      const success = await this.runtimeService.unregisterTool(toolId);
      if (!success) {
        throw new HttpException(
          {
            success: false,
            message: 'Tool not found',
          },
          HttpStatus.NOT_FOUND,
        );
      }
      return {
        success: true,
        message: 'Tool unregistered successfully',
      };
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }
      throw new HttpException(
        {
          success: false,
          message: 'Failed to unregister tool',
          error: error.message,
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Post('tools/:toolId/test')
  async testTool(@Param('toolId') toolId: string, @Body() testData: any) {
    try {
      const result = await this.runtimeService.testTool(toolId, testData);
      return {
        success: true,
        data: result,
        message: 'Tool test completed',
      };
    } catch (error) {
      throw new HttpException(
        {
          success: false,
          message: 'Tool test failed',
          error: error.message,
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  // ===== SYSTEM MANAGEMENT =====

  @Get('system/status')
  async getSystemStatus() {
    try {
      const status = await this.runtimeService.getSystemStatus();
      return {
        success: true,
        data: status,
      };
    } catch (error) {
      throw new HttpException(
        {
          success: false,
          message: 'Failed to get system status',
          error: error.message,
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Post('system/reload')
  async reloadSystem() {
    try {
      const result = await this.runtimeService.reloadSystem();
      return {
        success: true,
        data: result,
        message: 'System reload initiated',
      };
    } catch (error) {
      throw new HttpException(
        {
          success: false,
          message: 'System reload failed',
          error: error.message,
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Get('capabilities')
  async getSystemCapabilities() {
    try {
      const capabilities = await this.runtimeService.getSystemCapabilities();
      return {
        success: true,
        data: capabilities,
      };
    } catch (error) {
      throw new HttpException(
        {
          success: false,
          message: 'Failed to get system capabilities',
          error: error.message,
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }
}