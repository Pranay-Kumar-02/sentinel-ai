// Black Nebula's one decoration: a still dust cloud in the upper right.
export default function NebulaSky() {
    return (
        <svg viewBox="0 0 1100 620" preserveAspectRatio="xMaxYMin slice" aria-hidden="true">
            <defs>
                <filter id="sky-rose" x="0" y="0" width="100%" height="100%">
                    <feTurbulence type="fractalNoise" baseFrequency=".0032 .0056" numOctaves="5" seed="14" />
                    <feColorMatrix values="0 0 0 0 .60  0 0 0 0 .20  0 0 0 0 .38  2.6 0 0 0 -1.12" />
                </filter>
                <filter id="sky-teal" x="0" y="0" width="100%" height="100%">
                    <feTurbulence type="fractalNoise" baseFrequency=".0044 .0062" numOctaves="5" seed="41" />
                    <feColorMatrix values="0 0 0 0 .16  0 0 0 0 .44  0 0 0 0 .50  0 2.4 0 0 -1.16" />
                </filter>
                <radialGradient id="sky-fade" cx=".85" cy=".14" r=".6">
                    <stop offset="0" stopColor="#fff" />
                    <stop offset=".55" stopColor="#777" />
                    <stop offset="1" stopColor="#000" />
                </radialGradient>
                <mask id="sky-mask"><rect width="1100" height="620" fill="url(#sky-fade)" /></mask>
            </defs>
            <g mask="url(#sky-mask)">
                <rect width="1100" height="620" filter="url(#sky-rose)" opacity=".62" />
                <rect width="1100" height="620" filter="url(#sky-teal)" opacity=".5" />
            </g>
        </svg>
    );
}
