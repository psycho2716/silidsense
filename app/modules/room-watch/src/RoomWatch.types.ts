export type PairedRoomInput = {
  bluetoothId: string;
  roomId: string;
  roomName: string;
  signalLimit: number;
};

export type AdvertEvent = {
  bluetoothId: string;
  heatIndexC: number | null;
  limitC: number;
  alertOpen: boolean;
  classCancelled: boolean;
  sensorError: boolean;
  quietHours: boolean;
  wifiOk: boolean;
  alertNumber: number;
  level: number | null;
  rssi: number;
  seenAt: number;
};

export type LatestAdvert = {
  bluetoothId: string;
  heatIndexC: number | null;
  limitC: number;
  flags: number;
  alertNumber: number;
  level: number | null;
  rssi: number;
  seenAt: number;
};

export type WatchStatus = {
  watching: boolean;
  foregroundMode: boolean;
  bluetoothOn: boolean;
  permission: boolean;
  currentRoom: string | null;
};

export type RoomWatchModuleEvents = {
  onSetup: (e: SetupEvent) => void;
  onAdvert: (e: AdvertEvent) => void;
  onRoomChanged: (e: { bluetoothId: string | null }) => void;
};

export type SetupEvent =
  | { type: 'state'; state: 'ready' | 'notfound' | 'lost' | 'failed' }
  | { type: 'code'; code: number; text: string };
