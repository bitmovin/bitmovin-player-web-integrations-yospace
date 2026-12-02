import type { AdQuartile, SsaiAdQuartile } from 'bitmovin-player';
import type { BYSTrackingEventType } from './YospaceListenerAdapter';

export interface AdQuartiles {
  // Key of the player `AdQuartile` enum. null for `complete`: the `AdFinished` event covers it.
  player: keyof typeof AdQuartile | null;
  analytics: SsaiAdQuartile | null;
}

/**
 * Maps a Yospace tracking event to the quartile of the player API and of Bitmovin Analytics.
 * Both are null if the event is no quartile event.
 */
export const toAdQuartiles = (trackingEvent: BYSTrackingEventType): AdQuartiles => {
  switch (trackingEvent) {
    case 'firstQuartile':
      return { player: 'FIRST_QUARTILE', analytics: 'first' };
    case 'midpoint':
      return { player: 'MIDPOINT', analytics: 'midpoint' };
    case 'thirdQuartile':
      return { player: 'THIRD_QUARTILE', analytics: 'third' };
    case 'complete':
      return { player: null, analytics: 'completed' };
    default:
      return { player: null, analytics: null };
  }
};
