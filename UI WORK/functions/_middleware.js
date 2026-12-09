// Cloudflare Pages Middleware: serves MIRAI Installer Home Page on '/'
// and opens the full MIRAI Web App when '/?app=1' is requested.
export async function onRequest(context) {
  const url = new URL(context.request.url);
  if (url.pathname === '/' && !url.searchParams.has('app')) {
    const installUrl = new URL('/install.html', url.origin);
    return context.env.ASSETS.fetch(new Request(installUrl, context.request));
  }
  return context.next();
}
