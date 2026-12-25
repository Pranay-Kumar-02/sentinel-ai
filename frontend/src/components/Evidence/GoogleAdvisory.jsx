// Google asks for this line, and this link, beside every warning that comes from its list.
// https://developers.google.com/safe-browsing/v4/usage-limits

export default function GoogleAdvisory({ show }) {
    if (!show) return null;
    return (
        <p className="ns-quiet look-hint">
            Google’s list names this as a suspected unsafe site, which can be wrong. <a className="ns-link" href="https://developers.google.com/safe-browsing/v4/advisory" target="_blank" rel="noopener noreferrer">Advisory provided by Google</a>
        </p>
    );
}
