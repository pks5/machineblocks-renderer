"use strict";(()=>{var d=class extends Error{diagnostics;log;constructor(t,n=[],r=[]){super(t),this.name="ScadRenderError",this.diagnostics=n.length>0?n:[{severity:"error",message:t}],this.log=r}};function k(){return new DOMException("The render was aborted.","AbortError")}function T(e){return e instanceof d?e:new d(e instanceof Error?e.message:String(e))}var qe=[249/255,215/255,44/255,1];function pe(e){let t=[];for(let n of e.replace(/\\/g,"/").split("/"))n===""||n==="."||(n===".."?t.pop():t.push(n));return t}function me(e){return`/${pe(e).join("/")}`}var et=64*1024*1024;function he(e,t){let n=me(t);return Object.prototype.hasOwnProperty.call(e.realPaths,n)?e.realPaths[n]:void 0}function F(e,t){return e.map(n=>{let r=n.file===void 0?void 0:he(t,n.file);return r===void 0?{...n}:{...n,file:r}})}var N="machineblocksGeometryEngines";function I(e,t){let n=globalThis[N];if(typeof n?.register!="function")throw new Error(`The geometry engine ${e} must be loaded by a host page that defines ${N}.`);n.register(e,t)}var $=class extends Error{diagnostics;constructor(t,n=[]){super(t),this.diagnostics=n,this.name="GeometryEngineError"}};function P(e){return e?.name==="AbortError"}var W="openscad-wasm",V="runtime/openscad.js",G="runtime/openscad.wasm";function ge(e){return`"${e.replace(/\\/g,"\\\\").replace(/"/g,'\\"')}"`}function v(e){return e===null?"undef":Array.isArray(e)?`[${e.map(t=>v(t)).join(", ")}]`:typeof e=="string"?ge(e):String(e)}var x={kind:"scalar"},ye=/^-?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?$/,B=["x","y","z"],we=["xNeg","xPos","yNeg","yPos"],U=["xNeg","xPos","yNeg","yPos","zNeg","zPos"],xe={xNeg:"x-",xPos:"x+",yNeg:"y-",yPos:"y+",zNeg:"z-",zPos:"z+"};function p(e,t){if(e.kind==="union"){let n={ok:!1,message:"Value matches no alternative of the union."};for(let r of e.alternatives){let o=p(r,t);if(o.ok)return o;n=o}return n}return e.kind==="list"?Array.isArray(t)?Y(t,e.element):h("A list value must be an array."):e.kind==="recursive"?h(`${e.type} contains itself and cannot be written.`):be(e,t)}function A(e){return e.kind==="union"?e.alternatives.map(t=>A(t)).join(" | "):e.kind==="list"?`list of ${A(e.element)}`:e.kind==="recursive"?M(e.type):e.enum?`${M(e.type??"enum")} (${e.enum.map(t=>t.id).join(", ")})`:e.type?M(e.type):"any value"}function M(e){let t=e.split("."),n=t[t.length-1]??e,r=t[t.length-2]??"";return/^[A-Z]/.test(r)?`${r}.${n}`:n}function be(e,t){let n=t==="true"||t===!0?!0:t==="false"||t===!1?!1:void 0;return n!==void 0&&e.pinned!==void 0?n===e.pinned?l(n):h(`${e.type??"Constant"} only accepts ${String(e.pinned)}.`):n!==void 0&&e.boolean?l(n):typeof t=="boolean"||typeof t=="number"?l(t):typeof t=="string"?ve(e,t):Array.isArray(t)?Y(t,x):Oe(t)?Ee(e,t):h("Value cannot be serialized.")}function ve(e,t){if(e.auto)return t==="Auto"||t==="auto"?l("auto"):h(`Auto does not accept ${t}.`);if(e.enum){let n=e.enum.find(r=>r.id===t);if(!n){let r=e.enum.map(o=>o.id).join(", ");return h(`Unknown enum member ${t} on ${e.type??"enum"}. Expected one of: ${r}.`)}return l(n.token)}return e.color?l(t):e.number?ye.test(t.trim())?l(Number(t)):h(`${t} is not a number.`):l(t)}function Ee(e,t){let n=e.shape;if(n?.kind==="wallGap")return Ce(n.face,t);if(n?.kind==="selectiveGrid")return C(t,n.fields);if(n?.kind==="faceMapXY")return ke(t);if(n?.kind==="faceMapXYZ")return $e(t);if(n?.kind==="axisXYZ")return Se(t);if(n?.kind==="vector")return C(t,n.vectorFields.map(o=>({name:o,codec:x})));if(e.color&&typeof t.hex=="string")return l(t.hex);let r=e.fields;if(r&&r.length>0){let o=Math.max(0,...r.map((s,i)=>s.name in t?i:-1));return C(t,r.slice(0,o+1))}return typeof t.x=="number"&&typeof t.y=="number"&&typeof t.z=="number"?C(t,B.map(o=>({name:o,codec:x}))):h(`Struct ${e.type??"value"} cannot be serialized.`)}function Y(e,t){let n=[];for(let r of e){let o=p(t,r);if(!o.ok)return o;n.push(o.value)}return l(n)}function C(e,t){let n=[];for(let r of t){if(!(r.name in e))return h(`Struct is missing ${r.name}.`);let o=p(r.codec,e[r.name]);if(!o.ok)return o;n.push(o.value)}return l(n)}function Se(e){let t=[];for(let s of B){if(!(s in e))return h(`AxisXYZ is missing ${s}.`);let i=p(x,e[s]);if(!i.ok)return i;t.push(i.value)}let[n,r,o]=t;return w(n,r)&&w(r,o)?l(n):w(n,r)?l([n,o]):l([n,r,o])}function ke(e){let t=Z(e,we);if(!t.ok)return t;let[n,r,o,s]=t.parts;return w(n,r)&&w(o,s)&&w(n,o)?l(n):w(n,r)&&w(o,s)?l([n,o]):l([n,r,o,s])}function $e(e){let t=Object.keys(e).filter(o=>!U.includes(o)),n=U.filter(o=>!(o in e));if(t.length>0||n.length>0)return Ae(e);let r=Z(e,U);return r.ok?l(r.parts):r}function Ae(e){let t=[];for(let[n,r]of Object.entries(e)){let o=p(x,r);if(!o.ok)return o;t.push([xe[n]??n,o.value])}return l(t)}function Z(e,t){let n=[];for(let r of t){if(!(r in e))return h(`Face map is missing ${r}.`);let o=p(x,e[r]);if(!o.ok)return o;n.push(o.value)}return{ok:!0,parts:n}}function Ce(e,t){if(!("face"in t))return h("WallGap is missing face.");let n=p(e,t.face);if(!n.ok)return n;let r=t.len??t.length,o=t.pos??t.position,s=r==="full"||r==="Full"||r===void 0;if(s&&(o===void 0||o===0))return l([n.value]);let i=o===void 0?l(0):p(x,o);if(!i.ok)return i;if(s)return l([n.value,i.value]);let c=p(x,r);return c.ok?l([n.value,i.value,c.value]):c}function w(e,t){return v(e)===v(t)}function l(e){return{ok:!0,value:e}}function h(e){return{ok:!1,message:e}}function Oe(e){return typeof e=="object"&&e!==null&&!Array.isArray(e)}function j(e,t,n={}){let r={},o=[],s=[];if(n.configProfile!==void 0){let i=n.configProfile;if(!e.config)s.push({source:"config",property:"configProfile",message:`configProfile: ${e.block} uses no ConfigSet.`});else if(e.config.profiles.some(c=>c.id===i))r[e.config.variable]=i;else{let c=e.config.profiles.map(u=>u.id).join(", ");s.push({source:"config",property:"configProfile",message:`configProfile: ${e.config.configSet} has no profile ${i}. Expected one of: ${c}.`})}}for(let[i,c]of Object.entries(t)){let u=e.properties.find(g=>g.name===i);if(!u){o.push({property:i,status:"unknown",reason:`${e.block} has no property ${i}.`});continue}if(u.status!=="bound"||!u.binding){o.push({property:i,status:u.status==="bound"?"unsupported":u.status,reason:u.reason??"The property has no binding."});continue}if(c===void 0){s.push({source:"property",property:i,message:`${i}: no value.`});continue}let m=H(u.binding,c);if(!m.ok){s.push({source:"property",property:i,message:`${i}: ${m.message}`});continue}for(let g of m.assignments)r[g.variable]=g.value}return{defines:r,ignored:o,errors:s}}function H(e,t){switch(e.kind){case"direct":return Re(e,t);case"typeSplit":return Te(e,t);case"axisVector":return Fe(e,t);case"axisComponents":return Ne(e,t);case"sentinelToggle":return Ie(e,t)}}function Re(e,t){let n=p(e.codec,t);return n.ok?E([{variable:e.variable,value:n.value}]):e.codec.kind==="union"?y(`${Pe(t)} fits none of ${A(e.codec)}.`):n}function Te(e,t){if(!z(t))return y(`Expected an object with ${e.fields.map(r=>r.field).join(", ")}.`);let n=[];for(let r of e.fields){if(!(r.field in t)||!r.codec)return y(`Struct is missing ${r.field}.`);let o=p(r.codec,t[r.field]);if(!o.ok)return y(`${r.field}: ${o.message}`);n.push({variable:r.variable,value:o.value})}return E(n)}function Fe(e,t){if(typeof t=="number")return E([{variable:e.variable,value:e.axes.map(()=>t)}]);if(z(t)){let n=[];for(let r of e.axes){let o=t[r];if(typeof o!="number")return y(`Axis ${r} must be a number.`);n.push(o)}return E([{variable:e.variable,value:n}])}return y(`Expected a number or {${e.axes.join(", ")}} of numbers.`)}function Ne(e,t){let n=s=>{if(e.element==="boolean")return typeof s=="boolean"?s:void 0;if(typeof s=="string")return e.options?.find(i=>i.id===s||i.token===s)?.token},r=e.element==="boolean"?"a boolean":`one of ${(e.options??[]).map(s=>s.id).join(", ")}`;if(!z(t)){let s=n(t);return s===void 0?y(`Expected ${r}, or one per axis.`):E(e.fields.map(i=>({variable:i.variable,value:s})))}let o=[];for(let s of e.fields){let i=n(t[s.field]);if(i===void 0)return y(`Axis ${s.field} must be ${r}.`);o.push({variable:s.variable,value:i})}return E(o)}function Ie(e,t){let n=p(e.sentinel,t),r=n.ok&&v(n.value)===v(e.sentinelValue),o=typeof t===e.valueKind&&!r;if(!r&&!o)return y(`Expected ${A(e.sentinel)} or a ${e.valueKind}.`);let s=e.checkboxSelects==="sentinel"?r:!r,i=e.inactiveDefault;if(o){let c=p(e.value,t);if(!c.ok)return c;i=c.value}return E([{variable:e.checkbox,value:s},{variable:e.variable,value:i}])}function Pe(e){try{return JSON.stringify(e)??String(e)}catch{return String(e)}}function E(e){return{ok:!0,assignments:e}}function y(e){return{ok:!1,message:e}}function z(e){return typeof e=="object"&&e!==null&&!Array.isArray(e)}var Q="/.scad-react",X=`${Q}/output.off`,J=`${Q}/presets.json`;function q(e,t){let n=O(e.mainPath??"/main.scad"),r=[];for(let s of e.files??[]){let i=O(s.path);i!==n&&r.push({path:i,content:s.content})}r.push({path:n,content:e.source});let o=[n,"-o",X,"--export-format=off",`--backend=${t.backend}`];if(e.presetName!==void 0){if(e.presetFile===void 0)throw new d(`Parameter set "${e.presetName}" requested without a preset file.`);let s=Ue(e.presetFile);if(!Object.prototype.hasOwnProperty.call(s.parameterSets,e.presetName)){let i=Object.keys(s.parameterSets).map(c=>`"${c}"`).join(", ")||"none";throw new d(`Parameter set "${e.presetName}" not found in preset file (available: ${i}).`)}r.push({path:J,content:JSON.stringify(s)}),o.push("-p",J,"-P",e.presetName)}e.preview&&o.push("-D","$preview=true");for(let[s,i]of Object.entries(e.defines??{})){if(!/^\$?[A-Za-z_][A-Za-z0-9_]*$/.test(s))throw new d(`Invalid variable name "${s}" in defines.`);o.push("-D",`${s}=${ee(i)}`)}return o.push(...t.extraArgs),{files:r,args:o,outputPath:X}}function Ue(e){let t=e;if(typeof e=="string")try{t=JSON.parse(e)}catch(r){throw new d(`Preset file is not valid JSON: ${r.message}`)}let n=t?.parameterSets;if(typeof n!="object"||n===null)throw new d('Preset file has no "parameterSets" object.');return t}function ee(e){if(e===null)return"undef";if(typeof e=="boolean")return e?"true":"false";if(typeof e=="number"){if(!Number.isFinite(e))throw new d(`Cannot pass non-finite number ${e} to OpenSCAD.`);return String(e)}return typeof e=="string"?JSON.stringify(e):`[${e.map(ee).join(", ")}]`}function O(e){let t=[];for(let n of e.replace(/\\/g,"/").split("/"))n===""||n==="."||(n===".."?t.pop():t.push(n));if(t.length===0)throw new d(`Invalid file path "${e}".`);return`/${t.join("/")}`}var Me=[["ERROR:","error"],["WARNING:","warning"],["DEPRECATED:","warning"],["TRACE:","info"]],je="Current top level object is not a 3D object.",ze="Current top level object is empty.";function De(e){let t=[];for(let{text:n}of e){let r=n.trim();if(r===je){t.push({severity:"error",message:"The top-level object is not 3D. Only 3D models can be displayed."});continue}if(r===ze){t.push({severity:"error",message:"The model is empty."});continue}let o=Me.find(([s])=>r.startsWith(s));o&&t.push({severity:o[1],...Le(r.slice(o[0].length).trim())})}return t}function Le(e){let t=/^(.*?),?\s*in file "?([^",]+?)"?,\s*line (\d+)\.?(?::\s*(.*))?$/.exec(e);if(!t)return{message:e};let[,n,r,o,s]=t;return{message:[n.trim(),s?.trim()].filter(Boolean).join(": ")||e,file:r,line:Number(o)}}function te(e){let t=De(e.log);e.failure&&t.push({severity:"error",message:e.failure}),t.some(K)||(e.exitCode!==0&&e.exitCode!==null?t.push({severity:"error",message:`OpenSCAD exited with code ${e.exitCode}.`}):e.model?e.model.positions.length===0&&t.push({severity:"error",message:"The model is empty."}):t.push({severity:"error",message:"OpenSCAD produced no geometry."}));let n=t.filter(K);if(n.length>0||!e.model)throw new d(_e(n),t,e.log);return{model:e.model,diagnostics:t,log:e.log,elapsedMs:e.elapsedMs}}function K(e){return e.severity==="error"}function _e(e){let[t]=e,n=t.file?`${t.file}${t.line?`:${t.line}`:""}: `:"",r=e.length>1?` (and ${e.length-1} more)`:"";return`${n}${t.message}${r}`}var We=new Map,Ve=new Map;async function Ge(e,t){let[n,r]=await Promise.all([ne(We,re(e),Be),ne(Ve,re(t),Ye)]);return{script:n,wasmModule:r}}function ne(e,t,n){let r=e.get(t);return r||(r=n(t),e.set(t,r),r.catch(()=>e.delete(t))),r}function re(e){return new URL(e,globalThis.document?.baseURI??globalThis.location?.href).href}async function se(e){let t=await fetch(e);if(!t.ok)throw new Error(`Failed to load ${e}: HTTP ${t.status}`);return t}async function Be(e){return(await se(e)).text()}async function Ye(e){let t=await se(e);return typeof WebAssembly.compileStreaming=="function"&&t.headers.get("Content-Type")?.startsWith("application/wasm")?WebAssembly.compileStreaming(t):WebAssembly.compile(await t.arrayBuffer())}var ie=`class MeshBuilder {
  constructor(expectedTriangles, defaultColor) {
    this.defaultColor = defaultColor;
    const capacity = Math.max(expectedTriangles, 16) * 9;
    this.positions = new Float32Array(capacity);
    this.normals = new Float32Array(capacity);
  }
  positions;
  normals;
  colors = null;
  count = 0;
  addTriangle(ax, ay, az, bx, by, bz, cx, cy, cz, color) {
    this.ensureCapacity();
    const o = this.count * 9;
    const p = this.positions;
    p[o] = ax;
    p[o + 1] = ay;
    p[o + 2] = az;
    p[o + 3] = bx;
    p[o + 4] = by;
    p[o + 5] = bz;
    p[o + 6] = cx;
    p[o + 7] = cy;
    p[o + 8] = cz;
    const ux = bx - ax, uy = by - ay, uz = bz - az;
    const vx = cx - ax, vy = cy - ay, vz = cz - az;
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz);
    if (len > 0) {
      nx /= len;
      ny /= len;
      nz /= len;
    }
    const n = this.normals;
    n[o] = n[o + 3] = n[o + 6] = nx;
    n[o + 1] = n[o + 4] = n[o + 7] = ny;
    n[o + 2] = n[o + 5] = n[o + 8] = nz;
    if (color && !this.colors) this.colors = this.createColors();
    if (this.colors) this.writeColor(this.count, color ?? this.defaultColor);
    this.count++;
  }
  build() {
    const length = this.count * 9;
    return {
      positions: this.positions.slice(0, length),
      normals: this.normals.slice(0, length),
      colors: this.colors ? this.colors.slice(0, this.count * 12) : void 0
    };
  }
  createColors() {
    const colors = new Float32Array(this.positions.length / 9 * 12);
    for (let i2 = 0; i2 < this.count; i2++) this.writeColorInto(colors, i2, this.defaultColor);
    return colors;
  }
  writeColor(triangle, color) {
    this.writeColorInto(this.colors, triangle, color);
  }
  writeColorInto(target, triangle, [r, g, b, a]) {
    const o = triangle * 12;
    for (let v = 0; v < 12; v += 4) {
      target[o + v] = r;
      target[o + v + 1] = g;
      target[o + v + 2] = b;
      target[o + v + 3] = a;
    }
  }
  ensureCapacity() {
    if ((this.count + 1) * 9 <= this.positions.length) return;
    const grow = (array) => {
      const next = new Float32Array(array.length * 2);
      next.set(array);
      return next;
    };
    this.positions = grow(this.positions);
    this.normals = grow(this.normals);
    if (this.colors) this.colors = grow(this.colors);
  }
}
const DEFAULT_MESH_COLOR = [249 / 255, 215 / 255, 44 / 255, 1];
function parseOff(text, options = {}) {
  const lines = text.split("\\n");
  let lineIndex = 0;
  const nextTokens = () => {
    while (lineIndex < lines.length) {
      let line = lines[lineIndex++];
      const comment = line.indexOf("#");
      if (comment >= 0) line = line.slice(0, comment);
      line = line.trim();
      if (line) return line.split(/\\s+/);
    }
    throw new Error("Invalid OFF data: unexpected end of file");
  };
  let tokens = nextTokens();
  if (tokens[0] !== "OFF") throw new Error("Invalid OFF data: missing OFF header");
  tokens = tokens.length > 1 ? tokens.slice(1) : nextTokens();
  const vertexCount = Number(tokens[0]);
  const faceCount = Number(tokens[1]);
  if (!Number.isInteger(vertexCount) || !Number.isInteger(faceCount) || vertexCount < 0 || faceCount < 0) {
    throw new Error("Invalid OFF data: bad vertex or face count");
  }
  const vertices = new Float64Array(vertexCount * 3);
  for (let i2 = 0; i2 < vertexCount; i2++) {
    const t2 = nextTokens();
    vertices[i2 * 3] = Number(t2[0]);
    vertices[i2 * 3 + 1] = Number(t2[1]);
    vertices[i2 * 3 + 2] = Number(t2[2]);
  }
  const builder = new MeshBuilder(faceCount, options.defaultColor ?? DEFAULT_MESH_COLOR);
  for (let f = 0; f < faceCount; f++) {
    const t2 = nextTokens();
    const n = Number(t2[0]);
    if (!Number.isInteger(n) || n < 3 || t2.length < n + 1) {
      throw new Error(\`Invalid OFF data: bad face \${f}\`);
    }
    const color = parseColor(t2, n + 1);
    const a = vertexOffset(t2[1], vertexCount);
    for (let k = 2; k < n; k++) {
      const b = vertexOffset(t2[k], vertexCount);
      const c2 = vertexOffset(t2[k + 1], vertexCount);
      builder.addTriangle(
        vertices[a],
        vertices[a + 1],
        vertices[a + 2],
        vertices[b],
        vertices[b + 1],
        vertices[b + 2],
        vertices[c2],
        vertices[c2 + 1],
        vertices[c2 + 2],
        color
      );
    }
  }
  return builder.build();
}
function vertexOffset(token, vertexCount) {
  const index = Number(token);
  if (!Number.isInteger(index) || index < 0 || index >= vertexCount) {
    throw new Error(\`Invalid OFF data: vertex index \${token} out of range\`);
  }
  return index * 3;
}
function parseColor(tokens, start) {
  const count = tokens.length - start;
  if (count < 3) return void 0;
  const values = tokens.slice(start, start + 4).map(Number);
  const isInteger = tokens.slice(start, start + 4).every((token) => !token.includes("."));
  const scale = isInteger ? 1 / 255 : 1;
  return [values[0] * scale, values[1] * scale, values[2] * scale, count >= 4 ? values[3] * scale : 1];
}
const IGNORED_LINES = /^Could not initialize localization/;
async function runOpenScad(factory, wasmModule, baseFiles, invocation) {
  const log = [];
  const capture = (stream) => (text) => {
    if (!IGNORED_LINES.test(text)) log.push({ stream, text });
  };
  let instance;
  try {
    instance = await factory({
      noInitialRun: true,
      print: capture("stdout"),
      printErr: capture("stderr"),
      locateFile: (path) => path,
      instantiateWasm(imports, receive) {
        WebAssembly.instantiate(wasmModule, imports).then((wasmInstance) => receive(wasmInstance, wasmModule));
        return {};
      }
    });
  } catch (error) {
    return { exitCode: null, log, output: null, failure: \`Failed to start OpenSCAD: \${describe(error)}\` };
  }
  try {
    for (const file of [...baseFiles, ...invocation.files]) writeFile(instance, file);
    instance.FS.mkdirTree(parentDirectory(invocation.outputPath));
    instance.FS.chdir("/");
  } catch (error) {
    return { exitCode: null, log, output: null, failure: \`Failed to write input files: \${describe(error)}\` };
  }
  let exitCode;
  try {
    exitCode = instance.callMain(invocation.args);
  } catch (error) {
    return { exitCode: null, log, output: null, failure: \`OpenSCAD terminated abnormally: \${describe(error)}\` };
  }
  const output = exitCode === 0 && instance.FS.analyzePath(invocation.outputPath).exists ? instance.FS.readFile(invocation.outputPath, { encoding: "utf8" }) : null;
  return { exitCode, log, output };
}
function writeFile(instance, file) {
  const directory = parentDirectory(file.path);
  if (directory) instance.FS.mkdirTree(directory);
  instance.FS.writeFile(file.path, file.content);
}
function parentDirectory(path) {
  return path.slice(0, path.lastIndexOf("/"));
}
function describe(error) {
  return error instanceof Error ? error.message : String(error);
}
const self = globalThis;
let runtime = null;
self.onmessage = async (event) => {
  const message = event.data;
  if (message.type === "init") {
    runtime = loadFactory(message.script).then((factory) => ({
      factory,
      wasmModule: message.wasmModule,
      baseFiles: message.baseFiles
    }));
    return;
  }
  const started = performance.now();
  const reply = (result) => {
    const response = { type: "result", id: message.id, elapsedMs: performance.now() - started, ...result };
    self.postMessage(response, result.model ? transferablesOf(result.model) : []);
  };
  try {
    if (!runtime) throw new Error("Worker used before initialization");
    const { factory, wasmModule, baseFiles } = await runtime;
    const outcome = await runOpenScad(factory, wasmModule, baseFiles, message.invocation);
    let model = null;
    let failure = outcome.failure;
    if (outcome.output !== null) {
      try {
        model = parseOff(outcome.output);
      } catch (error) {
        failure = \`Could not read OpenSCAD output: \${error.message}\`;
      }
    }
    reply({ exitCode: outcome.exitCode, log: outcome.log, model, failure });
  } catch (error) {
    reply({ exitCode: null, log: [], model: null, failure: error instanceof Error ? error.message : String(error) });
  }
};
async function loadFactory(script) {
  const url = URL.createObjectURL(new Blob([script], { type: "text/javascript" }));
  try {
    const module = await import(
      /* @vite-ignore */
      url
    );
    if (typeof module.default !== "function") throw new Error("The OpenSCAD script has no default export");
    return module.default;
  } finally {
    URL.revokeObjectURL(url);
  }
}
function transferablesOf(model) {
  return [model.positions, model.normals, model.colors, model.indices].filter((array) => array !== void 0).map((array) => array.buffer);
}
//# sourceMappingURL=worker-C6OlOkrw.js.map
`,oe=typeof self<"u"&&self.Blob&&new Blob(["URL.revokeObjectURL(import.meta.url);",ie],{type:"text/javascript;charset=utf-8"});function Ze(e){let t;try{if(t=oe&&(self.URL||self.webkitURL).createObjectURL(oe),!t)throw"";let n=new Worker(t,{type:"module",name:e?.name});return n.addEventListener("error",()=>{(self.URL||self.webkitURL).revokeObjectURL(t)}),n}catch{return new Worker("data:text/javascript;charset=utf-8,"+encodeURIComponent(ie),{type:"module",name:e?.name})}}function ae(e){if(!e?.scriptUrl||!e?.wasmUrl)throw new TypeError("createOpenScadWasmRenderer requires scriptUrl and wasmUrl");let t={backend:e.backend??"manifold",extraArgs:e.extraArgs??[]},n=(e.baseFiles??[]).map(a=>({path:O(a.path),content:a.content})),r=null,o=!1,s=1,i=null,c=[],u=a=>r.postMessage(a);function m(){r?.terminate(),r=null}function g(a){a.detach(),i===a&&(i=null)}async function b(){if(i||o)return;let a=c.shift();if(!a)return;i=a;let f;try{f=await Ge(e.scriptUrl,e.wasmUrl)}catch(S){if(i!==a)return;g(a),a.reject(new d(`Failed to load the OpenSCAD runtime: ${S.message}`)),b();return}i===a&&(r||(r=new Ze,r.onmessage=le,r.onerror=ue,u({type:"init",script:f.script,wasmModule:f.wasmModule,baseFiles:n})),a.sentToWorker=!0,u({type:"run",id:a.id,invocation:a.invocation}))}function le(a){let f=i;!f||a.data.id!==f.id||(g(f),He(f,a.data),b())}function ue(a){a.preventDefault();let f=i;m(),f&&(g(f),f.reject(new d(`The OpenSCAD worker failed: ${a.message||"unknown error"}`))),b()}function fe(a){let f=c.indexOf(a);if(f>=0)c.splice(f,1);else if(i===a)a.sentToWorker&&m();else return;g(a),a.reject(k()),b()}return{render(a,f={}){let{signal:S}=f;if(o||S?.aborted)return Promise.reject(k());let D;try{D=q(a,t)}catch(R){return Promise.reject(R)}return new Promise((R,de)=>{let L=()=>fe(_),_={id:s++,invocation:D,sentToWorker:!1,resolve:R,reject:de,detach:()=>S?.removeEventListener("abort",L)};S?.addEventListener("abort",L,{once:!0}),c.push(_),b()})},dispose(){if(o)return;o=!0,m();let a=i?[i,...c]:[...c];i=null,c.length=0;for(let f of a)f.detach(),f.reject(k())}}}function He(e,t){let n;try{n=te(t)}catch(r){e.reject(r);return}e.resolve(n)}function Xe(e){return e.map(({path:t,content:n})=>{if(typeof n=="string"||n instanceof Uint8Array)return{path:t,content:n};if(n instanceof ArrayBuffer)return{path:t,content:new Uint8Array(n)};if(ArrayBuffer.isView(n))return{path:t,content:new Uint8Array(n.buffer,n.byteOffset,n.byteLength)};throw new Error(`Unsupported content of ${t}.`)})}function ce(e,t=ae){let n;return{async render(r,o={}){let{collected:s,presetFile:i}=r.payload;n??=t({scriptUrl:new URL(V,e).href,wasmUrl:new URL(G,e).href});let c={mainPath:s.mainPath,source:s.source,files:Xe(s.files)};i!==void 0&&(c.presetFile=i),r.presetName!==void 0&&(c.presetName=r.presetName),r.parameters!==void 0&&(c.defines=r.parameters);try{let u=await n.render(c,o.signal?{signal:o.signal}:{});return{model:u.model,diagnostics:F(u.diagnostics,s),elapsedMs:u.elapsedMs}}catch(u){if(P(u))throw u;let m=T(u);throw new $(m.message,F(m.diagnostics,s))}},encodeParameters(r,o,s={}){let i=r.bindingPlan;if(!i)return{parameters:void 0,errors:[]};let{defines:c,errors:u}=j(i,o,s.configProfile!==void 0?{configProfile:s.configProfile}:{});return{parameters:Object.keys(c).length>0?c:void 0,errors:u.map(({source:m,property:g,message:b})=>({source:m,property:g,message:b}))}},dispose(){n?.dispose(),n=void 0}}}I(W,({baseUrl:e})=>ce(e));})();
