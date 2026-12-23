// One of Sentinel's 3D objects. They are pictures rendered from art/objects.js,
// so a page shows depth without loading a 3D engine.

import { objectUrl } from "./files";
import "./object3d.css";

export default function Object3D({ name, eager = false }) {
    return <img src={objectUrl(name)} width="600" height="600" decoding="async" loading={eager ? "eager" : "lazy"} fetchPriority={eager ? "high" : undefined} draggable="false" alt="" className="obj" />;
}
