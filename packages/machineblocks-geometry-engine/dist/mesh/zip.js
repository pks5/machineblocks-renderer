/** DOS date of 1980-01-01, time 00:00, so equal input gives identical archives. */
const DOS_DATE = (1 << 5) | 1;
const VERSION = 20;
/** Writes a ZIP archive with uncompressed (Stored) entries. */
export function zipStored(entries) {
    const names = entries.map((entry) => new TextEncoder().encode(entry.name));
    const localSize = entries.reduce((sum, entry, i) => sum + 30 + names[i].length + entry.data.length, 0);
    const centralSize = names.reduce((sum, name) => sum + 46 + name.length, 0);
    const total = localSize + centralSize + 22;
    if (total > 0xffffffff || entries.length > 0xffff)
        throw new RangeError("The archive is too large for ZIP without ZIP64.");
    const bytes = new Uint8Array(total);
    const view = new DataView(bytes.buffer);
    const offsets = [];
    const checksums = [];
    let offset = 0;
    entries.forEach((entry, i) => {
        const crc = crc32(entry.data);
        offsets.push(offset);
        checksums.push(crc);
        view.setUint32(offset, 0x04034b50, true);
        view.setUint16(offset + 4, VERSION, true);
        view.setUint16(offset + 8, 0, true);
        view.setUint16(offset + 10, 0, true);
        view.setUint16(offset + 12, DOS_DATE, true);
        view.setUint32(offset + 14, crc, true);
        view.setUint32(offset + 18, entry.data.length, true);
        view.setUint32(offset + 22, entry.data.length, true);
        view.setUint16(offset + 26, names[i].length, true);
        bytes.set(names[i], offset + 30);
        bytes.set(entry.data, offset + 30 + names[i].length);
        offset += 30 + names[i].length + entry.data.length;
    });
    const centralStart = offset;
    entries.forEach((entry, i) => {
        view.setUint32(offset, 0x02014b50, true);
        view.setUint16(offset + 4, VERSION, true);
        view.setUint16(offset + 6, VERSION, true);
        view.setUint16(offset + 14, DOS_DATE, true);
        view.setUint32(offset + 16, checksums[i], true);
        view.setUint32(offset + 20, entry.data.length, true);
        view.setUint32(offset + 24, entry.data.length, true);
        view.setUint16(offset + 28, names[i].length, true);
        view.setUint32(offset + 42, offsets[i], true);
        bytes.set(names[i], offset + 46);
        offset += 46 + names[i].length;
    });
    view.setUint32(offset, 0x06054b50, true);
    view.setUint16(offset + 8, entries.length, true);
    view.setUint16(offset + 10, entries.length, true);
    view.setUint32(offset + 12, offset - centralStart, true);
    view.setUint32(offset + 16, centralStart, true);
    return bytes;
}
let table = null;
export function crc32(data) {
    if (!table) {
        table = new Uint32Array(256);
        for (let n = 0; n < 256; n++) {
            let c = n;
            for (let k = 0; k < 8; k++)
                c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
            table[n] = c >>> 0;
        }
    }
    let crc = 0xffffffff;
    for (let i = 0; i < data.length; i++)
        crc = table[(crc ^ data[i]) & 0xff] ^ (crc >>> 8);
    return (crc ^ 0xffffffff) >>> 0;
}
//# sourceMappingURL=zip.js.map