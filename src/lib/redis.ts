import Redis from "ioredis";
import { env } from "@/config/env";
import { logger } from "@/lib/logger";

type MemoryEntry = { value: string; expiresAt: number | null };

const MAX_MEMORY_CACHE_ENTRIES = 2000;

/**
 * In-memory TTL cache/lock fallback when Redis is unconfigured or temporarily unreachable
 * (e.g. local dev or serverless deployments without external Redis provisioned).
 */
class MemoryFallbackStore {
  private map = new Map<string, MemoryEntry>();

  get(key: string): string | null {
    const entry = this.map.get(key);
    if (!entry) return null;
    if (entry.expiresAt && Date.now() > entry.expiresAt) {
      this.map.delete(key);
      return null;
    }
    return entry.value;
  }

  set(key: string, value: string, ttlSeconds?: number): void {
    if (this.map.size >= MAX_MEMORY_CACHE_ENTRIES && !this.map.has(key)) {
      const oldestKey = this.map.keys().next().value;
      if (oldestKey !== undefined) this.map.delete(oldestKey);
    }
    const expiresAt = ttlSeconds ? Date.now() + ttlSeconds * 1000 : null;
    this.map.set(key, { value, expiresAt });
  }

  setNx(key: string, value: string, ttlSeconds: number): boolean {
    const existing = this.get(key);
    if (existing !== null) return false;
    this.set(key, value, ttlSeconds);
    return true;
  }

  del(key: string): void {
    this.map.delete(key);
  }

  incr(key: string, ttlSeconds: number): number {
    const current = this.get(key);
    const next = current ? Number.parseInt(current, 10) + 1 : 1;
    const existing = this.map.get(key);
    const expiresAt = existing?.expiresAt ?? Date.now() + ttlSeconds * 1000;
    this.map.set(key, { value: String(next), expiresAt });
    return next;
  }
}

const globalForRedis = globalThis as unknown as {
  redisCache?: Redis;
  redisQueue?: Redis;
  memoryFallbackStore?: MemoryFallbackStore;
  redisWarned?: Set<string>;
};

const fallbackStore = globalForRedis.memoryFallbackStore ?? new MemoryFallbackStore();
globalForRedis.memoryFallbackStore = fallbackStore;
const warnedLabels = globalForRedis.redisWarned ?? new Set<string>();
globalForRedis.redisWarned = warnedLabels;

function isLocalhostRedisUrl(url: string): boolean {
  return (
    !url ||
    url.includes("://localhost") ||
    url.includes("://127.0.0.1") ||
    url.includes("://[::1]")
  );
}

function isRedisEnabled(url: string, explicitEnvKey: "REDIS_CACHE_URL" | "REDIS_QUEUE_URL"): boolean {
  const raw = process.env[explicitEnvKey];
  if (env.NODE_ENV === "production") {
    return Boolean(raw && !isLocalhostRedisUrl(raw));
  }
  return Boolean(url);
}

function warnFallbackOnce(label: string, err?: unknown) {
  if (warnedLabels.has(label)) return;
  warnedLabels.add(label);
  logger.warn({ err, label }, "Redis unavailable; using in-memory fallback store");
}

function createRedisClient(url: string, label: string): Redis {
  const client = new Redis(url, {
    maxRetriesPerRequest: 1,
    connectTimeout: 1500,
    lazyConnect: true,
    enableOfflineQueue: false,
    retryStrategy(times) {
      if (times > 1) return null;
      return 250;
    },
  });

  client.on("error", (err) => {
    if (env.NODE_ENV === "production" && !isLocalhostRedisUrl(url)) {
      warnFallbackOnce(label, err);
    }
  });

  return client;
}

export const redisCache =
  globalForRedis.redisCache ?? createRedisClient(env.REDIS_CACHE_URL, "redis-cache");

export const redisQueue =
  globalForRedis.redisQueue ?? createRedisClient(env.REDIS_QUEUE_URL, "redis-queue");

if (env.NODE_ENV !== "production") {
  globalForRedis.redisCache = redisCache;
  globalForRedis.redisQueue = redisQueue;
}

export async function cacheGet<T>(key: string): Promise<T | null> {
  if (!isRedisEnabled(env.REDIS_CACHE_URL, "REDIS_CACHE_URL")) {
    const raw = fallbackStore.get(key);
    return raw ? (JSON.parse(raw) as T) : null;
  }
  try {
    if (redisCache.status !== "ready") await redisCache.connect();
    const raw = await redisCache.get(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch (err) {
    warnFallbackOnce("redis-cache", err);
    const raw = fallbackStore.get(key);
    return raw ? (JSON.parse(raw) as T) : null;
  }
}

export async function cacheSet(key: string, value: unknown, ttlSeconds: number): Promise<void> {
  const serialized = JSON.stringify(value);
  if (!isRedisEnabled(env.REDIS_CACHE_URL, "REDIS_CACHE_URL")) {
    fallbackStore.set(key, serialized, ttlSeconds);
    return;
  }
  try {
    if (redisCache.status !== "ready") await redisCache.connect();
    await redisCache.set(key, serialized, "EX", ttlSeconds);
  } catch (err) {
    warnFallbackOnce("redis-cache", err);
    fallbackStore.set(key, serialized, ttlSeconds);
  }
}

export async function cacheDel(key: string): Promise<void> {
  fallbackStore.del(key);
  if (!isRedisEnabled(env.REDIS_CACHE_URL, "REDIS_CACHE_URL")) return;
  try {
    if (redisCache.status !== "ready") await redisCache.connect();
    await redisCache.del(key);
  } catch (err) {
    warnFallbackOnce("redis-cache", err);
  }
}

export async function acquireDistributedLock(key: string, ttlSeconds = 30): Promise<boolean> {
  const lockKey = `lock:${key}`;
  if (!isRedisEnabled(env.REDIS_QUEUE_URL, "REDIS_QUEUE_URL")) {
    return fallbackStore.setNx(lockKey, "1", ttlSeconds);
  }
  try {
    if (redisQueue.status !== "ready") await redisQueue.connect();
    const result = await redisQueue.set(lockKey, "1", "EX", ttlSeconds, "NX");
    return result === "OK";
  } catch (err) {
    warnFallbackOnce("redis-queue", err);
    return fallbackStore.setNx(lockKey, "1", ttlSeconds);
  }
}

export async function releaseDistributedLock(key: string): Promise<void> {
  const lockKey = `lock:${key}`;
  fallbackStore.del(lockKey);
  if (!isRedisEnabled(env.REDIS_QUEUE_URL, "REDIS_QUEUE_URL")) return;
  try {
    if (redisQueue.status !== "ready") await redisQueue.connect();
    await redisQueue.del(lockKey);
  } catch (err) {
    warnFallbackOnce("redis-queue", err);
  }
}

export async function incrementCounter(key: string, windowSeconds: number): Promise<number> {
  if (!isRedisEnabled(env.REDIS_CACHE_URL, "REDIS_CACHE_URL")) {
    return fallbackStore.incr(key, windowSeconds);
  }
  try {
    if (redisCache.status !== "ready") await redisCache.connect();
    const count = await redisCache.incr(key);
    if (count === 1) {
      await redisCache.expire(key, windowSeconds);
    }
    return count;
  } catch (err) {
    warnFallbackOnce("redis-cache", err);
    return fallbackStore.incr(key, windowSeconds);
  }
}
