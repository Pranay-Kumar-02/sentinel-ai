// One lesson at one level, with its questions beside it.

import { useState } from "react";
import VerdictHead from "../../components/Evidence/VerdictHead";
import PageLink from "../../components/Shell/PageLink";
import { modeOf } from "../../components/Sidebar/navigation";
import { TIERS, markTopicComplete, questionsForTier } from "./learnContent";

export function Levels({ tier, onTier }) {
    return (
        <div className="learn-levels">
            <div className="ns-chips" role="group" aria-label="Level">
                {TIERS.map((t) => <button key={t.id} type="button" aria-pressed={tier === t.id} onClick={() => onTier(t.id)}>{t.label}</button>)}
            </div>
            <p className="ns-quiet">{TIERS.find((t) => t.id === tier)?.desc}</p>
        </div>
    );
}

function Quiz({ topic, tier, onDone }) {
    const quiz = questionsForTier(topic.quiz, tier);
    const [picked, setPicked] = useState({});
    const [checked, setChecked] = useState(false);
    const score = quiz.filter((q, i) => picked[i] === q.correctIndex).length;
    const left = quiz.length - Object.keys(picked).length;
    const check = (e) => {
        e.preventDefault();
        setChecked(true);
        markTopicComplete(topic.id, tier, score, quiz.length);
        onDone();
    };
    return (
        <form className="quiz" onSubmit={check}>
            <h2>Check yourself</h2>
            {quiz.map((q, i) => (
                <fieldset key={q.question} disabled={checked}>
                    <legend>{q.question}</legend>
                    {q.options.map((text, n) => {
                        const right = checked && n === q.correctIndex;
                        const wrong = checked && picked[i] === n && !right;
                        return (
                            <label key={text} data-state={right ? "right" : wrong ? "wrong" : undefined}>
                                <input type="radio" name={`${topic.id}-${i}`} checked={picked[i] === n} onChange={() => setPicked({ ...picked, [i]: n })} />
                                <span>{text}</span>
                                {right && <b>Right answer</b>}
                                {wrong && <b>Your answer</b>}
                            </label>
                        );
                    })}
                    {tier === "newbie" && q.hint && !checked && <p>Hint: {q.hint}</p>}
                    {checked && <p>{q.explain}</p>}
                </fieldset>
            ))}
            {checked ? (
                <div role="status" className="quiz-end">
                    <b>{score} of {quiz.length} right. Lesson finished.</b>
                    <button type="button" className="ns-link" onClick={() => { setPicked({}); setChecked(false); }}>Try again</button>
                </div>
            ) : <button type="submit" className="ns-btn" disabled={left > 0}>{left > 0 ? `${left} left to answer` : "Check answers"}</button>}
        </form>
    );
}

export default function Lesson({ topic, tier, next, onTier, onOpen, onClose, onDone, onNavigate }) {
    const content = topic.content[tier];
    const sections = tier === "newbie" ? [{ body: content.hook, lead: true }, { body: content.body }, { heading: "What to do", body: content.action }] : content.sections;
    const tool = topic.tool && (modeOf(topic.tool.path)?.pages.find((p) => p.path === topic.tool.path)?.label ?? topic.tool.name);
    return (
        <>
            <VerdictHead scale={false} title={topic.title}>
                <p>{topic.summary}</p>
                <button type="button" className="ns-link" onClick={onClose}>All lessons</button>
            </VerdictHead>
            <div className="ns-work">
                <Levels tier={tier} onTier={onTier} />
                <div className="ns-pair learn-lesson" key={tier}>
                    <div>
                        <article className="ns-lit lesson">
                            {sections.map((s, i) => (
                                <section key={s.heading ?? i} data-lead={s.lead}>
                                    {s.heading && <h2>{s.heading}</h2>}
                                    <p>{s.body}</p>
                                </section>
                            ))}
                        </article>
                        <p className="lesson-on">
                            {tool && <PageLink to={topic.tool.path} onNavigate={onNavigate} className="ns-btn">Try it in {tool}</PageLink>}
                            {next && <button type="button" className="ns-link" onClick={() => onOpen(next.id)}>Next: {next.title}</button>}
                        </p>
                    </div>
                    <Quiz topic={topic} tier={tier} onDone={onDone} />
                </div>
            </div>
        </>
    );
}
