import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  Pool,
  type PoolClient,
  type QueryResult,
  type QueryResultRow,
} from 'pg';

export interface DatabaseStatusInfo {
  provider: 'supabase-postgres';
  connected: boolean;
  latencyMs: number | null;
  lastError: string | null;
}

@Injectable()
export class DatabaseService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(DatabaseService.name);
  private pool: Pool | null = null;
  private connected = false;
  private lastError: string | null = null;
  private latencyMs: number | null = null;
  private initPromise: Promise<boolean> | null = null;

  constructor(@Optional() private readonly configService?: ConfigService) {
    const dbUrl =
      this.configService?.get<string>('DATABASE_URL') ?? process.env.DATABASE_URL;

    if (!dbUrl || !dbUrl.trim()) {
      this.lastError = 'DATABASE_URL chưa được cấu hình';
      return;
    }

    const isSupabase =
      dbUrl.includes('supabase.com') || dbUrl.includes('supabase.co');

    this.pool = new Pool({
      connectionString: dbUrl.trim(),
      ssl: isSupabase ? { rejectUnauthorized: false } : undefined,
      max: 10,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 6000,
    });

    this.pool.on('error', (err) => {
      this.connected = false;
      this.lastError = err.message;
      this.logger.warn(`[DatabaseService] Pool error: ${err.message}`);
    });
  }

  async onModuleInit(): Promise<void> {
    await this.ensureReady();
  }

  async onModuleDestroy(): Promise<void> {
    if (this.pool) {
      await this.pool.end().catch(() => undefined);
      this.pool = null;
      this.connected = false;
    }
  }

  /**
   * Ensures the initial Supabase PostgreSQL handshake and classroom_settings table
   * check complete once without race conditions across module onModuleInit hooks.
   */
  ensureReady(): Promise<boolean> {
    if (!this.initPromise) {
      this.initPromise = this.initializeConnection();
    }
    return this.initPromise;
  }

  private async initializeConnection(): Promise<boolean> {
    if (!this.pool) {
      this.logger.warn('[DatabaseService] No pg Pool configured; running with local fallback.');
      return false;
    }

    const startedAt = Date.now();
    try {
      await this.pool.query('SELECT 1');
      this.latencyMs = Date.now() - startedAt;
      this.connected = true;
      this.lastError = null;

      await this.pool.query(`
        CREATE TABLE IF NOT EXISTS "classroom_settings" (
          "key" VARCHAR(100) PRIMARY KEY,
          "value_json" JSONB NOT NULL DEFAULT '{}'::jsonb,
          "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
      `);

      this.logger.log(
        `[DatabaseService] Connected to Supabase PostgreSQL (${this.latencyMs}ms)`,
      );
      return true;
    } catch (err) {
      this.connected = false;
      this.latencyMs = null;
      this.lastError = err instanceof Error ? err.message : String(err);
      this.logger.warn(
        `[DatabaseService] Could not connect to Supabase PostgreSQL: ${this.lastError}`,
      );
      return false;
    }
  }

  isAvailable(): boolean {
    return this.pool !== null && this.connected;
  }

  getStatus(): DatabaseStatusInfo {
    return {
      provider: 'supabase-postgres',
      connected: this.isAvailable(),
      latencyMs: this.latencyMs,
      lastError: this.lastError,
    };
  }

  async ping(): Promise<{ connected: boolean; latencyMs: number | null; error?: string }> {
    if (!this.pool) {
      return {
        connected: false,
        latencyMs: null,
        error: this.lastError ?? 'DATABASE_URL chưa được cấu hình',
      };
    }

    const startedAt = Date.now();
    try {
      await this.pool.query('SELECT 1');
      this.latencyMs = Date.now() - startedAt;
      this.connected = true;
      this.lastError = null;
      return {
        connected: true,
        latencyMs: this.latencyMs,
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.connected = false;
      this.latencyMs = null;
      this.lastError = message;
      return {
        connected: false,
        latencyMs: null,
        error: message,
      };
    }
  }

  async query<T extends QueryResultRow = QueryResultRow>(
    text: string,
    params?: unknown[],
  ): Promise<QueryResult<T>> {
    if (!this.pool) {
      throw new Error('Database pool is not initialized');
    }
    try {
      const result = await this.pool.query<T>(text, params);
      this.connected = true;
      this.lastError = null;
      return result;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (
        message.includes('ECONNREFUSED') ||
        message.includes('ENOTFOUND') ||
        message.includes('ETIMEDOUT') ||
        message.includes('Connection terminated')
      ) {
        this.connected = false;
        this.lastError = message;
      }
      throw err;
    }
  }

  async withTransaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
    if (!this.pool) {
      throw new Error('Database pool is not initialized');
    }
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const result = await fn(client);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw err;
    } finally {
      client.release();
    }
  }
}
