// Films the opening picture of the home page as a loop without a seam: the camera sways once round
// its place and two waves cross the shield. The film stands in when a browser cannot draw the live
// scene. For the bench art/world.html; how to use it is in README.md. `webm` is the package webm-muxer.

const TURN = Math.PI * 2, WAVES = [0.19, 0.5]; // when a wave starts; each takes 3 seconds

/** Returns the film as a Blob. `samples`: how many pictures are averaged for each one of the film. */
export async function film(world, show, webm, { seconds = 9, fps = 30, width = 960, height = 800, bitrate = 1.3e6, samples = 4 } = {}) {
    const from = world.renderer.domElement, small = new OffscreenCanvas(width, height), ink = small.getContext("2d", { alpha: false });
    ink.imageSmoothingQuality = "high";
    const box = new webm.Muxer({ target: new webm.ArrayBufferTarget(), video: { codec: "V_VP9", width, height, frameRate: fps } });
    let broken = null;
    const encoder = new VideoEncoder({ output: (chunk, meta) => box.addVideoChunk(chunk, meta), error: (e) => { broken = e; } });
    encoder.configure({ codec: "vp09.00.31.08", width, height, bitrate, framerate: fps, latencyMode: "quality" });
    const all = Math.round(seconds * fps), beats = WAVES.map((k) => Math.round(k * all));
    show();
    const { yaw, pitch, far } = world.rig;
    for (let i = 0; i < all; i++) {
        const a = (i / all) * TURN;
        Object.assign(world.rig, { sway: 0, yaw: yaw + Math.sin(a) * 0.17, pitch: pitch + Math.sin(a * 2) * 0.022, far: far - (1 - Math.cos(a)) * 0.07 });
        world.busy(beats.includes(i)); // one step of it sends one wave
        world.touch();
        world.frame(1 / fps, false);
        if (samples) world.polish(samples);
        ink.drawImage(from, 0, 0, width, height);
        const picture = new VideoFrame(small, { timestamp: Math.round((i / fps) * 1e6), duration: Math.round(1e6 / fps) });
        encoder.encode(picture, { keyFrame: i === 0 });
        picture.close();
        while (encoder.encodeQueueSize > 4) await new Promise((r) => { setTimeout(r, 4); });
        if (broken) throw broken;
    }
    await encoder.flush();
    box.finalize();
    return new Blob([box.target.buffer], { type: "video/webm" });
}
