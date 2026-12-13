export async function scrape(path, key) {
  const res = await fetch("https://api.context.dev/v1/web/scrape", {
    method: "POST",
    redirect: "manual",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + key,
    },
    body: JSON.stringify({
      url: "https://api.github.com/" + path,
      formats: { bytes: true },
      maxAgeMs: 300000,
      timeoutOpts: { milliseconds: 25000, behavior: "fail" },
    }),
    signal: AbortSignal.timeout(28000),
  });
  if (!res.ok) throw new Error("Context " + res.status);
  const payload = await res.json();
  const credits = Number(
    payload.key_metadata?.credits_consumed ??
      res.headers.get("x-credits-used") ??
      1,
  );
  if (payload.bytes?.error_code === "NOT_FOUND")
    return { body: { message: "Not Found" }, credits };
  if (!payload.bytes?.data) throw new Error("Scrape failed");
  const bytes = Uint8Array.fromBase64
    ? Uint8Array.fromBase64(payload.bytes.data.base64)
    : Uint8Array.from(atob(payload.bytes.data.base64), (c) => c.charCodeAt(0));
  return { body: JSON.parse(new TextDecoder().decode(bytes)), credits };
}
