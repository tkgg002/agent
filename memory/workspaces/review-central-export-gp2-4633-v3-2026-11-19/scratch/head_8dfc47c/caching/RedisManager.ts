// <DOCUMENT filename="caching/RedisManager.ts">
import Redis from "ioredis";
import { context, propagation, trace } from "@opentelemetry/api";
import { SVC_ENV } from "../svc-env";
// === OTEL IMPORTS ===

export class RedisManager {
  private static instance: RedisManager;
  public client: Redis;
  public subscriber: Redis;
  private lastSentinelErrorLog: number = 0;

  private constructor() {
    const sentinelHosts = SVC_ENV.get().REDIS_SENTINEL_HOSTS;

    const baseConfig = {
      password: SVC_ENV.get().REDIS_PASS,
      db: parseInt(SVC_ENV.get().REDIS_DB, 10),
      retryStrategy: (times: number) => Math.min(times * 50, 2000)
    };

    const isLocal = process.env.npm_lifecycle_event === "local" || process.env.NODE_ENV === "development" || process.env.NODE_ENV === "local";

    if (sentinelHosts && !isLocal) {
      const sentinels = sentinelHosts.split(",").map(host => {
        const [hostname, port] = host.trim().split(":");
        return { host: hostname, port: parseInt(port, 10) };
      });

      const sentinelConfig: any = {
        ...baseConfig,
        sentinels,
        name: SVC_ENV.get().REDIS_SENTINEL_MASTER_NAME || "mymaster"
      };

      if (SVC_ENV.get().REDIS_SENTINEL_PASSWORD) {
        sentinelConfig.sentinelPassword = SVC_ENV.get().REDIS_SENTINEL_PASSWORD;
      }

      this.client = new Redis(sentinelConfig);
      this.subscriber = this.client.duplicate();

      this.client.on("error", err => {
        if (!this.lastSentinelErrorLog || Date.now() - this.lastSentinelErrorLog > 60000) {
          console.warn("[RedisManager] Redis Sentinel connection issue:", err.message);
          this.lastSentinelErrorLog = Date.now();
        }
      });

      this.subscriber.on("error", err => {
        if (!this.lastSentinelErrorLog || Date.now() - this.lastSentinelErrorLog > 60000) {
          console.warn("[RedisManager] Redis Sentinel subscriber issue:", err.message);
        }
      });
    } else {
      this.client = new Redis({
        host: SVC_ENV.get().REDIS_HOST,
        port: parseInt(SVC_ENV.get().REDIS_PORT, 10),
        ...baseConfig
      });

      this.subscriber = this.client.duplicate();
    }
  }

  public static getInstance(): RedisManager {
    if (!RedisManager.instance) {
      RedisManager.instance = new RedisManager();
    }
    return RedisManager.instance;
  }

  // === QUEUE (WITH TRACING) ===
  public async enqueue(queue: string, job: any, priority = 0): Promise<string> {
    const jobId = `job:${Date.now()}:${Math.random()}`;

    // 1. Inject trace context into the job payload
    // (So the worker on the other side knows which request this job came from)
    const carrier = {};
    propagation.inject(context.active(), carrier);

    const payload = {
      id: jobId,
      ...job,
      __traceContext: carrier, // Attach trace context to job payload
      __enqueuedAt: Date.now() // Track when job was enqueued
    };

    await this.client.zadd(`queue:${queue}`, priority, JSON.stringify(payload));
    return jobId;
  }

  public async dequeue(queue: string): Promise<any | null> {
    const result = await this.client.zpopmin(`queue:${queue}`, 1);
    if (!result || result.length === 0) { return null; }

    const job = JSON.parse(result[0]);
    // Note: Extract context : in Worker
    return job;
  }

  // === JOB TRACKING ===
  public async setJobProgress(jobId: string, progress: number, status: string, meta?: any) {
    await this.client.hset(`job:${jobId}`, {
      progress,
      status,
      updatedAt: Date.now(),
      ...meta
    });
    await this.client.expire(`job:${jobId}`, 259200);
  }

  public async getJobStatus(jobId: string): Promise<any> {
    return await this.client.hgetall(`job:${jobId}`);
  }

  // === LOCK ===
  public async acquireLock(key: string, value: string, ttl = 30000): Promise<boolean> {
    const res = await this.client.set(`lock:${key}`, value, "PX", ttl, "NX");
    return res === "OK";
  }

  public async releaseLock(key: string, value: string): Promise<boolean> {
    const script = `
      if redis.call("get", KEYS[1]) == ARGV[1] then
        return redis.call("del", KEYS[1])
      else
        return 0
      end
    `;
    return (await this.client.eval(script, 1, `lock:${key}`, value)) === 1;
  }

  public async get(key: string): Promise<string | null> { return this.client.get(key); }
  public async set(key: string, value: any, ttl?: number): Promise<string> {
    return ttl ? this.client.set(key, value, "EX", ttl) : this.client.set(key, value);
  }
  public async del(key: string): Promise<number> { return this.client.del(key); }
  public async ping(): Promise<string> {
    const start = Date.now();
    const reply = await this.client.ping();
    return `${reply} (${Date.now() - start}ms)`;
  }
}
