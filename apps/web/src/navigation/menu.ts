import { ROLES, type RoleName } from '@school-mdm/contracts';

export interface SidebarMenuItem {
  id: string;
  order: number;
  label: string;
  path: string;
  allowedRoles: RoleName[];
}

export const SIDEBAR_MENU_ITEMS: readonly SidebarMenuItem[] = [
  {
    id: 'overview',
    order: 1,
    label: 'Tổng quan',
    path: '/',
    allowedRoles: [ROLES.ADMIN, ROLES.TEACHER],
  },
  {
    id: 'classes',
    order: 2,
    label: 'Lớp học',
    path: '/classes',
    allowedRoles: [ROLES.ADMIN, ROLES.TEACHER],
  },
  {
    id: 'devices',
    order: 3,
    label: 'Thiết bị',
    path: '/devices',
    allowedRoles: [ROLES.ADMIN, ROLES.TEACHER],
  },
  {
    id: 'applications',
    order: 4,
    label: 'Ứng dụng',
    path: '/applications',
    allowedRoles: [ROLES.ADMIN, ROLES.TEACHER],
  },
  {
    id: 'policies',
    order: 5,
    label: 'Chính sách',
    path: '/policies',
    allowedRoles: [ROLES.ADMIN],
  },
  {
    id: 'sessions',
    order: 6,
    label: 'Phiên học',
    path: '/sessions',
    allowedRoles: [ROLES.ADMIN, ROLES.TEACHER],
  },
  {
    id: 'users',
    order: 7,
    label: 'Người dùng',
    path: '/users',
    allowedRoles: [ROLES.ADMIN],
  },
  {
    id: 'reports',
    order: 8,
    label: 'Báo cáo',
    path: '/reports',
    allowedRoles: [ROLES.ADMIN],
  },
  {
    id: 'audit-logs',
    order: 9,
    label: 'Nhật ký hệ thống',
    path: '/audit-logs',
    allowedRoles: [ROLES.ADMIN],
  },
  {
    id: 'mdm-config',
    order: 10,
    label: 'Cấu hình MDM',
    path: '/mdm-config',
    allowedRoles: [ROLES.ADMIN],
  },
] as const;

export interface AdminNavEntry {
  id: string;
  tabId: string;
  label: string;
  tabLabel: string;
  icon: string;
  path: string;
  badgeType?: 'live-dot' | 'alert-count';
}

export interface AdminNavGroup {
  id: string;
  label: string;
  items: AdminNavEntry[];
}

export const ADMIN_SIDEBAR_GROUPS: readonly AdminNavGroup[] = [
  {
    id: 'workspace',
    label: 'Không gian làm việc',
    items: [
      {
        id: 'overview',
        tabId: 'overview',
        label: 'Tổng quan',
        tabLabel: 'Tổng quan',
        icon: 'dashboard',
        path: '/',
      },
      {
        id: 'devices',
        tabId: 'devices',
        label: 'Quản lý Thiết bị',
        tabLabel: 'Tất cả Thiết bị',
        icon: 'devices',
        path: '/devices',
      },
      {
        id: 'classes',
        tabId: 'classes',
        label: 'Quản lý Lớp học',
        tabLabel: 'Quản lý Lớp học',
        icon: 'meeting_room',
        path: '/classes',
      },
      {
        id: 'sessions',
        tabId: 'sessions',
        label: 'Phiên học Trực tiếp',
        tabLabel: 'Phiên học Trực tiếp',
        icon: 'cast_connected',
        path: '/sessions',
        badgeType: 'live-dot',
      },
    ],
  },
  {
    id: 'organization',
    label: 'Tổ chức',
    items: [
      {
        id: 'academic-years',
        tabId: 'classes',
        label: 'Năm học & Khối',
        tabLabel: 'Quản lý Lớp học',
        icon: 'calendar_today',
        path: '/classes',
      },
      {
        id: 'teachers-users',
        tabId: 'users',
        label: 'Giáo viên & Tài khoản',
        tabLabel: 'Người dùng & Quyền',
        icon: 'person',
        path: '/users',
      },
      {
        id: 'reports',
        tabId: 'reports',
        label: 'Báo cáo Thống kê',
        tabLabel: 'Báo cáo Hệ thống',
        icon: 'groups',
        path: '/reports',
      },
    ],
  },
  {
    id: 'device-control',
    label: 'Điều khiển Thiết bị',
    items: [
      {
        id: 'applications',
        tabId: 'applications',
        label: 'Ứng dụng',
        tabLabel: 'Ứng dụng & Kiosk',
        icon: 'apps',
        path: '/applications',
      },
      {
        id: 'policies',
        tabId: 'policies',
        label: 'Chính sách Thiết bị',
        tabLabel: 'Chính sách & Kiosk',
        icon: 'policy',
        path: '/policies',
      },
    ],
  },
  {
    id: 'monitoring',
    label: 'Giám sát',
    items: [
      {
        id: 'command-history',
        tabId: 'audit-logs',
        label: 'Lịch sử Lệnh',
        tabLabel: 'Lịch sử Lệnh & Nhật ký',
        icon: 'history',
        path: '/audit-logs',
      },
      {
        id: 'alerts-logs',
        tabId: 'audit-logs',
        label: 'Cảnh báo & Nhật ký',
        tabLabel: 'Lịch sử Lệnh & Nhật ký',
        icon: 'warning',
        path: '/audit-logs',
        badgeType: 'alert-count',
      },
    ],
  },
  {
    id: 'system',
    label: 'Hệ thống',
    items: [
      {
        id: 'mdm-providers',
        tabId: 'mdm-config',
        label: 'Nhà cung cấp MDM',
        tabLabel: 'Cấu hình MDM',
        icon: 'hub',
        path: '/mdm-config',
      },
      {
        id: 'user-permissions',
        tabId: 'users',
        label: 'Phân quyền',
        tabLabel: 'Người dùng & Quyền',
        icon: 'admin_panel_settings',
        path: '/users',
      },
      {
        id: 'system-settings',
        tabId: 'mdm-config',
        label: 'Cài đặt Hệ thống',
        tabLabel: 'Cấu hình MDM',
        icon: 'settings',
        path: '/mdm-config',
      },
    ],
  },
];

export const ROUTE_TO_TAB_META: Record<
  string,
  { id: string; label: string; icon: string; path: string }
> = {
  '/': { id: 'overview', label: 'Tổng quan', icon: 'dashboard', path: '/' },
  '/devices': { id: 'devices', label: 'Tất cả Thiết bị', icon: 'tablet_android', path: '/devices' },
  '/classes': { id: 'classes', label: 'Quản lý Lớp học', icon: 'meeting_room', path: '/classes' },
  '/sessions': {
    id: 'sessions',
    label: 'Phiên học Trực tiếp',
    icon: 'cast_connected',
    path: '/sessions',
  },
  '/applications': {
    id: 'applications',
    label: 'Ứng dụng & Kiosk',
    icon: 'apps',
    path: '/applications',
  },
  '/policies': {
    id: 'policies',
    label: 'Chính sách & Kiosk',
    icon: 'policy',
    path: '/policies',
  },
  '/users': {
    id: 'users',
    label: 'Người dùng & Quyền',
    icon: 'admin_panel_settings',
    path: '/users',
  },
  '/reports': {
    id: 'reports',
    label: 'Báo cáo Hệ thống',
    icon: 'bar_chart',
    path: '/reports',
  },
  '/audit-logs': {
    id: 'audit-logs',
    label: 'Lịch sử Lệnh & Nhật ký',
    icon: 'history',
    path: '/audit-logs',
  },
  '/mdm-config': {
    id: 'mdm-config',
    label: 'Cấu hình MDM',
    icon: 'settings',
    path: '/mdm-config',
  },
};
