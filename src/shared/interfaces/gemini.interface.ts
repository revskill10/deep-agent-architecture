export interface GeminiConfig {
  apiKey: string;
  model?: string;
  temperature?: number;
  maxTokens?: number;
}

export interface GeminiMessage {
  role: 'user' | 'model';
  parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }>;
}

export interface GeminiResponse {
  text: string;
  candidates?: any[];
  usageMetadata?: {
    promptTokenCount: number;
    candidatesTokenCount: number;
    totalTokenCount: number;
  };
}

export interface GeminiStructuredRequest {
  systemInstruction?: string;
  contents: GeminiMessage[];
  generationConfig: {
    responseMimeType?: string;
    responseSchema?: any;
    temperature?: number;
    maxOutputTokens?: number;
    topP?: number;
    topK?: number;
  };
}

export interface GeminiStreamChunk {
  text: string;
  done: boolean;
}