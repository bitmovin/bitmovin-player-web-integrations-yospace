import { vi } from 'vitest';
import type { YospaceAdListenerAdapter } from '../../src/ts/YospaceListenerAdapter';

// Stand-ins for Yospace SDK objects. All times are in milliseconds, as in the SDK.

export interface FakeAdvertOptions {
  id?: string;
  start: number;
  duration: number;
  skipOffset?: number;
  title?: string;
  filler?: boolean;
  nonLinear?: boolean;
}

export const createFakeAdvert = ({
  id = 'ad-1',
  start,
  duration,
  skipOffset = -1,
  title = 'Ad title',
  filler = false,
  nonLinear = false,
}: FakeAdvertOptions) => {
  const properties: Record<string, string> = { AdTitle: title, Advertiser: 'Advertiser', AdSystem: 'AdServer' };
  const linearCreative = {
    getCreativeIdentifier: () => `creative-${id}`,
    getAdvertIdentifier: () => `creative-ad-${id}`,
    getUniversalAdIds: () => [{ getValue: () => `uaid-${id}`, getAttributes: () => new Map([['idRegistry', 'ad-id.org']]) }],
    getClickThroughUrl: () => `https://example.com/${id}`,
    onClickThrough: vi.fn(),
  };
  return {
    getIdentifier: () => id,
    getStart: () => start,
    getDuration: () => duration,
    getSkipOffset: () => skipOffset,
    getSequence: () => 1,
    isFiller: () => filler,
    isNonLinear: () => nonLinear,
    getExtensions: () => null,
    getLineage: () => null,
    getLinearCreative: () => linearCreative,
    getProperty: (name: string) => (name in properties ? { getValue: () => properties[name] } : null),
    getCompanionCreative: () => [],
  };
};

export type FakeAdvert = ReturnType<typeof createFakeAdvert>;

export interface FakeAdBreakOptions {
  id?: string | null;
  start: number;
  duration: number;
  position?: string;
  adverts?: FakeAdvert[];
  nonLinear?: boolean;
}

export const createFakeAdBreak = ({ id = null, start, duration, position = 'midroll', adverts, nonLinear = false }: FakeAdBreakOptions) => {
  let active = true;
  return {
    getIdentifier: () => id,
    getStart: () => start,
    getDuration: () => duration,
    getPosition: () => position,
    getAdverts: () => adverts ?? [createFakeAdvert({ start, duration })],
    isActive: () => active,
    isNonLinear: () => nonLinear,
    setInactive: vi.fn(() => {
      active = false;
    }),
  };
};

export type FakeAdBreak = ReturnType<typeof createFakeAdBreak>;

export class FakeSession {
  state = 1; // SessionState.INITIALISED
  resultCode = 200;
  playbackUrl = 'https://cdn.example.com/stitched.m3u8';
  adBreaks: FakeAdBreak[] = [];
  currentAdvert: FakeAdvert | null = null;
  currentAdBreak: FakeAdBreak | null = null;
  observer: YospaceAdListenerAdapter | null = null;

  getSessionState = vi.fn(() => this.state);
  getResultCode = vi.fn(() => this.resultCode);
  getPlaybackUrl = vi.fn(() => this.playbackUrl);
  addAnalyticObserver = vi.fn((observer: YospaceAdListenerAdapter) => {
    this.observer = observer;
  });
  getAdBreaksByType = vi.fn(() => this.adBreaks);
  getCurrentAdvert = vi.fn(() => this.currentAdvert);
  getCurrentAdBreak = vi.fn(() => this.currentAdBreak);
  getAdBreakForPlayhead = vi.fn(
    (playhead: number) => this.adBreaks.find((b) => b.getStart() <= playhead && playhead < b.getStart() + b.getDuration()) ?? null,
  );
  onPlayerEvent = vi.fn();
  onPlayheadUpdate = vi.fn();
  onTimedMetadata = vi.fn();
  onVolumeChange = vi.fn();
  shutdown = vi.fn();

  // Content position = playhead minus all ad time before it
  getContentPositionForPlayhead = vi.fn((playhead: number) => {
    let adTime = 0;
    for (const adBreak of this.adBreaks) {
      const start = adBreak.getStart();
      const end = start + adBreak.getDuration();
      if (playhead >= end) {
        adTime += adBreak.getDuration();
      } else if (playhead > start) {
        adTime += playhead - start;
      }
    }
    return playhead - adTime;
  });

  getPlayheadForContentPosition = vi.fn((position: number) => {
    let playhead = position;
    for (const adBreak of this.adBreaks) {
      if (adBreak.getStart() <= playhead) {
        playhead += adBreak.getDuration();
      }
    }
    return playhead;
  });
}

type InitCallback = (event: { getPayload: () => FakeSession }) => void;

const createSessionClass = () =>
  class extends FakeSession {
    // session handed to the next `create` call
    static next: FakeSession | null = null;
    static create = vi.fn((_url: string, _properties: unknown, callback: InitCallback) => {
      const session = this.next ?? new this();
      callback({ getPayload: () => session });
    });
  };

export const FakeSessionVOD = createSessionClass();
export const FakeSessionLive = createSessionClass();
export const FakeSessionDVRLive = createSessionClass();
