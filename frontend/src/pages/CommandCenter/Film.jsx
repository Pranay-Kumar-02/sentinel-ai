// The opening picture as a film, taken from the live scene (art/film.js). It plays when motion is
// on but the browser cannot draw: a film needs no graphics chip. It rests while it is off screen.

import { useEffect, useRef } from "react";
import film from "../../assets/taken/hero.webm";
import { STILLS } from "./stills";

export default function Film() {
    const box = useRef(null);
    useEffect(() => {
        const el = box.current;
        // A phone that saves power refuses to play; the first picture then stays.
        const watch = new IntersectionObserver((seen) => { if (seen.at(-1).isIntersecting) el.play()?.catch(() => {}); else el.pause(); });
        watch.observe(el);
        return () => watch.disconnect();
    }, []);
    return <video ref={box} src={film} poster={STILLS.hero} width="960" height="800" muted loop autoPlay playsInline disablePictureInPicture />;
}
