export interface MCPServer {
  name: string;
  description?: string;
  version?: string;
  capabilities: ServerCapability[];
  tools: MCPTool[];
  resources?: MCPResource[];
  prompts?: MCPPrompt[];
  transport: TransportConfig;
  status: 'connected' | 'disconnected' | 'error';
  lastHeartbeat?: number;
}

export interface ServerCapability {
  type: 'tools' | 'resources' | 'prompts' | 'logging' | 'sampling';
  supported?: boolean;
}

export interface MCPTool {
  name: string;
  description: string;
  inputSchema: JSONSchema;
  annotations?: ToolAnnotations;
}

export interface ToolAnnotations {
  title?: string;
  readOnlyHint?: boolean;
  destructiveHint?: boolean;
  idempotentHint?: boolean;
}

export interface MCPResource {
  uri: string;
  name: string;
  description?: string;
  mimeType?: string;
}

export interface MCPPrompt {
  name: string;
  description?: string;
  arguments?: PromptArgument[];
}

export interface PromptArgument {
  name: string;
  description?: string;
  required?: boolean;
}

export interface TransportConfig {
  type: 'http' | 'stdio' | 'sse';
  config: HTTPTransportConfig | StdioTransportConfig | SSETransportConfig;
}

export interface HTTPTransportConfig {
  baseUrl: string;
  headers?: Record<string, string>;
  timeout?: number;
  auth?: {
    type: 'bearer' | 'basic' | 'api-key';
    token?: string;
    username?: string;
    password?: string;
    headerName?: string;
  };
}

export interface StdioTransportConfig {
  command: string;
  args?: string[];
  env?: Record<string, string>;
  cwd?: string;
}

export interface SSETransportConfig {
  url: string;
  headers?: Record<string, string>;
  reconnectInterval?: number;
}

export interface JSONSchema {
  type: string;
  properties?: Record<string, JSONSchema>;
  required?: string[];
  items?: JSONSchema;
  enum?: any[];
  description?: string;
  default?: any;
  [key: string]: any;
}

export interface MCPRequest {
  jsonrpc: '2.0';
  id: string | number;
  method: string;
  params?: any;
}

export interface MCPResponse {
  jsonrpc: '2.0';
  id: string | number;
  result?: any;
  error?: MCPError;
}

export interface MCPError {
  code: number;
  message: string;
  data?: any;
}

export interface MCPNotification {
  jsonrpc: '2.0';
  method: string;
  params?: any;
}

// Tool execution interfaces
export interface ToolCallRequest {
  name: string;
  arguments: Record<string, any>;
}

export interface ToolCallResult {
  content: ToolResultContent[];
  isError?: boolean;
}

export interface ToolResultContent {
  type: 'text' | 'image' | 'resource';
  text?: string;
  data?: string;
  mimeType?: string;
  resource?: {
    uri: string;
    mimeType?: string;
  };
}

// Resource interfaces
export interface ResourceRequest {
  uri: string;
}

export interface ResourceResponse {
  contents: ResourceContent[];
}

export interface ResourceContent {
  uri: string;
  mimeType?: string;
  text?: string;
  blob?: string;
}

// Prompt interfaces
export interface PromptRequest {
  name: string;
  arguments?: Record<string, any>;
}

export interface PromptResponse {
  description?: string;
  messages: PromptMessage[];
}

export interface PromptMessage {
  role: 'user' | 'assistant';
  content: PromptContent;
}

export interface PromptContent {
  type: 'text' | 'image';
  text?: string;
  data?: string;
  mimeType?: string;
}

// MCP Client interfaces
export interface MCPClientConfig {
  serverName: string;
  transport: TransportConfig;
  autoReconnect?: boolean;
  reconnectDelay?: number;
  requestTimeout?: number;
}

export interface MCPGatewayConfig {
  port: number;
  host: string;
  cors?: boolean;
  auth?: {
    enabled: boolean;
    secret: string;
  };
  rateLimit?: {
    enabled: boolean;
    windowMs: number;
    maxRequests: number;
  };
}