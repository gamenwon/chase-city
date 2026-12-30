// Development tool: contact sheets of the STARTER proposals (same camera,
// light and ground for all), as data URLs. Driven from a browser script.
import * as THREE from "three";
import { Stage, makeRenderer, VIEWS, aim } from "../preview/starter/stage.js";
import { loadStarter } from "../render/starter/model.js";
let st = null, r = null;
export async function sheet({ ids = ["old", "retro"], views = ["quarter", "front", "side", "rear", "back", "top"], w = 480, h = 330, fov = 26, dist = 9, custom = null, target } = {}) {
  await Promise.all(ids.map(loadStarter));
  r ||= makeRenderer(undefined, { preserveDrawingBuffer: true });
  st ||= new Stage(r);
  r.setSize(w * views.length, h * ids.length);
  r.setScissorTest(true);
  const cam = new THREE.PerspectiveCamera(fov, w / h, 0.1, 80);
  ids.forEach((id, row) => {
    st.show(id);
    views.forEach((v, col) => {
      const q = custom?.[v] || VIEWS[v];
      aim(cam, q.az, q.el, q.dist || dist, target ? new THREE.Vector3(...target) : undefined);
      r.setViewport(col * w, (ids.length - 1 - row) * h, w, h);
      r.setScissor(col * w, (ids.length - 1 - row) * h, w, h);
      r.render(st.scene, cam);
    });
  });
  return r.domElement.toDataURL("image/png");
}
