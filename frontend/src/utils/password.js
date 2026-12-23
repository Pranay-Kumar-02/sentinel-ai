// Whether a password is in known leaks. Only the first five characters of its
// SHA-1 hash leave this browser (Pwned Passwords range search, k-anonymity).

async function sha1(text) {
    const bytes = new Uint8Array(await crypto.subtle.digest("SHA-1", new TextEncoder().encode(text)));
    return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("").toUpperCase();
}

/** How many times the password was seen in leaks; 0 when it was not. */
export async function timesLeaked(password, signal) {
    const hash = await sha1(password);
    let res;
    try {
        // Padding makes every answer about the same size, so its length says nothing.
        res = await fetch(`https://api.pwnedpasswords.com/range/${hash.slice(0, 5)}`, { headers: { "Add-Padding": "true" }, signal });
    } catch (err) {
        if (err?.name === "AbortError") throw err;
        throw new Error("Have I Been Pwned could not be reached", { cause: err });
    }
    if (!res.ok) throw new Error(`Have I Been Pwned answered with error ${res.status}`);
    const line = (await res.text()).split(/\r?\n/).find((l) => l.startsWith(`${hash.slice(5)}:`));
    return line ? Number(line.split(":")[1]) : 0;
}
