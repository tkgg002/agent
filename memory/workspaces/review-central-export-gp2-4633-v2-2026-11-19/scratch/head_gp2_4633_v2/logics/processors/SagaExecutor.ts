// <DOCUMENT filename="logics/processors/SagaExecutor.ts">
import { LoggerInstance } from "moleculer";
import { SpanStatusCode } from "@opentelemetry/api";
import { traceAsync } from "../../utils/observability";

export interface SagaStep {
  name: string;
  execute: () => Promise<any>;
  compensate: (error: any) => Promise<void>;
}

export class SagaExecutor {
  private steps: SagaStep[] = [];
  private logger: LoggerInstance;

  public constructor(logger: LoggerInstance) {
    this.logger = logger;
  }

  public addStep(step: SagaStep): void {
    this.steps.push(step);
  }

  public async execute(): Promise<void> {
    for (let i = 0; i < this.steps.length; i++) {
      const step = this.steps[i];

      // === TRACING: Create Span for Step ===
      await traceAsync(`export_step.${step.name}`, async span => {
        try {
          // this.logger.debug(`[Saga] Executing step: ${step.name}`);
          await step.execute();
          span.setStatus({ code: SpanStatusCode.OK });
        } catch (err: any) {
          // Capture error into Trace
          span.recordException(err);
          span.setStatus({ code: SpanStatusCode.ERROR, message: err.message });

          this.logger.error(`[Saga] Step '${step.name}' failed. Initiating rollback... Reason: ${err.message}`);

          // Begin Rollback (will have its own span)
          await this.rollback(i, err);
          throw err;
        }
      });
    }
  }

  private async rollback(failedIndex: number, originalError: any): Promise<void> {
    // Create Span for entire Rollback process
    await traceAsync("export_rollback", async rollbackSpan => {
      rollbackSpan.setAttribute("failed.step.index", failedIndex);

      for (let i = failedIndex; i >= 0; i--) {
        const step = this.steps[i];
        try {
          // Create Span for each Compensate step
          await traceAsync(`export_compensate.${step.name}`, async span => {
            this.logger.warn(`[Saga] Compensating step: ${step.name}`);
            await step.compensate(originalError);
          });
        } catch (compErr: any) {
          this.logger.error(`[Saga] Compensation for '${step.name}' failed: ${compErr.message}`);
          // Errors during compensation do not affect rollback; only recorded in parent span
          rollbackSpan.recordException(compErr);
        }
      }
    });
  }
}
