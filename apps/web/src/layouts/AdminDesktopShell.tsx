import React, { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { cn } from '@school-mdm/ui';
import { ADMIN_SIDEBAR_GROUPS } from '../navigation/menu';
import { useWorkspace } from '../context/WorkspaceContext';
import {
  Button,
  InspectorPanel,
  MaterialIcon,
  NumericBadge,
  PropertyList,
  StatusBadge,
  WorkspaceTabs,
} from '../components/ui';

export function AdminDesktopShell({
  isSidebarCollapsed,
  onToggleSidebar,
  children,
}: {
  isSidebarCollapsed: boolean;
  onToggleSidebar: () => void;
  children: React.ReactNode;
}): React.ReactElement {
  const location = useLocation();
  const navigate = useNavigate();
  const searchInputRef = useRef<HTMLInputElement>(null);

  const {
    devices,
    apps,
    activeKioskApp,
    apiHealth,
    provider,
    isRealtimeConnected,
    lastSyncAt,
    isRefreshingFleet,
    refreshFleet,
    reconnectAllDevices,
    reconnectSingleDevice,
    toggleClassroomLock,
    isClassroomLocked,
    commandHistory,
    tabs,
    activeTabId,
    openTab,
    closeTab,
    activateTab,
    isInspectorOpen,
    toggleInspector,
    selectedDevice,
    setSelectedDevice,
    selectedClassroom,
    toolbarConfig,
    toastNotice,
    showToast,
    onOpenOnboarding,
    onSwitchToTeacher,
    onLogout,
    globalSearchQuery,
    setGlobalSearchQuery,
  } = useWorkspace();

  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(new Set());
  const [inspectorSubTab, setInspectorSubTab] = useState<string>('properties');
  const [showProfileMenu, setShowProfileMenu] = useState(false);
  const [showAlertsPopover, setShowAlertsPopover] = useState(false);
  const [showSearchResults, setShowSearchResults] = useState(false);

  // Ctrl+K shortcut for Global Search
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
        setShowSearchResults(true);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  // Reset inspector sub-tab sensibly when switching routes
  useEffect(() => {
    if (location.pathname === '/classes') {
      setInspectorSubTab('overview');
    } else {
      setInspectorSubTab('properties');
    }
  }, [location.pathname]);

  const totalCount = devices.length;
  const onlineCount = devices.filter((d) => d.status === 'ONLINE').length;
  const offlineCount = totalCount - onlineCount;
  const lowBatteryDevices = devices.filter(
    (d) => typeof d.batteryLevel === 'number' && d.batteryLevel > 0 && d.batteryLevel < 20,
  );
  const failedCmds = commandHistory.filter(
    (c) => c.status === 'FAILED' || c.status === 'TIMEOUT',
  );
  const pendingCmds = commandHistory.filter((c) => c.status === 'PENDING').length;
  const alertCount = lowBatteryDevices.length + failedCmds.length;

  const toggleGroup = (groupId: string) => {
    setCollapsedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(groupId)) next.delete(groupId);
      else next.add(groupId);
      return next;
    });
  };

  const normalizedQuery = globalSearchQuery.trim().toLowerCase();
  const matchedDevices = normalizedQuery
    ? devices
        .filter(
          (d) =>
            d.name.toLowerCase().includes(normalizedQuery) ||
            (d.ipAddress || '').toLowerCase().includes(normalizedQuery) ||
            (d.macAddress || '').toLowerCase().includes(normalizedQuery) ||
            d.classCode.toLowerCase().includes(normalizedQuery),
        )
        .slice(0, 6)
    : [];

  const menuActions: Array<{
    id: string;
    label: string;
    secondary?: boolean;
    onClick: () => void;
  }> = [
    { id: 'file', label: 'Tệp', onClick: () => void refreshFleet() },
    { id: 'edit', label: 'Chỉnh sửa', secondary: true, onClick: () => navigate('/policies') },
    { id: 'view', label: 'Hiển thị', secondary: true, onClick: toggleInspector },
    { id: 'devices', label: 'Thiết bị', onClick: () => navigate('/devices') },
    { id: 'classes', label: 'Lớp học', onClick: () => navigate('/classes') },
    { id: 'apps', label: 'Ứng dụng', onClick: () => navigate('/applications') },
    { id: 'policies', label: 'Chính sách', onClick: () => navigate('/policies') },
    { id: 'sessions', label: 'Phiên học', secondary: true, onClick: () => navigate('/sessions') },
    { id: 'reports', label: 'Báo cáo', onClick: () => navigate('/reports') },
    { id: 'tools', label: 'Công cụ', secondary: true, onClick: () => void reconnectAllDevices() },
    { id: 'help', label: 'Trợ giúp', onClick: onOpenOnboarding },
  ];

  // Context-aware Right Inspector rendering
  const renderInspector = () => {
    if (!isInspectorOpen) return null;

    if (location.pathname === '/devices' && selectedDevice) {
      const isOnline = selectedDevice.status === 'ONLINE';
      return (
        <InspectorPanel
          title={selectedDevice.name}
          icon="tablet_android"
          ariaLabel="Kiểm tra Chi tiết Thiết bị"
          rightBadge={
            <StatusBadge
              tone={isOnline ? 'online' : 'offline'}
              label={isOnline ? 'Trực tuyến' : 'Ngoại tuyến'}
              showDot
            />
          }
          tabs={[
            { id: 'properties', label: 'Thuộc tính' },
            { id: 'apps', label: `Ứng dụng (${apps.length})` },
            { id: 'commands', label: 'Lệnh' },
          ]}
          activeTab={inspectorSubTab}
          onTabChange={setInspectorSubTab}
        >
          {inspectorSubTab === 'properties' && (
            <>
              <PropertyList
                rows={[
                  { label: 'Mã máy', value: selectedDevice.id.slice(0, 12), mono: true },
                  {
                    label: 'Mức pin',
                    value:
                      typeof selectedDevice.batteryLevel === 'number'
                        ? `${selectedDevice.batteryLevel}%`
                        : 'Chưa rõ',
                    mono: true,
                    valueClassName:
                      typeof selectedDevice.batteryLevel === 'number' &&
                      selectedDevice.batteryLevel < 20
                        ? 'text-warning'
                        : 'text-success',
                  },
                  {
                    label: 'IP Wi-Fi',
                    value: selectedDevice.ipAddress || 'Chưa cấp IP',
                    mono: true,
                  },
                  {
                    label: 'Địa chỉ MAC',
                    value: selectedDevice.macAddress || 'Chưa gán MAC',
                    mono: true,
                  },
                  { label: 'Lớp học', value: `Lớp ${selectedDevice.classCode}` },
                  {
                    label: 'Mẫu máy',
                    value: `${selectedDevice.manufacturer} ${selectedDevice.model}`,
                  },
                  {
                    label: 'Kênh ADB',
                    value: selectedDevice.adbConnected ? 'ADB Wi-Fi Sẵn sàng' : 'Chưa ghép ADB',
                    valueClassName: selectedDevice.adbConnected
                      ? 'text-success'
                      : 'text-light-on-surface-variant',
                  },
                  {
                    label: 'Đồng bộ cuối',
                    value: selectedDevice.lastSeen || lastSyncAt,
                    mono: true,
                  },
                ]}
              />

              <div className="flex flex-col gap-1.5">
                <span className="font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
                  Ứng dụng đang cài đặt
                </span>
                <div className="border border-light-outline-variant rounded divide-y divide-light-outline-variant">
                  {apps.slice(0, 3).map((app) => (
                    <div
                      key={app.id}
                      className="px-gutter-sm py-1.5 flex items-center justify-between gap-2"
                    >
                      <span className="font-body text-body-sm text-light-on-surface truncate">
                        {app.name}
                      </span>
                      <span className="font-mono text-mono-xs text-light-on-surface-variant shrink-0">
                        v{app.versionName || '1.0'}
                      </span>
                    </div>
                  ))}
                  {apps.length === 0 && (
                    <div className="px-gutter-sm py-2 font-body text-body-sm text-light-on-surface-variant">
                      Chưa đồng bộ ứng dụng từ Tablet.
                    </div>
                  )}
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
                    Lệnh khả dụng
                  </span>
                  <span className="font-mono text-mono-xs text-light-on-surface-variant">
                    {provider}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-gutter-xs">
                  <button
                    type="button"
                    onClick={() => void reconnectSingleDevice(selectedDevice)}
                    className="flex items-center gap-1.5 px-2 py-1.5 rounded border border-light-outline-variant bg-light-surface hover:bg-light-surface-container text-light-on-surface"
                  >
                    <MaterialIcon name="sync" size={15} className="text-accent" />
                    <span className="font-label text-label-sm">Đồng bộ ngay</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void toggleClassroomLock(!isClassroomLocked)}
                    className="flex items-center gap-1.5 px-2 py-1.5 rounded border border-light-outline-variant bg-light-surface hover:bg-light-surface-container text-light-on-surface"
                  >
                    <MaterialIcon
                      name={isClassroomLocked ? 'lock_open' : 'lock'}
                      size={15}
                      className="text-accent"
                    />
                    <span className="font-label text-label-sm">
                      {isClassroomLocked ? 'Mở khóa' : 'Khóa màn hình'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('/applications')}
                    className="flex items-center gap-1.5 px-2 py-1.5 rounded border border-light-outline-variant bg-light-surface hover:bg-light-surface-container text-light-on-surface"
                  >
                    <MaterialIcon name="play_arrow" size={15} className="text-accent" />
                    <span className="font-label text-label-sm">Ghim Kiosk</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('/sessions')}
                    className="flex items-center gap-1.5 px-2 py-1.5 rounded border border-light-outline-variant bg-light-surface hover:bg-light-surface-container text-light-on-surface"
                  >
                    <MaterialIcon name="cast_connected" size={15} className="text-warning" />
                    <span className="font-label text-label-sm">Phiên lớp học</span>
                  </button>
                </div>
              </div>
            </>
          )}

          {inspectorSubTab === 'apps' && (
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <span className="font-label text-label-sm text-light-on-surface-variant uppercase">
                  Kho ứng dụng ({apps.length})
                </span>
                {activeKioskApp && (
                  <span className="font-mono text-mono-xs text-accent truncate max-w-[120px]">
                    Kiosk: {activeKioskApp.name}
                  </span>
                )}
              </div>
              <div className="border border-light-outline-variant rounded divide-y divide-light-outline-variant">
                {apps.slice(0, 12).map((app) => (
                  <div
                    key={app.id}
                    className="px-gutter-sm py-1.5 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="font-body text-body-sm text-light-on-surface truncate">
                        {app.name}
                      </div>
                      <div className="font-mono text-mono-xs text-light-on-surface-variant truncate">
                        {app.packageName}
                      </div>
                    </div>
                    <StatusBadge
                      tone={app.isApproved ? 'success' : 'idle'}
                      label={app.isApproved ? 'Duyệt' : 'Khóa'}
                    />
                  </div>
                ))}
              </div>
            </div>
          )}

          {inspectorSubTab === 'commands' && (
            <div className="flex flex-col gap-2">
              <span className="font-label text-label-sm text-light-on-surface-variant uppercase">
                Lịch sử lệnh gần đây ({commandHistory.length})
              </span>
              {commandHistory.length === 0 ? (
                <div className="p-gutter-sm rounded border border-light-outline-variant bg-light-surface-container-low font-body text-body-sm text-light-on-surface-variant">
                  Chưa có lệnh nào được gửi trong phiên làm việc hiện tại.
                </div>
              ) : (
                <div className="flex flex-col gap-1.5">
                  {commandHistory.slice(0, 8).map((cmd) => (
                    <div
                      key={cmd.id}
                      className="p-gutter-sm rounded border border-light-outline-variant bg-light-surface-container-low flex flex-col gap-0.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-mono-xs text-light-on-surface">
                          {cmd.commandType}
                        </span>
                        <StatusBadge
                          tone={cmd.status === 'SUCCESS' ? 'success' : 'failed'}
                          label={cmd.status}
                        />
                      </div>
                      <span className="font-body text-body-sm text-light-on-surface-variant truncate">
                        {cmd.target} · {cmd.timestamp}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </InspectorPanel>
      );
    }

    if (location.pathname === '/classes' && selectedClassroom) {
      const classDevices = devices.filter((d) => d.classCode === selectedClassroom.code);
      const classOnline = classDevices.filter((d) => d.status === 'ONLINE').length;
      const batteryList = classDevices
        .map((d) => d.batteryLevel)
        .filter((b): b is number => typeof b === 'number' && b > 0);
      const avgBattery =
        batteryList.length > 0
          ? `${Math.round(batteryList.reduce((a, b) => a + b, 0) / batteryList.length)}%`
          : '—';

      return (
        <InspectorPanel
          title={selectedClassroom.name}
          icon="meeting_room"
          ariaLabel="Kiểm tra Lớp học"
          rightBadge={
            <StatusBadge
              tone={selectedClassroom.isLive ? 'live' : 'idle'}
              label={selectedClassroom.isLive ? 'Trực tiếp' : 'Chờ'}
              showDot={selectedClassroom.isLive}
            />
          }
          tabs={[
            { id: 'overview', label: 'Tổng quan' },
            { id: 'roster', label: `Thiết bị (${classDevices.length})` },
            { id: 'policies', label: 'Chính sách' },
          ]}
          activeTab={inspectorSubTab}
          onTabChange={setInspectorSubTab}
        >
          {inspectorSubTab === 'overview' && (
            <>
              <PropertyList
                rows={[
                  { label: 'Năm học', value: '2026–2027', mono: true },
                  { label: 'Phòng học', value: selectedClassroom.room },
                  { label: 'Giáo viên CN', value: selectedClassroom.teacher },
                  { label: 'Sĩ số học sinh', value: `${selectedClassroom.studentCount} HS`, mono: true },
                  {
                    label: 'Thiết bị gắn lớp',
                    value: `${classOnline} / ${classDevices.length} trực tuyến`,
                    mono: true,
                    valueClassName: classOnline > 0 ? 'text-success' : 'text-light-on-surface-variant',
                  },
                  { label: 'Pin trung bình', value: avgBattery, mono: true },
                ]}
              />

              <div className="flex flex-col gap-1.5">
                <span className="font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
                  Chính sách Lớp học
                </span>
                <div className="p-gutter-sm rounded border border-light-outline-variant bg-light-surface-container-low flex flex-col gap-1">
                  <span className="font-mono text-mono-xs text-accent">{selectedClassroom.policy}</span>
                  <span className="font-body text-body-sm text-light-on-surface-variant">
                    {activeKioskApp?.name
                      ? `Đang áp dụng chế độ Kiosk cho ${activeKioskApp.name}.`
                      : 'Cho phép kiểm soát Wi-Fi & ghim ứng dụng trong tiết học.'}
                  </span>
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <span className="font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
                  Thao tác Lớp học
                </span>
                <div className="grid grid-cols-1 gap-gutter-xs">
                  <button
                    type="button"
                    onClick={() => navigate('/sessions')}
                    className="flex items-center gap-2 px-gutter-sm py-1.5 rounded border border-light-outline-variant bg-light-surface hover:bg-light-surface-container text-light-on-surface"
                  >
                    <MaterialIcon name="cast_connected" size={15} className="text-accent" />
                    <span className="font-label text-label-sm">Mở Giám sát Phiên học</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void reconnectAllDevices()}
                    className="flex items-center gap-2 px-gutter-sm py-1.5 rounded border border-light-outline-variant bg-light-surface hover:bg-light-surface-container text-light-on-surface"
                  >
                    <MaterialIcon name="sync" size={15} className="text-accent" />
                    <span className="font-label text-label-sm">
                      Đồng bộ {classDevices.length} thiết bị
                    </span>
                  </button>
                </div>
              </div>
            </>
          )}

          {inspectorSubTab === 'roster' && (
            <div className="border border-light-outline-variant rounded divide-y divide-light-outline-variant">
              {classDevices.length === 0 ? (
                <div className="p-gutter-sm font-body text-body-sm text-light-on-surface-variant">
                  Chưa có thiết bị nào được gán vào lớp {selectedClassroom.code}.
                </div>
              ) : (
                classDevices.map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => {
                      setSelectedDevice(d);
                      navigate('/devices');
                    }}
                    className="w-full px-gutter-sm py-1.5 flex items-center justify-between gap-2 hover:bg-light-surface-container-low text-left"
                  >
                    <div className="min-w-0">
                      <div className="font-body text-body-sm text-light-on-surface truncate">
                        {d.name}
                      </div>
                      <div className="font-mono text-mono-xs text-light-on-surface-variant truncate">
                        {d.ipAddress || d.macAddress || d.id}
                      </div>
                    </div>
                    <StatusBadge
                      tone={d.status === 'ONLINE' ? 'online' : 'offline'}
                      label={typeof d.batteryLevel === 'number' ? `${d.batteryLevel}%` : '—'}
                      showDot
                    />
                  </button>
                ))
              )}
            </div>
          )}

          {inspectorSubTab === 'policies' && (
            <div className="p-gutter-sm rounded border border-light-outline-variant bg-light-surface-container-low flex flex-col gap-1.5">
              <span className="font-mono text-mono-xs text-accent">{selectedClassroom.policy}</span>
              <span className="font-body text-body-sm text-light-on-surface-variant">
                Chính sách phân phối qua {provider}. Để chỉnh sửa chính sách lớp học, chuyển sang mục
                Chính sách Thiết bị.
              </span>
              <Button variant="secondary" icon="policy" onClick={() => navigate('/policies')}>
                Mở Trình quản lý Chính sách
              </Button>
            </div>
          )}
        </InspectorPanel>
      );
    }

    // Default Overview / System Health Inspector (Stitch Overview exact match)
    return (
      <InspectorPanel
        title="Kiểm tra · Sức khỏe Hệ thống"
        icon="tune"
        ariaLabel="Kiểm tra Hệ thống"
      >
        <div className="flex flex-col gap-gutter-sm">
          <span className="font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
            Nhà cung cấp MDM Hoạt động
          </span>
          <div className="p-gutter-sm rounded border border-light-outline-variant bg-light-surface-container-low flex flex-col gap-1">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-mono-sm text-light-on-surface">{provider}</span>
              <StatusBadge tone="online" label="Đã kết nối" showDot />
            </div>
            <span className="font-body text-body-sm text-light-on-surface-variant">
              Dự phòng: HEADWIND_COMMUNITY (Chờ sẵn)
            </span>
          </div>
        </div>

        <div className="flex flex-col gap-gutter-sm">
          <span className="font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
            Dịch vụ Backend
          </span>
          <PropertyList
            rows={[
              {
                label: 'NestJS API',
                value: apiHealth
                  ? `200 OK · ${apiHealth.latencyMs ?? '—'}ms`
                  : 'Đang kiểm tra...',
                mono: true,
                valueClassName: apiHealth ? 'text-success' : 'text-light-on-surface-variant',
              },
              {
                label: 'Socket.IO',
                value: isRealtimeConnected ? `Trực tiếp (${onlineCount})` : 'Mất kết nối',
                mono: true,
                valueClassName: isRealtimeConnected ? 'text-success' : 'text-warning',
              },
              {
                label: 'PostgreSQL',
                value: apiHealth?.database?.connected
                  ? `Khỏe mạnh (${apiHealth.database.latencyMs ?? 0}ms)`
                  : 'Bộ nhớ đệm',
                mono: true,
                valueClassName: apiHealth?.database?.connected ? 'text-success' : 'text-warning',
              },
              {
                label: 'Hàng đợi lệnh phiên',
                value: `${pendingCmds} đang chờ`,
                mono: true,
              },
            ]}
          />
        </div>

        <div className="flex flex-col gap-gutter-sm">
          <span className="font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
            Cảnh báo Cần xử lý
          </span>
          <div className="flex flex-col gap-gutter-xs">
            {failedCmds.slice(0, 2).map((cmd) => (
              <div
                key={cmd.id}
                className="p-gutter-sm rounded border border-light-outline-variant bg-light-error-container/40 flex flex-col gap-0.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-mono-xs text-light-on-error-container truncate">
                    {cmd.target}
                  </span>
                  <span className="font-label text-label-sm text-light-error">Thất bại</span>
                </div>
                <span className="font-body text-body-sm text-light-on-surface">{cmd.detail}</span>
              </div>
            ))}

            {lowBatteryDevices.slice(0, 2).map((d) => (
              <div
                key={d.id}
                className="p-gutter-sm rounded border border-light-outline-variant bg-warning-container/40 flex flex-col gap-0.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-mono-xs text-on-warning-container truncate">
                    {d.name} ({d.classCode})
                  </span>
                  <span className="font-label text-label-sm text-warning">
                    Pin yếu ({d.batteryLevel}%)
                  </span>
                </div>
                <span className="font-body text-body-sm text-light-on-surface">
                  Cần cắm sạc sau tiết học hiện tại.
                </span>
              </div>
            ))}

            {alertCount === 0 && (
              <div className="p-gutter-sm rounded border border-light-outline-variant bg-success-container/30 flex items-center gap-2">
                <MaterialIcon name="check_circle" size={16} className="text-success" />
                <span className="font-body text-body-sm text-light-on-surface">
                  Chưa ghi nhận cảnh báo bất thường.
                </span>
              </div>
            )}
          </div>
        </div>
      </InspectorPanel>
    );
  };

  const defaultToolbarTitle =
    tabs.find((t) => t.id === activeTabId)?.label ?? 'Tổng quan Vận hành';

  return (
    <div className="h-screen w-full overflow-hidden flex flex-col bg-light-background text-light-on-background font-body theme-admin">
      {/* A. Top Application Menu Bar (36px / h-9) */}
      <header className="h-9 bg-sidebar text-on-sidebar border-b border-sidebar-hover flex items-center justify-between px-gutter-md gap-gutter-sm shrink-0 select-none relative z-30">
        <div className="flex items-center gap-gutter-sm min-w-0 flex-1 overflow-hidden">
          {/* Brand */}
          <div className="flex items-center gap-gutter-xs shrink-0 pr-gutter-sm border-r border-sidebar-hover">
            <img
              src="/favicon.ico"
              alt="School MDM"
              className="w-4 h-4 rounded-sm object-contain bg-white/95"
            />
            <span className="font-title text-title-sm text-light-on-primary tracking-tight">
              SCHOOL MDM
            </span>
          </div>

          {/* Menu Items */}
          <nav
            aria-label="Thanh Menu Ứng dụng"
            className="hidden lg:flex items-center gap-0.5 min-w-0 overflow-hidden"
          >
            {menuActions.map((menu) => (
              <button
                key={menu.id}
                type="button"
                onClick={menu.onClick}
                className={cn(
                  'px-2 py-1 rounded-sm hover:bg-sidebar-hover text-on-sidebar transition-colors duration-state-change font-label text-label-lg whitespace-nowrap shrink-0',
                  menu.secondary && 'hidden 2xl:inline-flex',
                )}
              >
                {menu.label}
              </button>
            ))}
          </nav>
        </div>

        {/* Right Controls */}
        <div className="flex items-center gap-gutter-sm shrink-0">
          {/* Global Search */}
          <div className="relative flex items-center">
            <MaterialIcon
              name="search"
              size={15}
              className="text-light-outline absolute left-2 pointer-events-none"
            />
            <input
              ref={searchInputRef}
              type="search"
              value={globalSearchQuery}
              onChange={(e) => {
                setGlobalSearchQuery(e.target.value);
                setShowSearchResults(true);
              }}
              onFocus={() => setShowSearchResults(true)}
              onBlur={() => setTimeout(() => setShowSearchResults(false), 180)}
              aria-label="Tìm kiếm toàn cục"
              placeholder="Tìm máy, lớp... (Ctrl+K)"
              className="w-44 xl:w-48 2xl:w-64 bg-sidebar-hover border border-light-on-surface-variant/40 rounded text-body-sm text-light-on-primary placeholder:text-light-outline pl-7 pr-2 py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus:border-accent"
            />
            {showSearchResults && matchedDevices.length > 0 && (
              <div className="absolute left-0 top-8 w-72 bg-light-surface border border-light-outline-variant rounded shadow-[0_4px_12px_rgba(15,23,42,0.12)] py-1 z-50">
                <div className="px-2.5 py-1 font-label text-label-sm text-light-on-surface-variant uppercase border-b border-light-outline-variant">
                  Thiết bị khớp ({matchedDevices.length})
                </div>
                {matchedDevices.map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    onMouseDown={() => {
                      openTab({
                        id: 'devices',
                        label: 'Tất cả Thiết bị',
                        icon: 'tablet_android',
                        path: '/devices',
                      });
                      setShowSearchResults(false);
                    }}
                    className="w-full px-2.5 py-1.5 hover:bg-light-surface-container-low flex items-center justify-between text-left"
                  >
                    <div className="min-w-0">
                      <div className="font-body text-body-sm font-medium text-light-on-surface truncate">
                        {d.name}
                      </div>
                      <div className="font-mono text-mono-xs text-light-on-surface-variant truncate">
                        Lớp {d.classCode} · {d.ipAddress || d.macAddress || d.id}
                      </div>
                    </div>
                    <StatusBadge
                      tone={d.status === 'ONLINE' ? 'online' : 'offline'}
                      label={d.status === 'ONLINE' ? 'Online' : 'Offline'}
                      showDot
                    />
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Realtime Live Pill */}
          <div
            className="flex items-center gap-1.5 px-2 py-0.5 rounded bg-sidebar-hover"
            title={
              isRealtimeConnected
                ? 'Đang kết nối Socket.IO Realtime'
                : 'Đang đồng bộ lại Socket.IO'
            }
          >
            <span
              className={cn(
                'w-2 h-2 rounded-full',
                isRealtimeConnected ? 'bg-success animate-pulse' : 'bg-warning',
              )}
              aria-hidden="true"
            />
            <span className="font-label text-label-sm text-on-sidebar whitespace-nowrap">
              {isRealtimeConnected ? 'Socket.IO Trực tiếp' : 'Đang kết nối'}
            </span>
          </div>

          {/* Notifications */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setShowAlertsPopover((prev) => !prev)}
              aria-label={`Thông báo (${alertCount} chưa đọc)`}
              className="relative inline-flex items-center justify-center w-7 h-7 rounded hover:bg-sidebar-hover text-on-sidebar"
            >
              <MaterialIcon name="notifications" size={18} />
              {alertCount > 0 && (
                <NumericBadge
                  count={alertCount}
                  className="absolute -top-0.5 -right-0.5 rounded-full px-1 py-0 text-[10px]"
                />
              )}
            </button>
            {showAlertsPopover && (
              <div className="absolute right-0 top-8 w-80 bg-light-surface border border-light-outline-variant rounded shadow-[0_4px_12px_rgba(15,23,42,0.12)] p-2 z-50 text-light-on-surface">
                <div className="px-2 py-1 border-b border-light-outline-variant flex items-center justify-between">
                  <span className="font-title text-title-sm">Thông báo & Cảnh báo</span>
                  <button
                    type="button"
                    onClick={() => setShowAlertsPopover(false)}
                    className="text-light-on-surface-variant hover:text-light-on-surface"
                  >
                    <MaterialIcon name="close" size={14} />
                  </button>
                </div>
                <div className="max-h-60 overflow-y-auto divide-y divide-light-outline-variant">
                  {lowBatteryDevices.map((d) => (
                    <div key={d.id} className="px-2 py-1.5 text-body-sm">
                      <span className="font-medium text-warning">Pin yếu ({d.batteryLevel}%):</span>{' '}
                      {d.name} — Lớp {d.classCode}
                    </div>
                  ))}
                  {failedCmds.map((c) => (
                    <div key={c.id} className="px-2 py-1.5 text-body-sm">
                      <span className="font-medium text-light-error">{c.commandType}:</span>{' '}
                      {c.detail}
                    </div>
                  ))}
                  {alertCount === 0 && (
                    <div className="px-2 py-3 text-center text-body-sm text-light-on-surface-variant">
                      Không có cảnh báo mới.
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* User Profile & Role Switch */}
          <div className="relative pl-gutter-sm border-l border-sidebar-hover">
            <button
              type="button"
              onClick={() => setShowProfileMenu((prev) => !prev)}
              className="flex items-center gap-gutter-xs hover:bg-sidebar-hover px-1.5 py-0.5 rounded transition-colors"
            >
              <span className="inline-flex items-center justify-center w-6 h-6 rounded bg-accent text-on-accent font-label text-label-sm">
                QT
              </span>
              <div className="flex flex-col leading-none text-left">
                <span className="font-label text-label-sm text-light-on-primary">Quản trị viên</span>
                <span className="font-mono text-mono-xs text-light-outline">ADMIN</span>
              </div>
              <MaterialIcon name="expand_more" size={14} className="text-light-outline" />
            </button>

            {showProfileMenu && (
              <div className="absolute right-0 top-8 w-52 bg-light-surface border border-light-outline-variant rounded shadow-[0_4px_12px_rgba(15,23,42,0.12)] py-1 z-50 text-light-on-surface">
                <button
                  type="button"
                  onClick={() => {
                    setShowProfileMenu(false);
                    onSwitchToTeacher();
                  }}
                  className="w-full px-3 py-1.5 text-left text-body-sm hover:bg-light-surface-container-low flex items-center gap-2"
                >
                  <MaterialIcon name="school" size={15} className="text-teacher-primary" />
                  <span>Chuyển Cổng Giáo viên</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowProfileMenu(false);
                    onOpenOnboarding();
                  }}
                  className="w-full px-3 py-1.5 text-left text-body-sm hover:bg-light-surface-container-low flex items-center gap-2"
                >
                  <MaterialIcon name="help" size={15} className="text-accent" />
                  <span>Hướng dẫn 5 Bước</span>
                </button>
                <div className="my-1 border-t border-light-outline-variant" />
                <button
                  type="button"
                  onClick={() => {
                    setShowProfileMenu(false);
                    onLogout();
                  }}
                  className="w-full px-3 py-1.5 text-left text-body-sm text-light-error hover:bg-light-error-container/40 flex items-center gap-2"
                >
                  <MaterialIcon name="logout" size={15} />
                  <span>Đăng xuất Quản trị</span>
                </button>
              </div>
            )}
          </div>

          {/* Window Controls */}
          <div className="hidden md:flex items-center gap-1 pl-gutter-sm border-l border-sidebar-hover">
            <button
              type="button"
              onClick={onSwitchToTeacher}
              title="Thu gọn về Cổng Giáo viên"
              aria-label="Thu gọn về Cổng Giáo viên"
              className="w-6 h-6 inline-flex items-center justify-center rounded hover:bg-sidebar-hover text-on-sidebar"
            >
              <MaterialIcon name="remove" size={15} />
            </button>
            <button
              type="button"
              onClick={() => {
                if (!document.fullscreenElement) {
                  void document.documentElement.requestFullscreen().catch(() => undefined);
                } else {
                  void document.exitFullscreen().catch(() => undefined);
                }
              }}
              title="Toàn màn hình"
              aria-label="Toàn màn hình"
              className="w-6 h-6 inline-flex items-center justify-center rounded hover:bg-sidebar-hover text-on-sidebar"
            >
              <MaterialIcon name="crop_square" size={15} />
            </button>
            <button
              type="button"
              onClick={onLogout}
              title="Đăng xuất phiên Quản trị"
              aria-label="Đăng xuất"
              className="w-6 h-6 inline-flex items-center justify-center rounded hover:bg-light-error text-on-sidebar"
            >
              <MaterialIcon name="close" size={15} />
            </button>
          </div>
        </div>
      </header>

      {/* Main Desktop Body: Left Sidebar + Center Workspace + Right Inspector */}
      <div className="flex-1 flex min-w-0 min-h-0">
        {/* B. Left Navigation Sidebar (200px expanded / 52px collapsed) */}
        <aside
          aria-label="Điều hướng chính"
          className={cn(
            'shrink-0 bg-sidebar text-on-sidebar border-r border-sidebar-hover flex flex-col justify-between py-gutter-sm select-none transition-all duration-state-change',
            isSidebarCollapsed ? 'w-[52px]' : 'w-[200px]',
          )}
        >
          <div className="flex flex-col gap-gutter-md px-gutter-sm overflow-y-auto">
            {ADMIN_SIDEBAR_GROUPS.map((group) => {
              const groupCollapsed = collapsedGroups.has(group.id);
              return (
                <div key={group.id}>
                  {!isSidebarCollapsed && (
                    <button
                      type="button"
                      onClick={() => toggleGroup(group.id)}
                      className="w-full flex items-center justify-between px-gutter-sm py-1 text-light-outline hover:text-on-sidebar"
                    >
                      <span className="font-label text-label-sm uppercase tracking-wider truncate">
                        {group.label}
                      </span>
                      <MaterialIcon
                        name={groupCollapsed ? 'chevron_right' : 'expand_more'}
                        size={14}
                      />
                    </button>
                  )}

                  {(!groupCollapsed || isSidebarCollapsed) && (
                    <ul className="flex flex-col gap-0.5 mt-0.5">
                      {group.items.map((item) => {
                        const isActive =
                          location.pathname === item.path && item.id === activeTabId;

                        return (
                          <li key={item.id}>
                            <button
                              type="button"
                              aria-current={isActive ? 'page' : undefined}
                              title={isSidebarCollapsed ? item.label : undefined}
                              onClick={() =>
                                openTab({
                                  id: item.tabId,
                                  label: item.tabLabel,
                                  icon: item.icon,
                                  path: item.path,
                                })
                              }
                              className={cn(
                                'w-full flex items-center rounded transition-colors duration-state-change',
                                isSidebarCollapsed
                                  ? 'justify-center py-1.5 px-1'
                                  : 'justify-between px-gutter-sm py-1.5',
                                isActive
                                  ? 'bg-sidebar-active text-light-on-primary'
                                  : 'hover:bg-sidebar-hover text-on-sidebar',
                              )}
                            >
                              <span className="flex items-center gap-gutter-sm min-w-0">
                                <MaterialIcon name={item.icon} size={17} />
                                {!isSidebarCollapsed && (
                                  <span className="font-label text-label-lg truncate">
                                    {item.label}
                                  </span>
                                )}
                              </span>

                              {!isSidebarCollapsed && item.badgeType === 'live-dot' && (
                                <span
                                  className={cn(
                                    'w-2 h-2 rounded-full shrink-0',
                                    onlineCount > 0 ? 'bg-success' : 'bg-light-outline',
                                  )}
                                  aria-label={`${onlineCount} máy đang trực tuyến`}
                                />
                              )}

                              {!isSidebarCollapsed &&
                                item.badgeType === 'alert-count' &&
                                alertCount > 0 && <NumericBadge count={alertCount} />}
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              );
            })}
          </div>

          <div className="px-gutter-sm pt-gutter-sm border-t border-sidebar-hover">
            <button
              type="button"
              onClick={onToggleSidebar}
              title={isSidebarCollapsed ? 'Mở rộng thanh bên' : 'Thu gọn thanh bên'}
              className={cn(
                'w-full flex items-center rounded hover:bg-sidebar-hover text-light-outline hover:text-on-sidebar transition-colors duration-state-change py-1.5',
                isSidebarCollapsed ? 'justify-center px-1' : 'justify-between px-gutter-sm',
              )}
            >
              {!isSidebarCollapsed && (
                <span className="font-label text-label-sm">Thu gọn menu</span>
              )}
              <MaterialIcon
                name={isSidebarCollapsed ? 'chevron_right' : 'chevron_left'}
                size={16}
              />
            </button>
          </div>
        </aside>

        {/* Center Workspace Column */}
        <div className="flex-1 flex flex-col min-w-0 min-h-0 bg-light-background">
          {/* C. Workspace Tab System */}
          <WorkspaceTabs
            tabs={tabs}
            activeTabId={activeTabId}
            onSelect={activateTab}
            onClose={closeTab}
          />

          {/* D. Contextual Toolbar (min-h-10) */}
          <div className="min-h-10 bg-light-surface border-b border-light-outline-variant px-gutter-md py-1 flex items-center justify-between gap-gutter-sm shrink-0">
            <div className="flex flex-wrap items-center gap-1.5 min-w-0 flex-1">
              <h1 className="font-title text-title-md text-light-on-surface pr-gutter-sm border-r border-light-outline-variant whitespace-nowrap">
                {toolbarConfig?.title ?? defaultToolbarTitle}
              </h1>

              {toolbarConfig?.primaryButton ? (
                <Button
                  variant="primary"
                  compact
                  icon={toolbarConfig.primaryButton.icon}
                  disabled={toolbarConfig.primaryButton.disabled}
                  onClick={toolbarConfig.primaryButton.onClick}
                >
                  {toolbarConfig.primaryButton.label}
                </Button>
              ) : (
                <Button
                  variant="primary"
                  compact
                  icon="sync"
                  disabled={isRefreshingFleet}
                  onClick={() => void reconnectAllDevices()}
                >
                  {isRefreshingFleet ? 'Đang đồng bộ...' : 'Đồng bộ Hệ thống'}
                </Button>
              )}

              {toolbarConfig?.buttons ? (
                toolbarConfig.buttons.map((btn) => (
                  <Button
                    key={btn.id}
                    variant="secondary"
                    compact
                    icon={btn.icon}
                    iconClassName={btn.iconClassName}
                    disabled={btn.disabled}
                    onClick={btn.onClick}
                  >
                    {btn.label}
                  </Button>
                ))
              ) : (
                <>
                  <Button
                    variant="secondary"
                    compact
                    icon="refresh"
                    iconClassName="text-accent"
                    onClick={() => void refreshFleet()}
                  >
                    Làm mới Dữ liệu
                  </Button>
                  <Button
                    variant="secondary"
                    compact
                    icon="school"
                    onClick={onSwitchToTeacher}
                  >
                    Cổng Giáo viên
                  </Button>
                </>
              )}
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {toolbarConfig?.rightSlot}
              <span className="hidden 2xl:inline-flex font-mono text-mono-xs px-2 py-0.5 rounded bg-light-surface-container text-light-on-surface-variant border border-light-outline-variant whitespace-nowrap">
                NH 2026–2027
              </span>
              <Button
                variant="icon"
                icon="dock_to_left"
                iconSize={17}
                aria-label="Bật/Tắt bảng kiểm tra bên phải"
                title="Bật/Tắt bảng kiểm tra bên phải"
                onClick={toggleInspector}
                className={isInspectorOpen ? 'text-accent border-accent/40' : undefined}
              />
            </div>
          </div>

          {/* E. Main Content Workspace */}
          <main className="flex-1 p-gutter-lg flex flex-col gap-gutter-lg overflow-y-auto min-h-0">
            {toastNotice && (
              <div className="px-gutter-md py-2 rounded border border-accent/30 bg-accent-container/40 text-on-accent-container flex items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-2 font-body text-body-sm">
                  <MaterialIcon name="info" size={16} className="text-accent" />
                  <span>{toastNotice}</span>
                </div>
                <button
                  type="button"
                  onClick={() => showToast('')}
                  className="text-on-accent-container/70 hover:text-on-accent-container"
                >
                  <MaterialIcon name="close" size={14} />
                </button>
              </div>
            )}

            {children}
          </main>
        </div>

        {/* F. Right Inspector Panel (280px) */}
        {renderInspector()}
      </div>

      {/* G. Bottom Status Bar (24px / h-6) */}
      <footer className="h-6 bg-sidebar text-on-sidebar border-t border-sidebar-hover px-gutter-md flex items-center justify-between shrink-0 select-none">
        <div className="flex items-center gap-gutter-lg overflow-x-auto">
          <span className="font-mono text-mono-xs tabular-nums whitespace-nowrap">
            Tổng: {totalCount}
          </span>
          <span className="font-mono text-mono-xs text-success-container tabular-nums whitespace-nowrap">
            Trực tuyến: {onlineCount}
          </span>
          <span className="font-mono text-mono-xs text-light-outline tabular-nums whitespace-nowrap">
            Ngoại tuyến: {offlineCount}
          </span>
          <span className="font-mono text-mono-xs text-on-sidebar tabular-nums whitespace-nowrap">
            Chờ lệnh: {pendingCmds}
          </span>
          <span className="font-mono text-mono-xs text-light-error-container tabular-nums whitespace-nowrap">
            Lệnh lỗi: {failedCmds.length}
          </span>
        </div>
        <div className="flex items-center gap-gutter-lg shrink-0">
          <span className="font-mono text-mono-xs text-on-sidebar whitespace-nowrap">
            Nhà cung cấp: {provider}
          </span>
          <span className="font-mono text-mono-xs text-light-outline tabular-nums whitespace-nowrap">
            Đồng bộ: {lastSyncAt}
          </span>
        </div>
      </footer>
    </div>
  );
}
