import { describe, expect, it } from 'vitest';
import { YospacePlayerError } from '../src/ts/YospaceError';
import { YospaceErrorCode } from '../src/ts/BitmovinYospacePlayerAPI';

describe('YospacePlayerError', () => {
  it('derives name and message from the error code', () => {
    const error = new YospacePlayerError(YospaceErrorCode.CONNECTION_TIMEOUT);

    expect(error.code).toBe(1006);
    expect(error.name).toBe('CONNECTION_TIMEOUT');
    expect(error.message).toBe('1006/CONNECTION_TIMEOUT');
    expect(error.data).toBeUndefined();
  });

  it('keeps a custom message and data', () => {
    const data = { errorCode: YospaceErrorCode.UNKNOWN_ERROR };
    const error = new YospacePlayerError(YospaceErrorCode.NOT_INITIALISED, data, 'custom');

    expect(error.message).toBe('custom');
    expect(error.data).toBe(data);
  });

  it('provides a stack trace', () => {
    expect(new YospacePlayerError(YospaceErrorCode.UNKNOWN_ERROR).stack).toContain('1000/UNKNOWN_ERROR');
  });
});
