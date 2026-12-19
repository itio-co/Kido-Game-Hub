/** Public entry of the shared `rooms` module (0.1.0). */
export * from './protocol.ts';
export * from './state.ts';
export { LiveRoomClient, saveRoomSession, loadRoomSession, clearRoomSession, type RoomConnectionStatus, type StoredRoomSession } from './client.ts';
