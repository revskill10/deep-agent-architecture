import { Injectable } from '@nestjs/common';
import axios, { AxiosRequestConfig } from 'axios';
import { BaseTool } from './base.tool';
import { ToolDefinition, ToolExecutionRequest, ToolExecutionContext } from '../../../shared/interfaces/tool.interface';

@Injectable()
export class HttpTool extends BaseTool {
  definition(): ToolDefinition {
    return {
      name: 'http.request',
      description: 'Make HTTP requests (GET, POST, PUT, DELETE)',
      tags: ['http', 'network', 'api'],
      inputsSchema: {
        type: 'object',
        properties: {
          method: { type: 'string', enum: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH'] },
          url: { type: 'string' },
          headers: { type: 'object' },
          params: { type: 'object' },
          data: { type: 'object' },
          timeoutMs: { type: 'number' }
        },
        required: ['method', 'url']
      },
      outputsSchema: { type: 'object' },
      timeoutMs: 30000,
      reliability: 0.9,
    } as any;
  }

  protected async run(req: ToolExecutionRequest, ctx?: ToolExecutionContext): Promise<any> {
    const { method, url, headers, params, data, timeoutMs } = req.input as any;

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs || this.definition().timeoutMs);

    try {
      const config: AxiosRequestConfig = {
        method,
        url,
        headers,
        params,
        data,
        signal: controller.signal,
      };

      const res = await axios.request(config);
      return { status: res.status, headers: res.headers, data: res.data };
    } finally {
      clearTimeout(timeout);
    }
  }
}
