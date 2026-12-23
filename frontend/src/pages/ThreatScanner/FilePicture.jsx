// The picture you chose, shown from your own computer. Documents are never
// opened here: only the text the server read is shown.

import { useEffect, useState } from "react";

export default function FilePicture({ file }) {
    const [url, setUrl] = useState(null);
    const picture = file instanceof File && /^image\/(png|jpe?g|webp|bmp)$/.test(file.type);
    useEffect(() => {
        if (!picture) return undefined;
        const made = URL.createObjectURL(file);
        // eslint-disable-next-line react-hooks/set-state-in-effect -- the address must be made and freed with the picture
        setUrl(made);
        return () => { URL.revokeObjectURL(made); setUrl(null); };
    }, [file, picture]);
    return picture && url ? <img className="scan-picture" src={url} alt="The picture you chose" /> : null;
}
