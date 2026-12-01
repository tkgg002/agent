// <DOCUMENT filename="logics/processors/BaseExportProcessor.ts">
import { Context } from "moleculer";
import { ResponseHelper, RequestHelper } from "@goopay/goopay-library/helpers";
import { propagation, context } from "@opentelemetry/api";
import * as _ from "lodash";
import { RedisManager } from "../../caching/RedisManager";
import QueryBus from "../../domain/QueryBus";
import { processorMetrics } from "../../utils/observability";

import { SVC_ENV } from "../../svc-env";
import { FileGenerator } from "./FileGenerator";
import { LocalFileUploader } from "./LocalFileUploader";
// === SAGA IMPORT ===
import { SagaExecutor, SagaStep } from "./SagaExecutor";

// Interface
interface CustomMeta {
  langCode?: string;
  currentUser?: any;
}
interface CustomContext extends Context {
  meta: CustomMeta;
}
export interface ExportConfig {
  query: any;
  columns: { vi: string; en: string }[];
  fileName: { vi: string; en: string };
  chunkSize?: number;
  maxRecords?: number;
  allowEmptyFile?: boolean;
  subQueryClass?: any;
  buildSubQueryParams?: (primaryData: any[]) => any;
  mergeData?: (primaryData: any[], subData: any[]) => any[];
  getSummaryRow?: (currentSummary: any, chunkData: any[]) => any;
  formatSummary?: (finalSummary: any) => any[];
}

export abstract class BaseExportProcessor {
  protected redis: RedisManager;
  protected queryBus: QueryBus;
  protected context: CustomContext;
  protected jobId: string;
  protected mainProcess: any;


  public constructor(ctx: CustomContext, queryBus: QueryBus, redis: RedisManager) {
    this.context = ctx;
    this.queryBus = queryBus;
    this.redis = redis;
    this.jobId = ((ctx.params as any)?.jobId || `export-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`).trim();
  }

  protected getRequiredModelName(): string | string[] {
    return this.constructor.name.replace("Export", "Model");
  }

  protected validatePrerequisites(mainProcess: any, config: ExportConfig): void {
    if (!mainProcess) {
      throw new Error("Critical Error: mainProcess is undefined. Cannot access DB models.");
    }
    if (!mainProcess.models) {
      throw new Error("Critical Error: mainProcess.models is not initialized.");
    }

    const rawRequired = this.getRequiredModelName();
    const requiredModels = Array.isArray(rawRequired) ? rawRequired : [rawRequired];

    const missingModels: string[] = [];

    requiredModels.forEach(modelName => {
      if (!mainProcess.models[modelName]) {
        missingModels.push(modelName);
      }
    });

    if (missingModels.length > 0) {
      const availableModels = Object.keys(mainProcess.models).join(", ");
      throw new Error(`Model Check Failed: Missing required models [${missingModels.join(", ")}]. Available models: [${availableModels}]`);
    }
    if (!config) {
      throw new Error("Configuration Error: getConfig() returned null or undefined.");
    }
    if (!config.query) {
      throw new Error(`Configuration Error: Missing 'query' in export config for ${this.constructor.name}.`);
    }
    if (!config.columns || config.columns.length === 0) {
      throw new Error(`Configuration Error: 'columns' definition is empty for ${this.constructor.name}.`);
    }
  }

  protected abstract getConfig(): ExportConfig | Promise<ExportConfig>;
  protected abstract transformRow(item: any, langCode: string): any[];

  // eslint-disable-next-line @typescript-eslint/no-empty-function, @typescript-eslint/member-ordering
  protected validate(): void { }


  /**
   * Push job
   */
  // eslint-disable-next-line @typescript-eslint/member-ordering
  public async process(): Promise<any> {
    const langCode = RequestHelper.getLangCode(this.context);
    try {
      this.validate();
    } catch (err: any) {
      this.context.broker.logger.error(`[ExportJob Validation Failed] JobId: ${this.jobId}, Type: ${this.constructor.name}`, err);
      throw err;
    }
    const currentUser = RequestHelper.getCurrentAccount(this.context);
    const jobPayload = {
      jobId: this.jobId,
      exportType: this.constructor.name,
      currentUser: {
        userId: currentUser.userId,
        merchantId: currentUser.merchantId || null
      },
      langCode,
      params: this.context.params,
      traceContext: {}
    };

    // Inject trace context
    propagation.inject(context.active(), jobPayload.traceContext);

    await this.redis.enqueue("export:queue", jobPayload);

    await this.redis.setJobProgress(this.jobId, 0, "QUEUED");

    // Emit event to create job record in DB
    const eventPayload = {
      jobId: this.jobId,
      userId: currentUser.userId,
      merchantId: currentUser.merchantId || "unknown",
      exportType: this.constructor.name,
      params: this.context.params
    };

    this.context.broker.emit("export.job.created", { params: eventPayload });

    return ResponseHelper.resOK({
      jobId: this.jobId,
      status: "QUEUED"
    });
  }

  /**
   * Execute job (called by ExportWorker) - using SAGA pattern
   */
  // eslint-disable-next-line @typescript-eslint/member-ordering
  public async execute(job: any, mainProcess: any): Promise<void> {
    const { jobId, langCode, params, currentUser } = job;
    this.context.meta.currentUser = currentUser;
    this.mainProcess = mainProcess;
    let config: ExportConfig;

    try {
      config = await this.getConfig();
      this.validatePrerequisites(mainProcess, config);
    } catch (validationError: any) {
      this.context.broker.logger.error(`[ExportJob Validation Failed] JobId: ${jobId}, Type: ${this.constructor.name}`, validationError);

      await this.redis.setJobProgress(jobId, 100, "FAILED", {
        error: validationError.message || "Prerequisite validation failed"
      });

      throw validationError;
    }
    const chunkSize = Number(config.chunkSize || SVC_ENV.get().CHUNK_SIZE || 5000);
    const allowEmptyFile = config.allowEmptyFile ?? true;

    let processed = 0;
    let cursor = null;
    const jobType = this.constructor.name;

    // Initialize Helpers & Saga
    const headers = config.columns.map(c => c[langCode] || c.vi);
    const sheetName = config.fileName[langCode] || "ExportData";
    const fileGenerator = new FileGenerator(jobId, sheetName, headers, this.context.broker.logger);
    const uploader = new LocalFileUploader(this.context);
    const saga = new SagaExecutor(this.context.broker.logger);

    let tempFilePath = "";
    let fileUrl = "";
    let note = "";
    let finalFileSize = 0; // Track file size for metrics
    let globalSummary: any = null;

    // STEP 1: update status PROCESSING
    saga.addStep({
      name: "init_job",
      execute: async () => {
        const startTime = Date.now();
        await this.redis.setJobProgress(jobId, 0, "PROCESSING");
        processorMetrics.recordSagaStep("init_job", jobType, startTime);
      },
      compensate: async () => {
        await this.redis.setJobProgress(jobId, 100, "FAILED", { error: "Initialization failed" });
      }
    });

    // STEP 2: Query DB and Write File (Heaviest logic)
    saga.addStep({
      name: "query_and_generate",
      execute: async () => {
        const startTime = Date.now();
        let totalRecords = config.maxRecords || 2_000_000;
        do {
          const result = await this.queryBus.execute(config.query, this.context, {
            params: { ...params, cursor, limit: chunkSize }
          }, mainProcess);

          if (processed === 0 && result.total !== undefined) {
            totalRecords = result.total;
          }

          let currentData = result.data || [];

          if (config.subQueryClass && config.buildSubQueryParams && config.mergeData && currentData.length > 0) {
            try {
              // 1. Build params for sub-query
              const subQueryParams = config.buildSubQueryParams(currentData);

              // 2. Initialize Query Instance
              const subQueryInstance = new config.subQueryClass(subQueryParams);

              // 3. Execute Sub-query
              const subResult = await this.queryBus.execute(subQueryInstance, this.context, {
                params: subQueryParams
              }, mainProcess);

              // 4. Merge data
              const subDataList = Array.isArray(subResult) ? subResult : (subResult.data || []);
              currentData = config.mergeData(currentData, subDataList);

            } catch (err) {
              this.context.broker.logger.error(`Error executing sub-query for job ${jobId}`, err);
            }
          }

          const rows: any[] = [];

          for (const item of currentData) {
            try {
              const transformed = this.transformRow(item, langCode);
              if (Array.isArray(transformed) && transformed.length > 0 && Array.isArray(transformed[0])) {
                rows.push(...transformed);
              } else {
                rows.push(transformed);
              }
            } catch (err: any) {
              const itemId = item._id || item.id || "unknown";
              this.context.broker.logger.warn(`Transform failed for item ID ${itemId}: ${err.message}`);
              throw new Error(`Export interrupted due to data error at item ${itemId}: ${err.message}`);
            }
          }

          if (config.getSummaryRow) {
            globalSummary = config.getSummaryRow(currentData, globalSummary);
          }

          fileGenerator.writeRows(rows);

          processed += result.data.length;
          cursor = result.nextCursor;

          const percent = totalRecords > 0 ? Math.min(100, (processed / totalRecords) * 90) : 0;

          this.context.broker.logger.info(`Job ${jobId}: Processed chunk, total rows now: ${processed}/${totalRecords} (${percent.toFixed(2)}%)`);
          await this.redis.setJobProgress(jobId, percent, "PROCESSING", {
            processed,
            totalRecords
          });
        } while (cursor && (!config.maxRecords || processed < config.maxRecords));

        if (config.formatSummary && processed > 0) {
          const summaryRow = config.formatSummary(globalSummary);
          fileGenerator.writeRows([summaryRow]);
        }

        processorMetrics.recordSagaStep("query_and_generate", jobType, startTime);
      },
      compensate: async () => {
        // If error when query/write file, cleanup temp file
        await fileGenerator.cleanup();
      }
    });

    // STEP 3: Finalize File (Close file or stream)
    saga.addStep({
      name: "finalize_file",
      execute: async () => {
        const startTime = Date.now();
        if (processed > 0 || allowEmptyFile) {
          this.context.broker.logger.info(`Job ${jobId}: Data found(${processed} rows).Finalizing file...`);
          tempFilePath = await fileGenerator.finalize();

          // Record file size
          try {
            const fs = await import("fs");
            const stats = await fs.promises.stat(tempFilePath);
            finalFileSize = stats.size;
            this.context.broker.logger.info(`Job ${jobId}: File size: ${finalFileSize} bytes`);
          } catch (err) {
            this.context.broker.logger.warn(`Failed to get file size for ${tempFilePath}:`, err);
            finalFileSize = 0;
          }

        } else {
          this.context.broker.logger.info(`Job ${jobId}: No data found(0 rows).Closing empty file stream.`);
          await fileGenerator.closeStream(true);
          finalFileSize = 0;
        }

        processorMetrics.recordSagaStep("finalize_file", jobType, startTime);
      },
      compensate: async () => {
        // If error when finalize file, cleanup temp file
        await fileGenerator.cleanup();
      }
    });

    // STEP 4: Upload File (Only run if there is data)
    saga.addStep({
      name: "upload_file",
      execute: async () => {
        const startTime = Date.now();
        if ((processed > 0 || allowEmptyFile) && tempFilePath) {
          this.context.broker.logger.info(`Job ${jobId}: Uploading file ${tempFilePath}...`);
          const finalFileName = config.fileName[langCode] + ".xlsx";
          fileUrl = await uploader.uploadFile(tempFilePath, jobId, finalFileName);

          if (processed === 0) {
            note = "Success (Empty file)";
          } else {
            note = "Success";
          }
        } else {
          note = "No data found matching filter";
        }
        processorMetrics.recordSagaStep("upload_file", jobType, startTime);
      },
      compensate: async () => {
        // If error when upload file, cleanup temp file
        await fileGenerator.cleanup();
      }
    });

    // STEP 5: Finish & Cleanup
    saga.addStep({
      name: "cleanup",
      execute: async () => {
        const startTime = Date.now();
        // Delete temp file before reporting done
        await fileGenerator.cleanup();

        // Report success
        await this.redis.setJobProgress(jobId, 100, "COMPLETED", {
          fileUrl,
          note
        });

        if (processed > 0) {
          processorMetrics.recordExportedRecords(processed, jobType);
          this.context.broker.logger.info(`Job ${jobId}: Recorded ${processed} exported records for job_type=${jobType}`);
        }

        if (finalFileSize > 0) {
          processorMetrics.recordFileSize(finalFileSize, jobType);
          this.context.broker.logger.info(`Job ${jobId}: Recorded file size ${finalFileSize} bytes for job_type=${jobType}`);
        }

        processorMetrics.recordSagaStep("cleanup", jobType, startTime);
      },
      compensate: async (err: any) => {
        // If error when finish job, still set FAILED
        await this.redis.setJobProgress(jobId, 100, "FAILED", { error: err.message });
      }
    });

    // === EXECUTE SAGA ===
    try {
      await saga.execute();

    } catch (err: any) {
      this.context.broker.logger.error(`Job ${jobId} Saga execution failed: `, err.message);
      await this.redis.setJobProgress(jobId, 100, "FAILED", { error: err.message });
      throw err;
    }
  }
}
