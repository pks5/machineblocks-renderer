/** com.machineblocks.bml.geometry.type.EngineMessage */
export type EngineSeverity = "error" | "warning" | "info";
export interface EngineMessage {
    severity: EngineSeverity;
    message: string;
    /** Real absolute path. */
    file?: string;
    /** 1-based line in file. */
    line?: number;
}
/** com.machineblocks.bml.geometry.type.CustomizationPlan.Property */
export interface CustomizationProperty {
    name: string;
    effective: boolean;
    reason?: string;
}
/** com.machineblocks.bml.geometry.type.CustomizationPlan.Profile */
export interface CustomizationProfile {
    id: string;
    name?: string;
}
/** com.machineblocks.bml.geometry.type.CustomizationPlan.Config */
export interface CustomizationConfig {
    configSet: string;
    defaultProfile: string;
    profiles: CustomizationProfile[];
}
/** com.machineblocks.bml.geometry.type.CustomizationPlan */
export interface CustomizationPlan {
    properties: CustomizationProperty[];
    config?: CustomizationConfig;
}
//# sourceMappingURL=messages.d.ts.map