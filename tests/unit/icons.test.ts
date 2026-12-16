import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const SIZES = [16, 32, 48, 128];

describe("generated icons", () => {
  it.each(SIZES)("icon-%i.png is a valid square PNG of the right size", (size) => {
    const bytes = readFileSync(resolve(process.cwd(), `icons/icon-${size}.png`));

    expect(bytes.subarray(0, 8)).toEqual(PNG_SIGNATURE);
    // IHDR width/height are the two big-endian uint32s right after the IHDR tag.
    const ihdr = bytes.indexOf("IHDR") + 4;
    expect(bytes.readUInt32BE(ihdr)).toBe(size);
    expect(bytes.readUInt32BE(ihdr + 4)).toBe(size);
  });
});
