import { Processor, WorkerHost, OnWorkerEvent } from '@nestjs/bull';
import { Injectable, Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { MultiAgentService } from '../../multi-agent/multi-agent.service';
import { MemoryService } from '../../memory/memory.service';
import { ToolOrchestratorService } from '../../tool-orchestration/tool-orchestrator.service';

@Injectable()
@Processor('agent-jobs')
export class AgentJobProcessor extends WorkerHost {
  private readonly logger = new Logger(AgentJobProcessor.name);

  constructor(
    private multiAgentService: MultiAgentService,
    private memoryService: MemoryService,
    private toolOrchestrator: ToolOrchestratorService,
  ) {
    super();
  }

  async process(job: Job<any>): Promise<any> {
    const { data } = job;
    this.logger.log(`Processing agent job ${job.id}: ${data.goal?.substring(0, 50)}...`);

    try {
      await job.updateProgress(10);

      // Create or retrieve session memory
      let sessionMemory = null;
      if (data.sessionId) {
        sessionMemory = await this.memoryService.getShortTermMemory(data.sessionId);
      }

      await job.updateProgress(20);

      // Create multi-agent workflow for the goal
      const workflow = await this.multiAgentService.createWorkflow(data.goal, {
        context: data.context || {},
        memory: sessionMemory,
        priority: data.priority || 'medium',
        timeout: data.timeout,
      });

      await job.updateProgress(30);

      // Execute the workflow
      const result = await this.multiAgentService.executeWorkflow(workflow.id, {
        onProgress: (progress) => {
          job.updateProgress(30 + Math.round(progress * 0.6));
        },
        onStepComplete: (step, result) => {
          this.logger.debug(`Step ${step.name} completed: ${JSON.stringify(result).substring(0, 100)}`);
        },
      });

      await job.updateProgress(90);

      // Store results in memory if session exists
      if (data.sessionId) {
        await this.memoryService.storeShortTermMemory(data.sessionId, {
          type: 'agent_result',
          goal: data.goal,
          result: result,
          timestamp: new Date(),
          importance: this.calculateImportance(result),
        });

        // Consolidate memory if needed
        await this.memoryService.consolidateMemory(data.sessionId);
      }

      await job.updateProgress(100);

      this.logger.log(`Agent job ${job.id} completed successfully`);
      return result;

    } catch (error) {
      this.logger.error(`Agent job ${job.id} failed:`, error);
      throw error;
    }
  }

  async processAgentWorkflow(job: Job<any>): Promise<any> {
    const { data } = job;
    this.logger.log(`Processing agent workflow job ${job.id}: ${data.name}`);

    try {
      await job.updateProgress(10);

      // Execute individual workflow step
      const result = await this.executeWorkflowStep(data);

      await job.updateProgress(100);

      this.logger.log(`Agent workflow step ${job.id} completed: ${data.name}`);
      return result;

    } catch (error) {
      this.logger.error(`Agent workflow step ${job.id} failed:`, error);
      throw error;
    }
  }

  private async executeWorkflowStep(stepData: any): Promise<any> {
    const { name, data: stepParams } = stepData;

    switch (name) {
      case 'research':
        return await this.toolOrchestrator.executeTool('rag', {
          query: stepParams.query,
          sources: stepParams.sources,
        });

      case 'analyze':
        return await this.toolOrchestrator.executeTool('gemini', {
          prompt: stepParams.prompt,
          context: stepParams.context,
        });

      case 'execute':
        return await this.toolOrchestrator.executeTool('memory', {
          action: 'store',
          data: stepParams.data,
          type: stepParams.type,
        });

      case 'validate':
        return await this.toolOrchestrator.executeTool('gemini', {
          prompt: `Validate the following result: ${JSON.stringify(stepParams.result)}`,
          validationRules: stepParams.validationRules,
        });

      default:
        throw new Error(`Unknown workflow step: ${name}`);
    }
  }

  private calculateImportance(result: any): number {
    // Calculate importance based on result characteristics
    let importance = 0.5; // default medium importance

    if (result.confidence && result.confidence > 0.8) {
      importance += 0.2;
    }

    if (result.sources && result.sources.length > 3) {
      importance += 0.1;
    }

    if (result.complexity && result.complexity === 'high') {
      importance += 0.2;
    }

    return Math.min(1.0, importance);
  }

  @OnWorkerEvent('completed')
  onCompleted(job: Job<any>) {
    this.logger.log(`Job ${job.id} completed successfully`);
  }

  @OnWorkerEvent('failed')
  onFailed(job: Job<any>, err: Error) {
    this.logger.error(`Job ${job.id} failed with error: ${err.message}`);
  }

  @OnWorkerEvent('active')
  onActive(job: Job<any>) {
    this.logger.debug(`Job ${job.id} is now active`);
  }
}