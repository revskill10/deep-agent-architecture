import { Injectable } from '@nestjs/common';
import { BaseTool } from './base.tool';
import { VectorStoreService } from '../../vector-store/vector-store.service';
import { ToolDefinition, ToolExecutionRequest } from '../../../shared/interfaces/tool.interface';

@Injectable()
export class VectorSearchTool extends BaseTool {
  constructor(private readonly vector: VectorStoreService) { super(); }

  definition(): ToolDefinition {
    return {
      name: 'vector.search',
      description: 'Perform semantic vector similarity search',
      tags: ['vector', 'search', 'semantic'],
      inputsSchema: {
        type: 'object',
        properties: {
          query: { type: 'string' },
          collection: { type: 'string' },
          limit: { type: 'number' },
          threshold: { type: 'number' },
          includeMetadata: { type: 'boolean' },
        },
        required: ['query']
      },
      outputsSchema: { type: 'array' },
      timeoutMs: 30000,
      reliability: 0.95,
    } as any;
  }

  protected async run(req: ToolExecutionRequest): Promise<any> {
    const { query, collection, limit, threshold, includeMetadata } = req.input as any;
    return await this.vector.search({
      query,
      options: { limit, threshold, includeMetadata }
    }, collection);
  }
}
