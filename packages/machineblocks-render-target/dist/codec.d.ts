import { type ScadValue } from "./scad-value.js";
export interface EnumOption {
    id: string;
    token: string;
}
export interface FieldCodec {
    name: string;
    codec: ValueCodec;
}
export type StructShape = {
    kind: "vector";
    vectorFields: string[];
} | {
    kind: "axisXYZ";
} | {
    kind: "faceMapXY";
} | {
    kind: "faceMapXYZ";
} | {
    kind: "wallGap";
    face: ValueCodec;
} | {
    kind: "selectiveGrid";
    fields: FieldCodec[];
};
/** One named type with the registry facts the serializer reads, or no type at all. */
export interface ScalarCodec {
    kind: "scalar";
    type?: string;
    pinned?: boolean;
    boolean?: true;
    auto?: true;
    enum?: EnumOption[];
    color?: true;
    number?: true;
    shape?: StructShape;
    fields?: FieldCodec[];
}
export interface UnionCodec {
    kind: "union";
    alternatives: ValueCodec[];
}
export interface ListCodec {
    kind: "list";
    element: ValueCodec;
}
export interface RecursiveCodec {
    kind: "recursive";
    type: string;
}
/** A BML type compiled into registry-free serialization data. */
export type ValueCodec = UnionCodec | ListCodec | ScalarCodec | RecursiveCodec;
export type Encoded = {
    ok: true;
    value: ScadValue;
} | {
    ok: false;
    message: string;
};
export declare const UNTYPED: ScalarCodec;
/** The value the writer prints for a BML value of the codec's type. */
export declare function encodeValue(codec: ValueCodec, value: unknown): Encoded;
/** Short readable form of what a codec accepts, for messages. */
export declare function describeCodec(codec: ValueCodec): string;
//# sourceMappingURL=codec.d.ts.map