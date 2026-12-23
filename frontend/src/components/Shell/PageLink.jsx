// A real link that changes page without a reload. Ctrl, middle and right click
// keep working as they do on any link. It stays in the website it stands in, unless
// `site` names the other one.

import { prefetch } from "../../routes";
import { addressOf, useSite } from "../../site";

export default function PageLink({ to, site, onNavigate, children, ...rest }) {
    const here = useSite();
    const target = site ?? here;
    return (
        <a
            href={addressOf(target, to)}
            onPointerEnter={() => prefetch(to, target)}
            onFocus={() => prefetch(to, target)}
            onClick={(e) => {
                if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
                e.preventDefault();
                if (target === here) onNavigate(to);
                else onNavigate(to, "", target);
            }}
            {...rest}
        >
            {children}
        </a>
    );
}
