import { parse } from "@blockml/parser";
import type { BomDocument } from "@blockml/bom";

export const SHOP_FQN = "com.example.bml.config.Shop";
/** Project layout without a package.json: sources under blocks, output under scad. */
export const SRC = "/project/blocks";
export const OUT = "/project/scad";

export const SHOP_PATH = `${SRC}/com/example/bml/config/Shop.bml`;

export const SHOP_OPTIONS = { mbLibPath: "/mb", configSet: SHOP_FQN };

/** Roots a bare fixture file name in the project source folder. */
export function at(filePath: string): string {
  return filePath.startsWith("/") ? filePath : `${SRC}/${filePath}`;
}

export const SHOP_SOURCE = `<?xml version="1.0"?>
<config:Shop xmlns="http://blockml.org/bml"
  xmlns:bml="org.blockml.bml.annotation.BmlAnnotation"
  xmlns:config="com.example.bml.config"
  xmlns:mbcore="com.machineblocks.bml.core">
  <baseType>mbcore:ConfigSet</baseType>
  <is>A shop config</is>
  <aggregations>
    <profiles override="true">
      <composition>
        <mbcore:ConfigProfile bml:id="draft" name="Draft" printerLayerHeight="0.1" />
        <mbcore:ConfigProfile bml:id="final" name="Final" printerLayerHeight="0.2" />
      </composition>
    </profiles>
  </aggregations>
</config:Shop>
`;

export function shopDocument(): BomDocument {
  const parsed = parse(SHOP_SOURCE, { filePath: SHOP_PATH });
  if (!parsed.document) {
    throw new Error(parsed.diagnostics.map((diagnostic) => diagnostic.message).join("\n"));
  }
  return parsed.document;
}
