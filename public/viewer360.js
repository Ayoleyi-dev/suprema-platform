/* ==========================================================================
   Suprema 360° view: drag-to-spin footage of a filmed animal.

   Loaded only when someone opens a filmed animal's photo viewer, animal page or kiosk sheet
   (app.js load360), never with the page. Footage frames come from assets/img/spin/<ID>/
   (tools/make_spin.py) and assets/img/spin/index.json.

     Suprema360.preload(entry, onProgress)  downloads the frames into the browser cache in
       the background and holds no decoded pictures, so it costs memory nothing. A failed
       download can be tried again.
     Suprema360.mount(host, { id, name, entry, onError })  draws the viewer into host and
       returns { dispose() }. dispose stops the animation and frees the decoded frames, for
       phones with little memory.

   Every frame is decoded once at the size it is shown; while the animal turns the two
   nearest frames are cross-faded, and when it comes to rest the view settles on a real frame.
   ========================================================================== */
(function () {
  'use strict';
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ESC[c]);
  function icons(root) {
    if (!window.lucide) return;
    try { window.lucide.createIcons({ attrs: { 'stroke-width': 1.8 }, root: root || document }); } catch (e) { /* icons are decoration */ }
  }

  const SPIN_DIRS = ['Front', 'Front-right', 'Right side', 'Rear-right', 'Rear', 'Rear-left', 'Left side', 'Front-left'];
  const SPIN_STOPS = [['Front', 0], ['Right', 90], ['Rear', 180], ['Left', 270]];
  const norm360 = (d) => ((d % 360) + 360) % 360;

  /* Frame model for a footage set. keyframes ([[deg, frame], ...], 0 = face, +90 = the animal's
     right side) correct for a camera that circles unevenly; a clip shorter than a full lap
     (arc < 360) sweeps back and forth across the angles it covers instead of jumping. */
  function spinModel(entry) {
    const n = Math.max(1, Number(entry.frames) || 0);
    const front = (Number(entry.front_frame) || 0) % n;
    const dir = Number(entry.direction) === -1 ? -1 : 1;
    const arc = Math.min(360, Math.max(90, Number(entry.arc) || 360));
    const partial = arc < 360;
    let kfs = Array.isArray(entry.keyframes) && entry.keyframes.length >= 2 ? entry.keyframes.map(([d, f]) => [Number(d), Number(f)]) : null;
    if (partial) {
      if (!kfs) { const step = arc / Math.max(1, n - 1); kfs = [[dir * (0 - front) * step, 0], [dir * (n - 1 - front) * step, n - 1]]; }
      kfs.sort((p, q) => p[0] - q[0]);
    } else {
      kfs = (kfs || [[0, front]]).map(([d, f]) => [norm360(d), f]).sort((p, q) => p[0] - q[0]);
      if (kfs[0][0] !== 0) kfs.unshift([0, front]);
      kfs.push([360, kfs[0][1] + dir * n]);
    }
    const lo = kfs[0][0], hi = kfs[kfs.length - 1][0], span = Math.max(1, hi - lo);
    const signed = (deg) => { const d = norm360(deg); return d > 180 ? d - 360 : d; };
    return {
      n, front, partial, lo, hi,
      // Display angle for a controller angle (triangle wave across a partial arc).
      angle(az) {
        if (!partial) return norm360(az);
        const t = (((az - lo) % (2 * span)) + 2 * span) % (2 * span);
        return lo + (t > span ? 2 * span - t : t);
      },
      // Exact (fractional) frame position for an angle: the viewer blends the two nearest frames.
      frameFloat(deg) {
        const d = partial ? Math.min(hi, Math.max(lo, deg)) : norm360(deg);
        let i = 0;
        while (i < kfs.length - 2 && d > kfs[i + 1][0]) i += 1;
        const [d0, f0] = kfs[i], [d1, f1] = kfs[i + 1] || kfs[i];
        const f = d1 === d0 ? f0 : f0 + (d - d0) / (d1 - d0) * (f1 - f0);
        return partial ? Math.min(n - 1, Math.max(0, f)) : ((f % n) + n) % n;
      },
      frameAt(deg) {
        const k = Math.round(this.frameFloat(deg));
        return partial ? k : k % n;
      },
      covers: (deg) => !partial || (signed(deg) >= lo - 10 && signed(deg) <= hi + 10),
      signed,
    };
  }

  function spinShell(info, entry) {
    const model = spinModel(entry);
    const stops = SPIN_STOPS.filter(([, deg]) => model.covers(deg));
    return `<div class="spin-viewer" tabindex="0" role="application" aria-roledescription="360 degree viewer" aria-label="360° view of ${esc(info.id)} ${esc(info.name)}. Drag or use the arrow keys to rotate.">
      <div class="spin-stage"></div>
      <div class="spin-top">
        <span class="spin-badge"><i data-lucide="video"></i>${esc(entry.badge || 'Real 360° walk-around')}</span>
        <span class="spin-deg"><svg viewBox="0 0 24 24" class="spin-compass" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" stroke-opacity=".35" stroke-width="1.5"/><path class="spin-needle" d="M12 3 L14.2 12 L12 10.6 L9.8 12 Z" fill="currentColor"/></svg><b>0°</b><small>Front</small></span>
      </div>
      <div class="spin-hint"><i data-lucide="move-3d"></i>Drag to spin · scroll or pinch to zoom</div>
      <p class="spin-note">${esc(entry.label || 'Actual footage of this animal, filmed at Suprema.')}</p>
      <div class="spin-bar">
        ${stops.map(([label, deg]) => `<button type="button" class="spin-chip" data-spin-goto="${deg}">${label}</button>`).join('')}
        <span class="flex-1"></span>
        <button type="button" class="spin-chip spin-icon" data-spin-auto aria-pressed="true" title="Auto-spin" aria-label="Toggle auto-spin"><i data-lucide="pause"></i></button>
      </div>
      <div class="spin-loading"><span class="spin-spinner"></span><span data-spin-progress>Loading 360° view…</span></div>
    </div>`;
  }

  /* Shared drag / inertia / zoom / keyboard model. az is in display degrees (0 = front). */
  function spinControls(root, initialDeg) {
    const c = { az: initialDeg, el: 14, zoom: 1, vel: 0, target: null, auto: true, dragging: false, lastInteract: 0, pointers: new Map(), pinch: 0 };
    const touch = () => { c.lastInteract = performance.now(); root.classList.add('is-touched'); };
    const onDown = (e) => {
      if (e.target.closest('.spin-bar')) return;
      try { root.setPointerCapture?.(e.pointerId); } catch (err) { /* pointer already released: drag still works without capture */ }
      c.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, t: performance.now() });
      if (c.pointers.size >= 2) { c.pinching = true; c.vel = 0; c.lastMove = 0; }
      c.dragging = true; c.target = null; c.vel = 0; touch();
      root.classList.add('is-dragging');
    };
    const onMove = (e) => {
      const prev = c.pointers.get(e.pointerId);
      if (!prev) return;
      const now = performance.now();
      if (c.pinching || c.pointers.size >= 2) {
        // Pinch zoom uses the first two contacts; extra contacts (a resting palm) and the
        // finger left after a pinch never rotate the model.
        const pts = [...c.pointers.values()].slice(0, 2);
        c.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, t: now });
        const [p1, p2] = [...c.pointers.values()].slice(0, 2);
        if (p1 && p2 && pts.length === 2) {
          const dist = Math.hypot(p1.x - p2.x, p1.y - p2.y);
          const before = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
          if (before > 0 && dist > 0) c.zoom = Math.min(1.45, Math.max(0.6, c.zoom * (before / dist)));
        }
        c.vel = 0;
        touch();
        return;
      }
      const dx = e.clientX - prev.x;
      const dy = e.clientY - prev.y;
      const dt = Math.max(8, now - prev.t) / 1000;
      c.az += dx * 0.45;
      c.el = Math.min(48, Math.max(2, c.el + dy * 0.18));
      c.vel = (dx * 0.45) / dt;
      c.lastMove = now;
      c.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, t: now });
      touch();
    };
    const onUp = (e) => {
      c.pointers.delete(e.pointerId);
      if (!c.pointers.size) { c.dragging = false; c.pinching = false; root.classList.remove('is-dragging'); }
      c.vel = c.pinching || performance.now() - (c.lastMove || 0) > 90 ? 0 : Math.max(-720, Math.min(720, c.vel));
    };
    const onWheel = (e) => { e.preventDefault(); c.zoom = Math.min(1.45, Math.max(0.6, c.zoom * (1 + e.deltaY * 0.0012))); touch(); };
    const onKey = (e) => {
      const step = { ArrowLeft: -15, ArrowRight: 15 }[e.key];
      if (step !== undefined) { e.preventDefault(); c.target = (c.target ?? c.az) + step; touch(); }
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); c.el = Math.min(48, Math.max(2, c.el + (e.key === 'ArrowUp' ? 6 : -6))); touch(); }
      if (e.key === 'Home') { e.preventDefault(); c.goto(0); }
    };
    root.addEventListener('pointerdown', onDown);
    root.addEventListener('pointermove', onMove);
    root.addEventListener('pointerup', onUp);
    root.addEventListener('pointercancel', onUp);
    root.addEventListener('wheel', onWheel, { passive: false });
    root.addEventListener('keydown', onKey);
    c.goto = (deg) => {
      const cur = norm360(c.az);
      let delta = norm360(deg) - cur;
      if (delta > 180) delta -= 360;
      if (delta < -180) delta += 360;
      c.target = c.az + delta; c.vel = 0; touch();
    };
    c.step = (dt) => {
      if (c.dragging) return;
      if (c.target !== null) {
        const diff = c.target - c.az;
        c.az += diff * Math.min(1, dt * 7);
        if (Math.abs(diff) < 0.2) { c.az = c.target; c.target = null; }
      } else if (Math.abs(c.vel) > 2) {
        c.az += c.vel * dt;
        c.vel *= Math.pow(0.03, dt);
      } else if (c.auto && performance.now() - c.lastInteract > 3500) {
        c.az += 22 * dt;
      }
    };
    c.destroy = () => {
      root.removeEventListener('pointerdown', onDown);
      root.removeEventListener('pointermove', onMove);
      root.removeEventListener('pointerup', onUp);
      root.removeEventListener('pointercancel', onUp);
      root.removeEventListener('wheel', onWheel);
      root.removeEventListener('keydown', onKey);
    };
    return c;
  }

  function bindSpinHud(root, ctl, onMeasure, angleOf = () => ctl.az) {
    const deg = $('.spin-deg b', root);
    const dir = $('.spin-deg small', root);
    const needle = $('.spin-needle', root);
    const chips = $$('[data-spin-goto]', root);
    const autoBtn = $('[data-spin-auto]', root);
    root.addEventListener('click', (e) => {
      const go = e.target.closest('[data-spin-goto]');
      if (go) { ctl.goto(Number(go.dataset.spinGoto)); return; }
      if (e.target.closest('[data-spin-auto]')) {
        ctl.auto = !ctl.auto;
        autoBtn.setAttribute('aria-pressed', String(ctl.auto));
        autoBtn.innerHTML = `<i data-lucide="${ctl.auto ? 'pause' : 'play'}"></i>`;
        icons(autoBtn);
        if (ctl.auto) ctl.lastInteract = 0;
        return;
      }
      const m = e.target.closest('[data-spin-measure]');
      if (m && onMeasure) {
        const on = m.getAttribute('aria-pressed') !== 'true';
        m.setAttribute('aria-pressed', String(on));
        onMeasure(on);
      }
    });
    let lastShown = -1;
    return () => {
      const d = Math.round(norm360(angleOf())) % 360;
      if (d === lastShown) return;
      lastShown = d;
      deg.textContent = d + '°';
      dir.textContent = SPIN_DIRS[Math.round(d / 45) % 8];
      needle.setAttribute('transform', `rotate(${d} 12 12)`);
      chips.forEach((c) => c.setAttribute('aria-pressed', String(Math.abs(((d - Number(c.dataset.spinGoto) + 540) % 360) - 180) < 8)));
    };
  }

  /* ---------------------------------------------------------- downloading */
  const frameUrls = (entry) => {
    const n = Number(entry.frames) || 0;
    const pad = Number(entry.pad) || 2;
    return Array.from({ length: n }, (_, i) => `${entry.path}frame_${String(i).padStart(pad, '0')}.jpg`);
  };
  const downloads = new Map();   // frame folder -> { promise, done, listeners }

  /* Fetch every frame into the browser cache, six at a time. Nothing is decoded or kept, so a
     background download costs no memory; mount() then reads the frames from the cache. */
  function preload(entry, onProgress) {
    const key = entry.path;
    let job = downloads.get(key);
    if (!job) {
      const urls = frameUrls(entry);
      job = { done: 0, total: urls.length, listeners: new Set() };
      job.promise = (async () => {
        let next = 0;
        let failed = 0;
        const worker = async () => {
          while (next < urls.length) {
            const url = urls[next++];
            try {
              const res = await fetch(url, { cache: 'force-cache' });
              if (!res.ok) throw new Error(String(res.status));
              await res.blob();
            } catch (e) { failed += 1; }
            job.done += 1;
            job.listeners.forEach((fn) => { try { fn(job.done, job.total); } catch (e) { /* listener gone */ } });
          }
        };
        await Promise.all(Array.from({ length: Math.min(6, urls.length) }, worker));
        // Frames that failed are fetched again next time, so a partly failed download isn't kept.
        if (failed) downloads.delete(key);
        if (failed > urls.length / 3) throw new Error(`${failed} of ${urls.length} frames failed`);
        return job.total;
      })();
      job.promise.catch(() => downloads.delete(key));
      downloads.set(key, job);
    }
    if (onProgress) { job.listeners.add(onProgress); onProgress(job.done, job.total); job.promise.finally(() => job.listeners.delete(onProgress)).catch(() => {}); }
    return job.promise;
  }

  /* Footage spin, drawn on a canvas. Every frame is decoded once up front (at the size it is
     shown), so turning never waits for a JPEG decode; while the animal turns the two nearest
     frames are cross-faded, so motion is continuous instead of jumping 5° at a time, and when
     it comes to rest the view settles exactly on the closest real frame. */
  async function buildFootageSpin(root, info, entry, viewer) {
    const n = Number(entry.frames) || 0;
    if (!n) throw new Error('empty frame set');
    const urls = frameUrls(entry);
    const progress = $('[data-spin-progress]', root);
    // Frames the background download already fetched come straight from the browser cache.
    await preload(entry, (done) => { if (progress) progress.textContent = `Loading 360° view ${Math.round(done / n * 100)}%`; });
    if (viewer.disposed) return;
    const frames = await Promise.all(urls.map((src) => new Promise((resolve) => {
      const im = new Image();
      im.decoding = 'async';
      im.onload = im.onerror = () => resolve(im);
      im.src = src;
    })));
    if (viewer.disposed) return;
    const okFrames = frames.filter((im) => im.naturalWidth > 0);
    if (okFrames.length < Math.min(8, n)) throw new Error('frames failed to load');
    const model = spinModel(entry);
    if (entry.fit === 'contain') {
      root.classList.add('is-contain');
      if (okFrames[0].naturalHeight > okFrames[0].naturalWidth) root.parentElement?.classList.add('is-portrait-spin');
    }
    const canvas = document.createElement('canvas');
    canvas.className = 'spin-frame spin-canvas';
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', `${info.name}, interactive 360 degree preview`);
    $('.spin-stage', root).appendChild(canvas);
    const ctx = canvas.getContext('2d');
    if (progress) progress.textContent = 'Preparing smooth spin…';
    // Decode at display size (capped at 1.5x on high-density phones) to keep memory modest.
    const box = Math.max(canvas.clientWidth, canvas.clientHeight, 320) * Math.min(window.devicePixelRatio || 1, 1.5);
    const bitmaps = await Promise.all(frames.map(async (im) => {
      if (!im.naturalWidth) return null;
      const k = Math.min(1, box / Math.max(im.naturalWidth, im.naturalHeight));
      try {
        if (window.createImageBitmap) return await createImageBitmap(im, { resizeWidth: Math.round(im.naturalWidth * k), resizeHeight: Math.round(im.naturalHeight * k), resizeQuality: 'high' });
      } catch (e) { /* older browser: fall back to the decoded image element */ }
      try { await im.decode(); } catch (e) { /* already decoded or decode() unsupported */ }
      return im;
    }));
    if (viewer.disposed) { bitmaps.forEach((b) => b?.close?.()); return; }
    const near = (i) => bitmaps[i] || okFrames[0];
    const cover = entry.fit !== 'contain';
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const paint = (bm, alpha, w, h, zoom) => {
      const sc = (cover ? Math.max(w / bm.width, h / bm.height) : Math.min(w / bm.width, h / bm.height)) / zoom;
      const dw = bm.width * sc, dh = bm.height * sc;
      ctx.globalAlpha = alpha;
      ctx.drawImage(bm, (w - dw) / 2, (h - dh) / 2, dw, dh);
    };
    let drawnF = -1, drawnZoom = 0;
    const draw = (f, zoom) => {
      const w = Math.max(1, Math.round(canvas.clientWidth * dpr)), h = Math.max(1, Math.round(canvas.clientHeight * dpr));
      const resized = canvas.width !== w || canvas.height !== h;
      if (resized) { canvas.width = w; canvas.height = h; ctx.imageSmoothingQuality = 'high'; }
      if (!resized && Math.abs(f - drawnF) < 0.002 && zoom === drawnZoom) return;
      drawnF = f; drawnZoom = zoom;
      const i0 = Math.floor(f) % n, t = f - Math.floor(f);
      const i1 = model.partial ? Math.min(n - 1, i0 + 1) : (i0 + 1) % n;
      ctx.clearRect(0, 0, w, h);
      paint(near(i0), 1, w, h, zoom);
      if (t > 0.004) paint(near(i1), t, w, h, zoom);
      ctx.globalAlpha = 1;
    };
    const ctl = spinControls(root, 0);
    ctl.el = 0;
    if (model.partial) {
      // Stops move within the filmed arc; the controller angle is folded back into it first.
      ctl.goto = (deg) => {
        ctl.az = model.angle(ctl.az);
        ctl.target = Math.min(model.hi, Math.max(model.lo, model.signed(deg)));
        ctl.vel = 0; ctl.lastInteract = performance.now(); root.classList.add('is-touched');
      };
    }
    const hud = bindSpinHud(root, ctl, null, () => model.angle(ctl.az));
    // Shortest signed distance between two frame positions (wraps around on a full lap).
    const gap = (from, to) => (model.partial ? to - from : ((to - from + n * 1.5) % n) - n / 2);
    let shownF = model.frameFloat(model.angle(ctl.az));
    let lastRaw = shownF;
    let lastMove = performance.now();
    let raf = 0;
    let last = performance.now();
    const tick = (now) => {
      if (viewer.disposed) return;
      raf = requestAnimationFrame(tick);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      ctl.step(dt);
      const raw = model.frameFloat(model.angle(ctl.az));
      if (Math.abs(gap(lastRaw, raw)) > 1e-4) lastMove = now;
      lastRaw = raw;
      // Follow the drag closely while moving; once still for a moment, settle on the nearest frame.
      const goal = now - lastMove > 140 ? (model.partial ? Math.round(raw) : Math.round(raw) % n) : raw;
      shownF += gap(shownF, goal) * Math.min(1, dt * (now - lastMove > 140 ? 9 : 22));
      if (!model.partial) shownF = ((shownF % n) + n) % n;
      draw(shownF, ctl.zoom);
      hud();
    };
    draw(shownF, ctl.zoom);
    canvas.dataset.ready = '1';
    raf = requestAnimationFrame(tick);
    viewer.cleanup.push(() => cancelAnimationFrame(raf), () => ctl.destroy(), () => bitmaps.forEach((b) => b?.close?.()));
  }

  /* -------------------------------------------------------------- mounting */
  function mount(host, info) {
    const viewer = {
      disposed: false,
      cleanup: [],
      dispose() {
        if (this.disposed) return;
        this.disposed = true;
        this.cleanup.forEach((fn) => { try { fn(); } catch (e) { /* already torn down */ } });
        this.cleanup = [];
        host.classList.remove('is-portrait-spin');
      },
    };
    host.innerHTML = spinShell(info, info.entry);
    icons(host);
    const root = $('.spin-viewer', host);
    // Keyboard users land in the viewer, where the arrow keys turn the animal.
    if (info.focus) root.focus({ preventScroll: true });
    buildFootageSpin(root, info, info.entry, viewer)
      .then(() => { if (!viewer.disposed) $('.spin-loading', root)?.remove(); })
      .catch((err) => {
        if (viewer.disposed) return;
        console.warn('[suprema] 360° view unavailable', err);
        viewer.cleanup.forEach((fn) => { try { fn(); } catch (e) { /* partial viewer */ } });
        viewer.cleanup = [];
        const box = $('.spin-loading', root);
        if (box) {
          box.classList.add('is-error');
          box.innerHTML = '<span>The 360° view didn\'t load. Check your connection.</span><button type="button" class="spin-chip" data-spin-retry>Try again</button>';
          const retry = box.querySelector('[data-spin-retry]');
          retry.addEventListener('click', () => { viewer.dispose(); const again = mount(host, { ...info, focus: true }); viewer.dispose = () => again.dispose(); });
          if (info.focus) retry.focus({ preventScroll: true });
        }
        info.onError?.(err);
      });
    return viewer;
  }

  window.Suprema360 = { preload, mount };
})();
