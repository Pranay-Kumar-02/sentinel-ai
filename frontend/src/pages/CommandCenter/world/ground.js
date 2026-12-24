// The floor: worn concrete from Poly Haven that mirrors the lock as a damp floor does.
// The mirror picture is small and gets softer where the floor is rough.

import { CircleGeometry, HalfFloatType, LinearMipmapLinearFilter, Matrix4, Mesh, MeshStandardMaterial, PerspectiveCamera, RepeatWrapping, Vector3, WebGLRenderTarget } from "three";
import { FLOOR } from "../cloth";
import { folded } from "./materials";

export const MIRRORED = 1;
const HALF = new Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);

export function createGround({ color, normal, rough }) {
    for (const t of [color, normal, rough]) { t.wrapS = t.wrapT = RepeatWrapping; t.repeat.set(7, 7); }
    const target = new WebGLRenderTarget(512, 256, { type: HalfFloatType, generateMipmaps: true, minFilter: LinearMipmapLinearFilter });
    const eye = new PerspectiveCamera(), at = new Vector3(), ahead = new Vector3(), up = new Vector3();
    eye.layers.set(MIRRORED);
    const share = { uMirror: { value: target.texture }, uMirrorAt: { value: new Matrix4() }, uWet: { value: 0 }, uFade: { value: 1 }, uPool: { value: new Vector3() } };
    const material = new MeshStandardMaterial({ map: color, normalMap: normal, roughnessMap: rough, roughness: 0.95, metalness: 0, transparent: true, color: 0x59646b });
    material.name = "floor";
    material.normalScale.set(0.7, 0.7);
    folded(material, (s) => {
        Object.assign(s.uniforms, share);
        s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vHere;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvHere = (modelMatrix * vec4(position, 1.0)).xyz;");
        s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vHere; uniform sampler2D uMirror; uniform mat4 uMirrorAt; uniform float uWet, uFade; uniform vec3 uPool;")
            .replace("#include <map_fragment>", "#include <map_fragment>\nfloat grey = dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1)); diffuseColor.rgb = mix(vec3(grey), diffuseColor.rgb, 0.12) * vec3(0.55, 0.62, 0.68);")
            .replace("#include <aomap_fragment>", "reflectedLight.directSpecular *= 0.22; reflectedLight.indirectSpecular *= 0.16; reflectedLight.indirectDiffuse *= 0.36;")
            .replace("#include <opaque_fragment>", `
            vec4 p = uMirrorAt * vec4(vHere, 1.0);
            vec3 tilt = normal - normalize(vNormal);
            vec2 uv = p.xy / p.w + tilt.xy * 0.045;
            float dull = roughnessFactor, wet = smoothstep(0.80, 0.42, dull), fres = 0.10 + 0.90 * pow(1.0 - max(dot(normal, normalize(vViewPosition)), 0.0), 4.0);
            vec3 seen = unfold(textureLod(uMirror, uv, 1.2 + dull * 4.2).rgb);
            outgoingLight += seen * fres * (0.16 + 0.95 * wet) * uWet;
            float r = length(vHere.xz - uPool.xz);
            outgoingLight *= 0.22 + 0.95 * exp(-r * r * 0.16);
            diffuseColor.a *= smoothstep(8.4, 2.6, r) * uFade;
            #include <opaque_fragment>`);
    });
    const mesh = new Mesh(new CircleGeometry(9, 64).rotateX(-Math.PI / 2), material);
    mesh.position.y = FLOOR;
    mesh.receiveShadow = true;

    return {
        mesh, share,
        size(w, h) { target.setSize(Math.max(64, Math.round(w / 3)), Math.max(64, Math.round(h / 3))); },
        /** Draws what the floor mirrors: only what is on the layer MIRRORED. */
        mirror(renderer, scene, camera) {
            at.setFromMatrixPosition(camera.matrixWorld);
            camera.getWorldDirection(ahead).add(at);
            up.set(0, 1, 0).applyQuaternion(camera.quaternion);
            for (const v of [at, ahead]) v.y = 2 * FLOOR - v.y;
            up.y *= -1;
            eye.up.copy(up); eye.position.copy(at); eye.lookAt(ahead); eye.updateMatrixWorld();
            // The mirrored view is flipped sideways; the projection flips it back.
            eye.projectionMatrix.copy(camera.projectionMatrix);
            eye.projectionMatrix.elements[8] *= -1;
            eye.projectionMatrixInverse.copy(eye.projectionMatrix).invert();
            share.uMirrorAt.value.copy(HALF).multiply(eye.projectionMatrix).multiply(eye.matrixWorldInverse);
            const shadows = renderer.shadowMap.autoUpdate;
            renderer.shadowMap.autoUpdate = false;
            renderer.setRenderTarget(target); renderer.clear(); renderer.render(scene, eye);
            renderer.shadowMap.autoUpdate = shadows;
        },
        dispose() { target.dispose(); mesh.geometry.dispose(); material.dispose(); },
    };
}
