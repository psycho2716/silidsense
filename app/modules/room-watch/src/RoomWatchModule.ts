import { NativeModule, requireOptionalNativeModule } from 'expo';

import type { LatestAdvert, PairedRoomInput, RoomWatchModuleEvents, WatchStatus } from './RoomWatch.types';

declare class RoomWatchModule extends NativeModule<RoomWatchModuleEvents> {
  setPairedRooms(rooms: PairedRoomInput[]): void;
  startWatching(): boolean;
  stopWatching(): void;
  setForegroundMode(enabled: boolean): void;
  getStatus(): WatchStatus;
  getLatest(): LatestAdvert[];
  acknowledge(bluetoothId: string, alertNumber: number): void;
  showTestAlert(roomName: string): void;
  reset(): void;
  setupConnect(deviceName: string, secretHex: string): boolean;
  setupSend(json: string): boolean;
  setupClose(): void;
}

// Optional so the JS can run where the native module is absent (tests).
export default requireOptionalNativeModule<RoomWatchModule>('RoomWatch');
