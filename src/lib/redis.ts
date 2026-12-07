import Redis from "ioredis";
import { env } from "@/config/env";
import { logger } from "@/lib/logger";

type MemoryEntry = { value: string; expiresAt: number | null };

/**
 * In-memory fallback store used ONLY in non-production environments when Redis is unavailable.
 */
class DevMemoryStore {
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
  devMemStore?: DevMemoryStore;
};

const devMem = globalForRedis.devMemStore ?? new DevMemoryStore();
if (env.NODE_ENV !== "production") {
  globalForRedis.devMemStore = devMem;
}

function createRedisClient(url: string, label: string): Redis {
  const client = new Redis(url, {
    maxRetriesPerRequest: null,
    lazyConnect: true,
    enableOfflineQueue: false,
    retryStrategy(times) {
      if (env.NODE_ENV !== "production" && times > 1) {
        return null;
      }
      return Math.min(times * 250, 3000);
    },
  });

  client.on("error", (err) => {
    if (env.NODE_ENV === "production") {
      logger.error({ err, label }, "Redis connection error");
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
  try {
    if (redisCache.status === "ready") {
      const raw = await redisCache.get(key);
      return raw ? (JSON.parse(raw) as T) : null;
    }
    await redisCache.connect();
    const raw = await redisCache.get(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    if (env.NODE_ENV === "production") throw new Error("Redis cache unavailable in production");
    const raw = devMem.get(key);
    return raw ? (JSON.parse(raw) as T) : null;
  }
}

export async function cacheSet(key: string, value: unknown, ttlSeconds: number): Promise<void> {
  const serialized = JSON.stringify(value);
  try {
    if (redisCache.status !== "ready") await redisCache.connect();
    await redisCache.set(key, serialized, "EX", ttlSeconds);
  } catch {
    if (env.NODE_ENV === "production") throw new Error("Redis cache unavailable in production");
    devMem.set(key, serialized, ttlSeconds);
  }
}

export async function cacheDel(key: string): Promise<void> {
  try {
    if (redisCache.status !== "ready") await redisCache.connect();
    await redisCache.del(key);
  } catch {
    if (env.NODE_ENV !== "production") devMem.del(key);
  }
}

export async function acquireDistributedLock(key: string, ttlSeconds = 30): Promise<boolean> {
  const lockKey = `lock:${key}`;
  try {
    if (redisQueue.status !== "ready") await redisQueue.connect();
    const result = await redisQueue.set(lockKey, "1", "EX", ttlSeconds, "NX");
    return result === "OK";
  } catch {
    if (env.NODE_ENV === "production") throw new Error("Redis lock store unavailable");
    return devMem.setNx(lockKey, "1", ttlSeconds);
  }
}

export async function releaseDistributedLock(key: string): Promise<void> {
  const lockKey = `lock:${key}`;
  try {
    if (redisQueue.status !== "ready") await redisQueue.connect();
    await redisQueue.del(lockKey);
  } catch {
    if (env.NODE_ENV !== "production") devMem.del(lockKey);
  }
}

export async function incrementCounter(key: string, windowSeconds: number): Promise<number> {
  try {
    if (redisCache.status !== "ready") await redisCache.connect();
    const count = await redisCache.incr(key);
    if (count === 1) {
      await redisCache.expire(key, windowSeconds);
    }
    return count;
  } catch {
    if (env.NODE_ENV === "production") return 1;
    return devMem.incr(key, windowSeconds);
  }
}
