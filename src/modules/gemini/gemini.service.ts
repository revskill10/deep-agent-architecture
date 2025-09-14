import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { GoogleGenerativeAI, GenerativeModel } from '@google/generative-ai';
import {
  GeminiConfig,
  GeminiMessage,
  GeminiResponse,
  GeminiStructuredRequest,
  GeminiStreamChunk
} from '../../shared/interfaces/gemini.interface';

@Injectable()
export class GeminiService {
  private readonly logger = new Logger(GeminiService.name);
  private genAI: GoogleGenerativeAI;
  private model: GenerativeModel;
  private readonly defaultConfig: Partial<GeminiConfig> = {
    model: 'gemini-1.5-pro',
    temperature: 0.7,
    maxTokens: 2048,
  };

  constructor(private configService: ConfigService) {
    const apiKey = this.configService.get<string>('GEMINI_API_KEY');
    if (!apiKey) {
      throw new Error('GEMINI_API_KEY is required');
    }

    this.genAI = new GoogleGenerativeAI(apiKey);
    this.initializeModel();
  }

  private initializeModel() {
    const modelName = this.configService.get<string>('GEMINI_MODEL') || this.defaultConfig.model!;
    this.model = this.genAI.getGenerativeModel({ model: modelName });
    this.logger.log(`Initialized Gemini model: ${modelName}`);
  }

  async generateText(prompt: string, config?: Partial<GeminiConfig>): Promise<GeminiResponse> {
    try {
      const mergedConfig = { ...this.defaultConfig, ...config };
      const model = this.genAI.getGenerativeModel({
        model: mergedConfig.model!,
        generationConfig: {
          temperature: mergedConfig.temperature,
          maxOutputTokens: mergedConfig.maxTokens,
        },
      });

      const result = await model.generateContent(prompt);
      const response = await result.response;
      const text = response.text();

      return {
        text,
        candidates: response.candidates,
        usageMetadata: response.usageMetadata,
      };
    } catch (error) {
      this.logger.error(`Error generating text: ${error.message}`, error.stack);
      throw new Error(`Gemini text generation failed: ${error.message}`);
    }
  }

  async *generateTextStream(prompt: string, config?: Partial<GeminiConfig>): AsyncGenerator<GeminiStreamChunk> {
    try {
      const mergedConfig = { ...this.defaultConfig, ...config };
      const model = this.genAI.getGenerativeModel({
        model: mergedConfig.model!,
        generationConfig: {
          temperature: mergedConfig.temperature,
          maxOutputTokens: mergedConfig.maxTokens,
        },
      });

      const result = await model.generateContentStream(prompt);

      for await (const chunk of result.stream) {
        const chunkText = chunk.text();
        if (chunkText) {
          yield {
            text: chunkText,
            done: false,
          };
        }
      }

      yield {
        text: '',
        done: true,
      };
    } catch (error) {
      this.logger.error(`Error generating text stream: ${error.message}`, error.stack);
      throw new Error(`Gemini text stream generation failed: ${error.message}`);
    }
  }

  async generateStructuredContent(request: GeminiStructuredRequest): Promise<any> {
    try {
      const model = this.genAI.getGenerativeModel({
        model: this.configService.get<string>('GEMINI_MODEL') || this.defaultConfig.model!,
        generationConfig: request.generationConfig,
        systemInstruction: request.systemInstruction,
      });

      const result = await model.generateContent({
        contents: request.contents,
      });

      const response = await result.response;

      if (request.generationConfig.responseMimeType === 'application/json') {
        const text = response.text();
        try {
          return JSON.parse(text);
        } catch (parseError) {
          this.logger.warn('Failed to parse JSON response, returning raw text', parseError);
          return { rawText: text };
        }
      }

      return response.text();
    } catch (error) {
      this.logger.error(`Error generating structured content: ${error.message}`, error.stack);
      throw new Error(`Gemini structured content generation failed: ${error.message}`);
    }
  }

  async chat(messages: GeminiMessage[], config?: Partial<GeminiConfig>): Promise<GeminiResponse> {
    try {
      const mergedConfig = { ...this.defaultConfig, ...config };
      const model = this.genAI.getGenerativeModel({
        model: mergedConfig.model!,
        generationConfig: {
          temperature: mergedConfig.temperature,
          maxOutputTokens: mergedConfig.maxTokens,
        },
      });

      const chat = model.startChat({
        history: messages.slice(0, -1), // All messages except the last one as history
      });

      const lastMessage = messages[messages.length - 1];
      const result = await chat.sendMessage(lastMessage.parts);
      const response = await result.response;

      return {
        text: response.text(),
        candidates: response.candidates,
        usageMetadata: response.usageMetadata,
      };
    } catch (error) {
      this.logger.error(`Error in chat: ${error.message}`, error.stack);
      throw new Error(`Gemini chat failed: ${error.message}`);
    }
  }

  async embedText(text: string): Promise<number[]> {
    try {
      const model = this.genAI.getGenerativeModel({ model: 'text-embedding-004' });
      const result = await model.embedContent(text);
      return result.embedding.values;
    } catch (error) {
      this.logger.error(`Error embedding text: ${error.message}`, error.stack);
      throw new Error(`Gemini embedding failed: ${error.message}`);
    }
  }

  async embedBatch(texts: string[]): Promise<number[][]> {
    try {
      const model = this.genAI.getGenerativeModel({ model: 'text-embedding-004' });
      const results = await Promise.all(
        texts.map(text => model.embedContent(text))
      );
      return results.map(result => result.embedding.values);
    } catch (error) {
      this.logger.error(`Error embedding batch: ${error.message}`, error.stack);
      throw new Error(`Gemini batch embedding failed: ${error.message}`);
    }
  }
}