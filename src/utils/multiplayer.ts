import {createClient, type RealtimeChannel, type SupabaseClient} from '@supabase/supabase-js';
import type {AnimalId, RhinoSkinId, WorldThemeId} from './shop';

const SUPABASE_URL = 'https://blnrfrgutlgrkuvesjic.supabase.co';
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_0i3-1wl_ZGBjGfCmJl89AA_qD9NP_a5';

const PLAYER_ID_KEY = 'rhino_stampede_player_id';
const NICKNAME_KEY = 'rhino_stampede_nickname';

let _client: SupabaseClient | null = null;

function getSupabase(): SupabaseClient {
  if (!_client) {
    _client = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      auth: {persistSession: false, autoRefreshToken: false},
      realtime: {params: {eventsPerSecond: 15}},
    });
  }
  return _client;
}

export function getPlayerId(): string {
  try {
    let id = localStorage.getItem(PLAYER_ID_KEY);
    if (!id || id.length < 6) {
      id = `rp_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;
      localStorage.setItem(PLAYER_ID_KEY, id);
    }
    return id;
  } catch {
    return `rp_${Math.random().toString(36).slice(2, 10)}`;
  }
}

export function getPlayerNickname(): string {
  try {
    const saved = localStorage.getItem(NICKNAME_KEY);
    if (saved && saved.trim().length >= 1) return saved.trim().slice(0, 18);
    const fallback = `Rino-${Math.floor(100 + Math.random() * 900)}`;
    localStorage.setItem(NICKNAME_KEY, fallback);
    return fallback;
  } catch {
    return 'Rino-100';
  }
}

export function setPlayerNickname(raw: string): string {
  const clean = raw.trim().slice(0, 18) || 'Rino';
  try {
    localStorage.setItem(NICKNAME_KEY, clean);
  } catch {
    // Ignore storage errors
  }
  return clean;
}

export function generateTrackSeed(): number {
  return 10000 + Math.floor(Math.random() * 899999);
}

export function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

// --- ONLINE LEADERBOARD & TRACK CHALLENGES (VERSION 3) ---

export interface LeaderboardEntry {
  id: number;
  player_id: string;
  nickname: string;
  score: number;
  distance: number;
  skin_id: RhinoSkinId;
  world_id: WorldThemeId;
  track_seed: number;
  created_at: string;
}

export async function fetchOnlineLeaderboard(
  limit = 25,
  trackSeed?: number,
): Promise<LeaderboardEntry[]> {
  const sb = getSupabase();
  let q = sb
    .from('rhino_scores')
    .select('id, player_id, nickname, score, distance, skin_id, world_id, track_seed, created_at')
    .order('score', {ascending: false})
    .limit(limit);
  if (trackSeed && trackSeed > 0) {
    q = q.eq('track_seed', trackSeed);
  }
  const {data, error} = await q;
  if (error) throw error;
  return (data ?? []) as LeaderboardEntry[];
}

export async function submitOnlineScore(payload: {
  nickname: string;
  score: number;
  distance: number;
  skinId: RhinoSkinId;
  worldId: WorldThemeId;
  trackSeed: number;
}): Promise<boolean> {
  if (payload.score <= 0) return false;
  const sb = getSupabase();
  const {error} = await sb.from('rhino_scores').insert({
    player_id: getPlayerId(),
    nickname: payload.nickname.trim().slice(0, 18) || 'Rino',
    score: Math.min(5000000, Math.max(0, Math.floor(payload.score))),
    distance: Math.min(500000, Math.max(0, Math.floor(payload.distance))),
    skin_id: payload.skinId,
    world_id: payload.worldId,
    track_seed: Math.max(1, Math.floor(payload.trackSeed)),
  });
  return !error;
}

// --- LIVE MULTIPLAYER ROOMS VIA SUPABASE REALTIME (VERSION 1) ---

export interface RoomMember {
  playerId: string;
  nickname: string;
  skinId: RhinoSkinId;
  animalId?: AnimalId;
  isHost: boolean;
}

export interface RivalTelemetry {
  playerId: string;
  nickname: string;
  skinId: RhinoSkinId;
  animalId?: AnimalId;
  x: number;
  y: number;
  distance: number;
  score: number;
  hearts: number;
  stampede: boolean;
  flipping?: boolean;
  reverse?: boolean;
  farting?: boolean;
  ended: boolean;
  finished?: boolean;
  finishTimeSec?: number;
  updatedAt: number;
}

export type RaceMode = 'normal' | 'cup' | 'survival';

export interface RaceStartPayload {
  seed: number;
  worldId: WorldThemeId;
  goalMeters: number;
  mode?: RaceMode;
  cupRound?: number; // 1..3
  startedAt: number;
}

export interface RaceSabotagePayload {
  fromPlayerId: string;
  fromNickname: string;
  kind: string;
  powerEmoji?: string;
  powerName?: string;
  targetPlayerId?: string; // undefined = affects all nearby rivals
}

export interface RaceEmotePayload {
  fromPlayerId: string;
  fromNickname: string;
  emoji: string;
}

export interface PublicRoomListing {
  code: string;
  hostPlayerId: string;
  hostNickname: string;
  worldId: WorldThemeId;
  goalMeters: number;
  playerCount: number;
  status: 'waiting' | 'racing';
}

export class PublicLobbyDirectory {
  private channel: RealtimeChannel | null = null;
  private myKey: string;
  private isSubscribed = false;
  private pendingRoom: PublicRoomListing | null = null;
  private broadcastRooms = new Map<string, {room: PublicRoomListing; seenAt: number}>();
  private heartbeatTimer: number | null = null;
  private pruneTimer: number | null = null;
  private onRoomsChangeCb: ((rooms: PublicRoomListing[]) => void) | null = null;

  constructor() {
    this.myKey = getPlayerId();
  }

  private emitMerged(): void {
    if (!this.onRoomsChangeCb) return;
    const now = Date.now();
    const merged = new Map<string, PublicRoomListing>();

    // 1. Live Presence entries
    if (this.channel) {
      const state = this.channel.presenceState<PublicRoomListing>();
      for (const entries of Object.values(state)) {
        if (entries && entries.length > 0 && entries[0]?.code) {
          merged.set(entries[0].code, entries[0]);
        }
      }
    }

    // 2. Live Broadcast announcements (instant cross-platform Android <-> iPhone fallback)
    for (const [code, entry] of this.broadcastRooms.entries()) {
      if (now - entry.seenAt > 12000) {
        this.broadcastRooms.delete(code);
      } else {
        merged.set(code, entry.room);
      }
    }

    const list = Array.from(merged.values());
    list.sort((a, b) => Number(a.status === 'racing') - Number(b.status === 'racing'));
    this.onRoomsChangeCb(list);
  }

  private startHeartbeat(): void {
    if (this.heartbeatTimer !== null) return;
    this.heartbeatTimer = window.setInterval(() => {
      if (this.channel && this.isSubscribed && this.pendingRoom) {
        void this.channel.send({
          type: 'broadcast',
          event: 'room_announce',
          payload: this.pendingRoom,
        });
      }
    }, 3500);
  }

  private stopHeartbeat(): void {
    if (this.heartbeatTimer !== null) {
      window.clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  subscribe(onRoomsChange: (rooms: PublicRoomListing[]) => void): void {
    this.onRoomsChangeCb = onRoomsChange;
    const sb = getSupabase();
    const ch = sb.channel('rhino-public-lobby', {
      config: {
        presence: {key: this.myKey},
        broadcast: {self: false},
      },
    });
    this.channel = ch;
    this.isSubscribed = false;

    const emit = () => this.emitMerged();

    ch.on('presence', {event: 'sync'}, emit)
      .on('presence', {event: 'join'}, emit)
      .on('presence', {event: 'leave'}, emit)
      .on('broadcast', {event: 'room_announce'}, ({payload}) => {
        const room = payload as PublicRoomListing | undefined;
        if (room?.code) {
          this.broadcastRooms.set(room.code, {room, seenAt: Date.now()});
          this.emitMerged();
        }
      })
      .on('broadcast', {event: 'room_closed'}, ({payload}) => {
        const code = (payload as {code?: string} | undefined)?.code;
        if (code) {
          this.broadcastRooms.delete(code);
          this.emitMerged();
        }
      })
      .on('broadcast', {event: 'room_request'}, () => {
        // Another phone just opened Public Rooms: immediately announce our hosted room!
        if (this.channel && this.isSubscribed && this.pendingRoom) {
          void this.channel.send({
            type: 'broadcast',
            event: 'room_announce',
            payload: this.pendingRoom,
          });
        }
      })
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          this.isSubscribed = true;
          // Ask all existing hosts to announce immediately
          void ch.send({
            type: 'broadcast',
            event: 'room_request',
            payload: {from: this.myKey},
          });
          // Flush any room advertisement queued before SUBSCRIBED completed!
          if (this.pendingRoom) {
            try {
              await ch.track(this.pendingRoom);
            } catch {
              // Ignore track error
            }
            void ch.send({
              type: 'broadcast',
              event: 'room_announce',
              payload: this.pendingRoom,
            });
            this.startHeartbeat();
          }
          this.emitMerged();
        }
      });

    if (this.pruneTimer === null) {
      this.pruneTimer = window.setInterval(() => {
        if (this.broadcastRooms.size > 0) this.emitMerged();
      }, 4500);
    }
  }

  async advertiseRoom(room: PublicRoomListing): Promise<void> {
    this.pendingRoom = room;
    if (!this.channel || !this.isSubscribed) return;
    try {
      await this.channel.track(room);
    } catch {
      // Ignore track error
    }
    void this.channel.send({
      type: 'broadcast',
      event: 'room_announce',
      payload: room,
    });
    this.startHeartbeat();
  }

  async stopAdvertising(): Promise<void> {
    const closingCode = this.pendingRoom?.code;
    this.pendingRoom = null;
    this.stopHeartbeat();
    if (!this.channel) return;
    if (closingCode && this.isSubscribed) {
      void this.channel.send({
        type: 'broadcast',
        event: 'room_closed',
        payload: {code: closingCode},
      });
    }
    try {
      await this.channel.untrack();
    } catch {
      // Ignore untrack error
    }
  }

  disconnect(): void {
    this.stopHeartbeat();
    if (this.pruneTimer !== null) {
      window.clearInterval(this.pruneTimer);
      this.pruneTimer = null;
    }
    this.isSubscribed = false;
    this.pendingRoom = null;
    this.broadcastRooms.clear();
    if (this.channel) {
      const sb = getSupabase();
      void sb.removeChannel(this.channel);
      this.channel = null;
    }
  }
}

export interface LiveRaceCallbacks {
  onStatusChange: (status: 'connecting' | 'connected' | 'error', msg?: string) => void;
  onMembersChange: (members: RoomMember[]) => void;
  onRaceStart: (payload: RaceStartPayload) => void;
  onRivalUpdate: (telemetry: RivalTelemetry) => void;
  onSabotage?: (payload: RaceSabotagePayload) => void;
  onEmote?: (payload: RaceEmotePayload) => void;
}

export class LiveRaceRoom {
  readonly code: string;
  readonly isHost: boolean;
  readonly myPlayerId: string;
  private channel: RealtimeChannel | null = null;
  private lastSendMs = 0;

  constructor(code: string, isHost: boolean) {
    this.code = code.trim().toUpperCase().slice(0, 6);
    this.isHost = isHost;
    this.myPlayerId = getPlayerId();
  }

  connect(
    myNickname: string,
    mySkinId: RhinoSkinId,
    myAnimalId: AnimalId,
    cb: LiveRaceCallbacks,
  ): void {
    const sb = getSupabase();
    cb.onStatusChange('connecting');

    const ch = sb.channel(`rhino-race-${this.code}`, {
      config: {
        presence: {key: this.myPlayerId},
        broadcast: {self: false},
      },
    });
    this.channel = ch;

    const emitMembers = () => {
      const state = ch.presenceState<RoomMember>();
      const list: RoomMember[] = [];
      for (const entries of Object.values(state)) {
        if (entries && entries.length > 0) {
          list.push(entries[0]);
        }
      }
      list.sort((a, b) => Number(b.isHost) - Number(a.isHost) || a.nickname.localeCompare(b.nickname));
      cb.onMembersChange(list);
    };

    ch.on('presence', {event: 'sync'}, emitMembers)
      .on('presence', {event: 'join'}, emitMembers)
      .on('presence', {event: 'leave'}, emitMembers)
      .on('broadcast', {event: 'race_start'}, ({payload}) => {
        if (payload && typeof payload.seed === 'number') {
          cb.onRaceStart(payload as RaceStartPayload);
        }
      })
      .on('broadcast', {event: 'telemetry'}, ({payload}) => {
        if (payload && payload.playerId && payload.playerId !== this.myPlayerId) {
          cb.onRivalUpdate({
            ...(payload as Omit<RivalTelemetry, 'updatedAt'>),
            updatedAt: Date.now(),
          });
        }
      })
      .on('broadcast', {event: 'sabotage'}, ({payload}) => {
        const sab = payload as RaceSabotagePayload | undefined;
        if (sab && sab.fromPlayerId !== this.myPlayerId) {
          if (!sab.targetPlayerId || sab.targetPlayerId === this.myPlayerId) {
            cb.onSabotage?.(sab);
          }
        }
      })
      .on('broadcast', {event: 'emote'}, ({payload}) => {
        const em = payload as RaceEmotePayload | undefined;
        if (em && em.emoji) {
          cb.onEmote?.(em);
        }
      })
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          cb.onStatusChange('connected');
          await ch.track({
            playerId: this.myPlayerId,
            nickname: myNickname,
            skinId: mySkinId,
            animalId: myAnimalId,
            isHost: this.isHost,
          });
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          cb.onStatusChange('error', 'No se pudo conectar a la sala');
        }
      });
  }

  async updateMyPresence(nickname: string, skinId: RhinoSkinId, animalId: AnimalId = 'rhino'): Promise<void> {
    if (!this.channel) return;
    await this.channel.track({
      playerId: this.myPlayerId,
      nickname,
      skinId,
      animalId,
      isHost: this.isHost,
    });
  }

  async broadcastRaceStart(
    seed: number,
    worldId: WorldThemeId,
    goalMeters = 800,
    mode: RaceMode = 'normal',
    cupRound = 1,
  ): Promise<void> {
    if (!this.channel) return;
    await this.channel.send({
      type: 'broadcast',
      event: 'race_start',
      payload: {seed, worldId, goalMeters, mode, cupRound, startedAt: Date.now()},
    });
  }

  sendSabotage(
    fromNickname: string,
    kind: string,
    targetPlayerId?: string,
    powerEmoji?: string,
    powerName?: string,
  ): void {
    if (!this.channel) return;
    void this.channel.send({
      type: 'broadcast',
      event: 'sabotage',
      payload: {
        fromPlayerId: this.myPlayerId,
        fromNickname,
        kind,
        powerEmoji,
        powerName,
        targetPlayerId,
      } satisfies RaceSabotagePayload,
    });
  }

  sendEmote(fromNickname: string, emoji: string): void {
    if (!this.channel) return;
    void this.channel.send({
      type: 'broadcast',
      event: 'emote',
      payload: {
        fromPlayerId: this.myPlayerId,
        fromNickname,
        emoji,
      } satisfies RaceEmotePayload,
    });
  }

  sendTelemetry(
    data: Omit<RivalTelemetry, 'playerId' | 'updatedAt'>,
    force = false,
  ): void {
    if (!this.channel) return;
    const now = performance.now();
    if (!force && now - this.lastSendMs < 85) return; // ~12 Hz smooth throttle
    this.lastSendMs = now;
    void this.channel.send({
      type: 'broadcast',
      event: 'telemetry',
      payload: {
        ...data,
        playerId: this.myPlayerId,
      },
    });
  }

  disconnect(): void {
    if (this.channel) {
      const sb = getSupabase();
      void sb.removeChannel(this.channel);
      this.channel = null;
    }
  }
}
