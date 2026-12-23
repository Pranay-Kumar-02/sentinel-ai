const FILES = import.meta.glob("../../assets/objects/*.webp", { eager: true, query: "?url", import: "default" });

export const objectUrl = (name) => FILES[`../../assets/objects/${name}.webp`];

/** The object that stands for a page. Pages without their own get the shield. */
export function objectOf(path) {
    const name = path.slice(1);
    return objectUrl(name) ? name : "shield";
}
