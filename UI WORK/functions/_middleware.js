// Cloudflare Pages Middleware.
//
// The portfolio/installer landing is served at '/' and the full web app at
// '/app' (see the public install page). Requests to '/' with ?app=1 fall
// through to the app instead of the landing page.
//
// The landing used to be reached by asking ASSETS for '/install.html', which
// makes Pages answer with a 308 canonical redirect to '/install'. Browsers
// cache 308 permanently, so '/' got pinned to a redirect for every visitor.
// Asking for the canonical '/install' returns the page directly with a 200.
export async function onRequest(context) {
  const url = new URL(context.request.url);
  if (url.pathname === '/' && !url.searchParams.has('app')) {
    const installUrl = new URL('/install', url.origin);
    return context.env.ASSETS.fetch(new Request(installUrl, context.request));
  }
  return context.next();
}
