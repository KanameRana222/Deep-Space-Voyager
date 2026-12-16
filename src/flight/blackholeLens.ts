import raw from './blackholeLens.glsl?raw';
import { COMMON_HEADER } from '../engine/shaders/common.glsl.ts';

/** World-space Schwarzschild lensing pass for flight-mode OMEGA. */
export const blackholeLensFragment = `precision highp float;\n${COMMON_HEADER}\n${raw}`;

export const blackholeLensVertex = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;
