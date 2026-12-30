// The first page (builds with VITE_LANDING_FIRST=1): someone who is not signed in gets the landing page, before the app
// starts loading. Signed in, coming back from Google, a dropped session, or "Sign in" on the landing page (/?start):
// the app, as before. Invite links and every other address never get here.
(function () {
  if (location.pathname !== '/' || location.search || location.hash) return;
  try {
    for (var i = 0; i < localStorage.length; i++) if (/^sb-.+-auth-token$/.test(localStorage.key(i))) return;
    if (localStorage.getItem('peerhall-was-signed-in')) return;
    if (sessionStorage.getItem('ph-account-deleted') || sessionStorage.getItem('peerhall-invite-code')) return;
  } catch (e) {
    /* storage blocked: nobody can be signed in here */
  }
  location.replace('/about/');
})();
