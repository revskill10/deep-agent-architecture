import { Injectable } from '@nestjs/common';
import { ITool } from './tools/base.tool';
import { GeminiTool } from './tools/gemini.tool';
import { RagTool } from './tools/rag.tool';
import { VectorSearchTool } from './tools/vector-search.tool';
import { MemoryTool } from './tools/memory.tool';
import { HttpTool } from './tools/http.tool';

@Injectable()
export class ToolRegistryService {
  private readonly tools = new Map<string, ITool>();

  constructor(
    private readonly geminiTool: GeminiTool,
    private readonly ragTool: RagTool,
    private readonly vectorSearchTool: VectorSearchTool,
    private readonly memoryTool: MemoryTool,
    private readonly httpTool: HttpTool,
  ) {
    this.registerDefaults();
  }

  private registerDefaults() {
    this.register(this.geminiTool);
    this.register(this.ragTool);
    this.register(this.vectorSearchTool);
    this.register(this.memoryTool);
    this.register(this.httpTool);
  }

  register(tool: ITool) {
    const def = tool.definition();
    this.tools.set(def.name, tool);
  }

  get(name: string): ITool | undefined {
    return this.tools.get(name);
  }

  list() {
    return Array.from(this.tools.values()).map(t => t.definition());
  }
}
