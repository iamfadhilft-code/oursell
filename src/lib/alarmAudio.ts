'use client';

let sharedAudioCtx: AudioContext | null = null;
let sharedMasterOut: AudioNode | null = null;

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
 * Unlocks Web Audio on the first user gesture so background polling alarms can play.
 */
export async function unlockAlarmAudio(): Promise<boolean> {
  const ctx = getOrCreateAudioContext();
  if (!ctx) return false;
  try {
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
    const buffer = ctx.createBuffer(1, 1, 22050);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);
    source.start(0);
    return ctx.state === 'running';
  } catch {
    return false;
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
 * Plays a loud order alarm sound ('chime' for customer alerts, 'ring' for POS trigger).
 */
export async function playAlarmSound(variant: 'chime' | 'ring' = 'chime'): Promise<boolean> {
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

    if (variant === 'chime' && typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate([300, 120, 300, 120, 300]);
      } catch {
        // Ignore vibration errors on unsupported devices
      }
    }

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
