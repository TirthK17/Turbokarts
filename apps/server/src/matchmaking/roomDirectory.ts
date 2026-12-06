import type { MapId, MatchPhase } from '@tka/shared';

export interface ActiveRoomInfo {
  roomId: string;
  roomCode: string;
  roomName: string;
  isPrivate: boolean;
  mapId: MapId;
  phase: MatchPhase;
  players: number;
  maxPlayers: number;
  bots: number;
  spectators: number;
  createdAt: number;
}

class RoomDirectory {
  private rooms = new Map<string, ActiveRoomInfo>();
  private codeToRoomId = new Map<string, string>();

  generateRoomCode(): string {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    for (let attempt = 0; attempt < 20; attempt++) {
      let code = '';
      for (let i = 0; i < 6; i++) {
        code += chars[Math.floor(Math.random() * chars.length)]!;
      }
      if (!this.codeToRoomId.has(code)) return code;
    }
    return Math.random().toString(36).substring(2, 8).toUpperCase();
  }

  register(info: ActiveRoomInfo): void {
    this.rooms.set(info.roomId, info);
    this.codeToRoomId.set(info.roomCode.toUpperCase(), info.roomId);
  }

  update(roomId: string, patch: Partial<ActiveRoomInfo>): void {
    const cur = this.rooms.get(roomId);
    if (!cur) return;
    Object.assign(cur, patch);
  }

  unregister(roomId: string): void {
    const cur = this.rooms.get(roomId);
    if (!cur) return;
    this.codeToRoomId.delete(cur.roomCode.toUpperCase());
    this.rooms.delete(roomId);
  }

  resolveCode(code: string): ActiveRoomInfo | null {
    const roomId = this.codeToRoomId.get(code.trim().toUpperCase());
    if (!roomId) return null;
    return this.rooms.get(roomId) ?? null;
  }

  listPublicRooms(): ActiveRoomInfo[] {
    return Array.from(this.rooms.values()).filter((r) => !r.isPrivate);
  }

  listAllRooms(): ActiveRoomInfo[] {
    return Array.from(this.rooms.values());
  }

  getTotalOnlinePlayers(): number {
    let total = 0;
    for (const r of this.rooms.values()) total += r.players;
    return total;
  }
}

export const roomDirectory = new RoomDirectory();
