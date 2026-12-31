import * as THREE from "three";
import { overheadAt } from "../bridge/floor.ts";
import type { Part, Vec } from "./kit.ts";
import { sounds } from "./sounds.ts";

/** Balloons you've let go of. They go up to the ceiling and stay there, up against each other if need be. Where there's only sky, they're gone. */

/** Metres from the end of its string to its top, and how far apart two of them are at least. */
export const LONG = 0.765, APART = 0.25;
/** Metres a second it goes up in the end, and how high is out of sight. */
const RISE = 1.25, SIGHT = 45;
/** More than this and the oldest one pops. */
const MOST = 60;
const UP = new THREE.Vector3(0, 1, 0);

type Loose = { part: Part; at: THREE.Vector3; by: THREE.Vector3; age: number; size: number; up: boolean };

export class Balloons {
  readonly loose: Loose[] = [];

  /** Never quite the same way twice, or a bunch of them would end up in a row. `from` is seen from your eyes, and `size` is how big it was in your paw: that's much closer to you than anything else. */
  release(part: Part, camera: THREE.Camera, from: Vec, size: number) {
    const ahead = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion).setY(0).normalize();
    this.loose.push({ part, size, age: 0, up: false, at: new THREE.Vector3(...from).applyMatrix4(camera.matrixWorld), by: ahead.applyAxisAngle(UP, (Math.random() - 0.5) * 1.2).setY(0.35) });
    if (this.loose.length <= MOST) return;
    this.loose.shift()!.part.remove();
    sounds.pop();
  }

  animate(dt: number) {
    const step = Math.min(dt, 0.1);
    for (const balloon of [...this.loose]) {
      const { part, at, by, size } = balloon;
      const age = (balloon.age += step);
      by.x *= Math.exp(-step * 1.1);
      by.z *= Math.exp(-step * 1.1);
      by.y += (RISE - by.y) * (1 - Math.exp(-step * 4));
      // Not under a lower ceiling than the one it's already up at.
      if (at.y + LONG > overheadAt(at.x + by.x * step, at.z + by.z * step)) by.x = by.z = 0;
      at.addScaledVector(by, step);
      const top = overheadAt(at.x, at.z) - LONG;
      if (at.y >= top) {
        at.y = top;
        if (!balloon.up) sounds.bump();
        balloon.up = true;
        by.y *= by.y > 0.3 ? -0.4 : 0; // it bounces a little
      }
      if (at.y > SIGHT) {
        part.remove();
        this.loose.splice(this.loose.indexOf(balloon), 1);
        continue;
      }
      const grown = size + (1 - size) * Math.min(1, age / 0.9);
      part.node.position.copy(at);
      part.node.scale.setScalar(grown);
      // It sways on its way up, and hangs still in the end.
      part.node.rotation.set(0, 0, Math.sin(age * 4) * 0.09 * Math.exp(-age * 0.35));
    }
    this.makeRoom(step);
  }

  /** Two in the same place nudge each other aside. */
  private makeRoom(step: number) {
    this.loose.forEach((a, i) => this.loose.slice(i + 1).forEach((b, n) => {
      const [dx, dz] = [b.at.x - a.at.x, b.at.z - a.at.z], away = Math.hypot(dx, dz);
      if (away >= APART || Math.abs(a.at.y - b.at.y) > APART) return;
      const [x, z] = away > 0.001 ? [dx / away, dz / away] : [Math.sin(i + n * 2.4), Math.cos(i + n * 2.4)];
      const push = ((APART - away) / 2) * (1 - Math.exp(-step * 8));
      for (const [one, way] of [[a, -1], [b, 1]] as const) {
        const [nx, nz] = [one.at.x + x * push * way, one.at.z + z * push * way];
        if (overheadAt(nx, nz) >= one.at.y + LONG - 0.001) Object.assign(one.at, { x: nx, z: nz });
      }
    }));
  }
}
