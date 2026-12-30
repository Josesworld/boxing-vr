// The retro look: each fighter drawn as glowing grid lines over a solid black body. The lines come from a coarse grid
// stored on every sculpted surface (the aGrid attribute), so they follow the body as it moves and hidden lines stay hidden.
// As a fighter takes punishment the lines dim, and when badly hurt they flicker.
import * as THREE from 'three';

export const WIRE_TIME = { value: 0 };
export const LINE = { blue: 0x4f9dff, red: 0xff5346 };

export function wireMaterial(color, hurt, opts = {}) {
  const m = new THREE.MeshBasicMaterial({ color: 0x000000, side: opts.double ? THREE.DoubleSide : THREE.FrontSide });
  m.toneMapped = false;
  m.onBeforeCompile = sh => {
    sh.uniforms.uLine = { value: new THREE.Color(color) }; sh.uniforms.uHurt = hurt; sh.uniforms.uTime = WIRE_TIME;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aGrid; varying vec2 vGrid;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGrid = aGrid;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uLine; uniform float uHurt; uniform float uTime; varying vec2 vGrid;')
      .replace('#include <color_fragment>', `#include <color_fragment>
      {
        vec2 fw = max(fwidth(vGrid), vec2(1e-5)), d = abs(fract(vGrid - 0.5) - 0.5) / fw;
        vec2 on = (1.0 - smoothstep(0.7, 1.7, d)) * (1.0 - smoothstep(0.22, 0.45, fw));      // lines fade out where they would crowd together
        float flick = step(0.6, fract(sin(floor(uTime * 13.0) * 91.7) * 43758.5)) * smoothstep(0.45, 0.9, uHurt);
        diffuseColor.rgb = uLine * max(on.x, on.y) * (1.0 - uHurt * (0.4 + 0.4 * flick));
      }`);
  };
  return m;
}
// what is left of the mannequin (the feet) has no grid, so it is drawn as plain triangle edges
export const wireFeet = color => { const m = new THREE.MeshBasicMaterial({ color, wireframe: true }); m.toneMapped = false; return m; };
