export interface ZipEntry {
    /** ASCII path inside the archive, `/` separated. */
    name: string;
    data: Uint8Array;
}
/** Writes a ZIP archive with uncompressed (Stored) entries. */
export declare function zipStored(entries: readonly ZipEntry[]): Uint8Array;
export declare function crc32(data: Uint8Array): number;
//# sourceMappingURL=zip.d.ts.map