import React, { useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useWorkspace } from '../context/WorkspaceContext';
import { MaterialIcon, StatusBadge } from '../components/ui';

export function AdminOverviewView(): React.ReactElement {
  const navigate = useNavigate();
  const {
    devices,
    provider,
    lastSyncAt,
    isRefreshingFleet,
    refreshFleet,
    reconnectAllDevices,
    commandHistory,
    setToolbarConfig,
    setSelectedClassroom,
    showToast,
  } = useWorkspace();

  const handleExportSnapshot = () => {
    const header = 'ID,Ten thiet bi,Lop,Trang thai,Pin(%),IP Wi-Fi,MAC,Dong bo cuoi';
    const rows = devices.map((d) =>
      [
        d.id,
        `"${(d.name || '').replace(/"/g, '""')}"`,
        d.classCode,
        d.status,
        d.batteryLevel ?? '',
        d.ipAddress ?? '',
        d.macAddress ?? '',
        d.lastSeen ?? '',
      ].join(','),
    );
    const blob = new Blob([[header, ...rows].join('\n')], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `school-mdm-devices-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    showToast(`Đã xuất danh sách ${devices.length} thiết bị ra file CSV.`);
  };

  useEffect(() => {
    setToolbarConfig({
      title: 'Tổng quan Vận hành',
      primaryButton: {
        label: isRefreshingFleet ? 'Đang đồng bộ...' : 'Đồng bộ Toàn đội máy',
        icon: 'sync',
        disabled: isRefreshingFleet,
        onClick: () => void reconnectAllDevices(),
      },
      buttons: [
        {
          id: 'refresh-telemetry',
          label: 'Làm mới Dữ liệu',
          icon: 'refresh',
          iconClassName: 'text-accent',
          onClick: () => void refreshFleet(),
        },
        {
          id: 'export-snapshot',
          label: 'Xuất Snapshot CSV',
          icon: 'download',
          iconClassName: 'text-light-on-surface-variant',
          onClick: handleExportSnapshot,
        },
      ],
    });
    return () => setToolbarConfig(null);
  }, [isRefreshingFleet, devices.length]);

  const totalCount = devices.length;
  const onlineDevices = devices.filter((d) => d.status === 'ONLINE');
  const onlineCount = onlineDevices.length;
  const offlineCount = devices.filter((d) => d.status === 'OFFLINE').length;
  const pendingDetectionCount = devices.filter((d) => d.status === 'PENDING_DETECTION').length;
  const lowBatteryOnlineCount = onlineDevices.filter(
    (d) => typeof d.batteryLevel === 'number' && d.batteryLevel > 0 && d.batteryLevel < 20,
  ).length;
  const healthyOnlineCount = Math.max(0, onlineCount - lowBatteryOnlineCount);

  const totalOffline = offlineCount + pendingDetectionCount;
  const onlinePct = totalCount > 0 ? ((onlineCount / totalCount) * 100).toFixed(1) : '0.0';
  const offlinePct = totalCount > 0 ? ((totalOffline / totalCount) * 100).toFixed(1) : '0.0';

  const pendingCmdCount = commandHistory.filter((c) => c.status === 'PENDING').length;
  const failedCmdCount = commandHistory.filter(
    (c) => c.status === 'FAILED' || c.status === 'TIMEOUT',
  ).length;

  const healthyBarPct = totalCount > 0 ? (healthyOnlineCount / totalCount) * 100 : 0;
  const lowBatBarPct = totalCount > 0 ? (lowBatteryOnlineCount / totalCount) * 100 : 0;
  const offlineBarPct = totalCount > 0 ? (offlineCount / totalCount) * 100 : 0;
  const pendingBarPct = totalCount > 0 ? (pendingDetectionCount / totalCount) * 100 : 0;

  const classroomRows = useMemo(() => {
    const classTeacherMap: Record<string, { name: string; teacher: string; room: string }> = {
      '6A1': { name: 'Lớp 6A1', teacher: 'Cô Nguyễn Lan Anh', room: 'Phòng 104 · Nhà A' },
      '6A2': { name: 'Lớp 6A2', teacher: 'Thầy Trần Quốc Bảo', room: 'Phòng 105 · Nhà A' },
      '7A1': { name: 'Lớp 7A1', teacher: 'Cô Phạm Thu Hà', room: 'Phòng 208 · Nhà B' },
      '8A1': { name: 'Lớp 8A1', teacher: 'Thầy Võ Đức Huy', room: 'Lab 02 · Nhà C' },
      KHO: { name: 'Kho thiết bị chung', teacher: 'Bộ phận Kỹ thuật', room: 'Phòng Thiết bị' },
    };

    const grouped = new Map<string, { code: string; total: number; online: number; active: number }>();
    for (const d of devices) {
      const code = d.classCode || 'KHO';
      const entry = grouped.get(code) ?? { code, total: 0, online: 0, active: 0 };
      entry.total += 1;
      if (d.status === 'ONLINE') entry.online += 1;
      if (d.isActive) entry.active += 1;
      grouped.set(code, entry);
    }

    if (grouped.size === 0) {
      return [
        { code: '6A1', name: 'Lớp 6A1', teacher: 'Cô Nguyễn Lan Anh', total: 0, online: 0, active: 0, room: 'Phòng 104' },
      ];
    }

    return Array.from(grouped.values()).map((g) => {
      const meta = classTeacherMap[g.code] ?? {
        name: g.code === 'KHO' ? 'Kho thiết bị chung' : `Lớp ${g.code}`,
        teacher: 'Giáo viên bộ môn',
        room: 'Phòng học',
      };
      return { ...g, ...meta };
    });
  }, [devices]);

  return (
    <div className="flex flex-col gap-gutter-lg">
      {/* Compact KPI Telemetry Strip (6 operational metrics) */}
      <section
        aria-label="Chỉ số vận hành thiết bị"
        className="grid grid-cols-3 2xl:grid-cols-6 gap-gutter-md"
      >
        <div className="bg-light-surface border border-light-outline-variant rounded p-gutter-md flex flex-col gap-1">
          <span className="font-label text-label-sm text-light-on-surface-variant uppercase whitespace-nowrap">
            Tổng thiết bị
          </span>
          <div className="flex items-center justify-between gap-2">
            <span className="font-headline text-headline-lg text-light-on-surface tabular-nums">
              {totalCount}
            </span>
            <span className="font-mono text-mono-xs text-light-on-surface-variant whitespace-nowrap">
              Android
            </span>
          </div>
        </div>

        <div className="bg-light-surface border border-light-outline-variant rounded p-gutter-md flex flex-col gap-1">
          <span className="font-label text-label-sm text-light-on-surface-variant uppercase whitespace-nowrap">
            Trực tuyến
          </span>
          <div className="flex items-center justify-between gap-2">
            <span className="font-headline text-headline-lg text-success tabular-nums">
              {onlineCount}
            </span>
            <span className="font-mono text-mono-xs text-success tabular-nums whitespace-nowrap">
              {onlinePct}%
            </span>
          </div>
        </div>

        <div className="bg-light-surface border border-light-outline-variant rounded p-gutter-md flex flex-col gap-1">
          <span className="font-label text-label-sm text-light-on-surface-variant uppercase whitespace-nowrap">
            Ngoại tuyến
          </span>
          <div className="flex items-center justify-between gap-2">
            <span className="font-headline text-headline-lg text-light-on-surface tabular-nums">
              {totalOffline}
            </span>
            <span className="font-mono text-mono-xs text-light-on-surface-variant tabular-nums whitespace-nowrap">
              {offlinePct}%
            </span>
          </div>
        </div>

        <div className="bg-light-surface border border-light-outline-variant rounded p-gutter-md flex flex-col gap-1">
          <span className="font-label text-label-sm text-light-on-surface-variant uppercase whitespace-nowrap">
            Cần chú ý
          </span>
          <div className="flex items-center justify-between gap-2">
            <span className="font-headline text-headline-lg text-warning tabular-nums">
              {lowBatteryOnlineCount}
            </span>
            <span className="font-mono text-mono-xs text-warning whitespace-nowrap">Pin yếu</span>
          </div>
        </div>

        <div className="bg-light-surface border border-light-outline-variant rounded p-gutter-md flex flex-col gap-1">
          <span className="font-label text-label-sm text-light-on-surface-variant uppercase whitespace-nowrap">
            Chờ lệnh
          </span>
          <div className="flex items-center justify-between gap-2">
            <span className="font-headline text-headline-lg text-pending tabular-nums">
              {pendingCmdCount}
            </span>
            <span className="font-mono text-mono-xs text-pending whitespace-nowrap">Hàng đợi</span>
          </div>
        </div>

        <div className="bg-light-surface border border-light-outline-variant rounded p-gutter-md flex flex-col gap-1">
          <span className="font-label text-label-sm text-light-on-surface-variant uppercase whitespace-nowrap">
            Lệnh lỗi
          </span>
          <div className="flex items-center justify-between gap-2">
            <span className="font-headline text-headline-lg text-light-error tabular-nums">
              {failedCmdCount}
            </span>
            <span className="font-mono text-mono-xs text-light-error whitespace-nowrap">
              Trong phiên
            </span>
          </div>
        </div>
      </section>

      {/* Fleet Distribution & Quick Actions Row (8 / 4 split) */}
      <section className="grid grid-cols-12 gap-gutter-md">
        <div className="col-span-12 xl:col-span-8 bg-light-surface border border-light-outline-variant rounded p-gutter-md flex flex-col gap-gutter-md">
          <div className="flex items-center justify-between">
            <h2 className="font-title text-title-sm text-light-on-surface">
              Phân bố Trạng thái Thiết bị
            </h2>
            <span className="font-mono text-mono-xs text-light-on-surface-variant">
              Cập nhật {lastSyncAt}
            </span>
          </div>

          <div className="w-full h-3 rounded-sm overflow-hidden flex bg-light-surface-container">
            {totalCount === 0 ? (
              <div className="bg-pending/40 h-full w-full" title="Chưa có thiết bị" />
            ) : (
              <>
                {healthyBarPct > 0 && (
                  <div
                    className="bg-success h-full"
                    style={{ width: `${healthyBarPct}%` }}
                    title={`Trực tuyến khỏe mạnh: ${healthyOnlineCount}`}
                  />
                )}
                {lowBatBarPct > 0 && (
                  <div
                    className="bg-warning h-full"
                    style={{ width: `${lowBatBarPct}%` }}
                    title={`Pin yếu (<20%): ${lowBatteryOnlineCount}`}
                  />
                )}
                {offlineBarPct > 0 && (
                  <div
                    className="bg-pending h-full"
                    style={{ width: `${offlineBarPct}%` }}
                    title={`Ngoại tuyến: ${offlineCount}`}
                  />
                )}
                {pendingBarPct > 0 && (
                  <div
                    className="bg-light-error h-full"
                    style={{ width: `${pendingBarPct}%` }}
                    title={`Chờ ghép nối: ${pendingDetectionCount}`}
                  />
                )}
              </>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-gutter-md pt-gutter-xs border-t border-light-outline-variant">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-sm bg-success shrink-0" />
              <div className="flex flex-col">
                <span className="font-label text-label-sm text-light-on-surface-variant">
                  Trực tuyến ổn định
                </span>
                <span className="font-mono text-mono-sm text-light-on-surface tabular-nums">
                  {healthyOnlineCount}
                </span>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-sm bg-warning shrink-0" />
              <div className="flex flex-col">
                <span className="font-label text-label-sm text-light-on-surface-variant whitespace-nowrap">
                  Pin yếu (&lt;20%)
                </span>
                <span className="font-mono text-mono-sm text-light-on-surface tabular-nums">
                  {lowBatteryOnlineCount}
                </span>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-sm bg-pending shrink-0" />
              <div className="flex flex-col">
                <span className="font-label text-label-sm text-light-on-surface-variant whitespace-nowrap">
                  Ngoại tuyến
                </span>
                <span className="font-mono text-mono-sm text-light-on-surface tabular-nums">
                  {offlineCount}
                </span>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-sm bg-light-error shrink-0" />
              <div className="flex flex-col">
                <span className="font-label text-label-sm text-light-on-surface-variant whitespace-nowrap">
                  Chờ dò kết nối
                </span>
                <span className="font-mono text-mono-sm text-light-on-surface tabular-nums">
                  {pendingDetectionCount}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Quick Actions */}
        <div className="col-span-12 xl:col-span-4 bg-light-surface border border-light-outline-variant rounded p-gutter-md flex flex-col gap-gutter-sm">
          <h2 className="font-title text-title-sm text-light-on-surface">Thao tác Nhanh</h2>
          <div className="grid grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2 gap-gutter-xs">
            <button
              type="button"
              onClick={() => navigate('/devices')}
              className="flex items-center gap-2 px-gutter-sm py-1.5 rounded border border-light-outline-variant bg-light-surface-container-low hover:bg-light-surface-container text-left transition-colors duration-state-change"
            >
              <MaterialIcon name="add_box" size={16} className="text-accent" />
              <span className="font-label text-label-lg text-light-on-surface whitespace-nowrap">
                Thêm Thiết bị
              </span>
            </button>
            <button
              type="button"
              onClick={() => navigate('/applications')}
              className="flex items-center gap-2 px-gutter-sm py-1.5 rounded border border-light-outline-variant bg-light-surface-container-low hover:bg-light-surface-container text-left transition-colors duration-state-change"
            >
              <MaterialIcon name="apps" size={16} className="text-accent" />
              <span className="font-label text-label-lg text-light-on-surface whitespace-nowrap">
                Ghim Ứng dụng
              </span>
            </button>
            <button
              type="button"
              onClick={() => navigate('/sessions')}
              className="flex items-center gap-2 px-gutter-sm py-1.5 rounded border border-light-outline-variant bg-light-surface-container-low hover:bg-light-surface-container text-left transition-colors duration-state-change"
            >
              <MaterialIcon name="cast_connected" size={16} className="text-accent" />
              <span className="font-label text-label-lg text-light-on-surface whitespace-nowrap">
                Mở Phiên học
              </span>
            </button>
            <button
              type="button"
              onClick={() => navigate('/policies')}
              className="flex items-center gap-2 px-gutter-sm py-1.5 rounded border border-light-outline-variant bg-light-surface-container-low hover:bg-light-surface-container text-left transition-colors duration-state-change"
            >
              <MaterialIcon name="policy" size={16} className="text-accent" />
              <span className="font-label text-label-lg text-light-on-surface whitespace-nowrap">
                Chính sách mới
              </span>
            </button>
          </div>
        </div>
      </section>

      {/* Operational Tables Split: Classroom Activity & Recent Command Queue (6 / 6) */}
      <section className="grid grid-cols-12 gap-gutter-md">
        {/* Classroom Activity */}
        <div className="col-span-12 xl:col-span-6 bg-light-surface border border-light-outline-variant rounded flex flex-col">
          <div className="px-gutter-md py-2.5 border-b border-light-outline-variant flex items-center justify-between">
            <h2 className="font-title text-title-sm text-light-on-surface">
              Hoạt động Lớp học
            </h2>
            <span className="font-label text-label-sm text-accent">
              {classroomRows.filter((c) => c.online > 0).length} Lớp đang trực tuyến
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                <tr>
                  <th className="px-gutter-md py-2">
                    <span className="font-label text-label-sm text-light-on-surface-variant uppercase">
                      Lớp học
                    </span>
                  </th>
                  <th className="px-gutter-md py-2">
                    <span className="font-label text-label-sm text-light-on-surface-variant uppercase">
                      Phụ trách
                    </span>
                  </th>
                  <th className="px-gutter-md py-2">
                    <span className="font-label text-label-sm text-light-on-surface-variant uppercase">
                      Kết nối
                    </span>
                  </th>
                  <th className="px-gutter-md py-2">
                    <span className="font-label text-label-sm text-light-on-surface-variant uppercase">
                      Trạng thái
                    </span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant">
                {classroomRows.map((cls) => {
                  const isLive = cls.online > 0;
                  return (
                    <tr
                      key={cls.code}
                      onClick={() => {
                        setSelectedClassroom({
                          id: cls.code,
                          code: cls.code,
                          name: cls.name,
                          room: cls.room,
                          teacher: cls.teacher,
                          studentCount: cls.total,
                          policy: 'Kiosk-Tiêu chuẩn',
                          isLive,
                        });
                        navigate('/classes');
                      }}
                      className="hover:bg-light-surface-container-low cursor-pointer"
                    >
                      <td className="px-gutter-md py-2">
                        <span className="font-body text-body-md font-medium text-light-on-surface">
                          {cls.name}
                        </span>
                      </td>
                      <td className="px-gutter-md py-2">
                        <span className="font-body text-body-sm text-light-on-surface-variant">
                          {cls.teacher}
                        </span>
                      </td>
                      <td className="px-gutter-md py-2">
                        <span className="font-mono text-mono-sm text-light-on-surface tabular-nums">
                          {cls.online} / {cls.total}
                        </span>
                      </td>
                      <td className="px-gutter-md py-2">
                        <StatusBadge
                          tone={isLive ? 'live' : 'idle'}
                          label={isLive ? 'Trực tiếp' : 'Chờ'}
                          showDot={isLive}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Recent Command Queue */}
        <div className="col-span-12 xl:col-span-6 bg-light-surface border border-light-outline-variant rounded flex flex-col">
          <div className="px-gutter-md py-2.5 border-b border-light-outline-variant flex items-center justify-between">
            <h2 className="font-title text-title-sm text-light-on-surface">
              Hàng đợi Lệnh gần đây
            </h2>
            <span className="font-mono text-mono-xs text-light-on-surface-variant">{provider}</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                <tr>
                  <th className="px-gutter-md py-2">
                    <span className="font-label text-label-sm text-light-on-surface-variant uppercase">
                      Lệnh
                    </span>
                  </th>
                  <th className="px-gutter-md py-2">
                    <span className="font-label text-label-sm text-light-on-surface-variant uppercase">
                      Đối tượng
                    </span>
                  </th>
                  <th className="px-gutter-md py-2">
                    <span className="font-label text-label-sm text-light-on-surface-variant uppercase">
                      Trạng thái
                    </span>
                  </th>
                  <th className="px-gutter-md py-2">
                    <span className="font-label text-label-sm text-light-on-surface-variant uppercase">
                      Thời gian
                    </span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant">
                {commandHistory.length === 0 ? (
                  <tr>
                    <td
                      colSpan={4}
                      className="px-gutter-md py-6 text-center font-body text-body-sm text-light-on-surface-variant"
                    >
                      Chưa phát lệnh điều khiển nào trong phiên này. Bấm &ldquo;Đồng bộ Toàn đội
                      máy&rdquo; hoặc điều khiển thiết bị để xem log thực tế.
                    </td>
                  </tr>
                ) : (
                  commandHistory.slice(0, 6).map((cmd) => (
                    <tr key={cmd.id} className="hover:bg-light-surface-container-low">
                      <td className="px-gutter-md py-2">
                        <span className="font-mono text-mono-sm text-light-on-surface">
                          {cmd.commandType}
                        </span>
                      </td>
                      <td className="px-gutter-md py-2">
                        <span className="font-mono text-mono-sm text-light-on-surface-variant">
                          {cmd.target}
                        </span>
                      </td>
                      <td className="px-gutter-md py-2">
                        <StatusBadge
                          tone={
                            cmd.status === 'SUCCESS'
                              ? 'success'
                              : cmd.status === 'ACKNOWLEDGED'
                                ? 'acknowledged'
                                : cmd.status === 'SENT'
                                  ? 'sent'
                                  : cmd.status === 'PENDING'
                                    ? 'pending'
                                    : 'failed'
                          }
                          label={cmd.status}
                        />
                      </td>
                      <td className="px-gutter-md py-2">
                        <span className="font-mono text-mono-xs text-light-on-surface-variant tabular-nums">
                          {cmd.timestamp}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  );
}
