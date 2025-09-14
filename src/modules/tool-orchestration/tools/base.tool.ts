import { ToolDefinition, ToolExecutionContext, ToolExecutionRequest, ToolExecutionResult } from '../../../shared/interfaces/tool.interface';

export interface ITool {
  definition(): ToolDefinition;
  execute(req: ToolExecutionRequest, ctx?: ToolExecutionContext): Promise<ToolExecutionResult>;
}

export abstract class BaseTool implements ITool {
  abstract definition(): ToolDefinition;

  async execute(req: ToolExecutionRequest, ctx?: ToolExecutionContext): Promise<ToolExecutionResult> {
    const startedAt = Date.now();
    try {
      const output = await this.run(req, ctx);
      const finishedAt = Date.now();
      return {
        id: req.id || `${this.definition().name}_${startedAt}`,
        tool: this.definition().name,
        success: true,
        output,
        startedAt,
        finishedAt,
        durationMs: finishedAt - startedAt,
        cost: this.definition().cost,
        metadata: {},
      };
    } catch (error: any) {
      const finishedAt = Date.now();
      return {
        id: req.id || `${this.definition().name}_${startedAt}`,
        tool: this.definition().name,
        success: false,
        error: error.message || 'Unknown error',
        startedAt,
        finishedAt,
        durationMs: finishedAt - startedAt,
        metadata: { stack: error.stack },
      };
    }
  }

  protected abstract run(req: ToolExecutionRequest, ctx?: ToolExecutionContext): Promise<any>;
}
