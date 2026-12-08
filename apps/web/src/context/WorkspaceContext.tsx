import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { MDM_PROVIDER_TYPES, type CommandStatus, type MdmProviderType } from '@school-mdm/contracts';
import { API_BASE_URL } from '../config/api';
import { useClassroomRealtime } from '../hooks/useClassroomRealtime';
import { ROUTE_TO_TAB_META } from '../navigation/menu';
import type { WorkspaceTabItem } from '../components/ui';

export interface FleetDeviceItem {
  id: string;
  androidId?: string;
  imei?: string;
  serialNumber?: string;
  ipAddress?: string;
  macAddress?: string;
  name: string;
  classCode: string;
  status: 'PENDING_DETECTION' | 'ONLINE' | 'OFFLINE';
  batteryLevel?: number | null;
  model: string;
  manufacturer: string;
  lastSeenAt: string | null;
  lastSeen: string;
  adbConnected?: boolean;
  isScreenAwake?: boolean | null;
  isActive?: boolean;
}

export interface FleetAppItem {
  id: string;
  packageName: string;
  name: string;
  category: string;
  versionName: string;
  versionCode: number;
  isApproved: boolean;
  isMandatory: boolean;
  description: string | null;
}

export interface ClassroomInspectorModel {
  id: string;
  code: string;
  name: string;
  room: string;
  teacher: string;
  studentCount: number;
  policy: string;
  isLive: boolean;
}

export interface ApiHealthModel {
  service: string;
  status: string;
  mode: string;
  latencyMs: number | null;
  database: {
    provider: string;
    connected: boolean;
    latencyMs: number | null;
    lastError: string | null;
  } | null;
}

export interface SessionCommandRecord {
  id: string;
  commandType: string;
  target: string;
  status: CommandStatus;
  detail: string;
  timestamp: string;
}

export interface ToolbarRegistration {
  title?: string;
  primaryButton?: {
    label: string;
    icon: string;
    onClick: () => void;
    disabled?: boolean;
  };
  buttons?: Array<{
    id: string;
    label: string;
    icon: string;
    iconClassName?: string;
    onClick: () => void;
    disabled?: boolean;
  }>;
  rightSlot?: React.ReactNode;
}

interface WorkspaceContextValue {
  devices: FleetDeviceItem[];
  apps: FleetAppItem[];
  activeKioskApp: FleetAppItem | null;
  apiHealth: ApiHealthModel | null;
  provider: MdmProviderType;
  setProvider: (p: MdmProviderType) => void;
  isRealtimeConnected: boolean;
  lastSyncAt: string;
  isRefreshingFleet: boolean;
  refreshFleet: () => Promise<void>;
  reconnectAllDevices: () => Promise<string>;
  reconnectSingleDevice: (device: FleetDeviceItem) => Promise<string>;
  toggleClassroomLock: (lock: boolean, pin?: string) => Promise<boolean>;
  isClassroomLocked: boolean;
  classroomPin: string;
  setClassroomPinState: (pin: string) => void;
  commandHistory: SessionCommandRecord[];
  recordCommand: (entry: Omit<SessionCommandRecord, 'id' | 'timestamp'>) => void;
  tabs: WorkspaceTabItem[];
  activeTabId: string;
  openTab: (tab: WorkspaceTabItem) => void;
  closeTab: (tabId: string) => void;
  activateTab: (tabId: string) => void;
  isInspectorOpen: boolean;
  toggleInspector: () => void;
  setInspectorOpen: (open: boolean) => void;
  selectedDevice: FleetDeviceItem | null;
  setSelectedDevice: (device: FleetDeviceItem | null) => void;
  selectedClassroom: ClassroomInspectorModel | null;
  setSelectedClassroom: (cls: ClassroomInspectorModel | null) => void;
  toolbarConfig: ToolbarRegistration | null;
  setToolbarConfig: (config: ToolbarRegistration | null) => void;
  toastNotice: string | null;
  showToast: (msg: string) => void;
  onOpenOnboarding: () => void;
  onSwitchToTeacher: () => void;
  onLogout: () => void;
  globalSearchQuery: string;
  setGlobalSearchQuery: (q: string) => void;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

export function WorkspaceProvider({
  provider,
  setProvider,
  onOpenOnboarding,
  onSwitchToTeacher,
  onLogout,
  children,
}: {
  provider: MdmProviderType;
  setProvider: (p: MdmProviderType) => void;
  onOpenOnboarding: () => void;
  onSwitchToTeacher: () => void;
  onLogout: () => void;
  children: React.ReactNode;
}): React.ReactElement {
  const location = useLocation();
  const navigate = useNavigate();

  const [devices, setDevices] = useState<FleetDeviceItem[]>([]);
  const [apps, setApps] = useState<FleetAppItem[]>([]);
  const [activeKioskApp, setActiveKioskApp] = useState<FleetAppItem | null>(null);
  const [apiHealth, setApiHealth] = useState<ApiHealthModel | null>(null);
  const [isRefreshingFleet, setIsRefreshingFleet] = useState(false);
  const [lastSyncAt, setLastSyncAt] = useState<string>(() =>
    new Date().toLocaleTimeString('vi-VN', { hour12: false }),
  );
  const [isClassroomLocked, setIsClassroomLocked] = useState(false);
  const [classroomPin, setClassroomPin] = useState(
    () => localStorage.getItem('classroom_unlock_pin') || '',
  );
  const [commandHistory, setCommandHistory] = useState<SessionCommandRecord[]>([]);
  const [toastNotice, setToastNotice] = useState<string | null>(null);
  const [globalSearchQuery, setGlobalSearchQuery] = useState('');

  const [tabs, setTabs] = useState<WorkspaceTabItem[]>([
    { id: 'overview', label: 'Tổng quan', icon: 'dashboard', path: '/', closable: false },
    { id: 'devices', label: 'Tất cả Thiết bị', icon: 'tablet_android', path: '/devices' },
    { id: 'classes', label: 'Quản lý Lớp học', icon: 'meeting_room', path: '/classes' },
    { id: 'audit-logs', label: 'Lịch sử Lệnh & Nhật ký', icon: 'history', path: '/audit-logs' },
  ]);
  const [activeTabId, setActiveTabId] = useState<string>('overview');

  const [isInspectorOpen, setInspectorOpen] = useState<boolean>(true);
  const [selectedDevice, setSelectedDevice] = useState<FleetDeviceItem | null>(null);
  const [selectedClassroom, setSelectedClassroom] = useState<ClassroomInspectorModel | null>(null);
  const [toolbarConfig, setToolbarConfig] = useState<ToolbarRegistration | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastNotice(msg);
    setTimeout(() => {
      setToastNotice((prev) => (prev === msg ? null : prev));
    }, 4500);
  }, []);

  const recordCommand = useCallback((entry: Omit<SessionCommandRecord, 'id' | 'timestamp'>) => {
    const record: SessionCommandRecord = {
      ...entry,
      id: `cmd-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: new Date().toLocaleTimeString('vi-VN', { hour12: false }),
    };
    setCommandHistory((prev) => [record, ...prev].slice(0, 40));
  }, []);

  const { isRealtimeConnected } = useClassroomRealtime<FleetDeviceItem>({
    classCode: 'ALL',
    onSnapshot: useCallback((liveDevices: FleetDeviceItem[], _summary, updatedAt: string) => {
      setDevices(liveDevices);
      setLastSyncAt(
        new Date(updatedAt || Date.now()).toLocaleTimeString('vi-VN', { hour12: false }),
      );
      setSelectedDevice((prev) => {
        if (!prev) return liveDevices[0] ?? null;
        return liveDevices.find((d) => d.id === prev.id) ?? liveDevices[0] ?? null;
      });
    }, []),
  });

  const refreshFleet = useCallback(async () => {
    setIsRefreshingFleet(true);
    const t0 = performance.now();
    try {
      const [devRes, healthRes, appsRes, kioskRes, pinRes] = await Promise.allSettled([
        fetch(`${API_BASE_URL}/devices/classroom-status`),
        fetch(`${API_BASE_URL}/health`),
        fetch(`${API_BASE_URL}/applications`),
        fetch(`${API_BASE_URL}/applications/kiosk`),
        fetch(`${API_BASE_URL}/devices/classroom-pin`),
      ]);
      const apiMs = Math.round(performance.now() - t0);

      if (devRes.status === 'fulfilled' && devRes.value.ok) {
        const json = await devRes.value.json();
        if (Array.isArray(json.data)) {
          setDevices(json.data);
          setSelectedDevice((prev) => {
            if (!prev) return json.data[0] ?? null;
            return json.data.find((d: FleetDeviceItem) => d.id === prev.id) ?? json.data[0] ?? null;
          });
        }
      }

      if (healthRes.status === 'fulfilled' && healthRes.value.ok) {
        const hJson = await healthRes.value.json();
        if (hJson.data) {
          setApiHealth({
            service: hJson.data.service,
            status: hJson.data.status,
            mode: hJson.data.mode || MDM_PROVIDER_TYPES.CLASSROOM_DPC,
            latencyMs: apiMs,
            database: hJson.data.database ?? null,
          });
        }
      }

      if (appsRes.status === 'fulfilled' && appsRes.value.ok) {
        const aJson = await appsRes.value.json();
        if (Array.isArray(aJson.data)) setApps(aJson.data);
      }

      if (kioskRes.status === 'fulfilled' && kioskRes.value.ok) {
        const kJson = await kioskRes.value.json();
        setActiveKioskApp(kJson.data?.activeKioskApp ?? null);
      }

      if (pinRes.status === 'fulfilled' && pinRes.value.ok) {
        const pJson = await pinRes.value.json();
        if (typeof pJson.data?.pinCode === 'string') {
          setClassroomPin(pJson.data.pinCode);
          localStorage.setItem('classroom_unlock_pin', pJson.data.pinCode);
        }
      }

      setLastSyncAt(new Date().toLocaleTimeString('vi-VN', { hour12: false }));
    } catch {
      // Ignore transient network errors
    } finally {
      setIsRefreshingFleet(false);
    }
  }, []);

  useEffect(() => {
    void refreshFleet();
    const timer = setInterval(() => void refreshFleet(), 15000);
    return () => clearInterval(timer);
  }, [refreshFleet]);

  // Sync active tab with current route path & prevent duplicate tabs
  useEffect(() => {
    const meta = ROUTE_TO_TAB_META[location.pathname];
    if (!meta) return;
    setTabs((prev) => {
      if (prev.some((t) => t.id === meta.id)) {
        return prev;
      }
      return [...prev, { id: meta.id, label: meta.label, icon: meta.icon, path: meta.path }];
    });
    setActiveTabId(meta.id);
  }, [location.pathname]);

  const openTab = useCallback(
    (tab: WorkspaceTabItem) => {
      setTabs((prev) => {
        if (prev.some((t) => t.id === tab.id)) return prev;
        return [...prev, tab];
      });
      setActiveTabId(tab.id);
      if (location.pathname !== tab.path) {
        navigate(tab.path);
      }
    },
    [location.pathname, navigate],
  );

  const activateTab = useCallback(
    (tabId: string) => {
      const target = tabs.find((t) => t.id === tabId);
      if (!target) return;
      setActiveTabId(tabId);
      if (location.pathname !== target.path) {
        navigate(target.path);
      }
    },
    [tabs, location.pathname, navigate],
  );

  const closeTab = useCallback(
    (tabId: string) => {
      setTabs((prev) => {
        if (prev.length <= 1) return prev;
        const idx = prev.findIndex((t) => t.id === tabId);
        if (idx === -1) return prev;
        const nextTabs = prev.filter((t) => t.id !== tabId);
        if (activeTabId === tabId) {
          const fallback = nextTabs[Math.max(0, idx - 1)] ?? nextTabs[0];
          if (fallback) {
            setActiveTabId(fallback.id);
            navigate(fallback.path);
          }
        }
        return nextTabs;
      });
    },
    [activeTabId, navigate],
  );

  const reconnectAllDevices = useCallback(async (): Promise<string> => {
    try {
      const res = await fetch(`${API_BASE_URL}/devices/reconnect-all`, { method: 'POST' });
      const json = await res.json();
      const msg = json.data?.message || 'Đã quét lại toàn bộ thiết bị lớp học.';
      recordCommand({
        commandType: 'RECONNECT_ALL',
        target: `${devices.length} thiết bị`,
        status: res.ok ? 'SUCCESS' : 'FAILED',
        detail: msg,
      });
      await refreshFleet();
      showToast(msg);
      return msg;
    } catch {
      const errMsg = 'Lỗi kết nối máy chủ khi quét thiết bị.';
      recordCommand({
        commandType: 'RECONNECT_ALL',
        target: 'Toàn hệ thống',
        status: 'FAILED',
        detail: errMsg,
      });
      showToast(errMsg);
      return errMsg;
    }
  }, [devices.length, recordCommand, refreshFleet, showToast]);

  const reconnectSingleDevice = useCallback(
    async (device: FleetDeviceItem): Promise<string> => {
      try {
        const res = await fetch(`${API_BASE_URL}/devices/reconnect`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            deviceId: device.id,
            target: device.macAddress || device.ipAddress,
          }),
        });
        const json = await res.json();
        const connected = Boolean(json.data?.connected);
        const msg = json.data?.message || `Đã kiểm tra kết nối tới ${device.name}`;
        recordCommand({
          commandType: 'RECONNECT_DEVICE',
          target: device.name,
          status: connected ? 'SUCCESS' : 'FAILED',
          detail: msg,
        });
        await refreshFleet();
        showToast(msg);
        return msg;
      } catch {
        const errMsg = `Không thể Reconnect tới ${device.name}`;
        recordCommand({
          commandType: 'RECONNECT_DEVICE',
          target: device.name,
          status: 'FAILED',
          detail: errMsg,
        });
        showToast(errMsg);
        return errMsg;
      }
    },
    [recordCommand, refreshFleet, showToast],
  );

  const toggleClassroomLock = useCallback(
    async (lock: boolean, pin?: string): Promise<boolean> => {
      const pinCode = (pin ?? classroomPin).trim();
      if (!lock && pinCode) {
        await fetch(`${API_BASE_URL}/devices/classroom-pin`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ pinCode }),
        }).catch(() => undefined);
      }
      try {
        const res = await fetch(`${API_BASE_URL}/devices/classroom-lock`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ locked: lock, pinCode: pinCode || undefined }),
        });
        const ok = res.ok;
        setIsClassroomLocked(lock);
        recordCommand({
          commandType: lock ? 'LOCK_SCREEN' : 'UNLOCK_SCREEN',
          target: selectedDevice?.name || 'Toàn bộ Tablet ADB',
          status: ok ? 'SUCCESS' : 'FAILED',
          detail: lock ? 'Khóa màn hình lớp học qua ADB' : 'Mở khóa màn hình lớp học qua ADB',
        });
        showToast(lock ? 'Đã gửi lệnh khóa màn hình qua ADB.' : 'Đã gửi lệnh mở khóa màn hình qua ADB.');
        return ok;
      } catch {
        recordCommand({
          commandType: lock ? 'LOCK_SCREEN' : 'UNLOCK_SCREEN',
          target: 'Toàn bộ Tablet ADB',
          status: 'FAILED',
          detail: 'Không kết nối được tới API điều khiển ADB.',
        });
        showToast('Không thể thực thi lệnh khóa/mở khóa.');
        return false;
      }
    },
    [classroomPin, recordCommand, selectedDevice?.name, showToast],
  );

  const value = useMemo<WorkspaceContextValue>(
    () => ({
      devices,
      apps,
      activeKioskApp,
      apiHealth,
      provider,
      setProvider,
      isRealtimeConnected,
      lastSyncAt,
      isRefreshingFleet,
      refreshFleet,
      reconnectAllDevices,
      reconnectSingleDevice,
      toggleClassroomLock,
      isClassroomLocked,
      classroomPin,
      setClassroomPinState: setClassroomPin,
      commandHistory,
      recordCommand,
      tabs,
      activeTabId,
      openTab,
      closeTab,
      activateTab,
      isInspectorOpen,
      toggleInspector: () => setInspectorOpen((prev) => !prev),
      setInspectorOpen,
      selectedDevice,
      setSelectedDevice,
      selectedClassroom,
      setSelectedClassroom,
      toolbarConfig,
      setToolbarConfig,
      toastNotice,
      showToast,
      onOpenOnboarding,
      onSwitchToTeacher,
      onLogout,
      globalSearchQuery,
      setGlobalSearchQuery,
    }),
    [
      devices,
      apps,
      activeKioskApp,
      apiHealth,
      provider,
      setProvider,
      isRealtimeConnected,
      lastSyncAt,
      isRefreshingFleet,
      refreshFleet,
      reconnectAllDevices,
      reconnectSingleDevice,
      toggleClassroomLock,
      isClassroomLocked,
      classroomPin,
      commandHistory,
      recordCommand,
      tabs,
      activeTabId,
      openTab,
      closeTab,
      activateTab,
      isInspectorOpen,
      selectedDevice,
      selectedClassroom,
      toolbarConfig,
      toastNotice,
      showToast,
      onOpenOnboarding,
      onSwitchToTeacher,
      onLogout,
      globalSearchQuery,
    ],
  );

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}

export function useWorkspace(): WorkspaceContextValue {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) {
    throw new Error('useWorkspace must be used within WorkspaceProvider');
  }
  return ctx;
}
