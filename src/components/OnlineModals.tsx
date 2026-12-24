import {
  Check,
  Copy,
  Crown,
  Play,
  RefreshCw,
  Swords,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import React, {useState} from 'react';
import {THEME} from '../constants';
import {
  type LeaderboardEntry,
  type RoomMember,
} from '../utils/multiplayer';
import {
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
}

export function MultiplayerModal({
  nickname,
  onChangeNickname,
  roomCode,
  isHost,
  roomStatus,
  roomError,
  members,
  selectedWorld,
  onSelectWorld,
  onCreateRoom,
  onJoinRoom,
  onStartRace,
  onLeaveRoom,
  onClose,
}: {
  nickname: string;
  onChangeNickname: (val: string) => void;
  roomCode: string | null;
  isHost: boolean;
  roomStatus: 'idle' | 'connecting' | 'connected' | 'error';
  roomError: string;
  members: RoomMember[];
  selectedWorld: WorldThemeId;
  onSelectWorld: (w: WorldThemeId) => void;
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
            <Users size={22} />
            MULTIJUGADOR EN VIVO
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
        <div className="w-full flex items-center gap-2 bg-[#3c1e0f] border border-amber-600/50 rounded-xl px-3 py-2">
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
            <button
              type="button"
              onClick={onCreateRoom}
              className="w-full min-h-[48px] px-4 py-2.5 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 text-base font-black flex items-center justify-center gap-2 border-2 border-cyan-100 cursor-pointer"
              style={{fontFamily: THEME.fontDisplay}}>
              <Crown size={18} />
              CREAR SALA NUEVA
            </button>

            <div className="w-full rounded-xl bg-[#3c1e0f] border border-amber-500/40 p-3 space-y-2">
              <div className="text-xs font-extrabold text-amber-200">
                ¿Tu amigo creó una sala? Ingresa el código de 4 letras:
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  maxLength={6}
                  value={joinInput}
                  onChange={(e) => setJoinInput(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                  placeholder="Ej: R4K9"
                  className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-[#221007] border border-cyan-500/60 text-cyan-200 text-base font-black tracking-widest uppercase outline-none text-center"
                />
                <button
                  type="button"
                  disabled={joinInput.length < 4}
                  onClick={() => onJoinRoom(joinInput)}
                  className="px-4 py-2 min-h-[44px] rounded-xl bg-emerald-400 hover:bg-emerald-300 disabled:opacity-45 text-slate-950 text-sm font-black cursor-pointer">
                  Entrar
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="w-full space-y-3">
            {/* Room Code Box */}
            <div className="w-full rounded-xl bg-[#1e1424] border border-cyan-400/70 p-3 flex items-center justify-between gap-2">
              <div>
                <div className="text-[10px] font-extrabold text-cyan-200/80 uppercase">
                  Código de sala (compártelo)
                </div>
                <div
                  className="text-3xl font-black tracking-[0.22em] text-cyan-300"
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
                <span>Jugadores en sala ({members.length})</span>
                <span className="text-emerald-300 text-[11px]">
                  {roomStatus === 'connected' ? '● En vivo' : 'Conectando...'}
                </span>
              </div>
              {members.length === 0 ? (
                <div className="text-xs text-amber-200/70 py-2 text-center">
                  Conectando a la sala...
                </div>
              ) : (
                members.map((m) => {
                  const sk = getSkinById(m.skinId);
                  return (
                    <div
                      key={m.playerId}
                      className="flex items-center justify-between gap-2 rounded-lg bg-[#2b150a] px-2.5 py-1.5 border border-amber-700/40">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-4 h-4 rounded-full border border-white/40 shrink-0"
                          style={{background: sk.previewBg}}
                        />
                        <span className="text-xs font-black text-white truncate">
                          {m.nickname}
                        </span>
                        {m.isHost && (
                          <Crown size={12} className="text-yellow-300 shrink-0" />
                        )}
                      </div>
                      <span className="text-[10px] font-bold text-amber-200/80 shrink-0">
                        {sk.name}
                      </span>
                    </div>
                  );
                })
              )}
            </div>

            {/* World Selector for Host */}
            {isHost && (
              <div className="w-full space-y-1.5">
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
            )}

            {/* Start Race / Waiting */}
            {isHost ? (
              <button
                type="button"
                disabled={roomStatus !== 'connected'}
                onClick={onStartRace}
                className="w-full min-h-[48px] px-4 py-2.5 rounded-xl bg-emerald-400 hover:bg-emerald-300 disabled:opacity-50 text-slate-950 text-base font-black flex items-center justify-center gap-2 border-2 border-emerald-100 cursor-pointer"
                style={{fontFamily: THEME.fontDisplay}}>
                <Play size={18} fill="#020617" />
                ¡EMPEZAR CARRERA!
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
  loading,
  error,
  onRefresh,
  onChallengeEntry,
  onChallengeSeed,
  onClose,
}: {
  nickname: string;
  onChangeNickname: (val: string) => void;
  entries: LeaderboardEntry[];
  loading: boolean;
  error: string;
  onRefresh: () => void;
  onChallengeEntry: (entry: LeaderboardEntry) => void;
  onChallengeSeed: (seed: number) => void;
  onClose: () => void;
}) {
  const [seedInput, setSeedInput] = useState('');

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
        ) : loading && entries.length === 0 ? (
          <div className="w-full py-6 text-center text-xs font-bold text-amber-200/80">
            Cargando récords online...
          </div>
        ) : entries.length === 0 ? (
          <div className="w-full py-6 text-center text-xs font-bold text-amber-200/80">
            ¡Todavía no hay puntajes! Juega una partida y sé el #1 del ranking.
          </div>
        ) : (
          <div className="w-full space-y-1.5 max-h-[300px] overflow-y-auto pr-0.5">
            {entries.map((entry, idx) => {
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
                        {entry.score.toLocaleString()} pts · {entry.distance}m · Pista #{entry.track_seed}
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
