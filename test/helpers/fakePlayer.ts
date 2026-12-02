import { vi } from 'vitest';

// Subset of the Bitmovin Player exports the integration uses
export const PlayerEvent = {
  AdBreakFinished: 'adbreakfinished',
  AdBreakStarted: 'adbreakstarted',
  AdError: 'aderror',
  AdFinished: 'adfinished',
  AdLinearityChanged: 'adlinearitychanged',
  AdManifestLoaded: 'admanifestloaded',
  AdQuartile: 'adquartile',
  AdSkipped: 'adskipped',
  AdStarted: 'adstarted',
  Metadata: 'metadata',
  MetadataParsed: 'metadataparsed',
  Muted: 'muted',
  Paused: 'paused',
  PlaybackFinished: 'playbackfinished',
  Playing: 'playing',
  Ready: 'ready',
  Seek: 'seek',
  Seeked: 'seeked',
  StallEnded: 'stallended',
  StallStarted: 'stallstarted',
  TimeChanged: 'timechanged',
  Unmuted: 'unmuted',
} as const;

export const AdQuartile = {
  FIRST_QUARTILE: 'firstQuartile',
  MIDPOINT: 'midpoint',
  THIRD_QUARTILE: 'thirdQuartile',
} as const;

export const BufferType = { ForwardDuration: 'forwardduration', BackwardDuration: 'backwardduration' } as const;
export const MediaType = { Video: 'video', Audio: 'audio' } as const;

type Handler = (event: any) => void;

export interface FakePlayer {
  exports: { PlayerEvent: typeof PlayerEvent; AdQuartile: typeof AdQuartile; BufferType: typeof BufferType; MediaType: typeof MediaType };
  version: string;
  currentTime: number;
  duration: number;
  live: boolean;
  on: ReturnType<typeof vi.fn>;
  off: ReturnType<typeof vi.fn>;
  emit: (type: string, event?: Record<string, unknown>) => void;
  listenerCount: (type: string) => number;
  getCurrentTime: ReturnType<typeof vi.fn>;
  getDuration: ReturnType<typeof vi.fn>;
  isLive: ReturnType<typeof vi.fn>;
  load: ReturnType<typeof vi.fn>;
  unload: ReturnType<typeof vi.fn>;
  destroy: ReturnType<typeof vi.fn>;
  play: ReturnType<typeof vi.fn>;
  pause: ReturnType<typeof vi.fn>;
  seek: ReturnType<typeof vi.fn>;
  mute: ReturnType<typeof vi.fn>;
  setPlaybackSpeed: ReturnType<typeof vi.fn>;
  getBufferedRanges: ReturnType<typeof vi.fn>;
  getVolume: ReturnType<typeof vi.fn>;
  buffer: { getLevel: ReturnType<typeof vi.fn>; setTargetLevel: ReturnType<typeof vi.fn> };
  ads: { getModuleInfo: ReturnType<typeof vi.fn> };
  // Set by the analytics module only
  analytics?: { ssai: FakeSsai };
}

export interface FakeSsai {
  adBreakStart: ReturnType<typeof vi.fn>;
  adStart: ReturnType<typeof vi.fn>;
  adQuartileFinished: ReturnType<typeof vi.fn>;
  adBreakEnd: ReturnType<typeof vi.fn>;
}

/** SSAI API of the analytics collector, with each call recorded in `calls` as `[method, ...args]` */
export const createFakeSsai = () => {
  const calls: unknown[][] = [];
  const record =
    (method: string) =>
    (...args: unknown[]) => {
      calls.push([method, ...args]);
    };
  const ssai: FakeSsai = {
    adBreakStart: vi.fn(record('adBreakStart')),
    adStart: vi.fn(record('adStart')),
    adQuartileFinished: vi.fn(record('adQuartileFinished')),
    adBreakEnd: vi.fn(record('adBreakEnd')),
  };
  return { ssai, calls };
};

/**
 * Minimal Bitmovin Player stand-in with a working event emitter. Mutate `currentTime`, `duration` and `live` to
 * steer the getters.
 */
export const createFakePlayer = (): FakePlayer => {
  const handlers: Record<string, Handler[]> = {};

  const player: FakePlayer = {
    exports: { PlayerEvent, AdQuartile, BufferType, MediaType },
    version: '8.0.0',
    currentTime: 0,
    duration: 0,
    live: false,
    on: vi.fn((type: string, handler: Handler) => {
      (handlers[type] ??= []).push(handler);
    }),
    off: vi.fn((type: string, handler: Handler) => {
      handlers[type] = (handlers[type] ?? []).filter((h) => h !== handler);
    }),
    emit: (type, event = {}) => {
      [...(handlers[type] ?? [])].forEach((handler) => handler({ type, timestamp: Date.now(), ...event }));
    },
    listenerCount: (type) => (handlers[type] ?? []).length,
    getCurrentTime: vi.fn(() => player.currentTime),
    getDuration: vi.fn(() => player.duration),
    isLive: vi.fn(() => player.live),
    load: vi.fn(() => Promise.resolve()),
    unload: vi.fn(() => Promise.resolve()),
    destroy: vi.fn(() => Promise.resolve()),
    play: vi.fn(() => Promise.resolve()),
    pause: vi.fn(),
    seek: vi.fn(() => true),
    mute: vi.fn(),
    setPlaybackSpeed: vi.fn(),
    getBufferedRanges: vi.fn(() => []),
    getVolume: vi.fn(() => 42),
    buffer: {
      getLevel: vi.fn((type: string, media: string) => ({ level: 0, targetLevel: 0, type, media })),
      setTargetLevel: vi.fn(),
    },
    ads: { getModuleInfo: vi.fn(() => ({ name: 'advertising', version: '8.0.0' })) },
  };

  return player;
};
