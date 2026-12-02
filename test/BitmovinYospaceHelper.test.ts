import { afterEach, describe, expect, it, vi } from 'vitest';
import { BitmovinYospaceHelper } from '../src/ts/BitmovinYospaceHelper';

const UA = {
  macSafari: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15',
  iPhoneSafari:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
  chrome: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  legacyEdge: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Safari/537.36 Edge/18.19041',
  firefox: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:120.0) Gecko/20100101 Firefox/120.0',
};

const setUserAgent = (ua: string) => vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(ua);

describe('BitmovinYospaceHelper', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('isSafari', () => {
    it.each([
      ['desktop Safari', UA.macSafari, true],
      ['iOS Safari', UA.iPhoneSafari, true],
      ['Chrome', UA.chrome, false],
      ['legacy Edge', UA.legacyEdge, false],
      ['Firefox', UA.firefox, false],
    ])('%s -> %s', (_name, ua, expected) => {
      setUserAgent(ua);
      expect(BitmovinYospaceHelper.isSafari()).toBe(expected);
    });
  });

  describe('isSafariIOS', () => {
    it.each([
      ['iOS Safari', UA.iPhoneSafari, true],
      ['desktop Safari', UA.macSafari, false],
      ['Chrome', UA.chrome, false],
    ])('%s -> %s', (_name, ua, expected) => {
      setUserAgent(ua);
      expect(BitmovinYospaceHelper.isSafariIOS()).toBe(expected);
    });
  });
});
