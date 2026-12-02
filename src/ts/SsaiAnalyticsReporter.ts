import type { AdBreak, Advert } from '@yospace/admanagement-sdk';
import type { AdPosition, Bitmovin8Adapter, SsaiAdBreakMetadata, SsaiAdMetadata, SsaiAdQuartile, SsaiApi } from 'bitmovin-player';
import type { PlayerAPI } from 'bitmovin-player/modules/bitmovinplayer-core';
import { Logger } from './Logger';
import type { BYSTrackingEventType } from './YospaceListenerAdapter';

const AD_POSITIONS: string[] = ['preroll', 'midroll', 'postroll'];

const toQuartile = (trackingEvent: BYSTrackingEventType): SsaiAdQuartile | null => {
  switch (trackingEvent) {
    case 'firstQuartile':
      return 'first';
    case 'midpoint':
      return 'midpoint';
    case 'thirdQuartile':
      return 'third';
    case 'complete':
      return 'completed';
    default:
      return null;
  }
};

/**
 * Reports Yospace ad breaks to the SSAI API of the Bitmovin Analytics collector of the player.
 * Does nothing if the analytics module is not added to the player.
 */
export class SsaiAnalyticsReporter {
  private isAdBreakActive = false;

  constructor(private readonly player: PlayerAPI) {}

  /**
   * @param adBreak null if Yospace has no metadata for the ad break yet (possible for live streams)
   * @param includeAdCounts false if the list of adverts can be incomplete (live streams)
   */
  adBreakStart(adBreak: AdBreak | null, includeAdCounts: boolean): void {
    // Close a break which did not end properly, otherwise the collector stays in the ad state
    this.adBreakEnd();

    // Non-linear breaks are not reported
    if (adBreak?.isNonLinear()) {
      return;
    }

    this.isAdBreakActive = true;
    this.call((ssai) => ssai.adBreakStart(adBreak ? this.toAdBreakMetadata(adBreak, includeAdCounts) : undefined));
  }

  adStart(advert: Advert): void {
    if (!this.isAdBreakActive || advert.isNonLinear()) {
      return;
    }

    this.call((ssai) => ssai.adStart(this.toAdMetadata(advert)));
  }

  /**
   * @param trackingEvent Yospace tracking event. Only quartile events are reported.
   */
  adTrackingEvent(trackingEvent: BYSTrackingEventType): void {
    const quartile = toQuartile(trackingEvent);
    if (!this.isAdBreakActive || !quartile) {
      return;
    }

    this.call((ssai) => ssai.adQuartileFinished(quartile));
  }

  adBreakEnd(): void {
    if (!this.isAdBreakActive) {
      return;
    }

    this.isAdBreakActive = false;
    this.call((ssai) => ssai.adBreakEnd());
  }

  private call(fn: (ssai: SsaiApi) => void): void {
    // `analytics` is undefined if the analytics module is not added to the player
    const ssai: SsaiApi | undefined = (this.player.analytics as Bitmovin8Adapter | undefined)?.ssai;
    if (!ssai) {
      return;
    }

    // An analytics error must not break playback or ad tracking
    try {
      fn(ssai);
    } catch (e) {
      Logger.warn('[BitmovinYospacePlayer] SSAI analytics call failed: ' + e);
    }
  }

  private toAdBreakMetadata(adBreak: AdBreak, includeAdCounts: boolean): SsaiAdBreakMetadata {
    const position = adBreak.getPosition() as string;
    const metadata: SsaiAdBreakMetadata = {
      adPosition: AD_POSITIONS.includes(position) ? (position as AdPosition) : undefined,
    };

    if (includeAdCounts) {
      const linearAdverts = adBreak.getAdverts().filter((advert) => !advert.isNonLinear());
      metadata.expectedSlates = linearAdverts.filter((advert) => advert.isFiller()).length;
      metadata.expectedPaidAds = linearAdverts.length - metadata.expectedSlates;
    }

    return metadata;
  }

  private toAdMetadata(advert: Advert): SsaiAdMetadata {
    const creative = advert.getLinearCreative();
    const universalAdId = creative?.getUniversalAdIds()[0];

    return {
      adId: advert.getIdentifier() || undefined,
      adModule: 'yospace',
      adSystem: advert.getProperty('AdSystem')?.getValue() || undefined,
      advertiserName: advert.getProperty('Advertiser')?.getValue() || undefined,
      creativeAdId: creative?.getAdvertIdentifier() || undefined,
      creativeId: creative?.getCreativeIdentifier() || undefined,
      durationInMs: Math.round(advert.getDuration()),
      isSlate: advert.isFiller(),
      title: advert.getProperty('AdTitle')?.getValue() || undefined,
      universalAdIdRegistry: universalAdId?.getAttributes().get('idRegistry') || undefined,
      universalAdIdValue: universalAdId?.getValue() || undefined,
    };
  }
}
