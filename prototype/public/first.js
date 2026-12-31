// The first page (builds with VITE_LANDING_FIRST=1): someone who is not signed in gets the landing page, before the app
// starts loading, whichever address they opened. A page inside the app (/notes) is remembered for this tab, so signing
// in goes there. Signed in, coming back from Google, a dropped session, or "Sign in" on the landing page (/?start):
// the app, as before. So do invite links and the pages anyone may read (OPEN in signedIn.ts).
(function () {
  var path = location.pathname.replace(/(.)\/+$/, '$1');
  if (/^\/(j\/|(terms|privacy|help|takedown|takedown\/log|dev\/states)$)/.test(path)) return;
  var own = /^#(questions|credits|invite|end)$/.test(location.hash); // parts of the landing page
  var back = /[?&]code=/.test(location.search) || /access_token=/.test(location.hash); // from Google's own page
  if (back || (path === '/' && /^\?start\b/.test(location.search))) picture(back);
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

  // Between the two pages the browser would show an empty frame while the picture loads. It keeps the landing page's last
  // frame up instead (a view transition, where the browser has them) until this page can draw the same picture.
  function hold(img) {
    var css = document.createElement('style');
    css.textContent =
      '@view-transition{navigation:auto}::view-transition-group(root),::view-transition-new(root){animation:none}::view-transition-old(root){animation:ph-hold 1.5s;z-index:1;mix-blend-mode:normal}@keyframes ph-hold{from,to{opacity:1}}';
    document.head.appendChild(css);
    // Only for this one step: left in, every later page change would try it too.
    var over = function () {
      css.remove();
    };
    addEventListener('pagereveal', function (e) {
      if (!e.viewTransition) return over();
      var done = function () {
        requestAnimationFrame(function () {
          e.viewTransition.skipTransition();
        });
      };
      e.viewTransition.finished.then(over, over);
      e.viewTransition.ready.catch(function () {});
      Promise.all([img.decode(), document.fonts.load("700 20px 'Peerhall Splash'")]).then(done, done);
    });
  }

  // Signing in starts from the landing page's last picture: the blank page, in the same place, with the words beside it.
  // It is painted here, before the app has loaded, and the app takes it over (src/features/auth/paper.ts).
  function picture(back) {
    var from = null;
    try {
      from = sessionStorage.getItem('ph-turn'); // the camera has just moved in on the page (about/story.js)
      sessionStorage.removeItem('ph-turn');
      if (!back && localStorage.getItem('peerhall-was-signed-in')) return;
      for (var i = 0; i < localStorage.length; i++) if (!back && /^sb-.+-auth-token$/.test(localStorage.key(i))) return;
    } catch (e) {
      /* storage blocked: nobody can be signed in here */
    }
    var css = document.createElement('style');
    // The frame: the same rules as in src/features/auth/signin.css, which says what they are.
    css.textContent =
      'html{--p-u:calc(1/var(--zoom,1));--p-r:calc(clamp(13.44px,min(1.0417vw,1.852vh),35.2px)*var(--p-u));--p-pad:clamp(calc(var(--p-r)*1.25),calc(3.6vw*var(--p-u)),calc(var(--p-r)*6));--p-g:calc(var(--p-r)*1.6);--p-x:calc(38.9vw*var(--p-u));--p-y:var(--p-g);--p-w:calc(100vw*var(--p-u) - var(--p-x) - var(--p-g));--p-h:calc(100svh*var(--p-u) - var(--p-g)*2);--p-t:max(calc(var(--p-r)*5),calc(25.2svh*var(--p-u)));--p-f:calc(var(--p-r)*4.4);--p-i:max(var(--p-w),calc(var(--p-h)*.7777));--p-c:calc(var(--p-r)*1.4667)}@media(max-aspect-ratio:1/1){html{--p-r:calc(clamp(13.44px,min(4.103vw,2.2vh),30.4px)*var(--p-u));--p-x:var(--p-r);--p-y:calc(var(--p-r)*5.125);--p-w:calc(100vw*var(--p-u) - var(--p-r)*2);--p-h:calc(30.6svh*var(--p-u));--p-t:calc(var(--p-y) + var(--p-h) + var(--p-r)*1.5);--p-f:calc(var(--p-r)*2.75)}}' +
      "@font-face{font-family:'Peerhall Splash';font-weight:500 800;font-display:block;src:url(/about/img/manrope.woff2) format('woff2')}" +
      'html{background:oklch(.155 .004 70)}html[data-paper] body{background:none}#ph-first{color:oklch(.95 .005 80);-webkit-font-smoothing:antialiased;text-rendering:optimizeLegibility}#ph-first.in{animation:ph-first .3s ease-out both}@keyframes ph-first{from{opacity:0}}' +
      '#ph-first>*{position:fixed;margin:0}#ph-first>div{z-index:-1;left:var(--p-x);top:var(--p-y);width:var(--p-w);height:var(--p-h);border-radius:var(--p-c);overflow:hidden}#ph-first img{position:absolute;left:calc((var(--p-w) - var(--p-i))/2);top:calc(var(--p-i)*-.1753);width:var(--p-i);height:calc(var(--p-i)*1.4611)}' +
      "#ph-first b{left:var(--p-pad);top:calc(var(--p-r)*1.25);font:800 calc(var(--p-r)*1.375)/calc(var(--p-r)*3.0625) 'Peerhall Splash',Manrope,sans-serif;letter-spacing:-.04em}" +
      "#ph-first section{left:var(--p-pad);top:var(--p-t);width:min(calc(var(--p-x) - var(--p-pad) - var(--p-r)*2.4),calc(var(--p-r)*30));font:500 calc(var(--p-r)*1.33)/1.4 'Peerhall Splash',Manrope,sans-serif}#ph-first h2{margin:0;font-size:var(--p-f);font-weight:700;line-height:1.02;letter-spacing:-.045em;text-wrap:balance}#ph-first p{margin:calc(var(--p-r)*1.2) 0 0}" +
      '@media(max-aspect-ratio:1/1){#ph-first section{width:auto;right:var(--p-pad)}#ph-first p{margin-top:calc(var(--p-r)*.6);font-size:calc(var(--p-r)*1.125)}}@media(min-aspect-ratio:1/1) and (max-height:480px){#ph-first h2{font-size:calc(var(--p-r)*2.2)}#ph-first p{margin-top:calc(var(--p-r)*.6)}}';
    document.head.appendChild(css);
    document.documentElement.setAttribute('data-paper', back ? 'in' : 'sign');
    var box = document.createElement('div');
    box.id = 'ph-first';
    box.setAttribute('aria-hidden', 'true');
    if (!from) box.className = 'in';
    box.innerHTML =
      '<div><img alt="" src="/about/img/blank.webp"></div><b data-words>peerhall</b><section data-words>' +
      (back ? '<h2>You\u2019re in.</h2><p>Opening your page.</p>' : '<h2>Sign in to start it.</h2><p>No password to make.</p>') +
      '</section>';
    document.documentElement.appendChild(box);
    if (from) hold(box.querySelector('img'));
  }
})();
