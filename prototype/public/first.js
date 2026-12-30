// The first page (builds with VITE_LANDING_FIRST=1): someone who is not signed in gets the landing page, before the app
// starts loading, whichever address they opened. A page inside the app (/notes) is remembered for this tab, so signing
// in goes there. Signed in, coming back from Google, a dropped session, or "Sign in" on the landing page (/?start):
// the app, as before. So do invite links and the pages anyone may read (OPEN in signedIn.ts).
(function () {
  var path = location.pathname.replace(/(.)\/+$/, '$1');
  if (/^\/(j\/|(terms|privacy|help|takedown|takedown\/log|dev\/states)$)/.test(path)) return;
  var own = /^#(questions|credits|invite)$/.test(location.hash); // parts of the landing page
  if (path === '/' ? location.search || (location.hash && !own) : /[?&](code|error)=/.test(location.search) || /(access_token|error)=/.test(location.hash)) return;
  try {
    for (var i = 0; i < localStorage.length; i++) if (/^sb-.+-auth-token$/.test(localStorage.key(i))) return;
    if (localStorage.getItem('peerhall-was-signed-in')) return;
    if (sessionStorage.getItem('ph-account-deleted') || sessionStorage.getItem('peerhall-invite-code')) return;
  } catch (e) {
    /* storage blocked: nobody can be signed in here */
  }
  try {
    if (path !== '/') sessionStorage.setItem('peerhall-return-to', path + location.search);
  } catch (e) {
    /* storage blocked: signing in opens Home instead */
  }
  try {
    sessionStorage.setItem('ph-front', '1'); // the page then shows / as its address (about/story.js)
  } catch (e) {
    /* storage blocked: the address reads /about/ */
  }
  location.replace('/about/' + (path === '/' && own ? location.hash : ''));
})();
