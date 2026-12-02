import { describe, expect, it } from 'vitest';
import { toAdQuartiles } from '../src/ts/AdQuartiles';
import type { BYSTrackingEventType } from '../src/ts/YospaceListenerAdapter';

describe('toAdQuartiles', () => {
  it.each<[BYSTrackingEventType, string | null, string]>([
    ['firstQuartile', 'FIRST_QUARTILE', 'first'],
    ['midpoint', 'MIDPOINT', 'midpoint'],
    ['thirdQuartile', 'THIRD_QUARTILE', 'third'],
    ['complete', null, 'completed'],
  ])('maps %s to the player quartile %s and the analytics quartile %s', (trackingEvent, playerAdQuartile, analyticsSsaiQuartile) => {
    expect(toAdQuartiles(trackingEvent)).toEqual({ playerAdQuartile, analyticsSsaiQuartile });
  });

  // `toString`: a lookup on a plain object would find a prototype member
  it.each(['loaded', 'start', 'pause', 'skip', 'toString'])('returns no quartiles for %s', (trackingEvent) => {
    expect(toAdQuartiles(trackingEvent as BYSTrackingEventType)).toEqual({ playerAdQuartile: null, analyticsSsaiQuartile: null });
  });
});
