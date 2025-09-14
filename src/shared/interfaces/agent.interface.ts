export interface Agent {
  id: string;
  name: string;
  role: AgentRole;
  capabilities: string[];
  config: AgentConfig;
  status: AgentStatus;
}

export enum AgentRole {
  PLANNER = 'planner',
  RESEARCHER = 'researcher',
  CODER = 'coder',
  REVIEWER = 'reviewer',
  VALIDATOR = 'validator',
  EXECUTOR = 'executor',
  COORDINATOR = 'coordinator',
}

export enum AgentStatus {
  IDLE = 'idle',
  ACTIVE = 'active',
  BUSY = 'busy',
  ERROR = 'error',
  DISABLED = 'disabled',
}

export interface AgentConfig {
  maxConcurrentTasks: number;
  timeout: number;
  retryAttempts: number;
  specialization: Record<string, any>;
  collaborationRules: CollaborationRule[];
}

export interface CollaborationRule {
  withRole: AgentRole;
  strategy: 'sequential' | 'parallel' | 'conditional';
  condition?: string;
  priority: number;
}

export interface Task {
  id: string;
  description: string;
  type: TaskType;
  priority: TaskPriority;
  status: TaskStatus;
  assignedAgent?: string;
  dependencies: string[];
  context: Record<string, any>;
  createdAt: number;
  updatedAt: number;
  deadline?: number;
  progress: number;
  result?: any;
  error?: string;
}

export enum TaskType {
  PLANNING = 'planning',
  RESEARCH = 'research',
  CODING = 'coding',
  REVIEW = 'review',
  VALIDATION = 'validation',
  EXECUTION = 'execution',
  COORDINATION = 'coordination',
}

export enum TaskPriority {
  LOW = 'low',
  MEDIUM = 'medium',
  HIGH = 'high',
  CRITICAL = 'critical',
}

export enum TaskStatus {
  PENDING = 'pending',
  ASSIGNED = 'assigned',
  IN_PROGRESS = 'in_progress',
  COMPLETED = 'completed',
  FAILED = 'failed',
  CANCELLED = 'cancelled',
}

export interface AgentMessage {
  id: string;
  from: string;
  to: string;
  type: MessageType;
  content: any;
  timestamp: number;
  correlationId?: string;
  metadata?: Record<string, any>;
}

export enum MessageType {
  TASK_ASSIGNMENT = 'task_assignment',
  TASK_UPDATE = 'task_update',
  COLLABORATION_REQUEST = 'collaboration_request',
  RESULT_SHARING = 'result_sharing',
  STATUS_UPDATE = 'status_update',
  ERROR_REPORT = 'error_report',
  COORDINATION = 'coordination',
}

export interface Workflow {
  id: string;
  name: string;
  description: string;
  tasks: Task[];
  agents: Agent[];
  status: WorkflowStatus;
  createdAt: number;
  updatedAt: number;
  completedAt?: number;
  result?: any;
  error?: string;
}

export enum WorkflowStatus {
  CREATED = 'created',
  RUNNING = 'running',
  COMPLETED = 'completed',
  FAILED = 'failed',
  CANCELLED = 'cancelled',
}

export interface ExecutionPlan {
  workflowId: string;
  tasks: Task[];
  agentAssignments: Record<string, string>; // taskId -> agentId
  executionOrder: string[]; // taskIds in execution order
  estimatedDuration: number;
  riskAssessment: RiskLevel;
}

export enum RiskLevel {
  LOW = 'low',
  MEDIUM = 'medium',
  HIGH = 'high',
  CRITICAL = 'critical',
}

export interface AgentResponse {
  agentId: string;
  taskId: string;
  result: any;
  confidence: number;
  metadata: Record<string, any>;
  processingTime: number;
  error?: string;
}