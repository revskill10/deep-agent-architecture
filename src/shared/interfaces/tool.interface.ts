export type JSONValue = string | number | boolean | null | JSONObject | JSONArray;
export interface JSONObject { [key: string]: JSONValue }
export interface JSONArray extends Array<JSONValue> {}

export interface ToolDefinition {
  name: string;
  version?: string;
  description: string;
  tags?: string[];
  inputsSchema?: JSONObject;
  outputsSchema?: JSONObject;
  timeoutMs?: number;
  cost?: number;
  reliability?: number;
}

export interface ToolContextMeta {
  requestId?: string;
  sessionId?: string;
  userId?: string;
  correlationId?: string;
}

export interface ToolExecutionContext {
  meta?: ToolContextMeta;
  abortSignal?: AbortSignal;
  deadlineMs?: number;
  resources?: {
    maxCpuPct?: number;
    maxMemoryMb?: number;
  };
}

export interface ToolExecutionRequest {
  id?: string;
  tool: string;
  input: JSONObject;
}

export interface ToolExecutionResult {
  id: string;
  tool: string;
  success: boolean;
  output?: JSONValue;
  error?: string;
  startedAt: number;
  finishedAt: number;
  durationMs: number;
  tokensUsed?: number;
  cost?: number;
  metadata?: JSONObject;
}

export interface Condition {
  type: 'equals' | 'contains' | 'gt' | 'lt' | 'regex' | 'exists' | 'success';
  from?: string;
  source?: 'output' | 'metadata' | 'error';
  path?: string;
  value?: JSONValue | RegExp;
}

export type OrchestrationNode = ToolNode | ParallelNode | SequentialNode | ConditionalNode;

export interface ToolNode {
  kind: 'tool';
  id: string;
  tool: string;
  input: JSONObject | InputTemplate;
  timeoutMs?: number;
}

export interface InputTemplate {
  [key: string]: JSONValue | Ref;
}

export interface Ref {
  $ref: string; // format: nodeId.path.to.value
}

export interface ParallelNode {
  kind: 'parallel';
  id: string;
  nodes: OrchestrationNode[];
  concurrency?: number;
}

export interface SequentialNode {
  kind: 'sequential';
  id: string;
  nodes: OrchestrationNode[];
}

export interface ConditionalNode {
  kind: 'conditional';
  id: string;
  condition: Condition;
  ifTrue: OrchestrationNode;
  ifFalse?: OrchestrationNode;
}

export interface OrchestrationPlan {
  id: string;
  goal: string;
  nodes: OrchestrationNode[];
  timeoutMs?: number;
}

export interface ToolSelection {
  tool: string;
  score: number;
  reason?: string;
}

export interface ToolSuggestion {
  plan: OrchestrationPlan;
  selections: ToolSelection[];
}
