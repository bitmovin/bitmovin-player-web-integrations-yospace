import type { AdQuartile, SsaiAdQuartile } from 'bitmovin-player';
import type { BYSTrackingEventType } from './YospaceListenerAdapter';

export interface AdQuartiles {
  // Key of the player `AdQuartile` enum. null for `complete`: the `AdFinished` event covers it.
  playerAdQuartile: keyof typeof AdQuartile | null;
  analyticsSsaiQuartile: SsaiAdQuartile | null;
}

/**
 * Maps a Yospace tracking event to the quartile of the player API and of Bitmovin Analytics.
 * Both are null if the event is no quartile event.
 */
export const toAdQuartiles = (trackingEvent: BYSTrackingEventType): AdQuartiles => {
  switch (trackingEvent) {
    case 'firstQuartile':
      return { playerAdQuartile: 'FIRST_QUARTILE', analyticsSsaiQuartile: 'first' };
    case 'midpoint':
      return { playerAdQuartile: 'MIDPOINT', analyticsSsaiQuartile: 'midpoint' };
    case 'thirdQuartile':
      return { playerAdQuartile: 'THIRD_QUARTILE', analyticsSsaiQuartile: 'third' };
    case 'complete':
      return { playerAdQuartile: null, analyticsSsaiQuartile: 'completed' };
    default:
      return { playerAdQuartile: null, analyticsSsaiQuartile: null };
  }
};
