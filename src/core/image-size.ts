// Pixel size from the file header, so a small file that unpacks to a huge bitmap is refused before decoding.
export function imageSize(b: Uint8Array): { w: number; h: number } | null {
  const at = (o: number, s: string) => [...s].every((c, i) => b[o + i] === c.charCodeAt(0));
  const be = (o: number) => (b[o]! << 8) | b[o + 1]!;
  const le = (o: number) => b[o]! | (b[o + 1]! << 8);
  const le24 = (o: number) => le(o) | (b[o + 2]! << 16);
  const size = (w: number, h: number) => (w > 0 && h > 0 ? { w, h } : null);

  if (b[0] === 0x89 && at(1, 'PNG') && at(12, 'IHDR') && b.length >= 24)
    return size(be(16) * 65536 + be(18), be(20) * 65536 + be(22));

  if (b[0] === 0xff && b[1] === 0xd8) {
    for (let i = 2; i + 9 <= b.length && b[i] === 0xff; ) {
      const m = b[i + 1]!;
      if (m === 0xff) { i++; continue; } // fill byte
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return size(be(i + 7), be(i + 5));
      i += m === 0x01 || (m >= 0xd0 && m <= 0xd7) ? 2 : 2 + be(i + 2);
    }
    return null;
  }

  if ((at(0, 'GIF87a') || at(0, 'GIF89a')) && b.length >= 13) {
    let i = 13 + (b[10]! & 0x80 ? 3 << ((b[10]! & 7) + 1) : 0);
    while (b[i] === 0x21) {
      for (i += 2; b[i]; i += b[i]! + 1);
      i++;
    }
    // Decoders grow the canvas when the first frame is larger than the declared screen.
    if (b[i] !== 0x2c || i + 9 > b.length) return null;
    return size(Math.max(le(6), le(i + 1) + le(i + 5)), Math.max(le(8), le(i + 3) + le(i + 7)));
  }

  if (at(0, 'RIFF') && at(8, 'WEBP')) {
    if (at(12, 'VP8X') && b.length >= 30) return size(le24(24) + 1, le24(27) + 1);
    if (at(12, 'VP8L') && b[20] === 0x2f && b.length >= 25) {
      const n = le24(21) + b[24]! * 0x1000000;
      return size((n & 0x3fff) + 1, ((n >>> 14) & 0x3fff) + 1);
    }
    if (at(12, 'VP8 ') && b[23] === 0x9d && b[24] === 0x01 && b[25] === 0x2a && b.length >= 30) return size(le(26) & 0x3fff, le(28) & 0x3fff);
  }
  return null;
}
