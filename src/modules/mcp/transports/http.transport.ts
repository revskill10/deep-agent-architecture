import axios, { AxiosInstance, AxiosRequestConfig } from 'axios';
import { BaseTransport } from './base.transport';
import {
  MCPRequest,
  MCPResponse,
  HTTPTransportConfig,
} from '../../../shared/interfaces/mcp.interface';

export class HTTPTransport extends BaseTransport {
  private client: AxiosInstance;
  private config: HTTPTransportConfig;

  constructor(transportConfig: { type: 'http'; config: HTTPTransportConfig }) {
    super(transportConfig);
    this.config = transportConfig.config;

    this.client = axios.create({
      baseURL: this.config.baseUrl,
      timeout: this.config.timeout || 30000,
      headers: {
        'Content-Type': 'application/json',
        ...this.config.headers,
      },
    });

    // Add authentication
    if (this.config.auth) {
      this.setupAuth();
    }
  }

  private setupAuth(): void {
    switch (this.config.auth!.type) {
      case 'bearer':
        this.client.defaults.headers.common['Authorization'] = `Bearer ${this.config.auth!.token}`;
        break;
      case 'basic':
        const auth = Buffer.from(`${this.config.auth!.username}:${this.config.auth!.password}`).toString('base64');
        this.client.defaults.headers.common['Authorization'] = `Basic ${auth}`;
        break;
      case 'api-key':
        const headerName = this.config.auth!.headerName || 'X-API-Key';
        this.client.defaults.headers.common[headerName] = this.config.auth!.token;
        break;
    }
  }

  async connect(): Promise<void> {
    try {
      // Test connection with a simple request
      await this.client.get('/health');
      this.handleConnect();
      this.logger.log('HTTP transport connected successfully');
    } catch (error) {
      this.logger.error('HTTP transport connection failed', error);
      throw error;
    }
  }

  async disconnect(): Promise<void> {
    // HTTP transport doesn't maintain persistent connections
    this.handleDisconnect();
    this.logger.log('HTTP transport disconnected');
  }

  async send(request: MCPRequest): Promise<MCPResponse> {
    try {
      const axiosConfig: AxiosRequestConfig = {
        method: 'POST',
        url: '/mcp',
        data: request,
      };

      const response = await this.client.request(axiosConfig);

      const mcpResponse: MCPResponse = {
        jsonrpc: '2.0',
        id: request.id,
        result: response.data,
      };

      this.handleResponse(mcpResponse);
      return mcpResponse;
    } catch (error: any) {
      const mcpError = {
        jsonrpc: '2.0',
        id: request.id,
        error: {
          code: error.response?.status || -32000,
          message: error.message || 'HTTP request failed',
          data: error.response?.data,
        },
      };

      this.handleError(new Error(`HTTP transport error: ${error.message}`));
      return mcpError;
    }
  }

  isConnected(): boolean {
    return this.connected;
  }

  // Additional HTTP-specific methods
  async get(endpoint: string, params?: Record<string, any>): Promise<any> {
    const response = await this.client.get(endpoint, { params });
    return response.data;
  }

  async post(endpoint: string, data?: any): Promise<any> {
    const response = await this.client.post(endpoint, data);
    return response.data;
  }

  async put(endpoint: string, data?: any): Promise<any> {
    const response = await this.client.put(endpoint, data);
    return response.data;
  }

  async patch(endpoint: string, data?: any): Promise<any> {
    const response = await this.client.patch(endpoint, data);
    return response.data;
  }

  async delete(endpoint: string): Promise<any> {
    const response = await this.client.delete(endpoint);
    return response.data;
  }
}