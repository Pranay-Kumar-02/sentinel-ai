// The AI model's own explanation, with the model named.

import { formatAttackType } from "../../utils/formatters";

export default function AIReasoning({ result }) {
    if (!result) return null;
    const llm = result.llm_analysis ?? result;
    const ai = llm.ai_analysis ?? llm;
    const text = ai.explanation ?? ai.reasoning ?? llm.explanation ?? "";
    const attack = ai.attack_type ?? llm.summary?.attack_type ?? llm.attack_type;
    const signs = ai.key_indicators ?? ai.red_flags ?? llm.key_indicators ?? [];
    const model = ai.model_used ?? llm.model_used;
    const note = ai.parsing_note ?? llm.parsing_note;

    if (ai.ai_status && ai.ai_status !== "ok") {
        return (
            <p className="ns-quiet">
                {{ not_configured: "AI analysis is not set up on this server.", not_needed: "The AI model was not needed for this check." }[ai.ai_status] ?? "The AI model did not respond."} The verdict above comes from rule-based checks.
            </p>
        );
    }
    if (!text) return <p className="ns-quiet">The AI model gave no explanation for this check.</p>;
    return (
        <div className="scan-said">
            {attack && <p className="scan-type">{formatAttackType(attack)}</p>}
            <blockquote>{text}</blockquote>
            {signs.length > 0 && <><h3>Signs it named</h3><ul>{signs.map((s, i) => <li key={i}>{s}</li>)}</ul></>}
            <p className="ns-quiet">{model ? `Written by ${model}.` : "Written by an AI model."} It can be wrong.{note && ` ${note}`}</p>
            {ai.second_opinion && (
                <p className="ns-quiet">
                    {ai.second_opinion.second_verdict === "SAFE"
                        ? "The rule checks found a warning sign, so a second AI model read it too. Both models saw no scam. Look at the findings yourself before you trust it."
                        : "The first AI model saw no scam. The rule checks did, so a second model read it too, and its answer counts."}
                </p>
            )}
            {ai.left_out > 0 && <p className="ns-quiet">{ai.left_out === 1 ? "One sentence was" : `${ai.left_out} sentences were`} left out, claiming more than the model can check.</p>}
        </div>
    );
}
