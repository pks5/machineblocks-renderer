import type {
  BlockDefinition,
  BlockInstance,
  CompositionNode,
  DirectiveAttribute,
  EachDirective,
  PropertyDefinition,
  TypeExpression,
} from "@blockml/bom";
import type { RenderContext, RenderOutput } from "@blockml/compiler";
import { parseExpression, resolveEffectiveMembers } from "@blockml/framework";
import { beansIn, ScadFunctions, type BeanScope } from "./capabilities.js";
import type { ValueCodec } from "./codec.js";
import { loadConfigPrelude, type ConfigPrelude } from "./config-set.js";
import { compositionChildren } from "./composition.js";
import {
  formatCustomizer,
  formatHidden,
  projectionsOf,
  readCustomizerRules,
  type CustomizerProjection,
} from "./customizer-rules.js";
import {
  CHILD_TYPE_UNSUPPORTED,
  CUSTOMIZER_RULE_INVALID,
  DIRECTIVE_DEFERRED,
  EMPTY_BLOCK,
  FUNCTION_NO_RUNTIME,
  LEAF_VALUE_UNSUPPORTED,
  PROPERTY_CYCLE,
  errorOutput,
} from "./diagnostics.js";
import { baseTypeChain } from "./dispatch.js";
import { lowerExpression, propertyTypesOf, type LowerScope, type Lowered, type PropertyType } from "./lower.js";
import { dirnamePosix, joinPosix, relativePosix } from "./paths.js";
import { generatedLocal, hiddenCustomizer, moduleNameForManifestation } from "./naming.js";
import { generatedFilePath } from "./project.js";
import { orderByDependencies, referencedNames } from "./property-order.js";
import { parseScadLiteral, type ScadValue } from "./scad-value.js";
import { compileCodec, encodeLiteral, isIdentifier, serializeLiteral } from "./serialize.js";
import { withSourceMap } from "./source-map.js";
import { BLOCK_FQN, BLOCK_PRESETS_FQN, CONFIG_SET_FQN, NATIVE_BLOCK_FQN, RENDER_TARGET_VERSION, SET_FQN } from "./version.js";

type Registry = RenderContext["session"]["typeRegistry"];
type Source = { file: string; line: number; column: number };

/** Wrapper settings read through mb_param_* when the block does not declare them. */
const WRAPPER_GETTERS = ["size", "align", "offset", "direction", "alignChildren", "render"] as const;

interface ChildSetting {
  parameter: string;
  expression: string;
}

export interface ReadyProperty {
  name: string;
  scad?: string;
  constant: boolean;
  native: boolean;
  deps: ReadonlySet<string>;
  type?: TypeExpression | undefined;
  /** Codec of the declared type. A constant scad is this codec applied to value. */
  codec?: ValueCodec;
  value?: ScadValue | undefined;
}

/** Data of the customizer section of a composite file. */
export interface CompositeSection {
  path: "composite";
  /** Properties of the main module in declaration order. */
  ready: ReadyProperty[];
  /** The ready properties the main call passes: the top-level variables. */
  passed: ReadyProperty[];
  projections: ReadonlyMap<string, CustomizerProjection>;
  config: ConfigPrelude;
}

/** State shared by every module written into one file. */
interface FileScope {
  registry: Registry;
  hostFile: string;
  outputDir: string;
  outputBasePath: string;
  sourceRoot: string | undefined;
  imports: string[];
  functions: ScadFunctions;
}

interface EmitScope {
  file: FileScope;
  block: BlockDefinition;
  properties: ReadonlyMap<string, PropertyType>;
  locals: ReadonlySet<string>;
  beans: BeanScope;
  source: Source;
}

interface RenderedModule {
  text: string;
  ready: ReadyProperty[];
}

/** The composite file and, on success, the section data it was written from. */
export function buildCompositeFile(
  block: BlockDefinition,
  outputRelativePath: string,
  outputBasePath: string,
  mbLibPath: string,
  registry: Registry,
  sourceRoot: string | undefined,
  configSet: string | undefined,
): { output: RenderOutput; section?: CompositeSection } {
  const source = block.source ?? { file: "", line: 1, column: 1 };
  const rules = readCustomizerRules(registry);
  if (!rules.ok) {
    return { output: errorOutput(CUSTOMIZER_RULE_INVALID, rules.message, source) };
  }
  const projections = projectionsOf(block, rules.rules, registry);
  const moduleName = moduleNameForManifestation(block.type);
  const filename = outputRelativePath.split("/").pop() ?? `${block.name}.scad`;
  const outputDir = dirnamePosix(joinPosix(outputBasePath, outputRelativePath));
  const blockImport = relativePosix(outputDir, joinPosix(mbLibPath, "lib/block.scad"));
  const config = loadConfigPrelude(registry, configSet, outputRelativePath, outputBasePath, sourceRoot);
  if (!config.ok) {
    return { output: config.output };
  }
  const file: FileScope = {
    registry,
    hostFile: registry.get(block.type)?.source.filePath ?? source.file,
    outputDir,
    outputBasePath,
    sourceRoot,
    imports: [],
    functions: new ScadFunctions(registry),
  };
  const beans = beansIn(block);
  const main = renderModule(block, file, beans);
  if (isOutput(main)) {
    return { output: main };
  }
  const subModules = renderSubModules(block, file, beans);
  if (isOutput(subModules)) {
    return { output: subModules };
  }
  const functions = file.functions.render();
  if (!functions.ok) {
    return { output: errorOutput(functions.code, functions.message, functions.source ?? source) };
  }
  const passed = main.ready.filter((property) => property.scad !== undefined && property.constant);
  const imports = [`use <${blockImport}>;`, config.prelude.useLine, ...file.imports].filter((line) => line.length > 0);

  const content = `${header(block, filename)}

/* Imports */
${imports.join("\n")}

/* Customization */
${[config.prelude.dropdown, customizerLines(passed, projections, registry)].filter((part) => part.length > 0).join("\n\n")}

/* [Hidden] */
${formatHidden(config.prelude.hidden, [...projections.values()])}

/* Main Module Call */
${moduleName}(
    config = ${hiddenCustomizer("config")},
    settings = [${settingsBody(passed.map((property) => `        ["${property.name}", ${projections.get(property.name)?.hiddenName ?? property.name}]`))}]
);

/* Main Module Definition */
${main.text}

/* Optional Sub Modules */
${subModules.map((text) => `${text}\n\n`).join("")}/* Optional Helper Modules */
/* Optional Global Functions */
${functions.text.length > 0 ? `${functions.text}\n` : ""}`;

  return {
    output: { files: withSourceMap(block, { path: outputRelativePath, content }) },
    section: { path: "composite", ready: main.ready, passed, projections, config: config.prelude },
  };
}

/** One typed module per renderable Sub-Block, depth first in declaration order. */
function renderSubModules(block: BlockDefinition, file: FileScope, beans: BeanScope): string[] | RenderOutput {
  const modules: string[] = [];
  for (const sub of block.subBlocks) {
    const subBeans = beansIn(sub, beans);
    if (!sub.abstract && isGeometryBlock(sub, file.registry)) {
      const rendered = renderModule(sub, file, subBeans);
      if (isOutput(rendered)) {
        return rendered;
      }
      modules.push(rendered.text);
    }
    const nested = renderSubModules(sub, file, subBeans);
    if (isOutput(nested)) {
      return nested;
    }
    modules.push(...nested);
  }
  return modules;
}

function renderModule(block: BlockDefinition, file: FileScope, beans: BeanScope): RenderedModule | RenderOutput {
  const source = block.source ?? { file: file.hostFile, line: 1, column: 1 };
  const template = partsTemplate(block);
  const nodes = compositionChildren(block, "parts");
  if (!template || nodes.length === 0) {
    return errorOutput(EMPTY_BLOCK, `${block.type} has no children to render.`, source);
  }
  const children = nodes.flatMap((child) => (child.kind === "blockInstance" ? [child.instance] : []));
  const properties = block.members.filter((member): member is PropertyDefinition => member.kind === "property");
  const scope: EmitScope = {
    file,
    block,
    properties: propertyTypesOf(properties),
    locals: new Set(),
    beans,
    source,
  };
  const ready = readyProperties(properties, nativePropertyNames(file.registry), scope);
  if (isOutput(ready)) {
    return ready;
  }
  const rendered = renderWrapped(template.directives ?? [], template.children, scope, "        ");
  if (isOutput(rendered)) {
    return rendered;
  }

  const partRows: string[] = [];
  let partsHaveSize = children.length > 0;
  for (const child of children) {
    const partId = literalText(child.id);
    const sizeLiteral = child.memberValues.size;
    if (partId && sizeLiteral?.kind === "literal" && serializeLiteral(sizeLiteral, { registry: file.registry })) {
      const direction = literalText(child.memberValues.direction) ?? "west";
      const offset =
        child.memberValues.offset?.kind === "literal"
          ? serializeLiteral(child.memberValues.offset, { registry: file.registry }) ?? "[0, 0, 0]"
          : "[0, 0, 0]";
      partRows.push(`    ["${partId}", ${serializeLiteral(sizeLiteral, { registry: file.registry })}, "${direction}", ${offset}]`);
    } else {
      partsHaveSize = false;
    }
  }
  const declared = new Set(properties.map((property) => property.name));
  const deriveSize = !declared.has("size") && partsHaveSize;
  const partsLocal = generatedLocal("parts");
  const partsLine = deriveSize
    ? `    ${partsLocal} = [\n${partRows.join(",\n")}\n    ];\n    size = mb_parts_total_size(${partsLocal});\n`
    : "";
  const blockIdLocal = generatedLocal("blockId");
  const assemblyLocal = generatedLocal("assembly");
  const renderGroupsLocal = generatedLocal("renderGroups");
  const getters = orderByDependencies([
    ...ready.map((property) => ({ name: property.name, deps: property.deps, line: getterLine(property) })),
    {
      name: blockIdLocal,
      deps: new Set<string>(),
      line: `    ${blockIdLocal} = mb_param_id(config, settings, "${block.type}");`,
    },
    ...WRAPPER_GETTERS.filter((name) => !declared.has(name) && !(deriveSize && name === "size")).map((name) => ({
      name,
      deps: new Set<string>(),
      line: `    ${name} = mb_param_${name}(config, settings);`,
    })),
  ]);
  if (!getters.ok) {
    return errorOutput(PROPERTY_CYCLE, `Properties of ${block.type} depend on each other: ${getters.cycle.join(", ")}.`, source);
  }

  const text = `module ${moduleNameForManifestation(block.type)}(config = undef, settings = undef) {
${getters.items.map((item) => item.line).join("\n")}
${partsLine}    ${assemblyLocal} = mb_assembly(config, settings, size, direction);
    ${renderGroupsLocal} = mb_param_renderGroups(config, settings);
    mb_block(
        config = config,
        settings = [
            ["id", ${blockIdLocal}],
            ["base", false],
            ["studs", false],
            ["size", size],
            ["align", align],
            ["offset", offset],
            ["direction", direction],
            ["alignChildren", alignChildren],
            ["render", render]
        ]
    ) {
${rendered}
    }
}`;
  return { text, ready };
}

function renderWrapped(
  directives: readonly DirectiveAttribute[],
  nodes: readonly CompositionNode[],
  scope: EmitScope,
  indent: string,
): string | RenderOutput {
  return applyDirectives(directives, scope, indent, (inner, innerIndent) => renderNodes(nodes, inner, innerIndent));
}

function renderNodes(nodes: readonly CompositionNode[], scope: EmitScope, indent: string): string | RenderOutput {
  const parts: string[] = [];
  for (const node of nodes) {
    const rendered = renderNode(node, scope, indent);
    if (isOutput(rendered)) {
      return rendered;
    }
    parts.push(rendered);
  }
  return parts.join("\n");
}

function renderNode(node: CompositionNode, scope: EmitScope, indent: string): string | RenderOutput {
  return applyDirectives(node.directives ?? [], scope, indent, (inner, innerIndent) => {
    if (node.kind === "virtualContainer") {
      return renderNodes(node.children, inner, innerIndent);
    }
    return renderInstance(node.instance, inner, innerIndent);
  });
}

function applyDirectives(
  directives: readonly DirectiveAttribute[],
  scope: EmitScope,
  indent: string,
  body: (scope: EmitScope, indent: string) => string | RenderOutput,
): string | RenderOutput {
  const each = directives.find((directive): directive is EachDirective => directive.type === "each");
  const guard = directives.find((directive) => directive.type === "if" || directive.type === "unless");
  const withs = directives.flatMap((directive) => (directive.type === "with" ? directive.bindings : []));
  if (each && (each.variables.length !== 1 || !each.variables[0] || !isIdentifier(each.variables[0]))) {
    return errorOutput(DIRECTIVE_DEFERRED, "bml:each needs one identifier variable.", scope.source);
  }
  const withIndent = `${indent}${each ? "    " : ""}`;
  const innerIndent = `${withIndent}${guard ? "    " : ""}`;
  const locals = new Set(scope.locals);
  if (each?.variables[0]) {
    locals.add(each.variables[0]);
  }
  let cursor: EmitScope = { ...scope, locals };
  const assignments: string[] = [];
  for (const binding of withs) {
    if (!isIdentifier(binding.name) || binding.value.raw.trim().length === 0) {
      return errorOutput(DIRECTIVE_DEFERRED, "bml:with binding cannot be lowered.", scope.source);
    }
    const lowered = lowerExpression(binding.value.raw, lowerScope(cursor));
    if (!lowered.ok) {
      return errorOutput(lowered.code, lowered.message, binding.value.source ?? scope.source);
    }
    assignments.push(`${withIndent}${binding.name} = ${lowered.scad};`);
    locals.add(binding.name);
    cursor = { ...cursor, locals: new Set(locals) };
  }
  const rendered = body(cursor, innerIndent);
  if (isOutput(rendered)) {
    return rendered;
  }
  let text = rendered;
  if (guard) {
    // Order each → with → if: the guard sees the each variable and the with locals.
    const lowered = lowerExpression(guard.condition.raw, lowerScope(cursor));
    if (!lowered.ok) {
      return errorOutput(lowered.code, lowered.message, guard.condition.source ?? scope.source);
    }
    const test = guard.type === "unless" ? `!(${lowered.scad})` : lowered.scad;
    text = `${withIndent}if (${test}) {\n${text}\n${withIndent}}`;
  }
  text = `${assignments.join("\n")}${assignments.length > 0 && text ? "\n" : ""}${text}`;
  if (each?.variables[0]) {
    const collection = eachCollection(each, scope);
    if (isOutput(collection)) {
      return collection;
    }
    text = `${indent}${collection}\n${text}\n${indent}}`;
  }
  return text;
}

function eachCollection(each: EachDirective, scope: EmitScope): string | RenderOutput {
  const lowered = lowerExpression(each.collection.raw, lowerScope(scope));
  if (!lowered.ok) {
    return errorOutput(lowered.code, lowered.message, each.collection.source ?? scope.source);
  }
  const parsed = parseExpression(each.collection.raw);
  const list = parsed.ok && parsed.result.ast.kind === "array";
  const variable = each.variables[0];
  if (list) {
    return `for (${variable} = ${lowered.scad}) {`;
  }
  return `for (${variable} = [0 : ${lowered.scad} - 1]) {`;
}

function renderInstance(instance: BlockInstance, scope: EmitScope, indent: string): string | RenderOutput {
  const partId = literalText(instance.id);
  const partLocal = generatedLocal(`part_${partId ?? ""}`);
  if (!partId || !isIdentifier(partLocal)) {
    return errorOutput(LEAF_VALUE_UNSUPPORTED, "A composite child needs an identifier id.", instance.source ?? scope.source);
  }
  const callee = instance.typeFqn === NATIVE_BLOCK_FQN ? "mb_block" : childModule(instance, scope);
  if (isOutput(callee)) {
    return callee;
  }
  const groupLocal = generatedLocal(`group_${partId}`);
  const nsLocal = generatedLocal(`ns_${partId}`);
  const settings: ChildSetting[] = [
    { parameter: "id", expression: `mb_block_id(${generatedLocal("blockId")}, ${partLocal})` },
    { parameter: "render", expression: `mb_group_render(${generatedLocal("renderGroups")}, ${groupLocal})` },
  ];
  for (const [parameter, member] of Object.entries(instance.memberValues)) {
    const expression = childExpression(scope, instance, partId, parameter, member);
    if (isOutput(expression)) {
      return expression;
    }
    settings.push({ parameter, expression });
  }
  const body = settings
    .map((setting) => `${indent}        ["${setting.parameter}", ${setting.expression}]`)
    .join(",\n");
  return `${indent}${partLocal} = "${partId}";
${indent}${groupLocal} = ${partLocal};
${indent}${nsLocal} = ${partLocal};
${indent}${callee}(
${indent}    config = config,
${indent}    settings = [
${body}
${indent}    ]
${indent});`;
}

/** Module that renders a child whose type is not NativeBlock. Adds a use import for another file. */
function childModule(instance: BlockInstance, scope: EmitScope): string | RenderOutput {
  const { registry } = scope.file;
  const where = instance.source ?? scope.source;
  const document = registry.get(instance.typeFqn);
  if (!document) {
    return errorOutput(CHILD_TYPE_UNSUPPORTED, `Child type ${instance.typeFqn} is not in the type registry.`, where);
  }
  if (!isGeometryBlock(document.block, registry)) {
    return errorOutput(
      CHILD_TYPE_UNSUPPORTED,
      `Child type ${instance.typeFqn} is not a ${BLOCK_FQN} and has no SCAD module.`,
      where,
    );
  }
  const filePath = document.source.filePath;
  if (filePath && filePath !== scope.file.hostFile) {
    const target = generatedFilePath(
      { fqn: fileRootFqn(instance.typeFqn, filePath, registry), filePath },
      "scad",
      scope.file.outputBasePath,
      scope.file.sourceRoot,
    );
    const line = `use <${relativePosix(scope.file.outputDir, target)}>;`;
    if (!scope.file.imports.includes(line)) {
      scope.file.imports.push(line);
    }
  }
  return moduleNameForManifestation(instance.typeFqn);
}

/** The outermost definition in `filePath` that encloses `fqn`. Sub-Blocks live in that file. */
function fileRootFqn(fqn: string, filePath: string, registry: Registry): string {
  const segments = fqn.split(".");
  let root = fqn;
  for (let length = segments.length - 1; length > 0; length -= 1) {
    const candidate = segments.slice(0, length).join(".");
    if (registry.get(candidate)?.source.filePath !== filePath) {
      break;
    }
    root = candidate;
  }
  return root;
}

function isGeometryBlock(block: BlockDefinition, registry: Registry): boolean {
  const chain = baseTypeChain(block, registry);
  return (
    chain.includes(BLOCK_FQN) &&
    !chain.includes(SET_FQN) &&
    !chain.includes(CONFIG_SET_FQN) &&
    !chain.includes(BLOCK_PRESETS_FQN)
  );
}

function childExpression(
  scope: EmitScope,
  instance: BlockInstance,
  partId: string,
  parameter: string,
  member: BlockInstance["memberValues"][string],
): string | RenderOutput {
  const group = generatedLocal(`group_${partId}`);
  const namespace = generatedLocal(`ns_${partId}`);
  const parameterType = propertyOn(instance.typeFqn, parameter, scope.file.registry);
  const lowered =
    member.kind === "expression"
      ? lowerExpression(member.raw, {
          ...lowerScope(scope),
          typeFqn: parameterType.typeFqn,
          type: parameterType.type,
        })
      : member.kind === "literal"
        ? lowerExpressionLiteral(member.value, parameterType, scope.file.registry)
        : { ok: false as const, code: LEAF_VALUE_UNSUPPORTED, message: `Parameter ${parameter} is not a literal.` };
  if (!lowered.ok) {
    return errorOutput(lowered.code, lowered.message, ("source" in member ? member.source : undefined) ?? instance.source ?? scope.source);
  }
  if (parameter === "offset") {
    return `mb_assembly_offset(${lowered.scad}, ${generatedLocal("assembly")}, ${generatedLocal("renderGroups")}, ${group})`;
  }
  if (parameter === "baseAdjustment" && isIdentifier(lowered.scad)) {
    return `mb_params_filter(${lowered.scad}, ${namespace})`;
  }
  if (parameter === "baseCutoutType" && cutoutToken(lowered.scad, scope.block, member) === "groove") {
    return `mb_assembly_groove(${generatedLocal("assembly")}, ${generatedLocal("renderGroups")}, ${group})`;
  }
  if (parameter === "tongue" && tongueEnabled(lowered.scad, scope.block, member)) {
    return `mb_assembly_tongue(${generatedLocal("assembly")}, ${generatedLocal("renderGroups")}, ${group})`;
  }
  return lowered.scad;
}

function lowerExpressionLiteral(
  value: unknown,
  parameterType: PropertyType,
  registry: Registry,
):
  | { ok: true; scad: string; constant: boolean; codec: ValueCodec; value: ScadValue }
  | { ok: false; code: string; message: string } {
  const outcome = encodeLiteral(
    { kind: "literal", value, typeFqn: parameterType.typeFqn ?? "" },
    { registry, typeFqn: parameterType.typeFqn, type: parameterType.type },
  );
  if (!outcome.ok) {
    return { ok: false, code: LEAF_VALUE_UNSUPPORTED, message: "Parameter cannot be serialized." };
  }
  return { ok: true, scad: outcome.scad, constant: true, codec: outcome.codec, value: outcome.value };
}

function withCodec(
  lowered: Lowered | { ok: false; code: string; message: string },
  propertyType: PropertyType,
  registry: Registry,
):
  | { ok: true; scad: string; constant: boolean; codec: ValueCodec; value: ScadValue | undefined }
  | { ok: false; code: string; message: string } {
  if (!lowered.ok) {
    return lowered;
  }
  return {
    ...lowered,
    codec: compileCodec({ registry, ...propertyType }),
    value: lowered.constant ? parseScadLiteral(lowered.scad) : undefined,
  };
}

function cutoutToken(
  scad: string,
  block: BlockDefinition,
  member: BlockInstance["memberValues"][string],
): string | undefined {
  const direct = unquote(scad);
  if (direct) {
    return direct;
  }
  if (member.kind === "expression" && isIdentifier(member.raw)) {
    return unquote(propertyScad(block, member.raw.trim()));
  }
  return undefined;
}

function tongueEnabled(
  scad: string,
  block: BlockDefinition,
  member: BlockInstance["memberValues"][string],
): boolean {
  if (scad === "true") {
    return true;
  }
  return member.kind === "expression" && isIdentifier(member.raw) && propertyScad(block, member.raw.trim()) === "true";
}

function propertyScad(block: BlockDefinition, name: string): string | undefined {
  const property = block.members.find(
    (member): member is PropertyDefinition => member.kind === "property" && member.name === name,
  );
  if (!property?.value || property.value.kind !== "literal") {
    return undefined;
  }
  return serializeLiteral(property.value, { typeFqn: property.typeFqn, type: property.type });
}

function readyProperties(
  properties: readonly PropertyDefinition[],
  nativeNames: ReadonlySet<string>,
  scope: EmitScope,
): ReadyProperty[] | RenderOutput {
  const base = lowerScope(scope);
  const ready: ReadyProperty[] = [];
  for (const property of properties) {
    const native = nativeNames.has(property.name);
    if (!property.value) {
      ready.push({ name: property.name, constant: false, native, deps: new Set(), type: property.type });
      continue;
    }
    if (property.value.kind !== "literal" && property.value.kind !== "expression") {
      return errorOutput(LEAF_VALUE_UNSUPPORTED, `Property ${property.name} cannot be serialized.`, property.source ?? scope.source);
    }
    const propertyType = { typeFqn: property.typeFqn || undefined, type: property.type };
    const lowered =
      property.value.kind === "expression"
        ? withCodec(lowerExpression(property.value.raw, { ...base, ...propertyType }), propertyType, scope.file.registry)
        : lowerExpressionLiteral(property.value.value, propertyType, scope.file.registry);
    if (!lowered.ok) {
      return errorOutput(
        lowered.code === FUNCTION_NO_RUNTIME ? FUNCTION_NO_RUNTIME : LEAF_VALUE_UNSUPPORTED,
        lowered.message,
        ("source" in property.value ? property.value.source : undefined) ?? property.source ?? scope.source,
      );
    }
    const deps = !lowered.constant && property.value.kind === "expression" ? referencedNames(property.value.raw) : new Set<string>();
    ready.push({
      name: property.name,
      scad: lowered.scad,
      constant: lowered.constant,
      native,
      deps,
      type: property.type,
      codec: lowered.codec,
      value: lowered.value,
    });
  }
  return ready;
}

/** A derived property is computed in the module; an instance setting still overrides it. */
function getterLine(property: ReadyProperty): string {
  const fallback = property.scad !== undefined ? `, ${property.scad}` : "";
  if (property.native) {
    return `    ${property.name} = mb_param_${property.name}(config, settings${fallback});`;
  }
  return `    ${property.name} = mb_param(config, settings, "${property.name}"${fallback});`;
}

function customizerLines(
  properties: readonly ReadyProperty[],
  projections: ReadonlyMap<string, CustomizerProjection>,
  registry: Registry,
): string {
  return formatCustomizer(
    properties.flatMap((property) =>
      property.scad === undefined
        ? []
        : [{ name: property.name, scad: property.scad, projection: projections.get(property.name), type: property.type }],
    ),
    registry,
  );
}

function settingsBody(lines: readonly string[]): string {
  if (lines.length === 0) {
    return "";
  }
  return `\n${lines.join(",\n")}\n    `;
}

function partsTemplate(block: BlockDefinition) {
  for (const composition of block.compositions) {
    if (composition.aggregationName === "parts") {
      return composition;
    }
  }
  for (const member of block.members) {
    if (member.kind === "aggregation" && member.name === "parts" && member.composition) {
      return member.composition;
    }
  }
  return undefined;
}

function propertyOn(typeFqn: string, name: string, registry: Registry): PropertyType {
  const definition = registry.get(typeFqn)?.block;
  if (!definition) {
    return {};
  }
  const property = resolveEffectiveMembers(definition, registry).find(
    (member) => member.kind === "property" && member.name === name,
  );
  if (!property || property.kind !== "property") {
    return {};
  }
  return { typeFqn: property.typeFqn || undefined, type: property.type };
}

function lowerScope(scope: EmitScope): LowerScope {
  return {
    registry: scope.file.registry,
    properties: scope.properties,
    locals: scope.locals,
    capabilities: (bean, capability) => scope.file.functions.resolve(scope.beans, bean, capability),
  };
}

function literalText(value: BlockInstance["id"] | BlockInstance["memberValues"][string] | undefined): string | undefined {
  if (!value || value.kind !== "literal" || typeof value.value !== "string") {
    return undefined;
  }
  return value.value;
}

function unquote(value: string | undefined): string | undefined {
  if (!value || !value.startsWith('"') || !value.endsWith('"')) {
    return undefined;
  }
  return value.slice(1, -1);
}

function isOutput(value: unknown): value is RenderOutput {
  return typeof value === "object" && value !== null && "files" in value;
}

export function nativePropertyNames(registry: Registry): Set<string> {
  const names = new Set<string>();
  for (const member of registry.get(NATIVE_BLOCK_FQN)?.block.members ?? []) {
    if (member.kind === "property") {
      names.add(member.name);
    }
  }
  return names;
}

function header(block: BlockDefinition, filename: string): string {
  return `/**
 * MachineBlocks.com Block File
 *
 * Name: ${block.name}
 * Filename: ${filename}
 * Package: ${block.type}
 * Generated by: machineblocks-render-target (${RENDER_TARGET_VERSION})
 */`;
}
