"use strict";(()=>{var R="machineblocksGeometryEngines";function N(e,t){let n=globalThis[R];if(typeof n?.register!="function")throw new Error(`The geometry engine ${e} must be loaded by a host page that defines ${R}.`);n.register(e,t)}var k=class extends Error{diagnostics;constructor(t,n=[]){super(t),this.diagnostics=n,this.name="GeometryEngineError"}};function I(e){return e?.name==="AbortError"}var B="openscad-wasm",G="runtime/openscad.js",Y="runtime/openscad.wasm";var P="fonts/fonts.conf",H="/fonts";var Z=["fonts/LiberationSans-Regular.ttf","fonts/LiberationSans-Bold.ttf","fonts/LiberationSans-Italic.ttf","fonts/LiberationSans-BoldItalic.ttf"];function we(e){return`"${e.replace(/\\/g,"\\\\").replace(/"/g,'\\"')}"`}function v(e){return e===null?"undef":Array.isArray(e)?`[${e.map(t=>v(t)).join(", ")}]`:typeof e=="string"?we(e):String(e)}var b={kind:"scalar"},xe=/^-?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?$/,X=["x","y","z"],be=["xNeg","xPos","yNeg","yPos"],U=["xNeg","xPos","yNeg","yPos","zNeg","zPos"],ve={xNeg:"x-",xPos:"x+",yNeg:"y-",yPos:"y+",zNeg:"z-",zPos:"z+"};function h(e,t){if(e.kind==="union"){let n={ok:!1,message:"Value matches no alternative of the union."};for(let r of e.alternatives){let o=h(r,t);if(o.ok)return o;n=o}return n}return e.kind==="list"?Array.isArray(t)?K(t,e.element):g("A list value must be an array."):e.kind==="recursive"?g(`${e.type} contains itself and cannot be written.`):Se(e,t)}function $(e){return e.kind==="union"?e.alternatives.map(t=>$(t)).join(" | "):e.kind==="list"?`list of ${$(e.element)}`:e.kind==="recursive"?M(e.type):e.enum?`${M(e.type??"enum")} (${e.enum.map(t=>t.id).join(", ")})`:e.type?M(e.type):"any value"}function M(e){let t=e.split("."),n=t[t.length-1]??e,r=t[t.length-2]??"";return/^[A-Z]/.test(r)?`${r}.${n}`:n}function Se(e,t){let n=t==="true"||t===!0?!0:t==="false"||t===!1?!1:void 0;return n!==void 0&&e.pinned!==void 0?n===e.pinned?l(n):g(`${e.type??"Constant"} only accepts ${String(e.pinned)}.`):n!==void 0&&e.boolean?l(n):typeof t=="boolean"||typeof t=="number"?l(t):typeof t=="string"?Ee(e,t):Array.isArray(t)?K(t,b):Te(t)?ke(e,t):g("Value cannot be serialized.")}function Ee(e,t){if(e.auto)return t==="Auto"||t==="auto"?l("auto"):g(`Auto does not accept ${t}.`);if(e.enum){let n=e.enum.find(r=>r.id===t);if(!n){let r=e.enum.map(o=>o.id).join(", ");return g(`Unknown enum member ${t} on ${e.type??"enum"}. Expected one of: ${r}.`)}return l(n.token)}return e.color?l(t):e.number?xe.test(t.trim())?l(Number(t)):g(`${t} is not a number.`):l(t)}function ke(e,t){let n=e.shape;if(n?.kind==="wallGap")return Ce(n.face,t);if(n?.kind==="selectiveGrid")return F(t,n.fields);if(n?.kind==="faceMapXY")return Ae(t);if(n?.kind==="faceMapXYZ")return Fe(t);if(n?.kind==="axisXYZ")return $e(t);if(n?.kind==="vector")return F(t,n.vectorFields.map(o=>({name:o,codec:b})));if(e.color&&typeof t.hex=="string")return l(t.hex);let r=e.fields;if(r&&r.length>0){let o=Math.max(0,...r.map((i,s)=>i.name in t?s:-1));return F(t,r.slice(0,o+1))}return typeof t.x=="number"&&typeof t.y=="number"&&typeof t.z=="number"?F(t,X.map(o=>({name:o,codec:b}))):g(`Struct ${e.type??"value"} cannot be serialized.`)}function K(e,t){let n=[];for(let r of e){let o=h(t,r);if(!o.ok)return o;n.push(o.value)}return l(n)}function F(e,t){let n=[];for(let r of t){if(!(r.name in e))return g(`Struct is missing ${r.name}.`);let o=h(r.codec,e[r.name]);if(!o.ok)return o;n.push(o.value)}return l(n)}function $e(e){let t=[];for(let i of X){if(!(i in e))return g(`AxisXYZ is missing ${i}.`);let s=h(b,e[i]);if(!s.ok)return s;t.push(s.value)}let[n,r,o]=t;return x(n,r)&&x(r,o)?l(n):x(n,r)?l([n,o]):l([n,r,o])}function Ae(e){let t=J(e,be);if(!t.ok)return t;let[n,r,o,i]=t.parts;return x(n,r)&&x(o,i)&&x(n,o)?l(n):x(n,r)&&x(o,i)?l([n,o]):l([n,r,o,i])}function Fe(e){let t=Object.keys(e).filter(o=>!U.includes(o)),n=U.filter(o=>!(o in e));if(t.length>0||n.length>0)return Oe(e);let r=J(e,U);return r.ok?l(r.parts):r}function Oe(e){let t=[];for(let[n,r]of Object.entries(e)){let o=h(b,r);if(!o.ok)return o;t.push([ve[n]??n,o.value])}return l(t)}function J(e,t){let n=[];for(let r of t){if(!(r in e))return g(`Face map is missing ${r}.`);let o=h(b,e[r]);if(!o.ok)return o;n.push(o.value)}return{ok:!0,parts:n}}function Ce(e,t){if(!("face"in t))return g("WallGap is missing face.");let n=h(e,t.face);if(!n.ok)return n;let r=t.len??t.length,o=t.pos??t.position,i=r==="full"||r==="Full"||r===void 0;if(i&&(o===void 0||o===0))return l([n.value]);let s=o===void 0?l(0):h(b,o);if(!s.ok)return s;if(i)return l([n.value,s.value]);let a=h(b,r);return a.ok?l([n.value,s.value,a.value]):a}function x(e,t){return v(e)===v(t)}function l(e){return{ok:!0,value:e}}function g(e){return{ok:!1,message:e}}function Te(e){return typeof e=="object"&&e!==null&&!Array.isArray(e)}function L(e,t,n={}){let r={},o=[],i=[];if(n.configProfile!==void 0){let s=n.configProfile;if(!e.config)i.push({source:"config",property:"configProfile",message:`configProfile: ${e.block} uses no ConfigSet.`});else if(e.config.profiles.some(a=>a.id===s))r[e.config.variable]=s;else{let a=e.config.profiles.map(d=>d.id).join(", ");i.push({source:"config",property:"configProfile",message:`configProfile: ${e.config.configSet} has no profile ${s}. Expected one of: ${a}.`})}}for(let[s,a]of Object.entries(t)){let d=e.properties.find(u=>u.name===s);if(!d){o.push({property:s,status:"unknown",reason:`${e.block} has no property ${s}.`});continue}if(d.status!=="bound"||!d.binding){o.push({property:s,status:d.status==="bound"?"unsupported":d.status,reason:d.reason??"The property has no binding."});continue}if(a===void 0){i.push({source:"property",property:s,message:`${s}: no value.`});continue}let m=Q(d.binding,a);if(!m.ok){i.push({source:"property",property:s,message:`${s}: ${m.message}`});continue}for(let u of m.assignments)r[u.variable]=u.value}return{defines:r,ignored:o,errors:i}}function Q(e,t){switch(e.kind){case"direct":return Re(e,t);case"typeSplit":return Ne(e,t);case"axisVector":return Ie(e,t);case"axisComponents":return Pe(e,t);case"sentinelToggle":return Ue(e,t)}}function Re(e,t){let n=h(e.codec,t);return n.ok?S([{variable:e.variable,value:n.value}]):e.codec.kind==="union"?w(`${Me(t)} fits none of ${$(e.codec)}.`):n}function Ne(e,t){if(!j(t))return w(`Expected an object with ${e.fields.map(r=>r.field).join(", ")}.`);let n=[];for(let r of e.fields){if(!(r.field in t)||!r.codec)return w(`Struct is missing ${r.field}.`);let o=h(r.codec,t[r.field]);if(!o.ok)return w(`${r.field}: ${o.message}`);n.push({variable:r.variable,value:o.value})}return S(n)}function Ie(e,t){if(typeof t=="number")return S([{variable:e.variable,value:e.axes.map(()=>t)}]);if(j(t)){let n=[];for(let r of e.axes){let o=t[r];if(typeof o!="number")return w(`Axis ${r} must be a number.`);n.push(o)}return S([{variable:e.variable,value:n}])}return w(`Expected a number or {${e.axes.join(", ")}} of numbers.`)}function Pe(e,t){let n=i=>{if(e.element==="boolean")return typeof i=="boolean"?i:void 0;if(typeof i=="string")return e.options?.find(s=>s.id===i||s.token===i)?.token},r=e.element==="boolean"?"a boolean":`one of ${(e.options??[]).map(i=>i.id).join(", ")}`;if(!j(t)){let i=n(t);return i===void 0?w(`Expected ${r}, or one per axis.`):S(e.fields.map(s=>({variable:s.variable,value:i})))}let o=[];for(let i of e.fields){let s=n(t[i.field]);if(s===void 0)return w(`Axis ${i.field} must be ${r}.`);o.push({variable:i.variable,value:s})}return S(o)}function Ue(e,t){let n=h(e.sentinel,t),r=n.ok&&v(n.value)===v(e.sentinelValue),o=typeof t===e.valueKind&&!r;if(!r&&!o)return w(`Expected ${$(e.sentinel)} or a ${e.valueKind}.`);let i=e.checkboxSelects==="sentinel"?r:!r,s=e.inactiveDefault;if(o){let a=h(e.value,t);if(!a.ok)return a;s=a.value}return S([{variable:e.checkbox,value:i},{variable:e.variable,value:s}])}function Me(e){try{return JSON.stringify(e)??String(e)}catch{return String(e)}}function S(e){return{ok:!0,assignments:e}}function w(e){return{ok:!1,message:e}}function j(e){return typeof e=="object"&&e!==null&&!Array.isArray(e)}var p=class extends Error{diagnostics;log;constructor(t,n=[],r=[]){super(t),this.name="ScadRenderError",this.diagnostics=n.length>0?n:[{severity:"error",message:t}],this.log=r}};function A(){return new DOMException("The render was aborted.","AbortError")}function D(e){return e instanceof p?e:new p(e instanceof Error?e.message:String(e))}var xt=[249/255,215/255,44/255,1];function Le(e){let t=[];for(let n of e.replace(/\\/g,"/").split("/"))n===""||n==="."||(n===".."?t.pop():t.push(n));return t}function je(e){return`/${Le(e).join("/")}`}var bt=64*1024*1024;function De(e,t){let n=je(t);return Object.prototype.hasOwnProperty.call(e.realPaths,n)?e.realPaths[n]:void 0}function z(e,t){return e.map(n=>{let r=n.file===void 0?void 0:De(t,n.file);return r===void 0?{...n}:{...n,file:r}})}var ne="/.scad-react",q=`${ne}/output.off`,ee=`${ne}/presets.json`;function re(e,t){let n=O(e.mainPath??"/main.scad"),r=[];for(let i of e.files??[]){let s=O(i.path);s!==n&&r.push({path:s,content:i.content})}r.push({path:n,content:e.source});let o=[n,"-o",q,"--export-format=off",`--backend=${t.backend}`];if(e.presetName!==void 0){if(e.presetFile===void 0)throw new p(`Parameter set "${e.presetName}" requested without a preset file.`);let i=ze(e.presetFile);if(!Object.prototype.hasOwnProperty.call(i.parameterSets,e.presetName)){let s=Object.keys(i.parameterSets).map(a=>`"${a}"`).join(", ")||"none";throw new p(`Parameter set "${e.presetName}" not found in preset file (available: ${s}).`)}r.push({path:ee,content:JSON.stringify(i)}),o.push("-p",ee,"-P",e.presetName)}e.preview&&o.push("-D","$preview=true");for(let[i,s]of Object.entries(e.defines??{})){if(!/^\$?[A-Za-z_][A-Za-z0-9_]*$/.test(i))throw new p(`Invalid variable name "${i}" in defines.`);o.push("-D",`${i}=${oe(s)}`)}return o.push(...t.extraArgs),{files:r,args:o,outputPath:q}}function ze(e){let t=e;if(typeof e=="string")try{t=JSON.parse(e)}catch(r){throw new p(`Preset file is not valid JSON: ${r.message}`)}let n=t?.parameterSets;if(typeof n!="object"||n===null)throw new p('Preset file has no "parameterSets" object.');return t}function oe(e){if(e===null)return"undef";if(typeof e=="boolean")return e?"true":"false";if(typeof e=="number"){if(!Number.isFinite(e))throw new p(`Cannot pass non-finite number ${e} to OpenSCAD.`);return String(e)}return typeof e=="string"?JSON.stringify(e):`[${e.map(oe).join(", ")}]`}function O(e){let t=[];for(let n of e.replace(/\\/g,"/").split("/"))n===""||n==="."||(n===".."?t.pop():t.push(n));if(t.length===0)throw new p(`Invalid file path "${e}".`);return`/${t.join("/")}`}var _e=[["ERROR:","error"],["WARNING:","warning"],["DEPRECATED:","warning"],["TRACE:","info"]],We="Current top level object is not a 3D object.",Ve="Current top level object is empty.";function Be(e){let t=[];for(let{text:n}of e){let r=n.trim();if(r===We){t.push({severity:"error",message:"The top-level object is not 3D. Only 3D models can be displayed."});continue}if(r===Ve){t.push({severity:"error",message:"The model is empty."});continue}let o=_e.find(([i])=>r.startsWith(i));o&&t.push({severity:o[1],...Ge(r.slice(o[0].length).trim())})}return t}function Ge(e){let t=/^(.*?),?\s*in file "?([^",]+?)"?,\s*line (\d+)\.?(?::\s*(.*))?$/.exec(e);if(!t)return{message:e};let[,n,r,o,i]=t;return{message:[n.trim(),i?.trim()].filter(Boolean).join(": ")||e,file:r,line:Number(o)}}function se(e){let t=Be(e.log);e.failure&&t.push({severity:"error",message:e.failure}),t.some(te)||(e.exitCode!==0&&e.exitCode!==null?t.push({severity:"error",message:`OpenSCAD exited with code ${e.exitCode}.`}):e.model?e.model.positions.length===0&&t.push({severity:"error",message:"The model is empty."}):t.push({severity:"error",message:"OpenSCAD produced no geometry."}));let n=t.filter(te);if(n.length>0||!e.model)throw new p(Ye(n),t,e.log);return{model:e.model,diagnostics:t,log:e.log,elapsedMs:e.elapsedMs}}function te(e){return e.severity==="error"}function Ye(e){let[t]=e,n=t.file?`${t.file}${t.line?`:${t.line}`:""}: `:"",r=e.length>1?` (and ${e.length-1} more)`:"";return`${n}${t.message}${r}`}var He=new Map,Ze=new Map;async function Xe(e,t){let[n,r]=await Promise.all([ie(He,ae(e),Ke),ie(Ze,ae(t),Je)]);return{script:n,wasmModule:r}}function ie(e,t,n){let r=e.get(t);return r||(r=n(t),e.set(t,r),r.catch(()=>e.delete(t))),r}function ae(e){return new URL(e,globalThis.document?.baseURI??globalThis.location?.href).href}async function le(e){let t=await fetch(e);if(!t.ok)throw new Error(`Failed to load ${e}: HTTP ${t.status}`);return t}async function Ke(e){return(await le(e)).text()}async function Je(e){let t=await le(e);return typeof WebAssembly.compileStreaming=="function"&&t.headers.get("Content-Type")?.startsWith("application/wasm")?WebAssembly.compileStreaming(t):WebAssembly.compile(await t.arrayBuffer())}var ue=`class MeshBuilder {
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
`,ce=typeof self<"u"&&self.Blob&&new Blob(["URL.revokeObjectURL(import.meta.url);",ue],{type:"text/javascript;charset=utf-8"});function Qe(e){let t;try{if(t=ce&&(self.URL||self.webkitURL).createObjectURL(ce),!t)throw"";let n=new Worker(t,{type:"module",name:e?.name});return n.addEventListener("error",()=>{(self.URL||self.webkitURL).revokeObjectURL(t)}),n}catch{return new Worker("data:text/javascript;charset=utf-8,"+encodeURIComponent(ue),{type:"module",name:e?.name})}}function fe(e){if(!e?.scriptUrl||!e?.wasmUrl)throw new TypeError("createOpenScadWasmRenderer requires scriptUrl and wasmUrl");let t={backend:e.backend??"manifold",extraArgs:e.extraArgs??[]},n=(e.baseFiles??[]).map(c=>({path:O(c.path),content:c.content})),r=null,o=!1,i=1,s=null,a=[],d=c=>r.postMessage(c);function m(){r?.terminate(),r=null}function u(c){c.detach(),s===c&&(s=null)}async function y(){if(s||o)return;let c=a.shift();if(!c)return;s=c;let f;try{f=await Xe(e.scriptUrl,e.wasmUrl)}catch(E){if(s!==c)return;u(c),c.reject(new p(`Failed to load the OpenSCAD runtime: ${E.message}`)),y();return}s===c&&(r||(r=new Qe,r.onmessage=C,r.onerror=he,d({type:"init",script:f.script,wasmModule:f.wasmModule,baseFiles:n})),c.sentToWorker=!0,d({type:"run",id:c.id,invocation:c.invocation}))}function C(c){let f=s;!f||c.data.id!==f.id||(u(f),qe(f,c.data),y())}function he(c){c.preventDefault();let f=s;m(),f&&(u(f),f.reject(new p(`The OpenSCAD worker failed: ${c.message||"unknown error"}`))),y()}function ge(c){let f=a.indexOf(c);if(f>=0)a.splice(f,1);else if(s===c)c.sentToWorker&&m();else return;u(c),c.reject(A()),y()}return{render(c,f={}){let{signal:E}=f;if(o||E?.aborted)return Promise.reject(A());let _;try{_=re(c,t)}catch(T){return Promise.reject(T)}return new Promise((T,ye)=>{let W=()=>ge(V),V={id:i++,invocation:_,sentToWorker:!1,resolve:T,reject:ye,detach:()=>E?.removeEventListener("abort",W)};E?.addEventListener("abort",W,{once:!0}),a.push(V),y()})},dispose(){if(o)return;o=!0,m();let c=s?[s,...a]:[...a];s=null,a.length=0;for(let f of c)f.detach(),f.reject(A())}}}function qe(e,t){let n;try{n=se(t)}catch(r){e.reject(r);return}e.resolve(n)}function de(e){return e.map(({path:t,content:n})=>{if(typeof n=="string"||n instanceof Uint8Array)return{path:t,content:n};if(n instanceof ArrayBuffer)return{path:t,content:new Uint8Array(n)};if(ArrayBuffer.isView(n))return{path:t,content:new Uint8Array(n.buffer,n.byteOffset,n.byteLength)};throw new Error(`Unsupported content of ${t}.`)})}function pe(e){return`${H}/${e.slice(e.lastIndexOf("/")+1)}`}async function et(e){let t=await fetch(e);if(!t.ok)throw new Error(`Failed to load ${e}: HTTP ${t.status}`);return new Uint8Array(await t.arrayBuffer())}async function tt(e){let t=await fetch(e);if(!t.ok)throw new Error(`Failed to load ${e}: HTTP ${t.status}`);return t.text()}async function nt(e){let t=new URL(P,e).href,n=[{path:pe(P),content:await tt(t)}];for(let r of Z)n.push({path:pe(r),content:await et(new URL(r,e).href)});return n}function me(e,t=fe){let n,r;return{async render(o,i={}){let s=o.payload,{collected:a,presetFile:d}=s;if(!n){r??=nt(e);let u=s.fonts?de(s.fonts):[];n=t({scriptUrl:new URL(G,e).href,wasmUrl:new URL(Y,e).href,baseFiles:[...await r,...u]})}let m={mainPath:a.mainPath,source:a.source,files:de(a.files)};d!==void 0&&(m.presetFile=d),o.presetName!==void 0&&(m.presetName=o.presetName),o.parameters!==void 0&&(m.defines=o.parameters);try{let u=await n.render(m,i.signal?{signal:i.signal}:{});return{model:u.model,diagnostics:z(u.diagnostics,a),elapsedMs:u.elapsedMs}}catch(u){if(I(u))throw u;let y=D(u);throw new k(y.message,z(y.diagnostics,a))}},encodeParameters(o,i,s={}){let a=o.bindingPlan;if(!a)return{parameters:void 0,errors:[]};let{defines:d,errors:m}=L(a,i,s.configProfile!==void 0?{configProfile:s.configProfile}:{});return{parameters:Object.keys(d).length>0?d:void 0,errors:m.map(({source:u,property:y,message:C})=>({source:u,property:y,message:C}))}},dispose(){n?.dispose(),n=void 0,r=void 0}}}N(B,({baseUrl:e})=>me(e));})();
