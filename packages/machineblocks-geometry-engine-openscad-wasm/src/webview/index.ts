import { registerGeometryEngine } from "@machineblocks/geometry-engine";
import { ENGINE_ID } from "../engine.js";
import { createOpenScadView } from "./view.js";

registerGeometryEngine(ENGINE_ID, ({ baseUrl }) => createOpenScadView(baseUrl));
