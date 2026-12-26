// The live hall: the globe with every attack as a ray, and round it what the rays mean.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAttacks } from "../../../hooks/useAttacks";
import { useMotionReduced } from "../../../hooks/useMotionReduced";
import { usePhone } from "../../../hooks/usePhone";
import { attackWords, bandOf, BANDS, clockTime, matches, minuteView, number, routeWords, serviceName, worst } from "../../../utils/attacks";
import { countryName } from "../../../utils/watch";
import FlatMap from "../FlatMap";
import Globe from "./Globe";
import "./hall.css";

const secs = () => Date.now() / 1000, NONE = minuteView([]), EVERY = 1150;

/** The most serious attack of each of the last seconds, newest first. */
const secondsBefore = (all, at) => [1, 2, 3, 4, 5, 6, 7, 8].map((k) => worst(all.filter((a) => a.t <= at - k && a.t > at - k - 1))).filter(Boolean);

/** How the globe stands: between the two columns, or by itself on a narrow screen. free: where its names may go. */
function layout(w, h) {
    if (w / h < 1.25) return { far: Math.max(6.6, 1.17 / (Math.tan((12.5 * Math.PI) / 180) * (w / h))), aim: -0.12, sx: 0, free: [4, w - 4] };
    return { far: 6.6 / Math.min(1, (0.19 * w) / (0.36 * h)), aim: -0.15, sx: 0, free: [w * 0.3, w * 0.72 - 24] };
}

/** Where the flat map stands: between the same two columns. */
const between = (w) => (w > 976 ? [w * 0.3, w * 0.72] : null);

function Row({ a, onChoose }) {
    return (
        <>
            <span className="hall-time">{clockTime(a.t)}</span>
            <i className="ns-diamond" data-band={bandOf(a.level)} aria-hidden="true" />
            <span>
                <button type="button" onClick={() => onChoose(a.from)}>{routeWords(a)}</button>
                <small>{attackWords(a.kind)}{a.product ? `, ${a.product.replace(/ \(.*\)$/, "")}` : a.service ? `, ${serviceName(a.service)}` : ""}{a.cve ? `, ${a.cve}` : ""}</small>
            </span>
        </>
    );
}

/** What is known of one country, from the last minute and the last day. */
function Place({ code, all, ago, day, onClose }) {
    const out = minuteView(all.filter((a) => a.from === code)), into = all.filter((a) => a.to === code).length, whole = day?.countries?.find((c) => c.key === code);
    const facts = [
        [`Attacks from here, last ${ago}`, number(out.count)],
        into > 0 && [`Attacks on decoys here, last ${ago}`, number(into)],
        whole && ["Events from here, 24 hours", number(whole.n)],
        whole?.addresses > 0 && ["Addresses, 24 hours", number(whole.addresses)],
        out.kinds[0] && ["Tried most", out.kinds[0][0]],
        out.networks[0] && ["Network seen most", out.networks[0][0]],
    ].filter(Boolean);
    return (
        <section className="ns-lit hall-place" aria-label={countryName(code)}>
            <h2>{countryName(code)}</h2>
            <dl className="ns-facts">{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
            <button type="button" className="ns-link" onClick={onClose}>Show all countries</button>
        </section>
    );
}

export default function Hall({ day }) {
    const [seen, setSeen] = useState(true), [scene, setScene] = useState("loading");
    const { player, state, error } = useAttacks(seen);
    const still = useMotionReduced(), phone = usePhone();
    const [place, setPlace] = useState(null), [band, setBand] = useState(null), [spinning, setSpinning] = useState(true);
    const [all, setAll] = useState([]), [rows, setRows] = useState([]), [clock, setClock] = useState(null), [span, setSpan] = useState(60), [dry, setDry] = useState(false);
    const globe = useRef(null), host = useRef(null), fresh = useRef([]), hold = useRef(false);
    const filter = useMemo(() => ({ place, band }), [place, band]);

    // Far down the page nobody watches: then the server is not asked either.
    useEffect(() => {
        const eye = new IntersectionObserver(([e]) => setSeen(e.isIntersecting), { rootMargin: "200px" });
        eye.observe(host.current);
        return () => eye.disconnect();
    }, []);

    const onShown = useCallback((list) => { fresh.current.push(...list); if (fresh.current.length > 200) fresh.current.splice(0, 100); }, []);
    useEffect(() => {
        const tick = () => {
            const now = secs();
            if (!player.answered) return;
            // Without the globe nobody else plays the attacks.
            if (scene === "failed") onShown(player.take(now));
            setAll(player.minute(now)); setClock(player.at(now)); setSpan(player.span(now)); setDry(player.dry(now));
            if (hold.current || !fresh.current.length) return;
            const pick = worst(fresh.current), at = player.at(now);
            fresh.current = [];
            // The log starts with the seconds before, so it is not empty at first.
            setRows((r) => [pick, ...(r.length ? r : secondsBefore(player.minute(now), at))].filter((a, i, l) => l.findIndex((b) => b.id === a.id) === i).slice(0, 9));
        };
        const timer = setInterval(tick, still ? 5000 : EVERY);
        tick();
        return () => clearInterval(timer);
    }, [player, still, scene, onShown]);

    const choose = useCallback((code) => {
        setPlace(code); globe.current?.clear(); fresh.current = [];
        if (code && player.places[code]) globe.current?.face(...player.places[code]);
    }, [player]);
    const pickBand = (b) => { setBand(b); globe.current?.clear(); fresh.current = []; };
    const whole = useMemo(() => (all.length ? minuteView(all) : NONE), [all]);
    const minute = useMemo(() => (place || band !== null ? minuteView(all.filter((a) => matches(a, { place, band }))) : whole), [all, whole, place, band]);
    const log = rows.filter((a) => matches(a, filter));
    const totals = day?.totals, ago = span < 60 ? `${span} seconds` : "minute";
    const none = all.length === 0;

    const head = state === "loading" ? "Connecting to the decoys. This takes a few seconds."
        : state === "failed" && none ? `${(error ?? "The feed did not answer.").replace(/\.?$/, ".")} Without real data no rays are drawn. Sentinel tries again by itself.`
            : "Each ray is one real attack on a decoy server, drawn from the country it came from to the country it hit. Nothing is simulated.";
    const status = state === "loading" ? "Connecting" : state === "failed" && none ? "No connection" : (state === "failed" || dry) ? "The stream has stopped" : `Live, ${player.delay} seconds behind`;

    return (
        <section className="hall" ref={host} data-scene={scene}>
            {scene === "failed" ? (
                <div className="hall-flat">
                    <FlatMap places={minute.from.filter(([c]) => player.places[c]).map(([c, count]) => ({ name: countryName(c), code: c, count, lon: player.places[c][0], lat: player.places[c][1] }))}
                        chosen={place && countryName(place)} onChoose={(n) => choose(n && (minute.from.find(([c]) => countryName(c) === n)?.[0] ?? null))} label="Attacks by country of origin" unit="attack" room={between} />
                </div>
            ) : (
                <Globe ref={globe} player={player} minute={minute} hours={day?.hours} filter={filter} spinning={spinning} still={still} layout={layout} names={phone ? 0 : 3} onShown={onShown} onChoose={choose} onState={setScene} />
            )}

            <header className="hall-head">
                <p className="hall-live" data-on={state === "live" && !dry}><i aria-hidden="true" /><span role="status">{status}</span>{clock && <time>{clockTime(clock)} UTC</time>}</p>
                <h1>Attacks landing right now</h1>
                <p>{head}</p>
                {!none && (
                    <dl className="hall-counts">
                        <div><dt>In the last {ago}</dt><dd>{number(whole.count)}</dd></div>
                        {totals?.events > 0 && <div><dt>Events in 24 hours</dt><dd>{number(totals.events)}</dd></div>}
                        {totals?.addresses > 0 && <div><dt>Addresses in 24 hours</dt><dd>{number(totals.addresses)}</dd></div>}
                    </dl>
                )}
            </header>

            <aside className="hall-side">
                {place && <Place code={place} all={all} ago={ago} day={day} onClose={() => choose(null)} />}
                {!none && (
                    <div className="hall-log" onPointerEnter={() => { hold.current = true; }} onPointerLeave={() => { hold.current = false; }} onFocus={() => { hold.current = true; }} onBlur={() => { hold.current = false; }}>
                        <h2>The most serious each second</h2>
                        {log.length === 0 && <p className="ns-quiet">{band === 2 ? "No serious attack in the last seconds." : "Waiting for the next one."}</p>}
                        <ol style={{ "--rows": phone ? 4 : place ? 4 : 8 }}>
                            {log.map((a, i) => <li key={a.id} style={{ "--at": i }}><Row a={a} onChoose={choose} /></li>)}
                        </ol>
                    </div>
                )}
            </aside>

            <div className="hall-foot">
                <div>
                    {!none && <div className="hall-bands" role="group" aria-label="Show by severity">
                        {[2, 1, 0].map((b) => <button key={b} type="button" aria-pressed={band === b} onClick={() => pickBand(band === b ? null : b)}><i className="ns-diamond" data-band={b} aria-hidden="true" />{BANDS[b][0]}<b>{whole.bands[b]}</b></button>)}
                    </div>}
                    <p className="hall-key">
                        {scene === "failed" ? "This browser cannot draw the globe, so the same data is on a flat map." : scene === "plain" ? "Your browser has its 3D graphics turned off, so this is a simpler globe with the same live data. For the full one, close the browser fully and open it again." : none ? "The bars on the steel ring are the last 24 hours, UTC." : "Outlined names: decoys are hit there. Other names: attacks come from there. The bars on the steel ring are the last 24 hours, UTC."}
                        {" "}Data: <a className="ns-link" href="https://mirage.offseq.com" target="_blank" rel="noopener noreferrer">OffSeq Cybersecurity</a>, CC BY 4.0.
                    </p>
                </div>
                {scene !== "failed" && (
                    <div className="hall-hand">
                        {!still && <button type="button" className="quiet-button" onClick={() => setSpinning(!spinning)}>{spinning ? "Stop turning" : "Turn"}</button>}
                        <button type="button" className="icon-button" aria-label="Closer" onClick={() => globe.current?.zoom(0.84)}><svg viewBox="0 0 16 16" width="16" aria-hidden="true"><path d="M8 3v10M3 8h10" /></svg></button>
                        <button type="button" className="icon-button" aria-label="Further away" onClick={() => globe.current?.zoom(1.19)}><svg viewBox="0 0 16 16" width="16" aria-hidden="true"><path d="M3 8h10" /></svg></button>
                    </div>
                )}
            </div>
        </section>
    );
}
