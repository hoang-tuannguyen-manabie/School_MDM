import React, { useCallback, useEffect, useState } from 'react';
import { cn } from '@school-mdm/ui';
import { API_BASE_URL } from '../config/api';
import { AppDeviceIcon } from '../components/AppDeviceIcon';
import { ChromeBrowsingManager } from '../components/ChromeBrowsingManager';
import { useWorkspace } from '../context/WorkspaceContext';
import {
  Button,
  DataTable,
  Input,
  Modal,
  Select,
  StatusBadge,
  type DataTableColumn,
} from '../components/ui';

const PAGE_SIZE = 10;

export interface ApplicationItem {
  id: string;
  packageName: string;
  name: string;
  category: string;
  versionName: string;
  versionCode: number;
  isApproved: boolean;
  isMandatory: boolean;
  description: string | null;
  createdAt: string;
  updatedAt: string;
}

const CATEGORY_LABELS: Record<string, string> = {
  AI_ASSISTANT: 'Trợ lý AI',
  DESIGN_EDUCATION: 'Thiết kế & Sáng tạo',
  EDUCATION: 'Học tập & Học liệu',
  BROWSER: 'Trình duyệt & Tìm kiếm',
  TOOLS: 'Công cụ học tập',
  COMMUNICATION: 'Liên lạc & Họp',
  MEDIA: 'Đa phương tiện (Media)',
  GAMES_STORE: 'Trò chơi & Chợ App',
  SYSTEM: 'Hệ thống & Phần cứng',
};

export function ApplicationsManagementView(): React.ReactElement {
  const { setToolbarConfig, recordCommand, refreshFleet, showToast: pushGlobalToast } =
    useWorkspace();

  const [apps, setApps] = useState<ApplicationItem[]>([]);
  const [activeKioskApp, setActiveKioskApp] = useState<ApplicationItem | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [currentPage, setCurrentPage] = useState(1);

  const [showAddModal, setShowAddModal] = useState(false);
  const [newPkg, setNewPkg] = useState('');
  const [newName, setNewName] = useState('');
  const [newCategory, setNewCategory] = useState('EDUCATION');
  const [newDesc, setNewDesc] = useState('');
  const [isSubmittingAdd, setIsSubmittingAdd] = useState(false);

  const showToast = useCallback(
    (msg: string) => {
      pushGlobalToast(msg);
    },
    [pushGlobalToast],
  );

  const loadData = useCallback(async () => {
    setIsLoading(true);
    try {
      const [appsRes, kioskRes] = await Promise.all([
        fetch(`${API_BASE_URL}/applications`),
        fetch(`${API_BASE_URL}/applications/kiosk`),
      ]);
      if (appsRes.ok) {
        const json = await appsRes.json();
        if (json.data && Array.isArray(json.data)) setApps(json.data);
      }
      if (kioskRes.ok) {
        const json = await kioskRes.json();
        setActiveKioskApp(json.data?.activeKioskApp ?? null);
      }
    } catch {
      // Backend temporarily unavailable
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleSyncFromTablet = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await fetch(`${API_BASE_URL}/applications/sync-tablet`, {
        method: 'POST',
      });
      if (res.ok) {
        const json = await res.json();
        const payload = json.data;
        if (payload?.apps && Array.isArray(payload.apps)) {
          setApps(payload.apps);
          setCurrentPage(1);
        }
        const msg = payload?.syncedFromHardware
          ? `Đã quét & đồng bộ ${payload.totalApps} ứng dụng trực tiếp từ Tablet (${payload.adbSerial}).`
          : `Đã tải danh mục ${payload?.totalApps ?? apps.length} ứng dụng chuẩn của Teclast P30.`;
        recordCommand({
          commandType: 'SYNC_TABLET_APPS',
          target: payload?.adbSerial || 'Teclast P30',
          status: 'SUCCESS',
          detail: msg,
        });
        showToast(msg);
        void refreshFleet();
      }
    } catch {
      recordCommand({
        commandType: 'SYNC_TABLET_APPS',
        target: 'Tablet ADB',
        status: 'FAILED',
        detail: 'Không thể đồng bộ ứng dụng từ Tablet',
      });
      showToast('Không thể kết nối máy chủ để đồng bộ danh mục ứng dụng.');
    } finally {
      setIsLoading(false);
    }
  }, [apps.length, recordCommand, refreshFleet, showToast]);

  const handleToggleApproval = async (app: ApplicationItem) => {
    try {
      const res = await fetch(`${API_BASE_URL}/applications/${app.id}/toggle-approval`, {
        method: 'PATCH',
      });
      if (res.ok) {
        const json = await res.json();
        const updated = json.data as ApplicationItem;
        setApps((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
        recordCommand({
          commandType: updated.isApproved ? 'APPROVE_APP' : 'SUSPEND_APP',
          target: app.packageName,
          status: 'SUCCESS',
          detail: updated.isApproved
            ? `Cho phép ứng dụng ${app.name}`
            : `Khóa ứng dụng ${app.name}`,
        });
        showToast(
          updated.isApproved
            ? `Đã cho phép ứng dụng [${app.name}] trong tiết học.`
            : `Đã khóa ứng dụng [${app.name}] trên máy tính bảng.`,
        );
      }
    } catch {
      showToast('Lỗi khi cập nhật quyền ứng dụng.');
    }
  };

  const handleToggleKiosk = async (appId: string | null, appName?: string) => {
    try {
      const res = await fetch(`${API_BASE_URL}/applications/kiosk`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ appId }),
      });
      if (res.ok) {
        const json = await res.json();
        setActiveKioskApp(json.data?.activeKioskApp ?? null);
        await loadData();
        void refreshFleet();
        const msg =
          appId && appName
            ? `Đã ghim ứng dụng [${appName}] lên màn hình toàn bộ Tablet.`
            : 'Đã bỏ ghim Kiosk. Học sinh dùng các app được phê duyệt.';
        recordCommand({
          commandType: appId ? 'LOCK_KIOSK' : 'UNLOCK_KIOSK',
          target: appName || 'Toàn bộ Tablet',
          status: 'SUCCESS',
          detail: msg,
        });
        showToast(msg);
      }
    } catch {
      showToast('Lỗi khi chuyển đổi chế độ ghim ứng dụng.');
    }
  };

  useEffect(() => {
    setToolbarConfig({
      title: 'Ứng dụng & Ghim Kiosk',
      primaryButton: {
        label: isLoading ? 'Đang quét...' : `Đồng bộ từ Tablet (${apps.length})`,
        icon: 'sync',
        disabled: isLoading,
        onClick: () => void handleSyncFromTablet(),
      },
      buttons: [
        {
          id: 'add-custom-app',
          label: 'Thêm Ứng dụng',
          icon: 'add_box',
          onClick: () => setShowAddModal(true),
        },
        ...(activeKioskApp
          ? [
              {
                id: 'unpin-kiosk',
                label: 'Bỏ ghim Kiosk',
                icon: 'lock_open',
                iconClassName: 'text-warning',
                onClick: () => void handleToggleKiosk(null),
              },
            ]
          : []),
      ],
    });
    return () => setToolbarConfig(null);
  }, [isLoading, apps.length, activeKioskApp?.id]);

  const handleAddApp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPkg.trim()) return;
    setIsSubmittingAdd(true);
    try {
      const res = await fetch(`${API_BASE_URL}/applications/custom`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          packageName: newPkg.trim(),
          name: newName.trim() || newPkg.trim(),
          category: newCategory,
          description: newDesc.trim() || 'Ứng dụng cài đặt trên tablet',
        }),
      });
      if (res.ok) {
        setShowAddModal(false);
        setNewPkg('');
        setNewName('');
        setNewDesc('');
        showToast('Đã thêm ứng dụng vào danh mục quản lý thành công.');
        await loadData();
      }
    } catch {
      showToast('Lỗi khi thêm ứng dụng.');
    } finally {
      setIsSubmittingAdd(false);
    }
  };

  const filteredApps = apps.filter((app) => {
    const matchesSearch =
      app.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      app.packageName.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesCategory = categoryFilter === 'ALL' || app.category === categoryFilter;
    return matchesSearch && matchesCategory;
  });

  const totalPages = Math.max(1, Math.ceil(filteredApps.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedApps = filteredApps.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);
  const approvedCount = apps.filter((a) => a.isApproved).length;
  const blockedCount = apps.length - approvedCount;

  const columns: DataTableColumn<ApplicationItem>[] = [
    {
      key: 'name',
      header: 'Tên Ứng dụng & Mã gói',
      sorted: 'asc',
      render: (app) => {
        const isKiosk = activeKioskApp?.id === app.id;
        return (
          <div className="flex items-center gap-2.5">
            <AppDeviceIcon packageName={app.packageName} name={app.name} size="sm" />
            <div className="min-w-0">
              <div className="font-body text-body-md font-medium text-light-on-surface flex items-center gap-1.5">
                <span className="truncate">{app.name}</span>
                {isKiosk && <StatusBadge tone="acknowledged" label="Đang Ghim Kiosk" />}
              </div>
              <div className="font-mono text-mono-xs text-light-on-surface-variant truncate">
                {app.packageName}
              </div>
            </div>
          </div>
        );
      },
    },
    {
      key: 'category',
      header: 'Phân loại',
      cellClassName: 'whitespace-nowrap',
      render: (app) => (
        <span className="px-2 py-0.5 rounded border border-light-outline-variant bg-light-surface-container-low font-label text-label-sm text-light-on-surface-variant">
          {CATEGORY_LABELS[app.category] || app.category}
        </span>
      ),
    },
    {
      key: 'version',
      header: 'Phiên bản',
      cellClassName: 'whitespace-nowrap',
      render: (app) => (
        <span className="font-mono text-mono-xs text-light-on-surface-variant">
          v{app.versionName}
        </span>
      ),
    },
    {
      key: 'approval',
      header: 'Cho phép',
      cellClassName: 'whitespace-nowrap',
      render: (app) => (
        <button
          type="button"
          onClick={() => void handleToggleApproval(app)}
          className={cn(
            'inline-flex items-center gap-1.5 px-2.5 py-1 rounded border font-label text-label-sm transition-colors',
            app.isApproved
              ? 'bg-success-container text-on-success-container border-success/30 hover:opacity-90'
              : 'bg-light-error-container text-light-on-error-container border-light-error/30 hover:opacity-90',
          )}
        >
          {app.isApproved ? 'Được phép sử dụng' : 'Bị khóa trong lớp'}
        </button>
      ),
    },
    {
      key: 'kiosk',
      header: 'Chế độ Kiosk',
      cellClassName: 'whitespace-nowrap text-right',
      render: (app) => {
        const isKiosk = activeKioskApp?.id === app.id;
        return isKiosk ? (
          <Button variant="danger" compact onClick={() => void handleToggleKiosk(null)}>
            Bỏ ghim
          </Button>
        ) : (
          <Button
            variant="secondary"
            icon="push_pin"
            compact
            onClick={() => void handleToggleKiosk(app.id, app.name)}
          >
            Ghim App
          </Button>
        );
      },
    },
  ];

  return (
    <div className="flex flex-col gap-gutter-md">
      {/* Compact 3-Metric Strip + Kiosk Status */}
      <div className="grid grid-cols-12 gap-gutter-md">
        <div className="col-span-4 lg:col-span-3 bg-light-surface border border-light-outline-variant rounded p-gutter-md">
          <span className="font-label text-label-sm text-light-on-surface-variant uppercase">
            Tổng ứng dụng
          </span>
          <div className="font-headline text-headline-lg text-light-on-surface tabular-nums mt-0.5">
            {apps.length}
          </div>
          <span className="font-mono text-mono-xs text-light-on-surface-variant">
            Đồng bộ từ Teclast P30
          </span>
        </div>

        <div className="col-span-4 lg:col-span-3 bg-light-surface border border-light-outline-variant rounded p-gutter-md">
          <span className="font-label text-label-sm text-light-on-surface-variant uppercase">
            Được phép mở
          </span>
          <div className="font-headline text-headline-lg text-success tabular-nums mt-0.5">
            {approvedCount}
          </div>
          <span className="font-mono text-mono-xs text-success">Cho phép trong tiết</span>
        </div>

        <div className="col-span-4 lg:col-span-3 bg-light-surface border border-light-outline-variant rounded p-gutter-md">
          <span className="font-label text-label-sm text-light-on-surface-variant uppercase">
            Bị khóa
          </span>
          <div className="font-headline text-headline-lg text-light-error tabular-nums mt-0.5">
            {blockedCount}
          </div>
          <span className="font-mono text-mono-xs text-light-error">Chặn xao nhãng</span>
        </div>

        <div className="col-span-12 lg:col-span-3 bg-light-surface border border-light-outline-variant rounded p-gutter-md flex flex-col justify-between">
          <span className="font-label text-label-sm text-light-on-surface-variant uppercase">
            Trạng thái Kiosk
          </span>
          <div className="font-title text-title-sm text-accent truncate mt-0.5">
            {activeKioskApp ? `Đang ghim: ${activeKioskApp.name}` : 'Đa ứng dụng (Cho phép duyệt)'}
          </div>
          <span className="font-mono text-mono-xs text-light-on-surface-variant">
            {activeKioskApp ? activeKioskApp.packageName : 'Chưa ghim 1 app cố định'}
          </span>
        </div>
      </div>

      {/* Chrome & Web Browsing Control Manager */}
      <ChromeBrowsingManager onToast={showToast} />

      {/* Search & Category Filter Strip */}
      <div className="bg-light-surface border border-light-outline-variant rounded px-gutter-md py-2 flex flex-wrap items-center justify-between gap-gutter-sm">
        <div className="flex flex-wrap items-center gap-gutter-sm">
          <Input
            leadingIcon="search"
            type="search"
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setCurrentPage(1);
            }}
            placeholder="Tìm ứng dụng (ChatGPT, Canva, Chrome...)"
            containerClassName="w-64"
          />
          <Select
            value={categoryFilter}
            onChange={(e) => {
              setCategoryFilter(e.target.value);
              setCurrentPage(1);
            }}
          >
            <option value="ALL">Tất cả danh mục ({apps.length} App)</option>
            <option value="AI_ASSISTANT">Trợ lý AI</option>
            <option value="DESIGN_EDUCATION">Thiết kế & Sáng tạo</option>
            <option value="EDUCATION">Học tập & Học liệu</option>
            <option value="BROWSER">Trình duyệt & Tìm kiếm</option>
            <option value="TOOLS">Công cụ học tập</option>
            <option value="COMMUNICATION">Liên lạc & Họp</option>
            <option value="MEDIA">Đa phương tiện</option>
            <option value="GAMES_STORE">Trò chơi & Chợ App</option>
            <option value="SYSTEM">Hệ thống & Phần cứng</option>
          </Select>
        </div>
        <span className="font-mono text-mono-xs text-light-on-surface-variant">
          Hiển thị {filteredApps.length} ứng dụng
        </span>
      </div>

      {/* Selectable Applications DataTable */}
      <DataTable
        rows={paginatedApps}
        columns={columns}
        getRowId={(a) => a.id}
        activeRowId={activeKioskApp?.id ?? null}
        emptyState="Không tìm thấy ứng dụng phù hợp."
        pagination={{
          page: safePage,
          totalPages,
          totalItems: filteredApps.length,
          pageSize: PAGE_SIZE,
          itemLabel: 'ứng dụng',
          onPageChange: setCurrentPage,
        }}
      />

      {/* Add Custom App Modal */}
      <Modal
        isOpen={showAddModal}
        onClose={() => setShowAddModal(false)}
        title="Thêm Ứng dụng Mới vào Danh mục"
        subtitle="Đăng ký mã gói Android (Package Name) để kiểm soát quyền mở hoặc ghim Kiosk"
        icon="add_box"
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleAddApp} className="space-y-3">
          <div>
            <label className="block font-label text-label-sm text-light-on-surface mb-1">
              Mã gói ứng dụng (Package Name) *
            </label>
            <Input
              required
              value={newPkg}
              onChange={(e) => setNewPkg(e.target.value)}
              placeholder="Ví dụ: org.scratch.junior"
              className="font-mono"
            />
          </div>
          <div>
            <label className="block font-label text-label-sm text-light-on-surface mb-1">
              Tên hiển thị ứng dụng *
            </label>
            <Input
              required
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Ví dụ: ScratchJr"
            />
          </div>
          <div>
            <label className="block font-label text-label-sm text-light-on-surface mb-1">
              Phân loại ứng dụng
            </label>
            <Select
              value={newCategory}
              onChange={(e) => setNewCategory(e.target.value)}
              className="w-full"
            >
              <option value="EDUCATION">Học tập & Giáo dục</option>
              <option value="AI_ASSISTANT">Trợ lý AI</option>
              <option value="DESIGN_EDUCATION">Thiết kế sáng tạo</option>
              <option value="TOOLS">Công cụ học tập</option>
              <option value="MEDIA">Đa phương tiện</option>
            </Select>
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-light-outline-variant">
            <Button variant="secondary" onClick={() => setShowAddModal(false)}>
              Hủy
            </Button>
            <Button type="submit" variant="primary" icon="add" disabled={isSubmittingAdd}>
              {isSubmittingAdd ? 'Đang thêm...' : 'Thêm vào danh mục'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
