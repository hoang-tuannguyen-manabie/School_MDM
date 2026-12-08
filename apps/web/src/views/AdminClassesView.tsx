import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { cn } from '@school-mdm/ui';
import { useWorkspace } from '../context/WorkspaceContext';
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

export interface SchoolClassItem {
  id: string;
  classCode: string;
  grade: string;
  subject: string;
  teacherName: string;
  roomName: string;
  academicYear: string;
  schedule: string;
  policyName?: string;
}

const INITIAL_CLASSES: SchoolClassItem[] = [
  {
    id: 'cls-6a1',
    classCode: '6A1',
    grade: 'Khối 6',
    subject: 'Toán & Tư duy Logic',
    teacherName: 'Cô Nguyễn Thị Lan Hương',
    roomName: 'Phòng Lab P.201 · Nhà A',
    academicYear: '2026-2027',
    schedule: 'Thứ 2, Thứ 4 (08:15–09:00)',
    policyName: 'Kiosk-Tiêu chuẩn',
  },
  {
    id: 'cls-6a2',
    classCode: '6A2',
    grade: 'Khối 6',
    subject: 'Khoa học Tự nhiên',
    teacherName: 'Thầy Trần Minh Đức',
    roomName: 'Phòng Lab P.202 · Nhà A',
    academicYear: '2026-2027',
    schedule: 'Thứ 3, Thứ 5 (09:15–10:00)',
    policyName: 'Kiosk-Tiêu chuẩn',
  },
  {
    id: 'cls-7a1',
    classCode: '7A1',
    grade: 'Khối 7',
    subject: 'Tin học & AI Ứng dụng',
    teacherName: 'Thầy Lê Hoàng Nam',
    roomName: 'Phòng Máy tính P.301 · Nhà B',
    academicYear: '2026-2027',
    schedule: 'Thứ 4, Thứ 6 (07:30–08:15)',
    policyName: 'AI-Học tập',
  },
  {
    id: 'cls-8a1',
    classCode: '8A1',
    grade: 'Khối 8',
    subject: 'Tiếng Anh Giao tiếp',
    teacherName: 'Cô Phạm Thu Hà',
    roomName: 'Phòng Nghe nhìn P.305 · Nhà C',
    academicYear: '2026-2027',
    schedule: 'Thứ 2, Thứ 6 (10:05–10:50)',
    policyName: 'Web-An toàn',
  },
];

const PAGE_SIZE = 10;

export function AdminClassesView(): React.ReactElement {
  const navigate = useNavigate();
  const {
    devices,
    setSelectedDevice,
    selectedClassroom,
    setSelectedClassroom,
    setToolbarConfig,
    toggleClassroomLock,
    reconnectAllDevices,
    showToast,
  } = useWorkspace();

  const [classes, setClasses] = useState<SchoolClassItem[]>(() => {
    const saved = localStorage.getItem('school_mdm_classes_v1');
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch {
        // fallback
      }
    }
    return INITIAL_CLASSES;
  });

  const [academicYear, setAcademicYear] = useState('2026-2027');
  const [gradeFilter, setGradeFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [viewMode, setViewMode] = useState<'table' | 'grid'>('table');
  const [page, setPage] = useState(1);
  const [checkedIds, setCheckedIds] = useState<Set<string>>(new Set());
  const [activeClassId, setActiveClassId] = useState<string>(() => INITIAL_CLASSES[0].id);

  const [showModal, setShowModal] = useState(false);
  const [editingClass, setEditingClass] = useState<SchoolClassItem | null>(null);
  const [formCode, setFormCode] = useState('');
  const [formGrade, setFormGrade] = useState('Khối 6');
  const [formSubject, setFormSubject] = useState('');
  const [formTeacher, setFormTeacher] = useState('');
  const [formRoom, setFormRoom] = useState('');

  const saveClasses = (next: SchoolClassItem[]) => {
    setClasses(next);
    localStorage.setItem('school_mdm_classes_v1', JSON.stringify(next));
  };

  const filteredClasses = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return classes.filter((c) => {
      if (c.academicYear !== academicYear) return false;
      if (gradeFilter !== 'ALL' && c.grade !== gradeFilter) return false;
      if (!q) return true;
      return (
        c.classCode.toLowerCase().includes(q) ||
        c.teacherName.toLowerCase().includes(q) ||
        c.roomName.toLowerCase().includes(q) ||
        c.subject.toLowerCase().includes(q)
      );
    });
  }, [classes, academicYear, gradeFilter, searchQuery]);

  const activeClass = useMemo(() => {
    return (
      filteredClasses.find((c) => c.id === activeClassId) ??
      filteredClasses[0] ??
      classes[0] ??
      null
    );
  }, [filteredClasses, activeClassId, classes]);

  // Sync active classroom into Right Inspector
  useEffect(() => {
    if (!activeClass) return;
    const clsDevices = devices.filter((d) => d.classCode === activeClass.classCode);
    const online = clsDevices.filter((d) => d.status === 'ONLINE').length;
    if (
      !selectedClassroom ||
      selectedClassroom.code !== activeClass.classCode ||
      selectedClassroom.teacher !== activeClass.teacherName
    ) {
      setSelectedClassroom({
        id: activeClass.id,
        code: activeClass.classCode,
        name: `Lớp ${activeClass.classCode}`,
        room: activeClass.roomName,
        teacher: activeClass.teacherName,
        studentCount: clsDevices.length,
        policy: activeClass.policyName || 'Kiosk-Tiêu chuẩn',
        isLive: online > 0,
      });
    }
  }, [activeClass, devices, selectedClassroom, setSelectedClassroom]);

  const handleOpenAdd = () => {
    setEditingClass(null);
    setFormCode('');
    setFormGrade('Khối 6');
    setFormSubject('');
    setFormTeacher('');
    setFormRoom('Phòng học thông minh');
    setShowModal(true);
  };

  const handleOpenEdit = (item: SchoolClassItem) => {
    setEditingClass(item);
    setFormCode(item.classCode);
    setFormGrade(item.grade);
    setFormSubject(item.subject);
    setFormTeacher(item.teacherName);
    setFormRoom(item.roomName);
    setShowModal(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formCode.trim()) return;
    const upperCode = formCode.trim().toUpperCase();
    if (editingClass) {
      const next = classes.map((c) =>
        c.id === editingClass.id
          ? {
              ...c,
              classCode: upperCode,
              grade: formGrade,
              subject: formSubject.trim() || 'Môn học tổng hợp',
              teacherName: formTeacher.trim() || 'Giáo viên bộ môn',
              roomName: formRoom.trim() || 'Phòng học',
            }
          : c,
      );
      saveClasses(next);
      showToast(`Đã cập nhật thông tin Lớp ${upperCode}.`);
    } else {
      const created: SchoolClassItem = {
        id: `cls-${Date.now()}`,
        classCode: upperCode,
        grade: formGrade,
        subject: formSubject.trim() || 'Môn học tổng hợp',
        teacherName: formTeacher.trim() || 'Giáo viên bộ môn',
        roomName: formRoom.trim() || 'Phòng học thông minh',
        academicYear,
        schedule: 'Thứ 2 - Thứ 6',
        policyName: 'Kiosk-Tiêu chuẩn',
      };
      saveClasses([...classes, created]);
      setActiveClassId(created.id);
      showToast(`Đã tạo mới Lớp ${created.classCode}.`);
    }
    setShowModal(false);
  };

  const handleDelete = (id: string, code: string) => {
    if (!window.confirm(`Xác nhận xóa Lớp ${code}?`)) return;
    saveClasses(classes.filter((c) => c.id !== id));
    showToast(`Đã xóa Lớp ${code}.`);
  };

  useEffect(() => {
    setToolbarConfig({
      title: 'Quản lý Lớp học',
      primaryButton: {
        label: 'Tạo Lớp học',
        icon: 'add_box',
        onClick: handleOpenAdd,
      },
      buttons: [
        {
          id: 'assign-teacher',
          label: 'Gán Giáo viên',
          icon: 'person_add',
          onClick: () => {
            if (activeClass) handleOpenEdit(activeClass);
          },
        },
        {
          id: 'assign-devices',
          label: 'Gán Thiết bị',
          icon: 'tablet_android',
          onClick: () => navigate('/devices'),
        },
        {
          id: 'start-session',
          label: 'Mở Phiên học',
          icon: 'play_circle',
          iconClassName: 'text-success',
          onClick: () => void toggleClassroomLock(false),
        },
        {
          id: 'end-session',
          label: 'Khóa Tiết học',
          icon: 'stop_circle',
          iconClassName: 'text-light-error',
          onClick: () => void toggleClassroomLock(true),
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
              'px-2 py-0.5 rounded-sm',
              viewMode === 'table'
                ? 'bg-light-surface text-accent shadow-sm'
                : 'text-light-on-surface-variant hover:text-light-on-surface',
            )}
          >
            <MaterialIcon name="table_rows" size={15} />
          </button>
          <button
            type="button"
            aria-label="Chế độ lưới lớp"
            aria-pressed={viewMode === 'grid'}
            onClick={() => setViewMode('grid')}
            className={cn(
              'px-2 py-0.5 rounded-sm',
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
  }, [activeClass?.id, viewMode]);

  const totalPages = Math.max(1, Math.ceil(filteredClasses.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginated = filteredClasses.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const toggleSelect = (id: string) => {
    setCheckedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    const ids = paginated.map((c) => c.id);
    const allSelected = ids.length > 0 && ids.every((id) => checkedIds.has(id));
    setCheckedIds((prev) => {
      const next = new Set(prev);
      if (allSelected) ids.forEach((id) => next.delete(id));
      else ids.forEach((id) => next.add(id));
      return next;
    });
  };

  const columns: DataTableColumn<SchoolClassItem>[] = [
    {
      key: 'classroom',
      header: 'Lớp học',
      sorted: 'asc',
      cellClassName: 'whitespace-nowrap',
      render: (c) => (
        <div className="flex flex-col">
          <span
            className={cn(
              'font-body text-body-md font-medium',
              activeClass?.id === c.id ? 'text-accent' : 'text-light-on-surface',
            )}
          >
            Lớp {c.classCode}
          </span>
          <span className="font-mono text-mono-xs text-light-on-surface-variant">
            {c.roomName}
          </span>
        </div>
      ),
    },
    {
      key: 'teacher',
      header: 'Giáo viên Chủ nhiệm',
      cellClassName: 'whitespace-nowrap',
      render: (c) => (
        <div className="flex flex-col">
          <span className="font-body text-body-sm text-light-on-surface">{c.teacherName}</span>
          <span className="font-body text-body-sm text-light-on-surface-variant">{c.subject}</span>
        </div>
      ),
    },
    {
      key: 'grade',
      header: 'Khối',
      cellClassName: 'whitespace-nowrap',
      render: (c) => <span className="font-mono text-mono-sm text-light-on-surface">{c.grade}</span>,
    },
    {
      key: 'devices',
      header: 'Thiết bị (Online)',
      cellClassName: 'whitespace-nowrap',
      render: (c) => {
        const clsDevs = devices.filter((d) => d.classCode === c.classCode);
        const onl = clsDevs.filter((d) => d.status === 'ONLINE').length;
        return (
          <span
            className={cn(
              'font-mono text-mono-sm tabular-nums',
              onl > 0 ? 'text-success' : 'text-light-on-surface-variant',
            )}
          >
            {onl} / {clsDevs.length}
          </span>
        );
      },
    },
    {
      key: 'policy',
      header: 'Chính sách',
      cellClassName: 'whitespace-nowrap',
      render: (c) => (
        <span className="font-mono text-mono-xs text-light-on-surface-variant">
          {c.policyName || 'Kiosk-Tiêu chuẩn'}
        </span>
      ),
    },
    {
      key: 'session',
      header: 'Phiên học',
      cellClassName: 'whitespace-nowrap',
      render: (c) => {
        const onl = devices.filter(
          (d) => d.classCode === c.classCode && d.status === 'ONLINE',
        ).length;
        return (
          <StatusBadge
            tone={onl > 0 ? 'live' : 'idle'}
            label={onl > 0 ? 'Trực tiếp' : 'Chờ'}
            showDot={onl > 0}
          />
        );
      },
    },
    {
      key: 'actions',
      header: 'Thao tác',
      cellClassName: 'whitespace-nowrap',
      render: (c) => (
        <div
          className="inline-flex items-center gap-1"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={() => handleOpenEdit(c)}
            title="Chỉnh sửa lớp"
            className="p-1 rounded border border-light-outline-variant bg-light-surface hover:bg-light-surface-container text-light-on-surface-variant hover:text-light-on-surface"
          >
            <MaterialIcon name="edit" size={14} />
          </button>
          <button
            type="button"
            onClick={() => handleDelete(c.id, c.classCode)}
            title="Xóa lớp"
            className="p-1 rounded border border-light-outline-variant bg-light-surface hover:bg-light-error-container text-light-on-surface-variant hover:text-light-error"
          >
            <MaterialIcon name="delete" size={14} />
          </button>
        </div>
      ),
    },
  ];

  const selectedClassDevices = activeClass
    ? devices.filter((d) => d.classCode === activeClass.classCode)
    : [];
  const selectedClassOnline = selectedClassDevices.filter((d) => d.status === 'ONLINE').length;

  return (
    <div className="flex flex-col gap-gutter-md">
      {/* Academic Year Selector & Classroom Filter Strip */}
      <div className="flex flex-wrap items-center justify-between gap-gutter-md bg-light-surface border border-light-outline-variant rounded px-gutter-md py-2">
        <div className="flex flex-wrap items-center gap-gutter-sm">
          <div className="flex items-center gap-1.5">
            <span className="font-label text-label-sm text-light-on-surface-variant uppercase whitespace-nowrap">
              Năm học:
            </span>
            <Select
              aria-label="Chọn Năm học"
              value={academicYear}
              onChange={(e) => setAcademicYear(e.target.value)}
            >
              <option value="2026-2027">NH 2026–2027 (Hoạt động)</option>
              <option value="2025-2026">NH 2025–2026 (Lưu trữ)</option>
            </Select>
          </div>

          <Input
            leadingIcon="search"
            type="search"
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setPage(1);
            }}
            aria-label="Lọc lớp học"
            placeholder="Tìm lớp, phòng, giáo viên..."
            containerClassName="w-56"
          />

          <Select
            aria-label="Lọc theo khối"
            value={gradeFilter}
            onChange={(e) => {
              setGradeFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="ALL">Tất cả Khối ({classes.length})</option>
            <option value="Khối 6">Khối 6</option>
            <option value="Khối 7">Khối 7</option>
            <option value="Khối 8">Khối 8</option>
            <option value="Khối 9">Khối 9</option>
          </Select>
        </div>

        <span className="font-mono text-mono-xs text-light-on-surface-variant whitespace-nowrap">
          {filteredClasses.length} lớp học · {devices.length} thiết bị toàn trường
        </span>
      </div>

      {/* Classroom Directory Table or Visual Cards */}
      {viewMode === 'table' ? (
        <DataTable
          rows={paginated}
          columns={columns}
          getRowId={(c) => c.id}
          selectedIds={checkedIds}
          activeRowId={activeClass?.id ?? null}
          onToggleSelect={toggleSelect}
          onToggleSelectAll={toggleSelectAll}
          onRowClick={(c) => setActiveClassId(c.id)}
          emptyState="Chưa có lớp học nào cho bộ lọc này."
          pagination={{
            page: safePage,
            totalPages,
            totalItems: filteredClasses.length,
            pageSize: PAGE_SIZE,
            itemLabel: 'lớp học',
            onPageChange: setPage,
          }}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-gutter-md">
          {paginated.map((c) => {
            const clsDevs = devices.filter((d) => d.classCode === c.classCode);
            const onl = clsDevs.filter((d) => d.status === 'ONLINE').length;
            return (
              <div
                key={c.id}
                onClick={() => setActiveClassId(c.id)}
                className={cn(
                  'p-gutter-md rounded border bg-light-surface cursor-pointer flex flex-col gap-2',
                  activeClass?.id === c.id
                    ? 'border-accent bg-accent-container/20'
                    : 'border-light-outline-variant hover:bg-light-surface-container-low',
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-title text-title-sm text-light-on-surface">
                      Lớp {c.classCode}
                    </div>
                    <div className="font-mono text-mono-xs text-light-on-surface-variant">
                      {c.roomName}
                    </div>
                  </div>
                  <StatusBadge
                    tone={onl > 0 ? 'live' : 'idle'}
                    label={onl > 0 ? `${onl}/${clsDevs.length}` : 'Chờ'}
                    showDot={onl > 0}
                  />
                </div>
                <div className="font-body text-body-sm text-light-on-surface-variant truncate">
                  {c.teacherName}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Selected Classroom Visual Device Grid */}
      {activeClass && (
        <section
          aria-label={`Thiết bị Lớp ${activeClass.classCode}`}
          className="bg-light-surface border border-light-outline-variant rounded p-gutter-md flex flex-col gap-gutter-sm"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-light-outline-variant pb-gutter-xs">
            <div className="flex items-center gap-gutter-sm">
              <h2 className="font-title text-title-sm text-light-on-surface">
                Lớp {activeClass.classCode} — Tình trạng Thiết bị Được gán
              </h2>
              <span className="font-mono text-mono-xs px-2 py-0.5 rounded bg-success-container text-on-success-container">
                {selectedClassOnline} / {selectedClassDevices.length} Trực tuyến
              </span>
            </div>
            <div className="flex items-center gap-2">
              <span className="font-body text-body-sm text-light-on-surface-variant">
                Bấm vào từng máy để mở kiểm tra chi tiết
              </span>
              <Button variant="secondary" icon="sync" compact onClick={() => void reconnectAllDevices()}>
                Quét lại
              </Button>
            </div>
          </div>

          {selectedClassDevices.length === 0 ? (
            <div className="py-4 text-center font-body text-body-sm text-light-on-surface-variant">
              Lớp {activeClass.classCode} hiện chưa được gán máy tính bảng nào. Chuyển sang{' '}
              <button
                type="button"
                onClick={() => navigate('/devices')}
                className="text-accent hover:underline font-medium"
              >
                Quản lý Thiết bị
              </button>{' '}
              để gán thiết bị vào lớp.
            </div>
          ) : (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-gutter-sm">
              {selectedClassDevices.map((d) => {
                const isOnline = d.status === 'ONLINE';
                const lowBat =
                  typeof d.batteryLevel === 'number' && d.batteryLevel > 0 && d.batteryLevel < 20;
                return (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => {
                      setSelectedDevice(d);
                      navigate('/devices');
                    }}
                    className={cn(
                      'p-gutter-sm rounded border flex items-center justify-between gap-2 text-left transition-colors',
                      isOnline
                        ? 'border-accent/40 bg-accent-container/20 hover:bg-accent-container/40'
                        : 'border-light-outline-variant bg-light-surface-container-low hover:bg-light-surface-container',
                    )}
                  >
                    <div className="flex flex-col min-w-0">
                      <span
                        className={cn(
                          'font-mono text-mono-xs truncate',
                          isOnline ? 'text-accent' : 'text-light-on-surface',
                        )}
                      >
                        {d.name}
                      </span>
                      <span className="font-body text-body-sm text-light-on-surface-variant truncate">
                        {d.ipAddress || d.macAddress || 'Chưa có IP'}
                      </span>
                    </div>
                    <span
                      className={cn(
                        'font-mono text-mono-xs tabular-nums shrink-0',
                        lowBat ? 'text-warning' : isOnline ? 'text-success' : 'text-pending',
                      )}
                    >
                      {typeof d.batteryLevel === 'number' ? `${d.batteryLevel}%` : isOnline ? 'ON' : 'OFF'}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Create / Edit Classroom Modal */}
      <Modal
        isOpen={showModal}
        onClose={() => setShowModal(false)}
        title={editingClass ? `Cập nhật Lớp ${editingClass.classCode}` : 'Tạo Lớp học Mới'}
        subtitle="Thiết lập thông tin lớp, giáo viên phụ trách và phòng học"
        icon="meeting_room"
      >
        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-label text-label-sm text-light-on-surface mb-1">
                Mã Lớp học
              </label>
              <Input
                value={formCode}
                onChange={(e) => setFormCode(e.target.value)}
                placeholder="VD: 6A3"
                required
              />
            </div>
            <div>
              <label className="block font-label text-label-sm text-light-on-surface mb-1">
                Khối lớp
              </label>
              <Select
                value={formGrade}
                onChange={(e) => setFormGrade(e.target.value)}
                className="w-full"
              >
                <option value="Khối 6">Khối 6</option>
                <option value="Khối 7">Khối 7</option>
                <option value="Khối 8">Khối 8</option>
                <option value="Khối 9">Khối 9</option>
              </Select>
            </div>
          </div>

          <div>
            <label className="block font-label text-label-sm text-light-on-surface mb-1">
              Môn học chính
            </label>
            <Input
              value={formSubject}
              onChange={(e) => setFormSubject(e.target.value)}
              placeholder="VD: Toán & Tư duy Logic"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-label text-label-sm text-light-on-surface mb-1">
                Giáo viên Chủ nhiệm
              </label>
              <Input
                value={formTeacher}
                onChange={(e) => setFormTeacher(e.target.value)}
                placeholder="VD: Cô Nguyễn Lan Anh"
              />
            </div>
            <div>
              <label className="block font-label text-label-sm text-light-on-surface mb-1">
                Phòng học
              </label>
              <Input
                value={formRoom}
                onChange={(e) => setFormRoom(e.target.value)}
                placeholder="VD: Phòng P.201"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-light-outline-variant">
            <Button variant="secondary" onClick={() => setShowModal(false)}>
              Hủy
            </Button>
            <Button type="submit" variant="primary" icon="save">
              {editingClass ? 'Lưu thay đổi' : 'Tạo Lớp học'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
