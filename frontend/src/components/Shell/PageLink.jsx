// A real link that changes page without a reload. Ctrl, middle and right click
// keep working as they do on any link.

export default function PageLink({ to, onNavigate, children, ...rest }) {
    return (
        <a
            href={to}
            onClick={(e) => {
                if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
                e.preventDefault();
                onNavigate(to);
            }}
            {...rest}
        >
            {children}
        </a>
    );
}
