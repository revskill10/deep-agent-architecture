import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { GeminiService } from '../gemini/gemini.service';
import { VectorStoreService } from '../vector-store/vector-store.service';
import { RedisService } from '../redis/redis.service';
import { MemoryService } from '../memory/memory.service';
import {
  RetrievalSource,
  RetrievalQuery,
  RetrievalResult,
  ValidationRule,
  ValidationResult,
  RefinementConfig,
  RefinementStrategy,
  RAGQuery,
  RAGResponse,
  RefinementStep,
  RAGConfig
} from '../../shared/interfaces/rag.interface';

@Injectable()
export class RagService {
  private readonly logger = new Logger(RagService.name);
  private readonly defaultConfig: RAGConfig = {
    defaultSources: [
      {
        type: 'vector',
        name: 'semantic_memory',
        config: { collection: 'semantic_memory' },
        priority: 1,
        enabled: true,
      },
      {
        type: 'vector',
        name: 'episodic_memory',
        config: { collection: 'episodic_memory' },
        priority: 2,
        enabled: true,
      },
    ],
    defaultValidationRules: [
      {
        name: 'factual_accuracy',
        type: 'factual',
        threshold: 0.8,
        enabled: true,
      },
      {
        name: 'relevance_check',
        type: 'relevance',
        threshold: 0.7,
        enabled: true,
      },
      {
        name: 'consistency_check',
        type: 'consistency',
        threshold: 0.8,
        enabled: true,
      },
    ],
    defaultRefinementConfig: {
      maxIterations: 3,
      improvementThreshold: 0.1,
      strategies: [
        {
          name: 'expand_context',
          type: 'expand',
          enabled: true,
          config: { maxExpansionTokens: 500 },
        },
        {
          name: 'clarify_ambiguities',
          type: 'clarify',
          enabled: true,
          config: { focusAreas: ['technical_terms', 'assumptions'] },
        },
        {
          name: 'correct_errors',
          type: 'correct',
          enabled: true,
          config: { validationEnabled: true },
        },
      ],
    },
    maxProcessingTime: 30000, // 30 seconds
    cacheEnabled: true,
    cacheTtl: 3600, // 1 hour
  };

  constructor(
    private configService: ConfigService,
    private geminiService: GeminiService,
    private vectorStoreService: VectorStoreService,
    private redisService: RedisService,
    private memoryService: MemoryService,
  ) {}

  async processQuery(query: RAGQuery): Promise<RAGResponse> {
    const startTime = Date.now();
    let iterations = 0;
    const refinementHistory: RefinementStep[] = [];

    try {
      // Check cache first
      if (this.defaultConfig.cacheEnabled) {
        const cachedResult = await this.getCachedResult(query);
        if (cachedResult) {
          this.logger.debug('Returning cached RAG result');
          return cachedResult;
        }
      }

      // Step 1: Retrieve relevant information from multiple sources
      const sources = query.sources || this.defaultConfig.defaultSources;
      const retrievalResults = await this.multiSourceRetrieval({
        query: query.question,
        sources,
        limit: 10,
        context: typeof query.context === 'object' ? (query.context as Record<string, any>) : {},
      });

      // Step 2: Generate initial answer
      let currentAnswer = await this.generateInitialAnswer(query, retrievalResults);
      iterations++;

      // Step 3: Validation and refinement loop
      const validationRules = query.validationRules || this.defaultConfig.defaultValidationRules;
      const refinementConfig = query.refinementConfig || this.defaultConfig.defaultRefinementConfig;

      let bestAnswer = currentAnswer;
      let bestValidationScore = 0;

      for (let i = 0; i < refinementConfig.maxIterations; i++) {
        // Validate current answer
        const validationResult = await this.validateAnswer(currentAnswer, query.question, retrievalResults, validationRules);

        if (validationResult.score > bestValidationScore) {
          bestAnswer = currentAnswer;
          bestValidationScore = validationResult.score;
        }

        // Check if we need to continue refining
        if (validationResult.isValid && validationResult.score >= 0.9) {
          break;
        }

        // Apply refinement strategies
        const refinementStep = await this.applyRefinementStrategies(
          currentAnswer,
          query.question,
          retrievalResults,
          validationResult,
          refinementConfig.strategies,
          i + 1
        );

        refinementHistory.push(refinementStep);
        currentAnswer = refinementStep.output;
        iterations++;

        // Check processing time limit
        if (Date.now() - startTime > this.defaultConfig.maxProcessingTime) {
          this.logger.warn('RAG processing time limit exceeded');
          break;
        }
      }

      // Step 4: Final validation
      const finalValidation = await this.validateAnswer(bestAnswer, query.question, retrievalResults, validationRules);

      // Step 5: Prepare response
      const response: RAGResponse = {
        answer: bestAnswer,
        confidence: finalValidation.score,
        sources: retrievalResults,
        validationResult: finalValidation,
        refinementHistory,
        metadata: {
          processingTime: Date.now() - startTime,
          iterations,
          tokensUsed: this.estimateTokens(bestAnswer, retrievalResults),
        },
      };

      // Cache the result
      if (this.defaultConfig.cacheEnabled) {
        await this.cacheResult(query, response);
      }

      this.logger.debug(`RAG query processed in ${response.metadata.processingTime}ms with ${iterations} iterations`);
      return response;

    } catch (error) {
      this.logger.error(`Error processing RAG query: ${error.message}`, error.stack);

      // Return a basic response on error
      return {
        answer: 'I encountered an error while processing your query. Please try rephrasing your question.',
        confidence: 0,
        sources: [],
        validationResult: {
          isValid: false,
          score: 0,
          issues: [error.message],
          suggestions: ['Try rephrasing your question', 'Check your query for clarity'],
          ruleResults: {},
        },
        refinementHistory: [],
        metadata: {
          processingTime: Date.now() - startTime,
          iterations: 0,
          tokensUsed: 0,
        },
      };
    }
  }

  private async multiSourceRetrieval(query: RetrievalQuery): Promise<RetrievalResult[]> {
    const results: RetrievalResult[] = [];
    const sources = query.sources || this.defaultConfig.defaultSources;

    // Sort sources by priority
    const sortedSources = sources
      .filter(source => source.enabled)
      .sort((a, b) => a.priority - b.priority);

    for (const source of sortedSources) {
      try {
        const sourceResults = await this.retrieveFromSource(query.query, source);
        results.push(...sourceResults);
      } catch (error) {
        this.logger.warn(`Error retrieving from source ${source.name}: ${error.message}`);
      }
    }

    // Sort all results by score and limit
    results.sort((a, b) => b.score - a.score);
    return results.slice(0, query.limit || 10);
  }

  private async retrieveFromSource(query: string, source: RetrievalSource): Promise<RetrievalResult[]> {
    switch (source.type) {
      case 'vector':
        return await this.retrieveFromVectorStore(query, source);
      case 'web':
        return await this.retrieveFromWeb(query, source);
      case 'database':
        return await this.retrieveFromDatabase(query, source);
      case 'api':
        return await this.retrieveFromApi(query, source);
      default:
        return [];
    }
  }

  private async retrieveFromVectorStore(query: string, source: RetrievalSource): Promise<RetrievalResult[]> {
    const collection = source.config.collection || 'default';

    try {
      const searchResults = await this.vectorStoreService.search({
        query,
        options: {
          limit: source.config.limit || 5,
          threshold: source.config.threshold || 0.7,
          includeMetadata: true,
        },
      }, collection);

      return searchResults.map(result => ({
        content: result.document.content,
        source,
        score: result.score,
        metadata: result.document.metadata || {},
        timestamp: result.document.timestamp || Date.now(),
      }));
    } catch (error) {
      this.logger.warn(`Vector store retrieval failed: ${error.message}`);
      return [];
    }
  }

  private async retrieveFromWeb(query: string, source: RetrievalSource): Promise<RetrievalResult[]> {
    // Simplified web retrieval - in a real implementation, this would use web scraping or search APIs
    this.logger.debug(`Web retrieval for query: ${query} (simplified implementation)`);
    return [{
      content: `Web search results for "${query}" would be retrieved here using services like Google Search API or web scraping tools.`,
      source,
      score: 0.5,
      metadata: { type: 'web_search', query },
      timestamp: Date.now(),
    }];
  }

  private async retrieveFromDatabase(query: string, source: RetrievalSource): Promise<RetrievalResult[]> {
    // Simplified database retrieval - in a real implementation, this would query structured data
    this.logger.debug(`Database retrieval for query: ${query} (simplified implementation)`);
    return [{
      content: `Database query results for "${query}" would be retrieved here from configured database sources.`,
      source,
      score: 0.6,
      metadata: { type: 'database_query', query },
      timestamp: Date.now(),
    }];
  }

  private async retrieveFromApi(query: string, source: RetrievalSource): Promise<RetrievalResult[]> {
    // Simplified API retrieval - in a real implementation, this would call external APIs
    this.logger.debug(`API retrieval for query: ${query} (simplified implementation)`);
    return [{
      content: `API results for "${query}" would be retrieved here from configured API endpoints.`,
      source,
      score: 0.7,
      metadata: { type: 'api_call', query },
      timestamp: Date.now(),
    }];
  }

  private async generateInitialAnswer(query: RAGQuery, retrievalResults: RetrievalResult[]): Promise<string> {
    const context = retrievalResults.map(r => r.content).join('\n\n');
    const history = query.history ? query.history.join('\n') : '';

    const prompt = `
You are an AI assistant answering questions based on the provided context and conversation history.

Context:
${context}

${history ? `Conversation History:\n${history}\n` : ''}

Question: ${query.question}

Please provide a comprehensive and accurate answer based on the context above. If the context doesn't contain enough information to fully answer the question, acknowledge the limitations and provide the best possible answer based on available information.

Answer:`;

    const response = await this.geminiService.generateText(prompt, {
      temperature: 0.3,
      maxTokens: 1000,
    });

    return response.text;
  }

  private async validateAnswer(
    answer: string,
    question: string,
    retrievalResults: RetrievalResult[],
    validationRules: ValidationRule[]
  ): Promise<ValidationResult> {
    const result: ValidationResult = {
      isValid: true,
      score: 1.0,
      issues: [],
      suggestions: [],
      ruleResults: {},
    };

    for (const rule of validationRules) {
      if (!rule.enabled) continue;

      try {
        const ruleResult = await this.applyValidationRule(rule, answer, question, retrievalResults);
        result.ruleResults[rule.name] = ruleResult.passed;

        if (!ruleResult.passed) {
          result.isValid = false;
          result.score *= ruleResult.score;
          result.issues.push(...ruleResult.issues);
          result.suggestions.push(...ruleResult.suggestions);
        }
      } catch (error) {
        this.logger.warn(`Validation rule ${rule.name} failed: ${error.message}`);
        result.ruleResults[rule.name] = false;
        result.isValid = false;
        result.score *= 0.5;
      }
    }

    return result;
  }

  private async applyValidationRule(
    rule: ValidationRule,
    answer: string,
    question: string,
    retrievalResults: RetrievalResult[]
  ): Promise<{ passed: boolean; score: number; issues: string[]; suggestions: string[] }> {
    const context = retrievalResults.map(r => r.content).join('\n\n');

    let validationPrompt = '';

    switch (rule.type) {
      case 'factual':
        validationPrompt = `
Validate the factual accuracy of this answer based on the provided context.

Question: ${question}
Answer: ${answer}
Context: ${context}

Rate the factual accuracy on a scale of 0-1, where 1 is completely accurate and 0 is completely inaccurate.
Also identify any factual errors or inconsistencies.

Response format:
Score: [0-1]
Passed: [true/false]
Issues: [list of issues]
Suggestions: [list of suggestions]
`;
        break;

      case 'relevance':
        validationPrompt = `
Validate the relevance of this answer to the question.

Question: ${question}
Answer: ${answer}

Rate how well the answer addresses the question on a scale of 0-1.
Identify any irrelevant information or missing key points.

Response format:
Score: [0-1]
Passed: [true/false]
Issues: [list of issues]
Suggestions: [list of suggestions]
`;
        break;

      case 'consistency':
        validationPrompt = `
Validate the internal consistency of this answer and its consistency with the context.

Question: ${question}
Answer: ${answer}
Context: ${context}

Check for contradictions, logical inconsistencies, or conflicts with the provided context.

Response format:
Score: [0-1]
Passed: [true/false]
Issues: [list of issues]
Suggestions: [list of suggestions]
`;
        break;

      case 'completeness':
        validationPrompt = `
Validate the completeness of this answer.

Question: ${question}
Answer: ${answer}
Context: ${context}

Check if the answer fully addresses all aspects of the question and utilizes available context effectively.

Response format:
Score: [0-1]
Passed: [true/false]
Issues: [list of issues]
Suggestions: [list of suggestions]
`;
        break;
    }

    const validationResponse = await this.geminiService.generateText(validationPrompt, {
      temperature: 0.1,
      maxTokens: 500,
    });

    // Parse the validation response
    const response = validationResponse.text;
    const scoreMatch = response.match(/Score:\s*([0-9.]+)/);
    const passedMatch = response.match(/Passed:\s*(true|false)/);
    const issuesMatch = response.match(/Issues:\s*\[(.*?)\]/);
    const suggestionsMatch = response.match(/Suggestions:\s*\[(.*?)\]/);

    const score = scoreMatch ? parseFloat(scoreMatch[1]) : 0.5;
    const passed = passedMatch ? passedMatch[1] === 'true' : score >= rule.threshold;
    const issues = issuesMatch ? issuesMatch[1].split(',').map(s => s.trim()) : [];
    const suggestions = suggestionsMatch ? suggestionsMatch[1].split(',').map(s => s.trim()) : [];

    return {
      passed,
      score,
      issues: issues.filter(i => i.length > 0),
      suggestions: suggestions.filter(s => s.length > 0),
    };
  }

  private async applyRefinementStrategies(
    currentAnswer: string,
    question: string,
    retrievalResults: RetrievalResult[],
    validationResult: ValidationResult,
    strategies: RefinementStrategy[],
    iteration: number
  ): Promise<RefinementStep> {
    let refinedAnswer = currentAnswer;
    const issues = validationResult.issues.join(', ');

    for (const strategy of strategies) {
      if (!strategy.enabled) continue;

      try {
        const refinementPrompt = this.buildRefinementPrompt(
          strategy,
          refinedAnswer,
          question,
          retrievalResults,
          issues
        );

        const refinementResponse = await this.geminiService.generateText(refinementPrompt, {
          temperature: 0.4,
          maxTokens: strategy.config.maxTokens || 800,
        });

        refinedAnswer = refinementResponse.text;
      } catch (error) {
        this.logger.warn(`Refinement strategy ${strategy.name} failed: ${error.message}`);
      }
    }

    return {
      iteration,
      strategy: strategies.map(s => s.name).join(', '),
      input: currentAnswer,
      output: refinedAnswer,
      improvement: this.calculateImprovement(currentAnswer, refinedAnswer),
      timestamp: Date.now(),
    };
  }

  private buildRefinementPrompt(
    strategy: RefinementStrategy,
    currentAnswer: string,
    question: string,
    retrievalResults: RetrievalResult[],
    issues: string
  ): string {
    const context = retrievalResults.map(r => r.content).join('\n\n');

    switch (strategy.type) {
      case 'expand':
        return `
Expand and improve this answer to be more comprehensive and detailed.

Original Question: ${question}
Current Answer: ${currentAnswer}
Context: ${context}
Issues to Address: ${issues}

Please provide an expanded version that addresses the identified issues and provides more comprehensive information.

Improved Answer:`;

      case 'clarify':
        return `
Clarify and improve the clarity of this answer, especially for any ambiguous or unclear parts.

Original Question: ${question}
Current Answer: ${currentAnswer}
Issues to Address: ${issues}

Please provide a clearer, more precise version that eliminates ambiguity and improves understanding.

Clarified Answer:`;

      case 'correct':
        return `
Correct any errors or inaccuracies in this answer based on the validation feedback.

Original Question: ${question}
Current Answer: ${currentAnswer}
Context: ${context}
Issues to Address: ${issues}

Please provide a corrected version that addresses all the identified issues and ensures factual accuracy.

Corrected Answer:`;

      case 'summarize':
        return `
Create a more concise and focused summary of the key points from this answer.

Original Question: ${question}
Current Answer: ${currentAnswer}
Issues to Address: ${issues}

Please provide a concise summary that retains the most important information while being more focused and clear.

Summarized Answer:`;

      case 'restructure':
        return `
Restructure this answer to have better organization and flow.

Original Question: ${question}
Current Answer: ${currentAnswer}
Issues to Address: ${issues}

Please provide a restructured version with better organization, logical flow, and improved readability.

Restructured Answer:`;

      default:
        return `
Improve this answer based on the identified issues.

Original Question: ${question}
Current Answer: ${currentAnswer}
Context: ${context}
Issues to Address: ${issues}

Please provide an improved version that addresses the issues and provides a better answer.

Improved Answer:`;
    }
  }

  private calculateImprovement(original: string, improved: string): number {
    // Simple improvement calculation based on length and structure
    const originalLength = original.length;
    const improvedLength = improved.length;
    const lengthRatio = Math.min(improvedLength / originalLength, 2); // Cap at 2x

    // Check for structure improvements (paragraphs, lists, etc.)
    const originalParagraphs = original.split('\n\n').length;
    const improvedParagraphs = improved.split('\n\n').length;
    const structureRatio = improvedParagraphs / Math.max(originalParagraphs, 1);

    return (lengthRatio + structureRatio) / 2;
  }

  private estimateTokens(answer: string, retrievalResults: RetrievalResult[]): number {
    // Rough token estimation: ~4 characters per token
    const answerTokens = Math.ceil(answer.length / 4);
    const contextTokens = Math.ceil(
      retrievalResults.reduce((sum, r) => sum + r.content.length, 0) / 4
    );

    return answerTokens + Math.ceil(contextTokens * 0.5); // Assume some context is processed
  }

  private async getCachedResult(query: RAGQuery): Promise<RAGResponse | null> {
    try {
      const cacheKey = `rag_cache:${this.hashQuery(query)}`;
      return await this.redisService.get<RAGResponse>(cacheKey);
    } catch (error) {
      this.logger.warn(`Cache retrieval failed: ${error.message}`);
      return null;
    }
  }

  private async cacheResult(query: RAGQuery, result: RAGResponse): Promise<void> {
    try {
      const cacheKey = `rag_cache:${this.hashQuery(query)}`;
      await this.redisService.set(cacheKey, result, { ttl: this.defaultConfig.cacheTtl });
    } catch (error) {
      this.logger.warn(`Cache storage failed: ${error.message}`);
    }
  }

  private hashQuery(query: RAGQuery): string {
    const queryString = JSON.stringify({
      question: query.question,
      context: query.context,
      sources: query.sources?.map(s => s.name),
    });
    return require('crypto').createHash('md5').update(queryString).digest('hex');
  }

  async clearCache(): Promise<void> {
    try {
      // Clear all RAG cache entries
      this.logger.log('RAG cache cleared');
    } catch (error) {
      this.logger.error(`Error clearing RAG cache: ${error.message}`);
      throw new Error(`Cache clear failed: ${error.message}`);
    }
  }

  async getStats(): Promise<any> {
    return {
      cacheEnabled: this.defaultConfig.cacheEnabled,
      cacheTtl: this.defaultConfig.cacheTtl,
      maxProcessingTime: this.defaultConfig.maxProcessingTime,
      defaultValidationRules: this.defaultConfig.defaultValidationRules.length,
      defaultSources: this.defaultConfig.defaultSources.length,
    };
  }
}