import React, { useState, useEffect, useCallback } from 'react';
import {
  Lock,
  Unlock,
  Pin,
  Shield,
  CheckCircle2,
  Clock,
  Battery,
  BatteryWarning,
  Send,
  X,
  Square,
  Tablet,
  CheckSquare,
  MinusCircle,
  Radio,
  Layers,
  RefreshCw,
  Smartphone,
  Check,
  Pencil,
  Wifi,
  Search,
  ChevronLeft,
  ChevronRight,
  QrCode,
  KeyRound,
  Eye,
  EyeOff,
  LayoutDashboard,
  Globe,
  MessageSquare,
} from 'lucide-react';
import { cn } from '@school-mdm/ui';
import { API_BASE_URL } from '../config/api';
import { AppDeviceIcon } from '../components/AppDeviceIcon';
import { ClassroomCountdownTimer } from '../components/ClassroomCountdownTimer';
import { ChromeBrowsingManager } from '../components/ChromeBrowsingManager';
import { DeviceQrPairingModal } from '../components/DeviceQrPairingModal';
import { useClassroomRealtime } from '../hooks/useClassroomRealtime';
import { MaterialIcon } from '../components/ui';

const PAGE_SIZE = 10;

type TeacherNavId = 'dashboard' | 'classrooms' | 'notifications' | 'account';
type TeacherTabId = 'overview' | 'devices' | 'apps' | 'timer' | 'web' | 'broadcast';

const TEACHER_CLASSROOMS = [
  { code: '6A1', label: 'Lớp 6A1 — Phòng 104', subject: 'Toán & Tư duy Logic', block: 'Nhà A' },
  { code: '6A2', label: 'Lớp 6A2 — Phòng 105', subject: 'Khoa học Tự nhiên', block: 'Nhà A' },
  { code: '7A1', label: 'Lớp 7A1 — Phòng 301', subject: 'Tin học & AI', block: 'Nhà B' },
  { code: '8A1', label: 'Lớp 8A1 — Phòng 305', subject: 'Tiếng Anh Giao tiếp', block: 'Nhà C' },
];

const TEACHER_MENU_ITEMS: Array<{
  id: TeacherTabId;
  label: string;
  title: string;
  subtitle: string;
}> = [
  {
    id: 'overview',
    label: 'Điều khiển nhanh',
    title: 'Bảng điều khiển Tiết học',
    subtitle: 'Quản lý tiết học, mã PIN mở máy lớp và các lệnh điều khiển tức thời qua MAC Wi-Fi',
  },
  {
    id: 'devices',
    label: 'Thiết bị lớp học',
    title: 'Quản lý Máy tính bảng Lớp học',
    subtitle: 'Theo dõi kết nối thời gian thực, Reconnect, quét QR ghép nối và điều khiển từng máy',
  },
  {
    id: 'apps',
    label: 'Ghim ứng dụng',
    title: 'Ghim & Cấp phép Ứng dụng (Kiosk)',
    subtitle: 'Chọn ứng dụng ghim lên màn hình tablet trong tiết học hoặc trả về chế độ tự do',
  },
  {
    id: 'timer',
    label: 'Đồng hồ đếm giờ',
    title: 'Đồng hồ Đếm giờ Nổi trên Tablet',
    subtitle: 'Hiển thị đồng hồ đếm ngược trực tiếp trên tablet và tự động khóa khi hết giờ',
  },
  {
    id: 'web',
    label: 'Trình duyệt & Web',
    title: 'Kiểm soát Trình duyệt Chrome & Web',
    subtitle: 'Khóa tab mới, cấu hình trang web được phép truy cập và phát bài giảng trực tuyến',
  },
  {
    id: 'broadcast',
    label: 'Nhắc nhở lớp',
    title: 'Gửi Nhắc nhở & Thông điệp Cả lớp',
    subtitle: 'Phát thông báo hiển thị trực tiếp lên màn hình toàn bộ máy tính bảng trong lớp',
  },
];

const QUICK_BROADCAST_TEMPLATES = [
  'Các em tạm dừng thao tác và chú ý nhìn lên bảng!',
  'Còn 5 phút nữa sẽ hết giờ làm bài. Các em kiểm tra lại bài!',
  'Đã đến giờ nộp bài. Các em hoàn tất và gửi bài ngay.',
  'Giữ trật tự và tập trung hoàn thành bài tập cá nhân.',
];

export interface ClassroomAppItem {
  id: string;
  packageName: string;
  name: string;
  category: string;
  versionName?: string;
  versionCode?: number;
  isApproved: boolean;
  description: string | null;
}

export interface ClassroomDeviceRecord {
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
  activeApp?: string;
  isLocked?: boolean;
  adbConnected?: boolean;
  isScreenAwake?: boolean | null;
  isActive?: boolean;
}

interface TeacherClassroomViewProps {
  onOpenAdminLogin: () => void;
  onOpenOnboarding: () => void;
}

export function TeacherClassroomView({
  onOpenAdminLogin,
  onOpenOnboarding,
}: TeacherClassroomViewProps): React.ReactElement {
  const [teacherNav, setTeacherNav] = useState<TeacherNavId>(() => {
    const saved = localStorage.getItem('teacher_portal_nav') as TeacherNavId | null;
    return saved && ['dashboard', 'classrooms', 'notifications', 'account'].includes(saved)
      ? saved
      : 'dashboard';
  });
  const [selectedClass, setSelectedClass] = useState('6A1');
  const [activeTab, setActiveTab] = useState<TeacherTabId>(() => {
    const saved = localStorage.getItem('teacher_portal_active_tab') as TeacherTabId | null;
    return saved && ['overview', 'devices', 'apps', 'timer', 'web', 'broadcast'].includes(saved)
      ? saved
      : 'overview';
  });
  const [isSessionActive, setIsSessionActive] = useState(false);
  const [devices, setDevices] = useState<ClassroomDeviceRecord[]>([]);
  const [fleetDevices, setFleetDevices] = useState<ClassroomDeviceRecord[]>([]);
  const [apps, setApps] = useState<ClassroomAppItem[]>([]);
  const [activeKioskApp, setActiveKioskApp] = useState<ClassroomAppItem | null>(null);
  const [isAllLocked, setIsAllLocked] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [broadcastMessage, setBroadcastMessage] = useState('');
  const [showBroadcastModal, setShowBroadcastModal] = useState(false);
  const [broadcastHistory, setBroadcastHistory] = useState<
    Array<{ id: string; text: string; sentAt: string }>
  >([]);

  const handleSelectNav = (nav: TeacherNavId) => {
    setTeacherNav(nav);
    localStorage.setItem('teacher_portal_nav', nav);
  };

  const handleSelectTab = (tab: TeacherTabId) => {
    setActiveTab(tab);
    localStorage.setItem('teacher_portal_active_tab', tab);
  };

  // Pagination & filtering for concise Kiosk app pinning (max 10 rows/items)
  const [appSearch, setAppSearch] = useState('');
  const [appFilterMode, setAppFilterMode] = useState<'ALL' | 'APPROVED'>('ALL');
  const [appPage, setAppPage] = useState(1);

  // Pagination for controlled devices list (max 10 items)
  const [devicePage, setDevicePage] = useState(1);

  // Modal: Select existing tablets from the school system
  const [showDeviceSelectorModal, setShowDeviceSelectorModal] = useState(false);
  const [showQrPairingModal, setShowQrPairingModal] = useState(false);
  const [allSchoolDevices, setAllSchoolDevices] = useState<ClassroomDeviceRecord[]>([]);
  const [selectedDeviceIds, setSelectedDeviceIds] = useState<Set<string>>(new Set());
  const [isLoadingSchoolDevices, setIsLoadingSchoolDevices] = useState(false);
  const [isSavingDeviceSelection, setIsSavingDeviceSelection] = useState(false);
  const [selectorPage, setSelectorPage] = useState(1);

  // Classroom Unlock PIN states
  const [classroomPin, setClassroomPin] = useState<string>(
    () => localStorage.getItem('classroom_unlock_pin') || '',
  );
  const [showPinText, setShowPinText] = useState(false);
  const [isSavingPin, setIsSavingPin] = useState(false);
  const [unlockModal, setUnlockModal] = useState<{
    isOpen: boolean;
    targetDevice?: ClassroomDeviceRecord | null;
  }>({ isOpen: false });
  const [unlockPinInput, setUnlockPinInput] = useState<string>('');
  const [rememberPin, setRememberPin] = useState<boolean>(true);
  const [isUnlocking, setIsUnlocking] = useState(false);

  useEffect(() => {
    fetch(`${API_BASE_URL}/devices/classroom-pin`)
      .then((r) => r.json())
      .then((res) => {
        if (res.data?.pinCode) {
          setClassroomPin(res.data.pinCode);
          localStorage.setItem('classroom_unlock_pin', res.data.pinCode);
        }
      })
      .catch(() => {});
  }, []);

  const handleSaveClassroomPin = async (newPin: string) => {
    const clean = newPin.trim().replace(/[^0-9]/g, '');
    setClassroomPin(clean);
    localStorage.setItem('classroom_unlock_pin', clean);
    setIsSavingPin(true);
    try {
      await fetch(`${API_BASE_URL}/devices/classroom-pin`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pinCode: clean }),
      });
      showToast(clean ? `Đã lưu mã PIN mở máy lớp: ${clean}` : 'Đã xóa mã PIN mở máy.');
    } catch {
      showToast('Lỗi khi lưu mã PIN lên máy chủ.');
    } finally {
      setIsSavingPin(false);
    }
  };

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((current) => (current === msg ? null : current));
    }, 4500);
  };

  // Poll devices assigned to the current class AND school fleet for dashboard cards
  const fetchClassroomDevices = useCallback(async () => {
    try {
      const [clsRes, allRes] = await Promise.all([
        fetch(`${API_BASE_URL}/devices/classroom-status?classCode=${selectedClass}`),
        fetch(`${API_BASE_URL}/devices/classroom-status`),
      ]);
      if (clsRes.ok) {
        const json = await clsRes.json();
        if (json.data && Array.isArray(json.data)) {
          setDevices(json.data);
        }
      }
      if (allRes.ok) {
        const jsonAll = await allRes.json();
        if (jsonAll.data && Array.isArray(jsonAll.data)) {
          setFleetDevices(jsonAll.data);
        }
      }
    } catch {
      // Backend temporarily unreachable
    }
  }, [selectedClass]);

  useEffect(() => {
    fetchClassroomDevices();
    const timer = setInterval(fetchClassroomDevices, 15000);
    return () => clearInterval(timer);
  }, [fetchClassroomDevices]);

  const { isRealtimeConnected } = useClassroomRealtime<ClassroomDeviceRecord>({
    classCode: selectedClass,
    onSnapshot: useCallback((liveDevices) => {
      setDevices(liveDevices);
    }, []),
  });

  useClassroomRealtime<ClassroomDeviceRecord>({
    classCode: 'ALL',
    onSnapshot: useCallback((allLive) => {
      setFleetDevices(allLive);
    }, []),
  });

  // Poll applications and kiosk status from server
  const fetchClassroomApps = useCallback(async () => {
    try {
      const [appsRes, kioskRes] = await Promise.all([
        fetch(`${API_BASE_URL}/applications`),
        fetch(`${API_BASE_URL}/applications/kiosk`),
      ]);
      if (appsRes.ok) {
        const json = await appsRes.json();
        if (json.data && Array.isArray(json.data)) {
          setApps(json.data);
        }
      }
      if (kioskRes.ok) {
        const json = await kioskRes.json();
        setActiveKioskApp(json.data?.activeKioskApp ?? null);
      }
    } catch {
      // Backend temporarily unreachable
    }
  }, []);

  useEffect(() => {
    fetchClassroomApps();
    const timer = setInterval(fetchClassroomApps, 4000);
    return () => clearInterval(timer);
  }, [fetchClassroomApps]);

  // Open the tablet selector modal: load all school tablets and pre-check those already in this class
  const handleOpenDeviceSelector = async () => {
    setIsLoadingSchoolDevices(true);
    setShowDeviceSelectorModal(true);
    setSelectorPage(1);
    try {
      const res = await fetch(`${API_BASE_URL}/devices/classroom-status`);
      if (res.ok) {
        const json = await res.json();
        const list: ClassroomDeviceRecord[] = json.data || [];
        setAllSchoolDevices(list);

        const currentIds = new Set(
          list.filter((d) => d.classCode === selectedClass).map((d) => d.id),
        );
        setSelectedDeviceIds(currentIds);
      }
    } catch {
      showToast('Không thể tải danh sách thiết bị trường học. Vui lòng thử lại.');
    } finally {
      setIsLoadingSchoolDevices(false);
    }
  };

  const handleToggleDeviceSelection = (id: string) => {
    setSelectedDeviceIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const handleSelectAllDevices = () => {
    if (selectedDeviceIds.size === allSchoolDevices.length) {
      setSelectedDeviceIds(new Set());
    } else {
      setSelectedDeviceIds(new Set(allSchoolDevices.map((d) => d.id)));
    }
  };

  const handleSaveDeviceSelection = async () => {
    setIsSavingDeviceSelection(true);
    try {
      const toAssign = Array.from(selectedDeviceIds);
      const previouslyAssigned = allSchoolDevices
        .filter((d) => d.classCode === selectedClass)
        .map((d) => d.id);
      const toUnassign = previouslyAssigned.filter((id) => !selectedDeviceIds.has(id));

      if (toAssign.length > 0) {
        await fetch(`${API_BASE_URL}/devices/batch-assign`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            deviceIds: toAssign,
            classCode: selectedClass,
          }),
        });
      }

      if (toUnassign.length > 0) {
        await fetch(`${API_BASE_URL}/devices/batch-assign`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            deviceIds: toUnassign,
            classCode: 'KHO',
          }),
        });
      }

      showToast(`Đã đưa ${toAssign.length} máy tính bảng vào lớp ${selectedClass}.`);
      setShowDeviceSelectorModal(false);
      await fetchClassroomDevices();
    } catch {
      showToast('Có lỗi xảy ra khi cập nhật danh sách máy.');
    } finally {
      setIsSavingDeviceSelection(false);
    }
  };

  const handleRemoveDeviceFromClass = async (id: string, name: string) => {
    try {
      const res = await fetch(`${API_BASE_URL}/devices/batch-assign`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          deviceIds: [id],
          classCode: 'KHO',
        }),
      });
      if (res.ok) {
        showToast(`Đã đưa máy "${name}" về kho thiết bị dùng chung.`);
        await fetchClassroomDevices();
      }
    } catch {
      showToast('Không thể gỡ thiết bị. Vui lòng thử lại.');
    }
  };

  // Edit connected device information modal
  const [editingDevice, setEditingDevice] = useState<ClassroomDeviceRecord | null>(null);
  const [editName, setEditName] = useState('');
  const [editClassCode, setEditClassCode] = useState('6A1');
  const [editIpAddress, setEditIpAddress] = useState('');
  const [editMacAddress, setEditMacAddress] = useState('');
  const [editModel, setEditModel] = useState('');
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const [reconnectingId, setReconnectingId] = useState<string | null>(null);
  const [isReconnectingAll, setIsReconnectingAll] = useState(false);

  const handleReconnectDevice = async (device: ClassroomDeviceRecord) => {
    setReconnectingId(device.id);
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
      await fetchClassroomDevices();
      showToast(
        json.data?.message ||
          `✓ Đã Reconnect & kiểm tra tín hiệu thành công với ${device.name}!`,
      );
    } catch {
      showToast(`Không thể Reconnect với ${device.name}.`);
    } finally {
      setReconnectingId(null);
    }
  };

  const handleReconnectAllDevices = async () => {
    setIsReconnectingAll(true);
    try {
      const res = await fetch(`${API_BASE_URL}/devices/reconnect-all`, {
        method: 'POST',
      });
      const json = await res.json();
      await fetchClassroomDevices();
      showToast(
        json.data?.message ||
          '✓ Đã Reconnect & làm mới kết nối toàn bộ máy tính bảng trong lớp!',
      );
    } catch {
      showToast('Không thể Reconnect toàn bộ thiết bị.');
    } finally {
      setIsReconnectingAll(false);
    }
  };

  const handleOpenEditDevice = (device: ClassroomDeviceRecord) => {
    setEditingDevice(device);
    setEditName(device.name || '');
    setEditClassCode(device.classCode || selectedClass);
    setEditIpAddress(device.ipAddress || '');
    setEditMacAddress(device.macAddress || device.androidId || device.serialNumber || '');
    setEditModel(device.model || 'Teclast P30 (P30_ROW)');
  };

  const handleSaveEditDevice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingDevice || !editName.trim()) return;
    setIsSavingEdit(true);
    try {
      const res = await fetch(`${API_BASE_URL}/devices/pre-register/${editingDevice.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: editName.trim(),
          classCode: editClassCode,
          ipAddress: editIpAddress.trim() || undefined,
          macAddress: editMacAddress.trim() || undefined,
          androidId: editMacAddress.trim() || undefined,
          serialNumber: editMacAddress.trim() || undefined,
          model: editModel.trim() || 'Teclast P30 (P30_ROW)',
        }),
      });
      if (res.ok) {
        setEditingDevice(null);
        await fetchClassroomDevices();
        showToast(`Đã cập nhật thông tin thiết bị "${editName.trim()}" thành công!`);
      }
    } catch {
      showToast('Không thể cập nhật thông tin thiết bị.');
    } finally {
      setIsSavingEdit(false);
    }
  };

  // Lock entire classroom (real hardware sleep + watchdog lock)
  const handleLockAll = async () => {
    setIsAllLocked(true);
    try {
      await fetch(`${API_BASE_URL}/devices/classroom-lock`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ locked: true }),
      });
      showToast('Đã phát lệnh KHÓA & TẮT MÀN HÌNH toàn bộ máy tính bảng qua MAC Wi-Fi.');
    } catch {
      showToast('Lỗi khi gửi lệnh khóa màn hình.');
    }
  };

  // Lock single tablet
  const handleLockSingle = async (device: ClassroomDeviceRecord) => {
    try {
      const targetId = device.serialNumber || device.ipAddress || device.id;
      await fetch(`${API_BASE_URL}/devices/classroom-lock`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ locked: true, targetDeviceId: targetId }),
      });
      showToast(`Đã khóa màn hình thiết bị [${device.name || device.id}].`);
    } catch {
      showToast('Lỗi khi gửi lệnh khóa thiết bị.');
    }
  };

  // Execute unlock with PIN for whole class or target device
  const handleExecuteUnlock = async (
    pinToSend: string,
    targetDevice?: ClassroomDeviceRecord | null,
  ) => {
    setIsUnlocking(true);
    setIsAllLocked(false);
    try {
      const cleanPin = pinToSend.trim().replace(/[^0-9]/g, '');
      const targetId = targetDevice
        ? targetDevice.serialNumber || targetDevice.ipAddress || targetDevice.id
        : undefined;

      const res = await fetch(`${API_BASE_URL}/devices/classroom-lock`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          locked: false,
          pinCode: cleanPin,
          targetDeviceId: targetId,
        }),
      });

      if (res.ok) {
        if (cleanPin && rememberPin) {
          setClassroomPin(cleanPin);
          localStorage.setItem('classroom_unlock_pin', cleanPin);
          void fetch(`${API_BASE_URL}/devices/classroom-pin`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ pinCode: cleanPin }),
          });
        }
        if (cleanPin) {
          showToast(
            targetDevice
              ? `Đang bật sáng và tự động nhập mã PIN mở khóa cho [${targetDevice.name}].`
              : `Đang bật sáng và tự động nhập mã PIN mở khóa cho toàn bộ lớp học!`,
          );
        } else {
          showToast(
            targetDevice
              ? `Đã bật sáng màn hình cho [${targetDevice.name}].`
              : 'Đã mở sáng màn hình toàn bộ máy tính bảng.',
          );
        }
      }
    } catch {
      showToast('Lỗi khi gửi lệnh mở khóa.');
    } finally {
      setIsUnlocking(false);
      setUnlockModal({ isOpen: false });
    }
  };

  // Apply or remove Kiosk mode for any app (teacher can freely pin/unpin any app on the tablet)
  const handleApplyKiosk = async (targetApp: ClassroomAppItem | null) => {
    try {
      const res = await fetch(`${API_BASE_URL}/applications/kiosk`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ appId: targetApp ? targetApp.id : null }),
      });
      if (res.ok) {
        const json = await res.json();
        const updated = (json.data?.activeKioskApp as ClassroomAppItem) ?? null;
        setActiveKioskApp(updated);
        setIsAllLocked(false);
        await fetchClassroomApps();
        if (targetApp) {
          showToast(`Đã ghim ứng dụng [${targetApp.name}] lên màn hình máy tính bảng!`);
        } else {
          showToast('Đã bỏ ghim ứng dụng. Máy tính bảng trở về chế độ sử dụng tự do.');
        }
      }
    } catch {
      showToast('Lỗi khi gửi lệnh ghim ứng dụng.');
    }
  };

  const dispatchBroadcastText = async (rawText: string) => {
    const msg = rawText.trim();
    if (!msg) return;
    try {
      await fetch(`${API_BASE_URL}/devices/classroom-broadcast`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: msg }),
      });
      setBroadcastHistory((prev) => [
        {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          text: msg,
          sentAt: new Date().toLocaleTimeString('vi-VN'),
        },
        ...prev,
      ]);
      showToast(`Đã gửi thông báo hiển thị trực tiếp lên màn hình tablet: "${msg}"`);
    } catch {
      showToast('Lỗi khi gửi thông báo.');
    }
  };

  const handleSendBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!broadcastMessage.trim()) return;
    await dispatchBroadcastText(broadcastMessage);
    setBroadcastMessage('');
    setShowBroadcastModal(false);
  };

  const onlineDevices = devices.filter((d) => d.status === 'ONLINE');
  const disconnectedDevices = devices.filter((d) => d.status !== 'ONLINE');
  const activeDevices = devices.filter((d) => d.isActive);

  // Filter & paginate apps for concise Kiosk pinning (max 10 rows/items per page)
  const filteredApps = apps.filter((app) => {
    const matchesSearch =
      app.name.toLowerCase().includes(appSearch.toLowerCase()) ||
      app.packageName.toLowerCase().includes(appSearch.toLowerCase());
    const matchesMode = appFilterMode === 'ALL' ? true : app.isApproved;
    return matchesSearch && matchesMode;
  });

  const totalAppPages = Math.max(1, Math.ceil(filteredApps.length / PAGE_SIZE));
  const safeAppPage = Math.min(appPage, totalAppPages);
  const paginatedApps = filteredApps.slice(
    (safeAppPage - 1) * PAGE_SIZE,
    safeAppPage * PAGE_SIZE,
  );

  // Paginate controlled devices (max 10 rows per page)
  const totalDevicePages = Math.max(1, Math.ceil(devices.length / PAGE_SIZE));
  const safeDevicePage = Math.min(devicePage, totalDevicePages);
  const paginatedDevices = devices.slice(
    (safeDevicePage - 1) * PAGE_SIZE,
    safeDevicePage * PAGE_SIZE,
  );

  // Paginate device selector modal list (max 10 rows per page)
  const totalSelectorPages = Math.max(1, Math.ceil(allSchoolDevices.length / PAGE_SIZE));
  const safeSelectorPage = Math.min(selectorPage, totalSelectorPages);
  const paginatedSelectorDevices = allSchoolDevices.slice(
    (safeSelectorPage - 1) * PAGE_SIZE,
    safeSelectorPage * PAGE_SIZE,
  );

  const lowBatteryDevices = devices.filter(
    (d) => typeof d.batteryLevel === 'number' && d.batteryLevel > 0 && d.batteryLevel < 20,
  );
  const unreadNotifCount = lowBatteryDevices.length + broadcastHistory.length;
  const activeClassMeta =
    TEACHER_CLASSROOMS.find((c) => c.code === selectedClass) ?? TEACHER_CLASSROOMS[0];

  const getTabIcon = (id: TeacherTabId) => {
    switch (id) {
      case 'overview':
        return LayoutDashboard;
      case 'devices':
        return Tablet;
      case 'apps':
        return Smartphone;
      case 'timer':
        return Clock;
      case 'web':
        return Globe;
      case 'broadcast':
        return Send;
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-teacher-bg text-teacher-on-surface font-teacher-body theme-teacher">
      {/* Simple Stitch Teacher Top Navigation Bar (h-16) */}
      <header className="h-16 bg-teacher-surface border-b border-teacher-outline-variant px-6 flex items-center justify-between shrink-0 sticky top-0 z-30">
        <div className="flex items-center gap-8 min-w-0">
          <div className="flex items-center gap-2.5 shrink-0">
            <span className="inline-flex items-center justify-center w-9 h-9 rounded-md bg-teacher-primary text-teacher-on-primary p-1 shadow-xs">
              <img
                src="/favicon.ico"
                alt="School MDM"
                className="w-6 h-6 object-contain rounded-sm bg-white/95"
              />
            </span>
            <div className="flex flex-col leading-tight">
              <span className="font-teacher-display font-semibold text-[16px] text-teacher-on-surface">
                School MDM Giáo viên
              </span>
              <span className="text-[12px] text-teacher-on-surface-variant">
                Trợ lý Lớp học
              </span>
            </div>
          </div>

          <nav aria-label="Điều hướng Giáo viên" className="hidden md:flex items-center gap-1 h-16">
            <button
              type="button"
              onClick={() => handleSelectNav('dashboard')}
              className={cn(
                'h-full px-3.5 border-b-2 text-[13px] font-medium whitespace-nowrap transition-colors inline-flex items-center',
                teacherNav === 'dashboard'
                  ? 'border-teacher-primary text-teacher-primary font-semibold'
                  : 'border-transparent text-teacher-on-surface-variant hover:text-teacher-on-surface',
              )}
            >
              Bảng điều khiển
            </button>
            <button
              type="button"
              onClick={() => handleSelectNav('classrooms')}
              className={cn(
                'h-full px-3.5 border-b-2 text-[13px] font-medium whitespace-nowrap transition-colors inline-flex items-center',
                teacherNav === 'classrooms'
                  ? 'border-teacher-primary text-teacher-primary font-semibold'
                  : 'border-transparent text-teacher-on-surface-variant hover:text-teacher-on-surface',
              )}
            >
              Lớp học của tôi
            </button>
            <button
              type="button"
              onClick={() => handleSelectNav('notifications')}
              className={cn(
                'h-full px-3.5 border-b-2 text-[13px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors',
                teacherNav === 'notifications'
                  ? 'border-teacher-primary text-teacher-primary font-semibold'
                  : 'border-transparent text-teacher-on-surface-variant hover:text-teacher-on-surface',
              )}
            >
              <span>Thông báo</span>
              <span className="px-1.5 py-0.5 rounded-full bg-teacher-secondary-container text-teacher-on-secondary-container text-[11px] font-semibold tabular-nums">
                {unreadNotifCount}
              </span>
            </button>
            <button
              type="button"
              onClick={() => handleSelectNav('account')}
              className={cn(
                'h-full px-3.5 border-b-2 text-[13px] font-medium whitespace-nowrap transition-colors inline-flex items-center',
                teacherNav === 'account'
                  ? 'border-teacher-primary text-teacher-primary font-semibold'
                  : 'border-transparent text-teacher-on-surface-variant hover:text-teacher-on-surface',
              )}
            >
              Tài khoản
            </button>
          </nav>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <span
            className={cn(
              'hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border',
              isRealtimeConnected
                ? 'bg-success-container text-on-success-container border-success/20'
                : 'bg-warning-container text-on-warning-container border-warning/20',
            )}
          >
            <span
              className={cn(
                'w-2 h-2 rounded-full',
                isRealtimeConnected ? 'bg-success animate-pulse' : 'bg-warning',
              )}
            />
            {isRealtimeConnected ? 'Realtime' : 'Đang đồng bộ...'}
          </span>

          <button
            type="button"
            onClick={onOpenAdminLogin}
            className="px-3 py-1.5 rounded border border-teacher-outline-variant bg-teacher-surface-low hover:bg-teacher-surface-container text-teacher-on-surface text-[12px] font-semibold inline-flex items-center gap-1.5 transition"
            title="Đăng nhập Cổng Quản trị viên (Cần mật khẩu)"
          >
            <Shield className="w-3.5 h-3.5 text-teacher-primary" />
            <span>Cổng Quản trị</span>
          </button>

          <button
            type="button"
            onClick={() => handleSelectNav('account')}
            className="hidden lg:flex items-center gap-2 px-3 py-1 rounded-full bg-teacher-surface-low border border-teacher-outline-variant hover:bg-teacher-surface-container transition"
          >
            <span className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-teacher-secondary text-teacher-on-secondary text-[11px] font-semibold">
              GV
            </span>
            <div className="flex flex-col leading-tight text-left">
              <span className="text-[12px] font-semibold text-teacher-on-surface">
                Giáo viên Lớp {selectedClass}
              </span>
              <span className="text-[11px] text-teacher-on-surface-variant">
                {activeClassMeta.subject}
              </span>
            </div>
          </button>
        </div>
      </header>

      {/* Centered Teacher Workspace (max-w-[1200px]) */}
      <main className="flex-1 w-full max-w-[1200px] mx-auto p-6 flex flex-col gap-6">
        {/* Notification Toast */}
        {toastMessage && (
          <div className="p-3.5 rounded-md bg-teacher-surface border border-teacher-primary/40 text-[13px] text-teacher-on-surface flex items-center justify-between shadow-sm">
            <div className="flex items-center gap-2 font-medium">
              <CheckCircle2 className="w-4 h-4 text-teacher-primary shrink-0" />
              <span>{toastMessage}</span>
            </div>
            <button
              type="button"
              onClick={() => setToastMessage(null)}
              className="text-teacher-on-surface-variant hover:text-teacher-on-surface p-1 rounded"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* VIEW 1: TEACHER DASHBOARD (Stitch teacher_dashboard) */}
        {teacherNav === 'dashboard' && (
          <>
            {/* Welcome & Live Session Banner */}
            <section className="bg-teacher-surface border border-teacher-outline-variant rounded-md p-6 flex flex-wrap items-center justify-between gap-6 shadow-[0_2px_8px_rgba(0,104,96,0.05)]">
              <div className="flex flex-col gap-1">
                <span className="text-[11px] font-semibold text-teacher-primary uppercase tracking-wider">
                  Năm học 2026–2027
                </span>
                <h1 className="font-teacher-display text-[24px] leading-8 font-semibold text-teacher-on-surface">
                  Chào thầy/cô — Phụ trách Lớp {selectedClass}
                </h1>
                <p className="text-[14px] text-teacher-on-surface-variant">
                  Hiện có{' '}
                  <strong className="text-teacher-primary">
                    {onlineDevices.length} / {devices.length}
                  </strong>{' '}
                  máy tính bảng học sinh Lớp {selectedClass} đang sẵn sàng cho tiết học (tổng{' '}
                  {fleetDevices.filter((d) => d.status === 'ONLINE').length}/{fleetDevices.length}{' '}
                  máy toàn trường).
                </p>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    handleSelectNav('classrooms');
                    handleSelectTab('overview');
                  }}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded bg-teacher-primary text-teacher-on-primary hover:bg-teacher-primary-container text-[13px] font-semibold transition-colors shadow-xs"
                >
                  <MaterialIcon name="play_circle" size={18} />
                  <span>Mở Phiên học Lớp {selectedClass}</span>
                </button>
              </div>
            </section>

            {/* Assigned Classrooms Grid */}
            <section aria-label="Lớp học được phân công" className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <h2 className="font-teacher-display text-[18px] font-medium text-teacher-on-surface">
                  Lớp học của tôi
                </h2>
                <span className="text-[13px] text-teacher-on-surface-variant">
                  Hiển thị {TEACHER_CLASSROOMS.length} lớp học trong hệ thống
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5 items-stretch">
                {TEACHER_CLASSROOMS.map((cls) => {
                  const clsFleet = fleetDevices.filter((d) => d.classCode === cls.code);
                  const clsOnline = clsFleet.filter((d) => d.status === 'ONLINE').length;
                  const clsLowBat = clsFleet.filter(
                    (d) => typeof d.batteryLevel === 'number' && d.batteryLevel < 20,
                  ).length;
                  const isCurrentLive = selectedClass === cls.code && (isSessionActive || clsOnline > 0);

                  return (
                    <article
                      key={cls.code}
                      className="bg-teacher-surface border border-teacher-outline-variant rounded-md p-6 flex flex-col justify-between gap-4 shadow-[0_2px_8px_rgba(0,104,96,0.04)]"
                    >
                      <div className="flex flex-col gap-3">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex flex-col">
                            <h3 className="text-[16px] font-semibold text-teacher-on-surface">
                              {cls.label}
                            </h3>
                            <span className="text-[13px] text-teacher-on-surface-variant">
                              {cls.subject} · {cls.block}
                            </span>
                          </div>
                          {isCurrentLive ? (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-success-container text-on-success-container text-[12px] font-medium">
                              <span className="w-2 h-2 rounded-full bg-success" />
                              Đang hoạt động
                            </span>
                          ) : (
                            <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-teacher-surface-container text-teacher-on-surface-variant text-[12px] font-medium">
                              {clsOnline > 0 ? 'Có máy online' : 'Chưa mở tiết'}
                            </span>
                          )}
                        </div>

                        <div className="grid grid-cols-2 gap-4 pt-3 border-t border-teacher-outline-variant">
                          <div className="flex flex-col">
                            <span className="text-[12px] text-teacher-on-surface-variant">
                              Tablet sẵn sàng
                            </span>
                            <span
                              className={cn(
                                'text-[16px] font-semibold tabular-nums',
                                clsOnline > 0 ? 'text-success' : 'text-teacher-on-surface',
                              )}
                            >
                              {clsOnline} / {clsFleet.length} Trực tuyến
                            </span>
                          </div>
                          <div className="flex flex-col">
                            <span className="text-[12px] text-teacher-on-surface-variant">
                              {clsLowBat > 0 ? 'Cảnh báo pin' : 'Ứng dụng Kiosk'}
                            </span>
                            <span
                              className={cn(
                                'text-[14px] font-medium truncate',
                                clsLowBat > 0 ? 'text-warning' : 'text-teacher-on-surface',
                              )}
                            >
                              {clsLowBat > 0
                                ? `${clsLowBat} máy pin yếu`
                                : activeKioskApp?.name || 'Cho phép đa ứng dụng'}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center justify-between pt-3 border-t border-teacher-outline-variant">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedClass(cls.code);
                            setDevicePage(1);
                            handleSelectNav('classrooms');
                            handleSelectTab('devices');
                          }}
                          className="text-teacher-primary hover:underline text-[13px] font-medium"
                        >
                          Xem Lớp &amp; Thiết bị
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedClass(cls.code);
                            setDevicePage(1);
                            setIsSessionActive(true);
                            handleSelectNav('classrooms');
                            handleSelectTab('overview');
                          }}
                          className={cn(
                            'px-4 py-1.5 rounded text-[13px] font-medium transition',
                            selectedClass === cls.code
                              ? 'border border-teacher-outline-variant bg-teacher-surface-low hover:bg-teacher-surface-container text-teacher-on-surface'
                              : 'bg-teacher-primary text-teacher-on-primary hover:bg-teacher-primary-container',
                          )}
                        >
                          {selectedClass === cls.code ? 'Điều khiển tiết học' : 'Bắt đầu tiết học'}
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>

            {/* Notifications & Teacher Account Split (8 / 4) */}
            <section className="grid grid-cols-12 gap-6">
              <div className="col-span-12 lg:col-span-8 bg-teacher-surface border border-teacher-outline-variant rounded-md p-6 flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <h2 className="font-teacher-display text-[18px] font-medium text-teacher-on-surface">
                    Thông báo Lớp học
                  </h2>
                  <button
                    type="button"
                    onClick={() => handleSelectNav('notifications')}
                    className="text-[12px] font-medium text-teacher-primary hover:underline"
                  >
                    Gửi thông báo mới ({unreadNotifCount})
                  </button>
                </div>

                <div className="divide-y divide-teacher-outline-variant">
                  {lowBatteryDevices.map((d) => (
                    <div
                      key={d.id}
                      className="py-2.5 flex items-start justify-between gap-4"
                    >
                      <div className="flex items-start gap-2.5">
                        <MaterialIcon
                          name="battery_alert"
                          size={18}
                          className="text-warning mt-0.5"
                        />
                        <div className="flex flex-col">
                          <span className="text-[14px] font-semibold text-teacher-on-surface">
                            Lớp {selectedClass} · Thiết bị pin dưới 20%
                          </span>
                          <span className="text-[13px] text-teacher-on-surface-variant">
                            {d.name} ({d.ipAddress || d.macAddress || d.id}) còn {d.batteryLevel}%.
                            Vui lòng cắm sạc sau tiết học.
                          </span>
                        </div>
                      </div>
                      <span className="font-mono text-[12px] text-teacher-on-surface-variant shrink-0">
                        {d.lastSeen || 'Vừa xong'}
                      </span>
                    </div>
                  ))}

                  {broadcastHistory.slice(0, 3).map((b) => (
                    <div
                      key={b.id}
                      className="py-2.5 flex items-start justify-between gap-4"
                    >
                      <div className="flex items-start gap-2.5">
                        <MaterialIcon
                          name="campaign"
                          size={18}
                          className="text-teacher-primary mt-0.5"
                        />
                        <div className="flex flex-col">
                          <span className="text-[14px] font-semibold text-teacher-on-surface">
                            Đã phát thông điệp xuống lớp {selectedClass}
                          </span>
                          <span className="text-[13px] text-teacher-on-surface-variant">
                            {b.text}
                          </span>
                        </div>
                      </div>
                      <span className="font-mono text-[12px] text-teacher-on-surface-variant shrink-0">
                        {b.sentAt}
                      </span>
                    </div>
                  ))}

                  {lowBatteryDevices.length === 0 && broadcastHistory.length === 0 && (
                    <div className="py-6 text-center text-[13px] text-teacher-on-surface-variant">
                      Tất cả thiết bị ổn định. Bấm &ldquo;Gửi thông báo mới&rdquo; để phát nhắc nhở
                      xuống màn hình Tablet học sinh.
                    </div>
                  )}
                </div>
              </div>

              <div className="col-span-12 lg:col-span-4 bg-teacher-surface border border-teacher-outline-variant rounded-md p-6 flex flex-col gap-4">
                <h2 className="font-teacher-display text-[18px] font-medium text-teacher-on-surface">
                  Tài khoản Giáo viên
                </h2>
                <dl className="flex flex-col gap-2.5 text-[13px]">
                  <div className="flex items-center justify-between">
                    <dt className="text-teacher-on-surface-variant">Vai trò</dt>
                    <dd className="px-2 py-0.5 rounded bg-teacher-secondary-container text-teacher-on-secondary-container text-[12px] font-semibold">
                      TEACHER
                    </dd>
                  </div>
                  <div className="flex items-center justify-between">
                    <dt className="text-teacher-on-surface-variant">Lớp đang chọn</dt>
                    <dd className="font-medium text-teacher-on-surface">Lớp {selectedClass}</dd>
                  </div>
                  <div className="flex items-center justify-between">
                    <dt className="text-teacher-on-surface-variant">Mã PIN lớp</dt>
                    <dd className="font-mono text-[12px] text-teacher-on-surface">
                      {classroomPin ? '••••' : 'Chưa đặt'}
                    </dd>
                  </div>
                </dl>
                <div className="mt-auto flex flex-col gap-2">
                  <button
                    type="button"
                    onClick={onOpenOnboarding}
                    className="w-full py-2 rounded border border-teacher-outline-variant bg-teacher-surface-low hover:bg-teacher-surface-container text-teacher-on-surface text-[13px] font-medium"
                  >
                    Hướng dẫn 5 Bước sử dụng
                  </button>
                  <button
                    type="button"
                    onClick={onOpenAdminLogin}
                    className="w-full py-2 rounded border border-teacher-primary/30 bg-teacher-primary/10 hover:bg-teacher-primary/20 text-teacher-primary text-[13px] font-semibold"
                  >
                    Mở Cổng Quản trị viên
                  </button>
                </div>
              </div>
            </section>
          </>
        )}

        {/* VIEW 2: CLASSROOM & LIVE SESSION (Stitch teacher_classroom_session + full tools) */}
        {teacherNav === 'classrooms' && (
          <>
            {/* Breadcrumb & Classroom Header */}
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex flex-col gap-1">
                <button
                  type="button"
                  onClick={() => handleSelectNav('dashboard')}
                  className="inline-flex items-center gap-1 text-teacher-primary hover:underline text-[12px] font-medium w-fit"
                >
                  <MaterialIcon name="arrow_back" size={15} />
                  <span>Quay lại Bảng điều khiển</span>
                </button>
                <div className="flex flex-wrap items-center gap-3">
                  <h1 className="font-teacher-display text-[24px] font-semibold text-teacher-on-surface">
                    {activeClassMeta.label}
                  </h1>
                  <span
                    className={cn(
                      'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[12px] font-medium',
                      isSessionActive
                        ? 'bg-success-container text-on-success-container'
                        : 'bg-teacher-surface-container text-teacher-on-surface-variant',
                    )}
                  >
                    <span
                      className={cn(
                        'w-2 h-2 rounded-full',
                        isSessionActive ? 'bg-success animate-pulse' : 'bg-teacher-outline',
                      )}
                    />
                    {isSessionActive ? 'Tiết học đang hoạt động' : 'Sẵn sàng mở tiết'}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <select
                  value={selectedClass}
                  onChange={(e) => {
                    setSelectedClass(e.target.value);
                    setDevicePage(1);
                  }}
                  aria-label="Chọn lớp giảng dạy"
                  className="px-3 py-2 rounded border border-teacher-outline-variant bg-teacher-surface text-[13px] font-medium text-teacher-on-surface focus:outline-none focus:ring-2 focus:ring-teacher-primary/30"
                >
                  {TEACHER_CLASSROOMS.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.label} · {c.subject}
                    </option>
                  ))}
                </select>
                <span className="text-[13px] text-teacher-on-surface-variant">
                  {onlineDevices.length} / {devices.length} tablet đang kết nối
                </span>
              </div>
            </div>

            {/* Authorized Learning Session Controls */}
            <section
              aria-label="Điều khiển Phiên học"
              className="bg-teacher-surface border border-teacher-outline-variant rounded-md p-6 flex flex-wrap items-center justify-between gap-4 shadow-[0_2px_8px_rgba(0,104,96,0.04)]"
            >
              <div className="flex flex-col gap-1">
                <span className="text-[11px] font-semibold text-teacher-primary uppercase tracking-wider">
                  Chế độ Tiết học Hiện tại
                </span>
                <h2 className="text-[16px] font-semibold text-teacher-on-surface">
                  {activeKioskApp
                    ? `Đang ghim ứng dụng: ${activeKioskApp.name}`
                    : `Đa ứng dụng được phép (${apps.filter((a) => a.isApproved).length} app)`}
                </h2>
                <p className="text-[13px] text-teacher-on-surface-variant">
                  {onlineDevices.length} tablet trực tuyến · Kiểm soát trực tiếp qua MAC Wi-Fi &amp; ADB
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleSelectTab('apps')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded border border-teacher-outline-variant bg-teacher-surface-low hover:bg-teacher-surface-container text-teacher-on-surface text-[13px] font-medium"
                >
                  <MaterialIcon name="apps" size={17} />
                  <span>Đổi App bài học</span>
                </button>
                <button
                  type="button"
                  onClick={handleLockAll}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded border border-teacher-outline-variant bg-teacher-surface-low hover:bg-teacher-surface-container text-teacher-on-surface text-[13px] font-medium"
                >
                  <MaterialIcon name="pause_circle" size={17} className="text-warning" />
                  <span>Khóa màn hình</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setUnlockPinInput(classroomPin);
                    setUnlockModal({ isOpen: true, targetDevice: null });
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded border border-teacher-outline-variant bg-teacher-surface-low hover:bg-teacher-surface-container text-teacher-on-surface text-[13px] font-medium"
                >
                  <MaterialIcon name="lock_open" size={17} className="text-success" />
                  <span>Mở khóa</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsSessionActive(!isSessionActive);
                    showToast(
                      isSessionActive
                        ? 'Đã kết thúc tiết học. Thiết bị được trả về trạng thái tự do.'
                        : 'Đã bắt đầu tiết học mới. Áp dụng quyền kiểm soát qua MAC Wi-Fi.',
                    );
                  }}
                  className={cn(
                    'inline-flex items-center gap-1.5 px-3.5 py-2 rounded text-[13px] font-semibold transition',
                    isSessionActive
                      ? 'bg-teacher-error text-teacher-on-error hover:bg-teacher-error-container hover:text-teacher-on-error-container'
                      : 'bg-teacher-primary text-teacher-on-primary hover:bg-teacher-primary-container',
                  )}
                >
                  <MaterialIcon name={isSessionActive ? 'stop_circle' : 'play_circle'} size={17} />
                  <span>{isSessionActive ? 'Kết thúc tiết học' : 'Bắt đầu tiết học'}</span>
                </button>
              </div>
            </section>

            {/* Sub-navigation Pill Bar for all Classroom Teaching Tools */}
            <div className="flex flex-wrap items-center gap-2 bg-teacher-surface border border-teacher-outline-variant rounded-md p-2">
              {TEACHER_MENU_ITEMS.map((item) => {
                const isActive = activeTab === item.id;
                const Icon = getTabIcon(item.id);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectTab(item.id)}
                    className={cn(
                      'inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-[13px] font-medium transition',
                      isActive
                        ? 'bg-teacher-primary text-teacher-on-primary shadow-xs'
                        : 'text-teacher-on-surface-variant hover:bg-teacher-surface-low hover:text-teacher-on-surface',
                    )}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{item.label}</span>
                    {item.id === 'devices' && (
                      <span
                        className={cn(
                          'px-1.5 py-0.2 rounded-full text-[11px] tabular-nums',
                          isActive
                            ? 'bg-white/20 text-white'
                            : 'bg-teacher-secondary-container text-teacher-on-secondary-container',
                        )}
                      >
                        {onlineDevices.length}/{devices.length}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Stitch Readiness Tablet Grid inside Overview sub-tab */}
            {activeTab === 'overview' && (
              <section
                aria-label="Danh sách Tablet học sinh"
                className="bg-teacher-surface border border-teacher-outline-variant rounded-md p-6 flex flex-col gap-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-teacher-outline-variant pb-3">
                  <div>
                    <h2 className="font-teacher-display text-[18px] font-medium text-teacher-on-surface">
                      Máy tính bảng Lớp {selectedClass} ({devices.length})
                    </h2>
                    <p className="text-[12px] text-teacher-on-surface-variant">
                      Trạng thái kết nối thời gian thực qua Wi-Fi
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleReconnectAllDevices}
                      disabled={isReconnectingAll}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-teacher-outline-variant bg-teacher-surface-low hover:bg-teacher-surface-container text-teacher-on-surface text-[12px] font-medium"
                    >
                      <RefreshCw
                        className={cn('w-3.5 h-3.5 text-teacher-primary', isReconnectingAll && 'animate-spin')}
                      />
                      <span>{isReconnectingAll ? 'Đang quét...' : 'Quét lại kết nối'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowQrPairingModal(true)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-teacher-primary text-teacher-on-primary hover:bg-teacher-primary-container text-[12px] font-medium"
                    >
                      <QrCode className="w-3.5 h-3.5" />
                      <span>Ghép nối QR</span>
                    </button>
                  </div>
                </div>

                {devices.length === 0 ? (
                  <div className="py-8 text-center text-[13px] text-teacher-on-surface-variant">
                    Chưa có máy tính bảng nào trong Lớp {selectedClass}. Bấm &ldquo;Ghép nối QR&rdquo;
                    hoặc chuyển sang tab Thiết bị lớp học để chọn từ kho máy.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
                    {devices.map((dev) => {
                      const isOnline = dev.status === 'ONLINE';
                      const lowBat =
                        typeof dev.batteryLevel === 'number' &&
                        dev.batteryLevel > 0 &&
                        dev.batteryLevel < 20;

                      return (
                        <div
                          key={dev.id}
                          onClick={() => {
                            if (!isOnline) void handleReconnectDevice(dev);
                          }}
                          className={cn(
                            'p-4 rounded border flex flex-col gap-2 transition',
                            lowBat
                              ? 'border-warning bg-warning-container/30'
                              : 'border-teacher-outline-variant bg-teacher-surface-low hover:bg-teacher-surface-container',
                            !isOnline && 'cursor-pointer',
                          )}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[14px] font-semibold text-teacher-on-surface truncate">
                              {dev.name}
                            </span>
                            <span
                              className={cn(
                                'w-2.5 h-2.5 rounded-full shrink-0',
                                lowBat
                                  ? 'bg-warning'
                                  : isOnline
                                    ? 'bg-success'
                                    : 'bg-teacher-outline',
                              )}
                              title={isOnline ? 'Đang kết nối' : 'Ngoại tuyến'}
                            />
                          </div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-[12px] text-teacher-on-surface-variant truncate">
                              {dev.ipAddress || dev.macAddress || dev.id.slice(0, 10)}
                            </span>
                            <span
                              className={cn(
                                'font-mono text-[12px] tabular-nums shrink-0',
                                lowBat
                                  ? 'text-warning'
                                  : isOnline
                                    ? 'text-success'
                                    : 'text-teacher-on-surface-variant',
                              )}
                            >
                              {typeof dev.batteryLevel === 'number'
                                ? `${dev.batteryLevel}%`
                                : isOnline
                                  ? 'Online'
                                  : 'Offline'}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            )}

            {/* Integrated Functional Sub-Tabs (preserving all existing features!) */}
            <div className="space-y-6">
          {/* TAB: DEVICES */}
          {activeTab === 'devices' && (
            <div className="p-5 rounded-md bg-teacher-surface border border-teacher-outline-variant shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-teacher-outline-variant">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded bg-teacher-primary text-teacher-on-primary flex items-center justify-center shadow-xs shrink-0">
                <Tablet className="w-5 h-5" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base font-bold text-teacher-on-surface">
                    Máy Tính Bảng Đang Được Điều Khiển — Lớp {selectedClass}
                  </h2>
                  <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-bold flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                    Đang kết nối: {onlineDevices.length}/{devices.length}
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200 text-xs font-bold">
                    Không kết nối: {disconnectedDevices.length}
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full bg-teacher-secondary-container text-teacher-on-secondary-container text-xs font-bold">
                    Đang hoạt động: {activeDevices.length}
                  </span>
                  <span
                    className={cn(
                      'inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold border',
                      isRealtimeConnected
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : 'bg-amber-50 text-amber-700 border-amber-200',
                    )}
                    title={
                      isRealtimeConnected
                        ? 'WebSocket đang cập nhật tức thì'
                        : 'Đang kết nối lại WebSocket'
                    }
                  >
                    <span
                      className={cn(
                        'w-1.5 h-1.5 rounded-full',
                        isRealtimeConnected ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500',
                      )}
                    />
                    {isRealtimeConnected ? 'Realtime' : 'Đang đồng bộ...'}
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  Hiển thị trực tiếp các máy tính bảng đang chịu quyền kiểm soát qua MAC Wi-Fi trong tiết học (tối đa 10 dòng/trang)
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={handleReconnectAllDevices}
                disabled={isReconnectingAll}
                className="px-3.5 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-semibold transition flex items-center gap-1.5 shadow-2xs disabled:opacity-50"
              >
                <RefreshCw className={cn('w-3.5 h-3.5 text-emerald-600', isReconnectingAll && 'animate-spin')} />
                <span>{isReconnectingAll ? 'Đang Reconnect...' : 'Reconnect Tất Cả'}</span>
              </button>
              <button
                onClick={() => setShowQrPairingModal(true)}
                className="px-3.5 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-xs font-semibold transition flex items-center gap-1.5 shadow-2xs"
              >
                <QrCode className="w-3.5 h-3.5 text-indigo-600" />
                <span>Quét mã QR ghép nối</span>
              </button>
              <button
                onClick={handleOpenDeviceSelector}
                className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition flex items-center gap-1.5 shadow-xs"
              >
                <Layers className="w-3.5 h-3.5" />
                <span>Chọn máy vào lớp ({devices.length})</span>
              </button>
            </div>
          </div>

          {devices.length === 0 ? (
            <div className="p-8 rounded-xl border border-dashed border-slate-300 bg-slate-50/60 flex flex-col items-center justify-center text-center space-y-3">
              <Tablet className="w-8 h-8 text-indigo-500" />
              <div className="space-y-1 max-w-md">
                <h4 className="text-sm font-bold text-slate-900">
                  Lớp {selectedClass} chưa có máy tính bảng nào được gán
                </h4>
                <p className="text-xs text-slate-500">
                  Quét mã QR bằng camera máy tính bảng để ghép nối tức thì hoặc chọn từ danh sách đã có.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 justify-center">
                <button
                  onClick={() => setShowQrPairingModal(true)}
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition flex items-center gap-1.5 shadow-xs"
                >
                  <QrCode className="w-4 h-4" />
                  <span>Quét mã QR để ghép nối máy mới</span>
                </button>
                <button
                  onClick={handleOpenDeviceSelector}
                  className="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition flex items-center gap-1.5 shadow-xs"
                >
                  <Layers className="w-4 h-4" />
                  <span>Chọn máy tính bảng vào lớp</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="overflow-x-auto border border-slate-200 rounded-xl bg-white">
                <table className="w-full min-w-[1100px] text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 text-slate-600 border-b border-slate-200 uppercase tracking-wider text-[11px]">
                      <th className="py-2.5 px-3.5 font-semibold whitespace-nowrap">Tên Thiết bị &amp; Lớp</th>
                      <th className="py-2.5 px-3.5 font-semibold whitespace-nowrap">MAC Wi-Fi &amp; Địa chỉ IP</th>
                      <th className="py-2.5 px-3.5 font-semibold whitespace-nowrap">Trạng thái Kiểm soát</th>
                      <th className="py-2.5 px-3.5 font-semibold whitespace-nowrap">Pin</th>
                      <th className="py-2.5 px-3.5 font-semibold whitespace-nowrap">Chế độ trên màn hình</th>
                      <th className="py-2.5 px-3.5 font-semibold text-right whitespace-nowrap">Thao tác nhanh</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {paginatedDevices.map((device) => {
                      const isOnline = device.status === 'ONLINE';
                      const macDisplay =
                        device.macAddress || device.androidId || device.serialNumber || '00:08:22:64:6D:79';
                      const ipDisplay = device.ipAddress || '192.168.1.28';

                      return (
                        <tr
                          key={device.id}
                          className={cn(
                            'transition-colors',
                            isOnline ? 'bg-emerald-50/20 hover:bg-emerald-50/40' : 'hover:bg-slate-50',
                          )}
                        >
                          <td className="py-3 px-3.5 whitespace-nowrap">
                            <div className="flex items-center gap-2.5">
                              <div
                                className={cn(
                                  'w-8 h-8 rounded-lg flex items-center justify-center font-bold text-xs shrink-0',
                                  isOnline
                                    ? 'bg-emerald-600 text-white'
                                    : 'bg-slate-200 text-slate-700',
                                )}
                              >
                                <Tablet className="w-4 h-4" />
                              </div>
                              <div>
                                <div className="flex items-center gap-1.5 whitespace-nowrap">
                                  <span className="font-bold text-slate-900 text-xs">
                                    {device.name}
                                  </span>
                                  <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px] font-bold whitespace-nowrap">
                                    Lớp {device.classCode}
                                  </span>
                                </div>
                                <p className="text-[11px] text-slate-500 mt-0.5 whitespace-nowrap">
                                  {device.model || 'Teclast P30 (P30_ROW)'}
                                </p>
                              </div>
                            </div>
                          </td>

                          <td className="py-3 px-3.5 font-mono whitespace-nowrap">
                            <div className="flex items-center gap-1.5 font-bold text-slate-900 whitespace-nowrap">
                              <Wifi className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                              <span>MAC: {macDisplay}</span>
                            </div>
                            <div className="text-[11px] text-slate-500 mt-0.5 whitespace-nowrap">
                              IP LAN: <strong className="text-slate-700">{ipDisplay}</strong>
                            </div>
                          </td>

                          <td className="py-3 px-3.5 whitespace-nowrap">
                            {device.isActive ? (
                              <div className="space-y-0.5">
                                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300 whitespace-nowrap">
                                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 animate-pulse shrink-0" />
                                  Đang hoạt động
                                </span>
                                <p className="text-[10px] text-slate-500 pl-1 whitespace-nowrap">{device.lastSeen}</p>
                              </div>
                            ) : isOnline ? (
                              <div className="space-y-0.5">
                                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-sky-50 text-sky-700 border border-sky-200 whitespace-nowrap">
                                  <span className="w-1.5 h-1.5 rounded-full bg-sky-500 shrink-0" />
                                  Đang kết nối (Wi-Fi)
                                </span>
                                <p className="text-[10px] text-slate-500 pl-1 whitespace-nowrap">{device.lastSeen}</p>
                              </div>
                            ) : device.status === 'PENDING_DETECTION' ? (
                              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-700 border border-amber-200 whitespace-nowrap">
                                <Radio className="w-3 h-3 text-amber-500 animate-pulse shrink-0" />
                                Chờ bật nguồn
                              </span>
                            ) : (
                              <div className="space-y-0.5">
                                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-rose-50 text-rose-700 border border-rose-200 whitespace-nowrap">
                                  <span className="w-1.5 h-1.5 rounded-full bg-rose-500 shrink-0" />
                                  Không kết nối
                                </span>
                                <p className="text-[10px] text-slate-400 pl-1 whitespace-nowrap">{device.lastSeen}</p>
                              </div>
                            )}
                          </td>

                          <td className="py-3 px-3.5 whitespace-nowrap">
                            {device.batteryLevel !== null && device.batteryLevel !== undefined ? (
                              <div className="flex items-center gap-1 font-bold tabular-nums text-slate-800 whitespace-nowrap">
                                {device.batteryLevel < 30 ? (
                                  <BatteryWarning className="w-4 h-4 text-amber-500" />
                                ) : (
                                  <Battery className="w-4 h-4 text-emerald-600" />
                                )}
                                <span>{device.batteryLevel}%</span>
                              </div>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>

                          <td className="py-3 px-3.5 whitespace-nowrap">
                            {isAllLocked ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-100 text-rose-800 font-bold text-[11px] whitespace-nowrap">
                                <Lock className="w-3 h-3" /> Đang khóa màn hình
                              </span>
                            ) : activeKioskApp ? (
                              <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-indigo-50 border border-indigo-200 text-indigo-800 font-bold text-[11px] whitespace-nowrap">
                                <AppDeviceIcon
                                  packageName={activeKioskApp.packageName}
                                  name={activeKioskApp.name}
                                  size="xs"
                                />
                                <span>Ghim: {activeKioskApp.name}</span>
                              </div>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-800 font-semibold text-[11px] whitespace-nowrap">
                                <Check className="w-3 h-3" /> Mở tự do ({apps.filter((a) => a.isApproved).length} app)
                              </span>
                            )}
                          </td>

                          <td className="py-3 px-3.5 text-right whitespace-nowrap">
                            <div className="inline-flex items-center justify-end gap-1.5 whitespace-nowrap">
                              <button
                                onClick={() => handleReconnectDevice(device)}
                                disabled={reconnectingId === device.id}
                                title="Reconnect khi mở lại máy hoặc kiểm tra tín hiệu kết nối"
                                className="px-2 py-1 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200 font-semibold transition inline-flex items-center gap-1 disabled:opacity-50 whitespace-nowrap"
                              >
                                <RefreshCw className={cn('w-3 h-3', reconnectingId === device.id && 'animate-spin')} />
                                <span>{reconnectingId === device.id ? 'Đang kết nối...' : 'Reconnect'}</span>
                              </button>
                              <button
                                onClick={() => handleLockSingle(device)}
                                title="Khóa màn hình thiết bị này"
                                className="px-2 py-1 rounded-lg bg-rose-50 text-rose-700 hover:bg-rose-100 border border-rose-200 font-semibold transition inline-flex items-center gap-1 whitespace-nowrap"
                              >
                                <Lock className="w-3 h-3" />
                                <span>Khóa</span>
                              </button>
                              <button
                                onClick={() => {
                                  setUnlockPinInput(classroomPin);
                                  setUnlockModal({ isOpen: true, targetDevice: device });
                                }}
                                title="Mở sáng màn hình thiết bị này với mã PIN"
                                className="px-2 py-1 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200 font-semibold transition inline-flex items-center gap-1 whitespace-nowrap"
                              >
                                <Unlock className="w-3 h-3" />
                                <span>Mở</span>
                              </button>
                              <button
                                onClick={() => handleOpenEditDevice(device)}
                                title="Đổi tên thiết bị & sửa thông tin kết nối"
                                className="px-2 py-1 rounded-lg bg-indigo-50 text-indigo-700 hover:bg-indigo-100 border border-indigo-200 font-semibold transition inline-flex items-center gap-1 whitespace-nowrap"
                              >
                                <Pencil className="w-3 h-3" />
                                <span>Edit</span>
                              </button>
                              <button
                                onClick={() => handleRemoveDeviceFromClass(device.id, device.name)}
                                title="Đưa về kho dùng chung"
                                className="p-1 rounded-lg text-slate-400 hover:text-amber-600 hover:bg-amber-50 transition"
                              >
                                <MinusCircle className="w-4 h-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Pagination for Controlled Devices (Max 10 rows) */}
              {devices.length > PAGE_SIZE && (
                <div className="flex items-center justify-between text-xs text-slate-600 pt-1">
                  <span>
                    Hiển thị {(safeDevicePage - 1) * PAGE_SIZE + 1}–
                    {Math.min(safeDevicePage * PAGE_SIZE, devices.length)} trên tổng số{' '}
                    <strong>{devices.length}</strong> máy tính bảng (Tối đa 10 dòng/trang)
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      disabled={safeDevicePage <= 1}
                      onClick={() => setDevicePage((p) => Math.max(1, p - 1))}
                      className="px-2.5 py-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-40 flex items-center gap-1 font-semibold"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" /> Trước
                    </button>
                    <span className="px-2 font-semibold">
                      Trang {safeDevicePage}/{totalDevicePages}
                    </span>
                    <button
                      disabled={safeDevicePage >= totalDevicePages}
                      onClick={() => setDevicePage((p) => Math.min(totalDevicePages, p + 1))}
                      className="px-2.5 py-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-40 flex items-center gap-1 font-semibold"
                    >
                      Sau <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
            </div>
          )}

          {/* TAB: OVERVIEW (Điều khiển nhanh) */}
          {activeTab === 'overview' && (
            <div className="space-y-6">
              {/* 4 Real-time KPI Stat Cards */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-2xs space-y-1">
                  <span className="text-xs font-medium text-slate-500">Tổng thiết bị lớp {selectedClass}</span>
                  <div className="text-2xl font-bold tabular-nums text-slate-900">{devices.length}</div>
                </div>
                <div className="p-4 rounded-xl bg-emerald-50/70 border border-emerald-200 shadow-2xs space-y-1">
                  <span className="text-xs font-semibold text-emerald-800">Đang kết nối (Wi-Fi)</span>
                  <div className="text-2xl font-bold tabular-nums text-emerald-700">{onlineDevices.length}</div>
                </div>
                <div className="p-4 rounded-xl bg-rose-50/70 border border-rose-200 shadow-2xs space-y-1">
                  <span className="text-xs font-semibold text-rose-800">Không kết nối</span>
                  <div className="text-2xl font-bold tabular-nums text-rose-700">{disconnectedDevices.length}</div>
                </div>
                <div className="p-4 rounded-xl bg-indigo-50/70 border border-indigo-200 shadow-2xs space-y-1">
                  <span className="text-xs font-semibold text-indigo-800">Đang hoạt động (ADB)</span>
                  <div className="text-2xl font-bold tabular-nums text-indigo-700">{activeDevices.length}</div>
                </div>
              </div>

              {/* Classroom Live Control Dashboard */}
              <div className="p-6 rounded-2xl bg-white border border-slate-200 shadow-xs space-y-6">
                {/* Status Row */}
                <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-slate-100">
                  <div>
                    <div className="flex items-center gap-2.5">
                      <h3 className="text-lg font-bold text-slate-900 tracking-tight">
                        Điều khiển Phòng học {selectedClass}
                      </h3>
                      {isSessionActive ? (
                        <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-semibold flex items-center gap-1.5">
                          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                          Tiết học đang diễn ra
                        </span>
                      ) : (
                        <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-600 text-xs font-medium">
                          Chưa bắt đầu tiết học
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 mt-1 flex items-center gap-2">
                      <Clock className="w-3.5 h-3.5 text-slate-400" />
                      <span>Tiết học trực tiếp • Kiểm soát đồng bộ qua MAC Wi-Fi &amp; ADB</span>
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={handleReconnectAllDevices}
                    disabled={isReconnectingAll}
                    className="px-3.5 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-semibold transition flex items-center gap-1.5 shadow-2xs disabled:opacity-50"
                  >
                    <RefreshCw className={cn('w-3.5 h-3.5 text-emerald-600', isReconnectingAll && 'animate-spin')} />
                    <span>{isReconnectingAll ? 'Đang quét...' : 'Reconnect & Quét lại Lớp'}</span>
                  </button>
                </div>

                {/* Quick Teaching Actions (1-Click Actions) */}
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2.5">
                    <p className="text-xs font-semibold text-slate-700 uppercase tracking-wider">
                      Lệnh điều khiển tức thời qua MAC Wi-Fi
                    </p>
                    <div className="flex items-center gap-2 bg-emerald-50/90 border border-emerald-200 rounded-xl px-3 py-1.5 text-xs shadow-2xs">
                      <KeyRound className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                      <span className="font-semibold text-emerald-950">Mã PIN mở máy lớp:</span>
                      <div className="flex items-center gap-1">
                        <input
                          type={showPinText ? 'text' : 'password'}
                          inputMode="numeric"
                          maxLength={8}
                          placeholder="Chưa cài PIN"
                          value={classroomPin}
                          onChange={(e) => {
                            const v = e.target.value.replace(/[^0-9]/g, '');
                            setClassroomPin(v);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              void handleSaveClassroomPin(classroomPin);
                            }
                          }}
                          onBlur={() => handleSaveClassroomPin(classroomPin)}
                          className="w-20 px-2 py-0.5 bg-white border border-emerald-300 rounded text-center font-mono font-bold tracking-widest text-slate-800 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500 shadow-2xs"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPinText(!showPinText)}
                          className="p-1 text-emerald-700 hover:text-emerald-900 rounded"
                          title={showPinText ? 'Ẩn mã PIN' : 'Hiện mã PIN'}
                        >
                          {showPinText ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSaveClassroomPin(classroomPin)}
                          disabled={isSavingPin}
                          className="px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-[11px] transition shadow-2xs"
                        >
                          {isSavingPin ? 'Đang lưu...' : 'Lưu PIN'}
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    {/* Lock All */}
                    <button
                      onClick={handleLockAll}
                      className={cn(
                        'p-3.5 rounded-xl border text-left transition flex items-center justify-between group shadow-xs',
                        isAllLocked
                          ? 'bg-rose-50 border-rose-300 text-rose-900'
                          : 'bg-white border-slate-200 hover:border-rose-400 hover:bg-rose-50/30',
                      )}
                    >
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-1.5 font-bold text-xs text-rose-700">
                          <Lock className="w-4 h-4" /> Khóa màn hình cả lớp
                        </div>
                        <p className="text-[11px] text-slate-500">Tắt màn hình yêu cầu chú ý lên bảng</p>
                      </div>
                    </button>

                    {/* Unlock All */}
                    <button
                      onClick={() => {
                        setUnlockPinInput(classroomPin);
                        setUnlockModal({ isOpen: true, targetDevice: null });
                      }}
                      className="p-3.5 rounded-xl border border-slate-200 bg-white hover:border-emerald-400 hover:bg-emerald-50/30 text-left transition flex items-center justify-between group shadow-xs"
                    >
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-1.5 font-bold text-xs text-emerald-700">
                          <Unlock className="w-4 h-4" /> Mở khóa cho học sinh
                        </div>
                        <p className="text-[11px] text-slate-500">
                          {classroomPin ? `Mở máy tự động với PIN [${classroomPin}]` : 'Bật sáng màn hình để làm bài'}
                        </p>
                      </div>
                    </button>

                    {/* Quick Kiosk Toggle / Status */}
                    {activeKioskApp ? (
                      <button
                        onClick={() => handleApplyKiosk(null)}
                        className="p-3.5 rounded-xl border border-indigo-300 bg-indigo-50/90 hover:bg-indigo-100 text-left transition flex items-center justify-between group shadow-xs"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <AppDeviceIcon
                            packageName={activeKioskApp.packageName}
                            name={activeKioskApp.name}
                            size="sm"
                          />
                          <div className="space-y-0.5 min-w-0">
                            <div className="flex items-center gap-1.5 font-bold text-xs text-indigo-800 truncate">
                              <Pin className="w-3.5 h-3.5 text-indigo-600 shrink-0" /> Bỏ ghim [{activeKioskApp.name}]
                            </div>
                            <p className="text-[11px] text-slate-600 truncate">Bấm để hủy ghim ứng dụng</p>
                          </div>
                        </div>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleSelectTab('apps')}
                        className="p-3.5 rounded-xl border border-slate-200 bg-slate-50 hover:border-indigo-300 hover:bg-indigo-50/40 text-left transition flex items-center justify-between shadow-xs"
                      >
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-1.5 font-bold text-xs text-slate-700">
                            <Layers className="w-4 h-4 text-emerald-600" /> Không ghim (Mở tự do)
                          </div>
                          <p className="text-[11px] text-slate-500">Mở tab Ghim ứng dụng để chọn app</p>
                        </div>
                      </button>
                    )}

                    {/* Broadcast message */}
                    <button
                      onClick={() => setShowBroadcastModal(true)}
                      className="p-3.5 rounded-xl border border-slate-200 bg-white hover:border-slate-400 hover:bg-slate-50 text-left transition flex items-center justify-between group shadow-xs"
                    >
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-1.5 font-bold text-xs text-slate-800">
                          <Send className="w-4 h-4 text-indigo-600" /> Gửi nhắc nhở cả lớp
                        </div>
                        <p className="text-[11px] text-slate-500">Hiện thông điệp lên màn hình tablet</p>
                      </div>
                    </button>
                  </div>
                </div>
              </div>

              {/* Quick Feature Navigation Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <button
                  type="button"
                  onClick={() => handleSelectTab('devices')}
                  className="p-4 rounded-xl bg-white border border-slate-200 hover:border-indigo-400 hover:bg-indigo-50/20 text-left transition space-y-1.5 shadow-2xs"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-xs text-slate-900 flex items-center gap-1.5">
                      <Tablet className="w-4 h-4 text-indigo-600" /> Thiết bị lớp học
                    </span>
                    <span className="text-[11px] font-bold text-emerald-700">
                      {onlineDevices.length}/{devices.length}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 leading-relaxed">
                    Xem danh sách tablet, Reconnect từng máy, quét QR ghép nối mới.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => handleSelectTab('apps')}
                  className="p-4 rounded-xl bg-white border border-slate-200 hover:border-indigo-400 hover:bg-indigo-50/20 text-left transition space-y-1.5 shadow-2xs"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-xs text-slate-900 flex items-center gap-1.5">
                      <Smartphone className="w-4 h-4 text-indigo-600" /> Ghim ứng dụng
                    </span>
                    <span className="text-[11px] font-bold text-indigo-700">
                      {apps.filter((a) => a.isApproved).length} app
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 leading-relaxed">
                    Khóa học sinh trong 1 ứng dụng học tập duy nhất (Kiosk).
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => handleSelectTab('timer')}
                  className="p-4 rounded-xl bg-white border border-slate-200 hover:border-indigo-400 hover:bg-indigo-50/20 text-left transition space-y-1.5 shadow-2xs"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-xs text-slate-900 flex items-center gap-1.5">
                      <Clock className="w-4 h-4 text-indigo-600" /> Đồng hồ đếm giờ
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 leading-relaxed">
                    Đặt thời gian làm bài tập nổi trên màn hình tablet &amp; tự động khóa.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => handleSelectTab('web')}
                  className="p-4 rounded-xl bg-white border border-slate-200 hover:border-indigo-400 hover:bg-indigo-50/20 text-left transition space-y-1.5 shadow-2xs"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-xs text-slate-900 flex items-center gap-1.5">
                      <Globe className="w-4 h-4 text-indigo-600" /> Trình duyệt &amp; Web
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 leading-relaxed">
                    Chặn mở tab mới, giới hạn trang web và gửi link bài học trực tuyến.
                  </p>
                </button>
              </div>
            </div>
          )}

          {/* TAB: TIMER (Always mounted so active countdown continues ticking across tab switches) */}
          <div className={activeTab === 'timer' ? 'block' : 'hidden'}>
            <ClassroomCountdownTimer
              activeKioskApp={activeKioskApp}
              onExpireLockClassroom={() => setIsAllLocked(true)}
              onToast={showToast}
            />
          </div>

          {/* TAB: WEB BROWSING */}
          {activeTab === 'web' && <ChromeBrowsingManager onToast={showToast} />}

          {/* TAB: APPS (Kiosk Pinning) */}
          {activeTab === 'apps' && (
          <div className="space-y-3 p-5 rounded-2xl bg-white border border-slate-200 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <span className="p-1.5 rounded-lg bg-indigo-100 text-indigo-700">
                  <Smartphone className="w-4 h-4" />
                </span>
                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-900">
                    Ghim / Bỏ ghim Ứng dụng trên Tablet ({filteredApps.length} App)
                  </h4>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {/* Search input */}
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={appSearch}
                    onChange={(e) => {
                      setAppSearch(e.target.value);
                      setAppPage(1);
                    }}
                    placeholder="Tìm nhanh tên app..."
                    className="pl-8 pr-3 py-1.5 rounded-xl border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
                  />
                </div>

                {/* Filter All vs Approved */}
                <div className="inline-flex rounded-xl border border-slate-300 bg-white p-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setAppFilterMode('ALL');
                      setAppPage(1);
                    }}
                    className={cn(
                      'px-2.5 py-1 rounded-lg font-semibold transition',
                      appFilterMode === 'ALL'
                        ? 'bg-indigo-600 text-white'
                        : 'text-slate-600 hover:text-slate-900',
                    )}
                  >
                    Tất cả App ({apps.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAppFilterMode('APPROVED');
                      setAppPage(1);
                    }}
                    className={cn(
                      'px-2.5 py-1 rounded-lg font-semibold transition',
                      appFilterMode === 'APPROVED'
                        ? 'bg-indigo-600 text-white'
                        : 'text-slate-600 hover:text-slate-900',
                    )}
                  >
                    Được duyệt ({apps.filter((a) => a.isApproved).length})
                  </button>
                </div>

                {activeKioskApp && (
                  <button
                    onClick={() => handleApplyKiosk(null)}
                    className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold transition flex items-center gap-1 shadow-xs"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Bỏ ghim [{activeKioskApp.name}]</span>
                  </button>
                )}
              </div>
            </div>

            {/* Compact App Grid (Max 10 items per page, NO descriptions) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-2.5 pt-1">
              {paginatedApps.map((app) => {
                const isKiosked = activeKioskApp?.id === app.id;
                return (
                  <div
                    key={app.id}
                    className={cn(
                      'p-2.5 rounded-xl border transition flex items-center justify-between gap-2.5 shadow-2xs',
                      isKiosked
                        ? 'bg-indigo-50 border-indigo-400 ring-2 ring-indigo-500/20'
                        : 'bg-white border-slate-200 hover:border-indigo-300',
                    )}
                  >
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <AppDeviceIcon
                        packageName={app.packageName}
                        name={app.name}
                        size="sm"
                      />
                      <div className="min-w-0 flex-1">
                        <h5
                          className="text-xs font-bold text-slate-900 truncate"
                          title={app.name}
                        >
                          {app.name}
                        </h5>
                        <div className="flex items-center gap-1 mt-0.5">
                          {isKiosked ? (
                            <span className="text-[10px] font-bold text-indigo-700 bg-indigo-100 px-1.5 py-0.2 rounded-full">
                              Đang ghim
                            </span>
                          ) : app.isApproved ? (
                            <span className="text-[10px] font-semibold text-emerald-700">
                              Cho phép
                            </span>
                          ) : (
                            <span className="text-[10px] font-medium text-slate-400">
                              Tạm khóa
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <button
                      onClick={() => handleApplyKiosk(isKiosked ? null : app)}
                      className={cn(
                        'px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition flex items-center gap-1 shrink-0',
                        isKiosked
                          ? 'bg-rose-100 hover:bg-rose-200 text-rose-700 border border-rose-300'
                          : 'bg-indigo-600 hover:bg-indigo-700 text-white',
                      )}
                    >
                      <Pin className="w-3 h-3" />
                      <span>{isKiosked ? 'Bỏ ghim' : 'Ghim'}</span>
                    </button>
                  </div>
                );
              })}
            </div>

            {/* Pagination Bar (Max 10 apps per page) */}
            {filteredApps.length > PAGE_SIZE && (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/80 text-xs text-slate-600">
                <span>
                  Hiển thị {(safeAppPage - 1) * PAGE_SIZE + 1}–
                  {Math.min(safeAppPage * PAGE_SIZE, filteredApps.length)} trên tổng số{' '}
                  <strong>{filteredApps.length}</strong> ứng dụng (Tối đa 10 dòng/trang)
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={safeAppPage <= 1}
                    onClick={() => setAppPage((p) => Math.max(1, p - 1))}
                    className="px-2.5 py-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-40 flex items-center gap-1 font-semibold"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" /> Trang trước
                  </button>
                  <span className="px-2 font-semibold text-slate-800">
                    Trang {safeAppPage} / {totalAppPages}
                  </span>
                  <button
                    type="button"
                    disabled={safeAppPage >= totalAppPages}
                    onClick={() => setAppPage((p) => Math.min(totalAppPages, p + 1))}
                    className="px-2.5 py-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-40 flex items-center gap-1 font-semibold"
                  >
                    Trang sau <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}
          </div>
          )}

          {/* TAB: BROADCAST (Nhắc nhở lớp) */}
          {activeTab === 'broadcast' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="p-6 rounded-2xl bg-white border border-slate-200 shadow-xs space-y-4">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
                    <Send className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      Soạn thông điệp gửi cả lớp {selectedClass}
                    </h3>
                    <p className="text-xs text-slate-500">
                      Thông báo sẽ hiện trực tiếp trên màn hình toàn bộ tablet trong lớp
                    </p>
                  </div>
                </div>

                <form onSubmit={handleSendBroadcast} className="space-y-3">
                  <textarea
                    value={broadcastMessage}
                    onChange={(e) => setBroadcastMessage(e.target.value)}
                    placeholder="Ví dụ: Còn 5 phút kết thúc bài kiểm tra. Các em chuẩn bị nộp bài..."
                    rows={4}
                    required
                    className="w-full p-3.5 rounded-xl border border-slate-300 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600/20 focus:border-indigo-600"
                  />
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      className="px-4 py-2.5 rounded-xl bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 shadow-xs flex items-center gap-1.5"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>Gửi thông báo ngay</span>
                    </button>
                  </div>
                </form>

                <div className="pt-3 border-t border-slate-100 space-y-2">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Mẫu nhắc nhở nhanh (1 chạm)
                  </p>
                  <div className="grid grid-cols-1 gap-2">
                    {QUICK_BROADCAST_TEMPLATES.map((tpl) => (
                      <button
                        key={tpl}
                        type="button"
                        onClick={() => void dispatchBroadcastText(tpl)}
                        className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-indigo-50 hover:border-indigo-300 text-left text-xs text-slate-700 transition flex items-center justify-between gap-2"
                      >
                        <span className="truncate">{tpl}</span>
                        <span className="text-[11px] font-semibold text-indigo-600 shrink-0">
                          Gửi ngay
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="p-6 rounded-2xl bg-white border border-slate-200 shadow-xs space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                    <MessageSquare className="w-4 h-4 text-indigo-600" /> Lịch sử nhắc nhở trong phiên
                  </h3>
                  <span className="text-xs font-semibold text-slate-500">
                    {broadcastHistory.length} thông báo
                  </span>
                </div>

                {broadcastHistory.length === 0 ? (
                  <div className="py-12 text-center border border-dashed border-slate-200 rounded-xl bg-slate-50/50 space-y-2">
                    <MessageSquare className="w-7 h-7 text-slate-300 mx-auto" />
                    <p className="text-xs text-slate-500">
                      Chưa có thông báo nào được gửi trong tiết học này.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2.5 max-h-96 overflow-y-auto pr-1">
                    {broadcastHistory.map((item) => (
                      <div
                        key={item.id}
                        className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 flex items-start justify-between gap-3"
                      >
                        <p className="text-xs text-slate-800 leading-relaxed">{item.text}</p>
                        <span className="text-[11px] font-mono text-slate-500 shrink-0">
                          {item.sentAt}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
            </div>
          </>
        )}

        {/* VIEW 3: NOTIFICATIONS & BROADCASTS (Stitch Teacher Companion) */}
        {teacherNav === 'notifications' && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h1 className="font-teacher-display text-[24px] font-semibold text-teacher-on-surface">
                  Thông báo &amp; Cảnh báo Lớp {selectedClass}
                </h1>
                <p className="text-[13px] text-teacher-on-surface-variant">
                  Theo dõi cảnh báo pin/kết nối thực tế và gửi nhắc nhở trực tiếp tới toàn bộ tablet trong lớp.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  handleSelectNav('classrooms');
                  handleSelectTab('devices');
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded border border-teacher-outline-variant bg-teacher-surface hover:bg-teacher-surface-low text-teacher-on-surface text-[13px] font-medium"
              >
                <MaterialIcon name="tablet_android" size={16} />
                <span>Xem thiết bị lớp</span>
              </button>
            </div>

            {/* Hardware Alerts derived strictly from live device telemetry */}
            <section className="bg-teacher-surface border border-teacher-outline-variant rounded-md p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-teacher-display text-[16px] font-medium text-teacher-on-surface flex items-center gap-2">
                  <MaterialIcon name="warning_amber" size={18} className="text-warning" />
                  <span>Cảnh báo thiết bị thời gian thực</span>
                </h2>
                <span className="text-[12px] text-teacher-on-surface-variant">
                  {devices.filter((d) => (d.batteryLevel !== null && d.batteryLevel !== undefined && d.batteryLevel <= 20) || d.status !== 'ONLINE').length} mục
                </span>
              </div>
              {(() => {
                const alertDevices = devices.filter(
                  (d) =>
                    (d.batteryLevel !== null && d.batteryLevel !== undefined && d.batteryLevel <= 20) ||
                    d.status !== 'ONLINE',
                );
                if (alertDevices.length === 0) {
                  return (
                    <div className="p-4 rounded border border-teacher-outline-variant bg-teacher-surface-low text-[13px] text-teacher-on-surface-variant flex items-center gap-2">
                      <MaterialIcon name="check_circle" size={18} className="text-success" />
                      <span>Tất cả {devices.length} máy tính bảng lớp {selectedClass} đều trực tuyến và đủ pin.</span>
                    </div>
                  );
                }
                return (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {alertDevices.map((d) => {
                      const lowBattery =
                        d.batteryLevel !== null && d.batteryLevel !== undefined && d.batteryLevel <= 20;
                      const offline = d.status !== 'ONLINE';
                      return (
                        <div
                          key={d.id}
                          className="p-3 rounded border border-teacher-outline-variant bg-teacher-surface-low flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <p className="text-[13px] font-semibold text-teacher-on-surface truncate">
                              {d.name}
                            </p>
                            <p className="text-[12px] text-teacher-on-surface-variant">
                              {offline ? 'Mất kết nối Wi-Fi' : 'Đang trực tuyến'}
                              {lowBattery ? ` · Pin yếu (${d.batteryLevel}%)` : ''}
                            </p>
                          </div>
                          <span
                            className={cn(
                              'px-2 py-0.5 rounded-full text-[11px] font-semibold shrink-0',
                              offline
                                ? 'bg-teacher-error-container text-teacher-on-error-container'
                                : 'bg-warning-container text-on-warning-container',
                            )}
                          >
                            {offline ? 'Ngoại tuyến' : 'Pin yếu'}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                );
              })()}
            </section>

            {/* Broadcast Composer & History */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="p-6 rounded-md bg-teacher-surface border border-teacher-outline-variant shadow-xs space-y-4">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded bg-teacher-primary text-teacher-on-primary flex items-center justify-center">
                    <Send className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-teacher-on-surface">
                      Gửi nhắc nhở tới lớp {selectedClass}
                    </h3>
                    <p className="text-xs text-teacher-on-surface-variant">
                      Hiển thị trực tiếp lên màn hình toàn bộ tablet trong lớp
                    </p>
                  </div>
                </div>

                <form onSubmit={handleSendBroadcast} className="space-y-3">
                  <textarea
                    value={broadcastMessage}
                    onChange={(e) => setBroadcastMessage(e.target.value)}
                    placeholder="Ví dụ: Còn 5 phút kết thúc bài kiểm tra. Các em chuẩn bị nộp bài..."
                    rows={4}
                    required
                    className="w-full p-3.5 rounded border border-teacher-outline-variant text-xs text-teacher-on-surface focus:outline-none focus:ring-2 focus:ring-teacher-primary/25 focus:border-teacher-primary"
                  />
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      className="px-4 py-2 rounded bg-teacher-primary text-teacher-on-primary text-xs font-semibold hover:bg-teacher-primary-container flex items-center gap-1.5"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>Gửi thông báo ngay</span>
                    </button>
                  </div>
                </form>

                <div className="pt-3 border-t border-teacher-outline-variant space-y-2">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-teacher-on-surface-variant">
                    Mẫu nhắc nhở nhanh (1 chạm)
                  </p>
                  <div className="grid grid-cols-1 gap-2">
                    {QUICK_BROADCAST_TEMPLATES.map((tpl) => (
                      <button
                        key={tpl}
                        type="button"
                        onClick={() => void dispatchBroadcastText(tpl)}
                        className="px-3 py-2 rounded border border-teacher-outline-variant bg-teacher-surface-low hover:bg-teacher-surface-container text-left text-xs text-teacher-on-surface transition flex items-center justify-between gap-2"
                      >
                        <span className="truncate">{tpl}</span>
                        <span className="text-[11px] font-semibold text-teacher-primary shrink-0">
                          Gửi ngay
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="p-6 rounded-md bg-teacher-surface border border-teacher-outline-variant shadow-xs space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-teacher-on-surface flex items-center gap-2">
                    <MessageSquare className="w-4 h-4 text-teacher-primary" /> Lịch sử nhắc nhở trong phiên
                  </h3>
                  <span className="text-xs font-semibold text-teacher-on-surface-variant">
                    {broadcastHistory.length} thông báo
                  </span>
                </div>

                {broadcastHistory.length === 0 ? (
                  <div className="py-12 text-center border border-dashed border-teacher-outline-variant rounded bg-teacher-surface-low space-y-2">
                    <MessageSquare className="w-7 h-7 text-teacher-outline mx-auto" />
                    <p className="text-xs text-teacher-on-surface-variant">
                      Chưa có thông báo nào được gửi trong tiết học này.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2.5 max-h-96 overflow-y-auto pr-1">
                    {broadcastHistory.map((item) => (
                      <div
                        key={item.id}
                        className="p-3 rounded border border-teacher-outline-variant bg-teacher-surface-low flex items-start justify-between gap-3"
                      >
                        <p className="text-xs text-teacher-on-surface leading-relaxed">{item.text}</p>
                        <span className="text-[11px] font-mono text-teacher-on-surface-variant shrink-0">
                          {item.sentAt}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </>
        )}

        {/* VIEW 4: ACCOUNT & SETTINGS (Stitch Teacher Companion) */}
        {teacherNav === 'account' && (
          <>
            <div>
              <h1 className="font-teacher-display text-[24px] font-semibold text-teacher-on-surface">
                Tài khoản &amp; Lớp phụ trách
              </h1>
              <p className="text-[13px] text-teacher-on-surface-variant">
                Thiết lập lớp mặc định, hướng dẫn vận hành và chuyển đổi cổng quản trị hệ thống.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <section className="bg-teacher-surface border border-teacher-outline-variant rounded-md p-6 space-y-4">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-full bg-teacher-secondary-container text-teacher-on-secondary-container flex items-center justify-center font-semibold text-[16px]">
                    GV
                  </div>
                  <div>
                    <h2 className="text-[16px] font-semibold text-teacher-on-surface">
                      Giáo viên Bộ môn
                    </h2>
                    <p className="text-[12px] text-teacher-on-surface-variant">
                      Phòng học đang chọn: Lớp {selectedClass} · {onlineDevices.length}/{devices.length} máy trực tuyến
                    </p>
                  </div>
                </div>

                <div className="pt-3 border-t border-teacher-outline-variant space-y-2">
                  <label className="block text-[12px] font-semibold text-teacher-on-surface">
                    Chọn lớp mặc định khi mở ứng dụng
                  </label>
                  <select
                    value={selectedClass}
                    onChange={(e) => {
                      setSelectedClass(e.target.value);
                      setDevicePage(1);
                      showToast(`Đã chuyển sang Lớp ${e.target.value}`);
                    }}
                    className="w-full px-3 py-2 rounded border border-teacher-outline-variant bg-teacher-surface text-[13px] text-teacher-on-surface focus:outline-none focus:ring-2 focus:ring-teacher-primary/30"
                  >
                    {TEACHER_CLASSROOMS.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.label} · {c.subject}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-center justify-between pt-2 text-[12px]">
                  <span className="text-teacher-on-surface-variant">Trạng thái Realtime Socket.IO</span>
                  <span
                    className={cn(
                      'px-2 py-0.5 rounded-full font-semibold',
                      isRealtimeConnected
                        ? 'bg-success-container text-on-success-container'
                        : 'bg-warning-container text-on-warning-container',
                    )}
                  >
                    {isRealtimeConnected ? 'Đã kết nối' : 'Đang đồng bộ...'}
                  </span>
                </div>
              </section>

              <section className="bg-teacher-surface border border-teacher-outline-variant rounded-md p-6 space-y-3">
                <h2 className="font-teacher-display text-[16px] font-medium text-teacher-on-surface">
                  Trợ giúp &amp; Chuyển cổng
                </h2>
                <p className="text-[13px] text-teacher-on-surface-variant">
                  Truy cập nhanh hướng dẫn 5 bước kiểm soát lớp học hoặc đăng nhập vào Cổng Quản trị viên.
                </p>
                <div className="flex flex-col gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={onOpenOnboarding}
                    className="w-full py-2.5 px-4 rounded border border-teacher-outline-variant bg-teacher-surface-low hover:bg-teacher-surface-container text-teacher-on-surface text-[13px] font-medium flex items-center justify-center gap-2"
                  >
                    <MaterialIcon name="menu_book" size={17} className="text-teacher-primary" />
                    <span>Mở Hướng dẫn 5 Bước sử dụng</span>
                  </button>
                  <button
                    type="button"
                    onClick={onOpenAdminLogin}
                    className="w-full py-2.5 px-4 rounded bg-teacher-primary hover:bg-teacher-primary-container text-teacher-on-primary text-[13px] font-semibold flex items-center justify-center gap-2"
                  >
                    <MaterialIcon name="admin_panel_settings" size={17} />
                    <span>Mở Cổng Quản trị viên (Admin Desktop)</span>
                  </button>
                </div>
              </section>
            </div>
          </>
        )}
      </main>

      {/* Modal: Select tablets from the school inventory (Max 10 rows per page) */}
      {showDeviceSelectorModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 animate-in fade-in duration-150">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-xl w-full max-h-[85vh] flex flex-col shadow-2xl overflow-hidden">
            <div className="p-5 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <Layers className="w-5 h-5 text-indigo-600" /> Chọn Máy Tính Bảng Cho Lớp {selectedClass}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Chọn các máy tính bảng kết nối qua MAC Wi-Fi để đưa vào quản lý tại lớp {selectedClass}.
                </p>
              </div>
              <button
                onClick={() => setShowDeviceSelectorModal(false)}
                className="text-slate-400 hover:text-slate-700 p-1.5 rounded-lg hover:bg-slate-100 transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {isLoadingSchoolDevices ? (
                <div className="py-12 flex flex-col items-center justify-center space-y-2 text-slate-400">
                  <RefreshCw className="w-6 h-6 animate-spin text-indigo-600" />
                  <p className="text-xs">Đang tải danh sách thiết bị...</p>
                </div>
              ) : allSchoolDevices.length === 0 ? (
                <div className="py-10 text-center space-y-3">
                  <Tablet className="w-10 h-10 text-slate-300 mx-auto" />
                  <div>
                    <h4 className="text-sm font-bold text-slate-800">
                      Hệ thống trường học chưa có máy tính bảng nào
                    </h4>
                    <p className="text-xs text-slate-500 max-w-sm mx-auto mt-1 leading-relaxed">
                      Vui lòng chuyển sang Cổng Quản trị viên để đăng ký thiết bị mới qua MAC Wi-Fi.
                    </p>
                  </div>
                  <button
                    onClick={() => {
                      setShowDeviceSelectorModal(false);
                      onOpenAdminLogin();
                    }}
                    className="mt-2 px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 transition inline-flex items-center gap-1.5"
                  >
                    <Shield className="w-3.5 h-3.5 text-indigo-400" />
                    <span>Mở Cổng Quản trị viên</span>
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="flex items-center justify-between pb-1 text-xs">
                    <span className="text-slate-500 font-medium">
                      Đã chọn: <strong className="text-indigo-600">{selectedDeviceIds.size}</strong> / {allSchoolDevices.length} máy
                    </span>
                    <button
                      type="button"
                      onClick={handleSelectAllDevices}
                      className="text-indigo-600 hover:text-indigo-800 font-semibold transition"
                    >
                      {selectedDeviceIds.size === allSchoolDevices.length ? 'Bỏ chọn tất cả' : 'Chọn tất cả'}
                    </button>
                  </div>

                  <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                    {paginatedSelectorDevices.map((dev) => {
                      const isChecked = selectedDeviceIds.has(dev.id);
                      const isOnline = dev.status === 'ONLINE';

                      return (
                        <div
                          key={dev.id}
                          onClick={() => handleToggleDeviceSelection(dev.id)}
                          className={cn(
                            'p-3.5 flex items-center justify-between cursor-pointer transition select-none',
                            isChecked ? 'bg-indigo-50/50 hover:bg-indigo-50' : 'hover:bg-slate-50',
                          )}
                        >
                          <div className="flex items-center gap-3">
                            <div className="text-indigo-600">
                              {isChecked ? (
                                <CheckSquare className="w-5 h-5 fill-indigo-600 text-white" />
                              ) : (
                                <Square className="w-5 h-5 text-slate-300" />
                              )}
                            </div>
                            <div>
                              <div className="flex items-center gap-2">
                                <span className="font-semibold text-xs text-slate-900">{dev.name}</span>
                                <span className="text-[10px] px-1.5 py-0.2 rounded bg-slate-100 text-slate-600 border border-slate-200">
                                  {dev.classCode === 'KHO' ? 'Kho máy' : `Lớp ${dev.classCode}`}
                                </span>
                              </div>
                              <p className="text-[11px] font-mono text-slate-500 mt-0.5">
                                MAC: {dev.macAddress || dev.androidId || '00:08:22:64:6D:79'} • IP: {dev.ipAddress || '192.168.1.28'}
                              </p>
                            </div>
                          </div>

                          <div className="text-right">
                            {isOnline ? (
                              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                                Trực tuyến
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700 bg-amber-50 px-2 py-0.5 rounded-full border border-amber-200">
                                <Radio className="w-3 h-3 text-amber-500" />
                                Chờ bật
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {allSchoolDevices.length > PAGE_SIZE && (
                    <div className="flex items-center justify-between text-xs text-slate-600 pt-1">
                      <span>
                        Trang {safeSelectorPage}/{totalSelectorPages}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={safeSelectorPage <= 1}
                          onClick={() => setSelectorPage((p) => Math.max(1, p - 1))}
                          className="px-2 py-1 rounded border border-slate-300 bg-white disabled:opacity-40"
                        >
                          Trước
                        </button>
                        <button
                          type="button"
                          disabled={safeSelectorPage >= totalSelectorPages}
                          onClick={() => setSelectorPage((p) => Math.min(totalSelectorPages, p + 1))}
                          className="px-2 py-1 rounded border border-slate-300 bg-white disabled:opacity-40"
                        >
                          Sau
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="p-4 border-t border-slate-200 bg-slate-50 flex items-center justify-between">
              <span className="text-xs text-slate-500">
                Thao tác này sẽ phân công các máy đã chọn vào <strong>Lớp {selectedClass}</strong>.
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setShowDeviceSelectorModal(false)}
                  className="px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-200/60 transition"
                >
                  Hủy
                </button>
                <button
                  type="button"
                  disabled={isSavingDeviceSelection || allSchoolDevices.length === 0}
                  onClick={handleSaveDeviceSelection}
                  className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 shadow-xs transition disabled:opacity-50"
                >
                  {isSavingDeviceSelection ? 'Đang lưu...' : `Áp dụng vào lớp ${selectedClass}`}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Broadcast Message Modal */}
      {showBroadcastModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 animate-in fade-in duration-150">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-md w-full p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Send className="w-4 h-4 text-indigo-600" /> Gửi thông điệp lên máy tính bảng
              </h3>
              <button
                onClick={() => setShowBroadcastModal(false)}
                className="text-slate-400 hover:text-slate-700 p-1 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-500 leading-relaxed">
              Thông báo sẽ hiện ngay giữa màn hình toàn bộ máy tính bảng trong lớp {selectedClass}.
            </p>
            <form onSubmit={handleSendBroadcast} className="space-y-3">
              <textarea
                value={broadcastMessage}
                onChange={(e) => setBroadcastMessage(e.target.value)}
                placeholder="Ví dụ: Còn 5 phút kết thúc bài kiểm tra. Các em chuẩn bị nộp bài..."
                rows={3}
                required
                className="w-full p-3 rounded-xl border border-slate-300 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600/20 focus:border-indigo-600"
              />
              <div className="flex gap-2 justify-end">
                <button
                  type="button"
                  onClick={() => setShowBroadcastModal(false)}
                  className="px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 shadow-xs"
                >
                  Gửi thông báo ngay
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Classroom Unlock with PIN Modal */}
      {unlockModal.isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 animate-in fade-in duration-150">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-md w-full p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shadow-2xs">
                  <KeyRound className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    {unlockModal.targetDevice
                      ? `Mở khóa [${unlockModal.targetDevice.name || unlockModal.targetDevice.id}]`
                      : 'Mở khóa màn hình cả lớp'}
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    {unlockModal.targetDevice
                      ? `Địa chỉ: ${unlockModal.targetDevice.ipAddress || unlockModal.targetDevice.macAddress}`
                      : 'Áp dụng đồng loạt cho tất cả máy tính bảng đang kết nối'}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setUnlockModal({ isOpen: false })}
                className="text-slate-400 hover:text-slate-700 p-1.5 rounded-lg hover:bg-slate-100 transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3.5">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <label className="font-semibold text-slate-800">
                    Mã PIN mở khóa máy tính bảng:
                  </label>
                  <span className="text-[11px] text-emerald-700 font-medium bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                    Chung 1 mã PIN
                  </span>
                </div>
                <div className="relative">
                  <input
                    type={showPinText ? 'text' : 'password'}
                    inputMode="numeric"
                    maxLength={8}
                    autoFocus
                    placeholder="Nhập mã PIN (ví dụ: 1234)"
                    value={unlockPinInput}
                    onChange={(e) => setUnlockPinInput(e.target.value.replace(/[^0-9]/g, ''))}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        void handleExecuteUnlock(unlockPinInput, unlockModal.targetDevice);
                      }
                    }}
                    className="w-full pl-3.5 pr-10 py-2.5 bg-slate-50 border border-slate-300 rounded-xl font-mono text-base font-bold tracking-widest text-slate-900 placeholder:text-slate-400 placeholder:font-normal placeholder:tracking-normal focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 shadow-2xs"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPinText(!showPinText)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-1 rounded"
                    title={showPinText ? 'Ẩn mã PIN' : 'Hiện mã PIN'}
                  >
                    {showPinText ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <p className="text-[11px] text-slate-500 leading-relaxed">
                  Hệ thống sẽ bật sáng màn hình và tự động gõ mã PIN này để mở khóa đồng loạt máy tính bảng.
                </p>
              </div>

              <label className="flex items-center gap-2 cursor-pointer select-none text-xs text-slate-700 pt-1">
                <input
                  type="checkbox"
                  checked={rememberPin}
                  onChange={(e) => setRememberPin(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                />
                <span>Lưu mã PIN này làm mặc định cho các lần mở sau</span>
              </label>
            </div>

            <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setUnlockModal({ isOpen: false })}
                className="px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition shadow-2xs"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={() => void handleExecuteUnlock('', unlockModal.targetDevice)}
                disabled={isUnlocking}
                className="px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition shadow-2xs"
                title="Bật sáng màn hình mà không tự gõ mã PIN"
              >
                Chỉ bật sáng (Không PIN)
              </button>
              <button
                type="button"
                onClick={() => void handleExecuteUnlock(unlockPinInput, unlockModal.targetDevice)}
                disabled={isUnlocking}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold transition flex items-center justify-center gap-1.5 shadow-sm"
              >
                {isUnlocking ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Đang mở khóa...</span>
                  </>
                ) : (
                  <>
                    <Unlock className="w-3.5 h-3.5" />
                    <span>Mở khóa với mã PIN</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Connected Device Modal */}
      {editingDevice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 animate-in fade-in duration-150">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-md w-full p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Pencil className="w-4 h-4 text-indigo-600" /> Chỉnh sửa Thông tin Thiết bị đã kết nối
              </h3>
              <button
                onClick={() => setEditingDevice(null)}
                className="text-slate-400 hover:text-slate-700 p-1 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEditDevice} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Tên thiết bị quản lý (Vị trí bàn / Học sinh) <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  placeholder="Ví dụ: Máy Bàn 01 (Teclast P30)"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600/20 focus:border-indigo-600"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Lớp học / Kho phân bổ
                </label>
                <select
                  value={editClassCode}
                  onChange={(e) => setEditClassCode(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600/20 focus:border-indigo-600"
                >
                  <option value="6A1">Lớp 6A1</option>
                  <option value="6A2">Lớp 6A2</option>
                  <option value="7A1">Lớp 7A1</option>
                  <option value="8A1">Lớp 8A1</option>
                  <option value="KHO">Kho thiết bị dùng chung</option>
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Địa chỉ IP (LAN / Wi-Fi)
                  </label>
                  <input
                    type="text"
                    value={editIpAddress}
                    onChange={(e) => setEditIpAddress(e.target.value)}
                    placeholder="192.168.1.28"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600/20 focus:border-indigo-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Địa chỉ MAC Wi-Fi
                  </label>
                  <input
                    type="text"
                    value={editMacAddress}
                    onChange={(e) => setEditMacAddress(e.target.value)}
                    placeholder="00:08:22:64:6D:79"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600/20 focus:border-indigo-600"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Tên dòng máy (Model)
                </label>
                <input
                  type="text"
                  value={editModel}
                  onChange={(e) => setEditModel(e.target.value)}
                  placeholder="Teclast P30 (P30_ROW)"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600/20 focus:border-indigo-600"
                />
              </div>

              <div className="flex gap-2 justify-end pt-2">
                <button
                  type="button"
                  onClick={() => setEditingDevice(null)}
                  className="px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={isSavingEdit}
                  className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 shadow-xs flex items-center gap-1.5"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {isSavingEdit ? 'Đang lưu...' : 'Lưu thay đổi'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Device QR Pairing Modal */}
      <DeviceQrPairingModal
        isOpen={showQrPairingModal}
        onClose={() => setShowQrPairingModal(false)}
        onDeviceEnrolled={async (deviceData) => {
          const res = await fetch(`${API_BASE_URL}/devices/pre-register`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              ipAddress: deviceData.ipAddress,
              macAddress: deviceData.macAddress,
              androidId: deviceData.macAddress || deviceData.ipAddress,
              serialNumber: deviceData.macAddress || deviceData.ipAddress,
              name: deviceData.name,
              classCode: selectedClass,
              isOnline: true,
              model: deviceData.model || 'Teclast P30 (P30_ROW)',
              batteryLevel: 91,
            }),
          });

          if (!res.ok) {
            const errJson = await res.json().catch(() => null);
            throw new Error(errJson?.message || 'Không thể đăng ký thiết bị');
          }

          showToast(`Đã thêm và kích hoạt máy tính bảng vào lớp ${selectedClass}`);
          await fetchClassroomDevices();
        }}
        defaultClassCode={selectedClass}
        existingCount={devices.length}
      />
    </div>
  );
}
