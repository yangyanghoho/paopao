// 特效：泡泡（子弹、爆开的泡泡圈）、彩色纸屑、圆形影子
import * as THREE from "three";

const bubbleVS = `
attribute float aAlpha;
varying vec3 vN; varying vec3 vV; varying vec3 vC; varying float vA;
void main() {
  vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  vN = normalize(mat3(modelViewMatrix * instanceMatrix) * normal);
  vV = normalize(-mv.xyz);
  #ifdef USE_INSTANCING_COLOR
  vC = instanceColor;
  #else
  vC = vec3(1.0);
  #endif
  vA = aAlpha;
  gl_Position = projectionMatrix * mv;
}`;
const bubbleFS = `
uniform float uTime; uniform float uGlow;
varying vec3 vN; varying vec3 vV; varying vec3 vC; varying float vA;
void main() {
  vec3 n = normalize(vN);
  float f = 1.0 - clamp(dot(n, vV), 0.0, 1.0);
  float rim = pow(f, 2.2);
  // 肥皂泡的彩虹边
  vec3 iri = 0.5 + 0.5 * cos(6.2831 * (f * 1.3 + uTime * 0.25 + vec3(0.0, 0.33, 0.67)));
  vec3 col = mix(vC, iri, rim * 0.45) + vec3(1.0) * pow(max(dot(n, normalize(vec3(-0.45, 0.6, 0.65))), 0.0), 36.0) * 1.3;
  col += vC * uGlow;
  float a = (0.38 + rim * 0.62) * vA;
  gl_FragColor = vec4(col, a);
}`;

export function createFx(scene, cap = { bubbles: 420, confetti: 480 }) {
  const U = { uTime: { value: 0 }, uGlow: { value: 0.25 } };
  const mat = new THREE.ShaderMaterial({ uniforms: U, vertexShader: bubbleVS, fragmentShader: bubbleFS, transparent: true, depthWrite: false });
  const geo = new THREE.IcosahedronGeometry(1, 2);
  const alpha = new THREE.InstancedBufferAttribute(new Float32Array(cap.bubbles), 1);
  geo.setAttribute("aAlpha", alpha);
  const bubbles = new THREE.InstancedMesh(geo, mat, cap.bubbles);
  bubbles.frustumCulled = false; bubbles.count = 0;
  bubbles.setColorAt(0, new THREE.Color(1, 1, 1));
  bubbles.renderOrder = 5;
  scene.add(bubbles);

  const cGeo = new THREE.PlaneGeometry(0.16, 0.1);
  const cMat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  const confetti = new THREE.InstancedMesh(cGeo, cMat, cap.confetti);
  confetti.frustumCulled = false; confetti.count = 0;
  confetti.setColorAt(0, new THREE.Color(1, 1, 1));
  scene.add(confetti);

  const shGeo = new THREE.CircleGeometry(1, 20).rotateX(-Math.PI / 2);
  const shMat = new THREE.MeshBasicMaterial({ color: 0x5a2060, transparent: true, opacity: 0.22, depthWrite: false });
  const shadows = new THREE.InstancedMesh(shGeo, shMat, 64);
  shadows.frustumCulled = false; shadows.count = 0; shadows.renderOrder = 1;
  scene.add(shadows);

  const dummy = new THREE.Object3D(), col = new THREE.Color();
  const pops = [];       // 爆开的泡泡：{x,y,z,s,life,max,c}
  const bits = [];       // 纸屑：{x,y,z,vx,vy,vz,rx,ry,life,c}
  const CONF = ["#ff6fb5", "#4fe3c1", "#a98bff", "#ffd84d", "#6cc8ff", "#ffffff", "#ff9a5c"].map((c) => new THREE.Color(c));

  return {
    U,
    pop(x, y, z, size, color, life = 0.35) { if (pops.length < 120) pops.push({ x, y, z, s: size, life, max: life, c: new THREE.Color(color) }); },
    confetti(x, y, z, n, speed = 5, colors = CONF) {
      for (let i = 0; i < n && bits.length < cap.confetti; i++) {
        const a = Math.random() * 6.283, e = Math.random() * 1.2 + 0.2, v = speed * (0.4 + Math.random() * 0.8);
        bits.push({ x, y, z, vx: Math.cos(a) * Math.cos(e) * v, vy: Math.sin(e) * v + 2, vz: Math.sin(a) * Math.cos(e) * v,
          rx: Math.random() * 6, ry: Math.random() * 6, sp: (Math.random() - 0.5) * 18, life: 0.9 + Math.random() * 0.9, c: colors[Math.floor(Math.random() * colors.length)] });
      }
    },
    // 每帧：projectiles = [{x,y,z,r,c}]，shadowList = [{x,y,z,r}]
    update(dt, projectiles, shadowList, groundAt) {
      U.uTime.value += dt;
      let n = 0;
      for (const p of projectiles) {
        if (n >= cap.bubbles) break;
        dummy.position.set(p.x, p.y, p.z); dummy.scale.setScalar(p.r); dummy.rotation.set(0, 0, 0); dummy.updateMatrix();
        bubbles.setMatrixAt(n, dummy.matrix); bubbles.setColorAt(n, p.c); alpha.array[n] = 1; n++;
      }
      for (let i = pops.length - 1; i >= 0; i--) {
        const p = pops[i]; p.life -= dt;
        if (p.life <= 0) { pops[i] = pops[pops.length - 1]; pops.pop(); continue; }
        if (n >= cap.bubbles) continue;
        const k = 1 - p.life / p.max;
        dummy.position.set(p.x, p.y, p.z); dummy.scale.setScalar(p.s * (0.6 + k * 1.1)); dummy.updateMatrix();
        bubbles.setMatrixAt(n, dummy.matrix); bubbles.setColorAt(n, p.c); alpha.array[n] = (1 - k) * 0.9; n++;
      }
      bubbles.count = n;
      bubbles.instanceMatrix.needsUpdate = true; if (bubbles.instanceColor) bubbles.instanceColor.needsUpdate = true; alpha.needsUpdate = true;

      let m = 0;
      for (let i = bits.length - 1; i >= 0; i--) {
        const b = bits[i]; b.life -= dt;
        if (b.life <= 0) { bits[i] = bits[bits.length - 1]; bits.pop(); continue; }
        b.vy -= 9 * dt; b.vx *= 1 - 1.5 * dt; b.vz *= 1 - 1.5 * dt; if (b.vy < -2.5) b.vy = -2.5;   // 纸屑飘落
        b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; b.rx += b.sp * dt; b.ry += b.sp * 0.7 * dt;
        const g = groundAt(b.x, b.z);
        if (b.y < g + 0.02) { b.y = g + 0.02; b.vx = b.vz = 0; b.vy = 0; b.sp = 0; }
        dummy.position.set(b.x, b.y, b.z); dummy.rotation.set(b.rx, b.ry, 0); dummy.scale.setScalar(Math.min(1, b.life * 2)); dummy.updateMatrix();
        confetti.setMatrixAt(m, dummy.matrix); confetti.setColorAt(m, b.c); m++;
      }
      confetti.count = m; confetti.instanceMatrix.needsUpdate = true; if (confetti.instanceColor) confetti.instanceColor.needsUpdate = true;

      let s = 0;
      for (const o of shadowList) {
        if (s >= 64) break;
        dummy.position.set(o.x, o.y + 0.03, o.z); dummy.rotation.set(0, 0, 0); dummy.scale.set(o.r, 1, o.r); dummy.updateMatrix();
        shadows.setMatrixAt(s++, dummy.matrix);
      }
      shadows.count = s; shadows.instanceMatrix.needsUpdate = true;
    },
    clear() { pops.length = 0; bits.length = 0; },
    setNight(on) { U.uGlow.value = on ? 0.6 : 0.25; },
    col,
  };
}
