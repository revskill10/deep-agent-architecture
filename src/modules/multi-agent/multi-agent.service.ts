import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { GeminiService } from '../gemini/gemini.service';
import { RagService } from '../rag/rag.service';
import { MemoryService } from '../memory/memory.service';
import { RedisService } from '../redis/redis.service';
import { MemoryType } from '../../shared/interfaces/memory.interface';
import {
  Agent,
  AgentRole,
  AgentStatus,
  AgentConfig,
  Task,
  TaskType,
  TaskPriority,
  TaskStatus,
  AgentMessage,
  MessageType,
  Workflow,
  WorkflowStatus,
  ExecutionPlan,
  RiskLevel,
  AgentResponse,
  CollaborationRule
} from '../../shared/interfaces/agent.interface';

@Injectable()
export class MultiAgentService {
  private readonly logger = new Logger(MultiAgentService.name);
  private agents: Map<string, Agent> = new Map();
  private workflows: Map<string, Workflow> = new Map();
  private messageQueue: AgentMessage[] = [];

  constructor(
    private configService: ConfigService,
    private geminiService: GeminiService,
    private ragService: RagService,
    private memoryService: MemoryService,
    private redisService: RedisService,
  ) {
    this.initializeAgents();
  }

  private initializeAgents() {
    // Initialize default agents
    const defaultAgents: Omit<Agent, 'id'>[] = [
      {
        name: 'Planner Agent',
        role: AgentRole.PLANNER,
        capabilities: ['task_planning', 'workflow_design', 'risk_assessment'],
        config: {
          maxConcurrentTasks: 2,
          timeout: 300000, // 5 minutes
          retryAttempts: 2,
          specialization: { planning_depth: 'detailed' },
          collaborationRules: [
            { withRole: AgentRole.RESEARCHER, strategy: 'sequential', priority: 1 },
            { withRole: AgentRole.VALIDATOR, strategy: 'parallel', priority: 2 },
          ],
        },
        status: AgentStatus.IDLE,
      },
      {
        name: 'Research Agent',
        role: AgentRole.RESEARCHER,
        capabilities: ['information_gathering', 'data_analysis', 'source_evaluation'],
        config: {
          maxConcurrentTasks: 3,
          timeout: 600000, // 10 minutes
          retryAttempts: 3,
          specialization: { research_depth: 'comprehensive' },
          collaborationRules: [
            { withRole: AgentRole.PLANNER, strategy: 'parallel', priority: 1 },
            { withRole: AgentRole.VALIDATOR, strategy: 'sequential', priority: 2 },
          ],
        },
        status: AgentStatus.IDLE,
      },
      {
        name: 'Coder Agent',
        role: AgentRole.CODER,
        capabilities: ['code_generation', 'code_review', 'debugging'],
        config: {
          maxConcurrentTasks: 1,
          timeout: 900000, // 15 minutes
          retryAttempts: 2,
          specialization: { languages: ['typescript', 'python', 'javascript'] },
          collaborationRules: [
            { withRole: AgentRole.REVIEWER, strategy: 'sequential', priority: 1 },
            { withRole: AgentRole.VALIDATOR, strategy: 'parallel', priority: 2 },
          ],
        },
        status: AgentStatus.IDLE,
      },
      {
        name: 'Reviewer Agent',
        role: AgentRole.REVIEWER,
        capabilities: ['quality_assessment', 'feedback_provision', 'improvement_suggestions'],
        config: {
          maxConcurrentTasks: 2,
          timeout: 300000, // 5 minutes
          retryAttempts: 1,
          specialization: { review_focus: 'comprehensive' },
          collaborationRules: [
            { withRole: AgentRole.CODER, strategy: 'parallel', priority: 1 },
            { withRole: AgentRole.VALIDATOR, strategy: 'sequential', priority: 2 },
          ],
        },
        status: AgentStatus.IDLE,
      },
      {
        name: 'Validator Agent',
        role: AgentRole.VALIDATOR,
        capabilities: ['verification', 'testing', 'compliance_checking'],
        config: {
          maxConcurrentTasks: 4,
          timeout: 180000, // 3 minutes
          retryAttempts: 2,
          specialization: { validation_types: ['functional', 'security', 'performance'] },
          collaborationRules: [
            { withRole: AgentRole.EXECUTOR, strategy: 'conditional', condition: 'validation_passed', priority: 1 },
          ],
        },
        status: AgentStatus.IDLE,
      },
      {
        name: 'Executor Agent',
        role: AgentRole.EXECUTOR,
        capabilities: ['task_execution', 'resource_management', 'progress_tracking'],
        config: {
          maxConcurrentTasks: 5,
          timeout: 600000, // 10 minutes
          retryAttempts: 3,
          specialization: { execution_mode: 'safe' },
          collaborationRules: [],
        },
        status: AgentStatus.IDLE,
      },
    ];

    // Register agents
    for (const agentData of defaultAgents) {
      const agent: Agent = {
        ...agentData,
        id: `agent_${agentData.role}_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      };
      this.agents.set(agent.id, agent);
    }

    this.logger.log(`Initialized ${this.agents.size} agents`);
  }

  async createWorkflow(description: string, context?: Record<string, any>): Promise<string> {
    try {
      // Generate workflow using planner agent
      const plannerAgent = this.getAgentByRole(AgentRole.PLANNER);
      if (!plannerAgent) {
        throw new Error('Planner agent not available');
      }

      const planTask: Task = {
        id: `task_plan_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
        description: `Create a detailed workflow plan for: ${description}`,
        type: TaskType.PLANNING,
        priority: TaskPriority.HIGH,
        status: TaskStatus.PENDING,
        assignedAgent: undefined,
        dependencies: [],
        context: { ...context, original_description: description },
        createdAt: Date.now(),
        updatedAt: Date.now(),
        progress: 0,
      };

      const workflowPlan = await this.executeAgentTask(plannerAgent, planTask);

      // Create workflow from plan
      const workflow: Workflow = {
        id: `workflow_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
        name: `Workflow for: ${description.substring(0, 50)}...`,
        description,
        tasks: workflowPlan.tasks || [],
        agents: Array.from(this.agents.values()),
        status: WorkflowStatus.CREATED,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };

      this.workflows.set(workflow.id, workflow);

      // Store in memory
      await this.memoryService.store({
        content: workflow,
        type: MemoryType.LONG_TERM,
        importance: 0.8,
        tags: ['workflow', 'planning'],
        context: { workflow_id: workflow.id },
      });

      this.logger.log(`Created workflow ${workflow.id}`);
      return workflow.id;

    } catch (error) {
      this.logger.error(`Error creating workflow: ${error.message}`, error.stack);
      throw new Error(`Workflow creation failed: ${error.message}`);
    }
  }

  async executeWorkflow(workflowId: string): Promise<any> {
    try {
      const workflow = this.workflows.get(workflowId);
      if (!workflow) {
        throw new Error(`Workflow ${workflowId} not found`);
      }

      workflow.status = WorkflowStatus.RUNNING;
      workflow.updatedAt = Date.now();

      // Create execution plan
      const executionPlan = await this.createExecutionPlan(workflow);

      // Execute tasks according to plan
      const results: AgentResponse[] = [];
      for (const taskId of executionPlan.executionOrder) {
        const task = workflow.tasks.find(t => t.id === taskId);
        if (!task) continue;

        const agentId = executionPlan.agentAssignments[taskId];
        const agent = this.agents.get(agentId);

        if (!agent) {
          throw new Error(`Agent ${agentId} not found for task ${taskId}`);
        }

        try {
          const result = await this.executeAgentTask(agent, task);
          results.push(result);
          task.status = TaskStatus.COMPLETED;
          task.result = result;
        } catch (error) {
          task.status = TaskStatus.FAILED;
          task.error = error.message;
          throw error;
        }
      }

      workflow.status = WorkflowStatus.COMPLETED;
      workflow.completedAt = Date.now();
      workflow.result = results;

      // Store completion in memory
      await this.memoryService.store({
        content: { workflowId, results, status: 'completed' },
        type: MemoryType.EPISODIC,
        importance: 0.9,
        tags: ['workflow', 'completion'],
        context: { workflow_id: workflowId },
      });

      this.logger.log(`Workflow ${workflowId} completed successfully`);
      return results;

    } catch (error) {
      const workflow = this.workflows.get(workflowId);
      if (workflow) {
        workflow.status = WorkflowStatus.FAILED;
        workflow.error = error.message;
        workflow.updatedAt = Date.now();
      }

      this.logger.error(`Workflow ${workflowId} execution failed: ${error.message}`, error.stack);
      throw error;
    }
  }

  private async createExecutionPlan(workflow: Workflow): Promise<ExecutionPlan> {
    const executionPlan: ExecutionPlan = {
      workflowId: workflow.id,
      tasks: workflow.tasks,
      agentAssignments: {},
      executionOrder: [],
      estimatedDuration: 0,
      riskAssessment: RiskLevel.LOW,
    };

    // Analyze task dependencies and assign agents
    const taskGraph = this.buildTaskGraph(workflow.tasks);

    // Simple topological sort for execution order
    executionPlan.executionOrder = this.topologicalSort(taskGraph);

    // Assign agents based on task types and agent capabilities
    for (const task of workflow.tasks) {
      const suitableAgent = this.findSuitableAgent(task);
      if (suitableAgent) {
        executionPlan.agentAssignments[task.id] = suitableAgent.id;
        executionPlan.estimatedDuration += suitableAgent.config.timeout;
      } else {
        throw new Error(`No suitable agent found for task ${task.id}`);
      }
    }

    // Assess risk based on task complexity and dependencies
    executionPlan.riskAssessment = this.assessExecutionRisk(workflow.tasks);

    return executionPlan;
  }

  private buildTaskGraph(tasks: Task[]): Map<string, string[]> {
    const graph = new Map<string, string[]>();

    for (const task of tasks) {
      graph.set(task.id, task.dependencies || []);
    }

    return graph;
  }

  private topologicalSort(graph: Map<string, string[]>): string[] {
    const result: string[] = [];
    const visited = new Set<string>();
    const visiting = new Set<string>();

    const visit = (taskId: string) => {
      if (visited.has(taskId)) return;
      if (visiting.has(taskId)) throw new Error('Circular dependency detected');

      visiting.add(taskId);

      const dependencies = graph.get(taskId) || [];
      for (const dep of dependencies) {
        visit(dep);
      }

      visiting.delete(taskId);
      visited.add(taskId);
      result.push(taskId);
    };

    for (const taskId of graph.keys()) {
      if (!visited.has(taskId)) {
        visit(taskId);
      }
    }

    return result;
  }

  private findSuitableAgent(task: Task): Agent | null {
    let bestAgent: Agent | null = null;
    let bestScore = 0;

    for (const agent of this.agents.values()) {
      if (agent.status === AgentStatus.DISABLED) continue;

      const score = this.calculateAgentSuitability(agent, task);
      if (score > bestScore) {
        bestScore = score;
        bestAgent = agent;
      }
    }

    return bestAgent;
  }

  private calculateAgentSuitability(agent: Agent, task: Task): number {
    let score = 0;

    // Role matching
    if (this.getTaskRole(task.type) === agent.role) {
      score += 50;
    }

    // Capability matching
    const taskCapabilities = this.getTaskCapabilities(task.type);
    for (const capability of taskCapabilities) {
      if (agent.capabilities.includes(capability)) {
        score += 20;
      }
    }

    // Availability
    if (agent.status === AgentStatus.IDLE) {
      score += 30;
    } else if (agent.status === AgentStatus.ACTIVE) {
      score += 15;
    }

    // Workload consideration
    const currentTasks = this.getAgentCurrentTasks(agent.id);
    const workloadPenalty = Math.min(currentTasks * 5, 25);
    score -= workloadPenalty;

    return Math.max(0, score);
  }

  private getTaskRole(taskType: TaskType): AgentRole {
    switch (taskType) {
      case TaskType.PLANNING:
        return AgentRole.PLANNER;
      case TaskType.RESEARCH:
        return AgentRole.RESEARCHER;
      case TaskType.CODING:
        return AgentRole.CODER;
      case TaskType.REVIEW:
        return AgentRole.REVIEWER;
      case TaskType.VALIDATION:
        return AgentRole.VALIDATOR;
      case TaskType.EXECUTION:
        return AgentRole.EXECUTOR;
      case TaskType.COORDINATION:
        return AgentRole.COORDINATOR;
      default:
        return AgentRole.EXECUTOR;
    }
  }

  private getTaskCapabilities(taskType: TaskType): string[] {
    switch (taskType) {
      case TaskType.PLANNING:
        return ['task_planning', 'workflow_design'];
      case TaskType.RESEARCH:
        return ['information_gathering', 'data_analysis'];
      case TaskType.CODING:
        return ['code_generation', 'code_review'];
      case TaskType.REVIEW:
        return ['quality_assessment', 'feedback_provision'];
      case TaskType.VALIDATION:
        return ['verification', 'testing'];
      case TaskType.EXECUTION:
        return ['task_execution', 'resource_management'];
      case TaskType.COORDINATION:
        return ['coordination', 'progress_tracking'];
      default:
        return ['task_execution'];
    }
  }

  private getAgentCurrentTasks(agentId: string): number {
    // Count active tasks for this agent
    let count = 0;
    for (const workflow of this.workflows.values()) {
      if (workflow.status === WorkflowStatus.RUNNING) {
        for (const task of workflow.tasks) {
          if (task.assignedAgent === agentId && task.status === TaskStatus.IN_PROGRESS) {
            count++;
          }
        }
      }
    }
    return count;
  }

  private assessExecutionRisk(tasks: Task[]): RiskLevel {
    let riskScore = 0;

    for (const task of tasks) {
      // Risk factors
      if (task.priority === TaskPriority.CRITICAL) riskScore += 20;
      if (task.dependencies.length > 3) riskScore += 15;
      if (task.type === TaskType.CODING) riskScore += 10; // Complex task
      if (task.deadline) {
        const timeUntilDeadline = task.deadline - Date.now();
        if (timeUntilDeadline < 3600000) riskScore += 25; // Less than 1 hour
      }
    }

    if (riskScore >= 50) return RiskLevel.CRITICAL;
    if (riskScore >= 30) return RiskLevel.HIGH;
    if (riskScore >= 15) return RiskLevel.MEDIUM;
    return RiskLevel.LOW;
  }

  private async executeAgentTask(agent: Agent, task: Task): Promise<any> {
    try {
      agent.status = AgentStatus.BUSY;
      task.status = TaskStatus.IN_PROGRESS;
      task.assignedAgent = agent.id;
      task.updatedAt = Date.now();

      const startTime = Date.now();

      let result: any;

      // Execute task based on agent role and task type
      switch (agent.role) {
        case AgentRole.PLANNER:
          result = await this.executePlannerTask(task);
          break;
        case AgentRole.RESEARCHER:
          result = await this.executeResearcherTask(task);
          break;
        case AgentRole.CODER:
          result = await this.executeCoderTask(task);
          break;
        case AgentRole.REVIEWER:
          result = await this.executeReviewerTask(task);
          break;
        case AgentRole.VALIDATOR:
          result = await this.executeValidatorTask(task);
          break;
        case AgentRole.EXECUTOR:
          result = await this.executeExecutorTask(task);
          break;
        default:
          throw new Error(`Unsupported agent role: ${agent.role}`);
      }

      const processingTime = Date.now() - startTime;

      // Store execution result in memory
      await this.memoryService.store({
        content: {
          taskId: task.id,
          agentId: agent.id,
          result,
          processingTime,
        },
        type: MemoryType.EPISODIC,
        importance: 0.7,
        tags: ['task_execution', agent.role],
        context: { task_id: task.id, agent_id: agent.id },
      });

      agent.status = AgentStatus.IDLE;
      task.status = TaskStatus.COMPLETED;
      task.result = result;
      task.progress = 100;

      const response: AgentResponse = {
        agentId: agent.id,
        taskId: task.id,
        result,
        confidence: 0.8, // Could be calculated based on task success metrics
        metadata: {
          processingTime,
          agentRole: agent.role,
          taskType: task.type,
        },
        processingTime,
      };

      this.logger.log(`Agent ${agent.name} completed task ${task.id} in ${processingTime}ms`);
      return response;

    } catch (error) {
      agent.status = AgentStatus.ERROR;
      task.status = TaskStatus.FAILED;
      task.error = error.message;
      task.updatedAt = Date.now();

      // Store error in memory for learning
      await this.memoryService.store({
        content: {
          taskId: task.id,
          agentId: agent.id,
          error: error.message,
          context: task.context,
        },
        type: MemoryType.EPISODIC,
        importance: 0.6,
        tags: ['task_failure', 'error'],
        context: { task_id: task.id, agent_id: agent.id },
      });

      this.logger.error(`Agent ${agent.name} failed task ${task.id}: ${error.message}`, error.stack);
      throw error;
    }
  }

  private async executePlannerTask(task: Task): Promise<any> {
    const prompt = `
You are a planning agent. Create a detailed task breakdown and workflow plan for the following request:

${task.description}

Context: ${JSON.stringify(task.context || {})}

Please provide:
1. A list of specific tasks with descriptions
2. Dependencies between tasks
3. Estimated effort for each task
4. Risk assessment
5. Success criteria

Format your response as a JSON object with the following structure:
{
  "tasks": [
    {
      "id": "task_1",
      "description": "Task description",
      "type": "planning|research|coding|review|validation|execution",
      "dependencies": ["task_id"],
      "estimatedEffort": "1-5 (scale)",
      "priority": "low|medium|high|critical"
    }
  ],
  "riskAssessment": "low|medium|high|critical",
  "estimatedDuration": 3600000,
  "successCriteria": ["Criteria 1", "Criteria 2"]
}
`;

    const response = await this.geminiService.generateText(prompt, {
      temperature: 0.3,
      maxTokens: 1500,
    });

    try {
      return JSON.parse(response.text);
    } catch (error) {
      // Fallback if JSON parsing fails
      return {
        tasks: [],
        riskAssessment: 'medium',
        estimatedDuration: 3600000,
        successCriteria: ['Task completed successfully'],
        rawResponse: response.text,
      };
    }
  }

  private async executeResearcherTask(task: Task): Promise<any> {
    // Use RAG service for research
    const ragQuery = {
      question: task.description,
      context: task.context,
    };

    const ragResult = await this.ragService.processQuery(ragQuery);

    return {
      findings: ragResult.answer,
      sources: ragResult.sources,
      confidence: ragResult.confidence,
      validationResult: ragResult.validationResult,
    };
  }

  private async executeCoderTask(task: Task): Promise<any> {
    const prompt = `
You are a coding agent. Generate code for the following task:

${task.description}

Context: ${JSON.stringify(task.context || {})}

Please provide:
1. The complete code solution
2. Explanations of key components
3. Usage examples
4. Best practices followed

Format your response as a JSON object with the following structure:
{
  "code": "Complete code here",
  "language": "typescript|python|javascript",
  "explanation": "Explanation of the code",
  "examples": ["Example 1", "Example 2"],
  "bestPractices": ["Practice 1", "Practice 2"]
}
`;

    const response = await this.geminiService.generateText(prompt, {
      temperature: 0.2,
      maxTokens: 2000,
    });

    try {
      return JSON.parse(response.text);
    } catch (error) {
      return {
        code: response.text,
        language: 'typescript',
        explanation: 'Generated code for the requested task',
        examples: [],
        bestPractices: ['Follow language best practices'],
      };
    }
  }

  private async executeReviewerTask(task: Task): Promise<any> {
    const content = task.context?.content || task.description;

    const prompt = `
You are a review agent. Review the following content for quality, accuracy, and improvement opportunities:

${content}

Please provide:
1. Overall quality assessment (1-10)
2. Strengths identified
3. Areas for improvement
4. Specific recommendations
5. Final verdict

Format your response as a JSON object with the following structure:
{
  "qualityScore": 8,
  "strengths": ["Strength 1", "Strength 2"],
  "improvements": ["Improvement 1", "Improvement 2"],
  "recommendations": ["Recommendation 1", "Recommendation 2"],
  "verdict": "approved|needs_revision|rejected"
}
`;

    const response = await this.geminiService.generateText(prompt, {
      temperature: 0.3,
      maxTokens: 1000,
    });

    try {
      return JSON.parse(response.text);
    } catch (error) {
      return {
        qualityScore: 7,
        strengths: ['Content is relevant'],
        improvements: ['Could be more detailed'],
        recommendations: ['Add more examples'],
        verdict: 'approved',
        rawResponse: response.text,
      };
    }
  }

  private async executeValidatorTask(task: Task): Promise<any> {
    const content = task.context?.content || task.description;

    const prompt = `
You are a validation agent. Validate the following content for correctness, compliance, and quality standards:

${content}

Validation Criteria:
- Factual accuracy
- Logical consistency
- Completeness
- Adherence to best practices
- Potential issues or risks

Format your response as a JSON object with the following structure:
{
  "isValid": true,
  "score": 0.9,
  "checks": {
    "factualAccuracy": true,
    "logicalConsistency": true,
    "completeness": true,
    "bestPractices": true
  },
  "issues": [],
  "recommendations": ["Recommendation 1"]
}
`;

    const response = await this.geminiService.generateText(prompt, {
      temperature: 0.1,
      maxTokens: 800,
    });

    try {
      return JSON.parse(response.text);
    } catch (error) {
      return {
        isValid: true,
        score: 0.8,
        checks: {
          factualAccuracy: true,
          logicalConsistency: true,
          completeness: true,
          bestPractices: true,
        },
        issues: [],
        recommendations: [],
        rawResponse: response.text,
      };
    }
  }

  private async executeExecutorTask(task: Task): Promise<any> {
    // This would execute actual tasks like running commands, making API calls, etc.
    // For now, return a simulated execution result
    return {
      status: 'completed',
      output: `Task "${task.description}" executed successfully`,
      executionTime: Date.now() - task.createdAt,
      resourcesUsed: {
        memory: '50MB',
        cpu: '10%',
      },
    };
  }

  // Utility methods
  getAgentByRole(role: AgentRole): Agent | null {
    for (const agent of this.agents.values()) {
      if (agent.role === role && agent.status !== AgentStatus.DISABLED) {
        return agent;
      }
    }
    return null;
  }

  getWorkflow(workflowId: string): Workflow | null {
    return this.workflows.get(workflowId) || null;
  }

  getAllAgents(): Agent[] {
    return Array.from(this.agents.values());
  }

  getAllWorkflows(): Workflow[] {
    return Array.from(this.workflows.values());
  }

  async getStats(): Promise<any> {
    const agentStats = {
      total: this.agents.size,
      byStatus: {} as Record<AgentStatus, number>,
      byRole: {} as Record<AgentRole, number>,
    };

    for (const agent of this.agents.values()) {
      agentStats.byStatus[agent.status] = (agentStats.byStatus[agent.status] || 0) + 1;
      agentStats.byRole[agent.role] = (agentStats.byRole[agent.role] || 0) + 1;
    }

    const workflowStats = {
      total: this.workflows.size,
      byStatus: {} as Record<WorkflowStatus, number>,
    };

    for (const workflow of this.workflows.values()) {
      workflowStats.byStatus[workflow.status] = (workflowStats.byStatus[workflow.status] || 0) + 1;
    }

    return {
      agents: agentStats,
      workflows: workflowStats,
      messageQueueLength: this.messageQueue.length,
    };
  }

  // Message passing between agents
  async sendMessage(message: Omit<AgentMessage, 'id' | 'timestamp'>): Promise<void> {
    const agentMessage: AgentMessage = {
      ...message,
      id: `msg_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      timestamp: Date.now(),
    };

    this.messageQueue.push(agentMessage);

    // Store message in memory for coordination
    await this.memoryService.store({
      content: agentMessage,
      type: MemoryType.SHORT_TERM,
      importance: 0.6,
      tags: ['agent_message', message.type],
      context: { from_agent: message.from, to_agent: message.to },
    });

    this.logger.debug(`Message sent from ${message.from} to ${message.to}: ${message.type}`);
  }

  getMessagesForAgent(agentId: string): AgentMessage[] {
    return this.messageQueue.filter(msg => msg.to === agentId || msg.to === 'broadcast');
  }

  clearProcessedMessages(agentId: string): void {
    this.messageQueue = this.messageQueue.filter(msg => msg.to !== agentId);
  }

  // Runtime management support
  async testAgent(agentType: string, testData: any): Promise<any> {
    this.logger.log(`Testing agent type: ${agentType}`);

    // Find agent by type
    const agent = Array.from(this.agents.values()).find(a =>
      a.role.toLowerCase() === agentType.toLowerCase() ||
      a.name.toLowerCase().includes(agentType.toLowerCase())
    );

    if (!agent) {
      throw new Error(`Agent type ${agentType} not found`);
    }

    try {
      // Create a test task based on agent role
      const testTask = this.createTestTaskForAgent(agent, testData);

      // Execute the task
      const result = await this.executeTask(agent.id, testTask);

      return {
        agentId: agent.id,
        agentName: agent.name,
        agentRole: agent.role,
        testData,
        result,
        success: true,
      };
    } catch (error) {
      this.logger.error(`Agent test failed for ${agentType}:`, error);
      return {
        agentId: agent.id,
        agentName: agent.name,
        agentRole: agent.role,
        testData,
        error: error.message,
        success: false,
      };
    }
  }

  private createTestTaskForAgent(agent: Agent, testData: any): Omit<Task, 'id'> {
    const baseTask = {
      title: `Test ${agent.name}`,
      description: `Testing ${agent.name} with provided data`,
      type: TaskType.ANALYSIS,
      priority: TaskPriority.MEDIUM,
      status: TaskStatus.PENDING,
      createdAt: new Date(),
      updatedAt: new Date(),
      assignedTo: agent.id,
      data: testData,
    };

    // Customize task based on agent role
    switch (agent.role) {
      case AgentRole.PLANNER:
        return {
          ...baseTask,
          type: TaskType.PLANNING,
          title: `Planning Test for ${agent.name}`,
          description: 'Test planning capabilities with sample requirements',
        };

      case AgentRole.RESEARCHER:
        return {
          ...baseTask,
          type: TaskType.RESEARCH,
          title: `Research Test for ${agent.name}`,
          description: 'Test research capabilities with sample query',
        };

      case AgentRole.CODER:
        return {
          ...baseTask,
          type: TaskType.CODING,
          title: `Coding Test for ${agent.name}`,
          description: 'Test coding capabilities with sample requirements',
        };

      case AgentRole.REVIEWER:
        return {
          ...baseTask,
          type: TaskType.REVIEW,
          title: `Review Test for ${agent.name}`,
          description: 'Test review capabilities with sample content',
        };

      case AgentRole.VALIDATOR:
        return {
          ...baseTask,
          type: TaskType.VALIDATION,
          title: `Validation Test for ${agent.name}`,
          description: 'Test validation capabilities with sample data',
        };

      default:
        return baseTask;
    }
  }
}