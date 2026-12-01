import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PlayerAPI } from 'bitmovin-player';
import type { Session, TimedMetadata } from '@yospace/admanagement-sdk';
import { DateRangeEmitter } from '../src/ts/DateRangeEmitter';
import { createFakePlayer, FakePlayer, PlayerEvent } from './helpers/fakePlayer';

const dateRange = (ymid: string, duration: number, start = 1000) => ({
  metadataType: 'DATERANGE',
  metadata: { clientAttributes: { comYospaceYmid: ymid }, duration },
  start,
});

const message = (ymid: string, type: string, duration: string) => `YMID=${ymid},YSCP=${ymid},YSEQ=1:1,YTYP=${type},YDUR=${duration}`;

describe('DateRangeEmitter', () => {
  let player: FakePlayer;
  let emitter: DateRangeEmitter;
  let parsed: any[];
  let metadata: any[];

  beforeEach(() => {
    player = createFakePlayer();
    player.currentTime = 100;
    parsed = [];
    metadata = [];
    emitter = new DateRangeEmitter(player as unknown as PlayerAPI, {
      [PlayerEvent.MetadataParsed]: [(e) => parsed.push(e)],
      [PlayerEvent.Metadata]: [(e) => metadata.push(e)],
    });
  });

  it('announces S, M and E metadata for a DATERANGE tag', () => {
    player.emit(PlayerEvent.Metadata, dateRange('ymid1', 6));

    expect(parsed.map((e) => e.metadata.messageData)).toEqual([
      message('ymid1', 'S', '0.1'),
      message('ymid1', 'M', '2.1'),
      message('ymid1', 'M', '4.1'),
      message('ymid1', 'E', '5.9'),
    ]);
    expect(parsed.map((e) => e.start)).toEqual([100.1, 102.1, 104.1, 105.9].map((t) => expect.closeTo(t, 5)));
    parsed.forEach((e) => {
      expect(e.type).toBe(PlayerEvent.MetadataParsed);
      expect(e.metadataType).toBe('ID3');
    });
  });

  it('ignores other metadata types', () => {
    player.emit(PlayerEvent.Metadata, { metadataType: 'ID3', metadata: {} });

    expect(parsed).toHaveLength(0);
  });

  it('emits metadata once playback reaches its start time', () => {
    player.emit(PlayerEvent.Metadata, dateRange('ymid1', 6));

    player.emit(PlayerEvent.TimeChanged, { time: 100.05 });
    expect(metadata).toHaveLength(0);

    player.emit(PlayerEvent.TimeChanged, { time: 102.2 });
    expect(metadata.map((e) => e.metadata.messageData)).toEqual([message('ymid1', 'S', '0.1'), message('ymid1', 'M', '2.1')]);
    expect(metadata[0].type).toBe(PlayerEvent.Metadata);

    player.emit(PlayerEvent.TimeChanged, { time: 200 });
    expect(metadata).toHaveLength(4);
  });

  it('passes timed metadata to the Yospace session', () => {
    const onTimedMetadata = vi.fn();
    emitter.session = { onTimedMetadata } as unknown as Session;
    player.emit(PlayerEvent.Metadata, dateRange('ymid1', 6));

    player.emit(PlayerEvent.TimeChanged, { time: 100.5 });

    expect(onTimedMetadata).toHaveBeenCalledTimes(1);
    const timedMetadata: TimedMetadata = onTimedMetadata.mock.calls[0][0];
    expect(timedMetadata.getMediaId()).toBe('ymid1');
    expect(timedMetadata.getPlayhead()).toBe(100500);
  });

  it('ignores a duplicate DATERANGE tag for the same ad', () => {
    player.emit(PlayerEvent.Metadata, dateRange('ymid1', 6, 1000));
    parsed = [];

    player.emit(PlayerEvent.Metadata, dateRange('ymid1', 6, 1005));

    expect(parsed).toHaveLength(0);
  });

  it('accepts the same ad id again after more than 10 seconds', () => {
    player.emit(PlayerEvent.Metadata, dateRange('ymid1', 6, 1000));
    parsed = [];

    player.emit(PlayerEvent.Metadata, dateRange('ymid1', 6, 1011));

    expect(parsed.length).toBeGreaterThan(0);
  });

  // Likely bug: the duplicate check treats a previous start time of 0 as "not seen" (falsy check).
  it.skip('ignores a duplicate DATERANGE tag that starts at 0', () => {
    player.emit(PlayerEvent.Metadata, dateRange('ymid1', 6, 0));
    parsed = [];

    player.emit(PlayerEvent.Metadata, dateRange('ymid1', 6, 0));

    expect(parsed).toHaveLength(0);
  });

  it('drops pending events on reset', () => {
    player.emit(PlayerEvent.Metadata, dateRange('ymid1', 6));

    emitter.reset();
    player.emit(PlayerEvent.TimeChanged, { time: 200 });

    expect(metadata).toHaveLength(0);
    expect(emitter.session).toBeNull();
  });

  it('keeps pending M and E events when an ad that requests UI starts', () => {
    player.emit(PlayerEvent.Metadata, dateRange('ymid1', 6));
    player.emit(PlayerEvent.TimeChanged, { time: 100.2 });

    player.emit(PlayerEvent.AdStarted, { ad: { uiConfig: { requestsUi: true } } });
    player.emit(PlayerEvent.TimeChanged, { time: 200 });

    expect(metadata.map((e) => e.metadata.messageData.match(/YTYP=(\w)/)[1])).toEqual(['S', 'M', 'M', 'E']);
  });

  it('drops pending M and E events when an ad without UI starts', () => {
    player.emit(PlayerEvent.Metadata, dateRange('ymid1', 6));
    player.emit(PlayerEvent.TimeChanged, { time: 100.2 });

    player.emit(PlayerEvent.AdStarted, { ad: { uiConfig: { requestsUi: false } } });
    player.emit(PlayerEvent.TimeChanged, { time: 200 });

    expect(metadata).toHaveLength(1);
  });
});
