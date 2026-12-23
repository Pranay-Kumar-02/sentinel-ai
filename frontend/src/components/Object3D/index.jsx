// One of Sentinel's 3D objects. They are pictures rendered from art/objects.js,
// so a page shows depth without loading a 3D engine. The colour follows the theme.

import { objectUrl } from "./files";
import "./object3d.css";

export default function Object3D({ name, sizes = "320px", eager = false, className = "" }) {
    const set = [320, 640, 960].filter((w) => objectUrl(name, w)).map((w) => `${objectUrl(name, w)} ${w}w`).join(", ");
    return <img className={`obj ${className}`} src={objectUrl(name, 640)} srcSet={set} sizes={sizes} width="640" height="640" alt="" draggable="false" decoding="async" loading={eager ? "eager" : "lazy"} fetchPriority={eager ? "high" : undefined} />;
}
