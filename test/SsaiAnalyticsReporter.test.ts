import { describe, expect, it, vi } from 'vitest';
import type { AdBreak, Advert } from '@yospace/admanagement-sdk';
import type { PlayerAPI } from 'bitmovin-player/modules/bitmovinplayer-core';
import { SsaiAnalyticsReporter } from '../src/ts/SsaiAnalyticsReporter';
import { Logger } from '../src/ts/Logger';
import type { BYSTrackingEventType } from '../src/ts/YospaceListenerAdapter';
import { createFakeSsai } from './helpers/fakePlayer';
import { createFakeAdBreak, createFakeAdvert } from './helpers/fakeYospace';

const asAdBreak = (adBreak: ReturnType<typeof createFakeAdBreak>) => adBreak as unknown as AdBreak;
const asAdvert = (advert: ReturnType<typeof createFakeAdvert>) => advert as unknown as Advert;

const paidAd = createFakeAdvert({ id: 'paid', start: 0, duration: 15000.4 });
const slate = createFakeAdvert({ id: 'slate', start: 15000, duration: 5000, filler: true });
const overlay = createFakeAdvert({ id: 'overlay', start: 0, duration: 10000, nonLinear: true });
const midroll = createFakeAdBreak({ start: 0, duration: 20000, adverts: [paidAd, slate, overlay] });

const setup = () => {
  const { ssai, calls } = createFakeSsai();
  const player = { analytics: { ssai } };
  const reporter = new SsaiAnalyticsReporter(player as unknown as PlayerAPI);
  return { player, ssai, calls, reporter };
};

describe('SsaiAnalyticsReporter', () => {
  describe('ad breaks', () => {
    it('reports position and the counts of paid ads and slates, without non-linear ads', () => {
      const { calls, reporter } = setup();

      reporter.adBreakStart(asAdBreak(midroll), true);

      expect(calls).toEqual([['adBreakStart', { adPosition: 'midroll', expectedPaidAds: 1, expectedSlates: 1 }]]);
    });

    it('omits the ad counts if the list of adverts can be incomplete', () => {
      const { calls, reporter } = setup();

      reporter.adBreakStart(asAdBreak(midroll), false);

      expect(calls).toEqual([['adBreakStart', { adPosition: 'midroll' }]]);
    });

    it.each(['preroll', 'midroll', 'postroll'])('reports the position %s', (position) => {
      const { ssai, reporter } = setup();

      reporter.adBreakStart(asAdBreak(createFakeAdBreak({ start: 0, duration: 1000, position })), false);

      expect(ssai.adBreakStart).toHaveBeenCalledWith({ adPosition: position });
    });

    it('omits a position the collector does not know', () => {
      const { ssai, reporter } = setup();

      reporter.adBreakStart(asAdBreak(createFakeAdBreak({ start: 0, duration: 1000, position: 'unknown' })), false);

      expect(ssai.adBreakStart).toHaveBeenCalledWith({ adPosition: undefined });
    });

    it('starts a break without metadata if Yospace has none', () => {
      const { calls, reporter } = setup();

      reporter.adBreakStart(null, false);

      expect(calls).toEqual([['adBreakStart', undefined]]);
    });

    it('closes an open break before the next one starts', () => {
      const { calls, reporter } = setup();

      reporter.adBreakStart(asAdBreak(midroll), false);
      reporter.adBreakStart(asAdBreak(midroll), false);

      expect(calls.map(([method]) => method)).toEqual(['adBreakStart', 'adBreakEnd', 'adBreakStart']);
    });

    it('ends a break only once', () => {
      const { calls, reporter } = setup();

      reporter.adBreakStart(asAdBreak(midroll), false);
      reporter.adBreakEnd();
      reporter.adBreakEnd();

      expect(calls.map(([method]) => method)).toEqual(['adBreakStart', 'adBreakEnd']);
    });

    it('does not report a non-linear break, but closes an open break', () => {
      const { calls, reporter } = setup();
      const nonLinearBreak = createFakeAdBreak({ start: 0, duration: 10000, adverts: [overlay], nonLinear: true });

      reporter.adBreakStart(asAdBreak(midroll), false);
      reporter.adBreakStart(asAdBreak(nonLinearBreak), false);
      reporter.adStart(asAdvert(paidAd));
      reporter.adBreakEnd();

      expect(calls.map(([method]) => method)).toEqual(['adBreakStart', 'adBreakEnd']);
    });
  });

  describe('ads', () => {
    it('reports the ad metadata', () => {
      const { ssai, reporter } = setup();

      reporter.adBreakStart(asAdBreak(midroll), false);
      reporter.adStart(asAdvert(paidAd));

      expect(ssai.adStart).toHaveBeenCalledWith({
        adId: 'paid',
        adModule: 'yospace',
        adSystem: 'AdServer',
        advertiserName: 'Advertiser',
        creativeAdId: 'creative-ad-paid',
        creativeId: 'creative-paid',
        durationInMs: 15000,
        isSlate: false,
        title: 'Ad title',
        universalAdIdRegistry: 'ad-id.org',
        universalAdIdValue: 'uaid-paid',
      });
    });

    it('reports a slate', () => {
      const { ssai, reporter } = setup();

      reporter.adBreakStart(asAdBreak(midroll), false);
      reporter.adStart(asAdvert(slate));

      expect(ssai.adStart).toHaveBeenCalledWith(expect.objectContaining({ isSlate: true, durationInMs: 5000 }));
    });

    it('does not report a non-linear ad', () => {
      const { ssai, reporter } = setup();

      reporter.adBreakStart(asAdBreak(midroll), false);
      reporter.adStart(asAdvert(overlay));

      expect(ssai.adStart).not.toHaveBeenCalled();
    });

    it('ignores ads and tracking events outside of a break', () => {
      const { calls, reporter } = setup();

      reporter.adStart(asAdvert(paidAd));
      reporter.adTrackingEvent('firstQuartile');

      expect(calls).toEqual([]);
    });
  });

  describe('quartiles', () => {
    it.each<[BYSTrackingEventType, string]>([
      ['firstQuartile', 'first'],
      ['midpoint', 'midpoint'],
      ['thirdQuartile', 'third'],
      ['complete', 'completed'],
    ])('maps the Yospace tracking event %s to the quartile %s', (trackingEvent, quartile) => {
      const { ssai, reporter } = setup();

      reporter.adBreakStart(asAdBreak(midroll), false);
      reporter.adTrackingEvent(trackingEvent);

      expect(ssai.adQuartileFinished).toHaveBeenCalledWith(quartile);
    });

    // `toString`: a lookup on a plain object would find a prototype member
    it.each(['loaded', 'start', 'pause', 'skip', 'toString'])('ignores the tracking event %s', (trackingEvent) => {
      const { ssai, reporter } = setup();

      reporter.adBreakStart(asAdBreak(midroll), false);
      reporter.adTrackingEvent(trackingEvent as BYSTrackingEventType);

      expect(ssai.adQuartileFinished).not.toHaveBeenCalled();
    });
  });

  describe('analytics module', () => {
    it('does nothing without an analytics module', () => {
      const reporter = new SsaiAnalyticsReporter({} as unknown as PlayerAPI);

      expect(() => {
        reporter.adBreakStart(asAdBreak(midroll), true);
        reporter.adStart(asAdvert(paidAd));
        reporter.adTrackingEvent('complete');
        reporter.adBreakEnd();
      }).not.toThrow();
    });

    it('keeps the break state if the analytics module is added later', () => {
      const { ssai } = createFakeSsai();
      const player: { analytics?: { ssai: typeof ssai } } = {};
      const reporter = new SsaiAnalyticsReporter(player as unknown as PlayerAPI);

      reporter.adBreakStart(asAdBreak(midroll), false);
      player.analytics = { ssai };
      reporter.adStart(asAdvert(paidAd));

      expect(ssai.adStart).toHaveBeenCalled();
    });

    it('logs and continues if the collector throws', () => {
      const { ssai, reporter } = setup();
      const warn = vi.spyOn(Logger, 'warn').mockImplementation(() => {});
      ssai.adBreakStart.mockImplementation(() => {
        throw new Error('collector failure');
      });

      expect(() => reporter.adBreakStart(asAdBreak(midroll), false)).not.toThrow();
      reporter.adStart(asAdvert(paidAd));

      expect(warn).toHaveBeenCalledWith(expect.stringContaining('collector failure'));
      expect(ssai.adStart).toHaveBeenCalled();
      warn.mockRestore();
    });
  });
});
