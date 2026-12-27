import type { BlockDefinition } from "@blockml/bom";
import type { RenderContext, RenderOutput } from "@blockml/compiler";
export { needsConfigSet, requireConfigSet, resolveConfigSet } from "@machineblocks/render";
type Registry = RenderContext["session"]["typeRegistry"];
export interface ConfigPrelude {
    useLine: string;
    /** [Config] tab and the configProfile assignment. */
    dropdown: string;
    /** Assignment of hlp_config from the selected set. */
    hidden: string;
    /** Default configProfile, the id of the first profile. */
    profile: string;
    /** FQN of the selected ConfigSet. */
    configSet: string;
    /** Profiles of the selected set, in declaration order. */
    profiles: {
        id: string;
        name: string;
    }[];
    /** Customizer variable that selects the profile. */
    variable: string;
}
export declare function renderConfigSetFile(block: BlockDefinition, outputRelativePath: string, registry: Registry): RenderOutput;
export declare function loadConfigPrelude(registry: Registry, configSetFqn: string | undefined, outputRelativePath: string, outputBasePath: string): {
    ok: true;
    prelude: ConfigPrelude;
} | {
    ok: false;
    output: RenderOutput;
};
//# sourceMappingURL=config-set.d.ts.map