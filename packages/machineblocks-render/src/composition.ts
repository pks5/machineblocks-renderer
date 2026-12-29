import type { BlockDefinition, CompositionNode, CompositionTemplate } from "@blockml/bom";
import { collectBaseTypeChain, type TypeRegistry } from "@blockml/framework";

export function compositionChildren(
  block: BlockDefinition,
  aggregationName: string,
  registry?: TypeRegistry,
): CompositionNode[] {
  const owner = registry ? aggregationOwner(block, aggregationName, registry) : block;
  return localCompositionChildren(owner, aggregationName);
}

/** The composition this target reads for `aggregationName`, inherited when the block does not author it. */
export function compositionTemplate(
  block: BlockDefinition,
  aggregationName: string,
  registry?: TypeRegistry,
): CompositionTemplate | undefined {
  const owner = registry ? aggregationOwner(block, aggregationName, registry) : block;
  return localCompositionTemplate(owner, aggregationName);
}

export function hasDirectives(block: BlockDefinition, registry?: TypeRegistry): boolean {
  const compositions = registry ? effectiveCompositions(block, registry) : block.compositions;
  for (const composition of compositions) {
    if (composition.directives && composition.directives.length > 0) {
      return true;
    }
    for (const child of composition.children) {
      if (child.directives && child.directives.length > 0) {
        return true;
      }
    }
  }
  return false;
}

/** Compositions of every aggregation, each taken from the nearest declaring block. */
export function effectiveCompositions(block: BlockDefinition, registry: TypeRegistry): CompositionTemplate[] {
  const names = new Set<string>();
  for (const layer of collectBaseTypeChain(block, registry)) {
    for (const composition of layer.compositions) {
      names.add(composition.aggregationName);
    }
    for (const member of layer.members) {
      if (member.kind === "aggregation") {
        names.add(member.name);
      }
    }
  }
  return [...names].flatMap((name) => {
    const template = compositionTemplate(block, name, registry);
    return template ? [template] : [];
  });
}

function aggregationOwner(block: BlockDefinition, aggregationName: string, registry: TypeRegistry): BlockDefinition {
  const chain = collectBaseTypeChain(block, registry);
  for (let index = chain.length - 1; index >= 0; index -= 1) {
    const layer = chain[index];
    if (layer && authorsAggregation(layer, aggregationName)) {
      return layer;
    }
  }
  return block;
}

function authorsAggregation(block: BlockDefinition, aggregationName: string): boolean {
  if (block.compositions.some((composition) => composition.aggregationName === aggregationName)) {
    return true;
  }
  return block.members.some((member) => member.kind === "aggregation" && member.name === aggregationName);
}

function localCompositionTemplate(block: BlockDefinition, aggregationName: string): CompositionTemplate | undefined {
  for (const composition of block.compositions) {
    if (composition.aggregationName === aggregationName) {
      return composition;
    }
  }
  if (block.compositions.length > 0 || aggregationName !== "parts") {
    return undefined;
  }
  for (const member of block.members) {
    if (member.kind === "aggregation" && member.name === aggregationName && member.composition) {
      return member.composition;
    }
  }
  return undefined;
}

function localCompositionChildren(block: BlockDefinition, aggregationName: string): CompositionNode[] {
  const children: CompositionNode[] = [];
  for (const composition of block.compositions) {
    if (composition.aggregationName === aggregationName) {
      children.push(...composition.children);
    }
  }
  if (children.length > 0 || block.compositions.length > 0) {
    return children;
  }
  if (aggregationName !== "parts") {
    return children;
  }
  for (const member of block.members) {
    if (member.kind === "aggregation" && member.name === aggregationName && member.composition) {
      children.push(...member.composition.children);
    }
  }
  return children;
}
