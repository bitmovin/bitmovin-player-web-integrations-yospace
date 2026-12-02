import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PlayerAPI } from 'bitmovin-player';
import { CONNECTION_TIMEOUT, PlayerEvent as YsPlayerEvent, SessionState, TimedMetadata } from '@yospace/admanagement-sdk';
import { InternalBitmovinYospacePlayer } from '../src/ts/InternalBitmovinYospacePlayer';
import {
  YospaceAssetType,
  YospaceErrorCode,
  YospacePlayerEvent,
  YospacePolicyErrorCode,
  YospaceSourceConfig,
} from '../src/ts/BitmovinYospacePlayerAPI';
import { YospacePlayerError } from '../src/ts/YospaceError';
import { AdQuartile, createFakePlayer, createFakeSsai, FakePlayer, PlayerEvent } from './helpers/fakePlayer';
import {
  createFakeAdBreak,
  createFakeAdvert,
  FakeAdBreak,
  FakeSession,
  FakeSessionDVRLive,
  FakeSessionLive,
  FakeSessionVOD,
} from './helpers/fakeYospace';
import { buildFrame, buildId3Tag } from './helpers/id3';

vi.mock('@yospace/admanagement-sdk', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@yospace/admanagement-sdk')>();
  const fakes = await import('./helpers/fakeYospace');
  return {
    ...actual,
    SessionVOD: fakes.FakeSessionVOD,
    SessionLive: fakes.FakeSessionLive,
    SessionDVRLive: fakes.FakeSessionDVRLive,
  };
});

const SOURCE_URL = 'https://example.com/master.m3u8';

const sessionClasses = {
  [YospaceAssetType.VOD]: FakeSessionVOD,
  [YospaceAssetType.LINEAR]: FakeSessionLive,
  [YospaceAssetType.DVRLIVE]: FakeSessionDVRLive,
};

// Mid-roll from 30s to 50s (absolute) with one 20s ad
const createMidroll = (skipOffset = -1) =>
  createFakeAdBreak({ start: 30000, duration: 20000, adverts: [createFakeAdvert({ start: 30000, duration: 20000, skipOffset })] });

interface SetupOptions {
  assetType?: YospaceAssetType;
  adBreaks?: FakeAdBreak[];
  source?: Partial<YospaceSourceConfig>;
}

const setup = async ({ assetType = YospaceAssetType.VOD, adBreaks = [createMidroll()], source = {} }: SetupOptions = {}) => {
  const player: FakePlayer = createFakePlayer();
  player.duration = 120;
  player.live = assetType !== YospaceAssetType.VOD;

  const SessionClass = sessionClasses[assetType];
  const session: FakeSession = new SessionClass();
  session.adBreaks = adBreaks;
  // the SDK reports fresh ad data after PLAYBACK_READY
  session.onPlayerEvent.mockImplementation((event: YsPlayerEvent) => {
    if (event === YsPlayerEvent.PLAYBACK_READY) {
      session.observer?.onAnalyticUpdate();
    }
  });
  SessionClass.next = session;

  const ysPlayer = new InternalBitmovinYospacePlayer(document.createElement('div'), player as unknown as PlayerAPI);

  const events: Record<string, any[]> = {};
  const listen = (...types: string[]) => {
    types.forEach((type) => {
      events[type] = [];
      ysPlayer.on(type as any, (event: any) => events[type].push(event));
    });
  };
  listen(...Object.values(YospacePlayerEvent));

  await ysPlayer.load({ hls: SOURCE_URL, assetType, ...source } as YospaceSourceConfig);

  return { player, session, ysPlayer, events, listen, observer: session.observer! };
};

// Event handlers run in a separate task. Fake timers delay a 0 ms timeout set from another timer by 1 ms.
const flush = () => vi.advanceTimersByTime(1);

describe('InternalBitmovinYospacePlayer', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    FakeSessionVOD.next = null;
    FakeSessionLive.next = null;
    FakeSessionDVRLive.next = null;
  });

  describe('load', () => {
    it('creates a VOD session and loads the stitched playback URL', async () => {
      const { player } = await setup();

      expect(FakeSessionVOD.create).toHaveBeenCalledWith(SOURCE_URL, expect.anything(), expect.any(Function));
      expect(player.load).toHaveBeenCalledWith(
        expect.objectContaining({ hls: 'https://cdn.example.com/stitched.m3u8', dash: undefined }),
        undefined,
        undefined,
      );
    });

    it('loads the stitched URL as DASH for DASH sources', async () => {
      const { player } = await setup({ source: { hls: undefined, dash: 'https://example.com/manifest.mpd' } });

      expect(player.load).toHaveBeenCalledWith(
        expect.objectContaining({ dash: 'https://cdn.example.com/stitched.m3u8', hls: undefined }),
        undefined,
        undefined,
      );
    });

    it('converts a VOD start offset from content time to playback time', async () => {
      const { player } = await setup({ source: { options: { startOffset: 40 } } });

      expect(player.load.mock.calls[0][0].options.startOffset).toBe(60);
    });

    it('rejects a source without HLS or DASH URL', async () => {
      const player = createFakePlayer();
      const ysPlayer = new InternalBitmovinYospacePlayer(document.createElement('div'), player as unknown as PlayerAPI);
      const errors: any[] = [];
      ysPlayer.on(YospacePlayerEvent.YospaceError, (e) => errors.push(e));

      const result = ysPlayer.load({ assetType: YospaceAssetType.VOD } as YospaceSourceConfig);

      await expect(result).rejects.toMatchObject({ code: YospaceErrorCode.SUPPORTED_SOURCE_MISSING });
      flush();
      expect(errors).toEqual([expect.objectContaining({ code: YospaceErrorCode.SUPPORTED_SOURCE_MISSING })]);
    });

    it('rejects and shuts the session down when it fails to initialise', async () => {
      const session = new FakeSessionVOD();
      session.state = SessionState.FAILED;
      session.resultCode = CONNECTION_TIMEOUT;
      FakeSessionVOD.next = session;
      const player = createFakePlayer();
      const ysPlayer = new InternalBitmovinYospacePlayer(document.createElement('div'), player as unknown as PlayerAPI);

      const error: YospacePlayerError = await ysPlayer
        .load({ hls: SOURCE_URL, assetType: YospaceAssetType.VOD })
        .then(() => Promise.reject(new Error('expected rejection')))
        .catch((e) => e);

      expect(error.code).toBe(YospaceErrorCode.NOT_INITIALISED);
      expect(error.data).toEqual({ errorCode: YospaceErrorCode.CONNECTION_TIMEOUT, errorMessage: '1003/CONNECTION_TIMEOUT' });
      expect(session.shutdown).toHaveBeenCalled();
      expect(player.load).not.toHaveBeenCalled();
      expect(ysPlayer.getYospaceSession()).toBeNull();
    });

    it('reports missing analytics with the HTTP status code', async () => {
      const session = new FakeSessionVOD();
      session.state = SessionState.NO_ANALYTICS;
      session.resultCode = 404;
      FakeSessionVOD.next = session;
      const ysPlayer = new InternalBitmovinYospacePlayer(document.createElement('div'), createFakePlayer() as unknown as PlayerAPI);

      await expect(ysPlayer.load({ hls: SOURCE_URL, assetType: YospaceAssetType.VOD })).rejects.toMatchObject({
        code: YospaceErrorCode.NO_ANALYTICS,
        data: { errorCode: YospaceErrorCode.UNKNOWN_ERROR, errorMessage: 'HTTP status code 404' },
      });
    });

    // Strings: enum member name and an inherited object property, as plain JS can pass anything
    it.each([99, undefined, 'VOD', 'toString'])('rejects a source with the unknown asset type %s', async (assetType) => {
      const ysPlayer = new InternalBitmovinYospacePlayer(document.createElement('div'), createFakePlayer() as unknown as PlayerAPI);

      await expect(ysPlayer.load({ hls: SOURCE_URL, assetType: assetType as unknown as YospaceAssetType })).rejects.toMatchObject({
        code: YospaceErrorCode.INVALID_SOURCE,
      });
    });

    it('waits for the first ad data update of live sessions', async () => {
      const { session } = await setup({ assetType: YospaceAssetType.LINEAR });

      expect(session.onPlayerEvent).toHaveBeenCalledWith(YsPlayerEvent.PLAYBACK_READY, 0);
    });
  });

  describe('VOD time mapping', () => {
    it('reports content time and duration without ad breaks', async () => {
      const { player, ysPlayer } = await setup();
      player.currentTime = 60;

      expect(ysPlayer.getCurrentTime()).toBe(40);
      expect(ysPlayer.getCurrentTime('absolutetime' as any)).toBe(60);
      expect(ysPlayer.getDuration()).toBe(100);
      expect(ysPlayer.getDuration('absolutetime' as any)).toBe(120);
    });

    it('reports time and duration of the active ad', async () => {
      const { player, session, ysPlayer } = await setup();
      session.currentAdBreak = session.adBreaks[0];
      session.currentAdvert = session.adBreaks[0].getAdverts()[0];
      player.currentTime = 35;

      expect(ysPlayer.getCurrentTime()).toBe(5);
      expect(ysPlayer.getDuration()).toBe(20);
    });

    it('seeks to the playback time of a content position', async () => {
      const { player, ysPlayer } = await setup();

      ysPlayer.forceSeek(40);

      expect(player.seek).toHaveBeenCalledWith(60, undefined);
    });

    it('reduces the buffer level by upcoming ad breaks', async () => {
      const { player, ysPlayer } = await setup();
      player.currentTime = 10;
      player.buffer.getLevel.mockReturnValue({ level: 50 });

      expect(ysPlayer.buffer.getLevel('forwardduration' as any, 'video' as any).level).toBe(30);
    });

    it('returns buffered ranges before an ad break unchanged', async () => {
      const { player, ysPlayer } = await setup();
      player.getBufferedRanges.mockReturnValue([{ start: 0, end: 20 }]);

      expect(ysPlayer.getBufferedRanges()).toEqual([{ start: 0, end: 20 }]);
    });

    it('maps a buffered range across an ad break to content time', async () => {
      const { player, ysPlayer } = await setup();
      player.getBufferedRanges.mockReturnValue([{ start: 0, end: 60 }]);

      expect(ysPlayer.getBufferedRanges()).toEqual([{ start: 0, end: 40 }]);
    });
  });

  describe('advertising API', () => {
    it('lists only upcoming, active ad breaks with ads', async () => {
      const preroll = createFakeAdBreak({ id: 'pre', start: 0, duration: 10000, position: 'preroll' });
      const midroll = createMidroll();
      const empty = createFakeAdBreak({ id: 'empty', start: 60000, duration: 0 });
      const inactive = createFakeAdBreak({ id: 'inactive', start: 80000, duration: 10000 });
      inactive.setInactive();
      const { session, ysPlayer } = await setup({ adBreaks: [preroll, midroll, empty, inactive] });
      session.currentAdBreak = preroll;

      const list = ysPlayer.ads.list();

      expect(list).toHaveLength(1);
      expect(list[0]).toMatchObject({ id: 'midroll-30-20', duration: 20, active: true, position: 'midroll' });
      // content time of the break start (30s minus the 10s pre-roll) with a small offset
      expect((list[0] as any).scheduleTime).toBeCloseTo(19.999, 5);
    });

    it('returns no ad breaks before a session exists', () => {
      const ysPlayer = new InternalBitmovinYospacePlayer(document.createElement('div'), createFakePlayer() as unknown as PlayerAPI);

      expect(ysPlayer.ads.list()).toEqual([]);
    });

    it('describes the active ad and ad break', async () => {
      const { session, ysPlayer } = await setup();
      session.currentAdBreak = session.adBreaks[0];
      session.currentAdvert = session.adBreaks[0].getAdverts()[0];

      expect(ysPlayer.ads.isLinearAdActive()).toBe(true);
      expect(ysPlayer.ads.getActiveAd()).toMatchObject({
        id: 'ad-1',
        isLinear: true,
        duration: 20,
        adTitle: 'Ad title',
        creativeId: 'creative-ad-1',
        clickThroughUrl: 'https://example.com/ad-1',
      });
      expect(ysPlayer.ads.getActiveAdBreak()).toMatchObject({ id: 'midroll-30-20', duration: 20 });
    });

    it('has no active ad during content', async () => {
      const { ysPlayer } = await setup();

      expect(ysPlayer.ads.isLinearAdActive()).toBe(false);
      expect(ysPlayer.ads.getActiveAd()).toBeNull();
      expect(ysPlayer.ads.getActiveAdBreak()).toBeNull();
    });

    it('rejects client-side ad scheduling', async () => {
      const { ysPlayer } = await setup();

      await expect(ysPlayer.ads.schedule({} as any)).rejects.toBe('CSAI is not supported for yospace stream');
    });

    it('marks the module info as Yospace integration', async () => {
      const { ysPlayer } = await setup();

      expect(ysPlayer.ads.getModuleInfo().name).toBe('advertising-yospace-integration');
    });
  });

  describe('ad skipping', () => {
    const enterAd = async (skipOffset: number, playerTime: number) => {
      const context = await setup({ adBreaks: [createMidroll(skipOffset)] });
      context.session.currentAdBreak = context.session.adBreaks[0];
      context.session.currentAdvert = context.session.adBreaks[0].getAdverts()[0];
      context.player.currentTime = playerTime;
      context.listen(PlayerEvent.AdSkipped);
      return context;
    };

    it('seeks to the end of a skippable ad', async () => {
      const { player, session, ysPlayer, events } = await enterAd(5000, 36);

      await ysPlayer.ads.skip();
      flush();

      expect(player.seek).toHaveBeenCalledWith(50, 'ad-skip');
      expect(session.onPlayerEvent).toHaveBeenCalledWith(YsPlayerEvent.ADVERT_SKIP, 36000);
      expect(events[PlayerEvent.AdSkipped]).toEqual([expect.objectContaining({ ad: expect.objectContaining({ id: 'ad-1' }) })]);
    });

    it('denies skipping before the skip offset', async () => {
      const { player, ysPlayer, events } = await enterAd(5000, 32);

      await ysPlayer.ads.skip();
      flush();

      expect(player.seek).not.toHaveBeenCalled();
      expect(events[YospacePlayerEvent.PolicyError]).toEqual([expect.objectContaining({ code: YospacePolicyErrorCode.SKIP_NOT_ALLOWED })]);
    });

    const enterPostroll = async () => {
      const postroll = createFakeAdBreak({
        start: 100000,
        duration: 20000,
        position: 'postroll',
        adverts: [createFakeAdvert({ start: 100000, duration: 20000, skipOffset: 0 })],
      });
      const context = await setup({ adBreaks: [postroll] });
      context.session.currentAdBreak = postroll;
      context.session.currentAdvert = postroll.getAdverts()[0];
      context.player.currentTime = 101;
      context.listen(PlayerEvent.PlaybackFinished);
      return context;
    };

    it('stops before a skipped post-roll and replays from the start', async () => {
      const { player, ysPlayer } = await enterPostroll();

      await ysPlayer.ads.skip();

      expect(player.pause).toHaveBeenCalled();
      expect(player.seek).toHaveBeenCalledWith(99);

      await ysPlayer.play();
      expect(player.seek).toHaveBeenLastCalledWith(0);
      expect(player.play).toHaveBeenCalled();
    });

    it('fires PlaybackFinished when skipping a post-roll', async () => {
      const { ysPlayer, events } = await enterPostroll();

      await ysPlayer.ads.skip();
      flush();

      expect(events[PlayerEvent.PlaybackFinished]).toHaveLength(1);
    });
  });

  describe('policy', () => {
    it('redirects a seek over an ad break and resumes the seek after the break', async () => {
      const { player, session, ysPlayer, observer, events } = await setup();
      player.currentTime = 10;

      ysPlayer.seek(60);
      flush();

      expect(player.seek).toHaveBeenLastCalledWith(expect.closeTo(29.999, 5), undefined);
      expect(events[YospacePlayerEvent.PolicyError]).toEqual([
        expect.objectContaining({ code: YospacePolicyErrorCode.SEEK_TO_NOT_ALLOWED }),
      ]);

      session.currentAdBreak = session.adBreaks[0];
      player.currentTime = 50;
      observer.onAdvertBreakEnd();

      expect(player.seek).toHaveBeenLastCalledWith(80, 'yospace-ad-skipping');
    });

    it('denies seeking during an ad', async () => {
      const { player, session, ysPlayer, events } = await setup();
      session.currentAdvert = session.adBreaks[0].getAdverts()[0];

      expect(ysPlayer.seek(60)).toBe(false);
      flush();

      expect(player.seek).not.toHaveBeenCalled();
      expect(events[YospacePlayerEvent.PolicyError]).toEqual([expect.objectContaining({ code: YospacePolicyErrorCode.SEEK_NOT_ALLOWED })]);
    });

    it('denies playback speed changes during an ad', async () => {
      const { player, session, ysPlayer, events } = await setup();
      session.currentAdvert = session.adBreaks[0].getAdverts()[0];

      ysPlayer.setPlaybackSpeed(2);
      flush();

      expect(player.setPlaybackSpeed).not.toHaveBeenCalled();
      expect(events[YospacePlayerEvent.PolicyError]).toEqual([
        expect.objectContaining({ code: YospacePolicyErrorCode.CHANGE_PLAYBACK_SPEED_NOT_ALLOWED }),
      ]);
    });

    it('uses a custom policy', async () => {
      const { player, ysPlayer, events } = await setup();
      ysPlayer.setPolicy({
        canMute: () => false,
        canPause: () => false,
        canSeek: () => true,
        canSeekTo: (t) => t,
        canSkip: () => -1,
        canChangePlaybackSpeed: () => true,
      });

      ysPlayer.mute();
      ysPlayer.pause();
      flush();

      expect(player.mute).not.toHaveBeenCalled();
      expect(player.pause).not.toHaveBeenCalled();
      expect(events[YospacePlayerEvent.PolicyError].map((e) => e.code)).toEqual([
        YospacePolicyErrorCode.MUTE_NOT_ALLOWED,
        YospacePolicyErrorCode.PAUSE_NOT_ALLOWED,
      ]);
    });
  });

  describe('ad events', () => {
    it('translates the Yospace ad lifecycle into player ad events', async () => {
      const { player, session, ysPlayer, observer, listen, events } = await setup();
      listen(
        PlayerEvent.AdBreakStarted,
        PlayerEvent.AdStarted,
        PlayerEvent.AdQuartile,
        PlayerEvent.AdFinished,
        PlayerEvent.AdBreakFinished,
      );
      const adBreak = session.adBreaks[0];
      const advert = adBreak.getAdverts()[0];
      ysPlayer.setPlaybackSpeed(2);

      observer.onAdvertBreakStart(adBreak as any);
      session.currentAdBreak = adBreak;
      session.currentAdvert = advert;
      observer.onAdvertStart(advert as any);
      ['firstQuartile', 'midpoint', 'thirdQuartile', 'complete'].forEach((type) => observer.onTrackingEvent(type as any));
      observer.onAdvertEnd();
      session.currentAdvert = null;
      observer.onAdvertBreakEnd();

      // nothing is delivered synchronously
      expect(events[PlayerEvent.AdBreakStarted]).toHaveLength(0);
      flush();

      expect(events[PlayerEvent.AdBreakStarted]).toEqual([
        expect.objectContaining({ adBreak: expect.objectContaining({ id: 'midroll-30-20' }) }),
      ]);
      expect(events[PlayerEvent.AdStarted]).toEqual([
        expect.objectContaining({ ad: expect.objectContaining({ id: 'ad-1', companionAds: [] }) }),
      ]);
      expect(events[PlayerEvent.AdQuartile].map((e) => e.quartile)).toEqual([
        AdQuartile.FIRST_QUARTILE,
        AdQuartile.MIDPOINT,
        AdQuartile.THIRD_QUARTILE,
      ]);
      expect(events[PlayerEvent.AdFinished]).toEqual([expect.objectContaining({ ad: expect.objectContaining({ id: 'ad-1' }) })]);
      expect(events[PlayerEvent.AdBreakFinished]).toEqual([
        expect.objectContaining({ adBreak: expect.objectContaining({ id: 'midroll-30-20' }) }),
      ]);

      // normal speed during the break, user speed restored afterwards
      expect(player.setPlaybackSpeed.mock.calls.map((c) => c[0])).toEqual([2, 1, 2]);
    });

    it('uses a placeholder for an ad break the SDK did not resolve yet', async () => {
      const { observer, listen, events } = await setup();
      listen(PlayerEvent.AdBreakStarted);

      observer.onAdvertBreakStart(null);
      flush();

      expect(events[PlayerEvent.AdBreakStarted][0].adBreak).toBeNull();
    });

    it('triggers the click-through of the ad', async () => {
      const { session, observer, listen, events } = await setup();
      listen(PlayerEvent.AdStarted);
      const advert = session.adBreaks[0].getAdverts()[0];
      session.currentAdvert = advert;

      observer.onAdvertStart(advert as any);
      flush();
      events[PlayerEvent.AdStarted][0].ad.clickThroughUrlOpened();

      expect(advert.getLinearCreative().onClickThrough).toHaveBeenCalled();
    });
  });

  describe('SSAI analytics', () => {
    const playAdBreak = (observer: any, session: FakeSession) => {
      const adBreak = session.adBreaks[0];
      const advert = adBreak.getAdverts()[0];
      observer.onAdvertBreakStart(adBreak);
      session.currentAdBreak = adBreak;
      session.currentAdvert = advert;
      observer.onAdvertStart(advert);
      ['firstQuartile', 'midpoint', 'thirdQuartile', 'complete'].forEach((type) => observer.onTrackingEvent(type));
      observer.onAdvertEnd();
      session.currentAdvert = null;
      observer.onAdvertBreakEnd();
      session.currentAdBreak = null;
    };

    it('reports the Yospace ad lifecycle of a VOD stream with ad counts', async () => {
      const { player, session, observer } = await setup();
      const { ssai, calls } = createFakeSsai();
      player.analytics = { ssai };

      playAdBreak(observer, session);

      expect(calls).toEqual([
        ['adBreakStart', { adPosition: 'midroll', expectedPaidAds: 1, expectedSlates: 0 }],
        ['adStart', expect.objectContaining({ adId: 'ad-1', adModule: 'yospace', durationInMs: 20000 })],
        ['adQuartileFinished', 'first'],
        ['adQuartileFinished', 'midpoint'],
        ['adQuartileFinished', 'third'],
        ['adQuartileFinished', 'completed'],
        ['adBreakEnd'],
      ]);
    });

    it.each([YospaceAssetType.DVRLIVE, YospaceAssetType.LINEAR])('omits ad counts for live streams (asset type %s)', async (assetType) => {
      const { player, session, observer } = await setup({ assetType });
      const { ssai } = createFakeSsai();
      player.analytics = { ssai };

      playAdBreak(observer, session);

      expect(ssai.adBreakStart).toHaveBeenCalledWith({ adPosition: 'midroll' });
    });

    it('closes an open ad break on unload', async () => {
      const { player, session, observer, ysPlayer } = await setup();
      const { ssai, calls } = createFakeSsai();
      player.analytics = { ssai };
      const adBreak = session.adBreaks[0];

      observer.onAdvertBreakStart(adBreak as any);
      await ysPlayer.unload();

      expect(calls.map(([method]) => method)).toEqual(['adBreakStart', 'adBreakEnd']);
    });

    it('plays ads without an analytics module', async () => {
      const { session, observer, listen, events } = await setup();
      listen(PlayerEvent.AdBreakStarted, PlayerEvent.AdBreakFinished);

      playAdBreak(observer, session);
      flush();

      expect(events[PlayerEvent.AdBreakStarted]).toHaveLength(1);
      expect(events[PlayerEvent.AdBreakFinished]).toHaveLength(1);
    });
  });

  describe('player events', () => {
    it('forwards events that need no translation to the player', async () => {
      const { player, ysPlayer } = await setup();
      const callback = vi.fn();

      ysPlayer.on(PlayerEvent.Ready as any, callback);
      ysPlayer.off(PlayerEvent.Ready as any, callback);

      expect(player.on).toHaveBeenCalledWith(PlayerEvent.Ready, callback);
      expect(player.off).toHaveBeenCalledWith(PlayerEvent.Ready, callback);
    });

    it.each([PlayerEvent.PlaybackFinished, PlayerEvent.Metadata, PlayerEvent.MetadataParsed])(
      'delivers %s from both the player and the integration',
      async (eventType) => {
        const { player, ysPlayer } = await setup();
        const callback = vi.fn();

        ysPlayer.on(eventType as any, callback);
        // Simulates an event the integration creates itself, e.g. in DateRangeEmitter
        (ysPlayer as any).fireEvent({ type: eventType, timestamp: 0 });
        flush();

        expect(player.on).toHaveBeenCalledWith(eventType, callback);
        expect(callback).toHaveBeenCalledWith(expect.objectContaining({ type: eventType }));

        callback.mockClear();
        ysPlayer.off(eventType as any, callback);
        (ysPlayer as any).fireEvent({ type: eventType, timestamp: 0 });
        flush();

        expect(player.off).toHaveBeenCalledWith(eventType, callback);
        expect(callback).not.toHaveBeenCalled();
      },
    );

    it('allows off() for an event without listeners', async () => {
      const { ysPlayer } = await setup();

      expect(() => ysPlayer.off(PlayerEvent.Ready as any, vi.fn())).not.toThrow();
    });

    it('reports content time in TimeChanged and the playhead to Yospace', async () => {
      const { player, session, listen, events } = await setup();
      listen(PlayerEvent.TimeChanged);
      player.currentTime = 60;

      player.emit(PlayerEvent.TimeChanged, { time: 60 });
      flush();

      expect(session.onPlayheadUpdate).toHaveBeenCalledWith(60000);
      expect(events[PlayerEvent.TimeChanged]).toEqual([expect.objectContaining({ time: 40 })]);
    });

    it('does not report small backward time updates to Yospace', async () => {
      const { player, session } = await setup();

      player.emit(PlayerEvent.TimeChanged, { time: 10 });
      player.emit(PlayerEvent.TimeChanged, { time: 9.99 });

      expect(session.onPlayheadUpdate.mock.calls).toEqual([[10000]]);
    });

    it('reports the DVR live playhead relative to the join position', async () => {
      const { player, session } = await setup({ assetType: YospaceAssetType.DVRLIVE });

      player.currentTime = 1000;
      player.emit(PlayerEvent.TimeChanged, { time: 1000 });
      player.currentTime = 1002;
      player.emit(PlayerEvent.TimeChanged, { time: 1002 });

      expect(session.onPlayheadUpdate.mock.calls).toEqual([[0], [2000]]);
    });

    it('reports playback state changes to Yospace', async () => {
      const { player, session, listen, events } = await setup();
      listen(PlayerEvent.Paused);
      player.currentTime = 10;

      player.emit(PlayerEvent.Playing);
      player.emit(PlayerEvent.Paused);
      player.emit(PlayerEvent.Playing);
      player.emit(PlayerEvent.StallStarted);
      player.emit(PlayerEvent.StallEnded);
      player.emit(PlayerEvent.Seeked);
      player.emit(PlayerEvent.Muted);
      player.emit(PlayerEvent.Unmuted);
      flush();

      const reported = session.onPlayerEvent.mock.calls.filter(([event]) => event !== YsPlayerEvent.PLAYBACK_READY);
      expect(reported).toEqual([
        [YsPlayerEvent.START, 10000],
        [YsPlayerEvent.PAUSE, 10000],
        [YsPlayerEvent.RESUME, 10000],
        [YsPlayerEvent.STALL, 10000],
        [YsPlayerEvent.CONTINUE, 10000],
        [YsPlayerEvent.SEEK, 10000],
      ]);
      expect(session.onVolumeChange.mock.calls).toEqual([[true], [false]]);
      expect(events[PlayerEvent.Paused]).toHaveLength(1);
    });

    it('passes other API calls through to the player', async () => {
      const { ysPlayer } = await setup();

      expect((ysPlayer as any).getVolume()).toBe(42);
    });
  });

  describe('ad immunity', () => {
    it('starts after an ad break and ends after the configured duration', async () => {
      const { ysPlayer, observer, events } = await setup();
      ysPlayer.setAdImmunityConfig({ duration: 5 });

      observer.onAdvertBreakEnd();
      flush();

      expect(ysPlayer.isAdImmunityActive()).toBe(true);
      expect(events[YospacePlayerEvent.AdImmunityConfigured]).toHaveLength(1);
      expect(events[YospacePlayerEvent.AdImmunityStarted]).toEqual([expect.objectContaining({ duration: 5 })]);

      vi.advanceTimersByTime(5000);
      flush();

      expect(ysPlayer.isAdImmunityActive()).toBe(false);
      expect(events[YospacePlayerEvent.AdImmunityEnded]).toHaveLength(1);
    });

    it('stays off without a configured duration', async () => {
      const { ysPlayer } = await setup();

      ysPlayer.startAdImmunity();

      expect(ysPlayer.isAdImmunityActive()).toBe(false);
    });

    it('is not available for live streams', async () => {
      const { ysPlayer } = await setup({ assetType: YospaceAssetType.LINEAR });
      ysPlayer.setAdImmunityConfig({ duration: 5 });

      ysPlayer.startAdImmunity();

      expect(ysPlayer.isAdImmunityActive()).toBe(false);
    });

    it('skips and deactivates an ad break reached during immunity', async () => {
      const { player, session, ysPlayer, listen, events } = await setup();
      listen(PlayerEvent.TimeChanged);
      ysPlayer.setAdImmunityConfig({ duration: 5 });
      ysPlayer.startAdImmunity();

      player.emit(PlayerEvent.TimeChanged, { time: 29.8 });
      flush();

      expect(session.adBreaks[0].setInactive).toHaveBeenCalled();
      expect(player.pause).toHaveBeenCalled();
      expect(player.seek).toHaveBeenCalledWith(50, 'yospace-ad-skipping');
      expect(events[PlayerEvent.TimeChanged]).toHaveLength(0);

      player.emit(PlayerEvent.Seeked);
      expect(player.play).toHaveBeenCalled();
    });

    it('lets seeks pass ad breaks during immunity', async () => {
      const { player, ysPlayer } = await setup();
      ysPlayer.setAdImmunityConfig({ duration: 5 });
      ysPlayer.startAdImmunity();
      player.currentTime = 10;

      ysPlayer.seek(60);

      expect(player.seek).toHaveBeenLastCalledWith(80, undefined);
    });
  });

  describe('live metadata', () => {
    const emitMetadata = async (metadata: Record<string, unknown>) => {
      const context = await setup({ assetType: YospaceAssetType.LINEAR });
      context.player.emit(PlayerEvent.Metadata, metadata);
      return context.session.onTimedMetadata.mock.calls.map(([m]: TimedMetadata[]) => ({
        mediaId: m.getMediaId(),
        playhead: m.getPlayhead(),
      }));
    };

    it('passes Yospace EMSG (v0) metadata to the session', async () => {
      const result = await emitMetadata({
        metadataType: 'EMSG',
        metadata: { schemeIdUri: 'urn:yospace:a:id3:2016', messageData: 'YMID=m1,YSEQ=1:1,YTYP=S,YDUR=0.1', presentationTime: 12 },
      });

      expect(result).toEqual([{ mediaId: 'm1', playhead: 12000 }]);
    });

    it('passes ID3-in-EMSG (v1) metadata to the session', async () => {
      const tag = buildId3Tag([buildFrame('YMID', 'm2'), buildFrame('YSEQ', '1:1'), buildFrame('YTYP', 'S'), buildFrame('YDUR', '0.1')]);

      const result = await emitMetadata({
        metadataType: 'EMSG',
        start: 7,
        metadata: { schemeIdUri: 'https://aomedia.org/emsg/ID3', messageData: String.fromCharCode(...tag) },
      });

      expect(result).toEqual([{ mediaId: 'm2', playhead: 7000 }]);
    });

    it('passes ID3 metadata to the session', async () => {
      const frame = (key: string, value: string) => ({ key, data: [0x03, ...Array.from(value, (c) => c.charCodeAt(0))] });

      const result = await emitMetadata({
        metadataType: 'ID3',
        start: 5,
        metadata: { frames: [frame('YMID', 'm3'), frame('YSEQ', '1:1'), frame('YTYP', 'S'), frame('YDUR', '0.1')] },
      });

      expect(result).toEqual([{ mediaId: 'm3', playhead: 5000 }]);
    });

    it('ignores ID3 metadata that is not from Yospace', async () => {
      const result = await emitMetadata({
        metadataType: 'ID3',
        start: 5,
        metadata: { frames: [{ key: 'TIT2', data: [0x03, 0x41] }] },
      });

      expect(result).toEqual([]);
    });
  });

  describe('unload', () => {
    it('stops and shuts down the session before unloading the player', async () => {
      const { player, session, ysPlayer } = await setup();
      player.currentTime = 10;

      await ysPlayer.unload();

      expect(session.onPlayerEvent).toHaveBeenCalledWith(YsPlayerEvent.STOP, 10000);
      expect(session.shutdown).toHaveBeenCalled();
      expect(player.unload).toHaveBeenCalled();
      expect(ysPlayer.getYospaceSession()).toBeNull();
    });

    it('stops reporting player events to the old session', async () => {
      const { player, session, ysPlayer } = await setup();

      await ysPlayer.unload();
      player.emit(PlayerEvent.TimeChanged, { time: 10 });

      expect(session.onPlayheadUpdate).not.toHaveBeenCalled();
    });
  });
});
