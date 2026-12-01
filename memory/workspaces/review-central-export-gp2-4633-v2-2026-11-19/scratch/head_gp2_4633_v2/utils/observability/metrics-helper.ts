// utils/observability/metrics-helper.ts
/* eslint-disable camelcase */
/**
 * Simple metrics helper functions
 *
 * Lightweight wrappers around OpenTelemetry metrics to reduce boilerplate
 */
import { metrics } from "@opentelemetry/api";

const meter = metrics.getMeter("centralized-export-service");

// ============================================================================
// EXTERNAL SERVICE CALL METRICS
// ============================================================================

const externalCallDuration = meter.createHistogram(
    "external_service_call_duration_seconds",
    { description: "Response time of external services", unit: "s" }
);

const externalCallFailures = meter.createCounter(
    "external_service_call_failure_total",
    { description: "Number of errors when calling external services" }
);

/**
 * Measure external service call with automatic metrics recording
 *
 * @example
 * ```typescript
 * const result = await measureExternalCall(
 *   'storage-gateway',
 *   'upload',
 *   async () => await broker.call('storage.upload', data)
 * );
 * ```
 */
export async function measureExternalCall<T>(
    serviceName: string,
    operation: string,
    fn: () => Promise<T>
): Promise<T> {
    const startTime = Date.now();

    try {
        const result = await fn();

        // Record success
        const duration = (Date.now() - startTime) / 1000;
        externalCallDuration.record(duration, {
            service_name: serviceName,
            operation
        });

        return result;
    } catch (error: any) {
        // Record failure
        const duration = (Date.now() - startTime) / 1000;
        externalCallDuration.record(duration, {
            service_name: serviceName,
            operation
        });

        const errorType = error.code ? `ErrorCode_${error.code}` : "UnknownError";
        externalCallFailures.add(1, {
            service_name: serviceName,
            operation,
            error_type: errorType
        });

        throw error;
    }
}

// ============================================================================
// WORKER METRICS
// ============================================================================

const activeJobs = meter.createUpDownCounter(
    "export_jobs_active",
    { description: "Number of jobs currently being processed" }
);

const pendingJobs = meter.createUpDownCounter(
    "export_jobs_pending",
    { description: "Number of jobs waiting in queue" }
);

const jobDuration = meter.createHistogram(
    "export_job_duration_seconds",
    { description: "Time taken from job start to completion", unit: "s" }
);

const jobCompleted = meter.createCounter(
    "export_job_completed_total",
    { description: "Total number of jobs completed" }
);

const jobFailures = meter.createCounter(
    "export_job_failure_total",
    { description: "Total number of jobs failed by error type" }
);

const queueLatency = meter.createHistogram(
    "export_queue_job_latency_seconds",
    { description: "Time from job enqueue to job start", unit: "s" }
);

const queueTimeouts = meter.createCounter(
    "export_queue_job_timeout_total",
    { description: "Number of jobs that timed out in queue" }
);

export const workerMetrics = {
    /**
     * Increment active jobs counter
     */
    jobStarted: (jobType: string) => {
        activeJobs.add(1, { job_type: jobType });
    },

    /**
     * Decrement active jobs and record completion
     */
    jobCompleted: (jobType: string, status: "success" | "failed", startTime: number) => {
        activeJobs.add(-1, { job_type: jobType });

        const duration = (Date.now() - startTime) / 1000;
        jobDuration.record(duration, { job_type: jobType });

        jobCompleted.add(1, {
            job_type: jobType,
            status
        });
    },

    /**
     * Record job failure
     */
    jobFailed: (jobType: string, errorType: string) => {
        jobFailures.add(1, {
            job_type: jobType,
            error_type: errorType
        });
    },

    /**
     * Record queue latency
     */
    recordQueueLatency: (jobType: string, enqueuedAt: number) => {
        const latency = (Date.now() - enqueuedAt) / 1000;
        queueLatency.record(latency, { job_type: jobType });
    },

    /**
     * Record queue timeout
     */
    recordQueueTimeout: (jobType: string) => {
        queueTimeouts.add(1, { job_type: jobType });
    },

    /**
     * Update pending jobs count
     */
    setPendingJobs: (count: number, jobType?: string) => {
        if (jobType) {
            pendingJobs.add(count, { job_type: jobType });
        }
    }
};

// ============================================================================
// PROCESSOR METRICS
// ============================================================================

const sagaStepDuration = meter.createHistogram(
    "export_saga_step_duration_seconds",
    { description: "Duration of saga steps", unit: "s" }
);

const exportedRecords = meter.createCounter(
    "exported_records_total",
    { description: "Total number of records exported successfully" }
);

const exportedFileSize = meter.createHistogram(
    "exported_file_size_bytes",
    { description: "Size of exported files", unit: "By" }
);

export const processorMetrics = {
    /**
     * Record saga step duration
     */
    recordSagaStep: (stepName: string, jobType: string, startTime: number) => {
        const duration = (Date.now() - startTime) / 1000;
        sagaStepDuration.record(duration, {
            step_name: stepName,
            job_type: jobType
        });
    },

    /**
     * Record exported records count
     */
    recordExportedRecords: (count: number, jobType: string) => {
        exportedRecords.add(count, { job_type: jobType });
    },

    /**
     * Record exported file size
     */
    recordFileSize: (sizeBytes: number, jobType: string) => {
        exportedFileSize.record(sizeBytes, { job_type: jobType });
    }
};
