// Builders for ID3v2.4 tags, see https://id3.org/id3v2.4.0-structure

export const UTF8 = 0x03;

export const syncSafe = (size: number): number[] => [(size >> 21) & 0x7f, (size >> 14) & 0x7f, (size >> 7) & 0x7f, size & 0x7f];

const ascii = (value: string): number[] => Array.from(value, (c) => c.charCodeAt(0));

export const buildFrame = (key: string, value: string, encoding = UTF8): number[] => {
  const data = [encoding, ...ascii(value)];
  return [...ascii(key), ...syncSafe(data.length), 0x00, 0x00, ...data];
};

export const buildId3Tag = (frames: number[][], options: { version?: number; flags?: number } = {}): Uint8Array => {
  const { version = 0x0400, flags = 0x00 } = options;
  const body = frames.flat();
  return new Uint8Array([0x49, 0x44, 0x33, version >> 8, version & 0xff, flags, ...syncSafe(body.length), ...body]);
};
