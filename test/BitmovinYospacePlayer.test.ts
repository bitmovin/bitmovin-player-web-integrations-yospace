import { describe, expect, it, vi } from 'vitest';
import type { PlayerConfig, StaticPlayerAPI } from 'bitmovin-player';
import { BitmovinYospacePlayer } from '../src/ts/BitmovinYospacePlayer';
import { YospacePlayerEvent } from '../src/ts/BitmovinYospacePlayerAPI';
import { createFakePlayer, createFakeSsai, FakePlayer, PlayerEvent } from './helpers/fakePlayer';

const setup = () => {
  let player: FakePlayer | undefined;
  // `new` on this function returns the fake player instance
  const StaticPlayer = vi.fn(function () {
    player = createFakePlayer();
    return player;
  }) as unknown as StaticPlayerAPI;

  const ysPlayer = new BitmovinYospacePlayer(StaticPlayer, document.createElement('div'), { key: 'test' } as PlayerConfig);

  return { player: player as FakePlayer, ysPlayer };
};

describe('BitmovinYospacePlayer', () => {
  describe('events', () => {
    it('allows off() for a player event without listeners', () => {
      const { ysPlayer } = setup();

      expect(() => ysPlayer.off(PlayerEvent.Ready as any, vi.fn())).not.toThrow();
    });

    it('allows off() for a Yospace event without listeners', () => {
      const { ysPlayer } = setup();

      expect(() => ysPlayer.off(YospacePlayerEvent.YospaceError, vi.fn())).not.toThrow();
    });

    it('removes a player event listener from the player', () => {
      const { player, ysPlayer } = setup();
      const callback = vi.fn();

      ysPlayer.on(PlayerEvent.Ready as any, callback);
      ysPlayer.off(PlayerEvent.Ready as any, callback);
      player.emit(PlayerEvent.Ready);

      expect(callback).not.toHaveBeenCalled();
    });
  });

  describe('analytics', () => {
    it('returns the analytics module of the Bitmovin Player in the Yospace player mode', () => {
      const { player, ysPlayer } = setup();
      const analytics = { ssai: createFakeSsai().ssai };
      player.analytics = analytics;

      expect(ysPlayer.analytics).toBe(analytics);
    });

    it('returns the analytics module of the Bitmovin Player in the Bitmovin player mode', async () => {
      const { player, ysPlayer } = setup();
      const analytics = { ssai: createFakeSsai().ssai };
      player.analytics = analytics;

      await ysPlayer.load({ hls: 'https://cdn.example.com/no-yospace.m3u8' });

      expect(player.load).toHaveBeenCalled();
      expect(ysPlayer.analytics).toBe(analytics);
    });
  });
});
