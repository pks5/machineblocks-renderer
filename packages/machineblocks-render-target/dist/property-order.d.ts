export interface OrderedItem {
    name: string;
    deps: ReadonlySet<string>;
}
/** Root names an expression reads (properties, bml:with and bml:each locals). */
export declare function referencedNames(raw: string): Set<string>;
/**
 * Stable topological order: an item follows every item it reads.
 * Items without forward references keep their input order.
 */
export declare function orderByDependencies<T extends OrderedItem>(items: readonly T[]): {
    ok: true;
    items: T[];
} | {
    ok: false;
    cycle: string[];
};
//# sourceMappingURL=property-order.d.ts.map