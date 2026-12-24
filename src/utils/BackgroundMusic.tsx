import React, {useEffect, useRef} from 'react';

export interface BackgroundMusicProps {
  readonly url?: string;
  readonly isPlaying: boolean;
  readonly isMuted?: boolean;
  readonly volume?: number;
}

export interface AudioBoundaries {
  readonly startSample: number;
  readonly endSample: number;
}

export interface SeamlessLoopResult {
  readonly buffer: AudioBuffer;
  readonly loopStartSec: number;
  readonly loopEndSec: number;
}

export function scanAudioBoundaries(buffer: AudioBuffer): AudioBoundaries {
  return {startSample: 0, endSample: buffer.length};
}

export function createSeamlessLoopBuffer(
  _ctx: AudioContext,
  buffer: AudioBuffer,
): SeamlessLoopResult {
  return {buffer, loopStartSec: 0, loopEndSec: buffer.duration};
}

interface WindowWithWebkitAudio extends Window {
  webkitAudioContext?: typeof AudioContext;
}

// 132 BPM upbeat savanna groove (100% offline Web Audio synthesis — zero external network requests)
const STEP_MS = Math.round((60 / 132 / 2) * 1000); // Eighth-note step (~227ms)
// D major pentatonic marimba riff (16 steps)
const MELODY_HZ = [
  587.33, 0, 659.25, 739.99,
  880.0, 0, 739.99, 659.25,
  587.33, 659.25, 739.99, 0,
  440.0, 0, 587.33, 0,
];
// Warm bass pulse (16 steps)
const BASS_HZ = [
  146.83, 0, 0, 146.83,
  164.81, 0, 146.83, 0,
  110.0, 0, 0, 110.0,
  130.81, 0, 146.83, 0,
];

function createNoiseBuffer(ctx: AudioContext): AudioBuffer {
  const len = Math.floor(ctx.sampleRate * 0.08);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) {
    data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  }
  return buf;
}

/**
 * Procedural 100% offline savanna percussion + marimba soundtrack.
 * Works completely without internet and respects mute, pause, and tab visibility.
 */
const BackgroundMusic: React.FC<BackgroundMusicProps> = ({
  isPlaying,
  isMuted = false,
  volume = 0.22,
}) => {
  const ctxRef = useRef<AudioContext | null>(null);
  const masterGainRef = useRef<GainNode | null>(null);
  const noiseBufRef = useRef<AudioBuffer | null>(null);
  const stepRef = useRef(0);
  const timerRef = useRef<number | null>(null);

  const stateRef = useRef({isPlaying, isMuted, volume});
  stateRef.current = {isPlaying, isMuted, volume};

  useEffect(() => {
    const ensureContext = () => {
      if (!ctxRef.current) {
        const Ctor =
          window.AudioContext ||
          (window as WindowWithWebkitAudio).webkitAudioContext;
        if (!Ctor) return null;
        const ctx = new Ctor();
        const master = ctx.createGain();
        master.gain.value =
          stateRef.current.isMuted || !stateRef.current.isPlaying
            ? 0
            : Math.max(0, Math.min(1, stateRef.current.volume));
        master.connect(ctx.destination);
        ctxRef.current = ctx;
        masterGainRef.current = master;
        noiseBufRef.current = createNoiseBuffer(ctx);
      }
      if (ctxRef.current.state === 'suspended') {
        ctxRef.current.resume().catch(() => {});
      }
      return ctxRef.current;
    };

    const onUnlock = () => {
      ensureContext();
    };
    const events = ['pointerdown', 'touchstart', 'keydown', 'click'] as const;
    for (const ev of events) {
      window.addEventListener(ev, onUnlock, {passive: true});
    }

    const playStep = () => {
      const {isPlaying: playing, isMuted: muted, volume: vol} = stateRef.current;
      if (!playing || muted || vol <= 0.001 || document.hidden) return;
      const ctx = ctxRef.current;
      const master = masterGainRef.current;
      if (!ctx || !master || ctx.state !== 'running') return;

      const now = ctx.currentTime + 0.01;
      const step = stepRef.current % 16;
      stepRef.current = (stepRef.current + 1) % 16;

      // 1. Tribal kick / stomp drum on beats 0, 4, 6, 8, 12
      if (step === 0 || step === 4 || step === 6 || step === 8 || step === 12) {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(step % 4 === 0 ? 128 : 105, now);
        osc.frequency.exponentialRampToValueAtTime(42, now + 0.13);
        g.gain.setValueAtTime(0.42, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
        osc.connect(g);
        g.connect(master);
        osc.start(now);
        osc.stop(now + 0.16);
      }

      // 2. Crisp savanna shaker on off-beats
      if (noiseBufRef.current && (step % 2 === 1 || step === 14)) {
        const src = ctx.createBufferSource();
        src.buffer = noiseBufRef.current;
        const hp = ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = 4200;
        const g = ctx.createGain();
        g.gain.setValueAtTime(step % 4 === 3 ? 0.14 : 0.08, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
        src.connect(hp);
        hp.connect(g);
        g.connect(master);
        src.start(now);
      }

      // 3. Warm wooden marimba melody
      const mFreq = MELODY_HZ[step];
      if (mFreq > 0) {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(mFreq, now);
        g.gain.setValueAtTime(0.18, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
        osc.connect(g);
        g.connect(master);
        osc.start(now);
        osc.stop(now + 0.2);
      }

      // 4. Deep rhythmic bass
      const bFreq = BASS_HZ[step];
      if (bFreq > 0) {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(bFreq, now);
        g.gain.setValueAtTime(0.24, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.21);
        osc.connect(g);
        g.connect(master);
        osc.start(now);
        osc.stop(now + 0.22);
      }
    };

    timerRef.current = window.setInterval(playStep, STEP_MS);

    const onVisChange = () => {
      const ctx = ctxRef.current;
      if (!ctx) return;
      if (document.hidden) {
        ctx.suspend().catch(() => {});
      } else if (stateRef.current.isPlaying && !stateRef.current.isMuted) {
        ctx.resume().catch(() => {});
      }
    };
    document.addEventListener('visibilitychange', onVisChange);

    return () => {
      if (timerRef.current !== null) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
      for (const ev of events) {
        window.removeEventListener(ev, onUnlock);
      }
      document.removeEventListener('visibilitychange', onVisChange);
      if (ctxRef.current) {
        ctxRef.current.close().catch(() => {});
        ctxRef.current = null;
        masterGainRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    const master = masterGainRef.current;
    const ctx = ctxRef.current;
    if (!master || !ctx) return;
    const target = isPlaying && !isMuted ? Math.max(0, Math.min(1, volume)) : 0;
    master.gain.setTargetAtTime(target, ctx.currentTime, 0.04);
    if (isPlaying && !isMuted && ctx.state === 'suspended' && !document.hidden) {
      ctx.resume().catch(() => {});
    }
  }, [isPlaying, isMuted, volume]);

  return null;
};

export {BackgroundMusic};
export default BackgroundMusic;
