import { describe, expect, it } from 'vitest';
import { imageSize } from './image-size';

const s = (t: string) => [...t].map((c) => c.charCodeAt(0));
const be16 = (n: number) => [n >> 8, n & 255];
const le16 = (n: number) => [n & 255, n >> 8];
const le24 = (n: number) => [n & 255, (n >> 8) & 255, n >> 16];
const u = (...b: number[]) => Uint8Array.from(b);
const riff = (chunk: string, ...body: number[]) => u(...s('RIFF'), 0, 0, 0, 0, ...s('WEBP'), ...s(chunk), 0, 0, 0, 0, ...body);

const png = u(0x89, ...s('PNG\r\n'), 0x1a, 0x0a, 0, 0, 0, 13, ...s('IHDR'), 0, 0, ...be16(300), 0, 0, ...be16(200));
// APP0 segment before the frame header, as real files have
const jpeg = u(0xff, 0xd8, 0xff, 0xe0, 0, 4, 1, 2, 0xff, 0xc2, 0, 11, 8, ...be16(200), ...be16(300), 1);
const gif = (sw: number, sh: number, fw: number, fh: number) =>
  u(...s('GIF89a'), ...le16(sw), ...le16(sh), 0x80, 0, 0, 0, 0, 0, 255, 255, 255, 0x21, 0xf9, 4, 0, 0, 0, 0, 0, 0x2c, 0, 0, 0, 0, ...le16(fw), ...le16(fh), 0);
const vp8 = riff('VP8 ', 0, 0, 0, 0x9d, 0x01, 0x2a, ...le16(300), ...le16(200));
const bits = (299 | (199 << 14)) >>> 0;
const vp8l = riff('VP8L', 0x2f, bits & 255, (bits >> 8) & 255, (bits >> 16) & 255, bits >>> 24);
const vp8x = riff('VP8X', 0, 0, 0, 0, ...le24(299), ...le24(199));

describe('imageSize', () => {
  it.each([['png', png], ['jpeg', jpeg], ['gif', gif(300, 200, 300, 200)], ['vp8', vp8], ['vp8l', vp8l], ['vp8x', vp8x]])(
    'reads %s and returns null when the header is cut short', (_, b) => {
      expect(imageSize(b)).toEqual({ w: 300, h: 200 });
      expect(imageSize(b.slice(0, b.length - 2))).toBeNull();
    });
  it('reports the larger of a GIF screen and its first frame', () => {
    expect(imageSize(gif(1, 1, 4000, 5000))).toEqual({ w: 4000, h: 5000 });
  });
  it('is null for other input and zero sizes', () => {
    expect(imageSize(u(...s('<svg>')))).toBeNull();
    expect(imageSize(u())).toBeNull();
    expect(imageSize(gif(0, 0, 0, 0))).toBeNull();
  });
});
