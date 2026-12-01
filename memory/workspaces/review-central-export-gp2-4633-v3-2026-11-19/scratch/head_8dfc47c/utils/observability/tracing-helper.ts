// utils/observability/tracing-helper.ts
/**
 * Simple tracing helper functions
 *
 * Lightweight wrappers around OpenTelemetry tracing to reduce boilerplate
 */
import { trace as otelTrace, SpanStatusCode, Span } from "@opentelemetry/api";

const tracer = otelTrace.getTracer("centralized-export-service");

/**
 * Execute function within a traced span with automatic error handling
 *
 * @example
 * ```typescript
 * const result = await traceAsync('operation-name', async (span) => {
 *   span.setAttribute('key', 'value');
 *   return await doWork();
 * });
 * ```
 */
export async function traceAsync<T>(
    spanName: string,
    fn: (span: Span) => Promise<T>,
    attributes?: Record<string, any>
): Promise<T> {
    return await tracer.startActiveSpan(spanName, async span => {
        // Set attributes if provided
        if (attributes) {
            Object.entries(attributes).forEach(([key, value]) => {
                span.setAttribute(key, value);
            });
        }

        try {
            const result = await fn(span);
            span.setStatus({ code: SpanStatusCode.OK });
            return result;
        } catch (error: any) {
            span.recordException(error);
            span.setStatus({ code: SpanStatusCode.ERROR, message: error.message });
            throw error;
        } finally {
            span.end();
        }
    });
}

/**
 * Simple trace wrapper without span access
 *
 * @example
 * ```typescript
 * const result = await trace('operation-name', async () => {
 *   return await doWork();
 * }, { key: 'value' });
 * ```
 */
export async function trace<T>(
    spanName: string,
    fn: () => Promise<T>,
    attributes?: Record<string, any>
): Promise<T> {
    return await traceAsync(spanName, async span => await fn(), attributes);
}

/**
 * Get the tracer instance for advanced usage
 */
export function getTracer() {
    return tracer;
}
