'use client';

const ORDER_ALARM_AUDIO_URL = '/sounds/order-alarm.mp3';

let sharedAudioCtx: AudioContext | null = null;
let sharedMasterOut: AudioNode | null = null;
let sharedAlarmAudioEl: HTMLAudioElement | null = null;
let alarmAudioUnlocked = false;

function getOrCreateAlarmAudioElement(): HTMLAudioElement | null {
  if (typeof window === 'undefined' || typeof Audio === 'undefined') return null;
  if (!sharedAlarmAudioEl) {
    const audio = new Audio(ORDER_ALARM_AUDIO_URL);
    audio.preload = 'auto';
    audio.volume = 1.0;
    sharedAlarmAudioEl = audio;
  }
  return sharedAlarmAudioEl;
}

function getAudioContextClass(): typeof AudioContext | null {
  if (typeof window === 'undefined') return null;
  return (
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext ||
    null
  );
}

function getOrCreateAudioContext(): AudioContext | null {
  const AudioCtx = getAudioContextClass();
  if (!AudioCtx) return null;
  try {
    if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
      sharedAudioCtx = new AudioCtx();
      sharedMasterOut = null;
    }
    return sharedAudioCtx;
  } catch {
    return null;
  }
}

function getMasterOutput(ctx: AudioContext): AudioNode {
  if (sharedMasterOut && sharedMasterOut.context === ctx) {
    return sharedMasterOut;
  }
  const compressor = ctx.createDynamicsCompressor();
  compressor.threshold.setValueAtTime(-10, ctx.currentTime);
  compressor.knee.setValueAtTime(12, ctx.currentTime);
  compressor.ratio.setValueAtTime(8, ctx.currentTime);
  compressor.attack.setValueAtTime(0.003, ctx.currentTime);
  compressor.release.setValueAtTime(0.15, ctx.currentTime);

  const masterGain = ctx.createGain();
  masterGain.gain.setValueAtTime(1.0, ctx.currentTime);

  compressor.connect(masterGain);
  masterGain.connect(ctx.destination);
  sharedMasterOut = compressor;
  return compressor;
}

/**
 * Unlocks HTML5 Audio (custom MP3 alarm) and Web Audio fallback on the first user gesture
 * so background polling alarms can play reliably on desktop and mobile browsers.
 */
export async function unlockAlarmAudio(): Promise<boolean> {
  let unlocked = false;

  const audioEl = getOrCreateAlarmAudioElement();
  if (audioEl && !alarmAudioUnlocked) {
    try {
      audioEl.muted = true;
      audioEl.currentTime = 0;
      await audioEl.play();
      audioEl.pause();
      audioEl.currentTime = 0;
      audioEl.muted = false;
      audioEl.volume = 1.0;
      alarmAudioUnlocked = true;
      unlocked = true;
    } catch {
      audioEl.muted = false;
    }
  } else if (alarmAudioUnlocked) {
    unlocked = true;
  }

  const ctx = getOrCreateAudioContext();
  if (ctx) {
    try {
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }
      const buffer = ctx.createBuffer(1, 1, 22050);
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(ctx.destination);
      source.start(0);
      if (ctx.state === 'running') {
        unlocked = true;
      }
    } catch {
      // Ignore Web Audio unlock failure
    }
  }

  return unlocked;
}

/**
 * Stops any currently playing order alarm MP3.
 */
export function stopAlarmSound(): void {
  if (!sharedAlarmAudioEl) return;
  try {
    sharedAlarmAudioEl.pause();
    sharedAlarmAudioEl.currentTime = 0;
  } catch {
    // Ignore pause errors
  }
}

/**
 * Registers global interaction listeners to unlock audio as soon as the user taps or types.
 */
export function attachAlarmAudioUnlockListeners(): () => void {
  if (typeof window === 'undefined') return () => {};

  const events: Array<keyof WindowEventMap> = ['pointerdown', 'touchstart', 'keydown'];
  const handleUnlock = () => {
    void unlockAlarmAudio().then((unlocked) => {
      if (unlocked) {
        events.forEach((evt) => window.removeEventListener(evt, handleUnlock));
      }
    });
  };

  events.forEach((evt) => window.addEventListener(evt, handleUnlock, { passive: true }));
  return () => {
    events.forEach((evt) => window.removeEventListener(evt, handleUnlock));
  };
}

interface ToneStep {
  freq: number;
  offsetSec: number;
  durationSec: number;
  gain: number;
  type: OscillatorType;
}

function scheduleTone(ctx: AudioContext, output: AudioNode, baseTime: number, step: ToneStep): void {
  const start = baseTime + step.offsetSec;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = step.type;
  osc.frequency.setValueAtTime(step.freq, start);

  gain.gain.setValueAtTime(0.001, start);
  gain.gain.linearRampToValueAtTime(step.gain, start + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.001, start + step.durationSec);

  osc.connect(gain);
  gain.connect(output);

  osc.start(start);
  osc.stop(start + step.durationSec + 0.03);
}

// Loud, attention-grabbing multi-burst order-ready alarm for customers
const CHIME_PATTERN: ToneStep[] = [
  // Burst 1
  { freq: 880, offsetSec: 0.0, durationSec: 0.25, gain: 0.85, type: 'triangle' },
  { freq: 1760, offsetSec: 0.0, durationSec: 0.25, gain: 0.35, type: 'sine' },
  { freq: 1174.66, offsetSec: 0.14, durationSec: 0.28, gain: 0.85, type: 'triangle' },
  { freq: 1567.98, offsetSec: 0.28, durationSec: 0.42, gain: 0.9, type: 'sawtooth' },
  // Burst 2
  { freq: 1174.66, offsetSec: 0.72, durationSec: 0.22, gain: 0.85, type: 'triangle' },
  { freq: 1567.98, offsetSec: 0.86, durationSec: 0.28, gain: 0.9, type: 'sawtooth' },
  { freq: 2093.0, offsetSec: 1.0, durationSec: 0.55, gain: 0.9, type: 'triangle' },
  // Burst 3
  { freq: 1567.98, offsetSec: 1.48, durationSec: 0.25, gain: 0.85, type: 'triangle' },
  { freq: 2093.0, offsetSec: 1.62, durationSec: 0.65, gain: 0.95, type: 'sine' },
];

// Loud, crisp dual-strike counter bell for POS staff trigger
const RING_PATTERN: ToneStep[] = [
  { freq: 1174.66, offsetSec: 0.0, durationSec: 0.24, gain: 0.9, type: 'triangle' },
  { freq: 2349.32, offsetSec: 0.0, durationSec: 0.24, gain: 0.45, type: 'sine' },
  { freq: 1567.98, offsetSec: 0.22, durationSec: 0.42, gain: 0.95, type: 'triangle' },
  { freq: 2093.0, offsetSec: 0.22, durationSec: 0.42, gain: 0.5, type: 'sine' },
];

/**
 * Plays the custom digital alarm clock MP3 (/sounds/order-alarm.mp3) for order alarms
 * ('chime' for customer alerts, 'ring' for POS trigger), with Web Audio tone fallback.
 */
export async function playAlarmSound(variant: 'chime' | 'ring' = 'chime'): Promise<boolean> {
  if (variant === 'chime' && typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate([300, 120, 300, 120, 300]);
    } catch {
      // Ignore vibration errors on unsupported devices
    }
  }

  // 1. Primary: play uploaded digital alarm clock MP3
  const audioEl = getOrCreateAlarmAudioElement();
  if (audioEl) {
    try {
      audioEl.muted = false;
      audioEl.volume = 1.0;
      audioEl.currentTime = 0;
      await audioEl.play();
      alarmAudioUnlocked = true;
      return true;
    } catch {
      // Fall through to synthesized Web Audio backup if MP3 playback fails
    }
  }

  // 2. Fallback: synthesized Web Audio alert
  const ctx = getOrCreateAudioContext();
  if (!ctx) return false;

  try {
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
    if (ctx.state !== 'running') {
      return false;
    }

    const output = getMasterOutput(ctx);
    const baseTime = ctx.currentTime + 0.02;
    const pattern = variant === 'ring' ? RING_PATTERN : CHIME_PATTERN;
    pattern.forEach((step) => scheduleTone(ctx, output, baseTime, step));
    return true;
  } catch {
    return false;
  }
}

/**
 * Shows an OS/browser notification with sound enabled (silent: false).
 * Uses Service Worker showNotification when available (required on Android Chrome) and falls back to window Notification.
 */
export async function showAlarmNotification(
  title: string,
  body: string,
  tag = 'oursell-order-alarm'
): Promise<boolean> {
  if (typeof window === 'undefined' || !('Notification' in window)) return false;
  if (Notification.permission !== 'granted') return false;

  const options: NotificationOptions & { renotify?: boolean; vibrate?: number[] } = {
    body,
    tag,
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-192.png',
    requireInteraction: true,
    silent: false,
    renotify: true,
    vibrate: [300, 150, 300, 150, 300],
  };

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(title, options);
        return true;
      }
    }
  } catch {
    // Fall back to window Notification below
  }

  try {
    const notif = new Notification(title, {
      body,
      tag,
      icon: '/icons/icon-192.png',
      requireInteraction: true,
      silent: false,
    });
    notif.onclick = () => {
      try {
        window.focus();
      } catch {
        // Ignore focus errors
      }
      notif.close();
    };
    return true;
  } catch {
    return false;
  }
}
