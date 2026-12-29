import type { BlockDefinition, PropertyDefinition } from "@blockml/bom";
import type { RenderContext } from "@blockml/compiler";
import { collectBaseTypeChain, resolveEffectiveMembers } from "@blockml/framework";
import { BLOCK_FQN } from "./version.js";

type Registry = RenderContext["session"]["typeRegistry"];

const COMPOSITE_BLOCK_FQN = "com.machineblocks.bml.core.CompositeBlock";
const LANGUAGE_BLOCK_FQN = "org.blockml.bml.core.Block";

/**
 * Properties the writer emits: local declarations, plus inherited properties
 * with a value that a domain ancestor declares. Block and CompositeBlock
 * layout properties stay on the wrapper getters unless this block declares them.
 */
export function renderProperties(block: BlockDefinition, registry: Registry): PropertyDefinition[] {
  const declaredBy = new Map<string, string>();
  for (const layer of collectBaseTypeChain(block, registry)) {
    for (const member of layer.members) {
      if (member.kind === "property") {
        declaredBy.set(member.name, layer.type);
      }
    }
  }
  const local = new Set(
    block.members.flatMap((member) => (member.kind === "property" ? [member.name] : [])),
  );
  return resolveEffectiveMembers(block, registry).flatMap((member) => {
    if (member.kind !== "property") {
      return [];
    }
    if (local.has(member.name)) {
      return [member];
    }
    if (member.value === undefined) {
      return [];
    }
    const owner = declaredBy.get(member.name);
    if (!owner || owner === LANGUAGE_BLOCK_FQN || owner === BLOCK_FQN || owner === COMPOSITE_BLOCK_FQN) {
      return [];
    }
    return [member];
  });
}
