import { Injectable, Logger } from '@nestjs/common';
import { ToolRegistryService } from './tool-registry.service';
import { GeminiService } from '../gemini/gemini.service';
import { RedisService } from '../redis/redis.service';
import { CircuitBreaker } from './circuit-breaker';
import {
  OrchestrationPlan,
  OrchestrationNode,
  ToolNode,
  ParallelNode,
  SequentialNode,
  ConditionalNode,
  ToolExecutionContext,
  ToolExecutionRequest,
  ToolExecutionResult,
  ToolSelection,
  ToolSuggestion,
  InputTemplate,
  Ref,
  Condition,
  JSONValue,
} from '../../shared/interfaces/tool.interface';

@Injectable()
export class ToolOrchestratorService {
  private readonly logger = new Logger(ToolOrchestratorService.name);
  private readonly circuitBreakers = new Map<string, CircuitBreaker>();

  constructor(
    private readonly registry: ToolRegistryService,
    private readonly gemini: GeminiService,
    private readonly redis: RedisService,
  ) {}

  async suggestPlan(goal: string, context: Record<string, any> = {}): Promise<ToolSuggestion> {
    // Try LLM-based planning first
    try {
      const prompt = `
You are a tool orchestrator. Given a goal and available tools, propose a minimal plan using parallel/sequential/conditional composition.

Available tools (name - description - tags):
${this.registry.list().map(d => `- ${d.name} — ${d.description} — [${(d.tags||[]).join(', ')}]`).join('\n')}

Goal: ${goal}
Context: ${JSON.stringify(context)}

Return JSON with shape:
{
  "selections": [{"tool":"name","score":0.0,"reason":""}],
  "plan": {
    "id": "plan_x",
    "goal": "...",
    "nodes": [
      {"kind":"sequential","id":"seq1","nodes":[
        {"kind":"tool","id":"n1","tool":"...","input":{}}
      ]}
    ]
  }
}
`;
      const res = await this.gemini.generateText(prompt, { temperature: 0.2, maxTokens: 1200 });
      const parsed = JSON.parse(res.text);
      return parsed;
    } catch (err) {
      // Fallback heuristic selection
      const selections: ToolSelection[] = [
        { tool: 'rag.query', score: 0.9, reason: 'General research and QA' },
        { tool: 'gemini.generateText', score: 0.8, reason: 'Synthesis and generation' },
      ].filter(s => !!this.registry.get(s.tool));

      const plan: OrchestrationPlan = {
        id: `plan_${Date.now()}`,
        goal,
        nodes: [
          {
            kind: 'sequential',
            id: 'seq_main',
            nodes: [
              { kind: 'tool', id: 'n_rag', tool: 'rag.query', input: { question: goal } },
              { kind: 'tool', id: 'n_gen', tool: 'gemini.generateText', input: { prompt: { $ref: 'n_rag.answer' } as any } },
            ]
          }
        ],
      };

      return { plan, selections };
    }
  }

  async executePlan(plan: OrchestrationPlan, ctx?: ToolExecutionContext): Promise<Record<string, ToolExecutionResult>> {
    const results: Record<string, ToolExecutionResult> = {};
    const start = Date.now();

    for (const node of plan.nodes) {
      await this.runNode(node, results, ctx, plan);
    }

    this.logger.log(`Executed plan ${plan.id} in ${Date.now() - start}ms`);
    return results;
  }

  private async runNode(
    node: OrchestrationNode,
    results: Record<string, ToolExecutionResult>,
    ctx: ToolExecutionContext | undefined,
    plan: OrchestrationPlan,
  ): Promise<void> {
    switch (node.kind) {
      case 'tool':
        results[node.id] = await this.runToolNode(node as ToolNode, results, ctx, plan);
        await this.publishProgress(ctx?.meta?.requestId, node.id, results[node.id]);
        return;
      case 'parallel':
        await this.runParallelNode(node as ParallelNode, results, ctx, plan);
        return;
      case 'sequential':
        await this.runSequentialNode(node as SequentialNode, results, ctx, plan);
        return;
      case 'conditional':
        await this.runConditionalNode(node as ConditionalNode, results, ctx, plan);
        return;
    }
  }

  private async runToolNode(
    node: ToolNode,
    results: Record<string, ToolExecutionResult>,
    ctx: ToolExecutionContext | undefined,
    plan: OrchestrationPlan,
  ): Promise<ToolExecutionResult> {
    const tool = this.registry.get(node.tool);
    if (!tool) throw new Error(`Tool not found: ${node.tool}`);

    const breaker = this.getBreaker(node.tool);
    if (!breaker.canExecute()) {
      throw new Error(`Circuit open for tool ${node.tool}`);
    }

    const req: ToolExecutionRequest = {
      id: `${node.id}`,
      tool: node.tool,
      input: this.resolveInput(node.input, results),
    };

    const timeoutMs = node.timeoutMs || tool.definition().timeoutMs || 60000;

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const result = await tool.execute(req, { ...ctx, abortSignal: controller.signal });
      breaker.recordSuccess();
      return result;
    } catch (err: any) {
      breaker.recordFailure();
      const failure: ToolExecutionResult = {
        id: req.id!, tool: req.tool, success: false, error: err.message || 'Tool failed',
        startedAt: Date.now(), finishedAt: Date.now(), durationMs: 0,
        metadata: { stack: err.stack }
      };
      return failure;
    } finally {
      clearTimeout(timeout);
    }
  }

  private async runParallelNode(
    node: ParallelNode,
    results: Record<string, ToolExecutionResult>,
    ctx: ToolExecutionContext | undefined,
    plan: OrchestrationPlan,
  ): Promise<void> {
    const concurrency = node.concurrency || node.nodes.length;
    const queue = [...node.nodes];
    const running: Promise<void>[] = [];

    const runNext = async () => {
      const next = queue.shift();
      if (!next) return;
      await this.runNode(next, results, ctx, plan);
      await runNext();
    };

    for (let i = 0; i < concurrency; i++) {
      running.push(runNext());
    }

    await Promise.allSettled(running);
  }

  private async runSequentialNode(
    node: SequentialNode,
    results: Record<string, ToolExecutionResult>,
    ctx: ToolExecutionContext | undefined,
    plan: OrchestrationPlan,
  ): Promise<void> {
    for (const child of node.nodes) {
      await this.runNode(child, results, ctx, plan);
    }
  }

  private async runConditionalNode(
    node: ConditionalNode,
    results: Record<string, ToolExecutionResult>,
    ctx: ToolExecutionContext | undefined,
    plan: OrchestrationPlan,
  ): Promise<void> {
    const cond = this.evaluateCondition(node.condition, results);
    if (cond) {
      await this.runNode(node.ifTrue, results, ctx, plan);
    } else if (node.ifFalse) {
      await this.runNode(node.ifFalse, results, ctx, plan);
    }
  }

  private resolveInput(input: any, results: Record<string, ToolExecutionResult>): any {
    if (typeof input !== 'object' || input === null) return input;

    if (this.isRef(input)) {
      return this.resolveRef(input as Ref, results);
    }

    if (Array.isArray(input)) {
      return input.map(v => this.resolveInput(v, results));
    }

    const out: any = {};
    for (const [k, v] of Object.entries(input as InputTemplate)) {
      if (this.isRef(v)) {
        out[k] = this.resolveRef(v as Ref, results);
      } else if (typeof v === 'object' && v !== null) {
        out[k] = this.resolveInput(v, results);
      } else {
        out[k] = v as JSONValue;
      }
    }
    return out;
  }

  private isRef(v: any): v is Ref {
    return typeof v === 'object' && v !== null && '$ref' in v;
  }

  private resolveRef(ref: Ref, results: Record<string, ToolExecutionResult>): any {
    const [nodeId, ...pathParts] = ref.$ref.split('.');
    const res = results[nodeId];
    if (!res) return undefined;
    const path = pathParts.join('.');
    const source: any = res.success ? res.output : { error: res.error, metadata: res.metadata };
    return this.getByPath(source, path);
  }

  private getByPath(obj: any, path: string): any {
    if (!path) return obj;
    const parts = path.split('.');
    let current = obj;
    for (const p of parts) {
      if (current == null) return undefined;
      current = current[p];
    }
    return current;
  }

  private evaluateCondition(cond: Condition, results: Record<string, ToolExecutionResult>): boolean {
    if (cond.type === 'success') {
      if (!cond.from) return false;
      return !!results[cond.from]?.success;
    }

    const res = cond.from ? results[cond.from] : undefined;
    if (!res) return false;

    let source: any;
    switch (cond.source) {
      case 'metadata': source = res.metadata; break;
      case 'error': source = { error: res.error }; break;
      default: source = res.output; break;
    }

    const value = this.getByPath(source, cond.path || '');

    switch (cond.type) {
      case 'equals': return value === cond.value;
      case 'contains': return typeof value === 'string' && typeof cond.value === 'string' && value.includes(cond.value);
      case 'gt': return Number(value) > Number(cond.value);
      case 'lt': return Number(value) < Number(cond.value);
      case 'regex': return typeof value === 'string' && !!new RegExp(String(cond.value)).test(value);
      case 'exists': return value !== undefined && value !== null;
      default: return false;
    }
  }

  private getBreaker(toolName: string): CircuitBreaker {
    if (!this.circuitBreakers.has(toolName)) {
      this.circuitBreakers.set(toolName, new CircuitBreaker());
    }
    return this.circuitBreakers.get(toolName)!;
  }

  private async publishProgress(requestId: string | undefined, nodeId: string, result: ToolExecutionResult) {
    if (!requestId) return;
    try {
      await this.redis.publish(`orchestrator:progress:${requestId}`, JSON.stringify({ nodeId, result }));
    } catch {}
  }

  // Runtime management support
  async testTool(category: string, testData: any): Promise<any> {
    this.logger.log(`Testing tool category: ${category}`);

    // Find available tool in category
    const tool = this.toolRegistry.getToolsByCategory(category)[0];

    if (!tool) {
      throw new Error(`No tool found in category ${category}`);
    }

    try {
      // Create a simple execution plan for testing
      const testPlan: ExecutionPlan = {
        id: `test_${Date.now()}`,
        nodes: [
          {
            id: 'test_node',
            tool: tool.name,
            parameters: testData,
            dependencies: [],
          },
        ],
        edges: [],
      };

      // Execute the test
      const result = await this.executePlan(testPlan);

      return {
        toolName: tool.name,
        category,
        testData,
        result: result.results['test_node'],
        success: true,
      };
    } catch (error) {
      this.logger.error(`Tool test failed for category ${category}:`, error);
      return {
        toolName: tool.name,
        category,
        testData,
        error: error.message,
        success: false,
      };
    }
  }
}
