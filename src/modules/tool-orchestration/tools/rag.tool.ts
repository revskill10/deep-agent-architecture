import { Injectable } from '@nestjs/common';
import { BaseTool } from './base.tool';
import { RagService } from '../../rag/rag.service';
import { ToolDefinition, ToolExecutionRequest } from '../../../shared/interfaces/tool.interface';

@Injectable()
export class RagTool extends BaseTool {
  constructor(private readonly rag: RagService) { super(); }

  definition(): ToolDefinition {
    return {
      name: 'rag.query',
      description: 'Answer a question using agentic RAG over memory and vector sources',
      tags: ['rag', 'retrieval', 'qa'],
      inputsSchema: {
        type: 'object',
        properties: {
          question: { type: 'string' },
          context: { type: 'string' },
          history: { type: 'array', items: { type: 'string' } },
        },
        required: ['question']
      },
      outputsSchema: { type: 'object' },
      timeoutMs: 60000,
      reliability: 0.9,
    } as any;
  }

  protected async run(req: ToolExecutionRequest): Promise<any> {
    const { question, context, history } = req.input as any;
    return await this.rag.processQuery({ question, context, history });
  }
}
