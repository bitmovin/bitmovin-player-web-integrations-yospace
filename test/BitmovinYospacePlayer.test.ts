import { describe, expect, it, vi } from 'vitest';
import type { PlayerConfig, StaticPlayerAPI } from 'bitmovin-player';
import { BitmovinYospacePlayer } from '../src/ts/BitmovinYospacePlayer';
import { YospacePlayerEvent } from '../src/ts/BitmovinYospacePlayerAPI';
import { createFakePlayer, FakePlayer, PlayerEvent } from './helpers/fakePlayer';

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
});
