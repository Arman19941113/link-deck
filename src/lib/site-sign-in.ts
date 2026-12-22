export function siteSignInPath({ pathname, search }: URL | Location) {
  const entry = pathname === '/index.html' ? '/index.html' : '/'
  return '/signin-with-chatgpt?return_to=' + encodeURIComponent(entry + search)
}
