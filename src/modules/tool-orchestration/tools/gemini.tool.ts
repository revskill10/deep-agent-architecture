import { Injectable } from '@nestjs/common';
import { GeminiService } from '../../gemini/gemini.service';
import { BaseTool } from './base.tool';
import { ToolDefinition, ToolExecutionRequest, ToolExecutionContext } from '../../../shared/interfaces/tool.interface';

@Injectable()
export class GeminiTool extends BaseTool {
  constructor(private readonly gemini: GeminiService) { super(); }

  definition(): ToolDefinition {
    return {
      name: 'gemini.generateText',
      description: 'Generate text using Google Gemini',
      tags: ['ai', 'generation'],
      inputsSchema: {
        type: 'object',
        properties: {
          prompt: { type: 'string' },
          temperature: { type: 'number' },
          maxTokens: { type: 'number' },
          model: { type: 'string' },
        },
        required: ['prompt']
      },
      outputsSchema: { type: 'object', properties: { text: { type: 'string' } } },
      timeoutMs: 60000,
      reliability: 0.95,
    } as any;
  }

  protected async run(req: ToolExecutionRequest, ctx?: ToolExecutionContext): Promise<any> {
    const { prompt, temperature, maxTokens, model } = req.input as any;
    const result = await this.gemini.generateText(prompt, { temperature, maxTokens, model });
    return { text: result.text, candidates: result.candidates, usage: result.usageMetadata };
  }
}
