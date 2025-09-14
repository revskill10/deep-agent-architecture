import { EventSource } from 'eventsource';
import { BaseTransport } from './base.transport';
import {
  MCPRequest,
  MCPResponse,
  MCPNotification,
  SSETransportConfig,
} from '../../../shared/interfaces/mcp.interface';

export class SSETransport extends BaseTransport {
  private eventSource: EventSource | null = null;
  private config: SSETransportConfig;
  private requestId = 0;
  private pendingRequests = new Map<string | number, {
    resolve: (value: MCPResponse) => void;
    reject: (error: Error) => void;
    timeout: NodeJS.Timeout;
  }>();
  private reconnectTimer: NodeJS.Timeout | null = null;

  constructor(transportConfig: { type: 'sse'; config: SSETransportConfig }) {
    super(transportConfig);
    this.config = transportConfig.config;
  }

  async connect(): Promise<void> {
    try {
      const headers = {
        'Content-Type': 'application/json',
        ...this.config.headers,
      };

      this.eventSource = new EventSource(this.config.url, { headers });

      this.setupEventHandlers();
      this.logger.log(`SSE transport connecting to ${this.config.url}`);
    } catch (error) {
      this.logger.error('SSE transport connection failed', error);
      throw error;
    }
  }

  async disconnect(): Promise<void> {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }

    if (this.eventSource) {
      this.eventSource.close();
      this.eventSource = null;
    }

    // Reject all pending requests
    for (const [id, { reject, timeout }] of this.pendingRequests) {
      clearTimeout(timeout);
      reject(new Error('Transport disconnected'));
    }
    this.pendingRequests.clear();

    this.handleDisconnect();
    this.logger.log('SSE transport disconnected');
  }

  async send(request: MCPRequest): Promise<MCPResponse> {
    if (!this.eventSource || !this.connected) {
      throw new Error('Transport not connected');
    }

    return new Promise<MCPResponse>((resolve, reject) => {
      const message = JSON.stringify(request);
      const timeout = setTimeout(() => {
        this.pendingRequests.delete(request.id);
        reject(new Error(`Request timeout for ${request.method}`));
      }, 30000); // 30 second timeout

      this.pendingRequests.set(request.id, { resolve, reject, timeout });

      try {
        // Send request via HTTP POST to the SSE endpoint
        fetch(this.config.url.replace('/sse', '/mcp'), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...this.config.headers,
          },
          body: message,
        }).catch(error => {
          clearTimeout(timeout);
          this.pendingRequests.delete(request.id);
          reject(error);
        });
      } catch (error) {
        clearTimeout(timeout);
        this.pendingRequests.delete(request.id);
        reject(error as Error);
      }
    });
  }

  isConnected(): boolean {
    return this.connected && this.eventSource !== null && this.eventSource.readyState === EventSource.OPEN;
  }

  private setupEventHandlers(): void {
    if (!this.eventSource) return;

    this.eventSource.onopen = () => {
      this.handleConnect();
      this.logger.log('SSE transport connected successfully');
    };

    this.eventSource.onmessage = (event) => {
      this.handleSSEMessage(event.data);
    };

    this.eventSource.onerror = (error) => {
      this.logger.error('SSE transport error', error);
      this.handleError(new Error('SSE connection error'));
      this.scheduleReconnect();
    };

    this.eventSource.onclose = () => {
      this.logger.log('SSE transport closed');
      this.handleDisconnect();
      this.scheduleReconnect();
    };
  }

  private handleSSEMessage(data: string): void {
    try {
      const message = JSON.parse(data);

      if (message.jsonrpc === '2.0') {
        if (message.id !== undefined) {
          // This is a response
          this.handleResponseMessage(message);
        } else {
          // This is a notification
          this.handleNotificationMessage(message);
        }
      }
    } catch (error) {
      this.logger.warn(`Failed to parse SSE message: ${data}`, error);
    }
  }

  private handleResponseMessage(message: MCPResponse): void {
    const pending = this.pendingRequests.get(message.id);
    if (pending) {
      clearTimeout(pending.timeout);
      this.pendingRequests.delete(message.id);

      if (message.error) {
        pending.reject(new Error(`MCP Error ${message.error.code}: ${message.error.message}`));
      } else {
        pending.resolve(message);
      }
    }

    this.handleResponse(message);
  }

  private handleNotificationMessage(message: MCPNotification): void {
    this.handleNotification(message);
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimer) return;

    const delay = this.config.reconnectInterval || 5000;
    this.logger.log(`Scheduling SSE reconnect in ${delay}ms`);

    this.reconnectTimer = setTimeout(async () => {
      this.reconnectTimer = null;
      try {
        await this.connect();
      } catch (error) {
        this.logger.error('SSE reconnect failed', error);
        this.scheduleReconnect();
      }
    }, delay);
  }

  // Additional SSE-specific methods
  getConnectionInfo(): { url: string; readyState: number } | null {
    if (!this.eventSource) return null;

    return {
      url: this.config.url,
      readyState: this.eventSource.readyState,
    };
  }

  async forceReconnect(): Promise<void> {
    await this.disconnect();
    await this.connect();
  }
}