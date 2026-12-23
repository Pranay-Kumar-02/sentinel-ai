// Shown in place of a page that failed to load or crashed. The rest of the app keeps working.

import { Component } from "react";
import VerdictHead from "../Evidence/VerdictHead";
import { Site, homeName } from "../../site";
import PageLink from "./PageLink";

const STALE = /dynamically imported module|importing a module script|module script failed/i;

export default class PageError extends Component {
    static contextType = Site;
    state = { error: null };

    static getDerivedStateFromError(error) {
        return { error };
    }

    componentDidCatch(error, info) {
        console.error("[Sentinel] Page crashed:", error, info?.componentStack);
    }

    componentDidUpdate(prev) {
        if (prev.path !== this.props.path && this.state.error) this.setState({ error: null });
    }

    render() {
        const { error } = this.state;
        if (!error) return this.props.children;
        const text = String(error?.message ?? error);
        const stale = STALE.test(text);
        return (
            <VerdictHead scale={false} title="This page did not open">
                <p>{stale ? "It could not be downloaded. The connection dropped, or a newer version of Sentinel is out." : "Something in it broke. Your saved checks are not affected."}</p>
                {!stale && <p>Reason: {text}</p>}
                <div className="look-again">
                    <button type="button" className="ns-btn" onClick={() => window.location.reload()}>Load it again</button>
                    {this.props.path !== "/" && <PageLink to="/" onNavigate={this.props.onNavigate} className="ns-btn" data-quiet="">{homeName(this.context)}</PageLink>}
                </div>
            </VerdictHead>
        );
    }
}
