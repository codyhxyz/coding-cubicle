import * as THREE from "three";
import { groundAt } from "../bridge/floor.ts";
import type { Part, Vec } from "./kit.ts";

/** What you've thrown out of your paw: it flies, bounces, and a moment later nobody has to sweep it up. */

/** Seconds it's around, and metres a second a balloon goes up. */
const LASTS = 1.6, RISE = 1.25;

type Thrown = { part: Part; at: THREE.Vector3; by: THREE.Vector3; age: number; size: number; floats: boolean; gone?: () => void };

export class Litter {
  private live: Thrown[] = [];

  /** `from` and `by` are seen from your eyes: across, up, and minus is ahead. `size` is how big it was in your paw, which is much closer to you than anything else. */
  throw(part: Part, camera: THREE.Camera, { from, by, size = 1, floats = false, gone }: { from: Vec; by: Vec; size?: number; floats?: boolean; gone?: () => void }) {
    const ahead = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
    const turn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(-ahead.x, -ahead.z));
    this.live.push({ part, size, floats, age: 0, at: new THREE.Vector3(...from).applyMatrix4(camera.matrixWorld), by: new THREE.Vector3(...by).applyQuaternion(turn), ...(gone && { gone }) });
  }

  animate(dt: number) {
    this.live = this.live.filter((thrown) => {
      const { part: { node }, part, at, by, floats, size } = thrown;
      const age = (thrown.age += dt);
      if (age >= LASTS) {
        part.remove();
        thrown.gone?.();
        return false;
      }
      if (floats) by.y += (RISE - by.y) * (1 - Math.exp(-dt * 4));
      else by.y -= 9.8 * dt;
      at.addScaledVector(by, Math.min(dt, 0.1));
      const floor = groundAt(at.x, at.z) + 0.03;
      if (at.y < floor) {
        at.y = floor;
        by.set(by.x * 0.45, by.y < -1 ? -by.y * 0.3 : 0, by.z * 0.45);
      }
      node.position.copy(at);
      if (floats) node.rotation.set(0, 0, Math.sin(age * 5) * 0.08);
      else node.rotation.set(at.x * 9, 0, at.z * 9);
      const grown = size + (1 - size) * Math.min(1, Math.max(0, age - 0.25) / 0.3); // once it has left your view
      node.scale.setScalar(grown * (floats ? 1 : Math.max(0.001, Math.min(1, (LASTS - age) / 0.25))));
      return true;
    });
  }
}
