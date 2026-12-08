import React, { useEffect, useMemo, useState } from 'react';
import { cn } from '@school-mdm/ui';
import { API_BASE_URL } from '../config/api';
import { DeviceQrPairingModal } from '../components/DeviceQrPairingModal';
import { useWorkspace, type FleetDeviceItem } from '../context/WorkspaceContext';
import {
  Button,
  DataTable,
  Input,
  MaterialIcon,
  Modal,
  Select,
  StatusBadge,
  type DataTableColumn,
} from '../components/ui';

const PAGE_SIZE = 10;

export function AdminDevicesView(): React.ReactElement {
  const {
    devices,
    refreshFleet,
    reconnectAllDevices,
    reconnectSingleDevice,
    toggleClassroomLock,
    classroomPin,
    setClassroomPinState,
    selectedDevice,
    setSelectedDevice,
    setToolbarConfig,
    showToast,
  } = useWorkspace();

  const [selectedClassFilter, setSelectedClassFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [viewMode, setViewMode] = useState<'table' | 'grid'>('table');
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [checkedIds, setCheckedIds] = useState<Set<string>>(new Set());

  const [showEnrollModal, setShowEnrollModal] = useState(false);
  const [confirmModal, setConfirmModal] = useState<{
    actionName: string;
    commandType: 'LOCK_DEVICE' | 'UNLOCK_DEVICE';
  } | null>(null);
  const [showPinText, setShowPinText] = useState(false);
  const [rememberPin, setRememberPin] = useState(true);

  const [editingDevice, setEditingDevice] = useState<FleetDeviceItem | null>(null);
  const [editName, setEditName] = useState('');
  const [editClassCode, setEditClassCode] = useState('6A1');
  const [editIpAddress, setEditIpAddress] = useState('');
  const [editMacAddress, setEditMacAddress] = useState('');
  const [editModel, setEditModel] = useState('');
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [editProbeSuccess, setEditProbeSuccess] = useState<string | null>(null);
  const [isTestingEditConn, setIsTestingEditConn] = useState(false);
  const [reconnectingId, setReconnectingId] = useState<string | null>(null);
  const [isReconnectingAll, setIsReconnectingAll] = useState(false);

  const filteredDevices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return devices.filter((d) => {
      if (selectedClassFilter !== 'ALL' && d.classCode !== selectedClassFilter) return false;
      if (statusFilter === 'ONLINE' && d.status !== 'ONLINE') return false;
      if (statusFilter === 'OFFLINE' && d.status === 'ONLINE') return false;
      if (
        statusFilter === 'LOW_BAT' &&
        !(typeof d.batteryLevel === 'number' && d.batteryLevel > 0 && d.batteryLevel < 20)
      ) {
        return false;
      }
      if (!q) return true;
      return (
        d.name.toLowerCase().includes(q) ||
        d.id.toLowerCase().includes(q) ||
        (d.ipAddress || '').toLowerCase().includes(q) ||
        (d.macAddress || '').toLowerCase().includes(q) ||
        d.classCode.toLowerCase().includes(q) ||
        d.model.toLowerCase().includes(q)
      );
    });
  }, [devices, selectedClassFilter, statusFilter, searchQuery]);

  const totalPages = Math.max(1, Math.ceil(filteredDevices.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedDevices = filteredDevices.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE,
  );

  const handleExportCsv = () => {
    const header = 'ID,Ten,Lop,Trang thai,Pin,IP Wi-Fi,MAC,Mau may';
    const lines = filteredDevices.map((d) =>
      [
        d.id,
        `"${(d.name || '').replace(/"/g, '""')}"`,
        d.classCode,
        d.status,
        d.batteryLevel ?? '',
        d.ipAddress ?? '',
        d.macAddress ?? '',
        `"${(d.model || '').replace(/"/g, '""')}"`,
      ].join(','),
    );
    const blob = new Blob([[header, ...lines].join('\n')], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `devices-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    showToast(`Đã xuất ${filteredDevices.length} thiết bị.`);
  };

  useEffect(() => {
    setToolbarConfig({
      title: 'Quản lý Thiết bị',
      primaryButton: {
        label: 'Thêm Thiết bị',
        icon: 'add_box',
        onClick: () => setShowEnrollModal(true),
      },
      buttons: [
        {
          id: 'refresh-dev',
          label: 'Làm mới',
          icon: 'refresh',
          onClick: () => void refreshFleet(),
        },
        {
          id: 'sync-all',
          label: isReconnectingAll ? 'Đang đồng bộ...' : 'Reconnect',
          icon: 'sync',
          iconClassName: 'text-accent',
          disabled: isReconnectingAll,
          onClick: () => {
            setIsReconnectingAll(true);
            void reconnectAllDevices().finally(() => setIsReconnectingAll(false));
          },
        },
        {
          id: 'lock-screen',
          label: 'Khóa lớp',
          icon: 'lock',
          iconClassName: 'text-light-error',
          onClick: () =>
            setConfirmModal({
              actionName: 'Khóa màn hình toàn bộ Tablet lớp học',
              commandType: 'LOCK_DEVICE',
            }),
        },
        {
          id: 'unlock-screen',
          label: 'Mở khóa',
          icon: 'lock_open',
          iconClassName: 'text-success',
          onClick: () =>
            setConfirmModal({
              actionName: 'Mở khóa màn hình qua MAC Wi-Fi',
              commandType: 'UNLOCK_DEVICE',
            }),
        },
        {
          id: 'export-dev',
          label: 'CSV',
          icon: 'download',
          onClick: handleExportCsv,
        },
      ],
      rightSlot: (
        <div className="inline-flex rounded border border-light-outline-variant bg-light-surface-container-low p-0.5">
          <button
            type="button"
            aria-label="Chế độ bảng"
            aria-pressed={viewMode === 'table'}
            onClick={() => setViewMode('table')}
            className={cn(
              'px-2 py-0.5 rounded-sm transition-colors',
              viewMode === 'table'
                ? 'bg-light-surface text-accent shadow-sm'
                : 'text-light-on-surface-variant hover:text-light-on-surface',
            )}
          >
            <MaterialIcon name="table_rows" size={15} />
          </button>
          <button
            type="button"
            aria-label="Chế độ lưới"
            aria-pressed={viewMode === 'grid'}
            onClick={() => setViewMode('grid')}
            className={cn(
              'px-2 py-0.5 rounded-sm transition-colors',
              viewMode === 'grid'
                ? 'bg-light-surface text-accent shadow-sm'
                : 'text-light-on-surface-variant hover:text-light-on-surface',
            )}
          >
            <MaterialIcon name="grid_view" size={15} />
          </button>
        </div>
      ),
    });
    return () => setToolbarConfig(null);
  }, [isReconnectingAll, viewMode, filteredDevices.length]);

  const handleDeviceEnrolled = async (deviceData: {
    ipAddress?: string;
    macAddress?: string;
    name: string;
    classCode: string;
    model?: string;
  }) => {
    const res = await fetch(`${API_BASE_URL}/devices/pre-register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ipAddress: deviceData.ipAddress,
        macAddress: deviceData.macAddress,
        androidId: deviceData.macAddress || deviceData.ipAddress,
        serialNumber: deviceData.macAddress || deviceData.ipAddress,
        name: deviceData.name,
        classCode: deviceData.classCode || (selectedClassFilter !== 'ALL' ? selectedClassFilter : '6A1'),
        isOnline: true,
        model: deviceData.model || 'Teclast P30 (P30_ROW)',
        batteryLevel: 91,
      }),
    });
    if (!res.ok) {
      const errJson = await res.json().catch(() => null);
      throw new Error(errJson?.message || 'Không thể đăng ký thiết bị');
    }
    await refreshFleet();
  };

  const handleOpenEditDevice = (device: FleetDeviceItem) => {
    setEditingDevice(device);
    setEditName(device.name || '');
    setEditClassCode(device.classCode || '6A1');
    setEditIpAddress(device.ipAddress || '');
    setEditMacAddress(device.macAddress || device.androidId || device.serialNumber || '');
    setEditModel(device.model || 'Teclast P30 (P30_ROW)');
    setEditError(null);
    setEditProbeSuccess(null);
  };

  const handleTestEditConnection = async () => {
    if (!editingDevice) return;
    const target = editMacAddress.trim() || editIpAddress.trim();
    if (!target) {
      setEditError('Vui lòng nhập Địa chỉ MAC Wi-Fi hoặc IP để test kết nối');
      return;
    }
    setIsTestingEditConn(true);
    setEditError(null);
    setEditProbeSuccess(null);
    try {
      const res = await fetch(`${API_BASE_URL}/devices/reconnect`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ deviceId: editingDevice.id, target }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.message || 'Không thể kiểm tra kết nối');
      if (json.data?.ipAddress) setEditIpAddress(json.data.ipAddress);
      if (json.data?.macAddress) setEditMacAddress(json.data.macAddress);
      setEditProbeSuccess(
        json.data?.message ||
          `Kết nối thành công (${json.data?.latencyMs ?? 2}ms) — IP: ${json.data?.ipAddress || editIpAddress}`,
      );
      await refreshFleet();
    } catch (err: unknown) {
      setEditError(err instanceof Error ? err.message : 'Lỗi khi test kết nối');
    } finally {
      setIsTestingEditConn(false);
    }
  };

  const handleSaveEditDevice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingDevice) return;
    if (!editName.trim()) {
      setEditError('Tên thiết bị không được để trống');
      return;
    }
    setIsSavingEdit(true);
    setEditError(null);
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
      if (!res.ok) {
        const errJson = await res.json().catch(() => null);
        throw new Error(errJson?.message || 'Không thể lưu thay đổi thiết bị');
      }
      setEditingDevice(null);
      await refreshFleet();
      showToast(`Đã cập nhật thông tin thiết bị ${editName.trim()}.`);
    } catch (err: unknown) {
      setEditError(err instanceof Error ? err.message : 'Lỗi kết nối máy chủ');
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleDeleteDevice = async (id: string, name: string) => {
    if (!window.confirm(`Xác nhận xóa máy "${name}" khỏi hệ thống?`)) return;
    try {
      const res = await fetch(`${API_BASE_URL}/devices/pre-register/${id}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        await refreshFleet();
        showToast(`Đã xóa thiết bị ${name}.`);
      }
    } catch {
      showToast('Không thể xóa thiết bị.');
    }
  };

  const handleConfirmDispatch = async () => {
    if (!confirmModal) return;
    const isUnlock = confirmModal.commandType === 'UNLOCK_DEVICE';
    const cleanPin = classroomPin.trim().replace(/[^0-9]/g, '');
    await toggleClassroomLock(!isUnlock, isUnlock ? cleanPin : undefined);
    if (isUnlock && cleanPin && rememberPin) {
      localStorage.setItem('classroom_unlock_pin', cleanPin);
      setClassroomPinState(cleanPin);
    }
    setConfirmModal(null);
  };

  const toggleSelect = (id: string) => {
    setCheckedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAllPage = () => {
    const pageIds = paginatedDevices.map((d) => d.id);
    const allSelected = pageIds.length > 0 && pageIds.every((id) => checkedIds.has(id));
    setCheckedIds((prev) => {
      const next = new Set(prev);
      if (allSelected) {
        for (const id of pageIds) next.delete(id);
      } else {
        for (const id of pageIds) next.add(id);
      }
      return next;
    });
  };

  const handleSyncChecked = async () => {
    const targets = devices.filter((d) => checkedIds.has(d.id));
    for (const dev of targets) {
      await reconnectSingleDevice(dev);
    }
  };

  const columns: DataTableColumn<FleetDeviceItem>[] = [
    {
      key: 'id',
      header: 'ID / IP',
      sorted: 'asc',
      cellClassName: 'whitespace-nowrap',
      render: (d) => (
        <span className="font-mono text-mono-sm text-accent tabular-nums">
          {d.ipAddress || d.macAddress || d.id.slice(0, 10)}
        </span>
      ),
    },
    {
      key: 'model',
      header: 'Thiết bị / Mẫu máy',
      render: (d) => (
        <div className="flex flex-col max-w-[165px]">
          <span className="font-body text-body-md font-medium text-light-on-surface truncate">
            {d.name}
          </span>
          <span className="font-body text-body-sm text-light-on-surface-variant truncate">
            {d.model}
          </span>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Trạng thái',
      cellClassName: 'whitespace-nowrap',
      render: (d) => {
        const lowBat = typeof d.batteryLevel === 'number' && d.batteryLevel > 0 && d.batteryLevel < 20;
        if (d.status === 'ONLINE' && lowBat) {
          return <StatusBadge tone="low-bat" label="Pin yếu" showDot />;
        }
        if (d.status === 'ONLINE') {
          return <StatusBadge tone="online" label="Trực tuyến" showDot />;
        }
        return (
          <StatusBadge
            tone="offline"
            label={d.status === 'PENDING_DETECTION' ? 'Chờ dò' : 'Ngoại tuyến'}
            showDot
          />
        );
      },
    },
    {
      key: 'battery',
      header: 'Pin',
      cellClassName: 'whitespace-nowrap',
      render: (d) => (
        <span
          className={cn(
            'font-mono text-mono-sm tabular-nums',
            typeof d.batteryLevel === 'number' && d.batteryLevel < 20
              ? 'text-warning'
              : 'text-light-on-surface',
          )}
        >
          {typeof d.batteryLevel === 'number' ? `${d.batteryLevel}%` : '—'}
        </span>
      ),
    },
    {
      key: 'classCode',
      header: 'Lớp',
      cellClassName: 'whitespace-nowrap',
      render: (d) => (
        <span className="font-body text-body-sm text-light-on-surface">
          {d.classCode === 'KHO' ? 'Kho chung' : `Lớp ${d.classCode}`}
        </span>
      ),
    },
    {
      key: 'adb',
      header: 'Kênh ADB',
      cellClassName: 'whitespace-nowrap',
      render: (d) => (
        <span className="font-mono text-mono-xs text-light-on-surface-variant">
          {d.adbConnected ? 'ADB Wi-Fi' : 'Chưa ghép'}
        </span>
      ),
    },
    {
      key: 'lastSeen',
      header: 'Cập nhật',
      cellClassName: 'whitespace-nowrap',
      render: (d) => (
        <span className="font-mono text-mono-xs text-light-on-surface-variant tabular-nums">
          {d.lastSeen || '—'}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Thao tác',
      cellClassName: 'whitespace-nowrap',
      render: (d) => (
        <div
          className="inline-flex items-center gap-1"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            disabled={reconnectingId === d.id}
            onClick={() => {
              setReconnectingId(d.id);
              void reconnectSingleDevice(d).finally(() => setReconnectingId(null));
            }}
            title="Kiểm tra & Reconnect ADB"
            className="px-2 py-0.5 rounded border border-light-outline-variant bg-light-surface hover:bg-light-surface-container font-label text-label-sm text-accent inline-flex items-center gap-1"
          >
            <MaterialIcon
              name="sync"
              size={13}
              className={reconnectingId === d.id ? 'animate-spin' : undefined}
            />
            <span>Test</span>
          </button>
          <button
            type="button"
            onClick={() => handleOpenEditDevice(d)}
            title="Chỉnh sửa thiết bị"
            className="p-1 rounded border border-light-outline-variant bg-light-surface hover:bg-light-surface-container text-light-on-surface-variant hover:text-light-on-surface"
          >
            <MaterialIcon name="edit" size={14} />
          </button>
          <button
            type="button"
            onClick={() => void handleDeleteDevice(d.id, d.name)}
            title="Xóa thiết bị"
            className="p-1 rounded border border-light-outline-variant bg-light-surface hover:bg-light-error-container text-light-on-surface-variant hover:text-light-error"
          >
            <MaterialIcon name="delete" size={14} />
          </button>
        </div>
      ),
    },
  ];

  const onlineCount = devices.filter((d) => d.status === 'ONLINE').length;

  return (
    <div className="flex flex-col gap-gutter-md">
      {/* Search, Faceted Filters & Bulk Actions Bar */}
      <div className="flex flex-col gap-gutter-xs bg-light-surface border border-light-outline-variant rounded px-gutter-md py-2">
        <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
          <div className="flex flex-wrap items-center gap-gutter-sm">
            <Input
              leadingIcon="search"
              type="search"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setCurrentPage(1);
              }}
              aria-label="Lọc thiết bị"
              placeholder="Lọc theo tên, IP, MAC, lớp..."
              containerClassName="w-60"
            />
            <Select
              aria-label="Lọc theo trạng thái"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setCurrentPage(1);
              }}
            >
              <option value="ALL">Tất cả trạng thái ({devices.length})</option>
              <option value="ONLINE">Trực tuyến ({onlineCount})</option>
              <option value="OFFLINE">Ngoại tuyến ({devices.length - onlineCount})</option>
              <option value="LOW_BAT">Pin yếu (&lt;20%)</option>
            </Select>
            <Select
              aria-label="Lọc theo lớp học"
              value={selectedClassFilter}
              onChange={(e) => {
                setSelectedClassFilter(e.target.value);
                setCurrentPage(1);
              }}
            >
              <option value="ALL">Tất cả lớp & Kho máy</option>
              <option value="KHO">Kho thiết bị dùng chung</option>
              <option value="6A1">Lớp 6A1</option>
              <option value="6A2">Lớp 6A2</option>
              <option value="7A1">Lớp 7A1</option>
              <option value="8A1">Lớp 8A1</option>
            </Select>
          </div>
          <span className="font-mono text-mono-xs text-light-on-surface-variant whitespace-nowrap">
            {filteredDevices.length} thiết bị · Bấm vào dòng để xem Inspector
          </span>
        </div>

        {/* Bulk Action Indicator Bar */}
        {checkedIds.size > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 px-gutter-sm py-1 rounded bg-accent-container text-on-accent-container">
            <span className="font-label text-label-sm whitespace-nowrap">
              Đã chọn {checkedIds.size} thiết bị
            </span>
            <div className="flex items-center gap-gutter-xs">
              <button
                type="button"
                onClick={() => void handleSyncChecked()}
                className="px-2 py-0.5 rounded bg-light-surface text-light-on-surface hover:bg-light-surface-container font-label text-label-sm whitespace-nowrap"
              >
                Đồng bộ máy đã chọn
              </button>
              <button
                type="button"
                onClick={() =>
                  setConfirmModal({
                    actionName: 'Khóa màn hình thiết bị đã chọn',
                    commandType: 'LOCK_DEVICE',
                  })
                }
                className="px-2 py-0.5 rounded bg-light-surface text-light-on-surface hover:bg-light-surface-container font-label text-label-sm whitespace-nowrap"
              >
                Khóa màn hình
              </button>
              <button
                type="button"
                onClick={() => setCheckedIds(new Set())}
                className="px-2 py-0.5 rounded bg-light-surface text-light-on-surface hover:bg-light-surface-container font-label text-label-sm whitespace-nowrap"
              >
                Bỏ chọn
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Table or Compact Grid */}
      {viewMode === 'table' ? (
        <DataTable
          rows={paginatedDevices}
          columns={columns}
          getRowId={(d) => d.id}
          selectedIds={checkedIds}
          activeRowId={selectedDevice?.id ?? null}
          onToggleSelect={toggleSelect}
          onToggleSelectAll={toggleSelectAllPage}
          onRowClick={(d) => setSelectedDevice(d)}
          emptyState="Không có thiết bị nào khớp bộ lọc. Nhấn 'Thêm Thiết bị (QR / Wi-Fi)' để ghép nối Tablet."
          pagination={{
            page: safePage,
            totalPages,
            totalItems: filteredDevices.length,
            pageSize: PAGE_SIZE,
            itemLabel: 'thiết bị',
            onPageChange: setCurrentPage,
          }}
        />
      ) : (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-gutter-md">
          {paginatedDevices.map((d) => {
            const isOnline = d.status === 'ONLINE';
            const isActive = selectedDevice?.id === d.id;
            return (
              <div
                key={d.id}
                onClick={() => setSelectedDevice(d)}
                className={cn(
                  'p-gutter-md rounded border bg-light-surface cursor-pointer flex flex-col gap-2 transition-colors',
                  isActive
                    ? 'border-accent bg-accent-container/20'
                    : 'border-light-outline-variant hover:bg-light-surface-container-low',
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-title text-title-sm text-light-on-surface truncate">
                      {d.name}
                    </div>
                    <div className="font-mono text-mono-xs text-light-on-surface-variant truncate">
                      {d.ipAddress || d.macAddress || d.id}
                    </div>
                  </div>
                  <StatusBadge
                    tone={isOnline ? 'online' : 'offline'}
                    label={isOnline ? 'Online' : 'Offline'}
                    showDot
                  />
                </div>
                <div className="flex items-center justify-between pt-1.5 border-t border-light-outline-variant font-mono text-mono-xs text-light-on-surface-variant">
                  <span>{d.classCode === 'KHO' ? 'Kho chung' : `Lớp ${d.classCode}`}</span>
                  <span>{typeof d.batteryLevel === 'number' ? `${d.batteryLevel}%` : '—'}</span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* QR Pairing Modal */}
      {showEnrollModal && (
        <DeviceQrPairingModal
          isOpen={showEnrollModal}
          onClose={() => setShowEnrollModal(false)}
          onDeviceEnrolled={handleDeviceEnrolled}
          defaultClassCode={selectedClassFilter !== 'ALL' ? selectedClassFilter : '6A1'}
        />
      )}

      {/* Lock / Unlock + PIN Confirmation Modal */}
      <Modal
        isOpen={Boolean(confirmModal)}
        onClose={() => setConfirmModal(null)}
        title={confirmModal?.actionName || 'Xác nhận lệnh'}
        subtitle="Phát lệnh trực tiếp tới các Tablet kết nối ADB Wi-Fi"
        icon={confirmModal?.commandType === 'UNLOCK_DEVICE' ? 'lock_open' : 'lock'}
      >
        <div className="space-y-4">
          {confirmModal?.commandType === 'UNLOCK_DEVICE' && (
            <div className="p-3 rounded border border-light-outline-variant bg-light-surface-container-low space-y-2">
              <label className="block font-label text-label-sm text-light-on-surface">
                Mã PIN màn hình khóa Tablet (để trống nếu không đặt PIN)
              </label>
              <div className="relative flex items-center">
                <input
                  type={showPinText ? 'text' : 'password'}
                  inputMode="numeric"
                  value={classroomPin}
                  onChange={(e) =>
                    setClassroomPinState(e.target.value.replace(/[^0-9]/g, ''))
                  }
                  placeholder="Ví dụ: 1234"
                  className="w-full px-3 py-1.5 pr-9 rounded border border-light-outline-variant bg-light-surface font-mono text-mono-sm"
                />
                <button
                  type="button"
                  onClick={() => setShowPinText((v) => !v)}
                  className="absolute right-2 text-light-on-surface-variant hover:text-light-on-surface"
                >
                  <MaterialIcon name={showPinText ? 'visibility_off' : 'visibility'} size={16} />
                </button>
              </div>
              <label className="flex items-center gap-2 font-body text-body-sm text-light-on-surface-variant cursor-pointer">
                <input
                  type="checkbox"
                  checked={rememberPin}
                  onChange={(e) => setRememberPin(e.target.checked)}
                  className="rounded-sm border-light-outline text-accent"
                />
                <span>Lưu mã PIN cho cả lớp trên máy chủ</span>
              </label>
            </div>
          )}

          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setConfirmModal(null)}>
              Hủy bỏ
            </Button>
            <Button
              variant={confirmModal?.commandType === 'LOCK_DEVICE' ? 'danger' : 'primary'}
              icon="send"
              onClick={() => void handleConfirmDispatch()}
            >
              Thực thi lệnh ngay
            </Button>
          </div>
        </div>
      </Modal>

      {/* Edit Device Modal */}
      <Modal
        isOpen={Boolean(editingDevice)}
        onClose={() => setEditingDevice(null)}
        title={`Chỉnh sửa Thiết bị: ${editingDevice?.name || ''}`}
        subtitle="Cập nhật tên gợi nhớ, lớp học và địa chỉ Wi-Fi / MAC"
        icon="edit"
      >
        <form onSubmit={handleSaveEditDevice} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-label text-label-sm text-light-on-surface mb-1">
                Tên thiết bị
              </label>
              <Input value={editName} onChange={(e) => setEditName(e.target.value)} required />
            </div>
            <div>
              <label className="block font-label text-label-sm text-light-on-surface mb-1">
                Phân bổ Lớp
              </label>
              <Select
                value={editClassCode}
                onChange={(e) => setEditClassCode(e.target.value)}
                className="w-full"
              >
                <option value="KHO">Kho thiết bị dùng chung</option>
                <option value="6A1">Lớp 6A1</option>
                <option value="6A2">Lớp 6A2</option>
                <option value="7A1">Lớp 7A1</option>
                <option value="8A1">Lớp 8A1</option>
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-label text-label-sm text-light-on-surface mb-1">
                IP Wi-Fi
              </label>
              <Input
                value={editIpAddress}
                onChange={(e) => setEditIpAddress(e.target.value)}
                placeholder="192.168.x.x"
              />
            </div>
            <div>
              <label className="block font-label text-label-sm text-light-on-surface mb-1">
                Địa chỉ MAC / Serial
              </label>
              <Input
                value={editMacAddress}
                onChange={(e) => setEditMacAddress(e.target.value)}
              />
            </div>
          </div>

          <div>
            <label className="block font-label text-label-sm text-light-on-surface mb-1">
              Mẫu thiết bị
            </label>
            <Input value={editModel} onChange={(e) => setEditModel(e.target.value)} />
          </div>

          {editError && (
            <div className="p-2 rounded bg-light-error-container text-light-on-error-container text-body-sm">
              {editError}
            </div>
          )}
          {editProbeSuccess && (
            <div className="p-2 rounded bg-success-container text-on-success-container text-body-sm">
              {editProbeSuccess}
            </div>
          )}

          <div className="flex items-center justify-between pt-2 border-t border-light-outline-variant">
            <Button
              variant="secondary"
              icon="wifi_find"
              disabled={isTestingEditConn}
              onClick={() => void handleTestEditConnection()}
            >
              {isTestingEditConn ? 'Đang kiểm tra...' : 'Test Kết nối'}
            </Button>
            <div className="flex items-center gap-2">
              <Button variant="secondary" onClick={() => setEditingDevice(null)}>
                Hủy
              </Button>
              <Button type="submit" variant="primary" icon="save" disabled={isSavingEdit}>
                {isSavingEdit ? 'Đang lưu...' : 'Lưu thay đổi'}
              </Button>
            </div>
          </div>
        </form>
      </Modal>
    </div>
  );
}
