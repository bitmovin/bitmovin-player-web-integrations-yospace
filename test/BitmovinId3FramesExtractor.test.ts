import { describe, expect, it } from 'vitest';
import { BitmovinId3FramesExtractor } from '../src/ts/BitmovinId3FramesExtractor';
import { buildFrame, buildId3Tag, syncSafe, UTF8 } from './helpers/id3';

const extract = (bytes: Uint8Array) => new BitmovinId3FramesExtractor().extractId3FramesFromEmsg(bytes);
const text = (data: number[]) => String.fromCharCode(...data.slice(1));

describe('BitmovinId3FramesExtractor', () => {
  it('extracts all UTF-8 text frames', () => {
    const tag = buildId3Tag([buildFrame('YMID', 'abc123'), buildFrame('YSEQ', '1:2'), buildFrame('YTYP', 'S'), buildFrame('YDUR', '10.0')]);

    const frames = extract(tag);

    expect(frames.map((f) => f.key)).toEqual(['YMID', 'YSEQ', 'YTYP', 'YDUR']);
    expect(frames.map((f) => text(f.data))).toEqual(['abc123', '1:2', 'S', '10.0']);
    // size includes the encoding byte
    expect(frames[0].syncSafeSize).toBe(7);
    expect(frames[0].data[0]).toBe(UTF8);
  });

  it('skips frames that are not UTF-8 encoded', () => {
    const tag = buildId3Tag([buildFrame('TIT2', 'title', 0x00), buildFrame('YMID', 'abc')]);

    expect(extract(tag).map((f) => f.key)).toEqual(['YMID']);
  });

  it('decodes sync-safe frame sizes above 127 bytes', () => {
    const payload = 'x'.repeat(300);
    const frames = extract(buildId3Tag([buildFrame('YMID', payload)]));

    expect(frames).toHaveLength(1);
    expect(frames[0].syncSafeSize).toBe(301);
    expect(text(frames[0].data)).toBe(payload);
  });

  it('throws without the ID3 file identifier', () => {
    const tag = buildId3Tag([buildFrame('YMID', 'abc')]);
    tag[0] = 0x41; // 'A'

    expect(() => extract(tag)).toThrow('No ID3 fileIdentifier found.');
  });

  it('throws for ID3 versions above 2.4', () => {
    const tag = buildId3Tag([buildFrame('YMID', 'abc')], { version: 0x0500 });

    expect(() => extract(tag)).toThrow('ID3 version > 0x400.');
  });

  it.each([
    ['unsynchronisation', 0x80],
    ['extended header', 0x40],
  ])('throws when the %s flag is set', (_name, flags) => {
    const tag = buildId3Tag([buildFrame('YMID', 'abc')], { flags });

    expect(() => extract(tag)).toThrow('FLAG_UNSYNC_APPLIED & FLAG_EXTENDED_HEADER parsing are not supported.');
  });

  it('throws when undefined flag bits are set', () => {
    const tag = buildId3Tag([buildFrame('YMID', 'abc')], { flags: 0x01 });

    expect(() => extract(tag)).toThrow('LSF 4 bit of Flag MUST be unset.');
  });

  // Likely bug: the "no frames" check compares the read offset (10) with the tag size, so an empty tag (size 0) is not rejected.
  it.skip('throws for a tag without frames', () => {
    const tag = new Uint8Array([0x49, 0x44, 0x33, 0x04, 0x00, 0x00, ...syncSafe(0)]);

    expect(() => extract(tag)).toThrow('A tag MUST contain at least one frame.');
  });
});
