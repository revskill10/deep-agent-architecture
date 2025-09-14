import { spawn, ChildProcess } from 'child_process';
import { BaseTransport } from './base.transport';
import {
  MCPRequest,
  MCPResponse,
  MCPNotification,
  StdioTransportConfig,
} from '../../../shared/interfaces/mcp.interface';

export class StdioTransport extends BaseTransport {
  private process: ChildProcess | null = null;
  private config: StdioTransportConfig;
  private requestId = 0;
  private pendingRequests = new Map<string | number, {
    resolve: (value: MCPResponse) => void;
    reject: (error: Error) => void;
    timeout: NodeJS.Timeout;
  }>();

  constructor(transportConfig: { type: 'stdio'; config: StdioTransportConfig }) {
    super(transportConfig);
    this.config = transportConfig.config;
  }

  async connect(): Promise<void> {
    try {
      this.process = spawn(this.config.command, this.config.args || [], {
        cwd: this.config.cwd,
        env: { ...process.env, ...this.config.env },
        stdio: ['pipe', 'pipe', 'pipe'],
      });

      this.setupProcessHandlers();
      this.handleConnect();
      this.logger.log(`Stdio transport connected to ${this.config.command}`);
    } catch (error) {
      this.logger.error('Stdio transport connection failed', error);
      throw error;
    }
  }

  async disconnect(): Promise<void> {
    if (this.process) {
      this.process.kill();
      this.process = null;
    }

    // Reject all pending requests
    for (const [id, { reject, timeout }] of this.pendingRequests) {
      clearTimeout(timeout);
      reject(new Error('Transport disconnected'));
    }
    this.pendingRequests.clear();

    this.handleDisconnect();
    this.logger.log('Stdio transport disconnected');
  }

  async send(request: MCPRequest): Promise<MCPResponse> {
    if (!this.process || !this.connected) {
      throw new Error('Transport not connected');
    }

    return new Promise<MCPResponse>((resolve, reject) => {
      const message = JSON.stringify(request) + '\n';
      const timeout = setTimeout(() => {
        this.pendingRequests.delete(request.id);
        reject(new Error(`Request timeout for ${request.method}`));
      }, 30000); // 30 second timeout

      this.pendingRequests.set(request.id, { resolve, reject, timeout });

      try {
        this.process!.stdin!.write(message);
      } catch (error) {
        clearTimeout(timeout);
        this.pendingRequests.delete(request.id);
        reject(error as Error);
      }
    });
  }

  isConnected(): boolean {
    return this.connected && this.process !== null && !this.process.killed;
  }

  private setupProcessHandlers(): void {
    if (!this.process) return;

    this.process.stdout?.on('data', (data) => {
      this.handleStdout(data);
    });

    this.process.stderr?.on('data', (data) => {
      this.logger.warn(`Stdio process stderr: ${data.toString()}`);
    });

    this.process.on('close', (code) => {
      this.logger.log(`Stdio process exited with code ${code}`);
      this.handleDisconnect();
    });

    this.process.on('error', (error) => {
      this.logger.error('Stdio process error', error);
      this.handleError(error);
    });
  }

  private handleStdout(data: Buffer): void {
    const lines = data.toString().trim().split('\n');

    for (const line of lines) {
      if (!line.trim()) continue;

      try {
        const message = JSON.parse(line);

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
        this.logger.warn(`Failed to parse MCP message: ${line}`, error);
      }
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

  // Additional stdio-specific methods
  getProcessInfo(): { pid: number; command: string; args: string[] } | null {
    if (!this.process) return null;

    return {
      pid: this.process.pid!,
      command: this.config.command,
      args: this.config.args || [],
    };
  }

  async restartProcess(): Promise<void> {
    await this.disconnect();
    await this.connect();
  }
}