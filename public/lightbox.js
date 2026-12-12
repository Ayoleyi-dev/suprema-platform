/* ==========================================================================
   Suprema photo lightbox: every customer-facing photo can be opened full screen.

   - Any <img> rendered by app.js's img() helper (it carries data-fallback) is picked up
     automatically, including content rendered later (MutationObserver). Opt a custom
     photo in with data-lb, or out with data-lb-skip.
   - A photo that is not inside a clickable control opens on tap. A photo inside a card
     or tile that already does something (open the animal, select it for Share-a-Ram)
     gets an expand button, so the card keeps working. The small Share-a-Ram picker
     thumbnails expand on tap; the rest of the tile still selects the animal.
   - Animal photos open as a set (full profile + face & horns) with prev/next and swipe.
   - A filmed animal's set also has a 360° view: a "360° View" button at the top and a last
     slide. The viewer always opens on a photo. Its footage starts downloading in the background
     the moment it opens (not with Data Saver on: then the 360° slide asks for a tap first), and
     shows only when someone taps 360° or reaches that slide. Leaving the slide or closing the
     viewer stops the 360° view and frees its memory. Animals with no footage get neither.
   - Tap or double-click the big photo to zoom 2x at that point; Esc, the ✕ or a tap on
     the dark backdrop closes it. Decorative backdrops and the live cam are excluded.
   ========================================================================== */
(function () {
  'use strict';

  const EXCLUDE = '.hero-img, .cam-img, .spin-frame, .spin-viewer img, .kiosk-top img, #splash img, .lb img, [data-lb-skip], img[aria-hidden="true"]';
  const INTERACTIVE = 'button, a[href], [role="button"], [role="radio"], [data-action], label, summary';
  const TAP_THUMBS = '.gb-thumb';           // small picker thumbnails: tapping the photo expands it
  const ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const X = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>';
  const ARROW = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

  const css = `
  .lb-host { cursor: zoom-in; }
  .lb-tap { cursor: zoom-in; }
  .lb-expand { position: absolute; z-index: 4; width: 34px; height: 34px; border-radius: 999px; display: grid; place-items: center;
    background: rgba(7,25,15,.74); color: #F9F8F4; border: 1px solid rgba(200,155,60,.6); backdrop-filter: blur(6px);
    box-shadow: 0 6px 16px -8px rgba(0,0,0,.6); cursor: zoom-in; transition: background .2s, color .2s, transform .2s; }
  .lb-expand svg { width: 16px; height: 16px; }
  .lb-expand:hover, .lb-expand:focus-visible { background: #C89B3C; color: #0D2B1D; transform: scale(1.06); outline: none; }
  .lb-pos-tr { top: 10px; right: 10px; }
  .lb-pos-tl { top: 12px; left: 12px; }
  .lb-pos-mr { top: 50%; right: 10px; transform: translateY(-50%); }
  .lb-pos-mr:hover, .lb-pos-mr:focus-visible { transform: translateY(-50%) scale(1.06); }
  .lb-pos-br { right: 6px; bottom: 6px; }
  .lb-pos-sm { width: 22px; height: 22px; right: 3px; bottom: 3px; border-width: 1px; }
  .lb-pos-sm svg { width: 11px; height: 11px; }
  @media (pointer: coarse) {
    .lb-expand::after { content: ""; position: absolute; inset: -6px; border-radius: 999px; }
    .lb-pos-sm::after { inset: -5px; }
  }
  @media (hover: none) {
    .lb-expand:hover:not(:focus-visible) { background: rgba(7,25,15,.74); color: #F9F8F4; transform: none; }
    .lb-pos-mr:hover:not(:focus-visible) { transform: translateY(-50%); }
    .lb-btn:hover:not(:focus-visible) { background: rgba(249,248,244,.1); color: #F9F8F4; border-color: rgba(249,248,244,.25); }
  }
  body.lb-open { overflow: hidden; }
  .lb { position: fixed; inset: 0; z-index: 95; display: flex; flex-direction: column; align-items: center; justify-content: center;
    padding: 56px 12px 20px; animation: lbFade .25s ease; }
  .lb[hidden] { display: none !important; }
  .lb-backdrop { position: absolute; inset: 0; background: rgba(4,14,9,.92); backdrop-filter: blur(4px); }
  .lb-figure { position: relative; margin: 0; max-width: min(1200px, 100%); width: 100%; display: flex; flex-direction: column; align-items: center; min-height: 0; }
  .lb-stage { position: relative; max-width: 100%; overflow: hidden; border-radius: 16px; box-shadow: 0 30px 80px -30px rgba(0,0,0,.9); background: #0D2B1D; touch-action: pan-y pinch-zoom; }
  .lb-img { display: block; max-width: 100%; max-height: calc(100dvh - 150px); width: auto; height: auto; object-fit: contain; cursor: zoom-in;
    transition: transform .3s cubic-bezier(.22,.8,.24,1); user-select: none; -webkit-user-drag: none; }
  .lb-img.is-zoomed { transform: scale(2.2); cursor: zoom-out; }
  .lb-cap { margin-top: 12px; max-width: 100%; text-align: center; color: #F9F8F4; font-size: 14px; font-weight: 600; line-height: 1.4; padding: 0 8px; overflow-wrap: anywhere; }
  .lb-cap small { display: block; margin-top: 2px; font-size: 11px; font-weight: 700; letter-spacing: .16em; text-transform: uppercase; color: #E4CB93; }
  .lb-btn { position: absolute; z-index: 2; width: 44px; height: 44px; border-radius: 999px; display: grid; place-items: center; color: #F9F8F4;
    background: rgba(249,248,244,.1); border: 1px solid rgba(249,248,244,.25); cursor: pointer; transition: background .2s, color .2s; }
  .lb-btn svg { width: 20px; height: 20px; }
  .lb-btn:hover, .lb-btn:focus-visible { background: #C89B3C; color: #0D2B1D; border-color: #C89B3C; outline: none; }
  .lb-close { top: 10px; right: 10px; }
  .lb-prev { left: 10px; top: 50%; transform: translateY(-50%); }
  .lb-next { right: 10px; top: 50%; transform: translateY(-50%); }
  .lb-count { position: absolute; top: 18px; left: 50%; transform: translateX(-50%); z-index: 2; color: rgba(249,248,244,.75); font-size: 12px; font-weight: 700; letter-spacing: .12em; }
  @media (max-width: 640px) { .lb { padding: 56px 6px 16px; } .lb-prev, .lb-next { top: auto; bottom: 14px; transform: none; } .lb-prev { left: 14px; } .lb-next { right: 14px; }
    .lb-figure { padding-bottom: 54px; } .lb-img { max-height: calc(100dvh - 200px); } }
  .lb-360 { position: absolute; top: 10px; left: 10px; z-index: 3; height: 44px; padding: 0 16px 0 12px; border-radius: 999px; display: inline-flex; align-items: center; gap: 8px;
    color: #F9F8F4; background: rgba(249,248,244,.1); border: 1px solid rgba(249,248,244,.25); font: 700 13px/1 "Plus Jakarta Sans", system-ui, sans-serif; cursor: pointer; transition: background .2s, color .2s; }
  .lb-360 svg { width: 18px; height: 18px; flex: none; }
  .lb-360 small { font-weight: 600; font-size: 11px; opacity: .8; }
  .lb-360:hover, .lb-360:focus-visible, .lb-360[aria-pressed="true"] { background: #C89B3C; color: #0D2B1D; border-color: #C89B3C; outline: none; }
  .lb-spin { position: relative; width: min(1000px, calc(100vw - 24px), calc((100dvh - 170px) * 1.6)); aspect-ratio: 16 / 10; }
  .lb-spin.is-portrait-spin { width: min(calc(100vw - 24px), calc((100dvh - 170px) * .8)); aspect-ratio: 4 / 5; }
  .lb-gate { position: absolute; inset: 0; display: grid; place-content: center; justify-items: center; gap: 10px; padding: 20px; text-align: center; color: #F9F8F4;
    background-size: cover; background-position: center; }
  .lb-gate::before { content: ""; position: absolute; inset: 0; background: rgba(4,14,9,.62); }
  .lb-gate > * { position: relative; }
  .lb-gate button { height: 48px; padding: 0 20px; border-radius: 999px; background: #C89B3C; color: #0D2B1D; font-weight: 800; font-size: 14px; display: inline-flex; align-items: center; gap: 8px; cursor: pointer; }
  .lb-gate button svg { width: 18px; height: 18px; }
  .lb-gate p { font-size: 12.5px; color: rgba(249,248,244,.8); max-width: 280px; }
  @media (max-width: 640px) { .lb-360 { top: 8px; left: 8px; height: 40px; }
    .lb-spin, .lb-spin.is-portrait-spin { width: min(calc(100vw - 12px), calc((100dvh - 230px) * .8)); aspect-ratio: 4 / 5; } }
  @keyframes lbFade { from { opacity: 0; } }
  @media (prefers-reduced-motion: reduce) { .lb, .lb-img { animation: none !important; transition: none !important; } }`;

  /* ---------------------------------------------------------------- setup */
  const style = document.createElement('style');
  style.id = 'lb-style';
  style.textContent = css;
  document.head.appendChild(style);

  const box = document.createElement('div');
  box.className = 'lb';
  box.hidden = true;
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-modal', 'true');
  box.setAttribute('aria-label', 'Photo viewer');
  box.innerHTML = `<div class="lb-backdrop" data-lb-close></div>
    <span class="lb-count" aria-live="polite"></span>
    <button type="button" class="lb-btn lb-close" data-lb-close aria-label="Close photo">${X}</button>
    <button type="button" class="lb-360" aria-pressed="false" hidden></button>
    <button type="button" class="lb-btn lb-prev" aria-label="Previous photo">${ARROW('M15 5l-7 7 7 7')}</button>
    <button type="button" class="lb-btn lb-next" aria-label="Next photo">${ARROW('M9 5l7 7-7 7')}</button>
    <figure class="lb-figure"><div class="lb-stage"><img class="lb-img" alt=""></div><figcaption class="lb-cap"></figcaption></figure>`;
  document.body.appendChild(box);
  const bigImg = box.querySelector('.lb-img');
  const cap = box.querySelector('.lb-cap');
  const count = box.querySelector('.lb-count');
  const prevBtn = box.querySelector('.lb-prev');
  const nextBtn = box.querySelector('.lb-next');
  const stage = box.querySelector('.lb-stage');
  const spinBtn = box.querySelector('.lb-360');
  // spin: the live 360° viewer; spinId: the animal whose footage is downloading; pre: its download.
  const st = { items: [], index: 0, lastFocus: null, spin: null, spinHost: null, spinId: '', lastPhoto: 0, pre: null };
  const SPIN_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12a9 3.5 0 0 0 15.5 2.4M21 12a9 3.5 0 0 0-15.5-2.4" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/><path d="M16 12.6l2.6 1.9-1.1 3M8 11.4L5.4 9.5l1.1-3" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const PHOTO_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.9"/><circle cx="9" cy="10" r="1.8" fill="currentColor"/><path d="M4 18l5-5 4 4 3-3 4 4" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/></svg>';
  const app = () => window.SupremaApp || {};

  /* -------------------------------------------------------------- helpers */
  const isPhoto = (img) => img && img.tagName === 'IMG' && !img.matches(EXCLUDE) && (img.hasAttribute('data-fallback') || img.hasAttribute('data-lb') || img.closest('[data-lb]'));
  // A photo that recovered after a failed download carries ?retry=N; the set is found by its plain URL.
  const srcOf = (img) => (img.getAttribute('src') || img.currentSrc || img.src || '').replace(/[?&]retry=\d+$/, '');
  const labelOf = (img) => img.getAttribute('alt') || img.dataset.label || 'Suprema photo';

  function animals() {
    const app = window.SupremaApp && window.SupremaApp.state && window.SupremaApp.state.data;
    return (app && app.animals) || (window.SUPREMA_SEED && window.SUPREMA_SEED.animals) || [];
  }

  /* An animal photo opens with its sibling view (profile <-> face & horns). */
  function groupFor(img) {
    const src = srcOf(img);
    const own = { src, caption: labelOf(img), sub: img.dataset.label && img.dataset.label !== labelOf(img) ? img.dataset.label : '' };
    const a = animals().find((x) => x.images && (x.images.profile === src || x.images.face === src));
    if (!a) return { items: [own], index: 0 };
    const items = [];
    if (a.images.profile) items.push({ src: a.images.profile, caption: `${a.name} · full profile`, sub: `${a.id} · ${a.breed} · ${a.weight_kg}kg` });
    if (a.images.face) items.push({ src: a.images.face, caption: `${a.name} · face & horns`, sub: `${a.id} · ${a.breed} · ${a.weight_kg}kg` });
    if (app().has360?.(a.id)) items.push({ kind: '360', id: a.id, poster: a.images.profile, caption: `${a.name} · 360° view`, sub: `${a.id} · drag to turn` });
    return { items, index: Math.max(0, items.findIndex((i) => i.src === src)) };
  }

  function positionClass(host) {
    if (host.matches('.gb-thumb, .w-32, .gb-sum-media')) return host.matches('.gb-thumb') ? 'lb-pos-sm' : 'lb-pos-br';
    if (host.matches('.animal-media')) return 'lb-pos-mr';
    if (host.matches('.gallery-main')) return 'lb-pos-tl';
    return 'lb-pos-tr';
  }

  function decorate(img) {
    if (!isPhoto(img) || img.dataset.lbDone) return;
    const host = img.parentElement;
    if (!host) return;
    img.dataset.lbDone = '1';
    if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
    const interactive = img.closest(INTERACTIVE);
    const tapThumb = img.closest(TAP_THUMBS);
    if (!interactive || tapThumb) img.classList.add('lb-tap');
    if (host.querySelector(':scope > .lb-expand')) return;
    const btn = document.createElement('span');
    btn.className = 'lb-expand ' + positionClass(host);
    btn.setAttribute('role', 'button');
    btn.setAttribute('tabindex', '0');
    btn.setAttribute('aria-label', 'Expand photo: ' + labelOf(img));
    btn.innerHTML = ICON;
    host.appendChild(btn);
  }

  function scan(root) {
    if (!root || root.nodeType !== 1) return;
    if (root.tagName === 'IMG') decorate(root);
    else root.querySelectorAll('img').forEach(decorate);
  }

  /* --------------------------------------------------------------- viewer */
  /* ----------------------------------------------------------- 360° slide */
  const spinIndex = () => st.items.findIndex((i) => i.kind === '360');

  function leaveSpin() {
    if (st.spin) { st.spin.dispose(); st.spin = null; }
    if (st.spinHost) { st.spinHost.remove(); st.spinHost = null; }
    bigImg.hidden = false;
  }

  function startSpin(item) {
    st.spinHost.innerHTML = '';
    // Focus moves into the 360° view, so the arrow keys turn the animal there.
    st.spin = app().mount360(st.spinHost, item.id, { focus: true });
  }

  function showSpin(item) {
    bigImg.hidden = true;
    bigImg.removeAttribute('src');
    const host = document.createElement('div');
    host.className = 'lb-spin';
    stage.appendChild(host);
    st.spinHost = host;
    // Data Saver: nothing has downloaded yet, so the slide asks before fetching the footage.
    if (!st.pre) {
      const gate = document.createElement('div');
      gate.className = 'lb-gate';
      if (item.poster) gate.style.backgroundImage = `url("${item.poster.replace(/"/g, '%22')}")`;
      gate.innerHTML = `<button type="button" data-lb-load360>${SPIN_SVG}Tap to load the 360° view</button><p>Data Saver is on, so the footage (a few MB) loads only when you ask.</p>`;
      host.appendChild(gate);
      gate.querySelector('button').focus({ preventScroll: true });
      return;
    }
    startSpin(item);
  }

  /* The top button: "360° View" (with the download's progress) on a photo, "Photos" on the 360° slide. */
  function syncSpinBtn() {
    const at = spinIndex();
    spinBtn.hidden = at < 0;
    if (at < 0) return;
    const on360 = st.index === at;
    spinBtn.setAttribute('aria-pressed', String(on360));
    let note = '';
    if (!on360 && st.pre && !st.pre.ready && !st.pre.failed && st.pre.total) note = ` <small>${Math.floor(st.pre.done / st.pre.total * 100)}%</small>`;
    spinBtn.innerHTML = on360 ? `${PHOTO_SVG}<span>Photos</span>` : `${SPIN_SVG}<span>360° View</span>${note}`;
    spinBtn.setAttribute('aria-label', on360 ? 'Back to the photos' : '360° view');
  }

  // From the moment the viewer opens, the footage downloads in the background (not on Data Saver).
  function preloadSpin() {
    const at = spinIndex();
    st.pre = null;
    st.spinId = at < 0 ? '' : st.items[at].id;
    if (at < 0) return;
    // Each opening gets its own record, so a download still running from an earlier opening
    // updates nothing once the viewer has closed or moved on.
    const pre = { done: 0, total: 0, ready: false, failed: false };
    const job = app().preload360?.(st.spinId, (done, total) => {
      if (st.pre !== pre) return;
      pre.done = done; pre.total = total;
      syncSpinBtn();
    });
    if (!job) return;
    st.pre = pre;
    job.then(() => { pre.ready = true; }, () => { pre.failed = true; }).finally(() => { if (st.pre === pre) syncSpinBtn(); });
  }

  function show(i) {
    st.index = (i + st.items.length) % st.items.length;
    const item = st.items[st.index];
    bigImg.classList.remove('is-zoomed');
    leaveSpin();
    if (item.kind === '360') showSpin(item);
    else { bigImg.src = item.src; st.lastPhoto = st.index; }
    bigImg.alt = item.caption;
    cap.innerHTML = '';
    cap.append(document.createTextNode(item.caption));
    if (item.sub) { const s = document.createElement('small'); s.textContent = item.sub; cap.appendChild(s); }
    const many = st.items.length > 1;
    prevBtn.hidden = nextBtn.hidden = !many;
    count.textContent = many ? `${st.index + 1} / ${st.items.length}` : '';
    syncSpinBtn();
  }

  function open(img) {
    const g = groupFor(img);
    st.items = g.items;
    st.lastFocus = document.activeElement;
    box.hidden = false;
    document.body.classList.add('lb-open');
    preloadSpin();
    show(g.index);
    box.querySelector('.lb-close').focus({ preventScroll: true });
  }

  function close() {
    if (box.hidden) return;
    box.hidden = true;
    leaveSpin();
    st.spinId = '';
    st.pre = null;
    bigImg.classList.remove('is-zoomed');
    bigImg.removeAttribute('src');
    document.body.classList.remove('lb-open');
    if (st.lastFocus && document.contains(st.lastFocus)) st.lastFocus.focus({ preventScroll: true });
  }

  function hostImg(el) {
    const host = el.closest('.lb-expand')?.parentElement;
    return host ? Array.from(host.children).find((c) => c.tagName === 'IMG' && isPhoto(c)) : null;
  }

  /* -------------------------------------------------------------- events
     Capture phase on window, so a tap on an expand button or a tap-to-expand photo never
     also triggers the card or tile it sits in, and Esc closes only the photo, not the
     modal underneath. */
  window.addEventListener('click', (e) => {
    const t = e.target;
    if (!(t instanceof Element)) return;
    if (!box.hidden && box.contains(t)) {
      if (t.closest('[data-lb-close]')) { e.stopPropagation(); close(); return; }
      if (t.closest('.lb-prev')) { e.stopPropagation(); show(st.index - 1); return; }
      if (t.closest('.lb-next')) { e.stopPropagation(); show(st.index + 1); return; }
      if (t.closest('.lb-360')) {
        e.stopPropagation();
        const at = spinIndex();
        if (at >= 0) show(st.index === at ? st.lastPhoto : at);
        return;
      }
      if (t.closest('[data-lb-load360]')) {
        e.stopPropagation();
        const item = st.items[st.index];
        st.pre = { done: 0, total: 0, ready: false, failed: false };
        if (item && item.kind === '360') startSpin(item);
        return;
      }
      if (t === bigImg) {
        e.stopPropagation();
        const r = bigImg.getBoundingClientRect();
        bigImg.style.transformOrigin = `${((e.clientX - r.left) / r.width * 100).toFixed(1)}% ${((e.clientY - r.top) / r.height * 100).toFixed(1)}%`;
        bigImg.classList.toggle('is-zoomed');
      }
      return;
    }
    const expand = t.closest('.lb-expand');
    if (expand) {
      e.preventDefault(); e.stopPropagation();
      const img = hostImg(expand);
      if (img) open(img); else expand.remove();
      return;
    }
    if (t.tagName === 'IMG' && t.classList.contains('lb-tap') && isPhoto(t)) {
      e.preventDefault(); e.stopPropagation();
      open(t);
    }
  }, true);

  window.addEventListener('keydown', (e) => {
    if (!box.hidden) {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); return; }
      const inSpin = e.target instanceof Element && e.target.closest('.spin-viewer');
      if (inSpin && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) return;
      if (e.key === 'ArrowLeft' && st.items.length > 1) { e.preventDefault(); e.stopPropagation(); show(st.index - 1); return; }
      if (e.key === 'ArrowRight' && st.items.length > 1) { e.preventDefault(); e.stopPropagation(); show(st.index + 1); return; }
      if (e.key === 'Tab') {
        const f = Array.from(box.querySelectorAll('button, [tabindex="0"]')).filter((b) => !b.hidden && b.offsetParent !== null);
        const i = f.indexOf(document.activeElement);
        e.preventDefault();
        f[(i + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus();
      }
      return;
    }
    const expand = e.target instanceof Element && e.target.closest('.lb-expand');
    if (expand && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault(); e.stopPropagation();
      const img = hostImg(expand);
      if (img) open(img);
    }
  }, true);

  // Swipe between the photos of a set on touch screens. Only a clear sideways swipe with one finger counts:
  // not a pinch, not a mostly-vertical drag, and not a drag around a photo the browser is zoomed into.
  let touchX = null, touchY = 0, multiTouch = false;
  box.addEventListener('touchstart', (e) => {
    if (e.target instanceof Element && e.target.closest('.lb-spin')) { touchX = null; return; }
    if (e.touches.length > 1) multiTouch = true;
    touchX = e.touches.length === 1 && !multiTouch ? e.touches[0].clientX : null;
    touchY = e.touches.length === 1 ? e.touches[0].clientY : 0;
  }, { passive: true });
  box.addEventListener('touchend', (e) => {
    const startX = touchX;
    touchX = null;
    if (e.touches.length) return;
    const pinched = multiTouch;
    multiTouch = false;
    if (pinched || startX === null || st.items.length < 2 || bigImg.classList.contains('is-zoomed')) return;
    if ((window.visualViewport ? window.visualViewport.scale : 1) > 1.05) return;
    const dx = e.changedTouches[0].clientX - startX;
    const dy = e.changedTouches[0].clientY - touchY;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.3) show(st.index + (dx < 0 ? 1 : -1));
  }, { passive: true });
  box.addEventListener('touchcancel', () => { touchX = null; multiTouch = false; }, { passive: true });

  window.addEventListener('hashchange', close);

  scan(document.body);
  new MutationObserver((records) => {
    records.forEach((r) => r.addedNodes.forEach(scan));
  }).observe(document.body, { childList: true, subtree: true });

  window.SupremaLightbox = { open, close, scan };
})();
