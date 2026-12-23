// Threat Scanner: any message, link or file.

import CheckPage from "./CheckPage";
import { SAMPLES } from "./samples";

export default function ThreatScanner(props) {
    return (
        <CheckPage
            {...props}
            path="/scanner"
            kinds={["message", "url", "email", "screenshot", "qr", "pdf"]}
            title="Check a message, link or file"
            intro="Paste it as you received it. You don’t need to open anything in it."
            samples={SAMPLES}
        />
    );
}
