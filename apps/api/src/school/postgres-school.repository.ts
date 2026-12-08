import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import type {
  AcademicYearDto,
  RoleName,
  SchoolClassDto,
  StudentDto,
  TeacherClassAssignmentDto,
  UserSummaryDto,
} from '@school-mdm/contracts';
import { DatabaseService } from '../database/database.service';
import { InMemorySchoolRepository, SchoolRepositoryPort } from './school.repository';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function formatPgDate(val: Date | string | null): string | null {
  if (!val) return null;
  if (val instanceof Date) {
    return val.toISOString().slice(0, 10);
  }
  return String(val).slice(0, 10);
}

function formatPgIso(val: Date | string): string {
  if (val instanceof Date) return val.toISOString();
  return new Date(val).toISOString();
}

interface UserSummaryRow {
  id: string;
  email: string;
  full_name: string;
  phone: string | null;
  is_active: boolean;
  created_at: Date;
  roles: RoleName[] | null;
  assigned_class_ids: string[] | null;
}

interface AcademicYearRow {
  id: string;
  code: string;
  name: string;
  start_date: Date | string;
  end_date: Date | string;
  is_current: boolean;
  created_at: Date;
}

interface SchoolClassRow {
  id: string;
  academic_year_id: string;
  code: string;
  name: string;
  grade_level: number;
  room_name: string | null;
  is_active: boolean;
  created_at: Date;
  teacher_ids: string[] | null;
}

interface TeacherClassRow {
  id: string;
  teacher_id: string;
  class_id: string;
  role_in_class: 'HOMEROOM' | 'SUBJECT';
  is_active: boolean;
  assigned_at: Date;
}

interface StudentRow {
  id: string;
  class_id: string;
  student_code: string;
  full_name: string;
  date_of_birth: Date | string | null;
  is_active: boolean;
}

@Injectable()
export class PostgresSchoolRepository extends SchoolRepositoryPort implements OnModuleInit {
  private readonly logger = new Logger(PostgresSchoolRepository.name);

  constructor(
    private readonly db: DatabaseService,
    private readonly fallback: InMemorySchoolRepository,
  ) {
    super();
  }

  async onModuleInit(): Promise<void> {
    const ready = await this.db.ensureReady();
    if (!ready) {
      return;
    }

    try {
      await this.seedDefaultSchoolData();
    } catch (err) {
      this.logger.warn(
        `[PostgresSchoolRepository] Default school seed warning: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  private async seedDefaultSchoolData(): Promise<void> {
    const yearId = await this.ensureCurrentAcademicYearId();
    const defaultClasses = [
      { code: '6A1', name: 'Lớp 6A1', gradeLevel: 6, roomName: 'Phòng 201' },
      { code: '6A2', name: 'Lớp 6A2', gradeLevel: 6, roomName: 'Phòng 202' },
      { code: '7A1', name: 'Lớp 7A1', gradeLevel: 7, roomName: 'Phòng 301' },
      { code: 'KHO', name: 'Kho máy dùng chung', gradeLevel: 0, roomName: 'Phòng thiết bị' },
    ];

    for (const cls of defaultClasses) {
      await this.db.query(
        `
        INSERT INTO "classes" ("academic_year_id", "code", "name", "grade_level", "room_name", "is_active")
        VALUES ($1::uuid, $2, $3, $4, $5, true)
        ON CONFLICT ("academic_year_id", "code") DO NOTHING
        `,
        [yearId, cls.code, cls.name, cls.gradeLevel, cls.roomName],
      );
    }
  }

  async ensureCurrentAcademicYearId(): Promise<string> {
    const existing = await this.db.query<{ id: string }>(
      `
      SELECT "id" FROM "academic_years"
      WHERE "deleted_at" IS NULL
      ORDER BY "is_current" DESC, "created_at" ASC
      LIMIT 1
      `,
    );
    if (existing.rows[0]?.id) {
      return existing.rows[0].id;
    }

    const inserted = await this.db.query<{ id: string }>(
      `
      INSERT INTO "academic_years" ("code", "name", "start_date", "end_date", "is_current")
      VALUES ('2025-2026', 'Năm học 2025 - 2026', '2025-09-01', '2026-05-31', true)
      ON CONFLICT ("code") DO UPDATE SET "is_current" = true, "deleted_at" = NULL
      RETURNING "id"
      `,
    );
    return inserted.rows[0].id;
  }

  async ensureClassByCode(classCode: string): Promise<string> {
    const normalized = (classCode || 'KHO').trim() || 'KHO';
    const found = await this.db.query<{ id: string }>(
      `
      SELECT "id" FROM "classes"
      WHERE "code" = $1 AND "deleted_at" IS NULL
      LIMIT 1
      `,
      [normalized],
    );
    if (found.rows[0]?.id) {
      return found.rows[0].id;
    }

    const yearId = await this.ensureCurrentAcademicYearId();
    const gradeMatch = normalized.match(/^(\d+)/);
    const gradeLevel = gradeMatch ? parseInt(gradeMatch[1], 10) : 0;
    const displayName =
      normalized === 'KHO' ? 'Kho máy dùng chung' : `Lớp ${normalized}`;

    const inserted = await this.db.query<{ id: string }>(
      `
      INSERT INTO "classes" ("academic_year_id", "code", "name", "grade_level", "is_active")
      VALUES ($1::uuid, $2, $3, $4, true)
      ON CONFLICT ("academic_year_id", "code") DO UPDATE SET "is_active" = true, "deleted_at" = NULL
      RETURNING "id"
      `,
      [yearId, normalized, displayName, gradeLevel],
    );
    return inserted.rows[0].id;
  }

  private mapUserSummaryRow(row: UserSummaryRow): UserSummaryDto {
    return {
      id: row.id,
      email: row.email,
      fullName: row.full_name,
      phone: row.phone,
      isActive: row.is_active,
      roles: Array.isArray(row.roles) ? row.roles : [],
      assignedClassIds: Array.isArray(row.assigned_class_ids) ? row.assigned_class_ids : [],
      createdAt: formatPgIso(row.created_at),
    };
  }

  private mapAcademicYearRow(row: AcademicYearRow): AcademicYearDto {
    return {
      id: row.id,
      code: row.code,
      name: row.name,
      startDate: formatPgDate(row.start_date) ?? '',
      endDate: formatPgDate(row.end_date) ?? '',
      isCurrent: row.is_current,
      createdAt: formatPgIso(row.created_at),
    };
  }

  private mapSchoolClassRow(row: SchoolClassRow): SchoolClassDto {
    return {
      id: row.id,
      academicYearId: row.academic_year_id,
      code: row.code,
      name: row.name,
      gradeLevel: row.grade_level,
      roomName: row.room_name,
      isActive: row.is_active,
      teacherIds: Array.isArray(row.teacher_ids) ? row.teacher_ids : [],
      createdAt: formatPgIso(row.created_at),
    };
  }

  override async createUser(input: {
    email: string;
    passwordHash: string;
    fullName: string;
    phone?: string;
    roles: RoleName[];
  }): Promise<UserSummaryDto> {
    if (!this.db.isAvailable()) {
      return this.fallback.createUser(input);
    }

    const normalizedEmail = input.email.trim().toLowerCase();

    try {
      return await this.db.withTransaction(async (client) => {
        const userRes = await client.query<{
          id: string;
          email: string;
          full_name: string;
          phone: string | null;
          is_active: boolean;
          created_at: Date;
        }>(
          `
          INSERT INTO "users" ("email", "password_hash", "full_name", "phone", "is_active")
          VALUES ($1, $2, $3, $4, true)
          RETURNING "id", "email", "full_name", "phone", "is_active", "created_at"
          `,
          [normalizedEmail, input.passwordHash, input.fullName, input.phone ?? null],
        );

        const created = userRes.rows[0];
        for (const role of input.roles) {
          await client.query(
            `
            INSERT INTO "roles" ("code", "name")
            VALUES ($1::"RoleCode", $2)
            ON CONFLICT ("code") DO NOTHING
            `,
            [role, role === 'ADMIN' ? 'Quản trị viên hệ thống' : 'Giáo viên đứng lớp'],
          );
          await client.query(
            `
            INSERT INTO "user_roles" ("user_id", "role_id")
            SELECT $1::uuid, "id" FROM "roles" WHERE "code" = $2::"RoleCode"
            ON CONFLICT ("user_id", "role_id") DO NOTHING
            `,
            [created.id, role],
          );
        }

        return {
          id: created.id,
          email: created.email,
          fullName: created.full_name,
          phone: created.phone,
          isActive: created.is_active,
          roles: [...input.roles],
          assignedClassIds: [],
          createdAt: formatPgIso(created.created_at),
        };
      });
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code === '23505') {
        throw new ConflictException(`Email ${normalizedEmail} đã tồn tại`);
      }
      throw err;
    }
  }

  override async listUsers(): Promise<UserSummaryDto[]> {
    if (!this.db.isAvailable()) {
      return this.fallback.listUsers();
    }

    const res = await this.db.query<UserSummaryRow>(`
      SELECT
        u."id",
        u."email",
        u."full_name",
        u."phone",
        u."is_active",
        u."created_at",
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
      WHERE u."deleted_at" IS NULL
      ORDER BY u."created_at" ASC
    `);

    return res.rows.map((r) => this.mapUserSummaryRow(r));
  }

  override async findUserById(userId: string): Promise<UserSummaryDto | null> {
    if (!this.db.isAvailable() || !UUID_REGEX.test(userId)) {
      return this.fallback.findUserById(userId);
    }

    const res = await this.db.query<UserSummaryRow>(
      `
      SELECT
        u."id",
        u."email",
        u."full_name",
        u."phone",
        u."is_active",
        u."created_at",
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
    return row ? this.mapUserSummaryRow(row) : null;
  }

  override async createAcademicYear(input: {
    code: string;
    name: string;
    startDate: string;
    endDate: string;
    isCurrent: boolean;
  }): Promise<AcademicYearDto> {
    if (!this.db.isAvailable()) {
      return this.fallback.createAcademicYear(input);
    }

    try {
      return await this.db.withTransaction(async (client) => {
        if (input.isCurrent) {
          await client.query(`UPDATE "academic_years" SET "is_current" = false, "updated_at" = NOW()`);
        }
        const res = await client.query<AcademicYearRow>(
          `
          INSERT INTO "academic_years" ("code", "name", "start_date", "end_date", "is_current")
          VALUES ($1, $2, $3::date, $4::date, $5)
          RETURNING *
          `,
          [input.code, input.name, input.startDate, input.endDate, input.isCurrent],
        );
        return this.mapAcademicYearRow(res.rows[0]);
      });
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code === '23505') {
        throw new ConflictException(`Mã năm học ${input.code} đã tồn tại`);
      }
      throw err;
    }
  }

  override async listAcademicYears(): Promise<AcademicYearDto[]> {
    if (!this.db.isAvailable()) {
      return this.fallback.listAcademicYears();
    }

    const res = await this.db.query<AcademicYearRow>(
      `SELECT * FROM "academic_years" WHERE "deleted_at" IS NULL ORDER BY "start_date" DESC`,
    );
    return res.rows.map((r) => this.mapAcademicYearRow(r));
  }

  override async findAcademicYearById(id: string): Promise<AcademicYearDto | null> {
    if (!this.db.isAvailable() || !UUID_REGEX.test(id)) {
      return this.fallback.findAcademicYearById(id);
    }

    const res = await this.db.query<AcademicYearRow>(
      `SELECT * FROM "academic_years" WHERE "id" = $1::uuid AND "deleted_at" IS NULL LIMIT 1`,
      [id],
    );
    return res.rows[0] ? this.mapAcademicYearRow(res.rows[0]) : null;
  }

  override async createClass(input: {
    academicYearId: string;
    code: string;
    name: string;
    gradeLevel: number;
    roomName?: string;
  }): Promise<SchoolClassDto> {
    if (!this.db.isAvailable()) {
      return this.fallback.createClass(input);
    }
    if (!UUID_REGEX.test(input.academicYearId)) {
      throw new NotFoundException('Không tìm thấy năm học');
    }

    const yearCheck = await this.findAcademicYearById(input.academicYearId);
    if (!yearCheck) {
      throw new NotFoundException('Không tìm thấy năm học');
    }

    try {
      const res = await this.db.query<SchoolClassRow>(
        `
        INSERT INTO "classes" ("academic_year_id", "code", "name", "grade_level", "room_name", "is_active")
        VALUES ($1::uuid, $2, $3, $4, $5, true)
        RETURNING *, ARRAY[]::text[] AS teacher_ids
        `,
        [
          input.academicYearId,
          input.code,
          input.name,
          input.gradeLevel,
          input.roomName ?? null,
        ],
      );
      return this.mapSchoolClassRow(res.rows[0]);
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code === '23505') {
        throw new ConflictException(`Mã lớp ${input.code} đã tồn tại trong năm học này`);
      }
      throw err;
    }
  }

  override async updateClass(
    classId: string,
    patch: {
      name?: string;
      gradeLevel?: number;
      roomName?: string | null;
      isActive?: boolean;
    },
  ): Promise<SchoolClassDto> {
    if (!this.db.isAvailable() || !UUID_REGEX.test(classId)) {
      return this.fallback.updateClass(classId, patch);
    }

    const existing = await this.findClassById(classId);
    if (!existing) {
      throw new NotFoundException('Không tìm thấy lớp học');
    }

    const res = await this.db.query<SchoolClassRow>(
      `
      UPDATE "classes"
      SET "name" = COALESCE($2, "name"),
          "grade_level" = COALESCE($3, "grade_level"),
          "room_name" = CASE WHEN $4::boolean THEN $5 ELSE "room_name" END,
          "is_active" = COALESCE($6, "is_active"),
          "updated_at" = NOW()
      WHERE "id" = $1::uuid AND "deleted_at" IS NULL
      RETURNING *,
        COALESCE(
          (
            SELECT ARRAY_AGG(tc."teacher_id"::text)
            FROM "teacher_classes" tc
            WHERE tc."class_id" = "classes"."id" AND tc."is_active" = true
          ),
          ARRAY[]::text[]
        ) AS teacher_ids
      `,
      [
        classId,
        patch.name ?? null,
        patch.gradeLevel ?? null,
        patch.roomName !== undefined,
        patch.roomName ?? null,
        patch.isActive ?? null,
      ],
    );

    if (!res.rows[0]) {
      throw new NotFoundException('Không tìm thấy lớp học');
    }
    return this.mapSchoolClassRow(res.rows[0]);
  }

  override async findClassById(classId: string): Promise<SchoolClassDto | null> {
    if (!this.db.isAvailable() || !UUID_REGEX.test(classId)) {
      return this.fallback.findClassById(classId);
    }

    const res = await this.db.query<SchoolClassRow>(
      `
      SELECT c.*,
        COALESCE(
          (
            SELECT ARRAY_AGG(tc."teacher_id"::text)
            FROM "teacher_classes" tc
            WHERE tc."class_id" = c."id" AND tc."is_active" = true
          ),
          ARRAY[]::text[]
        ) AS teacher_ids
      FROM "classes" c
      WHERE c."id" = $1::uuid AND c."deleted_at" IS NULL
      LIMIT 1
      `,
      [classId],
    );
    return res.rows[0] ? this.mapSchoolClassRow(res.rows[0]) : null;
  }

  override async listAllClasses(): Promise<SchoolClassDto[]> {
    if (!this.db.isAvailable()) {
      return this.fallback.listAllClasses();
    }

    const res = await this.db.query<SchoolClassRow>(`
      SELECT c.*,
        COALESCE(
          (
            SELECT ARRAY_AGG(tc."teacher_id"::text)
            FROM "teacher_classes" tc
            WHERE tc."class_id" = c."id" AND tc."is_active" = true
          ),
          ARRAY[]::text[]
        ) AS teacher_ids
      FROM "classes" c
      WHERE c."deleted_at" IS NULL
      ORDER BY c."grade_level" ASC, c."code" ASC
    `);
    return res.rows.map((r) => this.mapSchoolClassRow(r));
  }

  override async listClassesByIds(classIds: string[]): Promise<SchoolClassDto[]> {
    if (!this.db.isAvailable()) {
      return this.fallback.listClassesByIds(classIds);
    }
    const validIds = classIds.filter((id) => UUID_REGEX.test(id));
    if (validIds.length === 0) return [];

    const res = await this.db.query<SchoolClassRow>(
      `
      SELECT c.*,
        COALESCE(
          (
            SELECT ARRAY_AGG(tc."teacher_id"::text)
            FROM "teacher_classes" tc
            WHERE tc."class_id" = c."id" AND tc."is_active" = true
          ),
          ARRAY[]::text[]
        ) AS teacher_ids
      FROM "classes" c
      WHERE c."id" = ANY($1::uuid[]) AND c."deleted_at" IS NULL
      ORDER BY c."code" ASC
      `,
      [validIds],
    );
    return res.rows.map((r) => this.mapSchoolClassRow(r));
  }

  override async assignTeacherToClass(input: {
    teacherId: string;
    classId: string;
    roleInClass: 'HOMEROOM' | 'SUBJECT';
  }): Promise<TeacherClassAssignmentDto> {
    if (
      !this.db.isAvailable() ||
      !UUID_REGEX.test(input.teacherId) ||
      !UUID_REGEX.test(input.classId)
    ) {
      return this.fallback.assignTeacherToClass(input);
    }

    const res = await this.db.query<TeacherClassRow>(
      `
      INSERT INTO "teacher_classes" ("teacher_id", "class_id", "role_in_class", "is_active", "assigned_at", "revoked_at")
      VALUES ($1::uuid, $2::uuid, $3, true, NOW(), NULL)
      ON CONFLICT ("teacher_id", "class_id")
      DO UPDATE SET
        "role_in_class" = EXCLUDED."role_in_class",
        "is_active" = true,
        "assigned_at" = NOW(),
        "revoked_at" = NULL,
        "updated_at" = NOW()
      RETURNING *
      `,
      [input.teacherId, input.classId, input.roleInClass],
    );
    const row = res.rows[0];
    return {
      id: row.id,
      teacherId: row.teacher_id,
      classId: row.class_id,
      roleInClass: row.role_in_class,
      isActive: row.is_active,
      assignedAt: formatPgIso(row.assigned_at),
    };
  }

  override async revokeTeacherFromClass(teacherId: string, classId: string): Promise<void> {
    if (
      !this.db.isAvailable() ||
      !UUID_REGEX.test(teacherId) ||
      !UUID_REGEX.test(classId)
    ) {
      return this.fallback.revokeTeacherFromClass(teacherId, classId);
    }

    await this.db.query(
      `
      UPDATE "teacher_classes"
      SET "is_active" = false, "revoked_at" = NOW(), "updated_at" = NOW()
      WHERE "teacher_id" = $1::uuid AND "class_id" = $2::uuid
      `,
      [teacherId, classId],
    );
  }

  override async getActiveClassIdsForTeacher(teacherId: string): Promise<string[]> {
    if (!this.db.isAvailable() || !UUID_REGEX.test(teacherId)) {
      return this.fallback.getActiveClassIdsForTeacher(teacherId);
    }

    const res = await this.db.query<{ class_id: string }>(
      `
      SELECT "class_id" FROM "teacher_classes"
      WHERE "teacher_id" = $1::uuid AND "is_active" = true
      `,
      [teacherId],
    );
    return res.rows.map((r) => r.class_id);
  }

  override async createStudent(input: {
    classId: string;
    studentCode: string;
    fullName: string;
    dateOfBirth?: string;
  }): Promise<StudentDto> {
    if (!this.db.isAvailable() || !UUID_REGEX.test(input.classId)) {
      return this.fallback.createStudent(input);
    }

    try {
      const res = await this.db.query<StudentRow>(
        `
        INSERT INTO "students" ("class_id", "student_code", "full_name", "date_of_birth", "is_active")
        VALUES ($1::uuid, $2, $3, $4::date, true)
        RETURNING *
        `,
        [input.classId, input.studentCode, input.fullName, input.dateOfBirth ?? null],
      );
      const row = res.rows[0];
      return {
        id: row.id,
        classId: row.class_id,
        studentCode: row.student_code,
        fullName: row.full_name,
        dateOfBirth: formatPgDate(row.date_of_birth),
        isActive: row.is_active,
      };
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code === '23505') {
        throw new ConflictException(`Mã học sinh ${input.studentCode} đã tồn tại`);
      }
      throw err;
    }
  }

  override async listStudentsByClassId(classId: string): Promise<StudentDto[]> {
    if (!this.db.isAvailable() || !UUID_REGEX.test(classId)) {
      return this.fallback.listStudentsByClassId(classId);
    }

    const res = await this.db.query<StudentRow>(
      `
      SELECT * FROM "students"
      WHERE "class_id" = $1::uuid AND "is_active" = true AND "deleted_at" IS NULL
      ORDER BY "full_name" ASC
      `,
      [classId],
    );
    return res.rows.map((row) => ({
      id: row.id,
      classId: row.class_id,
      studentCode: row.student_code,
      fullName: row.full_name,
      dateOfBirth: formatPgDate(row.date_of_birth),
      isActive: row.is_active,
    }));
  }
}
