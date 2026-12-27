import type { BlockDefinition } from "@blockml/bom";
import type { RenderContext } from "@blockml/compiler";
type Registry = RenderContext["session"]["typeRegistry"];
export declare function needsConfigSet(block: BlockDefinition, registry: Registry): boolean;
export declare function resolveConfigSet(registry: Registry, sourceRoot: string): {
    ok: true;
    fqn: string;
} | {
    ok: false;
    code: string;
    message: string;
};
export declare function requireConfigSet(registry: Registry, fqn: string): {
    ok: true;
    fqn: string;
} | {
    ok: false;
    code: string;
    message: string;
};
export {};
//# sourceMappingURL=config-set.d.ts.map