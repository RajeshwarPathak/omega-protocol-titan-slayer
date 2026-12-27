// =============================================================================
// OMEGA PROTOCOL — Custom WebGL2 PBR-Inspired 3D Engine + HDR Bloom Pipeline
// Zero external dependencies. Works 100% offline in Chrome/Edge/Firefox.
// =============================================================================

'use strict';

// -------- Vector & Matrix Math (Column-Major Float32Array) --------
const M4 = {
    create() {
        const m = new Float32Array(16);
        m[0] = m[5] = m[10] = m[15] = 1;
        return m;
    },
    identity(out) {
        out.fill(0);
        out[0] = out[5] = out[10] = out[15] = 1;
        return out;
    },
    copy(out, a) {
        out.set(a);
        return out;
    },
    multiply(out, a, b) {
        const a00 = a[0], a01 = a[1], a02 = a[2], a03 = a[3];
        const a10 = a[4], a11 = a[5], a12 = a[6], a13 = a[7];
        const a20 = a[8], a21 = a[9], a22 = a[10], a23 = a[11];
        const a30 = a[12], a31 = a[13], a32 = a[14], a33 = a[15];
        for (let i = 0; i < 4; i++) {
            const b0 = b[i * 4], b1 = b[i * 4 + 1], b2 = b[i * 4 + 2], b3 = b[i * 4 + 3];
            out[i * 4]     = b0 * a00 + b1 * a10 + b2 * a20 + b3 * a30;
            out[i * 4 + 1] = b0 * a01 + b1 * a11 + b2 * a21 + b3 * a31;
            out[i * 4 + 2] = b0 * a02 + b1 * a12 + b2 * a22 + b3 * a32;
            out[i * 4 + 3] = b0 * a03 + b1 * a13 + b2 * a23 + b3 * a33;
        }
        return out;
    },
    perspective(out, fovy, aspect, near, far) {
        const f = 1.0 / Math.tan(fovy / 2);
        const nf = 1 / (near - far);
        out.fill(0);
        out[0] = f / aspect;
        out[5] = f;
        out[10] = (far + near) * nf;
        out[11] = -1;
        out[14] = 2 * far * near * nf;
        return out;
    },
    ortho(out, left, right, bottom, top, near, far) {
        const lr = 1 / (left - right);
        const bt = 1 / (bottom - top);
        const nf = 1 / (near - far);
        out.fill(0);
        out[0] = -2 * lr;
        out[5] = -2 * bt;
        out[10] = 2 * nf;
        out[12] = (left + right) * lr;
        out[13] = (top + bottom) * bt;
        out[14] = (far + near) * nf;
        out[15] = 1;
        return out;
    },
    lookAt(out, eye, center, up) {
        let zx = eye[0] - center[0];
        let zy = eye[1] - center[1];
        let zz = eye[2] - center[2];
        let len = Math.hypot(zx, zy, zz) || 1;
        zx /= len; zy /= len; zz /= len;

        let xx = up[1] * zz - up[2] * zy;
        let xy = up[2] * zx - up[0] * zz;
        let xz = up[0] * zy - up[1] * zx;
        len = Math.hypot(xx, xy, xz) || 1;
        xx /= len; xy /= len; xz /= len;

        const yx = zy * xz - zz * xy;
        const yy = zz * xx - zx * xz;
        const yz = zx * xy - zy * xx;

        out[0] = xx; out[1] = yx; out[2] = zx; out[3] = 0;
        out[4] = xy; out[5] = yy; out[6] = zy; out[7] = 0;
        out[8] = xz; out[9] = yz; out[10] = zz; out[11] = 0;
        out[12] = -(xx * eye[0] + xy * eye[1] + xz * eye[2]);
        out[13] = -(yx * eye[0] + yy * eye[1] + yz * eye[2]);
        out[14] = -(zx * eye[0] + zy * eye[1] + zz * eye[2]);
        out[15] = 1;
        return out;
    },
    compose(out, tx, ty, tz, rx, ry, rz, sx, sy, sz) {
        // Order: T * Ry * Rx * Rz * S (common intuitive Euler YXZ for yaw/pitch/roll)
        const cy = Math.cos(ry), sy_ = Math.sin(ry);
        const cx = Math.cos(rx), sx_ = Math.sin(rx);
        const cz = Math.cos(rz), sz_ = Math.sin(rz);

        const m00 = cy * cz + sy_ * sx_ * sz_;
        const m01 = cx * sz_;
        const m02 = -sy_ * cz + cy * sx_ * sz_;

        const m10 = -cy * sz_ + sy_ * sx_ * cz;
        const m11 = cx * cz;
        const m12 = sy_ * sz_ + cy * sx_ * cz;

        const m20 = sy_ * cx;
        const m21 = -sx_;
        const m22 = cy * cx;

        out[0] = m00 * sx; out[1] = m01 * sx; out[2] = m02 * sx; out[3] = 0;
        out[4] = m10 * sy; out[5] = m11 * sy; out[6] = m12 * sy; out[7] = 0;
        out[8] = m20 * sz; out[9] = m21 * sz; out[10] = m22 * sz; out[11] = 0;
        out[12] = tx; out[13] = ty; out[14] = tz; out[15] = 1;
        return out;
    },
    invert(out, a) {
        const a00 = a[0], a01 = a[1], a02 = a[2], a03 = a[3];
        const a10 = a[4], a11 = a[5], a12 = a[6], a13 = a[7];
        const a20 = a[8], a21 = a[9], a22 = a[10], a23 = a[11];
        const a30 = a[12], a31 = a[13], a32 = a[14], a33 = a[15];

        const b00 = a00 * a11 - a01 * a10;
        const b01 = a00 * a12 - a02 * a10;
        const b02 = a00 * a13 - a03 * a10;
        const b03 = a01 * a12 - a02 * a11;
        const b04 = a01 * a13 - a03 * a11;
        const b05 = a02 * a13 - a03 * a12;
        const b06 = a20 * a31 - a21 * a30;
        const b07 = a20 * a32 - a22 * a30;
        const b08 = a20 * a33 - a23 * a30;
        const b09 = a21 * a32 - a22 * a31;
        const b10 = a21 * a33 - a23 * a31;
        const b11 = a22 * a33 - a23 * a32;

        let det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
        if (!det) return null;
        det = 1.0 / det;

        out[0] = (a11 * b11 - a12 * b10 + a13 * b09) * det;
        out[1] = (a02 * b10 - a01 * b11 - a03 * b09) * det;
        out[2] = (a31 * b05 - a32 * b04 + a33 * b03) * det;
        out[3] = (a22 * b04 - a21 * b05 - a23 * b03) * det;
        out[4] = (a12 * b08 - a10 * b11 - a13 * b07) * det;
        out[5] = (a00 * b11 - a02 * b08 + a03 * b07) * det;
        out[6] = (a32 * b02 - a30 * b05 - a33 * b01) * det;
        out[7] = (a20 * b05 - a22 * b02 + a23 * b01) * det;
        out[8] = (a10 * b10 - a11 * b08 + a13 * b06) * det;
        out[9] = (a01 * b08 - a00 * b10 - a03 * b06) * det;
        out[10] = (a30 * b04 - a31 * b02 + a33 * b00) * det;
        out[11] = (a21 * b02 - a20 * b04 - a23 * b00) * det;
        out[12] = (a11 * b07 - a10 * b09 - a12 * b06) * det;
        out[13] = (a00 * b09 - a01 * b07 + a02 * b06) * det;
        out[14] = (a31 * b01 - a30 * b03 - a32 * b00) * det;
        out[15] = (a20 * b03 - a21 * b01 + a22 * b00) * det;
        return out;
    },
    transformPoint(out, m, x, y, z) {
        const w = m[3] * x + m[7] * y + m[11] * z + m[15];
        out[0] = (m[0] * x + m[4] * y + m[8] * z + m[12]) / (w || 1);
        out[1] = (m[1] * x + m[5] * y + m[9] * z + m[13]) / (w || 1);
        out[2] = (m[2] * x + m[6] * y + m[10] * z + m[14]) / (w || 1);
        return w;
    }
};

// -------- Procedural Geometry Builders --------
function buildBox(w = 1, h = 1, d = 1) {
    const x = w / 2, y = h / 2, z = d / 2;
    const p = [
        // Front (+Z)
        -x,-y,z,  x,-y,z,  x,y,z,  -x,y,z,
        // Back (-Z)
         x,-y,-z, -x,-y,-z, -x,y,-z,  x,y,-z,
        // Top (+Y)
        -x,y,z,  x,y,z,  x,y,-z, -x,y,-z,
        // Bottom (-Y)
        -x,-y,-z, x,-y,-z, x,-y,z, -x,-y,z,
        // Right (+X)
         x,-y,z,  x,-y,-z,  x,y,-z,  x,y,z,
        // Left (-X)
        -x,-y,-z, -x,-y,z, -x,y,z, -x,y,-z,
    ];
    const n = [
        0,0,1, 0,0,1, 0,0,1, 0,0,1,
        0,0,-1, 0,0,-1, 0,0,-1, 0,0,-1,
        0,1,0, 0,1,0, 0,1,0, 0,1,0,
        0,-1,0, 0,-1,0, 0,-1,0, 0,-1,0,
        1,0,0, 1,0,0, 1,0,0, 1,0,0,
        -1,0,0, -1,0,0, -1,0,0, -1,0,0,
    ];
    const uv = [];
    for (let i = 0; i < 6; i++) uv.push(0,0, 1,0, 1,1, 0,1);
    const idx = [];
    for (let i = 0; i < 6; i++) {
        const o = i * 4;
        idx.push(o, o+1, o+2, o, o+2, o+3);
    }
    return { positions: p, normals: n, uvs: uv, indices: idx };
}

function buildSphere(r = 0.5, segW = 20, segH = 14) {
    const p = [], n = [], uv = [], idx = [];
    for (let y = 0; y <= segH; y++) {
        const v = y / segH;
        const phi = v * Math.PI;
        for (let x = 0; x <= segW; x++) {
            const u = x / segW;
            const theta = u * Math.PI * 2;
            const nx = -Math.cos(theta) * Math.sin(phi);
            const ny = Math.cos(phi);
            const nz = Math.sin(theta) * Math.sin(phi);
            p.push(nx * r, ny * r, nz * r);
            n.push(nx, ny, nz);
            uv.push(u, 1 - v);
        }
    }
    for (let y = 0; y < segH; y++) {
        for (let x = 0; x < segW; x++) {
            const a = y * (segW + 1) + x;
            const b = a + segW + 1;
            idx.push(a, a + 1, b, a + 1, b + 1, b);
        }
    }
    return { positions: p, normals: n, uvs: uv, indices: idx };
}

function buildCylinder(rTop = 0.5, rBot = 0.5, h = 1, seg = 16) {
    const p = [], n = [], uv = [], idx = [];
    const hh = h / 2;
    const slope = (rBot - rTop) / h;
    // Side
    for (let y = 0; y <= 1; y++) {
        const r = y === 0 ? rBot : rTop;
        const py = y === 0 ? -hh : hh;
        for (let i = 0; i <= seg; i++) {
            const u = i / seg;
            const a = u * Math.PI * 2;
            const ca = Math.cos(a), sa = Math.sin(a);
            let nx = ca, ny = slope, nz = sa;
            const nl = Math.hypot(nx, ny, nz) || 1;
            p.push(ca * r, py, sa * r);
            n.push(nx / nl, ny / nl, nz / nl);
            uv.push(u, y);
        }
    }
    for (let i = 0; i < seg; i++) {
        const a = i, b = i + 1, c = i + seg + 1, d = c + 1;
        idx.push(a, c, b, b, c, d);
    }
    // Top cap
    if (rTop > 0.0001) {
        const center = p.length / 3;
        p.push(0, hh, 0); n.push(0, 1, 0); uv.push(0.5, 0.5);
        for (let i = 0; i <= seg; i++) {
            const a = (i / seg) * Math.PI * 2;
            p.push(Math.cos(a) * rTop, hh, Math.sin(a) * rTop);
            n.push(0, 1, 0);
            uv.push(0.5 + 0.5 * Math.cos(a), 0.5 + 0.5 * Math.sin(a));
        }
        for (let i = 0; i < seg; i++) {
            idx.push(center, center + i + 2, center + i + 1);
        }
    }
    // Bottom cap
    if (rBot > 0.0001) {
        const center = p.length / 3;
        p.push(0, -hh, 0); n.push(0, -1, 0); uv.push(0.5, 0.5);
        for (let i = 0; i <= seg; i++) {
            const a = (i / seg) * Math.PI * 2;
            p.push(Math.cos(a) * rBot, -hh, Math.sin(a) * rBot);
            n.push(0, -1, 0);
            uv.push(0.5 + 0.5 * Math.cos(a), 0.5 + 0.5 * Math.sin(a));
        }
        for (let i = 0; i < seg; i++) {
            idx.push(center, center + i + 1, center + i + 2);
        }
    }
    return { positions: p, normals: n, uvs: uv, indices: idx };
}

function buildTorus(R = 1, r = 0.08, segR = 40, segT = 10) {
    const p = [], n = [], uv = [], idx = [];
    for (let j = 0; j <= segT; j++) {
        const v = j / segT;
        const phi = v * Math.PI * 2;
        const cp = Math.cos(phi), sp = Math.sin(phi);
        for (let i = 0; i <= segR; i++) {
            const u = i / segR;
            const theta = u * Math.PI * 2;
            const ct = Math.cos(theta), st = Math.sin(theta);
            const x = (R + r * cp) * ct;
            const y = r * sp;
            const z = (R + r * cp) * st;
            p.push(x, y, z);
            n.push(cp * ct, sp, cp * st);
            uv.push(u, v);
        }
    }
    for (let j = 0; j < segT; j++) {
        for (let i = 0; i < segR; i++) {
            const a = j * (segR + 1) + i;
            const b = a + segR + 1;
            idx.push(a, b, a + 1, a + 1, b, b + 1);
        }
    }
    return { positions: p, normals: n, uvs: uv, indices: idx };
}

function buildOctahedron(r = 0.5) {
    const raw = [
        [[0,r,0], [r,0,0], [0,0,-r]],
        [[0,r,0], [0,0,-r], [-r,0,0]],
        [[0,r,0], [-r,0,0], [0,0,r]],
        [[0,r,0], [0,0,r], [r,0,0]],
        [[0,-r,0], [0,0,-r], [r,0,0]],
        [[0,-r,0], [-r,0,0], [0,0,-r]],
        [[0,-r,0], [0,0,r], [-r,0,0]],
        [[0,-r,0], [r,0,0], [0,0,r]],
    ];
    const p = [], n = [], uv = [], idx = [];
    raw.forEach((tri, ti) => {
        const [a, b, c] = tri;
        const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
        const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
        let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        const nl = Math.hypot(nx, ny, nz) || 1;
        nx /= nl; ny /= nl; nz /= nl;
        p.push(...a, ...b, ...c);
        n.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
        uv.push(0.5, 1, 0, 0, 1, 0);
        idx.push(ti*3, ti*3+1, ti*3+2);
    });
    return { positions: p, normals: n, uvs: uv, indices: idx };
}

function buildPlaneXZ(w = 1, d = 1) {
    const x = w / 2, z = d / 2;
    return {
        positions: [-x,0,z, x,0,z, x,0,-z, -x,0,-z],
        normals: [0,1,0, 0,1,0, 0,1,0, 0,1,0],
        uvs: [0,0, 1,0, 1,1, 0,1],
        indices: [0,1,2, 0,2,3]
    };
}

function buildRingXZ(rIn = 0.85, rOut = 1.0, seg = 48) {
    const p = [], n = [], uv = [], idx = [];
    for (let i = 0; i <= seg; i++) {
        const u = i / seg;
        const a = u * Math.PI * 2;
        const ca = Math.cos(a), sa = Math.sin(a);
        p.push(ca * rIn, 0, sa * rIn);
        p.push(ca * rOut, 0, sa * rOut);
        n.push(0, 1, 0, 0, 1, 0);
        uv.push(u, 0, u, 1);
    }
    for (let i = 0; i < seg; i++) {
        const o = i * 2;
        idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2);
    }
    return { positions: p, normals: n, uvs: uv, indices: idx };
}

function buildDiscXZ(r = 1.0, seg = 36) {
    const p = [0, 0, 0], n = [0, 1, 0], uv = [0.5, 0.5], idx = [];
    for (let i = 0; i <= seg; i++) {
        const a = (i / seg) * Math.PI * 2;
        const ca = Math.cos(a), sa = Math.sin(a);
        p.push(ca * r, 0, sa * r);
        n.push(0, 1, 0);
        uv.push(0.5 + 0.5 * ca, 0.5 + 0.5 * sa);
    }
    for (let i = 1; i <= seg; i++) {
        idx.push(0, i + 1, i);
    }
    return { positions: p, normals: n, uvs: uv, indices: idx };
}

// -------- Shaders --------
const SHADOW_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
uniform mat4 uLightVP;
uniform mat4 uModel;
void main() {
    gl_Position = uLightVP * uModel * vec4(aPos, 1.0);
}`;

const SHADOW_FS = `#version 300 es
precision highp float;
out vec4 fragColor;
vec4 packDepth(float d) {
    const vec4 bitShift = vec4(1.0, 256.0, 65536.0, 16777216.0);
    const vec4 bitMask  = vec4(1.0/256.0, 1.0/256.0, 1.0/256.0, 0.0);
    vec4 res = fract(d * bitShift);
    res -= res.gbaa * bitMask;
    return res;
}
void main() {
    fragColor = packDepth(gl_FragCoord.z);
}`;

const MAIN_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNorm;
layout(location=2) in vec2 aUV;

uniform mat4 uVP;
uniform mat4 uModel;
uniform mat4 uLightVP;

out vec3 vWorldPos;
out vec3 vNorm;
out vec2 vUV;
out vec4 vShadowCoord;

void main() {
    vec4 wp = uModel * vec4(aPos, 1.0);
    vWorldPos = wp.xyz;
    mat3 nMat = transpose(inverse(mat3(uModel)));
    vNorm = normalize(nMat * aNorm);
    vUV = aUV;
    vShadowCoord = uLightVP * wp;
    gl_Position = uVP * wp;
}`;

const MAIN_FS = `#version 300 es
precision highp float;

#define MAX_POINT_LIGHTS 16

in vec3 vWorldPos;
in vec3 vNorm;
in vec2 vUV;
in vec4 vShadowCoord;

uniform vec3 uCamPos;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uSkyColor;
uniform vec3 uGroundColor;
uniform vec3 uFogColor;
uniform float uFogDensity;

uniform vec3 uColor;
uniform vec3 uEmissive;
uniform float uEmissiveStrength;
uniform float uRoughness;
uniform float uMetalness;
uniform float uAlpha;
uniform float uUnlit;
uniform float uUseFloorTex;
uniform float uTexScale;
uniform float uReceiveShadow;
uniform vec3 uRimColor;
uniform float uRimStrength;

uniform int uNumLights;
uniform vec4 uLightPosRange[MAX_POINT_LIGHTS];
uniform vec4 uLightColorInt[MAX_POINT_LIGHTS];

uniform sampler2D uShadowMap;
uniform sampler2D uFloorAlbedo;
uniform sampler2D uFloorEmissive;

out vec4 fragColor;

float unpackDepth(vec4 rgba) {
    const vec4 bitShifts = vec4(1.0, 1.0/256.0, 1.0/65536.0, 1.0/16777216.0);
    return dot(rgba, bitShifts);
}

float calcShadow(vec4 sc, float ndotl) {
    vec3 proj = sc.xyz / sc.w;
    proj = proj * 0.5 + 0.5;
    if (proj.x < 0.0 || proj.x > 1.0 || proj.y < 0.0 || proj.y > 1.0 || proj.z > 1.0) return 1.0;
    float bias = max(0.0045 * (1.0 - ndotl), 0.0014);
    float shadow = 0.0;
    vec2 texel = vec2(1.0 / 1024.0);
    for (int x = -1; x <= 1; x++) {
        for (int y = -1; y <= 1; y++) {
            float d = unpackDepth(texture(uShadowMap, proj.xy + vec2(float(x), float(y)) * texel));
            shadow += (proj.z - bias > d) ? 0.32 : 1.0;
        }
    }
    return shadow / 9.0;
}

void main() {
    vec3 baseCol = pow(max(uColor, vec3(0.0)), vec3(2.2));
    vec3 emCol = pow(max(uEmissive, vec3(0.0)), vec3(2.2)) * uEmissiveStrength;
    float rough = uRoughness;
    float metal = uMetalness;

    if (uUseFloorTex > 0.5) {
        vec2 uv = vUV * uTexScale;
        vec3 texA = pow(max(texture(uFloorAlbedo, uv).rgb, vec3(0.0)), vec3(2.2));
        vec3 texE = pow(max(texture(uFloorEmissive, uv).rgb, vec3(0.0)), vec3(2.2));
        baseCol *= texA;
        emCol += texE * 1.95;
        // Subtle metallic grid line gloss
        float gridGlow = clamp(length(texE), 0.0, 1.0);
        rough = mix(0.54, 0.18, gridGlow);
        metal = mix(0.38, 0.80, gridGlow);

        // Subtle concentric tactical arena rings
        float r = length(vWorldPos.xz);
        float ring1 = smoothstep(0.18, 0.02, abs(r - 12.0));
        float ring2 = smoothstep(0.18, 0.02, abs(r - 24.0));
        emCol += vec3(0.0, 0.48, 0.95) * (ring1 * 0.28 + ring2 * 0.18);
    }

    if (uUnlit > 0.5) {
        vec3 col = baseCol + emCol;
        float dist = length(uCamPos - vWorldPos);
        float fog = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
        col = mix(col, uFogColor, clamp(fog * 0.45, 0.0, 0.65));
        fragColor = vec4(col, uAlpha);
        return;
    }

    vec3 N = normalize(vNorm);
    vec3 V = normalize(uCamPos - vWorldPos);
    vec3 L = normalize(-uSunDir);
    vec3 H = normalize(L + V);

    float ndotl = max(dot(N, L), 0.0);
    float shadow = (uReceiveShadow > 0.5) ? calcShadow(vShadowCoord, ndotl) : 1.0;

    // Specular (GGX-inspired tight lobe)
    vec3 F0 = mix(vec3(0.04), baseCol, metal);
    float shininess = mix(160.0, 8.0, rough * rough);
    float specNorm = (shininess + 8.0) / 25.1327;
    float spec = pow(max(dot(N, H), 0.0), shininess) * specNorm * 0.28 * (1.0 - rough * 0.65);

    // Hemisphere ambient (cool cyber sky, dark blue bounce)
    float hemi = N.y * 0.5 + 0.5;
    vec3 ambient = mix(uGroundColor, uSkyColor, hemi) * baseCol;

    vec3 diffuse = baseCol * (1.0 - metal * 0.55) * uSunColor * ndotl * shadow;
    vec3 specular = mix(vec3(1.0), baseCol, metal) * uSunColor * spec * ndotl * shadow;
    vec3 color = ambient + diffuse + specular;

    // Dynamic point lights (muzzle flashes, plasma bolts, explosions, pylons, nova)
    for (int i = 0; i < MAX_POINT_LIGHTS; i++) {
        if (i >= uNumLights) break;
        vec3 lp = uLightPosRange[i].xyz;
        float range = uLightPosRange[i].w;
        vec3 lcol = uLightColorInt[i].rgb;
        float lint = uLightColorInt[i].w;

        vec3 toL = lp - vWorldPos;
        float d = length(toL);
        if (d < range) {
            vec3 Pl = toL / max(d, 0.001);
            float att = clamp(1.0 - (d / range), 0.0, 1.0);
            att = att * att * lint;
            float pndotl = max(dot(N, Pl), 0.0);
            vec3 pH = normalize(Pl + V);
            float pspec = pow(max(dot(N, pH), 0.0), shininess) * specNorm * 0.24;
            color += (baseCol * (1.0 - metal * 0.4) * pndotl + F0 * pspec * pndotl * 2.5) * lcol * att;
        }
    }

    // Fresnel Rim Lighting for crisp silhouette readability
    float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.4);
    color += pow(max(uRimColor, vec3(0.0)), vec3(2.2)) * uRimStrength * fresnel;
    color += vec3(0.02, 0.09, 0.20) * fresnel * (0.28 + metal * 0.42);

    // Emissive (HDR > 1.0 feeds bloom!)
    color += emCol;

    // Atmospheric distance fog
    float dist = length(uCamPos - vWorldPos);
    float fog = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
    color = mix(color, uFogColor, clamp(fog, 0.0, 0.85));

    fragColor = vec4(color, uAlpha);
}`;

const QUAD_VS = `#version 300 es
precision highp float;
layout(location=0) in vec2 aPos;
out vec2 vUV;
void main() {
    vUV = aPos * 0.5 + 0.5;
    gl_Position = vec4(aPos, 0.0, 1.0);
}`;

const BRIGHT_FS = `#version 300 es
precision highp float;
in vec2 vUV;
uniform sampler2D uTex;
uniform float uThreshold;
out vec4 fragColor;
void main() {
    vec3 c = texture(uTex, vUV).rgb;
    float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
    float soft = clamp(lum - uThreshold + 0.25, 0.0, 0.5);
    soft = soft * soft / 1.0;
    float contrib = max(soft, lum - uThreshold) / max(lum, 0.0001);
    fragColor = vec4(c * max(contrib, 0.0), 1.0);
}`;

const BLUR_FS = `#version 300 es
precision highp float;
in vec2 vUV;
uniform sampler2D uTex;
uniform vec2 uDir;
out vec4 fragColor;
void main() {
    // 9-tap separable Gaussian
    vec3 sum = texture(uTex, vUV).rgb * 0.227027;
    sum += texture(uTex, vUV + uDir * 1.384615).rgb * 0.316216;
    sum += texture(uTex, vUV - uDir * 1.384615).rgb * 0.316216;
    sum += texture(uTex, vUV + uDir * 3.230769).rgb * 0.070270;
    sum += texture(uTex, vUV - uDir * 3.230769).rgb * 0.070270;
    fragColor = vec4(sum, 1.0);
}`;

const COMPOSITE_FS = `#version 300 es
precision highp float;
in vec2 vUV;
uniform sampler2D uScene;
uniform sampler2D uBloom;
uniform float uBloomStrength;
uniform float uExposure;
uniform float uChromatic;
uniform float uDamageFlash;
uniform float uNovaFlash;
uniform float uTime;
out vec4 fragColor;

vec3 acesToneMap(vec3 x) {
    const float a = 2.51;
    const float b = 0.03;
    const float c = 2.43;
    const float d = 0.59;
    const float e = 0.14;
    return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}

void main() {
    vec2 centered = vUV - 0.5;
    vec2 caOffset = centered * uChromatic * 0.018;

    vec3 sceneCol;
    if (uChromatic > 0.001) {
        sceneCol.r = texture(uScene, vUV + caOffset).r;
        sceneCol.g = texture(uScene, vUV).g;
        sceneCol.b = texture(uScene, vUV - caOffset).b;
    } else {
        sceneCol = texture(uScene, vUV).rgb;
    }

    vec3 bloomCol = texture(uBloom, vUV).rgb;
    vec3 hdr = (sceneCol + bloomCol * uBloomStrength) * uExposure;

    // Nova cyan flash
    hdr += vec3(0.15, 0.72, 1.0) * uNovaFlash * 0.45;

    // ACES filmic tone map + gamma
    vec3 mapped = acesToneMap(hdr);
    mapped = pow(mapped, vec3(1.0 / 2.2));

    // Vignette
    float vig = 1.0 - dot(centered * 1.32, centered * 1.32);
    vig = clamp(pow(max(vig, 0.0), 0.75), 0.25, 1.0);
    mapped *= mix(0.62, 1.0, vig);

    // Damage edge vignette pulse (rich deep crimson, never washes out scene)
    float edge = clamp(length(centered) * 1.95 - 0.52, 0.0, 1.0);
    mapped = mix(mapped, vec3(0.88, 0.04, 0.10), uDamageFlash * edge * 0.62);

    // Ultra-subtle film grain for richness
    float grain = fract(sin(dot(vUV * 920.0 + uTime * 31.7, vec2(12.9898, 78.233))) * 43758.5453);
    mapped += (grain - 0.5) * 0.014;

    fragColor = vec4(mapped, 1.0);
}`;

// -------- Helper to compile shaders --------
function compileShader(gl, type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        console.error('Shader error:', gl.getShaderInfoLog(s), src);
        throw new Error('Shader compilation failed');
    }
    return s;
}

function createProgram(gl, vsSrc, fsSrc) {
    const p = gl.createProgram();
    const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
    gl.attachShader(p, vs);
    gl.attachShader(p, fs);
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
        console.error('Program link error:', gl.getProgramInfoLog(p));
        throw new Error('Program link failed');
    }
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    return p;
}

function getUniforms(gl, prog, names) {
    const out = {};
    for (const n of names) out[n] = gl.getUniformLocation(prog, n);
    return out;
}

// -------- Procedural Cyber-Deck Floor Textures --------
function generateFloorTextures(gl) {
    const size = 512;

    // Albedo canvas
    const cA = document.createElement('canvas');
    cA.width = cA.height = size;
    const ctxA = cA.getContext('2d');

    ctxA.fillStyle = '#0e1624';
    ctxA.fillRect(0, 0, size, size);

    // Subtle metallic brushed panel shading
    const grad = ctxA.createLinearGradient(0, 0, size, size);
    grad.addColorStop(0, '#131d30');
    grad.addColorStop(0.5, '#0c1320');
    grad.addColorStop(1, '#142034');
    ctxA.fillStyle = grad;
    ctxA.fillRect(6, 6, size - 12, size - 12);

    // Subtle inner tile plates
    ctxA.fillStyle = 'rgba(22, 36, 58, 0.55)';
    for (let x = 0; x < 2; x++) {
        for (let y = 0; y < 2; y++) {
            ctxA.fillRect(x * 256 + 18, y * 256 + 18, 220, 220);
        }
    }

    // Subtle noise speckles / weathering
    let seed = 1337;
    const rand = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
    for (let i = 0; i < 1600; i++) {
        const px = rand() * size;
        const py = rand() * size;
        const a = 0.03 + rand() * 0.06;
        ctxA.fillStyle = rand() > 0.5 ? `rgba(120,180,240,${a})` : `rgba(0,0,0,${a + 0.05})`;
        ctxA.fillRect(px, py, 2 + rand() * 3, 2);
    }

    // Diagonal recessed panel grooves
    ctxA.strokeStyle = '#070b12';
    ctxA.lineWidth = 6;
    ctxA.strokeRect(3, 3, size - 6, size - 6);
    ctxA.beginPath();
    ctxA.moveTo(256, 0); ctxA.lineTo(256, 512);
    ctxA.moveTo(0, 256); ctxA.lineTo(512, 256);
    ctxA.stroke();

    // Chamfer corner brackets
    ctxA.strokeStyle = '#1f3959';
    ctxA.lineWidth = 4;
    ctxA.strokeRect(20, 20, size - 40, size - 40);

    // Bolts
    ctxA.fillStyle = '#2d4b70';
    for (const bx of [28, 228, 284, 484]) {
        for (const by of [28, 228, 284, 484]) {
            ctxA.beginPath();
            ctxA.arc(bx, by, 4, 0, Math.PI * 2);
            ctxA.fill();
        }
    }

    // Center technical emblem
    ctxA.strokeStyle = '#1b476e';
    ctxA.lineWidth = 3;
    ctxA.beginPath();
    ctxA.arc(256, 256, 46, 0, Math.PI * 2);
    ctxA.stroke();
    ctxA.beginPath();
    ctxA.moveTo(256, 198); ctxA.lineTo(256, 314);
    ctxA.moveTo(198, 256); ctxA.lineTo(314, 256);
    ctxA.stroke();

    // Emissive canvas
    const cE = document.createElement('canvas');
    cE.width = cE.height = size;
    const ctxE = cE.getContext('2d');
    ctxE.fillStyle = '#000000';
    ctxE.fillRect(0, 0, size, size);

    // Thin glowing grid channels
    ctxE.strokeStyle = 'rgba(0, 145, 225, 0.42)';
    ctxE.lineWidth = 2;
    ctxE.strokeRect(2, 2, size - 4, size - 4);
    ctxE.strokeStyle = 'rgba(0, 110, 185, 0.24)';
    ctxE.beginPath();
    ctxE.moveTo(256, 0); ctxE.lineTo(256, 512);
    ctxE.moveTo(0, 256); ctxE.lineTo(512, 256);
    ctxE.stroke();

    // Glowing node circle & crosshairs
    ctxE.strokeStyle = 'rgba(0, 220, 255, 0.65)';
    ctxE.lineWidth = 2.5;
    ctxE.beginPath();
    ctxE.arc(256, 256, 22, 0, Math.PI * 2);
    ctxE.stroke();

    ctxE.fillStyle = 'rgba(0, 235, 255, 0.85)';
    for (const [nx, ny] of [[0,0],[512,0],[0,512],[512,512],[256,256]]) {
        ctxE.beginPath();
        ctxE.arc(nx, ny, 4.5, 0, Math.PI * 2);
        ctxE.fill();
    }

    // Trace circuit lines
    ctxE.strokeStyle = 'rgba(0, 195, 255, 0.30)';
    ctxE.lineWidth = 1.8;
    ctxE.beginPath();
    ctxE.moveTo(256, 175); ctxE.lineTo(256, 205);
    ctxE.moveTo(256, 307); ctxE.lineTo(256, 337);
    ctxE.moveTo(175, 256); ctxE.lineTo(205, 256);
    ctxE.moveTo(307, 256); ctxE.lineTo(337, 256);
    ctxE.stroke();

    const makeTex = (canvas, srgb) => {
        const tex = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texImage2D(gl.TEXTURE_2D, 0, srgb ? gl.SRGB8_ALPHA8 : gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        return tex;
    };

    return {
        albedo: makeTex(cA, false),
        emissive: makeTex(cE, false)
    };
}

// -------- Engine Class --------
class Engine3D {
    constructor(canvas) {
        this.canvas = canvas;
        const gl = canvas.getContext('webgl2', {
            antialias: false, // Post-processing pass runs fullscreen
            alpha: false,
            powerPreference: 'high-performance'
        });
        if (!gl) throw new Error('WebGL2 is required to run Omega Protocol.');
        this.gl = gl;

        // Check float FBO + linear filtering support (required on mobile Adreno/Mali/Apple GPUs)
        const floatExt = gl.getExtension('EXT_color_buffer_float');
        const halfLin = gl.getExtension('OES_texture_half_float_linear');
        // In WebGL2, HALF_FLOAT is filterable by default on most devices, but verify before enabling HDR
        this.useHDR = !!(floatExt && (halfLin || !/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)));

        // Compile programs
        this.shadowProg = createProgram(gl, SHADOW_VS, SHADOW_FS);
        this.shadowU = getUniforms(gl, this.shadowProg, ['uLightVP', 'uModel']);

        this.mainProg = createProgram(gl, MAIN_VS, MAIN_FS);
        this.mainU = getUniforms(gl, this.mainProg, [
            'uVP', 'uModel', 'uLightVP',
            'uCamPos', 'uSunDir', 'uSunColor', 'uSkyColor', 'uGroundColor', 'uFogColor', 'uFogDensity',
            'uColor', 'uEmissive', 'uEmissiveStrength', 'uRoughness', 'uMetalness', 'uAlpha',
            'uUnlit', 'uUseFloorTex', 'uTexScale', 'uReceiveShadow', 'uRimColor', 'uRimStrength',
            'uNumLights', 'uShadowMap', 'uFloorAlbedo', 'uFloorEmissive'
        ]);
        this.mainULightPos = gl.getUniformLocation(this.mainProg, 'uLightPosRange[0]');
        this.mainULightCol = gl.getUniformLocation(this.mainProg, 'uLightColorInt[0]');

        this.brightProg = createProgram(gl, QUAD_VS, BRIGHT_FS);
        this.brightU = getUniforms(gl, this.brightProg, ['uTex', 'uThreshold']);

        this.blurProg = createProgram(gl, QUAD_VS, BLUR_FS);
        this.blurU = getUniforms(gl, this.blurProg, ['uTex', 'uDir']);

        this.compProg = createProgram(gl, QUAD_VS, COMPOSITE_FS);
        this.compU = getUniforms(gl, this.compProg, [
            'uScene', 'uBloom', 'uBloomStrength', 'uExposure',
            'uChromatic', 'uDamageFlash', 'uNovaFlash', 'uTime'
        ]);

        // Fullscreen quad VAO
        this.quadVAO = gl.createVertexArray();
        gl.bindVertexArray(this.quadVAO);
        const qb = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, qb);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 1,-1, -1,1, 1,1]), gl.STATIC_DRAW);
        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
        gl.bindVertexArray(null);

        // Built-in mesh library
        this.meshes = {
            box: this.uploadMesh(buildBox(1, 1, 1)),
            sphere: this.uploadMesh(buildSphere(0.5, 18, 12)),
            sphereLow: this.uploadMesh(buildSphere(0.5, 10, 8)),
            cylinder: this.uploadMesh(buildCylinder(0.5, 0.5, 1, 16)),
            cone: this.uploadMesh(buildCylinder(0.0, 0.5, 1, 14)),
            octa: this.uploadMesh(buildOctahedron(0.5)),
            torus: this.uploadMesh(buildTorus(1.0, 0.085, 36, 8)),
            torusThin: this.uploadMesh(buildTorus(1.0, 0.04, 48, 8)),
            plane: this.uploadMesh(buildPlaneXZ(1, 1)),
            ring: this.uploadMesh(buildRingXZ(0.84, 1.0, 48)),
            ringThin: this.uploadMesh(buildRingXZ(0.93, 1.0, 48)),
            disc: this.uploadMesh(buildDiscXZ(1.0, 32)),
        };

        // Procedural floor textures
        this.floorTex = generateFloorTextures(gl);

        // Shadow map FBO (1024x1024 RGBA packed depth - universal across all WebGL2 drivers)
        this.shadowSize = 1024;
        this.initShadowFBO();

        // Matrices
        this.proj = M4.create();
        this.view = M4.create();
        this.vp = M4.create();
        this.invVP = M4.create();
        this.lightProj = M4.create();
        this.lightView = M4.create();
        this.lightVP = M4.create();
        this.tmpMat = M4.create();

        // Scene camera & lighting defaults
        this.camPos = [0, 24, 18];
        this.camTarget = [0, 0, 0];
        this.camFov = 46 * Math.PI / 180;
        this.sunDir = [-0.42, -1.0, -0.52];
        this.sunColor = [1.85, 2.05, 2.35];
        this.skyColor = [0.22, 0.38, 0.68];
        this.groundColor = [0.03, 0.05, 0.09];
        this.fogColor = [0.008, 0.015, 0.038];
        this.fogDensity = 0.0135;

        // Post FX parameters
        this.bloomStrength = 0.92;
        this.exposure = 1.15;
        this.chromatic = 0;
        this.damageFlash = 0;
        this.novaFlash = 0;
        this.time = 0;

        // Frame queues
        this.opaqueQueue = [];
        this.alphaQueue = [];
        this.additiveQueue = [];
        this.lights = [];
        this.lightPosBuf = new Float32Array(16 * 4);
        this.lightColBuf = new Float32Array(16 * 4);

        // Viewport / FBO sizing
        this.width = 0;
        this.height = 0;
        this.sceneFBO = null;
        this.bloomFBO = [null, null];
        this.resize();
    }

    uploadMesh(geo) {
        const gl = this.gl;
        const vao = gl.createVertexArray();
        gl.bindVertexArray(vao);

        const bufPos = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, bufPos);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(geo.positions), gl.STATIC_DRAW);
        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);

        const bufNorm = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, bufNorm);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(geo.normals), gl.STATIC_DRAW);
        gl.enableVertexAttribArray(1);
        gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);

        const bufUV = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, bufUV);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(geo.uvs), gl.STATIC_DRAW);
        gl.enableVertexAttribArray(2);
        gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 0, 0);

        const bufIdx = gl.createBuffer();
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, bufIdx);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(geo.indices), gl.STATIC_DRAW);

        gl.bindVertexArray(null);
        return { vao, count: geo.indices.length };
    }

    initShadowFBO() {
        const gl = this.gl;
        const size = this.shadowSize;
        this.shadowTex = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, this.shadowTex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, size, size, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

        const depthRB = gl.createRenderbuffer();
        gl.bindRenderbuffer(gl.RENDERBUFFER, depthRB);
        gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, size, size);

        this.shadowFBO = gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFBO);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.shadowTex, 0);
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depthRB);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }

    createRenderTarget(w, h, withDepth, tryHDR) {
        const gl = this.gl;
        const tex = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, tex);
        const internalFmt = tryHDR ? gl.RGBA16F : gl.RGBA8;
        const type = tryHDR ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE;
        gl.texImage2D(gl.TEXTURE_2D, 0, internalFmt, w, h, 0, gl.RGBA, type, null);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

        const fbo = gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
        let rb = null;
        if (withDepth) {
            rb = gl.createRenderbuffer();
            gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
            gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
            gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rb);
        }

        const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        if (!ok && tryHDR) {
            gl.deleteFramebuffer(fbo);
            gl.deleteTexture(tex);
            if (rb) gl.deleteRenderbuffer(rb);
            this.useHDR = false;
            return this.createRenderTarget(w, h, withDepth, false);
        }
        return { fbo, tex, rb, w, h };
    }

    deleteTarget(t) {
        if (!t) return;
        const gl = this.gl;
        gl.deleteFramebuffer(t.fbo);
        gl.deleteTexture(t.tex);
        if (t.rb) gl.deleteRenderbuffer(t.rb);
    }

    resize() {
        const dpr = Math.min(window.devicePixelRatio || 1, window.innerWidth >= 1400 ? 2.0 : 1.5);
        const w = Math.max(2, Math.floor(window.innerWidth * dpr));
        const h = Math.max(2, Math.floor(window.innerHeight * dpr));
        if (w === this.width && h === this.height) return;
        this.width = w;
        this.height = h;
        this.canvas.width = w;
        this.canvas.height = h;

        // Responsive FOV: slightly wider on portrait mobile so side threats stay visible
        const aspect = w / h;
        if (aspect < 0.85) this.camFov = 62 * Math.PI / 180;
        else if (aspect < 1.15) this.camFov = 54 * Math.PI / 180;
        else if (aspect > 2.0) this.camFov = 42 * Math.PI / 180;
        else this.camFov = 46 * Math.PI / 180;

        this.deleteTarget(this.sceneFBO);
        this.deleteTarget(this.bloomFBO[0]);
        this.deleteTarget(this.bloomFBO[1]);

        this.sceneFBO = this.createRenderTarget(w, h, true, this.useHDR);
        const bw = Math.max(2, Math.floor(w / 2));
        const bh = Math.max(2, Math.floor(h / 2));
        this.bloomFBO[0] = this.createRenderTarget(bw, bh, false, this.useHDR);
        this.bloomFBO[1] = this.createRenderTarget(bw, bh, false, this.useHDR);
    }

    beginFrame() {
        this.opaqueQueue.length = 0;
        this.alphaQueue.length = 0;
        this.additiveQueue.length = 0;
        this.lights.length = 0;
    }

    addLight(x, y, z, r, g, b, intensity = 1.0, range = 9.0) {
        if (this.lights.length >= 16) return;
        this.lights.push({ x, y, z, r, g, b, intensity, range });
    }

    submit(meshName, mat4, material) {
        const mesh = this.meshes[meshName];
        if (!mesh) return;
        // Copy matrix so callers can reuse scratch matrices safely
        const copy = new Float32Array(mat4);
        const item = { mesh, mat: copy, m: material };
        if (material.additive) {
            this.additiveQueue.push(item);
        } else if (material.alpha !== undefined && material.alpha < 0.999) {
            this.alphaQueue.push(item);
        } else {
            this.opaqueQueue.push(item);
        }
    }

    draw(meshName, tx, ty, tz, rx, ry, rz, sx, sy, sz, material) {
        M4.compose(this.tmpMat, tx, ty, tz, rx, ry, rz, sx, sy, sz);
        this.submit(meshName, this.tmpMat, material);
    }

    // Draw a glowing beam segment from p1 to p2
    drawBeam(x1, y1, z1, x2, y2, z2, thickness, color, emissiveStrength = 2.0, alpha = 1.0, additive = true) {
        const dx = x2 - x1, dy = y2 - y1, dz = z2 - z1;
        const len = Math.hypot(dx, dy, dz);
        if (len < 0.01) return;
        const mx = (x1 + x2) * 0.5, my = (y1 + y2) * 0.5, mz = (z1 + z2) * 0.5;
        const yaw = Math.atan2(dx, dz);
        const horiz = Math.hypot(dx, dz);
        const pitch = -Math.atan2(dy, horiz);
        this.draw('box', mx, my, mz, pitch, yaw, 0, thickness, thickness, len, {
            color, emissive: color, emissiveStrength, alpha, unlit: true, additive, castShadow: false
        });
    }

    updateCamera() {
        const aspect = this.width / this.height;
        M4.perspective(this.proj, this.camFov, aspect, 0.5, 160);
        M4.lookAt(this.view, this.camPos, this.camTarget, [0, 1, 0]);
        M4.multiply(this.vp, this.proj, this.view);
        M4.invert(this.invVP, this.vp);

        // Directional light orthographic frustum centered on arena
        const s = 26;
        M4.ortho(this.lightProj, -s, s, -s, s, 2, 85);
        const d = this.sunDir;
        const dl = Math.hypot(d[0], d[1], d[2]) || 1;
        M4.lookAt(this.lightView, [-d[0]/dl * 38, -d[1]/dl * 38, -d[2]/dl * 38], [0, 0, 0], [0, 1, 0]);
        M4.multiply(this.lightVP, this.lightProj, this.lightView);
    }

    projectToScreen(wx, wy, wz) {
        const out = [0, 0, 0];
        const w = M4.transformPoint(out, this.vp, wx, wy, wz);
        if (w <= 0.01) return null;
        return {
            x: (out[0] * 0.5 + 0.5) * window.innerWidth,
            y: (1.0 - (out[1] * 0.5 + 0.5)) * window.innerHeight,
            z: out[2]
        };
    }

    screenToGround(clientX, clientY, planeY = 0.8) {
        const nx = (clientX / window.innerWidth) * 2 - 1;
        const ny = 1 - (clientY / window.innerHeight) * 2;
        const pNear = [0, 0, 0], pFar = [0, 0, 0];
        M4.transformPoint(pNear, this.invVP, nx, ny, -1);
        M4.transformPoint(pFar, this.invVP, nx, ny, 1);
        const dy = pFar[1] - pNear[1];
        if (Math.abs(dy) < 0.0001) return null;
        const t = (planeY - pNear[1]) / dy;
        if (t < 0) return null;
        return {
            x: pNear[0] + (pFar[0] - pNear[0]) * t,
            y: planeY,
            z: pNear[2] + (pFar[2] - pNear[2]) * t
        };
    }

    _drawItem(item) {
        const gl = this.gl;
        const m = item.m;
        const u = this.mainU;

        gl.uniformMatrix4fv(u.uModel, false, item.mat);
        const c = m.color || [1, 1, 1];
        const e = m.emissive || [0, 0, 0];
        gl.uniform3f(u.uColor, c[0], c[1], c[2]);
        gl.uniform3f(u.uEmissive, e[0], e[1], e[2]);
        gl.uniform1f(u.uEmissiveStrength, m.emissiveStrength !== undefined ? m.emissiveStrength : 1.0);
        gl.uniform1f(u.uRoughness, m.roughness !== undefined ? m.roughness : 0.42);
        gl.uniform1f(u.uMetalness, m.metalness !== undefined ? m.metalness : 0.55);
        gl.uniform1f(u.uAlpha, m.alpha !== undefined ? m.alpha : 1.0);
        gl.uniform1f(u.uUnlit, m.unlit ? 1.0 : 0.0);
        gl.uniform1f(u.uUseFloorTex, m.useFloorTex ? 1.0 : 0.0);
        gl.uniform1f(u.uTexScale, m.texScale !== undefined ? m.texScale : 1.0);
        gl.uniform1f(u.uReceiveShadow, m.receiveShadow === false ? 0.0 : 1.0);
        const rc = m.rimColor || [0, 0, 0];
        gl.uniform3f(u.uRimColor, rc[0], rc[1], rc[2]);
        gl.uniform1f(u.uRimStrength, m.rimStrength || 0.0);

        if (m.doubleSided) gl.disable(gl.CULL_FACE);
        else gl.enable(gl.CULL_FACE);

        gl.bindVertexArray(item.mesh.vao);
        gl.drawElements(gl.TRIANGLES, item.mesh.count, gl.UNSIGNED_SHORT, 0);
    }

    render() {
        const gl = this.gl;
        this.updateCamera();

        // -------- PASS 1: Shadow Map --------
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFBO);
        gl.viewport(0, 0, this.shadowSize, this.shadowSize);
        gl.clearColor(1, 1, 1, 1);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.enable(gl.DEPTH_TEST);
        gl.depthMask(true);
        gl.disable(gl.BLEND);
        gl.enable(gl.CULL_FACE);
        gl.cullFace(gl.BACK);

        gl.useProgram(this.shadowProg);
        gl.uniformMatrix4fv(this.shadowU.uLightVP, false, this.lightVP);
        for (const item of this.opaqueQueue) {
            if (item.m.castShadow === false) continue;
            gl.uniformMatrix4fv(this.shadowU.uModel, false, item.mat);
            gl.bindVertexArray(item.mesh.vao);
            gl.drawElements(gl.TRIANGLES, item.mesh.count, gl.UNSIGNED_SHORT, 0);
        }

        // -------- PASS 2: Main HDR Scene --------
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.sceneFBO.fbo);
        gl.viewport(0, 0, this.width, this.height);
        gl.clearColor(this.fogColor[0], this.fogColor[1], this.fogColor[2], 1);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

        gl.useProgram(this.mainProg);
        const u = this.mainU;
        gl.uniformMatrix4fv(u.uVP, false, this.vp);
        gl.uniformMatrix4fv(u.uLightVP, false, this.lightVP);
        gl.uniform3f(u.uCamPos, this.camPos[0], this.camPos[1], this.camPos[2]);
        gl.uniform3f(u.uSunDir, this.sunDir[0], this.sunDir[1], this.sunDir[2]);
        gl.uniform3f(u.uSunColor, this.sunColor[0], this.sunColor[1], this.sunColor[2]);
        gl.uniform3f(u.uSkyColor, this.skyColor[0], this.skyColor[1], this.skyColor[2]);
        gl.uniform3f(u.uGroundColor, this.groundColor[0], this.groundColor[1], this.groundColor[2]);
        gl.uniform3f(u.uFogColor, this.fogColor[0], this.fogColor[1], this.fogColor[2]);
        gl.uniform1f(u.uFogDensity, this.fogDensity);

        // Pack point lights
        const nl = Math.min(16, this.lights.length);
        for (let i = 0; i < nl; i++) {
            const l = this.lights[i];
            const o = i * 4;
            this.lightPosBuf[o] = l.x;
            this.lightPosBuf[o+1] = l.y;
            this.lightPosBuf[o+2] = l.z;
            this.lightPosBuf[o+3] = l.range;
            this.lightColBuf[o] = l.r;
            this.lightColBuf[o+1] = l.g;
            this.lightColBuf[o+2] = l.b;
            this.lightColBuf[o+3] = l.intensity;
        }
        gl.uniform1i(u.uNumLights, nl);
        if (nl > 0) {
            gl.uniform4fv(this.mainULightPos, this.lightPosBuf);
            gl.uniform4fv(this.mainULightCol, this.lightColBuf);
        }

        // Bind textures
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, this.shadowTex);
        gl.uniform1i(u.uShadowMap, 0);

        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, this.floorTex.albedo);
        gl.uniform1i(u.uFloorAlbedo, 1);

        gl.activeTexture(gl.TEXTURE2);
        gl.bindTexture(gl.TEXTURE_2D, this.floorTex.emissive);
        gl.uniform1i(u.uFloorEmissive, 2);

        // Opaque objects
        gl.enable(gl.DEPTH_TEST);
        gl.depthMask(true);
        gl.disable(gl.BLEND);
        for (const item of this.opaqueQueue) this._drawItem(item);

        // Alpha objects
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.depthMask(false);
        for (const item of this.alphaQueue) this._drawItem(item);

        // Additive glow objects
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
        for (const item of this.additiveQueue) this._drawItem(item);

        gl.depthMask(true);
        gl.disable(gl.BLEND);
        gl.disable(gl.DEPTH_TEST);
        gl.disable(gl.CULL_FACE);

        // -------- PASS 3: Bright-Pass Extraction --------
        const b0 = this.bloomFBO[0], b1 = this.bloomFBO[1];
        gl.bindFramebuffer(gl.FRAMEBUFFER, b0.fbo);
        gl.viewport(0, 0, b0.w, b0.h);
        gl.useProgram(this.brightProg);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, this.sceneFBO.tex);
        gl.uniform1i(this.brightU.uTex, 0);
        gl.uniform1f(this.brightU.uThreshold, this.useHDR ? 0.78 : 0.55);
        gl.bindVertexArray(this.quadVAO);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

        // -------- PASS 4: Separable Gaussian Blur (2 iterations) --------
        gl.useProgram(this.blurProg);
        gl.uniform1i(this.blurU.uTex, 0);
        for (let iter = 0; iter < 2; iter++) {
            // Horizontal
            gl.bindFramebuffer(gl.FRAMEBUFFER, b1.fbo);
            gl.bindTexture(gl.TEXTURE_2D, b0.tex);
            gl.uniform2f(this.blurU.uDir, (1.4 + iter * 0.9) / b0.w, 0);
            gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
            // Vertical
            gl.bindFramebuffer(gl.FRAMEBUFFER, b0.fbo);
            gl.bindTexture(gl.TEXTURE_2D, b1.tex);
            gl.uniform2f(this.blurU.uDir, 0, (1.4 + iter * 0.9) / b0.h);
            gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        }

        // -------- PASS 5: Composite + ACES Tone Map + Effects --------
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.viewport(0, 0, this.width, this.height);
        gl.useProgram(this.compProg);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, this.sceneFBO.tex);
        gl.uniform1i(this.compU.uScene, 0);
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, b0.tex);
        gl.uniform1i(this.compU.uBloom, 1);
        gl.uniform1f(this.compU.uBloomStrength, this.bloomStrength);
        gl.uniform1f(this.compU.uExposure, this.exposure);
        gl.uniform1f(this.compU.uChromatic, this.chromatic);
        gl.uniform1f(this.compU.uDamageFlash, this.damageFlash);
        gl.uniform1f(this.compU.uNovaFlash, this.novaFlash);
        gl.uniform1f(this.compU.uTime, this.time);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

        gl.bindVertexArray(null);
    }
}

window.Engine3D = Engine3D;
window.M4 = M4;
