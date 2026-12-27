import * as path from "node:path";
import type { CompiledOutput, CustomizationPlan, CustomizationProperty } from "@machineblocks/geometry-engine";
import type { BindingPlan, PropertyBinding } from "@machineblocks/scad-render-target/customizer";

/** Binding plan of a compiled entry file, keyed in the report by the entry's report path. */
export function bindingPlanOf(output: CompiledOutput, entryPath: string): BindingPlan | undefined {
  const entry = output.files.find((file) => path.resolve(file.absolutePath) === path.resolve(entryPath));
  return entry ? (output.customizer?.[entry.path] as BindingPlan | undefined) : undefined;
}

function customizationProperty(binding: PropertyBinding): CustomizationProperty {
  if (binding.status === "bound") {
    return { name: binding.name, effective: true };
  }
  return {
    name: binding.name,
    effective: false,
    reason: binding.reason ?? (binding.expression ? `Derived from ${binding.expression}.` : binding.status),
  };
}

/** What the customizer may rely on; the plan's renderer data stays in the payload. */
export function customizationOf(plan: BindingPlan): CustomizationPlan {
  const customization: CustomizationPlan = { properties: plan.properties.map(customizationProperty) };
  if (plan.config) {
    const { configSet, defaultProfile, profiles } = plan.config;
    customization.config = {
      configSet,
      defaultProfile,
      profiles: profiles.map((profile) => (profile.name !== undefined ? { id: profile.id, name: profile.name } : { id: profile.id })),
    };
  }
  return customization;
}
