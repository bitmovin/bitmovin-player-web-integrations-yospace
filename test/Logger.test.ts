import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Logger } from '../src/ts/Logger';

describe('Logger', () => {
  beforeEach(() => {
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(console, 'table').mockImplementation(() => undefined);
  });

  afterEach(() => {
    Logger.disable();
    vi.useRealTimers();
  });

  it('writes nothing while disabled', () => {
    Logger.disable();

    Logger.log('a');
    Logger.warn('b');
    Logger.error('c');
    Logger.table([]);

    expect(console.log).not.toHaveBeenCalled();
    expect(console.warn).not.toHaveBeenCalled();
    expect(console.error).not.toHaveBeenCalled();
    expect(console.table).not.toHaveBeenCalled();
  });

  it('prefixes log messages with a zero-padded time', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2024, 0, 1, 9, 5, 7));
    Logger.enable();

    Logger.log('message', { extra: true });

    expect(console.log).toHaveBeenCalledWith('[09:05:07] message', { extra: true });
  });

  it('forwards warnings and errors when enabled', () => {
    Logger.enable();

    Logger.warn('warning');
    Logger.error('error');

    expect(console.warn).toHaveBeenCalledWith('warning');
    expect(console.error).toHaveBeenCalledWith('error');
  });

  it('uses console.table when enabled', () => {
    Logger.enable();

    Logger.table([{ a: 1 }]);

    expect(console.table).toHaveBeenCalledWith([{ a: 1 }]);
  });

  it('falls back to console.log on IE 11', () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (Windows NT 10.0; Trident/7.0; rv:11.0) like Gecko');
    Logger.enable();

    Logger.table([{ a: 1 }]);

    expect(console.table).not.toHaveBeenCalled();
    expect(console.log).toHaveBeenCalledWith([{ a: 1 }]);
  });
});
