import { Controller, Get, Optional } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { ApiResponse } from '@school-mdm/contracts';
import { DatabaseService, type DatabaseStatusInfo } from '../database/database.service';

export interface SystemHealthPayload {
  service: string;
  status: 'ok';
  mode: string;
  database?: DatabaseStatusInfo;
}

export interface DatabaseHealthPayload {
  provider: 'supabase-postgres';
  connected: boolean;
  latencyMs: number | null;
  error?: string;
  tableCounts?: Record<string, number>;
}

@Controller('health')
export class HealthController {
  constructor(@Optional() private readonly db?: DatabaseService) {}

  @Get()
  getHealth(): ApiResponse<SystemHealthPayload> {
    return {
      data: {
        service: '@school-mdm/api',
        status: 'ok',
        mode: process.env.MDM_DEFAULT_PROVIDER ?? 'CLASSROOM_DPC',
        ...(this.db ? { database: this.db.getStatus() } : {}),
      },
      meta: {
        requestId: randomUUID(),
        timestamp: new Date().toISOString(),
      },
    };
  }

  @Get('db')
  async getDatabaseHealth(): Promise<ApiResponse<DatabaseHealthPayload>> {
    if (!this.db) {
      return {
        data: {
          provider: 'supabase-postgres',
          connected: false,
          latencyMs: null,
          error: 'DatabaseService unavailable',
        },
        meta: {
          requestId: randomUUID(),
          timestamp: new Date().toISOString(),
        },
      };
    }

    const pingResult = await this.db.ping();
    let tableCounts: Record<string, number> | undefined;

    if (pingResult.connected) {
      try {
        const res = await this.db.query<{ table_name: string; row_count: number }>(`
          SELECT 'users' AS table_name, COUNT(*)::int AS row_count FROM users WHERE deleted_at IS NULL
          UNION ALL
          SELECT 'classes', COUNT(*)::int FROM classes WHERE deleted_at IS NULL
          UNION ALL
          SELECT 'devices', COUNT(*)::int FROM devices WHERE deleted_at IS NULL
          UNION ALL
          SELECT 'applications', COUNT(*)::int FROM applications WHERE deleted_at IS NULL
          UNION ALL
          SELECT 'audit_logs', COUNT(*)::int FROM audit_logs
        `);
        tableCounts = {};
        for (const row of res.rows) {
          tableCounts[row.table_name] = row.row_count;
        }
      } catch {
        // Keep ping status even if counts fail
      }
    }

    return {
      data: {
        provider: 'supabase-postgres',
        connected: pingResult.connected,
        latencyMs: pingResult.latencyMs,
        ...(pingResult.error ? { error: pingResult.error } : {}),
        ...(tableCounts ? { tableCounts } : {}),
      },
      meta: {
        requestId: randomUUID(),
        timestamp: new Date().toISOString(),
      },
    };
  }
}
