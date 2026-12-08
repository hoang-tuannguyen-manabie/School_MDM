import { useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';

export interface ClassroomRealtimeSummary {
  totalDevices: number;
  connectedCount: number;
  disconnectedCount: number;
  activeCount: number;
  adbConnectedCount: number;
}

export interface ClassroomDevicesSnapshotPayload<T = Record<string, unknown>> {
  devices: T[];
  summary: ClassroomRealtimeSummary;
  reason: string;
  updatedAt: string;
}

let sharedSocket: Socket | null = null;
let lastSnapshotCache: ClassroomDevicesSnapshotPayload | null = null;

function getSharedRealtimeSocket(): Socket {
  if (!sharedSocket) {
    sharedSocket = io('/mdm-realtime', {
      path: '/socket.io',
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
    });
  }
  return sharedSocket;
}

export function useClassroomRealtime<T extends { classCode?: string }>(options: {
  classCode?: string;
  onSnapshot: (
    devices: T[],
    summary: ClassroomRealtimeSummary,
    updatedAt: string,
  ) => void;
}): {
  isRealtimeConnected: boolean;
  lastRealtimeAt: string | null;
} {
  const { classCode, onSnapshot } = options;
  const onSnapshotRef = useRef(onSnapshot);
  onSnapshotRef.current = onSnapshot;

  const classCodeRef = useRef(classCode);
  classCodeRef.current = classCode;

  const [isRealtimeConnected, setIsRealtimeConnected] = useState<boolean>(() =>
    Boolean(sharedSocket?.connected),
  );
  const [lastRealtimeAt, setLastRealtimeAt] = useState<string | null>(
    () => lastSnapshotCache?.updatedAt ?? null,
  );

  useEffect(() => {
    const socket = getSharedRealtimeSocket();

    const applySnapshot = (payload: ClassroomDevicesSnapshotPayload<T>) => {
      if (!payload || !Array.isArray(payload.devices)) return;
      lastSnapshotCache = payload as ClassroomDevicesSnapshotPayload;
      setLastRealtimeAt(payload.updatedAt);

      const filterCode = classCodeRef.current;
      const filtered =
        filterCode && filterCode !== 'ALL'
          ? payload.devices.filter((d) => d.classCode === filterCode)
          : payload.devices;
      onSnapshotRef.current(filtered, payload.summary, payload.updatedAt);
    };

    const handleConnect = () => {
      setIsRealtimeConnected(true);
    };

    const handleDisconnect = () => {
      setIsRealtimeConnected(false);
    };

    setIsRealtimeConnected(socket.connected);
    if (lastSnapshotCache) {
      applySnapshot(lastSnapshotCache as ClassroomDevicesSnapshotPayload<T>);
    }

    socket.on('connect', handleConnect);
    socket.on('disconnect', handleDisconnect);
    socket.on('classroom.devices.snapshot', applySnapshot);

    return () => {
      socket.off('connect', handleConnect);
      socket.off('disconnect', handleDisconnect);
      socket.off('classroom.devices.snapshot', applySnapshot);
    };
  }, []);

  // Re-filter cached snapshot immediately if classCode filter changes
  useEffect(() => {
    if (!lastSnapshotCache || !Array.isArray(lastSnapshotCache.devices)) return;
    const filtered =
      classCode && classCode !== 'ALL'
        ? (lastSnapshotCache.devices as T[]).filter((d) => d.classCode === classCode)
        : (lastSnapshotCache.devices as T[]);
    onSnapshotRef.current(
      filtered,
      lastSnapshotCache.summary,
      lastSnapshotCache.updatedAt,
    );
  }, [classCode]);

  return {
    isRealtimeConnected,
    lastRealtimeAt,
  };
}
