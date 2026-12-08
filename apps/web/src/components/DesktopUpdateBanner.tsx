import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Database,
  Download,
  FolderOpen,
  Monitor,
  RefreshCw,
  RotateCcw,
  Upload,
  X,
} from 'lucide-react';
import { API_BASE_URL } from '../config/api';

export interface DesktopUpdateStatus {
  state:
    | 'idle'
    | 'checking'
    | 'available'
    | 'not-available'
    | 'downloading'
    | 'downloaded'
    | 'error';
  version?: string;
  progress?: number;
  message?: string;
}

export interface DesktopAppInfo {
  version: string;
  platform: string;
  arch: string;
  isPackaged: boolean;
  dataDir: string;
  updateState: DesktopUpdateStatus;
}

interface SchoolMdmDesktopBridge {
  isDesktop: boolean;
  getAppInfo: () => Promise<DesktopAppInfo>;
  checkForUpdates: () => Promise<{ ok: boolean; error?: string }>;
  downloadUpdate: () => Promise<{ ok: boolean; error?: string }>;
  installUpdate: () => Promise<{ ok: boolean; error?: string }>;
  installLocalUpdateFile: () => Promise<{ ok: boolean; canceled?: boolean; error?: string }>;
  openDataFolder: () => Promise<string>;
  onUpdateStatus: (callback: (status: DesktopUpdateStatus) => void) => () => void;
}

declare global {
  interface Window {
    schoolMdmDesktop?: SchoolMdmDesktopBridge;
  }
}

export function DesktopUpdateBanner(): React.ReactElement | null {
  const bridge = typeof window !== 'undefined' ? window.schoolMdmDesktop : undefined;
  const [appInfo, setAppInfo] = useState<DesktopAppInfo | null>(null);
  const [updateStatus, setUpdateStatus] = useState<DesktopUpdateStatus>({ state: 'idle' });
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [showToast, setShowToast] = useState(false);
  const [dbConnected, setDbConnected] = useState<boolean | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!bridge?.isDesktop) return;

    let mounted = true;
    void bridge.getAppInfo().then((info) => {
      if (!mounted) return;
      setAppInfo(info);
      if (info?.updateState) {
        setUpdateStatus(info.updateState);
      }
    });

    const unsubscribe = bridge.onUpdateStatus((status) => {
      if (!mounted) return;
      setUpdateStatus(status);
      if (status.state === 'available' || status.state === 'downloaded') {
        setShowToast(true);
      }
    });

    const checkDbHealth = async () => {
      try {
        const res = await fetch(`${API_BASE_URL}/health`);
        if (!res.ok) return;
        const json = (await res.json()) as {
          database?: { connected?: boolean };
          data?: { database?: { connected?: boolean } };
        };
        const connected = json.database?.connected ?? json.data?.database?.connected;
        if (mounted && typeof connected === 'boolean') {
          setDbConnected(connected);
        }
      } catch {
        // Ignore transient health lookup failures
      }
    };

    void checkDbHealth();
    const timer = setInterval(() => void checkDbHealth(), 30000);

    return () => {
      mounted = false;
      clearInterval(timer);
      unsubscribe();
    };
  }, [bridge]);

  if (!bridge?.isDesktop) {
    return null;
  }

  const hasPendingUpdate =
    updateStatus.state === 'available' ||
    updateStatus.state === 'downloading' ||
    updateStatus.state === 'downloaded';

  const handleCheckOnline = async () => {
    setActionMessage(null);
    setUpdateStatus({ state: 'checking', message: 'Đang kiểm tra phiên bản mới...' });
    const res = await bridge.checkForUpdates();
    if (!res.ok && res.error) {
      setActionMessage(res.error);
    }
  };

  const handleDownloadOnline = async () => {
    setActionMessage(null);
    const res = await bridge.downloadUpdate();
    if (!res.ok && res.error) {
      setActionMessage(res.error);
    }
  };

  const handleInstallOnline = async () => {
    setActionMessage(null);
    const res = await bridge.installUpdate();
    if (!res.ok && res.error) {
      setActionMessage(res.error);
    }
  };

  const handleInstallLocalExe = async () => {
    setActionMessage(null);
    const res = await bridge.installLocalUpdateFile();
    if (!res.ok && !res.canceled && res.error) {
      setActionMessage(res.error);
    }
  };

  return (
    <>
      {showToast && hasPendingUpdate && !isModalOpen && (
        <div className="fixed bottom-16 right-4 z-50 max-w-sm rounded-xl border border-indigo-200 bg-white p-3.5 shadow-xl">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <Download className="h-4 w-4 text-indigo-600 shrink-0" />
              <span>
                {updateStatus.state === 'downloaded'
                  ? `Bản cập nhật v${updateStatus.version || ''} đã sẵn sàng`
                  : `Có phiên bản mới v${updateStatus.version || ''}`}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setShowToast(false)}
              className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <p className="mt-1 text-xs text-slate-600">
            {updateStatus.state === 'downloaded'
              ? 'Nhấn để khởi động lại và áp dụng bản cập nhật.'
              : updateStatus.state === 'downloading'
                ? `Đang tải xuống: ${Math.round(updateStatus.progress || 0)}%`
                : 'Mở bảng cập nhật để tải hoặc cài từ file .exe.'}
          </p>
          <div className="mt-2.5 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setIsModalOpen(true)}
              className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              Xem cập nhật
            </button>
          </div>
        </div>
      )}

      <button
        type="button"
        onClick={() => setIsModalOpen(true)}
        className="fixed bottom-3.5 right-4 z-40 flex items-center gap-2 rounded-full border border-slate-300 bg-white/95 px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-md backdrop-blur hover:border-indigo-400 hover:text-indigo-700 transition"
        title="Quản lý ứng dụng Desktop & cập nhật phiên bản"
      >
        <Monitor className="h-3.5 w-3.5 text-indigo-600" />
        <span>Desktop v{appInfo?.version || '0.1.0'}</span>
        {dbConnected !== null && (
          <span
            className={`inline-block h-2 w-2 rounded-full ${
              dbConnected ? 'bg-emerald-500' : 'bg-amber-500'
            }`}
            title={dbConnected ? 'Đã kết nối Database gốc Supabase' : 'Đang dùng bộ nhớ đệm cục bộ'}
          />
        )}
        {hasPendingUpdate && (
          <span className="rounded-full bg-indigo-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
            Update
          </span>
        )}
      </button>

      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
                  <Monitor className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Ứng dụng Desktop & Cập nhật
                  </h3>
                  <p className="text-xs text-slate-500">
                    Phiên bản hiện tại: v{appInfo?.version || '0.1.0'} ({appInfo?.arch || 'x64'})
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4 p-5 text-sm">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-semibold text-slate-800">
                    <Database className="h-4 w-4 text-indigo-600" />
                    <span>Kho dữ liệu chung (Supabase Database)</span>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ${
                      dbConnected
                        ? 'bg-emerald-100 text-emerald-700'
                        : 'bg-amber-100 text-amber-700'
                    }`}
                  >
                    <CheckCircle2 className="h-3 w-3" />
                    {dbConnected ? 'Đang kết nối chung' : 'Chưa kết nối / Dự phòng'}
                  </span>
                </div>
                <p className="mt-1.5 text-xs text-slate-600">
                  Mọi máy tính giáo viên dùng chung kho thiết bị, lớp học và ứng dụng trên
                  Database gốc. Điều khiển ADB Wi-Fi thực hiện trực tiếp trong mạng lớp học.
                </p>
                {appInfo?.dataDir && (
                  <button
                    type="button"
                    onClick={() => void bridge.openDataFolder()}
                    className="mt-2.5 inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                  >
                    <FolderOpen className="h-3.5 w-3.5 text-slate-500" />
                    <span>Mở thư mục cấu hình cục bộ</span>
                  </button>
                )}
              </div>

              <div className="rounded-xl border border-slate-200 p-3.5 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-800">Cập nhật phần mềm</span>
                  <span className="text-xs font-medium text-slate-500">
                    {updateStatus.state === 'idle' && 'Sẵn sàng'}
                    {updateStatus.state === 'checking' && 'Đang kiểm tra...'}
                    {updateStatus.state === 'available' &&
                      `Có bản mới v${updateStatus.version || ''}`}
                    {updateStatus.state === 'downloading' &&
                      `Đang tải ${Math.round(updateStatus.progress || 0)}%`}
                    {updateStatus.state === 'downloaded' &&
                      `Đã tải v${updateStatus.version || ''}`}
                    {updateStatus.state === 'not-available' && 'Đang ở bản mới nhất'}
                    {updateStatus.state === 'error' && 'Không kiểm tra được online'}
                  </span>
                </div>

                {updateStatus.state === 'downloading' && (
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full bg-indigo-600 transition-all duration-300"
                      style={{ width: `${Math.min(100, Math.round(updateStatus.progress || 0))}%` }}
                    />
                  </div>
                )}

                {(updateStatus.message || actionMessage) && (
                  <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
                    {actionMessage || updateStatus.message}
                  </p>
                )}

                <div className="flex flex-wrap gap-2">
                  {updateStatus.state === 'available' && (
                    <button
                      type="button"
                      onClick={() => void handleDownloadOnline()}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>Tải bản cập nhật v{updateStatus.version}</span>
                    </button>
                  )}

                  {updateStatus.state === 'downloaded' && (
                    <button
                      type="button"
                      onClick={() => void handleInstallOnline()}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>Khởi động lại & cài đặt ngay</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => void handleCheckOnline()}
                    disabled={
                      updateStatus.state === 'checking' || updateStatus.state === 'downloading'
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${
                        updateStatus.state === 'checking' ? 'animate-spin' : ''
                      }`}
                    />
                    <span>Kiểm tra cập nhật online</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleInstallLocalExe()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    <span>Cài từ file cập nhật (.exe)</span>
                  </button>
                </div>

                <p className="text-[11px] text-slate-500">
                  Khi tải file <code>.exe</code> phiên bản mới về máy, bạn có thể chọn file trực
                  tiếp ở nút trên hoặc chạy trực tiếp file cài đặt — dữ liệu thiết bị & Database
                  vẫn được giữ nguyên.
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
