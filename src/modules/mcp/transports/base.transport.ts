import { Logger } from '@nestjs/common';
import { EventEmitter } from 'events';
import {
  MCPRequest,
  MCPResponse,
  MCPNotification,
  TransportConfig,
} from '../../../shared/interfaces/mcp.interface';

export abstract class BaseTransport extends EventEmitter {
  protected readonly logger = new Logger(this.constructor.name);
  protected connected = false;

  constructor(protected config: TransportConfig) {
    super();
  }

  abstract connect(): Promise<void>;
  abstract disconnect(): Promise<void>;
  abstract send(request: MCPRequest): Promise<MCPResponse>;
  abstract isConnected(): boolean;

  protected handleResponse(response: MCPResponse): void {
    this.emit('response', response);
  }

  protected handleNotification(notification: MCPNotification): void {
    this.emit('notification', notification);
  }

  protected handleError(error: Error): void {
    this.emit('error', error);
  }

  protected handleConnect(): void {
    this.connected = true;
    this.emit('connected');
  }

  protected handleDisconnect(): void {
    this.connected = false;
    this.emit('disconnected');
  }

  on(event: 'connected' | 'disconnected' | 'response' | 'notification' | 'error', listener: (...args: any[]) => void): this {
    super.on(event, listener);
    return this;
  }
}