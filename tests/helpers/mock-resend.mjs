// Loaded only by the local Next.js test process. Resend requests never leave it.
const fetchThrough = globalThis.fetch;
const failedOnce = new Set();

globalThis.fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : input);
  if (url.origin !== "https://api.resend.com") return fetchThrough(input, init);

  const headers = new Headers(init?.headers);
  if (url.pathname !== "/emails" || init?.method !== "POST"
    || headers.get("Authorization") !== "Bearer local-test-key") {
    return new Response(null, { status: 403 });
  }
  const key = headers.get("Idempotency-Key");
  const message = JSON.parse(init.body);
  if (!key?.startsWith("identity-") || !message.to.endsWith(".test")) {
    return new Response(null, { status: 400 });
  }

  console.info(JSON.stringify({ event: "fixture.resend_attempt", key }));
  if (message.to.endsWith("@retry.example.test") && !failedOnce.has(key)) {
    failedOnce.add(key);
    return new Response(null, { status: 503 });
  }
  return new Response(null, { status: 200 });
};
