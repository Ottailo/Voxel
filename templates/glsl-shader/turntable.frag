precision highp float;

uniform float uTime;
varying vec2 vUv;

void main() {
  vec2 p = vUv - 0.5;
  float r = length(p);
  float wave = 0.5 + 0.5 * sin(r * 16.0 - uTime * 2.0);
  vec3 col = mix(vec3(0.03, 0.05, 0.09), vec3(0.22, 0.74, 0.97), wave * smoothstep(0.65, 0.1, r));
  gl_FragColor = vec4(col, 1.0);
}
