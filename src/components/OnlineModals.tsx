import {
  Calendar,
  Check,
  Copy,
  Crown,
  Flag,
  Gift,
  Globe,
  Play,
  RefreshCw,
  Swords,
  Target,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import React, {useState} from 'react';
import {THEME} from '../constants';
import {
  canClaimDailyChest,
  getDailyChallengeInfo,
  getNextDailyRewardAmount,
  type ActiveMission,
  type DailyChestState,
} from '../utils/missions';
import {
  type LeaderboardEntry,
  type PublicRoomListing,
  type RaceMode,
  type RoomMember,
} from '../utils/multiplayer';
import {
  getAnimalById,
  getSkinById,
  getWorldById,
  WORLD_THEMES,
  type WorldThemeId,
} from '../utils/shop';
import {MenuOverlay} from '../utils/helper';

export interface ActiveChallenge {
  targetNickname: string;
  targetScore: number;
  trackSeed: number;
  worldId: WorldThemeId;
  isDaily?: boolean;
}

const RACE_DISTANCES = [600, 800, 1200] as const;

export function MultiplayerModal({
  nickname,
  onChangeNickname,
  publicRooms,
  roomCode,
  isHost,
  roomStatus,
  roomError,
  members,
  selectedWorld,
  onSelectWorld,
  goalMeters,
  onSelectGoalMeters,
  raceMode,
  onSelectRaceMode,
  sessionWins,
  onCreateRoom,
  onJoinRoom,
  onStartRace,
  onLeaveRoom,
  onClose,
}: {
  nickname: string;
  onChangeNickname: (val: string) => void;
  publicRooms: PublicRoomListing[];
  roomCode: string | null;
  isHost: boolean;
  roomStatus: 'idle' | 'connecting' | 'connected' | 'error';
  roomError: string;
  members: RoomMember[];
  selectedWorld: WorldThemeId;
  onSelectWorld: (w: WorldThemeId) => void;
  goalMeters: number;
  onSelectGoalMeters: (m: number) => void;
  raceMode: RaceMode;
  onSelectRaceMode: (m: RaceMode) => void;
  sessionWins: Record<string, number>;
  onCreateRoom: () => void;
  onJoinRoom: (code: string) => void;
  onStartRace: () => void;
  onLeaveRoom: () => void;
  onClose: () => void;
}) {
  const [joinInput, setJoinInput] = useState('');
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    if (!roomCode) return;
    try {
      navigator.clipboard?.writeText(roomCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // Ignore clipboard errors
    }
  };

  return (
    <MenuOverlay tone="neutral" zIndex={60} backdropClassName="bg-black/85">
      <div className="w-full max-w-md max-h-[calc(100dvh-16px)] overflow-y-auto flex flex-col items-center bg-[#2b150a] border-2 border-cyan-400 rounded-2xl p-4 gap-3 shadow-2xl">
        <div className="w-full flex items-center justify-between">
          <h2
            className="text-xl sm:text-2xl font-bold text-cyan-300 flex items-center gap-2"
            style={{fontFamily: THEME.fontDisplay}}>
            <Globe size={22} />
            SALAS MULTIJUGADOR
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="p-1.5 rounded-lg bg-[#432211] text-amber-200 cursor-pointer">
            <X size={18} />
          </button>
        </div>

        {/* Editable Player Nickname */}
        <div className="w-full flex items-center gap-2 bg-[#3c1e0f] border border-amber-600/50 rounded-xl px-3 py-1.5">
          <span className="text-xs font-extrabold text-amber-200 shrink-0">Tu apodo:</span>
          <input
            type="text"
            maxLength={18}
            value={nickname}
            onChange={(e) => onChangeNickname(e.target.value)}
            placeholder="Tu nombre"
            className="flex-1 min-w-0 bg-transparent text-white text-sm font-black outline-none"
          />
        </div>

        {!roomCode ? (
          <div className="w-full space-y-3">
            {/* Live Public Rooms Directory (1-tap join — zero codes needed!) */}
            <div className="w-full rounded-xl bg-[#1d1626] border border-cyan-400/60 p-3 space-y-2">
              <div className="flex items-center justify-between text-xs font-black text-cyan-200">
                <span className="flex items-center gap-1.5">
                  <Users size={14} />
                  Salas Públicas Abiertas ({publicRooms.length})
                </span>
                <span className="text-[10px] text-emerald-300 animate-pulse">● En vivo</span>
              </div>

              {publicRooms.length === 0 ? (
                <div className="text-xs text-cyan-100/75 py-2 text-center">
                  No hay salas activas ahora. ¡Crea una pública y tus amigos la verán al instante!
                </div>
              ) : (
                <div className="space-y-1.5 max-h-[160px] overflow-y-auto">
                  {publicRooms.map((r) => {
                    const wd = getWorldById(r.worldId);
                    return (
                      <div
                        key={r.code}
                        className="flex items-center justify-between gap-2 rounded-lg bg-[#2c1f3a] border border-cyan-500/40 px-2.5 py-2">
                        <div className="min-w-0">
                          <div className="text-xs font-black text-white truncate">
                            Sala de {r.hostNickname}
                          </div>
                          <div className="text-[10px] font-bold text-cyan-200/85">
                            {wd.emoji} {wd.name.split(' ')[0]} · 🏁 {r.goalMeters}m · 👥 {r.playerCount}/4
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={r.status === 'racing'}
                          onClick={() => onJoinRoom(r.code)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-black shrink-0 cursor-pointer ${
                            r.status === 'racing'
                              ? 'bg-zinc-700 text-zinc-300'
                              : 'bg-emerald-400 hover:bg-emerald-300 text-slate-950'
                          }`}>
                          {r.status === 'racing' ? 'Corriendo' : 'Entrar'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={onCreateRoom}
              className="w-full min-h-[48px] px-4 py-2.5 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 text-base font-black flex items-center justify-center gap-2 border-2 border-cyan-100 cursor-pointer"
              style={{fontFamily: THEME.fontDisplay}}>
              <Crown size={18} />
              CREAR SALA PÚBLICA
            </button>

            {/* Optional direct code join */}
            <div className="w-full flex items-center gap-1.5 bg-[#3c1e0f] border border-amber-500/40 rounded-xl p-2">
              <input
                type="text"
                maxLength={6}
                value={joinInput}
                onChange={(e) => setJoinInput(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                placeholder="O entra por código (ej: R4K9)"
                className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-[#221007] text-cyan-200 text-xs font-black tracking-wider uppercase outline-none"
              />
              <button
                type="button"
                disabled={joinInput.length < 4}
                onClick={() => onJoinRoom(joinInput)}
                className="px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 disabled:opacity-45 text-[#2e180c] text-xs font-black shrink-0 cursor-pointer">
                Unirme
              </button>
            </div>
          </div>
        ) : (
          <div className="w-full space-y-3">
            {/* Active Public Room Header */}
            <div className="w-full rounded-xl bg-[#1e1424] border border-cyan-400/70 p-3 flex items-center justify-between gap-2">
              <div>
                <div className="text-[10px] font-extrabold text-emerald-300 uppercase">
                  ● Sala Pública Activa (visible para todos)
                </div>
                <div
                  className="text-2xl font-black tracking-[0.2em] text-cyan-300"
                  style={{fontFamily: THEME.fontDisplay}}>
                  {roomCode}
                </div>
              </div>
              <button
                type="button"
                onClick={handleCopy}
                className="px-3 py-2 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-300/60 text-cyan-200 text-xs font-black flex items-center gap-1 cursor-pointer">
                {copied ? <Check size={14} /> : <Copy size={14} />}
                {copied ? 'Copiado' : 'Copiar'}
              </button>
            </div>

            {roomError && (
              <div className="w-full rounded-lg bg-red-950/90 border border-red-400 p-2 text-xs font-bold text-red-200 text-center">
                {roomError}
              </div>
            )}

            {/* Connected Players Roster */}
            <div className="w-full rounded-xl bg-[#3c1e0f] border border-amber-500/40 p-3 space-y-1.5">
              <div className="flex items-center justify-between text-xs font-extrabold text-amber-200">
                <span>Corredores listos ({members.length})</span>
                <span className="text-emerald-300 text-[11px]">
                  {roomStatus === 'connected' ? '● Conectado' : 'Conectando...'}
                </span>
              </div>
              {members.map((m) => {
                const sk = getSkinById(m.skinId);
                const an = getAnimalById(m.animalId ?? 'rhino');
                return (
                  <div
                    key={m.playerId}
                    className="flex items-center justify-between gap-2 rounded-lg bg-[#2b150a] px-2.5 py-1.5 border border-amber-700/40">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-sm shrink-0">{an.emoji}</span>
                      <span className="text-xs font-black text-white truncate">
                        {m.nickname}
                      </span>
                      {m.isHost && <Crown size={12} className="text-yellow-300 shrink-0" />}
                    </div>
                    <span className="text-[10px] font-bold text-amber-200/80 shrink-0 flex items-center gap-1.5">
                      {(sessionWins[m.playerId] ?? 0) > 0 && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-400/25 text-yellow-200 font-black">
                          🏆 {sessionWins[m.playerId]}
                        </span>
                      )}
                      <span>
                        {an.name} · {sk.name.split(' ')[0]}
                      </span>
                    </span>
                  </div>
                );
              })}
            </div>

            {/* Host Controls: Mode + World + Race Finish Distance */}
            {isHost && (
              <div className="w-full space-y-2">
                <div className="space-y-1">
                  <div className="text-[11px] font-extrabold text-amber-200">
                    Modo de Competencia (máx. 20m entre rivales):
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        {id: 'normal', label: '🏁 Carrera'},
                        {id: 'cup', label: '🏆 Copa x3'},
                        {id: 'survival', label: '💀 Superviv.'},
                      ] as const
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => onSelectRaceMode(m.id)}
                        className={`py-1.5 rounded-lg text-[11px] font-black border cursor-pointer ${
                          raceMode === m.id
                            ? 'bg-cyan-400 text-slate-950 border-cyan-100'
                            : 'bg-[#3c1e0f] text-amber-200 border-amber-600/50'
                        }`}>
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>
                {raceMode !== 'cup' ? (
                  <div className="space-y-1">
                    <div className="text-[11px] font-extrabold text-amber-200">
                      Escenario de la carrera:
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {WORLD_THEMES.map((w) => (
                        <button
                          key={w.id}
                          type="button"
                          onClick={() => onSelectWorld(w.id)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-black border cursor-pointer ${
                            selectedWorld === w.id
                              ? 'bg-amber-400 text-[#2e180c] border-yellow-100'
                              : 'bg-[#3c1e0f] text-amber-200 border-amber-600/50'
                          }`}>
                          {w.emoji} {w.name.split(' ')[0]}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="rounded-lg bg-amber-950/60 border border-amber-400/50 px-2.5 py-1.5 text-[11px] font-bold text-amber-200">
                    🏆 Copa de 3 Mundos: 🌅 Sabana → ❄️ Nieve → 🌋 Volcán (600m c/u)
                  </div>
                )}
                {raceMode === 'normal' && (
                  <div className="space-y-1">
                    <div className="text-[11px] font-extrabold text-amber-200 flex items-center gap-1">
                      <Flag size={12} /> Distancia de la Meta:
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {RACE_DISTANCES.map((dist) => (
                        <button
                          key={dist}
                          type="button"
                          onClick={() => onSelectGoalMeters(dist)}
                          className={`py-1.5 rounded-lg text-xs font-black border cursor-pointer ${
                            goalMeters === dist
                              ? 'bg-emerald-400 text-slate-950 border-emerald-100'
                              : 'bg-[#3c1e0f] text-amber-200 border-amber-600/50'
                          }`}>
                          🏁 {dist}m
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {isHost ? (
              <button
                type="button"
                disabled={roomStatus !== 'connected'}
                onClick={onStartRace}
                className="w-full min-h-[48px] px-4 py-2.5 rounded-xl bg-emerald-400 hover:bg-emerald-300 disabled:opacity-50 text-slate-950 text-base font-black flex items-center justify-center gap-2 border-2 border-emerald-100 cursor-pointer"
                style={{fontFamily: THEME.fontDisplay}}>
                <Play size={18} fill="#020617" />
                {raceMode === 'cup'
                  ? '¡EMPEZAR COPA (3 MUNDOS)!'
                  : raceMode === 'survival'
                    ? '¡EMPEZAR SUPERVIVENCIA!'
                    : `¡EMPEZAR CARRERA (${goalMeters}m)!`}
              </button>
            ) : (
              <div className="w-full rounded-xl bg-cyan-950/70 border border-cyan-400/50 p-3 text-center text-xs font-extrabold text-cyan-200 animate-pulse">
                Esperando a que el anfitrión inicie la carrera...
              </div>
            )}

            <button
              type="button"
              onClick={onLeaveRoom}
              className="w-full py-2 rounded-xl bg-[#4f2a15] hover:bg-[#66371c] text-amber-100 text-xs font-extrabold border border-amber-500/50 cursor-pointer">
              Salir de la sala
            </button>
          </div>
        )}
      </div>
    </MenuOverlay>
  );
}

export function LeaderboardModal({
  nickname,
  onChangeNickname,
  entries,
  dailyEntries,
  loading,
  error,
  onRefresh,
  onChallengeEntry,
  onChallengeSeed,
  onPlayDailyTrack,
  onClose,
}: {
  nickname: string;
  onChangeNickname: (val: string) => void;
  entries: LeaderboardEntry[];
  dailyEntries: LeaderboardEntry[];
  loading: boolean;
  error: string;
  onRefresh: () => void;
  onChallengeEntry: (entry: LeaderboardEntry) => void;
  onChallengeSeed: (seed: number) => void;
  onPlayDailyTrack: () => void;
  onClose: () => void;
}) {
  const [seedInput, setSeedInput] = useState('');
  const [tab, setTab] = useState<'global' | 'daily'>('global');
  const daily = getDailyChallengeInfo();
  const visibleEntries = tab === 'daily' ? dailyEntries : entries;

  return (
    <MenuOverlay tone="neutral" zIndex={60} backdropClassName="bg-black/85">
      <div className="w-full max-w-md max-h-[calc(100dvh-16px)] overflow-y-auto flex flex-col items-center bg-[#2b150a] border-2 border-fuchsia-400 rounded-2xl p-4 gap-3 shadow-2xl">
        <div className="w-full flex items-center justify-between">
          <h2
            className="text-xl sm:text-2xl font-bold text-fuchsia-300 flex items-center gap-2"
            style={{fontFamily: THEME.fontDisplay}}>
            <Trophy size={22} />
            RANKING Y RETOS
          </h2>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onRefresh}
              aria-label="Actualizar ranking"
              className="p-1.5 rounded-lg bg-[#432211] text-amber-200 cursor-pointer">
              <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar"
              className="p-1.5 rounded-lg bg-[#432211] text-amber-200 cursor-pointer">
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Daily Challenge Highlight Banner */}
        <div className="w-full rounded-xl bg-gradient-to-r from-fuchsia-950/90 to-indigo-950/90 border border-fuchsia-400/80 p-3 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[10px] font-black text-fuchsia-300 uppercase flex items-center gap-1">
              <Calendar size={12} /> PISTA DEL DÍA · {daily.dateStr}
            </div>
            <div className="text-xs font-black text-white truncate">
              {daily.world.emoji} {daily.world.name} · Pista #{daily.seed}
            </div>
          </div>
          <button
            type="button"
            onClick={onPlayDailyTrack}
            className="px-3 py-2 rounded-xl bg-fuchsia-400 hover:bg-fuchsia-300 text-slate-950 text-xs font-black shrink-0 cursor-pointer">
            ¡Jugar Hoy!
          </button>
        </div>

        {/* Global vs Daily Tabs */}
        <div className="w-full grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => setTab('global')}
            className={`py-1.5 rounded-xl text-xs font-black border cursor-pointer ${
              tab === 'global'
                ? 'bg-amber-400 text-[#2e180c] border-yellow-100'
                : 'bg-[#432211] text-amber-200 border-amber-600/50'
            }`}>
            🏆 Top Global
          </button>
          <button
            type="button"
            onClick={() => setTab('daily')}
            className={`py-1.5 rounded-xl text-xs font-black border cursor-pointer ${
              tab === 'daily'
                ? 'bg-fuchsia-400 text-slate-950 border-fuchsia-100'
                : 'bg-[#432211] text-amber-200 border-amber-600/50'
            }`}>
            📅 Top de Hoy ({dailyEntries.length})
          </button>
        </div>

        {/* Editable Nickname */}
        <div className="w-full flex items-center gap-2 bg-[#3c1e0f] border border-amber-600/50 rounded-xl px-3 py-1.5">
          <span className="text-xs font-extrabold text-amber-200 shrink-0">Tu apodo:</span>
          <input
            type="text"
            maxLength={18}
            value={nickname}
            onChange={(e) => onChangeNickname(e.target.value)}
            placeholder="Tu nombre"
            className="flex-1 min-w-0 bg-transparent text-white text-sm font-black outline-none"
          />
        </div>

        {/* Direct Track Seed Challenge */}
        <div className="w-full flex items-center gap-1.5 bg-[#3c1e0f] border border-fuchsia-500/40 rounded-xl p-2">
          <input
            type="number"
            value={seedInput}
            onChange={(e) => setSeedInput(e.target.value)}
            placeholder="Código de pista (ej: 482910)"
            className="flex-1 min-w-0 bg-[#221007] rounded-lg px-2.5 py-1.5 text-xs font-bold text-white outline-none"
          />
          <button
            type="button"
            disabled={!seedInput || parseInt(seedInput, 10) <= 0}
            onClick={() => {
              const n = parseInt(seedInput, 10);
              if (n > 0) onChallengeSeed(n);
            }}
            className="px-3 py-1.5 rounded-lg bg-fuchsia-400 hover:bg-fuchsia-300 disabled:opacity-45 text-slate-950 text-xs font-black shrink-0 cursor-pointer">
            Correr pista
          </button>
        </div>

        {/* Top Scores List */}
        {error ? (
          <div className="w-full rounded-xl bg-red-950/80 border border-red-400 p-3 text-xs font-bold text-red-200 text-center">
            {error}
          </div>
        ) : loading && visibleEntries.length === 0 ? (
          <div className="w-full py-6 text-center text-xs font-bold text-amber-200/80">
            Cargando récords online...
          </div>
        ) : visibleEntries.length === 0 ? (
          <div className="w-full py-6 text-center text-xs font-bold text-amber-200/80">
            {tab === 'daily'
              ? '¡Nadie jugó la Pista del Día todavía! Sé el #1 de hoy.'
              : '¡Todavía no hay puntajes! Juega una partida y sé el #1 del ranking.'}
          </div>
        ) : (
          <div className="w-full space-y-1.5 max-h-[240px] overflow-y-auto pr-0.5">
            {visibleEntries.map((entry, idx) => {
              const sk = getSkinById(entry.skin_id);
              const wd = getWorldById(entry.world_id);
              const medal = idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : `#${idx + 1}`;
              return (
                <div
                  key={entry.id}
                  className="w-full rounded-xl bg-[#3c1e0f] border border-amber-600/40 p-2 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-sm font-black w-7 text-center shrink-0 text-amber-300">
                      {medal}
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-black text-white truncate flex items-center gap-1">
                        <span>{entry.nickname}</span>
                        <span className="text-[10px] font-bold text-amber-200/75">
                          {wd.emoji} {sk.name.split(' ')[0]}
                        </span>
                      </div>
                      <div className="text-[11px] font-extrabold text-amber-300 tabular-nums">
                        {entry.score.toLocaleString()} pts · {entry.distance}m · #{entry.track_seed}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onChallengeEntry(entry)}
                    className="px-2.5 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-[#2e180c] text-[11px] font-black flex items-center gap-1 shrink-0 cursor-pointer">
                    <Swords size={12} />
                    Desafiar
                  </button>
                </div>
              );
            })}
          </div>
        )}

        <button
          type="button"
          onClick={onClose}
          className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-[#2e180c] text-sm font-black border-2 border-yellow-100 cursor-pointer"
          style={{fontFamily: THEME.fontDisplay}}>
          Volver
        </button>
      </div>
    </MenuOverlay>
  );
}

export function MissionsModal({
  missions,
  dailyChest,
  onClaimDailyChest,
  onPlayDailyTrack,
  onClose,
}: {
  missions: ActiveMission[];
  dailyChest: DailyChestState;
  onClaimDailyChest: () => void;
  onPlayDailyTrack: () => void;
  onClose: () => void;
}) {
  const claimable = canClaimDailyChest(dailyChest);
  const {nextStreak, reward} = getNextDailyRewardAmount(dailyChest);
  const daily = getDailyChallengeInfo();

  return (
    <MenuOverlay tone="neutral" zIndex={60} backdropClassName="bg-black/85">
      <div className="w-full max-w-md max-h-[calc(100dvh-16px)] overflow-y-auto flex flex-col items-center bg-[#2b150a] border-2 border-amber-400 rounded-2xl p-4 gap-3 shadow-2xl">
        <div className="w-full flex items-center justify-between">
          <h2
            className="text-xl sm:text-2xl font-bold text-amber-300 flex items-center gap-2"
            style={{fontFamily: THEME.fontDisplay}}>
            <Target size={22} />
            MISIONES Y DIARIO
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="p-1.5 rounded-lg bg-[#432211] text-amber-200 cursor-pointer">
            <X size={18} />
          </button>
        </div>

        {/* Daily Chest Reward */}
        <div className="w-full rounded-xl bg-gradient-to-r from-amber-900/75 to-orange-900/75 border border-yellow-300/70 p-3 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-xs font-black text-yellow-200 flex items-center gap-1.5">
              <Gift size={15} /> Cofre Diario (Racha Día {claimable ? nextStreak : dailyChest.streak}/7)
            </div>
            <div className="text-[11px] font-bold text-amber-100/85">
              {claimable
                ? `¡Tu regalo de hoy está listo: +${reward} 🍊!`
                : '¡Ya reclamaste tu cofre de hoy! Vuelve mañana.'}
            </div>
          </div>
          <button
            type="button"
            disabled={!claimable}
            onClick={onClaimDailyChest}
            className={`px-3 py-2 rounded-xl text-xs font-black shrink-0 cursor-pointer ${
              claimable
                ? 'bg-emerald-400 hover:bg-emerald-300 text-slate-950 animate-pulse'
                : 'bg-zinc-800 text-zinc-400'
            }`}>
            {claimable ? `Abrir +${reward} 🍊` : 'Listo ✓'}
          </button>
        </div>

        {/* Daily Challenge Track */}
        <div className="w-full rounded-xl bg-fuchsia-950/70 border border-fuchsia-400/70 p-3 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-xs font-black text-fuchsia-200 flex items-center gap-1">
              <Calendar size={14} /> Desafío del Día ({daily.world.emoji} {daily.world.name})
            </div>
            <div className="text-[11px] font-bold text-fuchsia-100/80">
              Misma pista para todos hoy · Pista #{daily.seed}
            </div>
          </div>
          <button
            type="button"
            onClick={onPlayDailyTrack}
            className="px-3 py-2 rounded-xl bg-fuchsia-400 hover:bg-fuchsia-300 text-slate-950 text-xs font-black shrink-0 cursor-pointer">
            Correr
          </button>
        </div>

        {/* 3 Active Missions */}
        <div className="w-full space-y-2">
          <div className="text-xs font-black text-amber-200 uppercase">
            Misiones Activas (se completan solas al jugar)
          </div>
          {missions.map((m) => {
            const pct = Math.min(100, Math.round((m.progress / Math.max(1, m.target)) * 100));
            return (
              <div
                key={m.id}
                className="w-full rounded-xl bg-[#3c1e0f] border border-amber-500/50 p-2.5 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-black text-white">{m.title}</span>
                  <span className="px-2 py-0.5 rounded-full bg-yellow-400/20 border border-yellow-300/60 text-yellow-200 text-[11px] font-black shrink-0">
                    +🍊 {m.reward}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <div className="flex-1 h-2 rounded-full bg-[#221007] overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-amber-400 to-emerald-400 transition-all"
                      style={{width: `${pct}%`}}
                    />
                  </div>
                  <span className="text-[11px] font-extrabold text-amber-200 tabular-nums shrink-0">
                    {m.progress}/{m.target}
                  </span>
                </div>
              </div>
            );
          })}
        </div>

        <button
          type="button"
          onClick={onClose}
          className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-[#2e180c] text-sm font-black border-2 border-yellow-100 cursor-pointer"
          style={{fontFamily: THEME.fontDisplay}}>
          Volver
        </button>
      </div>
    </MenuOverlay>
  );
}
