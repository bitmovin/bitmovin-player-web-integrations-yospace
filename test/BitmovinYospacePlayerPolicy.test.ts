import { describe, expect, it } from 'vitest';
import { DefaultBitmovinYospacePlayerPolicy } from '../src/ts/BitmovinYospacePlayerPolicy';
import type { BitmovinYospacePlayerAPI, YospaceAdBreak } from '../src/ts/BitmovinYospacePlayerAPI';

interface PlayerState {
  activeAd?: { isLinear: boolean; skippableAfter?: number } | null;
  adBreaks?: Partial<YospaceAdBreak>[];
  currentTime?: number;
  adImmune?: boolean;
  live?: boolean;
}

const createPolicy = (state: PlayerState = {}) => {
  const player = {
    ads: {
      getActiveAd: () => state.activeAd ?? null,
      list: () => state.adBreaks ?? [],
    },
    getCurrentTime: () => state.currentTime ?? 0,
    isAdImmunityActive: () => state.adImmune ?? false,
    isLive: () => state.live ?? false,
  };
  return new DefaultBitmovinYospacePlayerPolicy(player as unknown as BitmovinYospacePlayerAPI);
};

const adBreak = (scheduleTime: number, active = true): Partial<YospaceAdBreak> => ({ scheduleTime, active });

describe('DefaultBitmovinYospacePlayerPolicy', () => {
  describe('canSeek', () => {
    it('allows seeking during content', () => {
      expect(createPolicy().canSeek()).toBe(true);
    });

    it('denies seeking during an ad', () => {
      expect(createPolicy({ activeAd: { isLinear: true } }).canSeek()).toBe(false);
    });
  });

  describe('canSeekTo', () => {
    it('returns the target when no ad break is passed', () => {
      const policy = createPolicy({ currentTime: 10, adBreaks: [adBreak(5), adBreak(100)] });
      expect(policy.canSeekTo(50)).toBe(50);
    });

    it('redirects to the passed ad break', () => {
      const policy = createPolicy({ currentTime: 10, adBreaks: [adBreak(30)] });
      expect(policy.canSeekTo(50)).toBe(30);
    });

    it('redirects to the last of several passed ad breaks', () => {
      const policy = createPolicy({ currentTime: 10, adBreaks: [adBreak(20), adBreak(30), adBreak(40)] });
      expect(policy.canSeekTo(50)).toBe(40);
    });

    it('ignores inactive ad breaks', () => {
      const policy = createPolicy({ currentTime: 10, adBreaks: [adBreak(30, false)] });
      expect(policy.canSeekTo(50)).toBe(50);
    });

    it('does not redirect backward seeks', () => {
      const policy = createPolicy({ currentTime: 50, adBreaks: [adBreak(30)] });
      expect(policy.canSeekTo(10)).toBe(10);
    });

    it('does not redirect during ad immunity', () => {
      const policy = createPolicy({ currentTime: 10, adBreaks: [adBreak(30)], adImmune: true });
      expect(policy.canSeekTo(50)).toBe(50);
    });
  });

  describe('canSkip', () => {
    it('returns -1 without an active ad', () => {
      expect(createPolicy().canSkip()).toBe(-1);
    });

    it('returns -1 for live streams', () => {
      const policy = createPolicy({ activeAd: { isLinear: true, skippableAfter: 0 }, live: true });
      expect(policy.canSkip()).toBe(-1);
    });

    it.each([undefined, -1])('returns -1 when skippableAfter is %s', (skippableAfter) => {
      const policy = createPolicy({ activeAd: { isLinear: true, skippableAfter } });
      expect(policy.canSkip()).toBe(-1);
    });

    it('returns the remaining seconds before the skip offset', () => {
      const policy = createPolicy({ activeAd: { isLinear: true, skippableAfter: 5 }, currentTime: 2 });
      expect(policy.canSkip()).toBe(3);
    });

    it('returns 0 once the skip offset is reached', () => {
      const policy = createPolicy({ activeAd: { isLinear: true, skippableAfter: 5 }, currentTime: 5 });
      expect(policy.canSkip()).toBe(0);
    });
  });

  it('always allows mute and pause', () => {
    const policy = createPolicy({ activeAd: { isLinear: true } });
    expect(policy.canMute()).toBe(true);
    expect(policy.canPause()).toBe(true);
  });

  it('allows playback speed changes only during content', () => {
    expect(createPolicy().canChangePlaybackSpeed()).toBe(true);
    expect(createPolicy({ activeAd: { isLinear: true } }).canChangePlaybackSpeed()).toBe(false);
  });
});
