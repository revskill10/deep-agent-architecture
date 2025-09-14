import { Processor, WorkerHost, OnWorkerEvent } from '@nestjs/bull';
import { Injectable, Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { RagService } from '../../rag/rag.service';
import { MemoryService } from '../../memory/memory.service';
import { VectorStoreService } from '../../vector-store/vector-store.service';

@Injectable()
@Processor('rag-jobs')
export class RAGJobProcessor extends WorkerHost {
  private readonly logger = new Logger(RAGJobProcessor.name);

  constructor(
    private ragService: RagService,
    private memoryService: MemoryService,
    private vectorStoreService: VectorStoreService,
  ) {
    super();
  }

  async process(job: Job<any>): Promise<any> {
    const { data } = job;
    this.logger.log(`Processing RAG job ${job.id}: ${data.query?.substring(0, 50)}...`);

    try {
      await job.updateProgress(10);

      // Retrieve context from memory if session exists
      let context = {};
      if (data.sessionId) {
        const sessionMemory = await this.memoryService.getShortTermMemory(data.sessionId);
        if (sessionMemory) {
          context = {
            previousQueries: sessionMemory.filter(m => m.type === 'rag_query').slice(-5),
            userPreferences: sessionMemory.find(m => m.type === 'user_preferences'),
          };
        }
      }

      await job.updateProgress(20);

      // Perform multi-source retrieval
      const retrievalResult = await this.ragService.retrieve({
        query: data.query,
        sources: data.sources || ['vector', 'web', 'database'],
        context: context,
        limit: 10,
      });

      await job.updateProgress(40);

      // Validate and refine results
      const validatedResult = await this.ragService.validate({
        query: data.query,
        results: retrievalResult,
        validationRules: data.validationRules || [],
      });

      await job.updateProgress(60);

      // Apply refinement strategy
      const refinedResult = await this.ragService.refine({
        query: data.query,
        results: validatedResult,
        strategy: data.refinementStrategy || 'summarize',
      });

      await job.updateProgress(80);

      // Store query and results in memory for future context
      if (data.sessionId) {
        await this.memoryService.storeShortTermMemory(data.sessionId, {
          type: 'rag_query',
          query: data.query,
          results: refinedResult,
          timestamp: new Date(),
          importance: this.calculateImportance(refinedResult),
        });
      }

      await job.updateProgress(100);

      this.logger.log(`RAG job ${job.id} completed successfully`);
      return refinedResult;

    } catch (error) {
      this.logger.error(`RAG job ${job.id} failed:`, error);
      throw error;
    }
  }

  async processBatchRAG(job: Job<any>): Promise<any> {
    const { data } = job;
    const { queries, batchSize = 5 } = data;

    this.logger.log(`Processing batch RAG job ${job.id} with ${queries.length} queries`);

    const results = [];
    const batches = this.chunkArray(queries, batchSize);

    for (let i = 0; i < batches.length; i++) {
      const batch = batches[i];
      const batchPromises = batch.map(async (queryData) => {
        return await this.ragService.retrieve({
          query: queryData.query,
          sources: queryData.sources || ['vector'],
          limit: queryData.limit || 5,
        });
      });

      const batchResults = await Promise.all(batchPromises);
      results.push(...batchResults);

      // Update progress
      const progress = Math.round(((i + 1) / batches.length) * 100);
      await job.updateProgress(progress);
    }

    return results;
  }

  async processIndexDocuments(job: Job<any>): Promise<any> {
    const { data } = job;
    const { documents, collectionName, metadata = {} } = data;

    this.logger.log(`Processing document indexing job ${job.id} with ${documents.length} documents`);

    const indexedDocuments = [];

    for (let i = 0; i < documents.length; i++) {
      const doc = documents[i];

      try {
        // Generate embeddings and store in vector store
        const embedding = await this.vectorStoreService.generateEmbedding(doc.content);

        await this.vectorStoreService.storeDocument({
          id: doc.id || `doc_${i}`,
          content: doc.content,
          metadata: {
            ...metadata,
            ...doc.metadata,
            indexedAt: new Date(),
            source: doc.source,
          },
          embedding: embedding,
        });

        indexedDocuments.push({
          id: doc.id || `doc_${i}`,
          status: 'indexed',
          metadata: doc.metadata,
        });

      } catch (error) {
        this.logger.error(`Failed to index document ${doc.id || i}:`, error);
        indexedDocuments.push({
          id: doc.id || `doc_${i}`,
          status: 'failed',
          error: error.message,
        });
      }

      // Update progress
      const progress = Math.round(((i + 1) / documents.length) * 100);
      await job.updateProgress(progress);
    }

    return {
      totalDocuments: documents.length,
      indexedDocuments: indexedDocuments.filter(d => d.status === 'indexed').length,
      failedDocuments: indexedDocuments.filter(d => d.status === 'failed').length,
      results: indexedDocuments,
    };
  }

  private chunkArray<T>(array: T[], size: number): T[][] {
    const chunks: T[][] = [];
    for (let i = 0; i < array.length; i += size) {
      chunks.push(array.slice(i, i + size));
    }
    return chunks;
  }

  private calculateImportance(result: any): number {
    let importance = 0.3; // default low-medium importance for RAG queries

    if (result.confidence && result.confidence > 0.7) {
      importance += 0.2;
    }

    if (result.sources && result.sources.length > 5) {
      importance += 0.2;
    }

    if (result.relevance && result.relevance > 0.8) {
      importance += 0.3;
    }

    return Math.min(1.0, importance);
  }

  @OnWorkerEvent('completed')
  onCompleted(job: Job<any>) {
    this.logger.log(`RAG job ${job.id} completed successfully`);
  }

  @OnWorkerEvent('failed')
  onFailed(job: Job<any>, err: Error) {
    this.logger.error(`RAG job ${job.id} failed with error: ${err.message}`);
  }

  @OnWorkerEvent('active')
  onActive(job: Job<any>) {
    this.logger.debug(`RAG job ${job.id} is now active`);
  }
}