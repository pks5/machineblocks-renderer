import { resolveEffectiveMembers } from "@blockml/framework";
import { dirnamePosix, joinPosix, relativePosix, requireConfigSet, withSourceMap, CONFIG_SET_MISSING, CONFIG_SET_UNKNOWN, errorOutput, } from "@machineblocks/render";
import { compositionChildren } from "./composition.js";
import { CONFIG_PROFILE_INCOMPLETE } from "./diagnostics.js";
import { hiddenCustomizer, moduleNameForManifestation } from "./naming.js";
import { generatedFilePath } from "./project.js";
import { isIdentifier, serializeLiteral } from "./serialize.js";
import { RENDER_TARGET_VERSION } from "./version.js";
export { needsConfigSet, requireConfigSet, resolveConfigSet } from "@machineblocks/render";
const PROFILE_VARIABLE = "configProfile";
export function renderConfigSetFile(block, outputRelativePath, registry) {
    const profiles = readProfiles(block, registry);
    if (!profiles.ok) {
        return errorOutput(profiles.code, profiles.message, profiles.source);
    }
    const filename = outputRelativePath.split("/").pop() ?? `${block.name}.scad`;
    const moduleBase = moduleNameForManifestation(block.type);
    const functions = [
        configFunction(moduleBase, profiles.profiles),
        ...profiles.profiles.map((profile) => profileFunction(moduleBase, profile)),
    ];
    const content = `${header(block, filename)}

/* Optional Global Functions */
${functions.join("\n\n")}
`;
    return { files: withSourceMap(block, { path: outputRelativePath, content }) };
}
export function loadConfigPrelude(registry, configSetFqn, outputRelativePath, outputBasePath) {
    if (!configSetFqn) {
        return { ok: false, output: errorOutput(CONFIG_SET_MISSING, "No ConfigSet was selected for this compile.") };
    }
    const named = requireConfigSet(registry, configSetFqn);
    if (!named.ok) {
        return { ok: false, output: errorOutput(named.code, named.message) };
    }
    const document = registry.get(named.fqn);
    if (!document) {
        return { ok: false, output: errorOutput(CONFIG_SET_UNKNOWN, `${named.fqn} is not a concrete ConfigSet.`) };
    }
    const profiles = readProfiles(document.block, registry);
    if (!profiles.ok) {
        return { ok: false, output: errorOutput(profiles.code, profiles.message, profiles.source) };
    }
    const outputDir = dirnamePosix(joinPosix(outputBasePath, outputRelativePath));
    const target = generatedFilePath(document.block.type, "scad", outputBasePath);
    const options = profiles.profiles.map((profile) => `${profile.id}:${profile.name}`).join(", ");
    const first = profiles.profiles[0];
    if (!first) {
        return {
            ok: false,
            output: errorOutput(CONFIG_PROFILE_INCOMPLETE, "A ConfigSet needs at least one profile.", document.block.source),
        };
    }
    const functionName = `${moduleNameForManifestation(document.block.type)}__func__config`;
    return {
        ok: true,
        prelude: {
            useLine: `use <${relativePosix(outputDir, target)}>;`,
            dropdown: `/* [Config] */
// Config profile
${PROFILE_VARIABLE} = "${first.id}"; // [${options}]`,
            hidden: `${hiddenCustomizer("config")} = ${functionName}(${PROFILE_VARIABLE});`,
            profile: first.id,
            configSet: document.block.type,
            profiles: profiles.profiles.map((profile) => ({ id: profile.id, name: profile.name })),
            variable: PROFILE_VARIABLE,
        },
    };
}
function readProfiles(block, registry) {
    const source = block.source ?? { file: "", line: 1, column: 1 };
    const profiles = [];
    const seen = new Set();
    for (const child of compositionChildren(block, "profiles", registry)) {
        if (child.kind !== "blockInstance") {
            continue;
        }
        const profile = profileOf(child.instance, registry, source);
        if (!profile.ok) {
            return profile;
        }
        if (seen.has(profile.profile.id)) {
            return {
                ok: false,
                code: CONFIG_PROFILE_INCOMPLETE,
                message: `${profile.profile.id} is used by more than one profile.`,
                source: profile.profile.source,
            };
        }
        seen.add(profile.profile.id);
        profiles.push(profile.profile);
    }
    if (profiles.length === 0) {
        return {
            ok: false,
            code: CONFIG_PROFILE_INCOMPLETE,
            message: "A ConfigSet needs at least one profile.",
            source,
        };
    }
    return { ok: true, profiles };
}
function profileOf(instance, registry, fallback) {
    const source = instance.source ?? fallback;
    const id = literalString(instance.id);
    if (!id || !isIdentifier(id)) {
        return {
            ok: false,
            code: CONFIG_PROFILE_INCOMPLETE,
            message: id ? `${id} is not a SCAD identifier.` : "A profile needs a bml:id.",
            source,
        };
    }
    const name = literalString(instance.memberValues.name);
    if (!name) {
        return {
            ok: false,
            code: CONFIG_PROFILE_INCOMPLETE,
            message: `Profile ${id} needs a name.`,
            source,
        };
    }
    const entries = profileEntries(instance, registry, id, source);
    if (!entries.ok) {
        return entries;
    }
    return { ok: true, profile: { id, name, entries: entries.entries, source } };
}
function profileEntries(instance, registry, id, source) {
    const definition = registry.get(instance.typeFqn)?.block;
    if (!definition) {
        return authoredProfileEntries(instance, registry, id, source);
    }
    const entries = [];
    for (const member of resolveEffectiveMembers(definition, registry)) {
        if (member.kind !== "property" || member.name === "name") {
            continue;
        }
        const value = resolvedProfileValue(instance, member);
        if (!value) {
            continue;
        }
        const entry = serializeProfileEntry(member.name, value, member, registry, id, source);
        if (!entry.ok) {
            return entry;
        }
        entries.push(entry.entry);
    }
    return { ok: true, entries };
}
function authoredProfileEntries(instance, registry, id, source) {
    const entries = [];
    for (const [key, value] of Object.entries(instance.memberValues)) {
        if (key === "name" || !value) {
            continue;
        }
        const entry = serializeProfileEntry(key, value, undefined, registry, id, source);
        if (!entry.ok) {
            return entry;
        }
        entries.push(entry.entry);
    }
    return { ok: true, entries };
}
function resolvedProfileValue(instance, property) {
    return instance.memberValues[property.name] ?? property.value;
}
function serializeProfileEntry(key, value, property, registry, id, source) {
    if (value.kind !== "literal") {
        return {
            ok: false,
            code: CONFIG_PROFILE_INCOMPLETE,
            message: `Profile ${id} property ${key} cannot be serialized.`,
            source,
        };
    }
    const scad = serializeLiteral(value, {
        registry,
        typeFqn: property?.typeFqn || value.typeFqn,
        type: property?.type,
    });
    if (scad === undefined) {
        return {
            ok: false,
            code: CONFIG_PROFILE_INCOMPLETE,
            message: `Profile ${id} property ${key} cannot be serialized.`,
            source,
        };
    }
    return { ok: true, entry: { key, scad } };
}
function literalString(value) {
    if (!value || value.kind !== "literal" || typeof value.value !== "string") {
        return undefined;
    }
    return value.value;
}
function configFunction(moduleBase, profiles) {
    const lines = [`function ${moduleBase}__func__config(profile) =`];
    profiles.forEach((profile, index) => {
        const call = `${moduleBase}__func__${profile.id}()`;
        if (index === 0) {
            lines.push("    // if");
            lines.push(`    profile == "${profile.id}" ? ${call}`);
            return;
        }
        lines.push("    // else if");
        lines.push(`    : profile == "${profile.id}" ? ${call}`);
    });
    const first = profiles[0];
    lines.push("    // else");
    lines.push(`    : ${moduleBase}__func__${first?.id ?? ""}();`);
    return lines.join("\n");
}
function profileFunction(moduleBase, profile) {
    if (profile.entries.length === 0) {
        return `function ${moduleBase}__func__${profile.id}() = [];`;
    }
    const rows = profile.entries.map((entry) => `    ["${entry.key}", ${entry.scad}]`).join(",\n");
    return `function ${moduleBase}__func__${profile.id}() = [\n${rows}\n];`;
}
function header(block, filename) {
    return `/**
 * MachineBlocks.com Block File
 *
 * Name: ${block.name}
 * Filename: ${filename}
 * Package: ${block.type}
 * Generated by: machineblocks-scad-render-target (${RENDER_TARGET_VERSION})
 */`;
}
//# sourceMappingURL=config-set.js.map