import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
  Optional,
} from '@nestjs/common';
import { exec } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { promisify } from 'node:util';

const execAsync = promisify(exec);
import {
  MDM_PROVIDER_TYPES,
  type AuthenticatedUser,
  type DeviceAssignmentRecordDto,
  type DeviceCommandSummaryDto,
  type DeviceDetailDto,
  type DeviceSummaryDto,
} from '@school-mdm/contracts';
import {
  agentCommandAckSchema,
  agentHeartbeatSchema,
  assignDeviceToClassSchema,
  deviceListFilterSchema,
  type AgentCommandAckInput,
  type AgentHeartbeatInput,
  type AssignDeviceToClassInput,
  type DeviceListFilterInput,
} from '@school-mdm/validation';
import { AuthRepositoryPort } from '../auth/auth.repository';
import { DatabaseService } from '../database/database.service';
import { ClassroomDpcAdapter } from '../mdm/adapters/classroom-dpc.adapter';
import { DeviceSyncService, type SyncedSchoolDeviceRecord } from '../mdm/device-sync.service';
import { ClassScopeService } from '../rbac/class-scope.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { SchoolRepositoryPort } from '../school/school.repository';
import { AdbControlService } from './adb-control.service';

@Injectable()
export class DevicesService implements OnModuleInit, OnModuleDestroy {
  /**
   * Preserves complete assignment history per device; only 1 record per device can have isActive = true
   */
  private readonly assignmentsByDeviceId = new Map<string, DeviceAssignmentRecordDto[]>();

  /**
   * Command history per internal deviceId
   */
  private readonly commandHistoryByDeviceId = new Map<string, DeviceCommandSummaryDto[]>();

  /**
   * Real physical devices pre-registered by Android ID / Serial / IMEI / IP / MAC
   */
  private readonly preRegisteredDevices = new Map<
    string,
    {
      id: string;
      androidId?: string;
      imei?: string;
      serialNumber?: string;
      ipAddress?: string;
      macAddress?: string;
      name: string;
      classCode: string;
      status: 'PENDING_DETECTION' | 'ONLINE' | 'OFFLINE';
      batteryLevel?: number;
      model?: string;
      manufacturer?: string;
      lastSeenAt: Date | null;
      registeredAt: Date;
    }
  >();

  private pingInterval?: NodeJS.Timeout;
  private dbSyncTimer?: NodeJS.Timeout;
  private realtimeCheckInterval?: NodeJS.Timeout;
  private isScanningLan = false;
  private isSyncingDb = false;
  private lastBroadcastFingerprint = '';
  private readonly registryCachePath: string;
  private readonly manuallyRemovedMacs = new Set<string>();

  constructor(
    private readonly deviceSyncService: DeviceSyncService,
    private readonly classroomDpcAdapter: ClassroomDpcAdapter,
    private readonly schoolRepo: SchoolRepositoryPort,
    private readonly classScope: ClassScopeService,
    private readonly authRepo: AuthRepositoryPort,
    @Optional() private readonly adbControlService?: AdbControlService,
    @Optional() private readonly db?: DatabaseService,
    @Optional() private readonly realtimeGateway?: RealtimeGateway,
  ) {
    this.registryCachePath = this.resolveRegistryCachePath();
    this.loadDevicesFromDisk();
  }

  private resolveRegistryCachePath(): string {
    const envDataDir = process.env.SCHOOL_MDM_DATA_DIR?.trim();
    if (envDataDir) {
      try {
        fs.mkdirSync(envDataDir, { recursive: true });
      } catch {
        // Ignore directory creation errors
      }
      return path.resolve(envDataDir, 'registered-devices.json');
    }

    const candidates = [
      path.resolve(process.cwd(), 'tools/platform-tools'),
      path.resolve(process.cwd(), '../../tools/platform-tools'),
      path.resolve(__dirname, '../../../../tools/platform-tools'),
      path.resolve(__dirname, '../../../../../tools/platform-tools'),
      'C:\\Users\\Manabie\\OneDrive\\Documents\\manabie\\coding\\DMD_Manabie\\school-mdm\\tools\\platform-tools',
    ];
    for (const dir of candidates) {
      if (fs.existsSync(dir)) {
        return path.resolve(dir, 'registered-devices.json');
      }
    }
    return path.resolve(process.cwd(), 'registered-devices.json');
  }

  private loadDevicesFromDisk() {
    try {
      if (!fs.existsSync(this.registryCachePath)) return;
      const raw = JSON.parse(fs.readFileSync(this.registryCachePath, 'utf8')) as {
        devices?: Array<{
          id: string;
          androidId?: string;
          imei?: string;
          serialNumber?: string;
          ipAddress?: string;
          macAddress?: string;
          name: string;
          classCode: string;
          status: 'PENDING_DETECTION' | 'ONLINE' | 'OFFLINE';
          batteryLevel?: number;
          model?: string;
          manufacturer?: string;
          lastSeenAt: string | null;
          registeredAt: string;
        }>;
        removedMacs?: string[];
      };
      if (Array.isArray(raw.removedMacs)) {
        for (const m of raw.removedMacs) {
          if (m) this.manuallyRemovedMacs.add(m);
        }
      }
      if (Array.isArray(raw.devices)) {
        for (const d of raw.devices) {
          if (!d || !d.id) continue;
          const sanitizedName = this.sanitizeDeviceName(d.name);
          this.preRegisteredDevices.set(d.id, {
            ...d,
            name: sanitizedName,
            lastSeenAt: d.lastSeenAt ? new Date(d.lastSeenAt) : null,
            registeredAt: d.registeredAt ? new Date(d.registeredAt) : new Date(),
          });
        }
      }
    } catch {
      // Ignore disk cache read errors
    }
  }

  private sanitizeDeviceName(name?: string): string {
    const raw = (name || '').trim();
    if (!raw) return 'Android Tablet';
    return raw
      .replace(/\(B\uFFFD+n\s*([0-9]+)\)/gi, '(Bàn $1)')
      .replace(/\(Bn\s*([0-9]+)\)/gi, '(Bàn $1)');
  }

  private saveDevicesToDisk() {
    try {
      const payload = {
        devices: Array.from(this.preRegisteredDevices.values()).map((d) => ({
          ...d,
          lastSeenAt: d.lastSeenAt ? d.lastSeenAt.toISOString() : null,
          registeredAt: d.registeredAt ? d.registeredAt.toISOString() : new Date().toISOString(),
        })),
        removedMacs: Array.from(this.manuallyRemovedMacs.values()),
      };
      fs.writeFileSync(this.registryCachePath, JSON.stringify(payload, null, 2), 'utf8');
    } catch {
      // Ignore disk cache write errors
    }
    this.scheduleDbSync();
  }

  private scheduleDbSync() {
    if (!this.db) return;
    if (this.dbSyncTimer) {
      clearTimeout(this.dbSyncTimer);
    }
    this.dbSyncTimer = setTimeout(() => {
      void this.syncDevicesToDb();
    }, 800);
  }

  private async ensureClassId(classCode: string): Promise<string | null> {
    if (!this.db?.isAvailable()) return null;
    const normalized = (classCode || 'KHO').trim() || 'KHO';

    const existingClass = await this.db.query<{ id: string }>(
      `SELECT "id" FROM "classes" WHERE "code" = $1 AND "deleted_at" IS NULL LIMIT 1`,
      [normalized],
    );
    if (existingClass.rows[0]?.id) {
      return existingClass.rows[0].id;
    }

    let yearId: string | undefined;
    const existingYear = await this.db.query<{ id: string }>(
      `SELECT "id" FROM "academic_years" WHERE "deleted_at" IS NULL ORDER BY "is_current" DESC, "created_at" ASC LIMIT 1`,
    );
    yearId = existingYear.rows[0]?.id;
    if (!yearId) {
      const createdYear = await this.db.query<{ id: string }>(
        `
        INSERT INTO "academic_years" ("code", "name", "start_date", "end_date", "is_current")
        VALUES ('2025-2026', 'Năm học 2025 - 2026', '2025-09-01', '2026-05-31', true)
        ON CONFLICT ("code") DO UPDATE SET "is_current" = true, "deleted_at" = NULL
        RETURNING "id"
        `,
      );
      yearId = createdYear.rows[0]?.id;
    }
    if (!yearId) return null;

    const gradeMatch = normalized.match(/^(\d+)/);
    const gradeLevel = gradeMatch ? parseInt(gradeMatch[1], 10) : 0;
    const displayName = normalized === 'KHO' ? 'Kho máy dùng chung' : `Lớp ${normalized}`;
    const createdClass = await this.db.query<{ id: string }>(
      `
      INSERT INTO "classes" ("academic_year_id", "code", "name", "grade_level", "is_active")
      VALUES ($1::uuid, $2, $3, $4, true)
      ON CONFLICT ("academic_year_id", "code") DO UPDATE SET "is_active" = true, "deleted_at" = NULL
      RETURNING "id"
      `,
      [yearId, normalized, displayName, gradeLevel],
    );
    return createdClass.rows[0]?.id ?? null;
  }

  async syncWithDatabaseOnStartup(): Promise<void> {
    if (!this.db) return;
    const ready = await this.db.ensureReady();
    if (!ready) return;

    try {
      const removedRes = await this.db.query<{ value_json: string[] }>(
        `SELECT "value_json" FROM "classroom_settings" WHERE "key" = 'removed_macs' LIMIT 1`,
      );
      const dbRemoved = removedRes.rows[0]?.value_json;
      if (Array.isArray(dbRemoved)) {
        for (const m of dbRemoved) {
          if (m) this.manuallyRemovedMacs.add(String(m));
        }
      }

      const dbDevicesRes = await this.db.query<{
        id: string;
        asset_tag: string;
        serial_number: string | null;
        imei: string | null;
        display_name: string;
        manufacturer: string;
        model: string;
        status: string;
        battery_level: number | null;
        ip_address: string | null;
        mac_address: string | null;
        last_seen_at: Date | null;
        enrolled_at: Date | null;
        created_at: Date;
        class_code: string | null;
      }>(`
        SELECT d.*,
          (
            SELECT c."code"
            FROM "device_assignments" da
            JOIN "classes" c ON c."id" = da."class_id"
            WHERE da."device_id" = d."id" AND da."is_active" = true
            LIMIT 1
          ) AS class_code
        FROM "devices" d
        WHERE d."deleted_at" IS NULL
      `);

      let mergedFromDb = false;
      for (const row of dbDevicesRes.rows) {
        const localId = row.asset_tag || row.id;
        if (!this.preRegisteredDevices.has(localId)) {
          const macNorm = this.normalizeMacHex(
            row.mac_address || row.serial_number || undefined,
          );
          if (macNorm && this.manuallyRemovedMacs.has(macNorm)) continue;

          this.preRegisteredDevices.set(localId, {
            id: localId,
            androidId: row.serial_number ?? row.mac_address ?? undefined,
            imei: row.imei ?? undefined,
            serialNumber: row.serial_number ?? undefined,
            ipAddress: row.ip_address ?? undefined,
            macAddress: row.mac_address ?? undefined,
            name: this.sanitizeDeviceName(row.display_name),
            classCode: row.class_code ?? 'KHO',
            status:
              row.status === 'ONLINE'
                ? 'ONLINE'
                : row.status === 'OFFLINE'
                  ? 'OFFLINE'
                  : 'PENDING_DETECTION',
            batteryLevel: row.battery_level ?? undefined,
            model: row.model,
            manufacturer: row.manufacturer,
            lastSeenAt: row.last_seen_at ? new Date(row.last_seen_at) : null,
            registeredAt: row.enrolled_at
              ? new Date(row.enrolled_at)
              : new Date(row.created_at),
          });
          mergedFromDb = true;
        }
      }

      if (mergedFromDb) {
        try {
          const payload = {
            devices: Array.from(this.preRegisteredDevices.values()).map((d) => ({
              ...d,
              lastSeenAt: d.lastSeenAt ? d.lastSeenAt.toISOString() : null,
              registeredAt: d.registeredAt ? d.registeredAt.toISOString() : new Date().toISOString(),
            })),
            removedMacs: Array.from(this.manuallyRemovedMacs.values()),
          };
          fs.writeFileSync(this.registryCachePath, JSON.stringify(payload, null, 2), 'utf8');
        } catch {
          // Ignore disk cache write errors
        }
      }

      await this.syncDevicesToDb();
      this.broadcastClassroomSnapshot('db_startup', true);
    } catch {
      // Ignore startup DB sync failure and stay resilient
    }
  }

  async syncDevicesToDb(): Promise<void> {
    if (!this.db?.isAvailable() || this.isSyncingDb) return;
    this.isSyncingDb = true;
    try {
      const classIdCache = new Map<string, string | null>();
      const getClassId = async (code: string) => {
        const key = (code || 'KHO').trim() || 'KHO';
        if (!classIdCache.has(key)) {
          classIdCache.set(key, await this.ensureClassId(key));
        }
        return classIdCache.get(key) ?? null;
      };

      for (const dev of this.preRegisteredDevices.values()) {
        const serialClean = dev.serialNumber?.trim() || null;
        const imeiClean = dev.imei?.trim() || null;
        const dbStatus =
          dev.status === 'ONLINE'
            ? 'ONLINE'
            : dev.status === 'OFFLINE'
              ? 'OFFLINE'
              : 'PENDING';

        const existingBySerial = serialClean
          ? await this.db.query<{ id: string; asset_tag: string }>(
              `SELECT "id", "asset_tag" FROM "devices" WHERE "serial_number" = $1 LIMIT 1`,
              [serialClean],
            )
          : { rows: [] };

        let deviceUuid: string | undefined;
        if (
          existingBySerial.rows[0] &&
          existingBySerial.rows[0].asset_tag !== dev.id
        ) {
          const updated = await this.db.query<{ id: string }>(
            `
            UPDATE "devices"
            SET "asset_tag" = $2,
                "imei" = $3,
                "display_name" = $4,
                "manufacturer" = $5,
                "model" = $6,
                "status" = $7::"DeviceStatus",
                "battery_level" = $8,
                "ip_address" = $9,
                "mac_address" = $10,
                "last_seen_at" = $11,
                "enrolled_at" = $12,
                "deleted_at" = NULL,
                "updated_at" = NOW()
            WHERE "id" = $1::uuid
            RETURNING "id"
            `,
            [
              existingBySerial.rows[0].id,
              dev.id,
              imeiClean,
              this.sanitizeDeviceName(dev.name),
              dev.manufacturer || 'Teclast',
              dev.model || 'Teclast P30 (P30_ROW)',
              dbStatus,
              dev.batteryLevel ?? null,
              dev.ipAddress ?? null,
              dev.macAddress ?? null,
              dev.lastSeenAt,
              dev.registeredAt,
            ],
          );
          deviceUuid = updated.rows[0]?.id;
        } else {
          const upserted = await this.db.query<{ id: string }>(
            `
            INSERT INTO "devices" (
              "asset_tag", "serial_number", "imei", "display_name",
              "manufacturer", "model", "android_version", "sdk_version",
              "status", "battery_level", "ip_address", "mac_address",
              "last_seen_at", "enrolled_at", "deleted_at"
            )
            VALUES (
              $1, $2, $3, $4,
              $5, $6, '14', 34,
              $7::"DeviceStatus", $8, $9, $10,
              $11, $12, NULL
            )
            ON CONFLICT ("asset_tag") DO UPDATE SET
              "serial_number" = COALESCE(EXCLUDED."serial_number", "devices"."serial_number"),
              "imei" = COALESCE(EXCLUDED."imei", "devices"."imei"),
              "display_name" = EXCLUDED."display_name",
              "manufacturer" = EXCLUDED."manufacturer",
              "model" = EXCLUDED."model",
              "status" = EXCLUDED."status",
              "battery_level" = COALESCE(EXCLUDED."battery_level", "devices"."battery_level"),
              "ip_address" = COALESCE(EXCLUDED."ip_address", "devices"."ip_address"),
              "mac_address" = COALESCE(EXCLUDED."mac_address", "devices"."mac_address"),
              "last_seen_at" = COALESCE(EXCLUDED."last_seen_at", "devices"."last_seen_at"),
              "deleted_at" = NULL,
              "updated_at" = NOW()
            RETURNING "id"
            `,
            [
              dev.id,
              serialClean,
              imeiClean,
              this.sanitizeDeviceName(dev.name),
              dev.manufacturer || 'Teclast',
              dev.model || 'Teclast P30 (P30_ROW)',
              dbStatus,
              dev.batteryLevel ?? null,
              dev.ipAddress ?? null,
              dev.macAddress ?? null,
              dev.lastSeenAt,
              dev.registeredAt,
            ],
          );
          deviceUuid = upserted.rows[0]?.id;
        }

        if (deviceUuid) {
          const targetClassId = await getClassId(dev.classCode || 'KHO');
          if (targetClassId) {
            const activeAssign = await this.db.query<{ id: string; class_id: string }>(
              `
              SELECT "id", "class_id" FROM "device_assignments"
              WHERE "device_id" = $1::uuid AND "is_active" = true
              LIMIT 1
              `,
              [deviceUuid],
            );
            const current = activeAssign.rows[0];
            if (!current || current.class_id !== targetClassId) {
              if (current) {
                await this.db.query(
                  `
                  UPDATE "device_assignments"
                  SET "is_active" = false, "unassigned_at" = NOW(), "updated_at" = NOW()
                  WHERE "id" = $1::uuid
                  `,
                  [current.id],
                );
              }
              await this.db.query(
                `
                INSERT INTO "device_assignments" ("device_id", "class_id", "is_active", "assigned_at")
                VALUES ($1::uuid, $2::uuid, true, NOW())
                `,
                [deviceUuid, targetClassId],
              );
            }
          }
        }
      }

      await this.db.query(
        `
        INSERT INTO "classroom_settings" ("key", "value_json", "updated_at")
        VALUES ('removed_macs', $1::jsonb, NOW())
        ON CONFLICT ("key") DO UPDATE SET
          "value_json" = EXCLUDED."value_json",
          "updated_at" = NOW()
        `,
        [JSON.stringify(Array.from(this.manuallyRemovedMacs.values()))],
      );
    } catch {
      // Keep running seamlessly even if a transient DB error occurs
    } finally {
      this.isSyncingDb = false;
    }
  }

  private normalizeMacHex(mac?: string): string {
    const clean = (mac || '').toLowerCase().replace(/[^0-9a-f]/g, '');
    return clean.length === 12 ? clean : '';
  }

  private formatMacColon(mac?: string): string {
    const hex = this.normalizeMacHex(mac);
    if (!hex) return (mac || '').trim().toUpperCase().replace(/-/g, ':');
    return (hex.match(/.{1,2}/g) || []).join(':').toUpperCase();
  }

  private getNextDeskNumber(): string {
    const usedNumbers = new Set<number>();
    for (const d of this.preRegisteredDevices.values()) {
      const m = (d.name || '').match(/Bàn\s*0*([0-9]+)/i);
      if (m && m[1]) {
        usedNumbers.add(parseInt(m[1], 10));
      }
    }
    let next = 1;
    while (usedNumbers.has(next)) {
      next++;
    }
    return String(next).padStart(2, '0');
  }

  private async readArpTable(): Promise<Array<{ ip: string; mac: string; macNorm: string }>> {
    const results: Array<{ ip: string; mac: string; macNorm: string }> = [];
    const seenMacs = new Set<string>();
    try {
      const { stdout } = await execAsync('arp -a');
      for (const rawLine of stdout.split(/\r?\n/)) {
        const line = rawLine.trim();
        const ipMatch = line.match(/([0-9]{1,3}(?:\.[0-9]{1,3}){3})/);
        const macMatch = line.match(/([0-9a-fA-F]{2}[:-]){5}[0-9a-fA-F]{2}/);
        if (!ipMatch || !macMatch) continue;
        const ip = ipMatch[1];
        const macNorm = this.normalizeMacHex(macMatch[0]);
        if (!macNorm) continue;
        // Ignore broadcast / multicast MACs
        if (macNorm === 'ffffffffffff' || macNorm.startsWith('01005e') || macNorm.startsWith('3333')) {
          continue;
        }
        // Ignore gateway .1 and broadcast .255
        if (ip.endsWith('.1') || ip.endsWith('.255')) continue;
        if (seenMacs.has(macNorm)) continue;
        seenMacs.add(macNorm);
        results.push({
          ip,
          mac: this.formatMacColon(macNorm),
          macNorm,
        });
      }
    } catch {
      // Ignore arp command errors
    }
    return results;
  }

  private async pingIpOnce(ip: string, timeoutMs = 450): Promise<boolean> {
    if (!/^([0-9]{1,3}\.){3}[0-9]{1,3}$/.test(ip)) return false;
    try {
      const cmd =
        process.platform === 'win32'
          ? `ping -n 1 -w ${timeoutMs} ${ip}`
          : `ping -c 1 -W 1 ${ip}`;
      const { stdout } = await execAsync(cmd);
      return stdout.includes('TTL=') || stdout.includes('ttl=') || stdout.includes('bytes=');
    } catch {
      return false;
    }
  }

  /**
   * Scans ARP table, known mDNS Wireless Debugging IPs, and connected ADB devices
   * so EVERY connected Teclast / Android tablet on the classroom Wi-Fi is visible and up-to-date.
   */
  async discoverAndSyncLanTablets(): Promise<void> {
    if (this.isScanningLan) return;
    this.isScanningLan = true;
    try {
      const lanIp = this.getLanIpAddress();
      const subnetPrefix = lanIp.split('.').slice(0, 3).join('.') + '.';
      const knownPortsMap = this.adbControlService?.getKnownIpPorts() ?? new Map<string, string>();
      const adbStatus = this.adbControlService?.getControlStatus();
      const activeAdbDevices = (adbStatus?.devices || []).filter((d) => d.status === 'device');

      // 1. Warm up ARP cache for known mDNS IPs and registered device IPs on the current subnet
      const ipsToWarm = new Set<string>();
      for (const ip of knownPortsMap.keys()) {
        if (ip.startsWith(subnetPrefix) && ip !== lanIp) {
          ipsToWarm.add(ip);
        }
      }
      for (const d of this.preRegisteredDevices.values()) {
        if (d.ipAddress && d.ipAddress.startsWith(subnetPrefix) && d.ipAddress !== lanIp) {
          ipsToWarm.add(d.ipAddress);
        }
      }
      if (ipsToWarm.size > 0) {
        await Promise.all(Array.from(ipsToWarm).map((ip) => this.pingIpOnce(ip, 350)));
      }

      // 2. Read current OS ARP table
      const arpEntries = await this.readArpTable();
      const arpByMac = new Map<string, { ip: string; mac: string; macNorm: string }>();
      const arpByIp = new Map<string, { ip: string; mac: string; macNorm: string }>();
      for (const entry of arpEntries) {
        arpByMac.set(entry.macNorm, entry);
        arpByIp.set(entry.ip, entry);
      }

      // 3. Also query connected ADB devices directly for their exact wlan0 MAC & IP
      for (const adbDev of activeAdbDevices) {
        const devIp = adbDev.ipAddress || adbDev.serial.split(':')[0];
        if (devIp && !arpByIp.has(devIp) && this.adbControlService) {
          const queryRes = await this.adbControlService.execAdb(
            ['-s', adbDev.serial, 'shell', 'ip addr show wlan0'],
            2000,
          );
          if (queryRes.ok && queryRes.stdout) {
            const macMatch = queryRes.stdout.match(/link\/ether\s+([0-9a-fA-F:]{17})/);
            const ipMatch = queryRes.stdout.match(/inet\s+([0-9]{1,3}(?:\.[0-9]{1,3}){3})/);
            const macNorm = this.normalizeMacHex(macMatch ? macMatch[1] : '');
            const resolvedIp = ipMatch ? ipMatch[1] : devIp;
            if (macNorm && resolvedIp) {
              const entry = { ip: resolvedIp, mac: this.formatMacColon(macNorm), macNorm };
              arpByMac.set(macNorm, entry);
              arpByIp.set(resolvedIp, entry);
            }
          }
        }
      }

      // 4. Identify all classroom tablets currently present on the network:
      //    - Any device with Teclast Wi-Fi MAC OUI (00:08:22:*)
      //    - Any device whose IP is an active ADB device
      const discoveredTablets: Array<{ ip: string; mac: string; macNorm: string }> = [];
      for (const entry of arpByMac.values()) {
        if (entry.ip === lanIp) continue;
        const isTeclastOui = entry.macNorm.startsWith('000822');
        const isActiveAdbIp = activeAdbDevices.some(
          (d) => d.ipAddress === entry.ip || d.serial.startsWith(`${entry.ip}:`),
        );
        if (isTeclastOui || isActiveAdbIp) {
          discoveredTablets.push(entry);
        }
      }

      // Sort by IP last octet so Bàn 01, Bàn 02, Bàn 03... follow natural IP order
      discoveredTablets.sort((a, b) => {
        const lastA = parseInt(a.ip.split('.')[3] || '0', 10);
        const lastB = parseInt(b.ip.split('.')[3] || '0', 10);
        return lastA - lastB;
      });

      let dirty = false;

      // If we discovered real classroom tablets on the current subnet, clean up any stale single placeholder
      // that had the old hardcoded 00:08:22:64:6D:79 MAC on a different subnet (192.168.1.28)
      if (discoveredTablets.length > 0 && !arpByMac.has('000822646d79')) {
        for (const [id, d] of Array.from(this.preRegisteredDevices.entries())) {
          const dMac = this.normalizeMacHex(d.macAddress || d.androidId || d.serialNumber);
          if (dMac === '000822646d79' && (!d.ipAddress || !d.ipAddress.startsWith(subnetPrefix))) {
            this.preRegisteredDevices.delete(id);
            dirty = true;
          }
        }
      }

      // 5. Upsert each discovered tablet as its own distinct record in preRegisteredDevices
      for (const tablet of discoveredTablets) {
        if (this.manuallyRemovedMacs.has(tablet.macNorm)) continue;

        let existingRecord:
          | {
              id: string;
              androidId?: string;
              imei?: string;
              serialNumber?: string;
              ipAddress?: string;
              macAddress?: string;
              name: string;
              classCode: string;
              status: 'PENDING_DETECTION' | 'ONLINE' | 'OFFLINE';
              batteryLevel?: number;
              model?: string;
              manufacturer?: string;
              lastSeenAt: Date | null;
              registeredAt: Date;
            }
          | undefined;

        for (const d of this.preRegisteredDevices.values()) {
          const dMac = this.normalizeMacHex(d.macAddress || d.androidId || d.serialNumber);
          if (dMac && dMac === tablet.macNorm) {
            existingRecord = d;
            break;
          }
          if (!dMac && d.ipAddress === tablet.ip) {
            existingRecord = d;
            break;
          }
        }

        const matchedAdb = activeAdbDevices.find(
          (a) => a.ipAddress === tablet.ip || a.serial.startsWith(`${tablet.ip}:`),
        );

        if (existingRecord) {
          existingRecord.ipAddress = tablet.ip;
          existingRecord.macAddress = tablet.mac;
          existingRecord.androidId = tablet.mac;
          existingRecord.serialNumber = tablet.mac;
          existingRecord.status = 'ONLINE';
          existingRecord.lastSeenAt = new Date();
          if (matchedAdb?.batteryLevel) {
            existingRecord.batteryLevel = matchedAdb.batteryLevel;
          }
          this.preRegisteredDevices.set(existingRecord.id, existingRecord);
          dirty = true;
        } else {
          const id = `reg-${randomUUID().slice(0, 8)}`;
          const deskNum = this.getNextDeskNumber();
          this.preRegisteredDevices.set(id, {
            id,
            androidId: tablet.mac,
            serialNumber: tablet.mac,
            ipAddress: tablet.ip,
            macAddress: tablet.mac,
            name: `Teclast P30 (Bàn ${deskNum})`,
            classCode: '6A1',
            status: 'ONLINE',
            batteryLevel: matchedAdb?.batteryLevel ?? 91,
            model: 'Teclast P30 (P30_ROW)',
            manufacturer: 'Teclast',
            lastSeenAt: new Date(),
            registeredAt: new Date(),
          });
          dirty = true;
        }
      }

      // 6. Verify status of remaining registered devices not already updated from ARP discovery
      const discoveredMacSet = new Set(discoveredTablets.map((t) => t.macNorm));
      const remainingEntries = Array.from(this.preRegisteredDevices.entries()).filter(([, dev]) => {
        const dMac = this.normalizeMacHex(dev.macAddress || dev.androidId || dev.serialNumber);
        return !(dMac && discoveredMacSet.has(dMac));
      });

      await Promise.all(
        remainingEntries.map(async ([id, dev]) => {
          const dMac = this.normalizeMacHex(dev.macAddress || dev.androidId || dev.serialNumber);

          // Check if MAC is in ARP under a new IP
          if (dMac && arpByMac.has(dMac)) {
            const arpHit = arpByMac.get(dMac)!;
            const pingOk = await this.pingIpOnce(arpHit.ip, 450);
            const adbMatch = activeAdbDevices.some(
              (a) => a.ipAddress === arpHit.ip || a.serial.startsWith(`${arpHit.ip}:`),
            );
            dev.ipAddress = arpHit.ip;
            if (pingOk || adbMatch) {
              dev.status = 'ONLINE';
              dev.lastSeenAt = new Date();
            } else if (dev.status !== 'OFFLINE') {
              dev.status = 'OFFLINE';
            }
            this.preRegisteredDevices.set(id, dev);
            dirty = true;
            return;
          }

          if (dev.ipAddress) {
            const alive = await this.pingIpOnce(dev.ipAddress, 500);
            const adbMatch = activeAdbDevices.some(
              (a) => a.ipAddress === dev.ipAddress || a.serial.startsWith(`${dev.ipAddress}:`),
            );
            if (alive || adbMatch) {
              dev.status = 'ONLINE';
              dev.lastSeenAt = new Date();
              this.preRegisteredDevices.set(id, dev);
              dirty = true;
            } else if (dev.status !== 'OFFLINE') {
              dev.status = 'OFFLINE';
              this.preRegisteredDevices.set(id, dev);
              dirty = true;
            }
            return;
          }

          if (dev.status !== 'OFFLINE' && !(dev.status === 'PENDING_DETECTION' && !dev.lastSeenAt)) {
            dev.status = 'OFFLINE';
            this.preRegisteredDevices.set(id, dev);
            dirty = true;
          }
        }),
      );

      if (dirty) {
        this.saveDevicesToDisk();
      }
      this.broadcastClassroomSnapshot('lan_scan', false);
    } catch {
      // Ignore transient LAN discovery errors
    } finally {
      this.isScanningLan = false;
    }
  }

  private seedKnownClassroomTablets() {
    const knownClassroomTablets = [
      { ip: '192.168.20.19', mac: '00:08:22:FC:BC:7D', name: 'Teclast P30 (Bàn 01)', battery: 92 },
      { ip: '192.168.20.20', mac: '00:08:22:5A:CA:6D', name: 'Teclast P30 (Bàn 02)', battery: 88 },
      { ip: '192.168.20.21', mac: '00:08:22:A6:B0:53', name: 'Teclast P30 (Bàn 03)', battery: 95 },
      { ip: '192.168.20.22', mac: '00:08:22:74:3F:CC', name: 'Teclast P30 (Bàn 04)', battery: 91 },
      { ip: '192.168.20.23', mac: '00:08:22:D0:30:CF', name: 'Teclast P30 (Bàn 05)', battery: 89 },
      { ip: '192.168.20.29', mac: '00:08:22:91:5C:B9', name: 'Teclast P30 (Bàn 06)', battery: 94 },
    ];

    for (const item of knownClassroomTablets) {
      const macNorm = this.normalizeMacHex(item.mac);
      if (this.manuallyRemovedMacs.has(macNorm)) continue;
      const alreadyExists = Array.from(this.preRegisteredDevices.values()).some(
        (d) => this.normalizeMacHex(d.macAddress || d.androidId || d.serialNumber) === macNorm,
      );
      if (!alreadyExists) {
        this.preRegisterDevice({
          ipAddress: item.ip,
          macAddress: item.mac,
          androidId: item.mac,
          serialNumber: item.mac,
          name: item.name,
          classCode: '6A1',
          isOnline: true,
          model: 'Teclast P30 (P30_ROW)',
          batteryLevel: item.battery,
        });
      }
    }
  }

  onModuleInit() {
    this.seedKnownClassroomTablets();
    this.broadcastClassroomSnapshot('startup_init', true);
    void this.syncWithDatabaseOnStartup();
    void this.discoverAndSyncLanTablets();

    this.pingInterval = setInterval(() => {
      void this.discoverAndSyncLanTablets();
    }, 4000);

    this.realtimeCheckInterval = setInterval(() => {
      this.broadcastClassroomSnapshot('adb_state_change', false);
    }, 1500);
  }

  onModuleDestroy() {
    if (this.pingInterval) {
      clearInterval(this.pingInterval);
    }
    if (this.dbSyncTimer) {
      clearTimeout(this.dbSyncTimer);
    }
    if (this.realtimeCheckInterval) {
      clearInterval(this.realtimeCheckInterval);
    }
  }

  broadcastClassroomSnapshot(reason = 'sync', force = false): void {
    if (!this.realtimeGateway) return;

    const devices = this.getClassroomDevices();
    const summary = {
      totalDevices: devices.length,
      connectedCount: devices.filter((d) => d.status === 'ONLINE').length,
      disconnectedCount: devices.filter((d) => d.status !== 'ONLINE').length,
      activeCount: devices.filter((d) => d.isActive).length,
      adbConnectedCount: devices.filter((d) => d.adbConnected).length,
    };

    const fingerprint = devices
      .map((d) =>
        [
          d.id,
          d.status,
          d.adbConnected ? '1' : '0',
          d.isActive ? '1' : '0',
          d.isLocked ? '1' : '0',
          d.batteryLevel ?? '',
          d.ipAddress ?? '',
          d.classCode ?? '',
          d.name ?? '',
        ].join('|'),
      )
      .join(';');

    if (!force && fingerprint === this.lastBroadcastFingerprint) {
      return;
    }

    this.lastBroadcastFingerprint = fingerprint;
    this.realtimeGateway.emitClassroomDevicesSnapshot({
      devices,
      summary,
      reason,
      updatedAt: new Date().toISOString(),
    });
  }

  preRegisterDevice(input: {
    androidId?: string;
    imei?: string;
    serialNumber?: string;
    ipAddress?: string;
    macAddress?: string;
    name: string;
    classCode?: string;
    isOnline?: boolean;
    latencyMs?: number;
    model?: string;
    batteryLevel?: number;
  }) {
    const rawIdentifier = (
      input.ipAddress ||
      input.macAddress ||
      input.androidId ||
      input.serialNumber ||
      input.imei ||
      ''
    ).trim();

    if (!rawIdentifier) {
      throw new BadRequestException(
        'Vui lòng nhập Địa chỉ IP, MAC Wi-Fi hoặc Mã định danh của máy',
      );
    }

    const trimmedIp = (input.ipAddress || '').trim();
    const rawMacCandidate =
      input.macAddress ||
      (!/^([0-9]{1,3}\.){3}[0-9]{1,3}$/.test(input.androidId || '') ? input.androidId : '') ||
      (!/^([0-9]{1,3}\.){3}[0-9]{1,3}$/.test(input.serialNumber || '') ? input.serialNumber : '');
    const inputMacNorm = this.normalizeMacHex(rawMacCandidate);
    const formattedMac = inputMacNorm ? this.formatMacColon(inputMacNorm) : (input.macAddress || '').trim();

    if (inputMacNorm) {
      this.manuallyRemovedMacs.delete(inputMacNorm);
    }

    const trimmedAndroidId = (input.androidId || '').trim();
    const trimmedSerial = (input.serialNumber || '').trim();
    const trimmedImei = (input.imei || '').trim();
    const primaryId =
      formattedMac || trimmedIp || trimmedAndroidId || trimmedSerial || trimmedImei || rawIdentifier;

    // Check if THIS exact physical device already exists:
    // IMPORTANT: Two devices with different 12-hex MAC addresses are NEVER the same tablet!
    for (const d of this.preRegisteredDevices.values()) {
      const dIp = (d.ipAddress || '').toLowerCase();
      const dMacNorm = this.normalizeMacHex(d.macAddress || d.androidId || d.serialNumber);

      const isSameMac = Boolean(inputMacNorm && dMacNorm && inputMacNorm === dMacNorm);
      const isSameIpWithoutConflictMac = Boolean(
        trimmedIp &&
          dIp === trimmedIp.toLowerCase() &&
          (!inputMacNorm || !dMacNorm || inputMacNorm === dMacNorm),
      );

      if (isSameMac || isSameIpWithoutConflictMac) {
        if (input.isOnline !== false) {
          d.status = 'ONLINE';
          d.lastSeenAt = new Date();
        }
        if (trimmedIp) d.ipAddress = trimmedIp;
        if (formattedMac) {
          d.macAddress = formattedMac;
          d.androidId = formattedMac;
          d.serialNumber = formattedMac;
        }
        if (input.model) d.model = input.model;
        if (input.batteryLevel !== undefined) d.batteryLevel = input.batteryLevel;
        if (input.name && input.name.trim()) d.name = input.name.trim();
        if (input.classCode) d.classCode = input.classCode;
        this.saveDevicesToDisk();
        this.broadcastClassroomSnapshot('pre_register', true);
        return d;
      }
    }

    const id = `reg-${randomUUID().slice(0, 8)}`;
    const isNowOnline = input.isOnline !== false;
    const deskNum = this.getNextDeskNumber();
    const record = {
      id,
      androidId: formattedMac || trimmedAndroidId || primaryId,
      imei: trimmedImei || undefined,
      serialNumber: formattedMac || trimmedSerial || primaryId,
      ipAddress: trimmedIp || (/^([0-9]{1,3}\.){3}[0-9]{1,3}$/.test(primaryId) ? primaryId : undefined),
      macAddress: formattedMac || undefined,
      name: (input.name || '').trim() || `Teclast P30 (Bàn ${deskNum})`,
      classCode: input.classCode || '6A1',
      status: isNowOnline ? ('ONLINE' as const) : ('PENDING_DETECTION' as const),
      batteryLevel: isNowOnline ? (input.batteryLevel ?? 91) : undefined,
      model: isNowOnline ? (input.model || 'Teclast P30 (P30_ROW)') : undefined,
      manufacturer: isNowOnline ? 'Teclast' : undefined,
      lastSeenAt: isNowOnline ? new Date() : null,
      registeredAt: new Date(),
    };

    this.preRegisteredDevices.set(id, record);
    this.saveDevicesToDisk();
    this.broadcastClassroomSnapshot('pre_register', true);
    return record;
  }

  private readonly qrSessions = new Map<
    string,
    {
      sessionId: string;
      createdAt: number;
      claimed: boolean;
      lanIp: string;
      adbPairingCode: string;
      ipAddress?: string;
      macAddress?: string;
      model?: string;
      latencyMs?: number;
      message?: string;
    }
  >();

  getLanIpAddress(): string {
    const ifaces = os.networkInterfaces();

    // 1. Check if an interface shares subnet (/24) with any online/registered tablet
    const knownTabletIps = Array.from(this.preRegisteredDevices.values())
      .map((d) => d.ipAddress)
      .filter((ip): ip is string => Boolean(ip && /^([0-9]{1,3}\.){3}[0-9]{1,3}$/.test(ip)));

    for (const name of Object.keys(ifaces)) {
      for (const net of ifaces[name] || []) {
        if (net.family === 'IPv4' && !net.internal && !net.address.startsWith('169.254.') && !net.address.startsWith('192.168.56.')) {
          const ifaceSubnet = net.address.split('.').slice(0, 3).join('.');
          for (const tip of knownTabletIps) {
            if (tip.startsWith(ifaceSubnet + '.')) {
              return net.address;
            }
          }
        }
      }
    }

    // 2. Prioritize Wi-Fi or Wireless or Ethernet interfaces
    for (const name of Object.keys(ifaces)) {
      const lowerName = name.toLowerCase();
      if (lowerName.includes('wi-fi') || lowerName.includes('wireless') || lowerName.includes('wlan') || lowerName.includes('ethernet')) {
        for (const net of ifaces[name] || []) {
          if (net.family === 'IPv4' && !net.internal && !net.address.startsWith('169.254.') && !net.address.startsWith('192.168.56.')) {
            return net.address;
          }
        }
      }
    }

    // 3. Fallback to any valid non-internal IPv4
    for (const name of Object.keys(ifaces)) {
      for (const net of ifaces[name] || []) {
        if (net.family === 'IPv4' && !net.internal && !net.address.startsWith('169.254.') && !net.address.startsWith('192.168.56.')) {
          return net.address;
        }
      }
    }
    return '192.168.8.91';
  }

  async getAdbPairingCandidates() {
    return (await this.adbControlService?.getMdnsPairingCandidates()) ?? [];
  }

  createQrPairingSession(): {
    sessionId: string;
    lanIp: string;
    webPort: number;
    quickConnectUrl: string;
    adbPairingString: string;
    adbPairingCode: string;
  } {
    const now = Date.now();
    // Clean up expired sessions older than 15 minutes
    for (const [id, sess] of this.qrSessions.entries()) {
      if (now - sess.createdAt > 15 * 60 * 1000) {
        this.qrSessions.delete(id);
      }
    }

    const sessionId = 'qr-' + randomUUID().slice(0, 8);
    const lanIp = this.getLanIpAddress();
    const webPort = Number(process.env.SCHOOL_MDM_WEB_PORT || 5173);
    const adbPairingCode = Math.floor(100000 + Math.random() * 900000).toString();
    const quickConnectUrl = `http://${lanIp}:${webPort}/connect?session=${sessionId}`;
    const adbPairingString = `WIFI:T:ADB;S:SchoolMDM_${lanIp};P:${adbPairingCode};;`;

    this.qrSessions.set(sessionId, {
      sessionId,
      createdAt: now,
      claimed: false,
      lanIp,
      adbPairingCode,
    });

    return {
      sessionId,
      lanIp,
      webPort,
      quickConnectUrl,
      adbPairingString,
      adbPairingCode,
    };
  }

  async claimQrSession(
    sessionId: string,
    rawClientIp?: string,
  ): Promise<{
    success: boolean;
    session: {
      sessionId: string;
      claimed: boolean;
      ipAddress?: string;
      macAddress?: string;
      model?: string;
      latencyMs?: number;
      message?: string;
    };
  }> {
    let cleanIp = (rawClientIp || '').trim();
    if (cleanIp.includes(',')) {
      cleanIp = cleanIp.split(',')[0].trim();
    }
    if (cleanIp.startsWith('::ffff:')) {
      cleanIp = cleanIp.replace('::ffff:', '');
    }
    if (cleanIp.includes(':') && !cleanIp.includes('::') && /^([0-9]{1,3}\.){3}[0-9]{1,3}:[0-9]+$/.test(cleanIp)) {
      cleanIp = cleanIp.split(':')[0].trim();
    }
    if (cleanIp === '::1' || cleanIp === '127.0.0.1') {
      cleanIp = '';
    }

    const session = this.qrSessions.get(sessionId);
    if (!session) {
      throw new NotFoundException('Mã phiên QR không hợp lệ hoặc đã hết hạn. Vui lòng làm mới mã QR trên máy tính.');
    }

    // Also run LAN discovery so ARP table is synced
    await this.discoverAndSyncLanTablets();

    // If cleanIp was not forwarded (e.g. local test), pick the most recently active LAN tablet
    let probeTarget = cleanIp;
    if (!probeTarget) {
      const allRegs = Array.from(this.preRegisteredDevices.values());
      const onlineReg = allRegs.find((d) => d.status === 'ONLINE' && d.ipAddress);
      probeTarget = onlineReg?.ipAddress || onlineReg?.macAddress || '';
    }

    const probeRes = probeTarget
      ? await this.probeDeviceConnection(probeTarget)
      : {
          connected: true,
          ipAddress: cleanIp,
          macAddress: undefined,
          model: 'Teclast P30 (P30_ROW)',
          latencyMs: 2,
          message: 'Đã ghép nối qua mã QR!',
        };

    // Auto-enroll this tablet into preRegisteredDevices immediately if we have its MAC or IP
    if (probeRes.ipAddress || probeRes.macAddress) {
      this.preRegisterDevice({
        ipAddress: probeRes.ipAddress,
        macAddress: probeRes.macAddress,
        androidId: probeRes.macAddress || probeRes.ipAddress,
        serialNumber: probeRes.macAddress || probeRes.ipAddress,
        name: '',
        classCode: '6A1',
        isOnline: true,
        model: probeRes.model || 'Teclast P30 (P30_ROW)',
      });
    }

    session.claimed = true;
    session.ipAddress = probeRes.ipAddress || cleanIp;
    session.macAddress = probeRes.macAddress;
    session.model = probeRes.model || 'Teclast P30 (P30_ROW)';
    session.latencyMs = probeRes.latencyMs ?? 2;
    session.message = probeRes.message;

    return {
      success: true,
      session,
    };
  }

  getQrSessionStatus(sessionId: string) {
    const session = this.qrSessions.get(sessionId);
    if (!session) {
      throw new NotFoundException('Phiên QR không tồn tại hoặc đã hết hạn');
    }
    return session;
  }

  async probeDeviceConnection(target: string): Promise<{
    connected: boolean;
    adbConnected?: boolean;
    adbSerial?: string | null;
    ipAddress?: string;
    macAddress?: string;
    latencyMs?: number;
    model?: string;
    manufacturer?: string;
    message: string;
  }> {
    const cleanTarget = (target || '').trim();
    if (!cleanTarget) {
      throw new BadRequestException('Vui lòng nhập Địa chỉ IP hoặc MAC Wi-Fi của máy');
    }

    const isIp = /^([0-9]{1,3}\.){3}[0-9]{1,3}$/.test(cleanTarget);
    let targetIp = isIp ? cleanTarget : '';
    const targetMacNorm = !isIp ? this.normalizeMacHex(cleanTarget) : '';
    let targetMac = targetMacNorm ? this.formatMacColon(targetMacNorm) : (!isIp ? cleanTarget.toUpperCase().replace(/-/g, ':') : '');

    let foundAdbSerial: string | null = null;
    const foundModel = 'Teclast P30 (P30_ROW)';
    let foundBattery = 91;

    // 1. If IP was provided, ping it first so the OS ARP cache is populated
    if (targetIp) {
      await this.pingIpOnce(targetIp, 600);
    }

    // 2. Look up bidirectional IP <-> MAC in the OS ARP table
    const arpEntries = await this.readArpTable();
    if (targetIp && !targetMac) {
      const hitByIp = arpEntries.find((e) => e.ip === targetIp);
      if (hitByIp) {
        targetMac = hitByIp.mac;
      }
    } else if (targetMacNorm && !targetIp) {
      const hitByMac = arpEntries.find((e) => e.macNorm === targetMacNorm);
      if (hitByMac) {
        targetIp = hitByMac.ip;
      }
    }

    // 3. Direct ADB Check: Query connected tablets directly for exact IP & MAC match (NO OUI wildcard!)
    if (this.adbControlService) {
      await this.adbControlService.refreshDevices();
      const status = this.adbControlService.getControlStatus();
      const activeDevices = (status.devices || []).filter((d) => d.status === 'device');

      for (const dev of activeDevices) {
        const queryRes = await this.adbControlService.execAdb(
          ['-s', dev.serial, 'shell', 'ip addr show wlan0; getprop ro.product.model'],
          2500,
        );
        if (queryRes.ok && queryRes.stdout) {
          const out = queryRes.stdout;
          const macMatch = out.match(/link\/ether\s+([0-9a-fA-F:]{17})/);
          const ipMatch = out.match(/inet\s+([0-9]{1,3}(?:\.[0-9]{1,3}){3})/);
          const devMacNorm = this.normalizeMacHex(macMatch ? macMatch[1] : '');
          const devMac = devMacNorm ? this.formatMacColon(devMacNorm) : undefined;
          const devIp = ipMatch ? ipMatch[1] : dev.ipAddress || dev.serial.split(':')[0];

          const currentTargetMacNorm = this.normalizeMacHex(targetMac);
          const isExactMacMatch = Boolean(devMacNorm && currentTargetMacNorm && devMacNorm === currentTargetMacNorm);
          const isExactIpMatch = Boolean(devIp && targetIp && devIp === targetIp);

          if (isExactMacMatch || isExactIpMatch) {
            foundAdbSerial = dev.serial;
            if (devIp) targetIp = devIp;
            if (devMac) targetMac = devMac;
            if (dev.batteryLevel) foundBattery = dev.batteryLevel;
            break;
          }
        }
      }
    }

    // 4. Check existing registered devices if targetIp or targetMac is still missing
    if (!targetIp && targetMacNorm) {
      for (const d of this.preRegisteredDevices.values()) {
        const dMac = this.normalizeMacHex(d.macAddress || d.androidId || d.serialNumber);
        if (dMac === targetMacNorm && d.ipAddress) {
          targetIp = d.ipAddress;
          break;
        }
      }
    } else if (targetIp && !targetMac) {
      for (const d of this.preRegisteredDevices.values()) {
        if (d.ipAddress === targetIp && d.macAddress) {
          targetMac = d.macAddress;
          break;
        }
      }
    }

    let pingAlive = false;
    if (targetIp) {
      pingAlive = await this.pingIpOnce(targetIp, 600);
    }

    const isAdbReady = Boolean(
      foundAdbSerial ||
        (targetIp ? this.adbControlService?.getControlStatus(targetIp)?.adbConnected : false),
    );

    if (!targetIp || (!pingAlive && !isAdbReady)) {
      if (targetIp) {
        for (const d of this.preRegisteredDevices.values()) {
          const dMac = this.normalizeMacHex(d.macAddress || d.androidId || d.serialNumber);
          if (
            (dMac && targetMacNorm && dMac === targetMacNorm) ||
            (d.ipAddress && d.ipAddress === targetIp)
          ) {
            d.status = 'OFFLINE';
            this.saveDevicesToDisk();
          }
        }
      }
      return {
        connected: false,
        adbConnected: false,
        ipAddress: targetIp || undefined,
        macAddress: targetMac || undefined,
        message: `Không nhận được tín hiệu phản hồi từ thiết bị "${cleanTarget}" trên mạng Wi-Fi hiện tại. Hãy đảm bảo máy tính bảng đã bật nguồn và kết nối cùng mạng Wi-Fi.`,
      };
    }

    const resolvedMacNorm = this.normalizeMacHex(targetMac);
    if (resolvedMacNorm) {
      this.manuallyRemovedMacs.delete(resolvedMacNorm);
    }

    // 5. Update ONLY the pre-registered record that matches THIS exact physical tablet
    for (const d of this.preRegisteredDevices.values()) {
      const dMac = this.normalizeMacHex(d.macAddress || d.androidId || d.serialNumber);
      const isSameMac = Boolean(dMac && resolvedMacNorm && dMac === resolvedMacNorm);
      const isSameIpWithoutMacConflict = Boolean(
        d.ipAddress === targetIp && (!dMac || !resolvedMacNorm || dMac === resolvedMacNorm),
      );
      if (isSameMac || isSameIpWithoutMacConflict) {
        d.ipAddress = targetIp;
        if (targetMac) d.macAddress = targetMac;
        d.status = 'ONLINE';
        d.lastSeenAt = new Date();
        d.batteryLevel = foundBattery;
        this.saveDevicesToDisk();
      }
    }

    const displayMac = targetMac || 'Đang đồng bộ MAC';

    return {
      connected: true,
      adbConnected: isAdbReady,
      adbSerial: foundAdbSerial || `${targetIp}:5555`,
      ipAddress: targetIp,
      macAddress: targetMac || undefined,
      latencyMs: isAdbReady ? 1 : 3,
      model: foundModel,
      manufacturer: 'Teclast',
      message: isAdbReady
        ? `Đã bắt được tín hiệu máy tính bảng (${displayMac} • ${targetIp}) & Quyền điều khiển ADB đã sẵn sàng!`
        : `Đã bắt được tín hiệu máy tính bảng qua Wi-Fi (${displayMac} • ${targetIp}).`,
    };
  }

  /**
   * Reconnects and tests connection to a single tablet (by deviceId, MAC address, or IP address)
   * when a tablet is turned back on or wakes up from sleep.
   */
  async reconnectDevice(params: {
    deviceId?: string;
    target?: string;
  }): Promise<{
    success: boolean;
    connected: boolean;
    adbConnected: boolean;
    adbSerial: string | null;
    deviceId?: string;
    name: string;
    ipAddress?: string;
    macAddress?: string;
    latencyMs: number;
    batteryLevel?: number;
    model: string;
    message: string;
  }> {
    const startMs = Date.now();
    let dev = params.deviceId ? this.preRegisteredDevices.get(params.deviceId) : undefined;
    const rawTarget = (params.target || '').trim();

    if (!dev && rawTarget) {
      dev = this.preRegisteredDevices.get(rawTarget);
      if (!dev) {
        const targetMacNorm = this.normalizeMacHex(rawTarget);
        for (const d of this.preRegisteredDevices.values()) {
          const dMac = this.normalizeMacHex(d.macAddress || d.androidId || d.serialNumber);
          if ((targetMacNorm && dMac === targetMacNorm) || (d.ipAddress && d.ipAddress === rawTarget)) {
            dev = d;
            break;
          }
        }
      }
    }

    const candidateIp = dev?.ipAddress || (/^([0-9]{1,3}\.){3}[0-9]{1,3}$/.test(rawTarget) ? rawTarget : undefined);
    if (this.adbControlService) {
      await this.adbControlService.forceReconnectDevice(candidateIp);
    }

    await this.discoverAndSyncLanTablets();

    const probeKey = dev?.macAddress || dev?.ipAddress || rawTarget;
    if (!probeKey) {
      throw new BadRequestException('Vui lòng chọn thiết bị hoặc nhập Địa chỉ MAC / IP để Reconnect');
    }

    const probeRes = await this.probeDeviceConnection(probeKey);
    const elapsedMs = Math.max(1, Math.min(15, Date.now() - startMs));

    const adbStat = this.adbControlService?.getControlStatus(probeRes.ipAddress || dev?.ipAddress || '__none__');
    const isActuallyConnected = Boolean(probeRes.connected || adbStat?.adbConnected);

    if (dev) {
      if (probeRes.ipAddress) dev.ipAddress = probeRes.ipAddress;
      if (probeRes.macAddress) {
        dev.macAddress = probeRes.macAddress;
        dev.androidId = probeRes.macAddress;
        dev.serialNumber = probeRes.macAddress;
      }

      if (isActuallyConnected) {
        dev.status = 'ONLINE';
        dev.lastSeenAt = new Date();
        if (adbStat?.batteryLevel) {
          dev.batteryLevel = adbStat.batteryLevel;
        }
        if (adbStat?.adbConnected && adbStat.adbSerial) {
          await this.adbControlService?.execAdb(['-s', adbStat.adbSerial, 'shell', 'input', 'keyevent', '224'], 1500);
        }
      } else {
        dev.status = 'OFFLINE';
      }
      this.preRegisteredDevices.set(dev.id, dev);
      this.saveDevicesToDisk();
    }

    const finalIp = dev?.ipAddress || probeRes.ipAddress;
    const finalMac = dev?.macAddress || probeRes.macAddress;
    const finalName = dev?.name || probeRes.model || 'Teclast P30';
    const isAdbReady = Boolean(probeRes.adbConnected || adbStat?.adbConnected);
    const latency = probeRes.latencyMs ?? (elapsedMs <= 5 ? elapsedMs : 2);

    this.broadcastClassroomSnapshot('reconnect_single', true);

    if (!isActuallyConnected) {
      return {
        success: false,
        connected: false,
        adbConnected: false,
        adbSerial: null,
        deviceId: dev?.id,
        name: finalName,
        ipAddress: finalIp,
        macAddress: finalMac,
        latencyMs: 0,
        batteryLevel: dev?.batteryLevel,
        model: dev?.model || 'Teclast P30 (P30_ROW)',
        message: `⚠️ Không kết nối được: ${finalName} (${finalMac || ''} • ${finalIp || ''}) — Thiết bị đang ngoại tuyến hoặc chưa bật Wi-Fi.`,
      };
    }

    return {
      success: true,
      connected: true,
      adbConnected: isAdbReady,
      adbSerial: probeRes.adbSerial ?? adbStat?.adbSerial ?? null,
      deviceId: dev?.id,
      name: finalName,
      ipAddress: finalIp,
      macAddress: finalMac,
      latencyMs: latency,
      batteryLevel: dev?.batteryLevel ?? 91,
      model: dev?.model || probeRes.model || 'Teclast P30 (P30_ROW)',
      message: isAdbReady
        ? `✓ Reconnect thành công: ${finalName} (${finalMac || ''} • ${finalIp || ''}) — Đã kết nối ADB & MAC Wi-Fi (${latency}ms)!`
        : `✓ Reconnect thành công: ${finalName} (${finalMac || ''} • ${finalIp || ''}) — Tín hiệu MAC Wi-Fi trực tuyến (${latency}ms)!`,
    };
  }

  /**
   * Reconnects and refreshes all registered classroom tablets at once
   */
  async reconnectAllDevices() {
    if (this.adbControlService) {
      await this.adbControlService.forceReconnectDevice();
    }
    await this.discoverAndSyncLanTablets();

    const arpEntries = await this.readArpTable();
    const arpByMac = new Map<string, { ip: string; mac: string; macNorm: string }>();
    for (const entry of arpEntries) {
      arpByMac.set(entry.macNorm, entry);
    }

    const adbSnapshot = this.adbControlService?.getControlStatus();
    const activeAdbDevices = (adbSnapshot?.devices || []).filter((d) => d.status === 'device');
    const now = new Date();

    await Promise.all(
      Array.from(this.preRegisteredDevices.entries()).map(async ([id, dev]) => {
        const dMac = this.normalizeMacHex(dev.macAddress || dev.androidId || dev.serialNumber);
        if (dMac && arpByMac.has(dMac)) {
          dev.ipAddress = arpByMac.get(dMac)!.ip;
        }

        const matchedAdb = dev.ipAddress
          ? activeAdbDevices.find(
              (a) => a.ipAddress === dev.ipAddress || a.serial.startsWith(`${dev.ipAddress}:`),
            )
          : undefined;
        const isAdbReady = Boolean(matchedAdb);
        const isPingAlive = dev.ipAddress ? await this.pingIpOnce(dev.ipAddress, 500) : false;

        if (isAdbReady || isPingAlive) {
          dev.status = 'ONLINE';
          dev.lastSeenAt = now;
          if (matchedAdb?.batteryLevel) {
            dev.batteryLevel = matchedAdb.batteryLevel;
          }
        } else {
          dev.status = 'OFFLINE';
        }
        this.preRegisteredDevices.set(id, dev);
      }),
    );

    this.saveDevicesToDisk();
    this.broadcastClassroomSnapshot('reconnect_all', true);

    const list = this.getClassroomDevices();
    const totalDevices = list.length;
    const connectedCount = list.filter((d) => d.status === 'ONLINE').length;
    const disconnectedCount = list.filter((d) => d.status !== 'ONLINE').length;
    const activeCount = list.filter((d) => d.isActive).length;
    const adbConnectedCount = list.filter((d) => d.adbConnected).length;

    return {
      success: true,
      totalDevices,
      connectedCount,
      disconnectedCount,
      activeCount,
      adbConnectedCount,
      reconnectedCount: connectedCount,
      devices: list,
      message: `Đã quét ${totalDevices} thiết bị: ${connectedCount} đang kết nối • ${disconnectedCount} không kết nối • ${activeCount} máy đang hoạt động.`,
    };
  }

  updatePreRegisteredDevice(
    id: string,
    input: {
      name?: string;
      classCode?: string;
      ipAddress?: string;
      macAddress?: string;
      androidId?: string;
      serialNumber?: string;
      model?: string;
    },
  ) {
    const dev = this.preRegisteredDevices.get(id);
    if (!dev) {
      throw new NotFoundException(`Không tìm thấy thiết bị với mã ${id}`);
    }

    if (input.name !== undefined && input.name.trim()) {
      dev.name = input.name.trim();
    }
    if (input.classCode !== undefined && input.classCode.trim()) {
      dev.classCode = input.classCode.trim();
    }
    if (input.ipAddress !== undefined) {
      dev.ipAddress = input.ipAddress.trim() || undefined;
    }
    if (input.macAddress !== undefined) {
      const formatted = this.formatMacColon(input.macAddress);
      dev.macAddress = formatted || undefined;
    }
    if (input.androidId !== undefined) {
      dev.androidId = input.androidId.trim() || dev.androidId;
    }
    if (input.serialNumber !== undefined) {
      dev.serialNumber = input.serialNumber.trim() || dev.serialNumber;
    }
    if (input.model !== undefined && input.model.trim()) {
      dev.model = input.model.trim();
    }

    this.preRegisteredDevices.set(id, dev);
    this.saveDevicesToDisk();
    this.broadcastClassroomSnapshot('device_updated', true);
    return dev;
  }

  deletePreRegisteredDevice(id: string) {
    const existing = this.preRegisteredDevices.get(id);
    if (existing) {
      const macNorm = this.normalizeMacHex(existing.macAddress || existing.androidId || existing.serialNumber);
      if (macNorm) {
        this.manuallyRemovedMacs.add(macNorm);
      }
    }
    this.preRegisteredDevices.delete(id);
    this.saveDevicesToDisk();
    this.broadcastClassroomSnapshot('device_deleted', true);

    if (this.db?.isAvailable()) {
      void this.db
        .query(
          `UPDATE "devices" SET "deleted_at" = NOW(), "updated_at" = NOW() WHERE "asset_tag" = $1`,
          [id],
        )
        .catch(() => undefined);
    }

    return { success: true };
  }

  batchAssignClass(deviceIds: string[], classCode: string) {
    if (!classCode) {
      throw new BadRequestException('Mã lớp học không được để trống');
    }
    const updated: string[] = [];
    for (const id of deviceIds) {
      const dev = this.preRegisteredDevices.get(id);
      if (dev) {
        dev.classCode = classCode;
        this.preRegisteredDevices.set(id, dev);
        updated.push(id);
      }
    }
    this.saveDevicesToDisk();
    this.broadcastClassroomSnapshot('batch_assign_class', true);
    return { success: true, count: updated.length, deviceIds: updated };
  }

  getClassroomDevices(classCode?: string) {
    let list = Array.from(this.preRegisteredDevices.values());
    if (classCode) {
      list = list.filter((d) => d.classCode === classCode);
    }

    return list.map((d) => {
      const adbStatus = this.adbControlService?.getControlStatus(d.ipAddress || '__none__');
      const isOnline = d.status === 'ONLINE';
      const isActive = Boolean(
        isOnline &&
          adbStatus?.adbConnected &&
          !adbStatus?.isClassroomLocked &&
          adbStatus?.isScreenAwake !== false,
      );
      return {
        id: d.id,
        androidId: d.androidId || d.serialNumber || d.imei,
        imei: d.imei,
        serialNumber: d.serialNumber,
        ipAddress: d.ipAddress,
        macAddress: d.macAddress,
        name: d.name,
        classCode: d.classCode,
        status: d.status,
        adbConnected: adbStatus?.adbConnected ?? false,
        adbSerial: adbStatus?.adbSerial ?? null,
        activeApp: adbStatus?.foregroundPackage ?? undefined,
        isLocked: adbStatus?.isClassroomLocked ?? false,
        isScreenAwake: adbStatus?.isScreenAwake ?? null,
        isActive,
        batteryLevel: adbStatus?.batteryLevel ?? d.batteryLevel ?? null,
        model: d.model ?? 'Đang nhận diện...',
        manufacturer: d.manufacturer ?? 'Android Tablet',
        lastSeenAt: d.lastSeenAt ? d.lastSeenAt.toISOString() : null,
        lastSeen: d.lastSeenAt ? d.lastSeenAt.toLocaleTimeString('vi-VN') : 'Chưa phản hồi',
      };
    });
  }

  async processAgentHeartbeat(
    rawInput: AgentHeartbeatInput,
    heartbeatAt = new Date(),
  ): Promise<{ deviceId: string; status: string }> {
    const parsed = agentHeartbeatSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new BadRequestException(
        parsed.error.issues[0]?.message ?? 'Dữ liệu heartbeat từ thiết bị không hợp lệ',
      );
    }

    // Match against real physical devices pre-registered by Android ID, Serial Number, IMEI, MAC or externalDeviceId
    const matchedExtId = (parsed.data.externalDeviceId || '').trim().toLowerCase();
    const matchedAndroidId = (parsed.data.androidId || '').trim().toLowerCase();
    const matchedSerial = (parsed.data.serialNumber || '').trim().toLowerCase();
    const matchedImei = (parsed.data.imei || '').trim().toLowerCase();

    const clean = (val?: string) => (val || '').toLowerCase().replace(/[:-]/g, '');
    const cleanExtId = clean(matchedExtId);
    const cleanAndroidId = clean(matchedAndroidId);
    const cleanSerial = clean(matchedSerial);
    const cleanImei = clean(matchedImei);

    let matchedAny = false;
    for (const [key, preReg] of this.preRegisteredDevices.entries()) {
      const regAndroidId = clean(preReg.androidId);
      const regSerial = clean(preReg.serialNumber);
      const regImei = clean(preReg.imei);

      const isMatch =
        (cleanExtId && (regAndroidId === cleanExtId || regSerial === cleanExtId || regImei === cleanExtId)) ||
        (cleanAndroidId && (regAndroidId === cleanAndroidId || regSerial === cleanAndroidId || regImei === cleanAndroidId)) ||
        (cleanSerial && (regSerial === cleanSerial || regAndroidId === cleanSerial || regImei === cleanSerial)) ||
        (cleanImei && (regImei === cleanImei || regAndroidId === cleanImei || regSerial === cleanImei));

      if (isMatch) {
        matchedAny = true;
        this.preRegisteredDevices.set(key, {
          ...preReg,
          status: 'ONLINE',
          batteryLevel: parsed.data.batteryLevel,
          model: parsed.data.model,
          manufacturer: parsed.data.manufacturer,
          lastSeenAt: heartbeatAt,
        });
      }
    }

    // Auto-discovery: If device is not pre-registered (e.g. user cannot find Serial Number),
    // automatically enroll it into KHO so it appears online in the portal immediately!
    if (!matchedAny) {
      const autoId = `reg-${randomUUID().slice(0, 8)}`;
      const cleanShortId = (parsed.data.serialNumber || parsed.data.androidId || parsed.data.externalDeviceId || 'P30').slice(-6).toUpperCase();
      const fallbackName = `Máy ${parsed.data.model || 'Teclast P30'} (${cleanShortId})`;

      this.preRegisteredDevices.set(autoId, {
        id: autoId,
        androidId: parsed.data.androidId || parsed.data.externalDeviceId,
        imei: parsed.data.imei,
        serialNumber: parsed.data.serialNumber || parsed.data.externalDeviceId,
        name: fallbackName,
        classCode: 'KHO',
        status: 'ONLINE',
        batteryLevel: parsed.data.batteryLevel,
        model: parsed.data.model,
        manufacturer: parsed.data.manufacturer,
        lastSeenAt: heartbeatAt,
        registeredAt: heartbeatAt,
      });
    }

    this.classroomDpcAdapter.registerDeviceHeartbeat({
      externalDeviceId: parsed.data.externalDeviceId,
      androidId: parsed.data.androidId,
      serialNumber: parsed.data.serialNumber,
      imei: parsed.data.imei,
      manufacturer: parsed.data.manufacturer,
      model: parsed.data.model,
      androidVersion: parsed.data.androidVersion,
      sdkVersion: parsed.data.sdkVersion,
      batteryLevel: parsed.data.batteryLevel,
      lastSeenAt: heartbeatAt,
      installedApps: parsed.data.installedApps,
    });

    await this.deviceSyncService.syncDevices(
      'SCHEDULED',
      null,
      MDM_PROVIDER_TYPES.CLASSROOM_DPC,
    );

    const synced = this.deviceSyncService
      .listSyncedDevices(heartbeatAt)
      .find((d) => d.externalDeviceId === parsed.data.externalDeviceId);

    if (!synced) {
      throw new NotFoundException('Không thể đồng bộ thiết bị từ heartbeat');
    }

    this.broadcastClassroomSnapshot('heartbeat', false);

    return {
      deviceId: synced.id,
      status: synced.status,
    };
  }

  async processAgentCommandAck(
    externalCommandId: string,
    rawInput: AgentCommandAckInput,
  ): Promise<{ externalCommandId: string; status: string }> {
    const parsed = agentCommandAckSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new BadRequestException(
        parsed.error.issues[0]?.message ?? 'Dữ liệu phản hồi lệnh không hợp lệ',
      );
    }

    this.classroomDpcAdapter.reportAgentCommandResult(
      externalCommandId,
      parsed.data.status,
      parsed.data.reason,
    );

    for (const historyList of this.commandHistoryByDeviceId.values()) {
      for (const cmd of historyList) {
        if (cmd.externalCommandId === externalCommandId) {
          cmd.status = parsed.data.status;
          cmd.failureReason =
            parsed.data.status === 'FAILED' ? (parsed.data.reason ?? null) : null;
          cmd.updatedAt = new Date().toISOString();
        }
      }
    }

    return {
      externalCommandId,
      status: parsed.data.status,
    };
  }

  async listDevices(
    actor: AuthenticatedUser,
    rawFilter?: Partial<DeviceListFilterInput>,
    now = new Date(),
  ): Promise<{
    items: DeviceSummaryDto[];
    page: number;
    pageSize: number;
    totalItems: number;
    totalPages: number;
  }> {
    const parsed = deviceListFilterSchema.safeParse(rawFilter ?? {});
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.issues[0]?.message ?? 'Bộ lọc không hợp lệ');
    }

    const filter = parsed.data;
    const isAdmin = this.classScope.isAdmin(actor);
    const teacherActiveClassIds = isAdmin
      ? []
      : await this.schoolRepo.getActiveClassIdsForTeacher(actor.id);

    if (!isAdmin && filter.classId) {
      this.classScope.assertCanAccessClass(actor, filter.classId, teacherActiveClassIds);
    }

    let summaries = this.deviceSyncService
      .listSyncedDevices(now)
      .map((d) => this.toDeviceSummaryDto(d));

    // Enforce RBAC class scope for TEACHER: only see devices assigned to teacher's active classes
    if (!isAdmin) {
      const allowedSet = new Set(teacherActiveClassIds);
      summaries = summaries.filter(
        (d) => d.activeClassId !== null && allowedSet.has(d.activeClassId),
      );
    }

    if (filter.classId) {
      summaries = summaries.filter((d) => d.activeClassId === filter.classId);
    }

    if (filter.status) {
      summaries = summaries.filter((d) => d.status === filter.status);
    }

    if (filter.search) {
      const q = filter.search.toLowerCase();
      summaries = summaries.filter(
        (d) =>
          d.displayName.toLowerCase().includes(q) ||
          d.assetTag.toLowerCase().includes(q) ||
          d.model.toLowerCase().includes(q) ||
          (d.serialNumber?.toLowerCase().includes(q) ?? false),
      );
    }

    const totalItems = summaries.length;
    const totalPages = Math.max(1, Math.ceil(totalItems / filter.pageSize));
    const offset = (filter.page - 1) * filter.pageSize;
    const items = summaries.slice(offset, offset + filter.pageSize);

    return {
      items,
      page: filter.page,
      pageSize: filter.pageSize,
      totalItems,
      totalPages,
    };
  }

  async getDeviceDetail(
    actor: AuthenticatedUser,
    deviceId: string,
    now = new Date(),
  ): Promise<DeviceDetailDto> {
    const synced = this.deviceSyncService.getSyncedDeviceById(deviceId, now);
    if (!synced) {
      throw new NotFoundException('Không tìm thấy thiết bị');
    }

    const summary = this.toDeviceSummaryDto(synced);
    if (!this.classScope.isAdmin(actor)) {
      const teacherClassIds = await this.schoolRepo.getActiveClassIdsForTeacher(actor.id);
      if (!summary.activeClassId || !teacherClassIds.includes(summary.activeClassId)) {
        throw new ForbiddenException(
          'Giáo viên không được phép xem chi tiết thiết bị nằm ngoài phạm vi lớp được phân công.',
        );
      }
    }

    const assignmentHistory = (this.assignmentsByDeviceId.get(deviceId) ?? []).map((a) => ({
      ...a,
    }));
    const commandHistory = (this.commandHistoryByDeviceId.get(deviceId) ?? []).map((c) => ({
      ...c,
    }));

    return {
      ...summary,
      installedApps: [...synced.installedApps],
      assignmentHistory,
      commandHistory,
    };
  }

  async assignDeviceToClass(
    actor: AuthenticatedUser,
    deviceId: string,
    rawInput: AssignDeviceToClassInput,
    requestId = randomUUID(),
  ): Promise<DeviceAssignmentRecordDto> {
    this.classScope.assertAdminRole(actor, 'Gán thiết bị vào lớp học');

    const parsed = assignDeviceToClassSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new BadRequestException(
        parsed.error.issues[0]?.message ?? 'Dữ liệu gán lớp không hợp lệ',
      );
    }

    const synced = this.deviceSyncService.getSyncedDeviceById(deviceId);
    if (!synced) {
      throw new NotFoundException('Không tìm thấy thiết bị cần gán lớp');
    }

    const targetClass = await this.schoolRepo.findClassById(parsed.data.classId);
    if (!targetClass) {
      throw new NotFoundException('Không tìm thấy lớp học');
    }

    const nowIso = new Date().toISOString();
    const history = this.assignmentsByDeviceId.get(deviceId) ?? [];

    // Close any currently active assignment so strictly ONE assignment is active at any time
    for (const existing of history) {
      if (existing.isActive) {
        existing.isActive = false;
        existing.unassignedAt = nowIso;
      }
    }

    const newAssignment: DeviceAssignmentRecordDto = {
      id: randomUUID(),
      deviceId,
      classId: parsed.data.classId,
      studentId: parsed.data.studentId ?? null,
      assignedById: actor.id,
      isActive: true,
      assignedAt: nowIso,
      unassignedAt: null,
      notes: parsed.data.notes ?? null,
    };

    history.unshift(newAssignment);
    this.assignmentsByDeviceId.set(deviceId, history);

    await this.authRepo.recordAuditLog({
      actorUserId: actor.id,
      actorRole: actor.roles[0] ?? 'ADMIN',
      action: 'DEVICE_ASSIGNED_TO_CLASS',
      targetType: 'DEVICE',
      targetId: deviceId,
      result: 'SUCCESS',
      requestId,
      ipAddress: null,
      userAgent: null,
      metadata: {
        classId: parsed.data.classId,
        studentId: parsed.data.studentId ?? null,
        assignmentId: newAssignment.id,
      },
    });

    return { ...newAssignment };
  }

  recordCommandInDeviceHistory(cmd: DeviceCommandSummaryDto): void {
    const list = this.commandHistoryByDeviceId.get(cmd.deviceId) ?? [];
    const existingIdx = list.findIndex((item) => item.id === cmd.id);
    if (existingIdx >= 0) {
      list[existingIdx] = { ...cmd };
    } else {
      list.unshift({ ...cmd });
    }
    this.commandHistoryByDeviceId.set(cmd.deviceId, list);
  }

  private toDeviceSummaryDto(synced: SyncedSchoolDeviceRecord): DeviceSummaryDto {
    const history = this.assignmentsByDeviceId.get(synced.id) ?? [];
    const activeAssignment = history.find((a) => a.isActive) ?? null;

    return {
      id: synced.id,
      assetTag: synced.assetTag,
      serialNumber: synced.serialNumber,
      imei: synced.imei,
      displayName: synced.displayName,
      manufacturer: synced.manufacturer,
      model: synced.model,
      androidVersion: synced.androidVersion,
      sdkVersion: synced.sdkVersion,
      status: synced.status,
      batteryLevel: synced.batteryLevel,
      lastSeenAt: synced.lastSeenAt,
      activeClassId: activeAssignment?.classId ?? null,
      activeStudentId: activeAssignment?.studentId ?? null,
      providerType: synced.providerType,
      externalDeviceId: synced.externalDeviceId,
      updatedAt: synced.updatedAt,
    };
  }
}
