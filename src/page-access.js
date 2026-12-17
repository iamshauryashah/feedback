// Mandatory Shaurya's Websites central Page Access gate.
// This runs at the Worker boundary before HTML, static assets, or protected APIs.
const PAGE_KEY = "feedback";
export async function pageAccess(request, env) {
  const auth = env.AUTH_SERVICE || env.AUTH;
  if (!auth) return unavailable();
  let decision;
  try {
    const result = await auth.fetch(new Request('https://auth.shauryaswebsites.com/api/page-access/' + PAGE_KEY, {
      method: 'GET',
      headers: { Cookie: request.headers.get('Cookie') || '', Accept: 'application/json' },
      redirect: 'manual'
    }));
    if (!result.ok) return unavailable();
    decision = await result.json();
    if (decision?.page !== PAGE_KEY || typeof decision.allowed !== 'boolean') return unavailable();
  } catch { return unavailable(); }
  if (decision.allowed) return null;
  const guest = decision.role === 'guest';
  const status = guest ? 401 : 403;
  const path = new URL(request.url).pathname;
  if (path === '/' || path === '/index.html' || (request.headers.get('Accept') || '').includes('text/html')) {
    const heading = guest ? 'Sign in required' : 'Access restricted';
    const explanation = guest ? 'Sign in to see whether your account has access to this application.' : 'Your account does not have permission to open this application.';
    return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>${heading} · Shaurya's Websites</title><style>body{font:16px system-ui,sans-serif;background:#10172c;color:#f3f4ff;min-height:100vh;display:grid;place-items:center;margin:0}main{max-width:460px;padding:32px;text-align:center}p{line-height:1.6;color:#b9c2d8}button{background:#8574de;color:white;border:0;border-radius:10px;padding:12px 22px;cursor:pointer}a{color:#c4b5fd}</style></head><body><main><h1>${heading}</h1><p>${explanation}</p>${guest?'<button id="sign-in" type="button">Log in</button>':''}<p><a href="https://www.shauryaswebsites.com/">Shaurya's Websites</a></p></main><script defer src="https://auth.shauryaswebsites.com/widget.js"></script><script>document.getElementById('sign-in')?.addEventListener('click',()=>window.dispatchEvent(new CustomEvent('shaurya:auth-open')));window.addEventListener('shaurya:auth-changed',e=>{if(e.detail?.user)location.reload()});</script></body></html>`, {status,headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Vary':'Cookie','X-Robots-Tag':'noindex'}});
  }
  return new Response(JSON.stringify({error:guest?'Sign in required':'Access denied'}), {status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','Vary':'Cookie'}});
}
function unavailable(){
  return new Response(JSON.stringify({error:'Access permissions temporarily unavailable'}),{status:503,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}});
}
