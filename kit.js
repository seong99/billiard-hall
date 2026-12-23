// 여러 곳에서 쓰는 3D 도구
import * as T from './three.module.min.js';
export { T };
export const BED = 0.8; // 당구대 바닥 높이
export const pos = (x, y, z = 0) => new T.Vector3(x, BED + z, -y);
export const std = (color, roughness = 0.7, metalness = 0, more = {}) => new T.MeshStandardMaterial({ color, roughness, metalness, ...more });
export function paint(w, h, draw, repeat) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8;
  if (repeat) { t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(...repeat); }
  return t;
}
export const mesh = (geo, mat, x = 0, y = 0, z = 0, cast = true) => {
  const m = new T.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = cast; m.receiveShadow = true; return m;
};
export const box = (w, h, d, mat, x, y, z, cast) => mesh(new T.BoxGeometry(w, h, d), mat, x, y, z, cast);
export const rnd = (a, b) => a + Math.random() * (b - a);

