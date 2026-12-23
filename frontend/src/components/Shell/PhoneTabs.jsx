// Bottom bar on phones and small tablets: the five modes, in thumb reach.

import { NAV_GROUPS, modeOf } from "../Sidebar/navigation";
import ModeIcon from "./ModeIcon";
import PageLink from "./PageLink";

export default function PhoneTabs({ activePath, onNavigate }) {
    const mode = modeOf(activePath);
    return (
        <nav className="ns-tabs" aria-label="Main">
            {NAV_GROUPS.map((g) => (
                <PageLink key={g.id} to={g.pages[0].path} onNavigate={onNavigate} aria-current={g === mode ? "true" : undefined}>
                    <ModeIcon path={g.icon} />{g.label}
                </PageLink>
            ))}
        </nav>
    );
}
