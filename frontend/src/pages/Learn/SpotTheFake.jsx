// "Real or fake?": five messages. Each answer joins the warning signs to the words that show them.

import { useState } from "react";
import EvidencePair from "../../components/Evidence/EvidencePair";
import { STORAGE_KEYS, useLocalStorage } from "../../hooks/useLocalStorage";
import { SPOT } from "./spotContent";

function Verdict({ q, right, last, onNext }) {
    return (
        <div className="spot-answer" role="status">
            <h3>{right ? "You got it" : "Not this time"}. {q.isPhishing ? "It is a scam." : "It is real."}</h3>
            <p>{q.explanation}</p>
            <button type="button" className="ns-btn" onClick={onNext}>{last ? "See your score" : "Next message"}</button>
        </div>
    );
}

export default function SpotTheFake() {
    const [at, setAt] = useState(0);
    const [answers, setAnswers] = useState([]); // true for each right answer
    const [streak, setStreak] = useLocalStorage(`${STORAGE_KEYS.NOTIFICATIONS}_quiz_streak`, 0);
    const q = SPOT[at];
    const done = at >= SPOT.length;
    const answered = answers.length > at;
    const score = answers.filter(Boolean).length;

    const answer = (isPhishing) => {
        const right = isPhishing === q.isPhishing;
        setAnswers([...answers, right]);
        setStreak(right ? streak + 1 : 0);
    };
    if (done) {
        return (
            <div className="ns-lit spot-end" role="status">
                <h3>{score} of {SPOT.length} right</h3>
                <p>{score === SPOT.length ? "You saw through all of them." : score >= 3 ? "Good eye. The lessons below cover the ones you missed." : "These are made to fool people. The lessons below show what to look for."}</p>
                <button type="button" className="ns-btn" onClick={() => { setAt(0); setAnswers([]); }}>Start again</button>
            </div>
        );
    }
    const verdict = answered && <Verdict q={q} right={answers[at]} last={at === SPOT.length - 1} onNext={() => setAt(at + 1)} />;
    return (
        <div className="spot">
            <EvidencePair
                key={q.id}
                text={q.content}
                label={`From ${q.from}`}
                note={`${at + 1} of ${SPOT.length}`}
                findings={answered ? q.flags : []}
                after={answered && q.flags.length > 0 && verdict}
                empty={verdict || (
                    <div className="spot-ask">
                        <h3>Is this message real?</h3>
                        <div>
                            <button type="button" className="ns-btn" data-quiet="" onClick={() => answer(true)}>It is a scam</button>
                            <button type="button" className="ns-btn" data-quiet="" onClick={() => answer(false)}>It is real</button>
                        </div>
                        {streak > 1 && <p className="ns-quiet">{streak} right in a row</p>}
                    </div>
                )}
            />
        </div>
    );
}
