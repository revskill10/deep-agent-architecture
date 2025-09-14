export interface RetrievalSource {
  type: 'vector' | 'web' | 'database' | 'api';
  name: string;
  config: Record<string, any>;
  priority: number;
  enabled: boolean;
}

export interface RetrievalQuery {
  query: string;
  sources?: RetrievalSource[];
  limit?: number;
  threshold?: number;
  context?: Record<string, any>;
}

export interface RetrievalResult {
  content: string;
  source: RetrievalSource;
  score: number;
  metadata: Record<string, any>;
  timestamp: number;
}

export interface ValidationRule {
  name: string;
  type: 'factual' | 'relevance' | 'consistency' | 'completeness';
  threshold: number;
  enabled: boolean;
}

export interface ValidationResult {
  isValid: boolean;
  score: number;
  issues: string[];
  suggestions: string[];
  ruleResults: Record<string, boolean>;
}

export interface RefinementConfig {
  maxIterations: number;
  improvementThreshold: number;
  strategies: RefinementStrategy[];
}

export interface RefinementStrategy {
  name: string;
  type: 'expand' | 'clarify' | 'correct' | 'summarize' | 'restructure';
  enabled: boolean;
  config: Record<string, any>;
}

export interface RAGQuery {
  question: string;
  context?: Record<string, any> | string;
  history?: string[];
  sources?: RetrievalSource[];
  validationRules?: ValidationRule[];
  refinementConfig?: RefinementConfig;
}

export interface RAGResponse {
  answer: string;
  confidence: number;
  sources: RetrievalResult[];
  validationResult: ValidationResult;
  refinementHistory: RefinementStep[];
  metadata: {
    processingTime: number;
    iterations: number;
    tokensUsed: number;
  };
}

export interface RefinementStep {
  iteration: number;
  strategy: string;
  input: string;
  output: string;
  improvement: number;
  timestamp: number;
}

export interface RAGConfig {
  defaultSources: RetrievalSource[];
  defaultValidationRules: ValidationRule[];
  defaultRefinementConfig: RefinementConfig;
  maxProcessingTime: number;
  cacheEnabled: boolean;
  cacheTtl: number;
}