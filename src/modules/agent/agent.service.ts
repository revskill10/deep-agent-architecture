import { Injectable, Logger } from '@nestjs/common';
import { GeminiService } from '../gemini/gemini.service';
import { MemoryService } from '../memory/memory.service';
import { RagService } from '../rag/rag.service';
import { MultiAgentService } from '../multi-agent/multi-agent.service';
import { ToolOrchestratorService } from '../tool-orchestration/tool-orchestrator.service';
import { BackgroundJobsService, AgentJobData } from '../background-jobs/background-jobs.service';
import { RedisService } from '../redis/redis.service';

export interface AgentGoal {
  goal: string;
  context?: Record<string, any>;
  priority?: 'low' | 'medium' | 'high' | 'critical';
  timeout?: number;
  userId?: string;
  sessionId?: string;
  async?: boolean;
}

export interface ChatMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
  timestamp?: Date;
  metadata?: Record<string, any>;
}

export interface AgentSession {
  id: string;
  userId: string;
  createdAt: Date;
  lastActivity: Date;
  context: Record<string, any>;
  memory: any[];
  status: 'active' | 'paused' | 'completed';
}

@Injectable()
export class AgentService {
  private readonly logger = new Logger(AgentService.name);

  constructor(
    private geminiService: GeminiService,
    private memoryService: MemoryService,
    private ragService: RagService,
    private multiAgentService: MultiAgentService,
    private toolOrchestrator: ToolOrchestratorService,
    private backgroundJobsService: BackgroundJobsService,
    private redisService: RedisService,
  ) {}

  async executeGoal(goalData: AgentGoal): Promise<any> {
    this.logger.log(`Executing goal: ${goalData.goal.substring(0, 50)}...`);

    try {
      // If async execution requested, create background job
      if (goalData.async) {
        const jobData: AgentJobData = {
          goal: goalData.goal,
          context: goalData.context,
          priority: goalData.priority,
          timeout: goalData.timeout,
          userId: goalData.userId,
          sessionId: goalData.sessionId,
        };

        const job = await this.backgroundJobsService.addAgentJob(jobData);
        return {
          type: 'async',
          jobId: job.id,
          message: 'Goal execution started in background',
          statusUrl: `/jobs/agent-jobs/${job.id}`,
        };
      }

      // Synchronous execution
      return await this.executeGoalSynchronously(goalData);

    } catch (error) {
      this.logger.error(`Goal execution failed:`, error);
      throw error;
    }
  }

  private async executeGoalSynchronously(goalData: AgentGoal): Promise<any> {
    const startTime = Date.now();

    // Create or retrieve session
    let session = null;
    if (goalData.sessionId) {
      session = await this.getSession(goalData.sessionId);
    } else if (goalData.userId) {
      session = await this.createSession(goalData.userId);
      goalData.sessionId = session.id;
    }

    // Retrieve relevant context from memory
    let context = goalData.context || {};
    if (session) {
      context = {
        ...context,
        sessionMemory: session.memory,
        previousGoals: await this.getPreviousGoals(goalData.userId, 5),
      };
    }

    // Analyze goal complexity and determine execution strategy
    const goalAnalysis = await this.analyzeGoal(goalData.goal, context);

    let result;

    if (goalAnalysis.complexity === 'high' || goalAnalysis.requiresMultiAgent) {
      // Use multi-agent orchestration
      result = await this.executeWithMultiAgent(goalData, context, goalAnalysis);
    } else if (goalAnalysis.requiresResearch) {
      // Use RAG for information retrieval
      result = await this.executeWithRAG(goalData, context, goalAnalysis);
    } else {
      // Simple execution with Gemini
      result = await this.executeSimpleGoal(goalData, context);
    }

    // Store execution result in memory
    if (goalData.sessionId) {
      await this.memoryService.storeShortTermMemory(goalData.sessionId, {
        type: 'goal_execution',
        goal: goalData.goal,
        result: result,
        analysis: goalAnalysis,
        executionTime: Date.now() - startTime,
        timestamp: new Date(),
        importance: this.calculateImportance(result, goalAnalysis),
      });

      // Update session
      await this.updateSession(goalData.sessionId, {
        lastActivity: new Date(),
        context: {
          ...session?.context,
          lastGoal: goalData.goal,
          lastResult: result,
        },
      });
    }

    this.logger.log(`Goal executed successfully in ${Date.now() - startTime}ms`);
    return {
      ...result,
      executionTime: Date.now() - startTime,
      sessionId: goalData.sessionId,
    };
  }

  async chat(message: string, sessionId?: string, userId?: string): Promise<any> {
    this.logger.log(`Processing chat message: ${message.substring(0, 50)}...`);

    try {
      // Create or retrieve session
      let session = null;
      if (sessionId) {
        session = await this.getSession(sessionId);
      } else if (userId) {
        session = await this.createSession(userId);
        sessionId = session.id;
      }

      // Get conversation history
      const conversationHistory = session
        ? await this.getConversationHistory(sessionId, 10)
        : [];

      // Analyze if this is a goal-oriented message or casual chat
      const messageAnalysis = await this.analyzeMessage(message, conversationHistory);

      let response;

      if (messageAnalysis.isGoal) {
        // Execute as goal
        response = await this.executeGoal({
          goal: message,
          sessionId,
          userId,
          context: {
            conversationHistory,
            messageAnalysis,
          },
        });
      } else {
        // Handle as casual conversation
        response = await this.handleCasualChat(message, conversationHistory, sessionId);
      }

      // Store conversation in memory
      if (sessionId) {
        await this.memoryService.storeShortTermMemory(sessionId, {
          type: 'conversation',
          message: message,
          response: response,
          timestamp: new Date(),
          importance: 0.3, // Lower importance for casual conversation
        });
      }

      return {
        response,
        sessionId,
        isGoal: messageAnalysis.isGoal,
        confidence: messageAnalysis.confidence,
      };

    } catch (error) {
      this.logger.error(`Chat processing failed:`, error);
      throw error;
    }
  }

  private async analyzeGoal(goal: string, context: any): Promise<any> {
    const prompt = `Analyze the following goal and determine its complexity, requirements, and execution strategy:

Goal: ${goal}
Context: ${JSON.stringify(context, null, 2)}

Provide analysis in JSON format with:
- complexity: 'low' | 'medium' | 'high'
- requiresMultiAgent: boolean
- requiresResearch: boolean
- requiresTools: boolean
- estimatedSteps: number
- priority: 'low' | 'medium' | 'high' | 'critical'
- reasoning: string`;

    const analysis = await this.geminiService.generateStructuredContent(prompt, {
      type: 'object',
      properties: {
        complexity: { type: 'string', enum: ['low', 'medium', 'high'] },
        requiresMultiAgent: { type: 'boolean' },
        requiresResearch: { type: 'boolean' },
        requiresTools: { type: 'boolean' },
        estimatedSteps: { type: 'number' },
        priority: { type: 'string', enum: ['low', 'medium', 'high', 'critical'] },
        reasoning: { type: 'string' },
      },
      required: ['complexity', 'requiresMultiAgent', 'requiresResearch', 'requiresTools', 'estimatedSteps', 'priority', 'reasoning'],
    });

    return analysis;
  }

  private async analyzeMessage(message: string, history: any[]): Promise<any> {
    const prompt = `Analyze if this message represents a goal/task or casual conversation:

Message: ${message}
Conversation History: ${JSON.stringify(history.slice(-3), null, 2)}

Provide analysis in JSON format with:
- isGoal: boolean
- confidence: number (0-1)
- category: 'task' | 'question' | 'casual' | 'clarification'
- reasoning: string`;

    const analysis = await this.geminiService.generateStructuredContent(prompt, {
      type: 'object',
      properties: {
        isGoal: { type: 'boolean' },
        confidence: { type: 'number', minimum: 0, maximum: 1 },
        category: { type: 'string', enum: ['task', 'question', 'casual', 'clarification'] },
        reasoning: { type: 'string' },
      },
      required: ['isGoal', 'confidence', 'category', 'reasoning'],
    });

    return analysis;
  }

  private async executeWithMultiAgent(goalData: AgentGoal, context: any, analysis: any): Promise<any> {
    // Create multi-agent workflow
    const workflow = await this.multiAgentService.createWorkflow(goalData.goal, {
      context: {
        ...context,
        analysis,
      },
      priority: goalData.priority,
      timeout: goalData.timeout,
    });

    // Execute workflow
    const result = await this.multiAgentService.executeWorkflow(workflow.id, {
      onProgress: (progress) => {
        this.logger.debug(`Workflow progress: ${progress}%`);
      },
    });

    return {
      type: 'multi_agent',
      workflowId: workflow.id,
      result,
      agents: workflow.agents,
    };
  }

  private async executeWithRAG(goalData: AgentGoal, context: any, analysis: any): Promise<any> {
    // Perform research using RAG
    const researchResult = await this.ragService.retrieve({
      query: goalData.goal,
      sources: ['vector', 'web', 'database'],
      context: context,
      limit: 10,
    });

    // Validate and refine results
    const validatedResult = await this.ragService.validate({
      query: goalData.goal,
      results: researchResult,
      validationRules: [],
    });

    // Generate response based on research
    const response = await this.geminiService.generateContent(
      `Based on the following research results, provide a comprehensive answer to: ${goalData.goal}

Research Results: ${JSON.stringify(validatedResult, null, 2)}

Context: ${JSON.stringify(context, null, 2)}`,
    );

    return {
      type: 'rag_based',
      research: validatedResult,
      response,
      sources: researchResult.sources,
    };
  }

  private async executeSimpleGoal(goalData: AgentGoal, context: any): Promise<any> {
    const response = await this.geminiService.generateContent(
      `Execute the following goal: ${goalData.goal}

Context: ${JSON.stringify(context, null, 2)}

Provide a clear, actionable response.`,
    );

    return {
      type: 'simple',
      response,
    };
  }

  private async handleCasualChat(message: string, history: any[], sessionId?: string): Promise<any> {
    const context = history.length > 0
      ? `Previous conversation: ${history.map(h => `${h.role}: ${h.content}`).join('\n')}`
      : 'This is the start of the conversation.';

    const response = await this.geminiService.generateContent(
      `You are a helpful AI assistant. Respond naturally to this message.

Context: ${context}

User: ${message}

Assistant:`,
    );

    return {
      type: 'casual_chat',
      response,
    };
  }

  // Session Management
  async createSession(userId: string): Promise<AgentSession> {
    const sessionId = `session_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    const session: AgentSession = {
      id: sessionId,
      userId,
      createdAt: new Date(),
      lastActivity: new Date(),
      context: {},
      memory: [],
      status: 'active',
    };

    await this.redisService.set(
      `session:${sessionId}`,
      JSON.stringify(session),
      86400, // 24 hours
    );

    this.logger.log(`Created new session ${sessionId} for user ${userId}`);
    return session;
  }

  async getSession(sessionId: string): Promise<AgentSession | null> {
    const sessionData = await this.redisService.get(`session:${sessionId}`);
    if (!sessionData) {
      return null;
    }

    return JSON.parse(sessionData);
  }

  async updateSession(sessionId: string, updates: Partial<AgentSession>): Promise<void> {
    const session = await this.getSession(sessionId);
    if (!session) {
      throw new Error(`Session ${sessionId} not found`);
    }

    const updatedSession = { ...session, ...updates };
    await this.redisService.set(
      `session:${sessionId}`,
      JSON.stringify(updatedSession),
      86400,
    );
  }

  async deleteSession(sessionId: string): Promise<void> {
    await this.redisService.del(`session:${sessionId}`);
    this.logger.log(`Deleted session ${sessionId}`);
  }

  async getUserSessions(userId: string): Promise<AgentSession[]> {
    const pattern = `session:*`;
    const keys = await this.redisService.keys(pattern);
    const sessions: AgentSession[] = [];

    for (const key of keys) {
      const sessionData = await this.redisService.get(key);
      if (sessionData) {
        const session = JSON.parse(sessionData);
        if (session.userId === userId) {
          sessions.push(session);
        }
      }
    }

    return sessions.sort((a, b) => b.lastActivity.getTime() - a.lastActivity.getTime());
  }

  // Helper methods
  private async getPreviousGoals(userId: string, limit: number): Promise<any[]> {
    const pattern = `goal:*${userId}*`;
    const keys = await this.redisService.keys(pattern);
    const goals: any[] = [];

    for (const key of keys.slice(0, limit)) {
      const goalData = await this.redisService.get(key);
      if (goalData) {
        goals.push(JSON.parse(goalData));
      }
    }

    return goals;
  }

  private async getConversationHistory(sessionId: string, limit: number): Promise<ChatMessage[]> {
    const memory = await this.memoryService.getShortTermMemory(sessionId);
    return memory
      .filter(m => m.type === 'conversation')
      .slice(-limit)
      .map(m => ({
        role: m.message ? 'user' : 'assistant',
        content: m.message || m.response,
        timestamp: m.timestamp,
        metadata: m,
      }));
  }

  private calculateImportance(result: any, analysis: any): number {
    let importance = 0.5; // default medium importance

    if (analysis.complexity === 'high') {
      importance += 0.2;
    }

    if (analysis.priority === 'high' || analysis.priority === 'critical') {
      importance += 0.2;
    }

    if (result.type === 'multi_agent') {
      importance += 0.1;
    }

    return Math.min(1.0, importance);
  }
}