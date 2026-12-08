import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { RoleName } from '@school-mdm/contracts';
import { DatabaseService } from '../database/database.service';
import {
  AuthRepositoryPort,
  InMemoryAuthRepository,
  type StoredAuditLogRecord,
  type StoredRefreshTokenRecord,
  type StoredUserRecord,
} from './auth.repository';
import { PasswordService } from './password.service';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface UserRow {
  id: string;
  email: string;
  password_hash: string;
  full_name: string;
  is_active: boolean;
  failed_login_attempts: number;
  locked_until: Date | null;
  last_login_at: Date | null;
  password_changed_at: Date | null;
  deleted_at: Date | null;
  roles: RoleName[] | null;
  assigned_class_ids: string[] | null;
}

interface RefreshTokenRow {
  id: string;
  user_id: string;
  token_hash: string;
  family_id: string;
  user_agent: string | null;
  ip_address: string | null;
  expires_at: Date;
  revoked_at: Date | null;
  replaced_by_token_id: string | null;
  created_at: Date;
}

interface AuditLogRow {
  id: string;
  actor_user_id: string | null;
  actor_role: string | null;
  action: string;
  target_type: string;
  target_id: string | null;
  result: 'SUCCESS' | 'FAILURE';
  request_id: string | null;
  ip_address: string | null;
  user_agent: string | null;
  metadata: Record<string, unknown> | null;
  created_at: Date;
}

@Injectable()
export class PostgresAuthRepository extends AuthRepositoryPort implements OnModuleInit {
  private readonly logger = new Logger(PostgresAuthRepository.name);

  constructor(
    private readonly db: DatabaseService,
    private readonly fallback: InMemoryAuthRepository,
    private readonly passwordService: PasswordService,
  ) {
    super();
  }

  async onModuleInit(): Promise<void> {
    const ready = await this.db.ensureReady();
    if (!ready) {
      return;
    }

    try {
      const countRes = await this.db.query<{ cnt: number }>(
        'SELECT COUNT(*)::int AS cnt FROM "users"',
      );
      if ((countRes.rows[0]?.cnt ?? 0) === 0) {
        await this.seedDefaultUsers();
      }
    } catch (err) {
      this.logger.warn(
        `[PostgresAuthRepository] Seed check failed: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  private async seedDefaultUsers(): Promise<void> {
    const seeds: Array<{
      email: string;
      password: string;
      fullName: string;
      role: RoleName;
    }> = [
      {
        email: 'admin@school.local',
        password: 'Admin@123456',
        fullName: 'Quản trị viên Hệ thống',
        role: 'ADMIN',
      },
      {
        email: 'teacher@school.local',
        password: 'Teacher@123456',
        fullName: 'Giáo viên Bộ môn',
        role: 'TEACHER',
      },
    ];

    await this.db.withTransaction(async (client) => {
      for (const seed of seeds) {
        const hash = this.passwordService.hashPassword(seed.password);
        const userRes = await client.query<{ id: string }>(
          `
          INSERT INTO "users" ("email", "password_hash", "full_name", "is_active")
          VALUES ($1, $2, $3, true)
          ON CONFLICT ("email") DO NOTHING
          RETURNING "id"
          `,
          [seed.email.toLowerCase(), hash, seed.fullName],
        );

        let userId = userRes.rows[0]?.id;
        if (!userId) {
          const existing = await client.query<{ id: string }>(
            'SELECT "id" FROM "users" WHERE "email" = $1',
            [seed.email.toLowerCase()],
          );
          userId = existing.rows[0]?.id;
        }
        if (!userId) continue;

        await client.query(
          `
          INSERT INTO "roles" ("code", "name")
          VALUES ($1::"RoleCode", $2)
          ON CONFLICT ("code") DO NOTHING
          `,
          [
            seed.role,
            seed.role === 'ADMIN' ? 'Quản trị viên hệ thống' : 'Giáo viên đứng lớp',
          ],
        );

        await client.query(
          `
          INSERT INTO "user_roles" ("user_id", "role_id")
          SELECT $1, "id" FROM "roles" WHERE "code" = $2::"RoleCode"
          ON CONFLICT ("user_id", "role_id") DO NOTHING
          `,
          [userId, seed.role],
        );
      }
    });

    this.logger.log('[PostgresAuthRepository] Seeded default ADMIN and TEACHER accounts.');
  }

  private mapUserRow(row: UserRow): StoredUserRecord {
    return {
      id: row.id,
      email: row.email,
      passwordHash: row.password_hash,
      fullName: row.full_name,
      isActive: row.is_active,
      failedLoginAttempts: row.failed_login_attempts,
      lockedUntil: row.locked_until ? new Date(row.locked_until) : null,
      lastLoginAt: row.last_login_at ? new Date(row.last_login_at) : null,
      passwordChangedAt: row.password_changed_at ? new Date(row.password_changed_at) : null,
      deletedAt: row.deleted_at ? new Date(row.deleted_at) : null,
      roles: Array.isArray(row.roles) ? row.roles : [],
      assignedClassIds: Array.isArray(row.assigned_class_ids) ? row.assigned_class_ids : [],
    };
  }

  private mapRefreshTokenRow(row: RefreshTokenRow): StoredRefreshTokenRecord {
    return {
      id: row.id,
      userId: row.user_id,
      tokenHash: row.token_hash,
      familyId: row.family_id,
      userAgent: row.user_agent,
      ipAddress: row.ip_address,
      expiresAt: new Date(row.expires_at),
      revokedAt: row.revoked_at ? new Date(row.revoked_at) : null,
      replacedByTokenId: row.replaced_by_token_id,
      createdAt: new Date(row.created_at),
    };
  }

  private mapAuditLogRow(row: AuditLogRow): StoredAuditLogRecord {
    return {
      id: row.id,
      actorUserId: row.actor_user_id,
      actorRole: row.actor_role,
      action: row.action,
      targetType: row.target_type,
      targetId: row.target_id,
      result: row.result === 'FAILURE' ? 'FAILURE' : 'SUCCESS',
      requestId: row.request_id ?? '',
      ipAddress: row.ip_address,
      userAgent: row.user_agent,
      metadata: row.metadata ?? {},
      createdAt: new Date(row.created_at),
    };
  }

  override async findUserByEmail(email: string): Promise<StoredUserRecord | null> {
    if (!this.db.isAvailable()) {
      return this.fallback.findUserByEmail(email);
    }

    const normalized = email.trim().toLowerCase();
    const res = await this.db.query<UserRow>(
      `
      SELECT
        u.*,
        COALESCE(
          (
            SELECT ARRAY_AGG(r."code"::text ORDER BY r."code")
            FROM "user_roles" ur
            JOIN "roles" r ON r."id" = ur."role_id"
            WHERE ur."user_id" = u."id"
          ),
          ARRAY[]::text[]
        ) AS roles,
        COALESCE(
          (
            SELECT ARRAY_AGG(tc."class_id"::text)
            FROM "teacher_classes" tc
            WHERE tc."teacher_id" = u."id" AND tc."is_active" = true
          ),
          ARRAY[]::text[]
        ) AS assigned_class_ids
      FROM "users" u
      WHERE LOWER(u."email") = $1 AND u."deleted_at" IS NULL
      LIMIT 1
      `,
      [normalized],
    );

    const row = res.rows[0];
    return row ? this.mapUserRow(row) : null;
  }

  override async findUserById(userId: string): Promise<StoredUserRecord | null> {
    if (!this.db.isAvailable()) {
      return this.fallback.findUserById(userId);
    }
    if (!UUID_REGEX.test(userId)) {
      return this.fallback.findUserById(userId);
    }

    const res = await this.db.query<UserRow>(
      `
      SELECT
        u.*,
        COALESCE(
          (
            SELECT ARRAY_AGG(r."code"::text ORDER BY r."code")
            FROM "user_roles" ur
            JOIN "roles" r ON r."id" = ur."role_id"
            WHERE ur."user_id" = u."id"
          ),
          ARRAY[]::text[]
        ) AS roles,
        COALESCE(
          (
            SELECT ARRAY_AGG(tc."class_id"::text)
            FROM "teacher_classes" tc
            WHERE tc."teacher_id" = u."id" AND tc."is_active" = true
          ),
          ARRAY[]::text[]
        ) AS assigned_class_ids
      FROM "users" u
      WHERE u."id" = $1::uuid AND u."deleted_at" IS NULL
      LIMIT 1
      `,
      [userId],
    );

    const row = res.rows[0];
    return row ? this.mapUserRow(row) : null;
  }

  override async updateUserLoginFailure(
    userId: string,
    failedAttempts: number,
    lockedUntil: Date | null,
  ): Promise<void> {
    if (!this.db.isAvailable() || !UUID_REGEX.test(userId)) {
      return this.fallback.updateUserLoginFailure(userId, failedAttempts, lockedUntil);
    }

    await this.db.query(
      `
      UPDATE "users"
      SET "failed_login_attempts" = $2,
          "locked_until" = $3,
          "updated_at" = NOW()
      WHERE "id" = $1::uuid
      `,
      [userId, failedAttempts, lockedUntil],
    );
  }

  override async updateUserLoginSuccess(userId: string, loggedInAt: Date): Promise<void> {
    if (!this.db.isAvailable() || !UUID_REGEX.test(userId)) {
      return this.fallback.updateUserLoginSuccess(userId, loggedInAt);
    }

    await this.db.query(
      `
      UPDATE "users"
      SET "failed_login_attempts" = 0,
          "locked_until" = NULL,
          "last_login_at" = $2,
          "updated_at" = NOW()
      WHERE "id" = $1::uuid
      `,
      [userId, loggedInAt],
    );
  }

  override async updateUserPassword(
    userId: string,
    newPasswordHash: string,
    changedAt: Date,
  ): Promise<void> {
    if (!this.db.isAvailable() || !UUID_REGEX.test(userId)) {
      return this.fallback.updateUserPassword(userId, newPasswordHash, changedAt);
    }

    await this.db.query(
      `
      UPDATE "users"
      SET "password_hash" = $2,
          "password_changed_at" = $3,
          "updated_at" = NOW()
      WHERE "id" = $1::uuid
      `,
      [userId, newPasswordHash, changedAt],
    );
  }

  override async createRefreshToken(
    record: Omit<StoredRefreshTokenRecord, 'id' | 'createdAt' | 'revokedAt' | 'replacedByTokenId'>,
  ): Promise<StoredRefreshTokenRecord> {
    if (!this.db.isAvailable() || !UUID_REGEX.test(record.userId)) {
      return this.fallback.createRefreshToken(record);
    }

    const familyId = UUID_REGEX.test(record.familyId) ? record.familyId : randomUUID();
    const res = await this.db.query<RefreshTokenRow>(
      `
      INSERT INTO "refresh_tokens" (
        "user_id", "token_hash", "family_id", "user_agent", "ip_address", "expires_at"
      )
      VALUES ($1::uuid, $2, $3::uuid, $4, $5, $6)
      RETURNING *
      `,
      [
        record.userId,
        record.tokenHash,
        familyId,
        record.userAgent,
        record.ipAddress,
        record.expiresAt,
      ],
    );

    return this.mapRefreshTokenRow(res.rows[0]);
  }

  override async findRefreshTokenByHash(
    tokenHash: string,
  ): Promise<StoredRefreshTokenRecord | null> {
    if (!this.db.isAvailable()) {
      return this.fallback.findRefreshTokenByHash(tokenHash);
    }

    const res = await this.db.query<RefreshTokenRow>(
      `SELECT * FROM "refresh_tokens" WHERE "token_hash" = $1 LIMIT 1`,
      [tokenHash],
    );
    const row = res.rows[0];
    return row ? this.mapRefreshTokenRow(row) : null;
  }

  override async rotateRefreshToken(
    oldTokenId: string,
    newTokenInput: Omit<
      StoredRefreshTokenRecord,
      'id' | 'createdAt' | 'revokedAt' | 'replacedByTokenId'
    >,
  ): Promise<StoredRefreshTokenRecord> {
    if (
      !this.db.isAvailable() ||
      !UUID_REGEX.test(oldTokenId) ||
      !UUID_REGEX.test(newTokenInput.userId)
    ) {
      return this.fallback.rotateRefreshToken(oldTokenId, newTokenInput);
    }

    return this.db.withTransaction(async (client) => {
      const familyId = UUID_REGEX.test(newTokenInput.familyId)
        ? newTokenInput.familyId
        : randomUUID();

      const inserted = await client.query<RefreshTokenRow>(
        `
        INSERT INTO "refresh_tokens" (
          "user_id", "token_hash", "family_id", "user_agent", "ip_address", "expires_at"
        )
        VALUES ($1::uuid, $2, $3::uuid, $4, $5, $6)
        RETURNING *
        `,
        [
          newTokenInput.userId,
          newTokenInput.tokenHash,
          familyId,
          newTokenInput.userAgent,
          newTokenInput.ipAddress,
          newTokenInput.expiresAt,
        ],
      );

      const created = this.mapRefreshTokenRow(inserted.rows[0]);

      await client.query(
        `
        UPDATE "refresh_tokens"
        SET "revoked_at" = NOW(),
            "replaced_by_token_id" = $2::uuid
        WHERE "id" = $1::uuid
        `,
        [oldTokenId, created.id],
      );

      return created;
    });
  }

  override async revokeRefreshTokenById(tokenId: string, revokedAt: Date): Promise<void> {
    if (!this.db.isAvailable() || !UUID_REGEX.test(tokenId)) {
      return this.fallback.revokeRefreshTokenById(tokenId, revokedAt);
    }

    await this.db.query(
      `
      UPDATE "refresh_tokens"
      SET "revoked_at" = $2
      WHERE "id" = $1::uuid AND "revoked_at" IS NULL
      `,
      [tokenId, revokedAt],
    );
  }

  override async revokeRefreshTokenFamily(familyId: string, revokedAt: Date): Promise<void> {
    if (!this.db.isAvailable() || !UUID_REGEX.test(familyId)) {
      return this.fallback.revokeRefreshTokenFamily(familyId, revokedAt);
    }

    await this.db.query(
      `
      UPDATE "refresh_tokens"
      SET "revoked_at" = $2
      WHERE "family_id" = $1::uuid AND "revoked_at" IS NULL
      `,
      [familyId, revokedAt],
    );
  }

  override async revokeAllUserRefreshTokens(userId: string, revokedAt: Date): Promise<void> {
    if (!this.db.isAvailable() || !UUID_REGEX.test(userId)) {
      return this.fallback.revokeAllUserRefreshTokens(userId, revokedAt);
    }

    await this.db.query(
      `
      UPDATE "refresh_tokens"
      SET "revoked_at" = $2
      WHERE "user_id" = $1::uuid AND "revoked_at" IS NULL
      `,
      [userId, revokedAt],
    );
  }

  override async listActiveUserRefreshTokens(
    userId: string,
    now: Date,
  ): Promise<StoredRefreshTokenRecord[]> {
    if (!this.db.isAvailable() || !UUID_REGEX.test(userId)) {
      return this.fallback.listActiveUserRefreshTokens(userId, now);
    }

    const res = await this.db.query<RefreshTokenRow>(
      `
      SELECT * FROM "refresh_tokens"
      WHERE "user_id" = $1::uuid
        AND "revoked_at" IS NULL
        AND "expires_at" > $2
      ORDER BY "created_at" DESC
      `,
      [userId, now],
    );
    return res.rows.map((r) => this.mapRefreshTokenRow(r));
  }

  override async recordAuditLog(
    entry: Omit<StoredAuditLogRecord, 'id' | 'createdAt'>,
  ): Promise<StoredAuditLogRecord> {
    if (!this.db.isAvailable()) {
      return this.fallback.recordAuditLog(entry);
    }

    const validActorUuid =
      entry.actorUserId && UUID_REGEX.test(entry.actorUserId) ? entry.actorUserId : null;

    try {
      const res = await this.db.query<AuditLogRow>(
        `
        INSERT INTO "audit_logs" (
          "actor_user_id",
          "actor_role",
          "action",
          "target_type",
          "target_id",
          "result",
          "request_id",
          "ip_address",
          "user_agent",
          "metadata"
        )
        VALUES (
          CASE
            WHEN $1::uuid IS NOT NULL THEN (SELECT "id" FROM "users" WHERE "id" = $1::uuid)
            ELSE NULL
          END,
          $2,
          $3,
          $4,
          $5,
          $6,
          $7,
          $8,
          $9,
          $10::jsonb
        )
        RETURNING *
        `,
        [
          validActorUuid,
          entry.actorRole,
          entry.action,
          entry.targetType,
          entry.targetId,
          entry.result,
          entry.requestId,
          entry.ipAddress,
          entry.userAgent,
          JSON.stringify(entry.metadata ?? {}),
        ],
      );
      return this.mapAuditLogRow(res.rows[0]);
    } catch (err) {
      this.logger.warn(
        `[PostgresAuthRepository] Failed to persist audit log, using fallback: ${err instanceof Error ? err.message : String(err)}`,
      );
      return this.fallback.recordAuditLog(entry);
    }
  }

  override async listAuditLogs(limit = 100): Promise<StoredAuditLogRecord[]> {
    if (!this.db.isAvailable()) {
      return this.fallback.listAuditLogs(limit);
    }

    const res = await this.db.query<AuditLogRow>(
      `
      SELECT * FROM "audit_logs"
      ORDER BY "created_at" DESC
      LIMIT $1
      `,
      [Math.max(1, Math.min(limit, 500))],
    );
    return res.rows.map((r) => this.mapAuditLogRow(r));
  }
}
