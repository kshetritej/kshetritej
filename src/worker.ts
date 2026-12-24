interface Env {
  AUNLIKE: { fetch(request: Request): Promise<Response> };
  ASSETS: { fetch(request: Request): Promise<Response> };
}

/** The site is static. The one exception is the Aunlike waitlist, which is handed to the app's own server. */
export default {
  fetch(request: Request, env: Env) {
    if (new URL(request.url).pathname !== '/aunlike/waitlist') return env.ASSETS.fetch(request);
    if (request.method !== 'POST') return new Response('Method not allowed', { status: 405, headers: { allow: 'POST' } });
    return env.AUNLIKE.fetch(new Request(new URL('/api/waitlist', request.url), request));
  },
};
