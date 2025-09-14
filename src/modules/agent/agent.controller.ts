import {
  Controller,
  Post,
  Get,
  Delete,
  Body,
  Param,
  Query,
  HttpStatus,
  HttpException,
} from '@nestjs/common';
import { AgentService, AgentGoal, ChatMessage, AgentSession } from './agent.service';

@Controller('agent')
export class AgentController {
  constructor(private readonly agentService: AgentService) {}

  // Goal Execution Endpoints
  @Post('goal')
  async executeGoal(@Body() goalData: AgentGoal) {
    try {
      const result = await this.agentService.executeGoal(goalData);
      return {
        success: true,
        data: result,
        timestamp: new Date(),
      };
    } catch (error) {
      throw new HttpException(
        {
          success: false,
          message: 'Goal execution failed',
          error: error.message,
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Post('goal/async')
  async executeGoalAsync(@Body() goalData: AgentGoal) {
    try {
      // Force async execution
      goalData.async = true;
      const result = await this.agentService.executeGoal(goalData);
      return {
        success: true,
        data: result,
        message: 'Goal execution started asynchronously',
        timestamp: new Date(),
      };
    } catch (error) {
      throw new HttpException(
        {
          success: false,
          message: 'Async goal execution failed',
          error: error.message,
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  // Chat Endpoints
  @Post('chat')
  async chat(
    @Body() body: { message: string; sessionId?: string; userId?: string },
  ) {
    try {
      const result = await this.agentService.chat(
        body.message,
        body.sessionId,
        body.userId,
      );
      return {
        success: true,
        data: result,
        timestamp: new Date(),
      };
    } catch (error) {
      throw new HttpException(
        {
          success: false,
          message: 'Chat processing failed',
          error: error.message,
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Post('chat/session/:sessionId')
  async chatInSession(
    @Param('sessionId') sessionId: string,
    @Body() body: { message: string },
  ) {
    try {
      const result = await this.agentService.chat(body.message, sessionId);
      return {
        success: true,
        data: result,
        timestamp: new Date(),
      };
    } catch (error) {
      throw new HttpException(
        {
          success: false,
          message: 'Session chat failed',
          error: error.message,
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  // Session Management Endpoints
  @Post('session')
  async createSession(@Body() body: { userId: string }) {
    try {
      const session = await this.agentService.createSession(body.userId);
      return {
        success: true,
        data: session,
        message: 'Session created successfully',
      };
    } catch (error) {
      throw new HttpException(
        {
          success: false,
          message: 'Session creation failed',
          error: error.message,
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Get('session/:sessionId')
  async getSession(@Param('sessionId') sessionId: string) {
    try {
      const session = await this.agentService.getSession(sessionId);
      if (!session) {
        throw new HttpException(
          {
            success: false,
            message: 'Session not found',
          },
          HttpStatus.NOT_FOUND,
        );
      }
      return {
        success: true,
        data: session,
      };
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }
      throw new HttpException(
        {
          success: false,
          message: 'Failed to get session',
          error: error.message,
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Get('sessions/user/:userId')
  async getUserSessions(@Param('userId') userId: string) {
    try {
      const sessions = await this.agentService.getUserSessions(userId);
      return {
        success: true,
        data: sessions,
        count: sessions.length,
      };
    } catch (error) {
      throw new HttpException(
        {
          success: false,
          message: 'Failed to get user sessions',
          error: error.message,
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Delete('session/:sessionId')
  async deleteSession(@Param('sessionId') sessionId: string) {
    try {
      await this.agentService.deleteSession(sessionId);
      return {
        success: true,
        message: 'Session deleted successfully',
      };
    } catch (error) {
      throw new HttpException(
        {
          success: false,
          message: 'Session deletion failed',
          error: error.message,
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  // Conversation History Endpoints
  @Get('conversation/:sessionId')
  async getConversationHistory(
    @Param('sessionId') sessionId: string,
    @Query('limit') limit?: number,
  ) {
    try {
      // This would need to be implemented in the service
      // For now, return placeholder
      return {
        success: true,
        data: [],
        message: 'Conversation history retrieval not yet implemented',
      };
    } catch (error) {
      throw new HttpException(
        {
          success: false,
          message: 'Failed to get conversation history',
          error: error.message,
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  // Agent Status and Health
  @Get('status')
  async getAgentStatus() {
    try {
      // Return basic agent status
      return {
        success: true,
        data: {
          status: 'active',
          version: '1.0.0',
          uptime: process.uptime(),
          timestamp: new Date(),
          capabilities: [
            'goal_execution',
            'chat_processing',
            'multi_agent_orchestration',
            'rag_retrieval',
            'tool_orchestration',
            'memory_management',
            'background_processing',
          ],
        },
      };
    } catch (error) {
      throw new HttpException(
        {
          success: false,
          message: 'Failed to get agent status',
          error: error.message,
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Get('capabilities')
  async getAgentCapabilities() {
    try {
      return {
        success: true,
        data: {
          goalExecution: {
            description: 'Execute complex goals using AI planning and multi-agent orchestration',
            async: true,
            supported: true,
          },
          chat: {
            description: 'Natural language conversation with context awareness',
            sessions: true,
            supported: true,
          },
          rag: {
            description: 'Retrieval-Augmented Generation for knowledge-intensive tasks',
            sources: ['vector', 'web', 'database'],
            supported: true,
          },
          multiAgent: {
            description: 'Orchestrate multiple specialized agents for complex tasks',
            agents: ['planner', 'researcher', 'coder', 'reviewer', 'validator'],
            supported: true,
          },
          toolOrchestration: {
            description: 'Dynamic tool selection and execution',
            patterns: ['parallel', 'sequential', 'conditional'],
            supported: true,
          },
          memory: {
            description: 'Multi-tier memory system for context retention',
            tiers: ['short-term', 'long-term', 'episodic', 'semantic'],
            supported: true,
          },
          backgroundJobs: {
            description: 'Asynchronous job processing for long-running tasks',
            queues: ['agent-jobs', 'rag-jobs', 'mcp-jobs', 'monitoring-jobs'],
            supported: true,
          },
        },
      };
    } catch (error) {
      throw new HttpException(
        {
          success: false,
          message: 'Failed to get agent capabilities',
          error: error.message,
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  // Bulk Operations
  @Post('goals/batch')
  async executeBatchGoals(@Body() body: { goals: AgentGoal[] }) {
    try {
      const results = [];
      for (const goal of body.goals) {
        try {
          const result = await this.agentService.executeGoal(goal);
          results.push({
            goal: goal.goal,
            success: true,
            result,
          });
        } catch (error) {
          results.push({
            goal: goal.goal,
            success: false,
            error: error.message,
          });
        }
      }

      return {
        success: true,
        data: {
          totalGoals: body.goals.length,
          successfulExecutions: results.filter(r => r.success).length,
          failedExecutions: results.filter(r => !r.success).length,
          results,
        },
        timestamp: new Date(),
      };
    } catch (error) {
      throw new HttpException(
        {
          success: false,
          message: 'Batch goal execution failed',
          error: error.message,
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Post('chat/batch')
  async processBatchChat(
    @Body() body: { messages: { message: string; sessionId?: string }[] },
  ) {
    try {
      const results = [];
      for (const chatData of body.messages) {
        try {
          const result = await this.agentService.chat(
            chatData.message,
            chatData.sessionId,
          );
          results.push({
            message: chatData.message,
            success: true,
            result,
          });
        } catch (error) {
          results.push({
            message: chatData.message,
            success: false,
            error: error.message,
          });
        }
      }

      return {
        success: true,
        data: {
          totalMessages: body.messages.length,
          successfulResponses: results.filter(r => r.success).length,
          failedResponses: results.filter(r => !r.success).length,
          results,
        },
        timestamp: new Date(),
      };
    } catch (error) {
      throw new HttpException(
        {
          success: false,
          message: 'Batch chat processing failed',
          error: error.message,
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }
}