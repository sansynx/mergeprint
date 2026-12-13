export async function verifyLookup(token, login, env, send = fetch) {
  if (
    !token ||
    token.length > 2048 ||
    !env.TURNSTILE_SECRET ||
    !env.TURNSTILE_HOST
  )
    return false;
  const result = await send(
    "https://challenges.cloudflare.com/turnstile/v0/siteverify",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ secret: env.TURNSTILE_SECRET, response: token }),
      signal: AbortSignal.timeout(10000),
    },
  );
  if (!result.ok) return false;
  const answer = await result.json();
  if (!answer.success) return false;
  // Cloudflare's local testing widget returns synthetic hostname, action and cdata.
  if (
    env.TURNSTILE_HOST === "localhost" &&
    env.TURNSTILE_SITEKEY === "1x00000000000000000000AA"
  )
    return true;
  return (
    answer.hostname === env.TURNSTILE_HOST &&
    answer.action === "report" &&
    answer.cdata === login
  );
}
