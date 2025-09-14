import { Injectable } from '@nestjs/common';
import { BaseTool } from './base.tool';
import { MemoryService } from '../../memory/memory.service';
import { ToolDefinition, ToolExecutionRequest } from '../../../shared/interfaces/tool.interface';
import { MemoryType } from '../../../shared/interfaces/memory.interface';

@Injectable()
export class MemoryTool extends BaseTool {
  constructor(private readonly memory: MemoryService) { super(); }

  definition(): ToolDefinition {
    return {
      name: 'memory.store',
      description: 'Store and retrieve memories from the four-tier memory system',
      tags: ['memory'],
      inputsSchema: {
        type: 'object',
        properties: {
          action: { type: 'string', enum: ['store', 'retrieve'] },
          content: { type: 'string' },
          type: { type: 'string', enum: Object.values(MemoryType) },
          importance: { type: 'number' },
          sessionId: { type: 'string' },
          tags: { type: 'array', items: { type: 'string' } },
          query: { type: 'string' }
        },
        required: ['action']
      },
      outputsSchema: { type: 'object' },
      timeoutMs: 20000,
      reliability: 0.98,
    } as any;
  }

  protected async run(req: ToolExecutionRequest): Promise<any> {
    const { action } = req.input as any;
    if (action === 'store') {
      const { content, type, importance, sessionId, tags } = req.input as any;
      return { id: await this.memory.store({ content, type, importance, sessionId, tags, context: {} }) };
    } else {
      const { query, type, sessionId, tags } = req.input as any;
      return await this.memory.retrieve({ semanticQuery: query, type, sessionId, tags });
    }
  }
}
