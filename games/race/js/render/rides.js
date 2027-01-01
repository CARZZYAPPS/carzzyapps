// What stands at the end of a stretch on a trip, and flies away once you've jumped off it. (The stretch on top of it is decks.js.)
import * as THREE from "three";
import { makeCraft } from "./craft.js";
import { RIDES } from "../engine/data.js";

export class Rides {
  constructor(race) {
    this.race = race;
    this.list = race.legs.filter((l) => l.ride || l.craft).map((leg) => {
      const next = race.legs[leg.i + 1], put = leg.ride ? leg.track.point(leg.to, 0) : next.track.point(next.from, 0), c = makeCraft(leg.ride || leg.craft === "plane" ? leg.kind : "ship");
      c.node.position.set(put.x, put.y, put.z); c.node.rotation.set(0, put.yaw, 0, "YXZ"); c.fire(0);
      if (leg.craft) { c.node.scale.setScalar(2.4); c.fold(); c.node.visible = false; }
      return { leg, c, put, at: leg.ride ? leg.at : next.at };
    });
  }
  // What's in each place.
  fill(world, at) { for (const o of this.list) if (o.at === at) world.root.add(o.c.node); }
  clear() { for (const o of this.list) o.c.node.removeFromParent(); }
  get nodes() { return this.list.map((o) => o.c.node); }
  move(time, dt) {
    const m = this.race.me;
    for (const { leg, c, put } of this.list) {
      const n = c.node;
      if (leg.ride) { n.visible = m.leg <= leg.i; if (n.visible) c.run(0.2, time, dt); continue; }
      // past on the left and off, just after you've jumped
      const t = m.leg === leg.i + 1 && m.fall ? m.air : 99, Q = RIDES[leg.craft];
      n.visible = t < 7; if (!n.visible) continue;
      const far = 75 + (Q.speed + 20) * t + 10 * t * t, side = 36 + 16 * t, a = put.yaw;
      n.position.set(put.x + Math.sin(a) * far + Math.cos(a) * side, put.y + Q.drop + 2 + 1.5 * t + 1.5 * t * t, put.z + Math.cos(a) * far - Math.sin(a) * side); n.rotation.set(-Math.min(0.3, 0.05 + t * 0.1), a + 0.08 * t, -0.16 * t);
      c.fire(leg.craft === "plane" ? 0 : 1); c.run(0.8, time, dt);
    }
  }
}
