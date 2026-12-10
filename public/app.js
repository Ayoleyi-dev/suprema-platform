/* ==========================================================================
   Suprema Livestock & Genetics: web app
   Customer Storefront · Reception Kiosk · Suprema Command

   Dual mode: on load we probe /api/health. With the FastAPI backend running,
   every read/write goes to SQLite through /api/*. Without it (GitHub Pages,
   file://), the same operations run against seed_data.js + localStorage with
   identical validation and response shapes, so the demo behaves the same.
   ========================================================================== */
(function () {
  'use strict';

  /* ------------------------------------------------------------ utilities */
  const SEED = window.SUPREMA_SEED;
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ESC[c]);
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const isoNow = () => new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
  const isoAt = (ms) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z');
  const round1 = (n) => Math.round(n * 10) / 10;
  const byNewest = (a, b) => (b.created_at || '').localeCompare(a.created_at || '') || (b.id || 0) - (a.id || 0);
  let uidCounter = 0;
  const uid = () => 'u' + (++uidCounter);

  class AppError extends Error {
    constructor(message, status = 400) { super(message); this.status = status; }
  }

  const LAGOS_TZ = 'Africa/Lagos';
  const ymd = new Intl.DateTimeFormat('en-CA', { timeZone: LAGOS_TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
  const lagosToday = () => ymd.format(new Date());
  const addDays = (isoDate, n) => {
    const d = new Date(isoDate + 'T12:00:00Z');
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  };
  const fmtDate = (isoDate, opts = { day: 'numeric', month: 'short', year: 'numeric' }) =>
    isoDate ? new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', ...opts }).format(new Date(isoDate.slice(0, 10) + 'T12:00:00Z')) : '—';
  const fmtDateTime = (iso) => iso ? new Intl.DateTimeFormat('en-GB', { timeZone: LAGOS_TZ, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(iso)) : '—';
  const fmtTime = (iso) => new Intl.DateTimeFormat('en-GB', { timeZone: LAGOS_TZ, hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
  function ago(iso) {
    const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
    if (s < 45) return 'just now';
    if (s < 3600) return Math.round(s / 60) + ' min ago';
    if (s < 86400) return Math.round(s / 3600) + ' h ago';
    return Math.round(s / 86400) + ' d ago';
  }

  /* ---------------------------------------------------------------- state */
  const state = {
    live: false,
    apiBase: '',
    mode: 'storefront',
    tab: 'showroom',
    currency: localStorage.getItem('suprema.currency') || 'NGN',
    data: null,
    filters: { category: 'All', weight: 'All' },
    kioskFilter: 'All',
    agroMode: 'retail',
    feedFilter: 'all',
    groupBuy: { animalId: null, shares: 4 },
    lastSplit: null,
    charts: {},
    feedSeen: null,
    prevRevenue: null,
    signature: '',
    cam: { bay: 0, start: Date.now() - (37 * 60 + 12) * 1000, heart: 96, speed: 4.5 },
    spinViewer: null,
    lastFocus: null,
  };
  if (!['NGN', 'GBP', 'USD'].includes(state.currency)) state.currency = 'NGN';

  /* ----------------------------------------------------------- currency */
  const rates = () => (state.data?.meta?.currency?.rates) || SEED.meta.currency.rates;
  const NUM = {
    NGN: new Intl.NumberFormat('en-NG', { maximumFractionDigits: 0 }),
    GBP: new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP', minimumFractionDigits: 2, maximumFractionDigits: 2 }),
    USD: new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 }),
  };
  function fmt(ngn, cur = state.currency) {
    const n = Number(ngn) || 0;
    if (cur === 'NGN') return '₦' + NUM.NGN.format(Math.round(n));
    return NUM[cur].format(n / rates()[cur]);
  }
  const money = (ngn, cls = '') => `<span class="num ${cls}" data-ngn="${Number(ngn) || 0}">${fmt(ngn)}</span>`;
  const ngnRef = (ngn) => `<span class="ngn-ref" data-ngn-ref="${Number(ngn) || 0}"${state.currency === 'NGN' ? ' hidden' : ''}>≈ ₦${NUM.NGN.format(Math.round(ngn))}</span>`;
  function refreshPrices(root = document) {
    $$('[data-ngn]', root).forEach((el) => { el.textContent = fmt(el.dataset.ngn); });
    $$('[data-ngn-ref]', root).forEach((el) => { el.hidden = state.currency === 'NGN'; });
    $$('option[data-fee]', root).forEach((el) => { el.textContent = zoneLabel(el.dataset.name, Number(el.dataset.fee)); });
  }

  /* ================================================================ DATA */
  const API_PATHS = { orders: 'orders', group_buys: 'group-buys', ai_bookings: 'ai-bookings', wholesale: 'wholesale' };

  const Api = {
    async probe() {
      // ?static=1 forces the GitHub Pages behaviour even when the backend is running.
      if (new URLSearchParams(location.search).has('static')) return null;
      const bases = [];
      if (location.protocol.startsWith('http')) bases.push('');
      const h = location.hostname;
      if (location.protocol === 'file:' || ((h === 'localhost' || h === '127.0.0.1') && location.port !== '8000')) bases.push('http://localhost:8000');
      for (const base of bases) {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 1500);
        try {
          const res = await fetch(base + '/api/health', { signal: ctrl.signal, cache: 'no-store' });
          if (res.ok && (await res.json()).status === 'ok') return base;
        } catch (e) { /* not reachable: try the next base, then fall back to static mode */ }
        finally { clearTimeout(timer); }
      }
      return null;
    },
    async req(method, path, body) {
      const res = await fetch(state.apiBase + path, {
        method,
        cache: 'no-store',
        headers: body ? { 'Content-Type': 'application/json' } : undefined,
        body: body ? JSON.stringify(body) : undefined,
      });
      let payload = null;
      try { payload = await res.json(); } catch (e) { payload = null; }
      if (!res.ok) throw new AppError((payload && payload.detail) || `Request failed (${res.status})`, res.status);
      return payload;
    },
  };

  /* Static-mode engine: mirrors backend/main.py rules on top of localStorage. */
  const LocalStore = {
    db: null,
    key() { return 'suprema.demo.' + SEED.meta.seed_version; },
    load() {
      try {
        const raw = localStorage.getItem(this.key());
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && Array.isArray(parsed.animals) && parsed.seq) { this.db = parsed; return; }
        }
      } catch (e) { /* corrupt or blocked storage: rebuild from seed below */ }
      this.reset();
    },
    save() {
      try { localStorage.setItem(this.key(), JSON.stringify(this.db)); }
      catch (e) { console.warn('[suprema] localStorage unavailable; demo changes will last until refresh.', e); }
    },
    reset() { this.db = buildFromSeed(); this.save(); },
    adopt(snapshot) {
      const d = clone(snapshot);
      const maxId = (rows) => rows.reduce((m, r) => Math.max(m, r.id || 0), 0);
      this.db = {
        meta: d.meta, animals: d.animals, agro_products: d.agro_products, studs: d.studs, maternity: d.maternity,
        staff_roles: d.staff_roles, orders: d.orders || [], group_buys: d.group_buys || [], ai_bookings: d.ai_bookings || [],
        wholesale: d.wholesale || [], stock_movements: d.stock_movements || [],
        seq: { orders: maxId(d.orders || []), group_buys: maxId(d.group_buys || []), ai_bookings: maxId(d.ai_bookings || []), wholesale: maxId(d.wholesale || []), stock_movements: maxId(d.stock_movements || []) },
      };
      this.save();
    },
    snapshot() {
      const d = this.db;
      const names = Object.fromEntries(d.agro_products.map((p) => [p.id, p.name]));
      return clone({
        meta: d.meta, animals: d.animals, agro_products: d.agro_products, studs: d.studs, maternity: d.maternity, staff_roles: d.staff_roles,
        orders: [...d.orders].sort(byNewest), group_buys: [...d.group_buys].sort(byNewest),
        ai_bookings: [...d.ai_bookings].sort(byNewest), wholesale: [...d.wholesale].sort(byNewest),
        stock_movements: [...d.stock_movements].sort(byNewest).slice(0, 30).map((m) => ({ ...m, product_name: names[m.product_id] })),
        metrics: this.metrics(),
      });
    },
    metrics() {
      const d = this.db;
      const today = lagosToday();
      const counted = d.orders.filter((o) => o.status !== 'Cancelled');
      const byChannel = {};
      counted.forEach((o) => { byChannel[o.channel] = (byChannel[o.channel] || 0) + o.total_ngn; });
      const salt = d.agro_products.find((p) => p.id === 'AGR-001');
      const count = (status) => d.animals.filter((a) => a.status === status).length;
      return {
        herd: d.meta.herd, fleet: d.meta.fleet,
        revenue_ngn: counted.reduce((s, o) => s + o.total_ngn, 0),
        revenue_today_ngn: counted.filter((o) => ymd.format(new Date(o.created_at)) === today).reduce((s, o) => s + o.total_ngn, 0),
        revenue_by_channel: byChannel,
        orders_count: d.orders.length,
        orders_pending: d.orders.filter((o) => o.status === 'Pending').length,
        group_buys_count: d.group_buys.length,
        ai_bookings_count: d.ai_bookings.length,
        wholesale_count: d.wholesale.length,
        animals_available: count('Available'),
        animals_reserved: count('Reserved'),
        salt_lick_margin_pct: salt ? Math.round((salt.price_ngn - salt.unit_cost_ngn) / salt.price_ngn * 100) : 0,
        agro_stock_value_ngn: d.agro_products.reduce((s, p) => s + p.stock * p.price_ngn, 0),
      };
    },
    commit(result) { this.save(); return clone({ ...result, metrics: this.metrics() }); },
    zone(id) {
      const z = this.db.meta.delivery_zones.find((x) => x.id === id);
      if (!z) throw new AppError(`Unknown delivery zone '${id}'.`, 422);
      return z;
    },
    createOrder(p) {
      const d = this.db, meta = d.meta;
      validatePerson(p.customer_name, p.customer_phone);
      if (!p.delivery_date || p.delivery_date < lagosToday()) throw new AppError('Delivery date cannot be in the past.', 422);
      if (!meta.delivery_slots.includes(p.delivery_slot)) throw new AppError('Please choose one of the listed delivery windows.', 422);
      const zone = this.zone(p.delivery_zone);
      const address = (p.customer_address || '').trim();
      if (zone.id !== 'collect' && address.length < 5) throw new AppError('Please enter a Lagos delivery address.', 422);
      let quantity, unit, name, fulfillment = null, processing = 0, animal = null, product = null;
      if (p.item_type === 'animal') {
        if ((p.quantity ?? 1) !== 1) throw new AppError('Each animal is unique: quantity must be 1.', 422);
        animal = d.animals.find((a) => a.id === p.item_id);
        if (!animal) throw new AppError(`Animal ${p.item_id} not found.`, 404);
        if (animal.status !== 'Available') throw new AppError(`${animal.id} ${animal.name} has just been reserved. Please choose another animal.`, 409);
        quantity = 1; unit = animal.price_ngn; name = animal.name;
        fulfillment = p.fulfillment || 'live';
        if (fulfillment === 'processed') processing = meta.processing_fee_ngn;
      } else {
        product = d.agro_products.find((x) => x.id === p.item_id);
        if (!product) throw new AppError(`Product ${p.item_id} not found.`, 404);
        quantity = parseInt(p.quantity, 10);
        if (!(quantity >= 1 && quantity <= 500)) throw new AppError('Quantity must be between 1 and 500.', 422);
        if (product.stock < quantity) throw new AppError(`Only ${product.stock} × ${product.name} left in stock.`, 409);
        unit = product.price_ngn; name = product.name;
      }
      const id = ++d.seq.orders;
      const ts = isoNow();
      const order = {
        id, ref: `ORD-${1000 + id}`, item_type: p.item_type, item_id: p.item_id, item_name: name, quantity, unit_price_ngn: unit,
        fulfillment, processing_fee_ngn: processing, delivery_zone: zone.id, delivery_zone_name: zone.name, delivery_fee_ngn: zone.fee_ngn,
        delivery_date: p.delivery_date, delivery_slot: p.delivery_slot, customer_name: p.customer_name.trim(), customer_phone: p.customer_phone.trim(),
        customer_address: address || (zone.id === 'collect' ? 'Collect at front desk' : ''), notes: (p.notes || '').trim(),
        channel: p.channel || 'Storefront', total_ngn: unit * quantity + processing + zone.fee_ngn, status: 'Pending', created_at: ts, updated_at: ts,
      };
      d.orders.push(order);
      if (animal) { animal.status = 'Reserved'; animal.reserved_by = order.ref; }
      if (product) {
        product.stock -= quantity;
        d.stock_movements.push({ id: ++d.seq.stock_movements, product_id: product.id, delta: -quantity, reason: `${order.channel} sale · ${order.ref}`, stock_after: product.stock, created_at: ts });
      }
      return this.commit({ order });
    },
    setStatus(kind, id, status) {
      const d = this.db;
      const flow = d.meta.status_flows[kind];
      if (!flow.includes(status)) throw new AppError(`Status must be one of: ${flow.join(', ')}.`, 422);
      const rec = d[kind].find((r) => r.id === Number(id));
      if (!rec) throw new AppError('Record not found.', 404);
      rec.status = status; rec.updated_at = isoNow();
      const sync = (animalId, holder) => {
        const a = d.animals.find((x) => x.id === animalId && x.reserved_by === holder);
        if (a) a.status = status === 'Completed' ? 'Sold' : 'Reserved';
      };
      if (kind === 'orders' && rec.item_type === 'animal') sync(rec.item_id, rec.ref);
      if (kind === 'group_buys') sync(rec.animal_id, rec.code);
      const label = { orders: 'order', group_buys: 'group_buy', ai_bookings: 'booking', wholesale: 'inquiry' }[kind];
      return this.commit({ [label]: rec });
    },
    createGroupBuy(p) {
      const d = this.db;
      if (![2, 4, 6, 8].includes(p.shares)) throw new AppError('Shares must be 2, 4, 6 or 8.', 422);
      if (!Array.isArray(p.participants) || p.participants.length !== p.shares) throw new AppError(`Please add exactly ${p.shares} participants.`, 422);
      p.participants.forEach((x, i) => {
        if ((x.name || '').trim().length < 2) throw new AppError(`Participant ${i + 1}: please enter a name.`, 422);
        if ((x.address || '').trim().length < 3) throw new AppError(`Participant ${i + 1}: please enter a Lagos address.`, 422);
      });
      const animal = d.animals.find((a) => a.id === p.animal_id);
      if (!animal) throw new AppError(`Animal ${p.animal_id} not found.`, 404);
      if (animal.status !== 'Available') throw new AppError(`${animal.id} ${animal.name} is no longer available for a split.`, 409);
      const dressing = d.meta.dressing_pct[animal.category] ?? 0.48;
      let code;
      do { code = 'SUP-' + Array.from({ length: 4 }, () => 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 31)]).join(''); }
      while (d.group_buys.some((g) => g.code === code));
      const ts = isoNow();
      const gb = {
        id: ++d.seq.group_buys, code, animal_id: animal.id, animal_name: animal.name, shares: p.shares, total_ngn: animal.price_ngn,
        per_person_ngn: Math.ceil(animal.price_ngn / p.shares), meat_share_kg: round1(animal.weight_kg * dressing / p.shares),
        participants: p.participants.map((x) => ({ name: x.name.trim(), address: x.address.trim(), gift_note: (x.gift_note || '').trim() })),
        status: 'Pending', created_at: ts, updated_at: ts,
      };
      d.group_buys.push(gb);
      animal.status = 'Reserved'; animal.reserved_by = code;
      return this.commit({ group_buy: gb, share_url: `https://suprema.ng/split/${code}` });
    },
    createAiBooking(p) {
      const d = this.db;
      validatePerson(p.breeder_name, p.phone);
      const count = parseInt(p.female_count, 10);
      if (!(count >= 1 && count <= 500)) throw new AppError('Please enter how many ewes or does (1–500).', 422);
      if (!p.preferred_date || p.preferred_date < lagosToday()) throw new AppError('Preferred date cannot be in the past.', 422);
      const stud = d.studs.find((s) => s.id === p.stud_id);
      if (!stud) throw new AppError(`Stud ${p.stud_id} not found.`, 404);
      if (stud.booking_type === 'session') {
        if (count > stud.straws_available) throw new AppError(`Only ${stud.straws_available} straws are banked. Reduce the number of does or join the next collection.`, 409);
        stud.straws_available -= count;
      } else {
        stud.waitlist_count += 1;
      }
      const ts = isoNow();
      const id = ++d.seq.ai_bookings;
      const booking = {
        id, ref: `AIB-${2040 + id}`, stud_id: stud.id, stud_name: stud.name, booking_type: stud.booking_type, breeder_name: p.breeder_name.trim(),
        phone: p.phone.trim(), female_count: count, preferred_date: p.preferred_date, farm_location: (p.farm_location || '').trim(),
        notes: (p.notes || '').trim(), status: 'Pending', created_at: ts, updated_at: ts,
      };
      d.ai_bookings.push(booking);
      return this.commit({ booking, stud });
    },
    createWholesale(p) {
      const d = this.db;
      validatePerson(p.contact_name, p.phone);
      if ((p.business_name || '').trim().length < 2) throw new AppError('Please enter the farm or business name.', 422);
      const zone = this.zone(p.delivery_zone);
      if (!p.lines || !p.lines.length) throw new AppError('Choose at least one product (10+ units).', 422);
      const lines = p.lines.map((l) => {
        const product = d.agro_products.find((x) => x.id === l.product_id);
        if (!product) throw new AppError(`Product ${l.product_id} not found.`, 404);
        if (!(l.units >= 10)) throw new AppError(`${product.name}: wholesale starts at 10 units.`, 422);
        if (l.units > 10000) throw new AppError(`${product.name}: maximum 10,000 units per delivery.`, 422);
        const unit = tierPrice(product, l.units);
        return { product_id: product.id, name: product.name, units: l.units, unit_price_ngn: unit, line_total_ngn: unit * l.units };
      });
      const ts = isoNow();
      const id = ++d.seq.wholesale;
      const items = lines.reduce((s, l) => s + l.line_total_ngn, 0);
      const inquiry = {
        id, ref: `WHL-${3106 + id}`, business_name: p.business_name.trim(), contact_name: p.contact_name.trim(), phone: p.phone.trim(),
        email: (p.email || '').trim(), delivery_zone: zone.id, frequency: p.frequency || 'Monthly', lines,
        items_total_ngn: items, delivery_fee_ngn: zone.fee_ngn, est_monthly_ngn: items + zone.fee_ngn,
        notes: (p.notes || '').trim(), status: 'Pending', created_at: ts, updated_at: ts,
      };
      d.wholesale.push(inquiry);
      return this.commit({ inquiry });
    },
    advanceMaternity(id) {
      const d = this.db;
      const stages = d.meta.maternity_stages;
      const rec = d.maternity.find((m) => m.id === id || m.tag_id === id);
      if (!rec) throw new AppError(`Maternity record ${id} not found.`, 404);
      if (rec.stage_index >= stages.length - 1) throw new AppError(`${rec.tag_id} has already completed the maternity cycle.`, 409);
      const ts = isoNow();
      rec.stage_index += 1; rec.stage = stages[rec.stage_index]; rec.updated_at = ts;
      rec.history = [...rec.history, { stage: rec.stage, at: ts }];
      return this.commit({ record: rec });
    },
    adjustStock(id, delta, reason) {
      const d = this.db;
      const product = d.agro_products.find((p) => p.id === id);
      if (!product) throw new AppError(`Product ${id} not found.`, 404);
      if (product.stock + delta < 0) throw new AppError(`Cannot remove ${Math.abs(delta)}: only ${product.stock} × ${product.name} in stock.`, 409);
      product.stock += delta;
      const movement = { id: ++d.seq.stock_movements, product_id: id, delta, reason: reason || (delta < 0 ? 'Front desk sale' : 'Restock received'), stock_after: product.stock, created_at: isoNow(), product_name: product.name };
      d.stock_movements.push(movement);
      return this.commit({ product, movement });
    },
  };

  function validatePerson(name, phone) {
    if ((name || '').trim().length < 2) throw new AppError('Please enter a name (at least 2 characters).', 422);
    const digits = (phone || '').replace(/\D/g, '').length;
    if (digits < 7 || digits > 15) throw new AppError('Please enter a valid phone number.', 422);
  }

  function tierPrice(product, units) {
    let price = product.price_ngn;
    [...product.wholesale].sort((a, b) => a.min_units - b.min_units).forEach((t) => { if (units >= t.min_units) price = t.unit_price_ngn; });
    return price;
  }

  /* Expand seed_data.js into the same shapes backend/seed.py writes to SQLite. */
  function buildFromSeed() {
    const s = clone(SEED);
    const now = Date.now();
    const at = (min) => isoAt(now - min * 60000);
    const zones = Object.fromEntries(s.meta.delivery_zones.map((z) => [z.id, z.name]));
    const strip = ({ offset_minutes, preferred_date_offset_days, ...rest }) => rest;
    const orders = s.orders.map((o, i) => {
      const created = at(o.offset_minutes);
      return { id: i + 1, ...strip(o), delivery_zone_name: zones[o.delivery_zone], delivery_date: isoAt(Date.parse(created) + 86400000).slice(0, 10), created_at: created, updated_at: created };
    });
    const stamp = (rows) => rows.map((r, i) => { const ts = at(r.offset_minutes); return { id: i + 1, ...strip(r), created_at: ts, updated_at: ts }; });
    const ai = s.ai_bookings.map((b, i) => {
      const ts = at(b.offset_minutes);
      return { id: i + 1, ...strip(b), preferred_date: isoAt(now + b.preferred_date_offset_days * 86400000).slice(0, 10), created_at: ts, updated_at: ts };
    });
    const maternity = s.maternity.map((m) => {
      const history = m.history.map((h) => ({ stage: h.stage, at: at(h.offset_minutes) }));
      return { ...m, history, updated_at: history[history.length - 1].at };
    });
    const movements = [...s.stock_movements].sort((a, b) => b.offset_minutes - a.offset_minutes);
    const running = Object.fromEntries(s.agro_products.map((p) => [p.id, p.stock]));
    movements.forEach((m) => { running[m.product_id] -= m.delta; });
    const stock_movements = movements.map((m, i) => {
      running[m.product_id] += m.delta;
      return { id: i + 1, product_id: m.product_id, delta: m.delta, reason: m.reason, stock_after: running[m.product_id], created_at: at(m.offset_minutes) };
    });
    return {
      meta: s.meta, animals: s.animals, agro_products: s.agro_products, studs: s.studs, maternity, staff_roles: s.staff_roles,
      orders, group_buys: stamp(s.group_buys), ai_bookings: ai, wholesale: stamp(s.wholesale), stock_movements,
      seq: { orders: orders.length, group_buys: s.group_buys.length, ai_bookings: ai.length, wholesale: s.wholesale.length, stock_movements: stock_movements.length },
    };
  }

  /* Facade used by every view. Live failures that are not HTTP errors (server
     stopped mid-demo) hand over to the static engine with the last synced data. */
  const Data = {
    async init() {
      const base = await Api.probe();
      if (base !== null) {
        try {
          state.apiBase = base;
          const [boot, dash] = await Promise.all([Api.req('GET', '/api/bootstrap'), Api.req('GET', '/api/dashboard')]);
          state.data = { ...boot, ...dash };
          state.live = true;
          return;
        } catch (e) { console.warn('[suprema] API probe passed but bootstrap failed; using static mode.', e); }
      }
      state.live = false;
      LocalStore.load();
      state.data = LocalStore.snapshot();
    },
    async sync() {
      if (state.live) {
        try { Object.assign(state.data, await Api.req('GET', '/api/dashboard')); return true; }
        catch (e) { if (!(e instanceof AppError)) await this.degrade(); else return false; }
      }
      if (!LocalStore.db) LocalStore.load();
      state.data = LocalStore.snapshot();
      return true;
    },
    async degrade() {
      if (!state.live) return;
      state.live = false;
      LocalStore.adopt(state.data);
      renderStatus();
      toast('Live API unreachable, so the demo switched to Static Demo Mode. Changes are kept in this browser.', 'error', 'wifi-off');
    },
    async run(method, path, body, local) {
      if (state.live) {
        try { return await Api.req(method, path, body); }
        catch (e) { if (e instanceof AppError) throw e; await this.degrade(); }
      }
      if (!LocalStore.db) LocalStore.load();
      return local();
    },
    createOrder: (p) => Data.run('POST', '/api/orders', p, () => LocalStore.createOrder(p)),
    setStatus: (kind, id, status) => Data.run('PATCH', `/api/${API_PATHS[kind]}/${id}`, { status }, () => LocalStore.setStatus(kind, id, status)),
    createGroupBuy: (p) => Data.run('POST', '/api/group-buys', p, () => LocalStore.createGroupBuy(p)),
    createAiBooking: (p) => Data.run('POST', '/api/ai-bookings', p, () => LocalStore.createAiBooking(p)),
    createWholesale: (p) => Data.run('POST', '/api/wholesale', p, () => LocalStore.createWholesale(p)),
    advanceMaternity: (id) => Data.run('PATCH', `/api/maternity/${encodeURIComponent(id)}`, { action: 'advance' }, () => LocalStore.advanceMaternity(id)),
    adjustStock: (id, delta, reason) => Data.run('PATCH', `/api/agro-stock/${encodeURIComponent(id)}`, { delta, reason }, () => LocalStore.adjustStock(id, delta, reason)),
    reset: () => Data.run('POST', '/api/reset', {}, () => { LocalStore.reset(); return { status: 'reset' }; }),
  };

  async function refreshAfterChange() {
    await Data.sync();
    state.signature = signature();
    renderData();
  }

  function signature() {
    const d = state.data;
    return JSON.stringify([d.animals, d.agro_products, d.studs, d.maternity, d.orders, d.group_buys, d.ai_bookings, d.wholesale, d.stock_movements]);
  }

  /* ------------------------------------------------------- data lookups */
  const meta = () => state.data.meta;
  const findAnimal = (id) => state.data.animals.find((a) => a.id === id);
  const findProduct = (id) => state.data.agro_products.find((p) => p.id === id);
  const findStud = (id) => state.data.studs.find((s) => s.id === id);
  const showroomAnimals = () => state.data.animals.filter((a) => a.listed);
  const zoneName = (id) => (meta().delivery_zones.find((z) => z.id === id) || {}).name || id;
  const firstName = (name) => String(name || '').replace(/^(mr|mrs|ms|dr|chief|alhaji|pastor)\.?\s+/i, '').split(' ')[0];

  /* ================================================================= ART */
  const SVG_RAM = `
    <path d="M-60 10 C -62 -18 -35 -30 0 -28 C 35 -30 62 -22 66 4 C 70 26 52 36 30 36 L -40 36 C -58 34 -60 24 -60 10 Z"/>
    <path d="M-40 -24 q8 -7 16 0 q8 -7 16 0 q8 -7 16 0 q8 -7 16 0 q8 -7 16 0 q8 -7 16 0" stroke-opacity=".55"/>
    <path d="M-58 -6 C -66 -22 -78 -34 -92 -32 C -104 -30 -107 -16 -99 -8 C -92 -2 -80 2 -66 4"/>
    <path d="M-72 -36 C -76 -54 -98 -56 -104 -42 C -109 -29 -95 -19 -87 -27 C -81 -33 -87 -41 -93 -37"/>
    <path d="M-42 36 L -44 66 M -26 36 L -24 66 M 34 36 L 32 66 M 50 32 L 54 66"/>
    <path d="M66 2 C 74 6 76 16 72 24"/>
    <circle cx="-88" cy="-22" r="2" fill="#C89B3C" stroke="none"/>`;
  const SVG_GOAT = `
    <path d="M-58 8 C -60 -16 -34 -26 0 -24 C 36 -26 60 -18 64 4 C 68 24 50 34 28 34 L -40 34 C -56 32 -58 22 -58 8 Z"/>
    <path d="M-56 -6 C -64 -22 -76 -34 -90 -32 C -102 -30 -104 -16 -96 -8 C -90 -2 -78 2 -64 4"/>
    <path d="M-80 -34 C -74 -56 -54 -62 -42 -52" />
    <path d="M-92 -10 L -94 8 L -88 -4"/>
    <path d="M-40 34 L -42 66 M -24 34 L -22 66 M 32 34 L 30 66 M 48 30 L 52 66"/>
    <path d="M64 0 L 74 -14"/>
    <circle cx="-86" cy="-22" r="2" fill="#C89B3C" stroke="none"/>`;

  function artSVG(kind, label, sub) {
    const id = uid();
    const body = kind === 'goat' ? SVG_GOAT : SVG_RAM;
    const flock = kind === 'flock'
      ? `<g transform="translate(120 132) scale(.62)">${SVG_RAM}</g><g transform="translate(280 140) scale(-.7 .7)">${SVG_RAM}</g><g transform="translate(200 128) scale(.9)">${SVG_RAM}</g>`
      : `<g transform="translate(206 126)">${body}</g>`;
    return `<svg viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <defs><radialGradient id="fg${id}" cx="50%" cy="38%" r="75%"><stop offset="0" stop-color="#1F5038"/><stop offset="1" stop-color="#081B12"/></radialGradient></defs>
      <rect width="400" height="300" fill="url(#fg${id})"/>
      <rect x="14" y="14" width="372" height="272" rx="16" fill="none" stroke="#C89B3C" stroke-opacity=".3"/>
      <path d="M90 194 L310 194" stroke="#C89B3C" stroke-opacity=".25"/>
      <g fill="none" stroke="#C89B3C" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">${flock}</g>
      <text x="200" y="236" text-anchor="middle" font-family="Playfair Display, Georgia, serif" font-size="19" fill="#F9F8F4">${esc(label || 'Suprema')}</text>
      <text x="200" y="258" text-anchor="middle" font-family="Plus Jakarta Sans, sans-serif" font-size="9.5" letter-spacing="3" fill="#C89B3C">${esc(sub || 'SUPREMA · VERIFIED STOCK')}</text>
    </svg>`;
  }

  function img(src, alt, kind, label, cls = '') {
    if (!src) return `<div class="img-fallback ${cls}" role="img" aria-label="${esc(alt)}">${artSVG(kind, label)}</div>`;
    return `<img src="${esc(src)}" alt="${esc(alt)}" loading="lazy" decoding="async" class="${cls}" data-fallback="${kind}" data-label="${esc(label)}">`;
  }

  window.SupremaImageFallback = function (el) {
    if (!el || el.dataset.fbApplied) return;
    el.dataset.fbApplied = '1';
    const div = document.createElement('div');
    div.className = (el.className || '') + ' img-fallback';
    if (el.id) div.id = el.id;
    div.setAttribute('role', 'img');
    div.setAttribute('aria-label', el.alt || 'Suprema');
    div.innerHTML = artSVG(el.dataset.fallback || 'ram', el.dataset.label || el.alt);
    el.replaceWith(div);
  };
  (window.__imgFailures || []).forEach(window.SupremaImageFallback);
  window.__imgFailures = [];

  const EMBLEM = (x, y, s, color) => `<g transform="translate(${x} ${y}) scale(${s})" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round"><path d="M18 14C12 10 6 14 7 20c1 5 7 6 8 1.5.8-3-2.5-4.5-4-2.3"/><path d="M22 14c6-4 12 0 11 6-1 5-7 6-8 1.5-.8-3 2.5-4.5 4-2.3"/><path d="M17 16l3 14 3-14"/></g>`;

  function saltLickSVG() {
    const u = uid();
    return `<svg viewBox="0 0 320 260" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Suprema Multivitamin Salt Lick block">
      <defs>
        <linearGradient id="t${u}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FCF3E7"/><stop offset="1" stop-color="#EBD3B8"/></linearGradient>
        <linearGradient id="l${u}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#E6C6A5"/><stop offset="1" stop-color="#CDA381"/></linearGradient>
        <linearGradient id="r${u}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#C99C77"/><stop offset="1" stop-color="#AE8163"/></linearGradient>
        <pattern id="s${u}" width="14" height="14" patternUnits="userSpaceOnUse"><circle cx="3" cy="4" r="1.1" fill="#8E5E43" opacity=".35"/><circle cx="10" cy="10" r=".9" fill="#fff" opacity=".55"/><circle cx="11" cy="3" r=".7" fill="#6E452F" opacity=".3"/></pattern>
      </defs>
      <ellipse cx="160" cy="238" rx="122" ry="13" fill="#000" opacity=".25"/>
      <path d="M40 86 L160 40 L280 86 L160 132 Z" fill="url(#t${u})"/>
      <path d="M40 86 L160 40 L280 86 L160 132 Z" fill="url(#s${u})"/>
      <ellipse cx="160" cy="86" rx="48" ry="16" fill="#D3AF8C" opacity=".6"/>
      <ellipse cx="160" cy="84" rx="40" ry="12" fill="#E9CFB2" opacity=".7"/>
      <path d="M40 86 L160 132 L160 228 L40 182 Z" fill="url(#l${u})"/>
      <path d="M40 86 L160 132 L160 228 L40 182 Z" fill="url(#s${u})"/>
      <path d="M280 86 L160 132 L160 228 L280 182 Z" fill="url(#r${u})"/>
      <path d="M280 86 L160 132 L160 228 L280 182 Z" fill="url(#s${u})"/>
      <path d="M40 86 L160 132 L280 86" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width="1.5"/>
      <g transform="matrix(1 .383 0 1 54 118)">
        <rect width="94" height="60" rx="5" fill="#0D2B1D"/>
        <rect x="4" y="4" width="86" height="52" rx="3" fill="none" stroke="#C89B3C" stroke-opacity=".6"/>
        <text x="47" y="24" text-anchor="middle" font-family="Playfair Display, Georgia, serif" font-size="12.5" letter-spacing="2.5" fill="#E4CB93">SUPREMA</text>
        <text x="47" y="37" text-anchor="middle" font-family="Plus Jakarta Sans, sans-serif" font-size="6.6" font-weight="700" letter-spacing="1" fill="#F9F8F4">MULTIVITAMIN</text>
        <text x="47" y="48" text-anchor="middle" font-family="Plus Jakarta Sans, sans-serif" font-size="6.2" font-weight="700" letter-spacing="1" fill="#C89B3C">SALT LICK · 5KG</text>
      </g>
      <g transform="matrix(1 -.383 0 1 196 162)">${EMBLEM(0, -6, 1.5, '#0D2B1D')}</g>
    </svg>`;
  }

  function bagSVG(o) {
    const u = uid();
    return `<svg viewBox="0 0 220 260" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${esc(o.aria)}">
      <defs>
        <linearGradient id="b${u}" x1="0" x2="1"><stop offset="0" stop-color="${o.shade}"/><stop offset=".45" stop-color="${o.bag}"/><stop offset="1" stop-color="${o.shade}"/></linearGradient>
        <pattern id="w${u}" width="6" height="6" patternUnits="userSpaceOnUse"><path d="M0 3h6M3 0v6" stroke="#fff" stroke-opacity=".07"/></pattern>
      </defs>
      <ellipse cx="110" cy="246" rx="80" ry="9" fill="#000" opacity=".18"/>
      <path d="M42 34 Q110 22 178 34 L184 56 Q198 140 186 232 Q110 246 34 232 Q22 140 36 56 Z" fill="url(#b${u})"/>
      <path d="M42 34 Q110 22 178 34 L184 56 Q198 140 186 232 Q110 246 34 232 Q22 140 36 56 Z" fill="url(#w${u})"/>
      <path d="M42 34 Q110 22 178 34 L181 47 Q110 35 39 47 Z" fill="#000" opacity=".16"/>
      <path d="M40 52 Q110 40 180 52" stroke="${o.accent}" stroke-dasharray="4 4" stroke-width="1.5" fill="none" opacity=".8"/>
      <rect x="54" y="72" width="112" height="132" rx="10" fill="${o.label}"/>
      <rect x="59" y="77" width="102" height="122" rx="7" fill="none" stroke="${o.accent}" stroke-opacity=".55"/>
      ${EMBLEM(90, 84, 1, o.accent)}
      <text x="110" y="136" text-anchor="middle" font-family="Playfair Display, Georgia, serif" font-size="15" font-weight="600" letter-spacing="3" fill="${o.ink}">SUPREMA</text>
      <text x="110" y="153" text-anchor="middle" font-family="Plus Jakarta Sans, sans-serif" font-size="7.6" font-weight="800" letter-spacing="1.3" fill="${o.ink}" opacity=".85">${esc(o.line1)}</text>
      <text x="110" y="165" text-anchor="middle" font-family="Plus Jakarta Sans, sans-serif" font-size="7.6" font-weight="800" letter-spacing="1.3" fill="${o.ink}" opacity=".85">${esc(o.line2)}</text>
      <rect x="80" y="176" width="60" height="19" rx="9.5" fill="${o.accent}"/>
      <text x="110" y="189" text-anchor="middle" font-family="Plus Jakarta Sans, sans-serif" font-size="9.5" font-weight="800" fill="${o.chipInk}">25 KG</text>
    </svg>`;
  }

  function boxSVG() {
    return `<svg viewBox="0 0 240 240" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Vet Deworming and Immunity Pack">
      <ellipse cx="124" cy="214" rx="86" ry="10" fill="#000" opacity=".16"/>
      <path d="M44 70 L128 38 L204 66 L120 98 Z" fill="#FFFFFF"/>
      <path d="M44 70 L120 98 L120 206 L44 176 Z" fill="#F1EFE7"/>
      <path d="M204 66 L120 98 L120 206 L204 174 Z" fill="#E1DCCE"/>
      <path d="M44 112 L120 140 L120 166 L44 138 Z" fill="#0D2B1D"/>
      <path d="M204 108 L120 140 L120 166 L204 134 Z" fill="#123826"/>
      <path d="M44 70 L120 98 L204 66" fill="none" stroke="#fff" stroke-width="1.5"/>
      <g transform="matrix(1 .368 0 1 52 120)">
        <text x="32" y="15" text-anchor="middle" font-family="Playfair Display, Georgia, serif" font-size="10" letter-spacing="2" fill="#E4CB93">SUPREMA</text>
        <text x="32" y="25" text-anchor="middle" font-family="Plus Jakarta Sans, sans-serif" font-size="5.6" font-weight="800" letter-spacing=".8" fill="#F9F8F4">VET PACK · 10 HEAD</text>
      </g>
      <g transform="matrix(1 -.381 0 1 146 104)"><rect x="8" y="-34" width="30" height="30" rx="7" fill="#C89B3C"/><path d="M23 -28 v18 M14 -19 h18" stroke="#0D2B1D" stroke-width="4" stroke-linecap="round"/></g>
      <g transform="matrix(1 .368 0 1 56 76)">${EMBLEM(12, 2, .9, '#C89B3C')}</g>
    </svg>`;
  }

  function productArt(p) {
    if (p.visual === 'saltlick') return saltLickSVG();
    if (p.visual === 'box') return boxSVG();
    if (p.visual === 'bag-ivory') return bagSVG({ aria: p.name, bag: '#F3EDE0', shade: '#DCD3BF', label: '#0D2B1D', accent: '#C89B3C', ink: '#F9F8F4', chipInk: '#0D2B1D', line1: 'MATERNITY & EWE', line2: 'NUTRITION BLEND' });
    return bagSVG({ aria: p.name, bag: '#1F5A3C', shade: '#0F3323', label: '#F9F8F4', accent: '#C89B3C', ink: '#0D2B1D', chipInk: '#0D2B1D', line1: 'CONDITIONING', line2: 'FINISHING FEED' });
  }

  function qrSVG(text, px = 148) {
    if (!window.qrcode) {
      return `<svg width="${px}" height="${px}" viewBox="0 0 10 10" role="img" aria-label="QR code unavailable"><rect width="10" height="10" fill="#fff"/><text x="5" y="5.4" font-size="1" text-anchor="middle" fill="#0D2B1D">${esc(text)}</text></svg>`;
    }
    const qr = window.qrcode(0, 'M');
    qr.addData(text);
    qr.make();
    const n = qr.getModuleCount();
    const q = 4;
    let d = '';
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += `M${c + q} ${r + q}h1v1h-1z`;
    return `<svg width="${px}" height="${px}" viewBox="0 0 ${n + 2 * q} ${n + 2 * q}" shape-rendering="crispEdges" role="img" aria-label="QR code for ${esc(text)}"><rect width="100%" height="100%" fill="#fff"/><path d="${d}" fill="#0D2B1D"/></svg>`;
  }

  /* ========================================================= UI PRIMITIVES */
  function icons(root) {
    if (!window.lucide) return;
    try { window.lucide.createIcons({ attrs: { 'stroke-width': 1.8 }, root: root || document }); }
    catch (e) { console.warn('[suprema] icon render failed', e); }
  }

  function toast(message, type = 'ok', icon) {
    const el = document.createElement('div');
    el.className = 'toast' + (type === 'error' ? ' is-error' : '');
    el.innerHTML = `<i data-lucide="${icon || (type === 'error' ? 'circle-alert' : 'circle-check')}"></i><div>${message}</div>`;
    $('#toasts').appendChild(el);
    icons(el);
    setTimeout(() => { el.classList.add('is-leaving'); setTimeout(() => el.remove(), 320); }, type === 'error' ? 6000 : 4200);
  }

  function openModal(html, { size = '', onClose } = {}) {
    const modal = $('#modal');
    const panel = $('#modal-panel');
    if (modal.hidden) state.lastFocus = document.activeElement;
    else if (state.onModalClose) { const prev = state.onModalClose; state.onModalClose = null; prev(); }
    disposeSpin();
    panel.className = 'modal-panel' + (size ? ' size-' + size : '');
    $('#modal-body').innerHTML = html;
    state.onModalClose = onClose || null;
    modal.hidden = false;
    document.body.classList.add('has-overlay');
    panel.scrollTop = 0;
    icons(panel);
    const focusable = $('[autofocus]', panel) || $('#modal-title', panel) || $('.modal-close', panel);
    if (focusable) { if (!focusable.hasAttribute('tabindex') && focusable.id === 'modal-title') focusable.setAttribute('tabindex', '-1'); focusable.focus({ preventScroll: true }); }
    return $('#modal-body');
  }

  function closeModal() {
    const modal = $('#modal');
    if (modal.hidden) return;
    disposeSpin();
    modal.hidden = true;
    $('#modal-body').innerHTML = '';
    if ($('#drawer').hidden) document.body.classList.remove('has-overlay');
    const cb = state.onModalClose;
    state.onModalClose = null;
    if (cb) cb();
    if (state.lastFocus && document.contains(state.lastFocus)) state.lastFocus.focus({ preventScroll: true });
  }

  function openDrawer(html) {
    if ($('#drawer').hidden) state.drawerFocus = document.activeElement;
    $('#drawer-body').innerHTML = html;
    $('#drawer').hidden = false;
    $('#drawer-panel').scrollTop = 0;
    document.body.classList.add('has-overlay');
    icons($('#drawer'));
    $('#drawer .modal-close')?.focus({ preventScroll: true });
  }

  function closeDrawer() {
    if ($('#drawer').hidden) return;
    $('#drawer').hidden = true;
    if (state.charts.passport) { state.charts.passport.destroy(); state.charts.passport = null; }
    if ($('#modal').hidden) document.body.classList.remove('has-overlay');
    if (state.drawerFocus && document.contains(state.drawerFocus)) state.drawerFocus.focus({ preventScroll: true });
    state.drawerFocus = null;
  }

  async function withBusy(btn, fn) {
    if (!btn || btn.classList.contains('is-busy')) return undefined;
    btn.classList.add('is-busy');
    btn.disabled = true;
    try { return await fn(); }
    finally { btn.classList.remove('is-busy'); btn.disabled = false; }
  }

  function formValues(form) {
    const out = {};
    $$('input[name], select[name], textarea[name]', form).forEach((el) => { out[el.name] = el.value.trim(); });
    return out;
  }

  function showFormError(form, message) {
    const box = $('.form-error', form);
    if (!box) { toast(esc(message), 'error'); return; }
    box.innerHTML = `<i data-lucide="circle-alert"></i><span>${esc(message)}</span>`;
    box.hidden = false;
    icons(box);
    box.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  function clearFormError(form) {
    const box = $('.form-error', form);
    if (box) box.hidden = true;
    $$('.is-invalid', form).forEach((el) => el.classList.remove('is-invalid'));
  }

  function checkForm(form) {
    clearFormError(form);
    // Phone rule mirrors the backend: 7–15 digits, spaces / + / brackets / dashes allowed.
    $$('input[type="tel"]', form).forEach((el) => {
      const digits = el.value.replace(/\D/g, '').length;
      el.setCustomValidity(el.value && (digits < 7 || digits > 15 || /[^0-9+()\s-]/.test(el.value)) ? 'Enter a valid phone number' : '');
    });
    const invalid = $$('input, select, textarea', form).filter((el) => !el.disabled && !el.closest('[hidden]') && !el.checkValidity());
    invalid.forEach((el) => el.classList.add('is-invalid'));
    if (invalid.length) {
      invalid[0].focus();
      const label = invalid[0].getAttribute('aria-label') || invalid[0].closest('.field')?.querySelector('.label')?.textContent || 'a required field';
      showFormError(form, `Please complete: ${label.trim()}.`);
      return false;
    }
    return true;
  }

  async function copyText(text) {
    try {
      if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(text); return true; }
    } catch (e) { /* fall through to the textarea method */ }
    const ta = document.createElement('textarea');
    ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    ta.remove();
    return ok;
  }

  /* Demo helpers: one tap fills realistic Lagos details during a live pitch. */
  const DEMO_PEOPLE = [
    { name: 'Adaeze Okonkwo', phone: '0803 555 0110', address: '12 Admiralty Way, Lekki Phase 1', zone: 'lekki' },
    { name: 'Babajide Martins', phone: '0809 555 0123', address: '4 Glover Road, Ikoyi', zone: 'vi' },
    { name: 'Halima Yusuf', phone: '0812 555 0134', address: '27 Isaac John Street, GRA Ikeja', zone: 'ikeja' },
    { name: 'Tolulope Adebayo', phone: '0706 555 0145', address: '9 Akerele Street, Surulere', zone: 'surulere' },
  ];
  let demoIndex = 0;
  const nextDemoPerson = () => DEMO_PEOPLE[(demoIndex++) % DEMO_PEOPLE.length];
  const SAMPLE_GROUP = [
    { name: 'Adaeze Okonkwo', address: '12 Admiralty Way, Lekki Phase 1', gift_note: '' },
    { name: 'Chief & Mrs. Nwosu', address: '18 Bourdillon Road, Ikoyi', gift_note: 'Compliments from Adaeze' },
    { name: 'Funke Bello', address: '7 Allen Avenue, Ikeja', gift_note: '' },
    { name: 'The Ogunleye Family', address: '22 Bode Thomas Street, Surulere', gift_note: "Season's greetings from Adaeze & Emeka" },
    { name: 'Emeka Obi', address: '3 Ajose Adeogun Street, Victoria Island', gift_note: '' },
    { name: 'Pastor Kunle Ade', address: '15 Chevron Drive, Lekki', gift_note: 'Compliments from the Okonkwo family' },
    { name: 'Zainab Lawal', address: '41 Awolowo Way, Ikeja', gift_note: '' },
    { name: 'Mama Ronke', address: '6 Herbert Macaulay Way, Yaba', gift_note: 'With love from Funke' },
  ];

  /* ========================================================== NAVIGATION */
  const MODES = ['storefront', 'kiosk', 'command'];
  const TABS = ['showroom', 'groupbuy', 'agro', 'genetics', 'cam'];

  function parseHash() {
    const [mode, tab] = location.hash.replace(/^#\/?/, '').split('/');
    return { mode: MODES.includes(mode) ? mode : 'storefront', tab: TABS.includes(tab) ? tab : (mode === 'storefront' ? 'showroom' : state.tab) };
  }

  function navigate(mode, tab) {
    const target = mode === 'storefront' ? `#/storefront/${tab || state.tab}` : `#/${mode}`;
    if (location.hash !== target) location.hash = target;
    else applyRoute();
  }

  /* Jump to the top on every mode/tab switch. A plain scrollTo loses to scroll momentum that
     is still running (touchpad flick, smooth wheel), so the top is held for ~0.6s unless the
     user deliberately touches, clicks or presses a key. */
  function scrollTopHard() {
    const html = document.documentElement;
    const prevBehavior = '';
    html.style.scrollBehavior = 'auto';
    window.scrollTo(0, 0);
    const until = performance.now() + 600;
    let released = false;
    const release = () => { released = true; };
    const events = ['pointerdown', 'touchstart', 'keydown'];
    events.forEach((ev) => window.addEventListener(ev, release, { passive: true, capture: true }));
    const pin = () => {
      if (!released && window.scrollY !== 0) window.scrollTo(0, 0);
      if (!released && performance.now() < until) { requestAnimationFrame(pin); return; }
      events.forEach((ev) => window.removeEventListener(ev, release, { capture: true }));
      html.style.scrollBehavior = prevBehavior;
    };
    requestAnimationFrame(pin);
  }

  /* Keep the selected storefront tab visible in the swipeable tab strip on phones. */
  function centreActiveTab() {
    const strip = $('.tab-strip');
    const act = $('[data-tab-btn][aria-selected="true"]');
    if (!strip || !act || strip.scrollWidth <= strip.clientWidth) return;
    const delta = act.getBoundingClientRect().left - strip.getBoundingClientRect().left - (strip.clientWidth - act.offsetWidth) / 2;
    strip.scrollBy({ left: delta, behavior: 'smooth' });
  }

  function applyRoute() {
    const { mode, tab } = parseHash();
    const modeChanged = mode !== state.mode;
    const tabChanged = tab !== state.tab;
    if (modeChanged || tabChanged) { closeModal(); closeDrawer(); }
    state.mode = mode;
    state.tab = tab;
    document.body.dataset.mode = mode;
    $$('[data-mode-panel]').forEach((el) => { el.hidden = el.dataset.modePanel !== mode; });
    $$('[data-mode-btn]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.modeBtn === mode)));
    $$('[data-tab-panel]').forEach((el) => { el.hidden = el.dataset.tabPanel !== tab; });
    $$('[data-tab-btn]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tabBtn === tab)));
    if (modeChanged || tabChanged) { scrollTopHard(); centreActiveTab(); }
    if (mode === 'storefront' && tab === 'cam') { initCamCharts(); tickCam(); }
    if (mode === 'command') { renderCommand(); if (state.live) Data.sync().then(() => maybeRerender()); }
    if (mode === 'kiosk') { renderKiosk(); tickClocks(); }
    resetKioskIdle();
  }

  /* ============================================================ SHOWROOM */
  const matchCategory = (a, cat) => cat === 'All' || (cat === 'Event Ready' ? a.event_ready : a.category === cat);
  function matchWeight(a, w) {
    if (w === '35-50') return a.weight_kg >= 35 && a.weight_kg < 50;
    if (w === '50-70') return a.weight_kg >= 50 && a.weight_kg < 70;
    if (w === '70+') return a.weight_kg >= 70;
    return true;
  }

  function animalCard(a) {
    const reserved = a.status !== 'Available';
    return `<article class="card animal-card" data-action="open-animal" data-id="${a.id}" tabindex="0" role="button" aria-label="${esc(a.name)}, ${a.weight_kg} kilograms${reserved ? ', reserved' : ''}">
      <div class="animal-media">
        ${img(a.images.profile, `${a.name}, ${a.breed}`, a.category === 'Rare Goats' ? 'goat' : 'ram', `${a.id} · ${a.name}`)}
        <div class="media-shade"></div>
        <div class="media-tags">
          <div class="flex flex-col items-start gap-1.5">
            <button type="button" class="tag-id" data-action="open-passport" data-id="${a.id}" aria-label="Open digital passport for ${a.id}"><i data-lucide="qr-code"></i>${a.id}</button>
            <button type="button" class="badge badge-glass spin-card-chip" data-action="open-animal-360" data-id="${a.id}" aria-label="Open the 360° view of ${a.id}"><i data-lucide="rotate-3d"></i>360° View</button>
          </div>
          <div class="flex flex-col items-end gap-1.5">
            ${a.event_ready ? '<span class="badge badge-gold-solid"><i data-lucide="award"></i>Event Ready</span>' : ''}
            ${a.category === 'Rare Goats' ? '<span class="badge badge-glass"><i data-lucide="star"></i>Rare Breed</span>' : ''}
          </div>
        </div>
        <div class="media-foot">
          <span class="weight-pill">${a.weight_kg}<small>kg verified</small></span>
          <span class="badge badge-glass"><i data-lucide="shield-check"></i>Vet-cleared</span>
        </div>
        ${reserved ? '<div class="reserved-ribbon"><span>Reserved</span></div>' : ''}
      </div>
      <div class="p-5 flex-1 flex flex-col">
        <p class="text-[11px] font-bold tracking-[0.16em] uppercase text-gold-700">${esc(a.breed)} · ${a.age_months} months</p>
        <h3 class="font-display text-[26px] leading-tight font-semibold text-forest mt-1.5">${esc(a.name)}</h3>
        <p class="text-sm text-ink-500 mt-2 flex-1">${esc(a.headline)}</p>
        <div class="mt-5 flex items-end justify-between gap-4 pt-4 border-t border-ivory-300">
          <div>
            <p class="text-[10.5px] uppercase tracking-[0.16em] text-ink-500 font-bold">Fixed price</p>
            ${money(a.price_ngn, 'font-display text-[26px] font-semibold text-forest leading-tight')}
          </div>
          <span class="btn ${reserved ? 'btn-outline' : 'btn-forest'} btn-sm">${reserved ? 'View details' : 'View &amp; Reserve'}<i data-lucide="arrow-right"></i></span>
        </div>
      </div>
    </article>`;
  }

  function renderShowroom() {
    const { category, weight } = state.filters;
    const list = showroomAnimals().filter((a) => matchCategory(a, category) && matchWeight(a, weight));
    $$('[data-filter-group="category"] [data-filter]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.filter === category)));
    $$('[data-filter-group="weight"] [data-filter]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.filter === weight)));
    const available = list.filter((a) => a.status === 'Available').length;
    $('#showroom-count').textContent = `${list.length} animal${list.length === 1 ? '' : 's'} shown · ${available} available to reserve now`;
    $('#showroom-grid').innerHTML = list.length ? list.map(animalCard).join('') : `
      <div class="sm:col-span-2 xl:col-span-3 card p-12 text-center">
        <p class="font-display text-2xl text-forest">No animals match those filters</p>
        <p class="text-ink-500 mt-2">Try another weight tier or category.</p>
        <button type="button" class="btn btn-forest mt-6" data-action="reset-filters"><i data-lucide="rotate-ccw"></i>Show all animals</button>
      </div>`;
    icons($('#showroom-grid'));
  }

  /* ------------------------------------------------- animal detail modal */
  function galleryView(a, view) {
    const kind = a.category === 'Rare Goats' ? 'goat' : 'ram';
    if (view === 'face') return img(a.images.face || a.images.profile, `${a.name}: face and horns`, kind, `${a.id} · Face & Horns`);
    if (view === 'scale') {
      const s = a.scale;
      const when = new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(s.weighed_at));
      return `${img(a.images.profile, `${a.name} on the scale`, kind, `${a.id} · Scale Proof`)}
        <div class="scale-grid-overlay"></div>
        <div class="scale-hud">
          <div class="scale-lcd"><span data-count-to="${s.reading_kg}">0.0</span><small>KG</small></div>
          <div class="scale-meta">
            <span class="scale-stable">● STABLE · WEIGHT VERIFIED</span><br>
            TAG ${esc(a.id)} · ${esc(s.scale_id)}<br>
            WEIGHED ${esc(when.toUpperCase())} WAT<br>
            WITNESS ${esc(a.vet.by.toUpperCase())}
          </div>
        </div>`;
    }
    return img(a.images.profile, `${a.name}: full profile`, kind, `${a.id} · ${a.name}`);
  }

  function countUp(el) {
    const target = parseFloat(el.dataset.countTo);
    const start = performance.now();
    const step = (t) => {
      const p = Math.min(1, (t - start) / 900);
      const eased = 1 - Math.pow(1 - p, 3);
      el.textContent = (target * eased).toFixed(1);
      if (p < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  function fulfillmentTiles(selected) {
    const fee = meta().processing_fee_ngn;
    return `<div class="choice-tiles sm:grid-cols-2" role="radiogroup" aria-label="Fulfillment">
      <button type="button" class="choice-tile" role="radio" data-fulfillment="live" aria-checked="${selected === 'live'}">
        <span class="choice-icon"><i data-lucide="truck"></i></span>
        <span><span class="font-bold block">Deliver Live</span><span class="choice-sub block">Calm transport in our livestock rig</span></span>
      </button>
      <button type="button" class="choice-tile" role="radio" data-fulfillment="processed" aria-checked="${selected === 'processed'}">
        <span class="choice-icon"><i data-lucide="package"></i></span>
        <span><span class="font-bold block">Slaughtered, Cleaned &amp; Hygienically Packaged</span><span class="choice-sub block">+${money(fee)} · chilled, portioned &amp; sealed</span></span>
      </button>
    </div>`;
  }

  const slotPills = (selected) => `<div class="slot-pills" role="radiogroup" aria-label="Delivery window">${meta().delivery_slots.map((s) =>
    `<button type="button" role="radio" data-slot="${esc(s)}" aria-checked="${s === selected}"><i data-lucide="clock"></i>${esc(s)}</button>`).join('')}</div>`;

  const zoneLabel = (name, fee) => `${name}${fee ? ` · +${fmt(fee)}` : ' · Free'}`;
  const zoneOptions = (selected, includeCollect = true) => meta().delivery_zones.filter((z) => includeCollect || z.id !== 'collect').map((z) =>
    `<option value="${z.id}"${z.id === selected ? ' selected' : ''} data-fee="${z.fee_ngn}" data-name="${esc(z.name)}">${esc(zoneLabel(z.name, z.fee_ngn))}</option>`).join('');

  function openAnimal(id, initialView) {
    const a = findAnimal(id);
    if (!a) return;
    const reserved = a.status !== 'Available';
    const ck = { fulfillment: 'live', slot: meta().delivery_slots[0], view: 'profile' };
    const tomorrow = addDays(lagosToday(), 1);
    const facts = [
      ['Tag ID', `<button type="button" class="tag-link" data-action="open-passport" data-id="${a.id}"><i data-lucide="qr-code"></i>${a.id}</button>`],
      ['Breed', esc(a.breed)], ['Age', `${a.age_months} months`], ['Live weight', `${a.weight_kg} kg`], ['Pen', esc(a.pen)], ['Vet certificate', esc(a.vet.certificate)],
    ];
    const body = openModal(`
      <div class="grid lg:grid-cols-[1.05fr_1fr]">
        <div class="p-5 sm:p-7 bg-ivory lg:rounded-l-[28px]"><div class="lg:sticky lg:top-0">
          <div class="gallery-main" id="gallery-main">${galleryView(a, 'profile')}</div>
          <div class="view-tabs" role="tablist" aria-label="Photo view">
            <button type="button" role="tab" data-view="profile" aria-selected="true"><i data-lucide="image"></i>Full Profile</button>
            <button type="button" role="tab" data-view="face" aria-selected="false"><i data-lucide="scan-face"></i>Face &amp; Horns</button>
            <button type="button" role="tab" data-view="scale" aria-selected="false"><i data-lucide="scale"></i>Scale Proof</button>
            <button type="button" role="tab" data-view="spin" aria-selected="false"><i data-lucide="rotate-3d"></i>360° View</button>
          </div>
          <dl class="fact-grid mt-5">${facts.map(([k, v]) => `<div class="fact"><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>
          <div class="mt-4 p-4 rounded-2xl bg-white border border-ivory-300 flex items-center gap-4">
            <div class="qr-frame !p-1.5 !shadow-none border border-ivory-300">${qrSVG('https://suprema.ng/passport/' + a.id, 72)}</div>
            <div class="flex-1 text-sm"><p class="font-bold text-forest">Digital Animal Passport</p><p class="text-ink-500">Lineage, weight history and full vaccination log, scannable at delivery.</p></div>
            <button type="button" class="btn btn-outline btn-sm" data-action="open-passport" data-id="${a.id}">Open</button>
          </div>
        </div></div>
        <div class="p-5 sm:p-7 lg:p-9">
          <p class="eyebrow text-gold-700"><span class="eyebrow-line"></span>${esc(a.id)} · ${esc(a.category === 'Rare Goats' ? 'Rare Goat' : 'Ram')}${a.event_ready ? ' · Event Ready' : ''}</p>
          <h3 id="modal-title" class="font-display text-4xl font-semibold text-forest mt-3">${esc(a.name)}</h3>
          <p class="text-ink-500 mt-3 leading-relaxed">${esc(a.description)}</p>
          <div class="mt-5 flex items-end gap-4 flex-wrap">
            <div>${money(a.price_ngn, 'font-display text-4xl font-semibold text-forest')}</div>
            <div class="pb-1">${ngnRef(a.price_ngn)}</div>
            <span class="badge badge-green ml-auto"><i data-lucide="shield-check"></i>Cleared ${fmtDate(a.vet.cleared, { day: 'numeric', month: 'short' })}</span>
          </div>
          ${reserved ? `
            <div class="mt-7 rounded-2xl bg-forest text-ivory p-6">
              <p class="font-display text-2xl">${a.status === 'Sold' ? 'Sold' : 'Reserved'}</p>
              <p class="text-ivory/70 mt-1">This animal is committed to ${esc(a.reserved_by || 'a customer')}. Explore the rest of the showroom or start a group-buy on another animal.</p>
              <div class="mt-5 flex flex-wrap gap-3">
                <button type="button" class="btn btn-gold" data-action="close-modal"><i data-lucide="sparkles"></i>Back to showroom</button>
                <button type="button" class="btn btn-glass" data-action="open-passport" data-id="${a.id}"><i data-lucide="qr-code"></i>View passport</button>
              </div>
            </div>` : `
          <form id="checkout-form" class="mt-7 space-y-6" novalidate>
            <div><p class="label mb-2.5">Fulfillment</p>${fulfillmentTiles(ck.fulfillment)}</div>
            <div class="grid gap-4">
              <label class="field sm:max-w-[240px]"><span class="label">Delivery date</span><input class="input" type="date" name="delivery_date" min="${lagosToday()}" value="${tomorrow}" required aria-label="Delivery date"></label>
              <div class="field"><span class="label">Two-hour window</span>${slotPills(ck.slot)}</div>
            </div>
            <label class="field"><span class="label">Lagos delivery zone</span><select class="select" name="delivery_zone" required aria-label="Delivery zone">${zoneOptions('lekki')}</select></label>
            <div class="grid sm:grid-cols-2 gap-4">
              <label class="field"><span class="label">Full name</span><input class="input" name="customer_name" autocomplete="name" required minlength="2" maxlength="80" placeholder="e.g. Adaeze Okonkwo" aria-label="Full name"></label>
              <label class="field"><span class="label">Phone / WhatsApp</span><input class="input" name="customer_phone" type="tel" autocomplete="tel" required minlength="7" maxlength="24" placeholder="0803 000 0000" aria-label="Phone number"></label>
            </div>
            <label class="field" data-address-field><span class="label">Delivery address</span><input class="input" name="customer_address" autocomplete="street-address" required minlength="5" maxlength="200" placeholder="House number, street, area" aria-label="Delivery address"></label>
            <label class="field"><span class="label">Notes for the dispatch team <span class="normal-case tracking-normal font-medium">(optional)</span></span><input class="input" name="notes" maxlength="300" placeholder="Gate code, preferred cuts, landmark…"></label>
            <div class="summary-box" id="checkout-summary"></div>
            <div class="form-error" hidden></div>
            <div class="sheet-cta flex gap-3">
              <button type="submit" class="btn btn-gold btn-lg flex-1"><i data-lucide="lock"></i>Confirm Order</button>
              <button type="button" class="btn btn-outline btn-lg" data-action="split-animal" data-id="${a.id}"><i data-lucide="users"></i><span class="sm:hidden">Split</span><span class="hidden sm:inline">Split with Friends (Group-Buy)</span></button>
            </div>
            <p class="text-center"><button type="button" class="text-xs text-ink-500 underline underline-offset-4 hover:text-forest" data-action="demo-fill">Demo autofill customer details</button></p>
          </form>`}
        </div>
      </div>`, { size: '' });

    $$('.view-tabs [data-view]', body).forEach((btn) => btn.addEventListener('click', () => {
      if (btn.getAttribute('aria-selected') === 'true' && $('#gallery-main', body).childElementCount) return;
      ck.view = btn.dataset.view;
      $$('.view-tabs [data-view]', body).forEach((b) => b.setAttribute('aria-selected', String(b === btn)));
      const main = $('#gallery-main', body);
      disposeSpin();
      if (ck.view === 'spin') { mountSpin(main, a); return; }
      main.innerHTML = galleryView(a, ck.view);
      const lcd = $('[data-count-to]', main);
      if (lcd) countUp(lcd);
    }));
    if (initialView === 'spin') $('.view-tabs [data-view="spin"]', body).click();

    const form = $('#checkout-form', body);
    if (!form) return;
    const summary = () => {
      const zone = meta().delivery_zones.find((z) => z.id === form.delivery_zone.value);
      const processing = ck.fulfillment === 'processed' ? meta().processing_fee_ngn : 0;
      const total = a.price_ngn + processing + zone.fee_ngn;
      $('[data-address-field]', form).hidden = zone.id === 'collect';
      $('#checkout-summary', form).innerHTML = `
        <div class="summary-line"><span>${esc(a.id)} ${esc(a.name)}</span><strong>${money(a.price_ngn)}</strong></div>
        <div class="summary-line"><span>${ck.fulfillment === 'processed' ? 'Slaughter, cleaning &amp; hygienic packaging' : 'Live delivery handling'}</span><strong>${processing ? money(processing) : 'Included'}</strong></div>
        <div class="summary-line"><span>Delivery · ${esc(zone.name)}</span><strong>${zone.fee_ngn ? money(zone.fee_ngn) : 'Free'}</strong></div>
        <div class="summary-total"><span class="font-bold text-forest">Total due</span><span class="text-right"><span class="amount">${money(total)}</span><br>${ngnRef(total)}</span></div>`;
    };
    summary();
    form.addEventListener('click', (e) => {
      const f = e.target.closest('[data-fulfillment]');
      if (f) { ck.fulfillment = f.dataset.fulfillment; $$('[data-fulfillment]', form).forEach((b) => b.setAttribute('aria-checked', String(b === f))); summary(); }
      const s = e.target.closest('[data-slot]');
      if (s) { ck.slot = s.dataset.slot; $$('[data-slot]', form).forEach((b) => b.setAttribute('aria-checked', String(b === s))); }
      if (e.target.closest('[data-action="demo-fill"]')) {
        const p = nextDemoPerson();
        form.customer_name.value = p.name; form.customer_phone.value = p.phone; form.customer_address.value = p.address; form.delivery_zone.value = p.zone;
        summary(); clearFormError(form);
      }
    });
    form.delivery_zone.addEventListener('change', summary);
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!checkForm(form)) return;
      const v = formValues(form);
      const payload = {
        item_type: 'animal', item_id: a.id, quantity: 1, fulfillment: ck.fulfillment, delivery_zone: v.delivery_zone, delivery_date: v.delivery_date,
        delivery_slot: ck.slot, customer_name: v.customer_name, customer_phone: v.customer_phone,
        customer_address: v.delivery_zone === 'collect' ? '' : v.customer_address, notes: v.notes, channel: 'Storefront',
      };
      withBusy($('button[type="submit"]', form), async () => {
        try {
          const res = await Data.createOrder(payload);
          await refreshAfterChange();
          showReceipt(res.order);
          toast(`<strong>${esc(res.order.ref)}</strong> confirmed: ${esc(a.id)} is reserved for ${esc(firstName(res.order.customer_name))}.`, 'ok', 'badge-check');
        } catch (err) {
          showFormError(form, err.message);
          if (err.status === 409) refreshAfterChange();
        }
      });
    });
  }

  /* --------------------------------------------------------------- receipt */
  function showReceipt(order, { kiosk = false } = {}) {
    const a = order.item_type === 'animal' ? findAnimal(order.item_id) : null;
    const lines = [[order.quantity > 1 ? `${order.item_name} × ${order.quantity}` : `${order.item_id} · ${order.item_name}`, order.unit_price_ngn * order.quantity]];
    if (order.processing_fee_ngn) lines.push(['Slaughter, cleaning & hygienic packaging', order.processing_fee_ngn]);
    lines.push([`Delivery · ${order.delivery_zone_name}`, order.delivery_fee_ngn]);
    const fulfilment = order.item_type === 'agro' ? 'Agro-store retail' : order.fulfillment === 'processed' ? 'Slaughtered, cleaned & packaged' : 'Live delivery';
    openModal(`
      <div class="receipt">
        <div class="receipt-head">
          <div class="mx-auto w-16 h-16 rounded-full grid place-items-center bg-[rgba(200,155,60,.15)] border border-[rgba(200,155,60,.45)] text-gold-300"><i data-lucide="check" class="w-8 h-8"></i></div>
          <p class="eyebrow text-gold-300 mt-5 justify-center"><span class="eyebrow-line"></span>Order confirmed<span class="eyebrow-line"></span></p>
          <h3 id="modal-title" class="font-display text-5xl mt-3 tracking-wide">${esc(order.ref)}</h3>
          <p class="text-ivory/70 mt-3">Thank you, ${esc(firstName(order.customer_name))}. Our dispatch desk will confirm on ${esc(order.customer_phone)}.</p>
        </div>
        <div class="receipt-perf"></div>
        <div class="receipt-body">
          <div class="grid sm:grid-cols-[1fr_auto] gap-6 items-start">
            <dl class="kv">
              <dt>Placed</dt><dd>${fmtDateTime(order.created_at)} WAT · ${esc(order.channel)}</dd>
              <dt>Customer</dt><dd>${esc(order.customer_name)}</dd>
              <dt>Fulfilment</dt><dd>${esc(fulfilment)}</dd>
              <dt>${order.delivery_zone === 'collect' ? 'Collection' : 'Delivery'}</dt><dd>${fmtDate(order.delivery_date, { weekday: 'short', day: 'numeric', month: 'short' })} · ${esc(order.delivery_slot)}</dd>
              <dt>Address</dt><dd>${esc(order.customer_address || order.delivery_zone_name)}</dd>
              ${a ? `<dt>Vet certificate</dt><dd>${esc(a.vet.certificate)} · ${esc(a.vet.by)}</dd>` : ''}
            </dl>
            <div class="text-center"><div class="qr-frame !shadow-none border border-ivory-300">${qrSVG('https://suprema.ng/order/' + order.ref, 112)}</div><p class="text-[10.5px] uppercase tracking-[0.16em] text-ink-500 mt-2 font-bold">Scan at handover</p></div>
          </div>
          <div class="summary-box mt-6">
            ${lines.map(([k, v]) => `<div class="summary-line"><span>${esc(k)}</span><strong>${v ? money(v) : 'Free'}</strong></div>`).join('')}
            <div class="summary-total"><span class="font-bold text-forest">Total</span><span class="text-right"><span class="amount">${money(order.total_ngn)}</span><br>${ngnRef(order.total_ngn)}</span></div>
          </div>
          <p class="text-xs text-ink-500 mt-4 flex gap-2 items-start"><i data-lucide="shield-check" class="w-4 h-4 text-forest-500 shrink-0"></i>Fixed price, VAT-inclusive. Every animal ships with its signed vet clearance and digital passport.</p>
          <div class="mt-7 flex flex-wrap gap-3 no-print">
            <button type="button" class="btn btn-outline" data-action="print" data-target="modal"><i data-lucide="printer"></i>Print receipt</button>
            ${kiosk ? '' : '<button type="button" class="btn btn-outline" data-action="goto-mode" data-mode="command"><i data-lucide="layout-dashboard"></i>See it in Suprema Command</button>'}
            <button type="button" class="btn btn-forest ml-auto" data-action="close-modal">Done</button>
          </div>
        </div>
      </div>`, { size: 'md' });
  }

  /* ============================================================ GROUP-BUY */
  function groupAnimals() { return showroomAnimals().filter((a) => a.status === 'Available'); }

  function renderGroupBuy() {
    const list = groupAnimals();
    if (!list.some((a) => a.id === state.groupBuy.animalId)) state.groupBuy.animalId = list[0]?.id || null;
    $('#gb-animals').innerHTML = list.length ? list.map((a) => `
      <button type="button" class="gb-option" role="radio" data-gb-animal="${a.id}" aria-checked="${a.id === state.groupBuy.animalId}">
        <span class="gb-thumb">${img(a.images.profile, a.name, a.category === 'Rare Goats' ? 'goat' : 'ram', a.id)}</span>
        <span class="min-w-0 flex-1"><span class="block font-bold text-forest text-sm leading-tight truncate">${esc(a.name)}</span><span class="block text-xs text-ink-500 mt-0.5">${a.weight_kg}kg · ${money(a.price_ngn, 'font-semibold text-forest')}</span></span>
        <span class="gb-radio"></span>
      </button>`).join('') : `<div class="p-5 rounded-2xl bg-ivory text-sm text-ink-500">Every showroom animal is currently reserved. Use <strong>Reset Demo Data</strong> in Suprema Command to restock the showroom.</div>`;
    $$('#gb-shares [data-shares]').forEach((b) => b.setAttribute('aria-checked', String(Number(b.dataset.shares) === state.groupBuy.shares)));
    renderGroupCalc();
    if (!$('#gb-participants').children.length) renderParticipants();
    icons($('#gb-animals'));
  }

  function groupNumbers() {
    const a = findAnimal(state.groupBuy.animalId);
    if (!a) return null;
    const shares = state.groupBuy.shares;
    const dressing = meta().dressing_pct[a.category] ?? 0.48;
    return { a, shares, dressing, per: Math.ceil(a.price_ngn / shares), meat: round1(a.weight_kg * dressing / shares) };
  }

  function renderGroupCalc() {
    const n = groupNumbers();
    const el = $('#gb-calc');
    if (!n) { el.innerHTML = '<p class="font-display text-2xl">No animal selected</p><p class="text-ivory/70 mt-2">Choose an available animal to see the split.</p>'; return; }
    el.innerHTML = `
      <p class="eyebrow text-gold-300"><span class="eyebrow-line"></span>Live split calculation</p>
      <p class="font-display text-2xl mt-3">${esc(n.a.name)} <span class="text-ivory/50 text-lg">· ${n.a.id}</span></p>
      <div class="mt-4">
        <div class="calc-row"><span class="text-ivory/70">Total price</span>${money(n.a.price_ngn, 'font-bold text-lg')}</div>
        <div class="calc-row"><span class="text-ivory/70">Exact cost per person</span><span class="text-right">${money(n.per, 'calc-big')}<br><span class="text-xs text-ivory/50">${n.shares} equal shares</span></span></div>
        <div class="calc-row"><span class="text-ivory/70">Est. dressed meat share</span><span class="font-display text-3xl text-ivory">${n.meat.toFixed(1)}<span class="text-base text-ivory/60"> kg each</span></span></div>
      </div>
      <div class="portion-dots" aria-hidden="true">${Array.from({ length: n.shares }, (_, i) => `<span style="animation-delay:${i * 40}ms">${i + 1}</span>`).join('')}</div>
      <p class="text-xs text-ivory/60 mt-4 leading-relaxed">Based on a ${Math.round(n.dressing * 100)}% dressing yield from ${n.a.weight_kg}kg verified live weight. Every share is weighed equally on a calibrated scale and hygienically vacuum-packed before dispatch.</p>`;
  }

  function renderParticipants() {
    const wrap = $('#gb-participants');
    const existing = $$('.p-row', wrap).map((row) => formValues(row));
    wrap.innerHTML = Array.from({ length: state.groupBuy.shares }, (_, i) => {
      const v = existing[i] || {};
      return `<div class="p-row" style="animation-delay:${i * 30}ms">
        <div class="p-num"><span class="p-num-n">${i + 1}</span><span class="p-num-label">Person ${i + 1}${i === 0 ? ' (Organiser)' : ''}</span></div>
        <input class="input" name="name" required minlength="2" maxlength="80" placeholder="${i === 0 ? 'Your name (organiser)' : 'Participant name'}" aria-label="Participant ${i + 1} name" value="${esc(v.name)}">
        <input class="input" name="address" required minlength="3" maxlength="200" placeholder="Lagos delivery address" aria-label="Participant ${i + 1} Lagos address" value="${esc(v.address)}">
        <input class="input" name="gift_note" maxlength="120" placeholder="Compliments from… (optional)" aria-label="Participant ${i + 1} gift note" value="${esc(v.gift_note)}">
      </div>`;
    }).join('') + `<div class="flex justify-end"><button type="button" class="btn btn-ghost btn-sm" data-action="gb-sample"><i data-lucide="wand-sparkles"></i>Fill sample Lagos group</button></div>`;
    icons(wrap);
  }

  function whatsappMessage(gb, url) {
    const a = findAnimal(gb.animal_id);
    return [
      `🐏 *Suprema Share-a-Ram*: you're invited!`,
      ``,
      `I've reserved *${gb.animal_id} ${gb.animal_name}*${a ? ` (${a.weight_kg}kg, vet-certified)` : ''} to split ${gb.shares} ways.`,
      ``,
      `• Your share: *${fmt(gb.per_person_ngn)}*`,
      `• Est. dressed meat: *${Number(gb.meat_share_kg).toFixed(1)}kg* each, weighed equally & hygienically packaged`,
      `• Delivered to each address across Lagos`,
      ``,
      `Join the split 👉 ${url}`,
    ].join('\n');
  }

  function renderSplitResult() {
    const box = $('#gb-result');
    const res = state.lastSplit;
    if (!res) { box.hidden = true; box.innerHTML = ''; return; }
    const gb = res.group_buy;
    const msg = whatsappMessage(gb, res.share_url);
    const display = res.share_url.replace(/^https?:\/\//, '');
    box.hidden = false;
    box.innerHTML = `
      <div class="card p-6 border-[rgba(200,155,60,.5)]">
        <div class="flex flex-wrap items-start justify-between gap-4">
          <div>
            <span class="badge badge-green"><i data-lucide="circle-check"></i>Split created &amp; animal reserved</span>
            <p class="font-display text-3xl text-forest mt-3">${esc(gb.code)}</p>
            <p class="text-sm text-ink-500 mt-1">${gb.shares} shares of ${money(gb.per_person_ngn, 'font-bold text-forest')} · logged live in Suprema Command</p>
          </div>
          <button type="button" class="btn btn-ghost btn-sm" data-action="gb-new"><i data-lucide="plus"></i>Start another split</button>
        </div>
        <div class="split-link mt-5"><i data-lucide="link" class="w-4 h-4 shrink-0"></i><code>${esc(display)}</code><button type="button" class="btn btn-gold btn-sm" data-action="copy" data-copy="${esc(res.share_url)}"><i data-lucide="copy"></i>Copy link</button></div>
        <p class="label mt-6 mb-2">WhatsApp invite preview</p>
        <div class="wa-frame"><div class="wa-bubble">${esc(msg).replace(/\*([^*\n]+)\*/g, '<strong>$1</strong>')}<span class="wa-meta">${fmtTime(gb.created_at)}<i data-lucide="check-check"></i></span></div></div>
        <div class="mt-5 flex flex-wrap gap-3">
          <a class="btn btn-whatsapp" href="https://wa.me/?text=${encodeURIComponent(msg)}" target="_blank" rel="noopener"><i data-lucide="message-circle"></i>Open in WhatsApp</a>
          <button type="button" class="btn btn-outline" data-action="copy" data-copy-message="1"><i data-lucide="copy"></i>Copy message</button>
        </div>
      </div>`;
    box.dataset.message = msg;
    icons(box);
  }

  async function submitGroupBuy(form) {
    if (!state.groupBuy.animalId) { showFormError(form, 'Choose an available animal first.'); return; }
    if (!checkForm(form)) return;
    const participants = $$('.p-row', form).map((row) => formValues(row));
    const payload = { animal_id: state.groupBuy.animalId, shares: state.groupBuy.shares, participants };
    await withBusy($('button[type="submit"]', form), async () => {
      try {
        const res = await Data.createGroupBuy(payload);
        state.lastSplit = res;
        await refreshAfterChange();
        renderSplitResult();
        $('#gb-result').scrollIntoView({ behavior: 'smooth', block: 'start' });
        toast(`Split <strong>${esc(res.group_buy.code)}</strong> created: ${res.group_buy.shares} shares of ${fmt(res.group_buy.per_person_ngn)}.`, 'ok', 'users');
      } catch (err) {
        showFormError(form, err.message);
        if (err.status === 409) refreshAfterChange();
      }
    });
  }

  /* ============================================================ AGRO-STORE */
  function tierTable(p, dark = false) {
    return `<table class="tier-table">
      <thead><tr><th>Tier</th><th>Per unit</th><th>Carton (${p.carton_units})</th></tr></thead>
      <tbody>
        <tr><td>Retail</td><td>${money(p.price_ngn)}</td><td class="${dark ? 'text-ivory/50' : 'text-ink-500'}">${money(p.price_ngn * p.carton_units)}</td></tr>
        ${p.wholesale.map((t) => `<tr><td class="font-bold">${esc(t.label)}</td><td class="font-bold">${money(t.unit_price_ngn)}</td><td>${money(t.unit_price_ngn * p.carton_units)}</td></tr>`).join('')}
      </tbody>
    </table>`;
  }

  function stockLine(p) {
    const pct = Math.min(100, Math.round(p.stock / 250 * 100));
    return `<div class="mt-4"><div class="flex justify-between text-xs font-semibold mb-1.5"><span class="text-ink-500">In stock</span><span class="text-forest">${p.stock} ${p.unit}s</span></div><div class="stock-meter"><span style="width:${pct}%"></span></div></div>`;
  }

  function renderAgro() {
    const b2b = state.agroMode === 'b2b';
    $$('#agro-mode [data-agro-mode]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.agroMode === state.agroMode)));
    $('#agro-b2b-banner').hidden = !b2b;
    const products = state.data.agro_products;
    const flag = products.find((p) => p.flagship);
    const save = Math.round((flag.imported_avg_ngn - flag.price_ngn) / flag.imported_avg_ngn * 100);
    $('#agro-flagship').innerHTML = `
      <article class="flagship">
        <div class="flagship-visual">
          <span class="badge badge-gold absolute top-6 left-6"><i data-lucide="flask-conical"></i>Suprema R&amp;D · Made in Lagos</span>
          ${saltLickSVG()}
        </div>
        <div class="p-7 lg:p-10">
          <p class="eyebrow text-gold-300"><span class="eyebrow-line"></span>Flagship product</p>
          <h3 class="font-display text-4xl font-semibold mt-3">${esc(flag.name)}</h3>
          <p class="text-gold-300 font-semibold mt-1">${esc(flag.short)}</p>
          <p class="text-ivory/75 mt-4 leading-relaxed">${esc(flag.description)}</p>
          <ul class="benefit-list mt-4">${flag.benefits.map((b) => `<li><i data-lucide="check"></i><span class="text-ivory/85">${esc(b)}</span></li>`).join('')}</ul>
          <div class="price-compare" aria-label="Price comparison">
            <div class="pc-row"><span class="text-sm text-ivory/70 font-semibold">Imported average</span><div class="pc-bar imported" style="width:100%">${money(flag.imported_avg_ngn)}</div></div>
            <div class="pc-row"><span class="text-sm text-gold-300 font-bold">Suprema Local R&amp;D</span><div class="pc-bar suprema" style="width:${Math.max(25, 100 - save)}%">${money(flag.price_ngn)}</div></div>
          </div>
          <div class="mt-5 flex flex-wrap items-center gap-4">
            <span class="save-badge"><i data-lucide="trending-down" class="w-4 h-4"></i>Save ${save}%</span>
            <span class="text-sm text-ivory/60">Same mineral spec, a quarter of the price, with no import delays.</span>
          </div>
          <div class="mt-7 pt-6 border-t border-[rgba(249,248,244,.12)]">
            ${b2b ? `${tierTable(flag, true)}<button type="button" class="btn btn-gold mt-5" data-action="open-wholesale" data-product="${flag.id}"><i data-lucide="repeat"></i>Request Monthly Auto-Restock</button>`
              : `<div class="flex flex-wrap items-center gap-5"><div>${money(flag.price_ngn, 'font-display text-4xl font-semibold text-gold-300')}<span class="text-ivory/60 text-sm"> / ${flag.unit}</span><p class="text-xs text-ivory/50 mt-1">${flag.stock} blocks in stock</p></div>
                 <button type="button" class="btn btn-gold btn-lg ml-auto" data-action="open-agro-buy" data-id="${flag.id}" ${flag.stock ? '' : 'disabled'}><i data-lucide="shopping-bag"></i>${flag.stock ? 'Buy Now' : 'Sold out'}</button></div>`}
          </div>
        </div>
      </article>`;
    $('#agro-grid').innerHTML = products.filter((p) => !p.flagship).map((p) => `
      <article class="card product-card">
        <div class="product-visual">${productArt(p)}</div>
        <div class="p-6 flex-1 flex flex-col">
          <p class="text-[11px] font-bold tracking-[0.16em] uppercase text-gold-700">${esc(p.short)}</p>
          <h3 class="font-display text-2xl font-semibold text-forest mt-1.5">${esc(p.name)}</h3>
          <p class="text-sm text-ink-500 mt-2">${esc(p.description)}</p>
          <ul class="benefit-list mt-3">${p.benefits.slice(0, 2).map((b) => `<li><i data-lucide="check"></i><span>${esc(b)}</span></li>`).join('')}</ul>
          <div class="mt-auto pt-5">
            ${b2b ? `${tierTable(p)}<button type="button" class="btn btn-forest btn-block mt-4" data-action="open-wholesale" data-product="${p.id}"><i data-lucide="repeat"></i>Request Monthly Auto-Restock</button>`
              : `<div class="flex items-end justify-between gap-3"><div>${money(p.price_ngn, 'font-display text-[28px] font-semibold text-forest')}<span class="text-ink-500 text-sm"> / ${p.unit}</span></div>
                 <button type="button" class="btn btn-forest" data-action="open-agro-buy" data-id="${p.id}" ${p.stock ? '' : 'disabled'}><i data-lucide="shopping-bag"></i>${p.stock ? 'Buy' : 'Sold out'}</button></div>${stockLine(p)}`}
          </div>
        </div>
      </article>`).join('');
    icons($('#agro-flagship'));
    icons($('#agro-grid'));
  }

  function openAgroBuy(id) {
    const p = findProduct(id);
    if (!p) return;
    const st = { slot: meta().delivery_slots[1], qty: 1 };
    const body = openModal(`
      <div class="grid md:grid-cols-[260px_1fr]">
        <div class="bg-ivory p-7 grid place-items-center md:rounded-l-[28px]"><div class="w-full max-w-[220px]">${productArt(p)}</div></div>
        <form class="p-7 space-y-5" id="agro-form" novalidate>
          <div>
            <p class="eyebrow text-gold-700"><span class="eyebrow-line"></span>Agro-Store · Retail</p>
            <h3 id="modal-title" class="font-display text-3xl font-semibold text-forest mt-2">${esc(p.name)}</h3>
            <p class="text-sm text-ink-500 mt-1">${esc(p.short)} · ${money(p.price_ngn, 'font-bold text-forest')} per ${p.unit} · ${p.stock} in stock</p>
          </div>
          <div class="field"><span class="label">Quantity</span>
            <div class="flex items-center gap-3">
              <button type="button" class="btn btn-outline btn-sm !w-11 !px-0" data-qty="-1" aria-label="Decrease quantity"><i data-lucide="minus"></i></button>
              <input class="input !w-24 text-center font-bold" name="quantity" type="number" min="1" max="${Math.min(500, p.stock)}" value="1" required aria-label="Quantity">
              <button type="button" class="btn btn-outline btn-sm !w-11 !px-0" data-qty="1" aria-label="Increase quantity"><i data-lucide="plus"></i></button>
              <span class="text-xs text-ink-500">B2B carton pricing from 10 units: switch to Wholesale</span>
            </div>
          </div>
          <label class="field"><span class="label">Delivery or collection</span><select class="select" name="delivery_zone" aria-label="Delivery zone">${zoneOptions('collect')}</select></label>
          <div class="grid gap-4">
            <label class="field sm:max-w-[240px]"><span class="label">Date</span><input class="input" type="date" name="delivery_date" min="${lagosToday()}" value="${addDays(lagosToday(), 1)}" required aria-label="Date"></label>
            <div class="field"><span class="label">Window</span>${slotPills(st.slot)}</div>
          </div>
          <div class="grid sm:grid-cols-2 gap-4">
            <label class="field"><span class="label">Name / farm</span><input class="input" name="customer_name" required minlength="2" maxlength="80" aria-label="Name or farm"></label>
            <label class="field"><span class="label">Phone</span><input class="input" name="customer_phone" type="tel" required minlength="7" maxlength="24" aria-label="Phone"></label>
          </div>
          <label class="field" data-address-field hidden><span class="label">Delivery address</span><input class="input" name="customer_address" required minlength="5" maxlength="200" aria-label="Delivery address"></label>
          <div class="summary-box" id="agro-summary"></div>
          <div class="form-error" hidden></div>
          <div class="sheet-cta flex flex-wrap items-center gap-3">
            <button type="submit" class="btn btn-gold btn-lg flex-1"><i data-lucide="shopping-bag"></i>Place order</button>
            <button type="button" class="text-xs text-ink-500 underline underline-offset-4 hover:text-forest" data-action="demo-fill">Demo autofill</button>
          </div>
        </form>
      </div>`, { size: 'md' });
    const form = $('#agro-form', body);
    const summary = () => {
      st.qty = Math.min(500, p.stock, Math.max(1, parseInt(form.quantity.value, 10) || 1));
      const zone = meta().delivery_zones.find((z) => z.id === form.delivery_zone.value);
      $('[data-address-field]', form).hidden = zone.id === 'collect';
      const total = p.price_ngn * st.qty + zone.fee_ngn;
      $('#agro-summary', form).innerHTML = `
        <div class="summary-line"><span>${esc(p.name)} × ${st.qty}</span><strong>${money(p.price_ngn * st.qty)}</strong></div>
        <div class="summary-line"><span>${esc(zone.name)}</span><strong>${zone.fee_ngn ? money(zone.fee_ngn) : 'Free'}</strong></div>
        <div class="summary-total"><span class="font-bold text-forest">Total</span><span class="amount">${money(total)}</span></div>`;
    };
    summary();
    form.addEventListener('input', summary);
    form.addEventListener('click', (e) => {
      const q = e.target.closest('[data-qty]');
      if (q) { form.quantity.value = Math.min(500, p.stock, Math.max(1, (parseInt(form.quantity.value, 10) || 1) + Number(q.dataset.qty))); summary(); }
      const s = e.target.closest('[data-slot]');
      if (s) { st.slot = s.dataset.slot; $$('[data-slot]', form).forEach((b) => b.setAttribute('aria-checked', String(b === s))); }
      if (e.target.closest('[data-action="demo-fill"]')) {
        const d = nextDemoPerson();
        form.customer_name.value = d.name; form.customer_phone.value = d.phone; form.customer_address.value = d.address;
        clearFormError(form);
      }
    });
    form.delivery_zone.addEventListener('change', summary);
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!checkForm(form)) return;
      const v = formValues(form);
      withBusy($('button[type="submit"]', form), async () => {
        try {
          const res = await Data.createOrder({
            item_type: 'agro', item_id: p.id, quantity: st.qty, delivery_zone: v.delivery_zone, delivery_date: v.delivery_date, delivery_slot: st.slot,
            customer_name: v.customer_name, customer_phone: v.customer_phone, customer_address: v.delivery_zone === 'collect' ? '' : v.customer_address, channel: 'Storefront',
          });
          await refreshAfterChange();
          showReceipt(res.order);
          toast(`<strong>${esc(res.order.ref)}</strong>: ${st.qty} × ${esc(p.name)} ordered. Stock updated live.`, 'ok', 'package');
        } catch (err) { showFormError(form, err.message); if (err.status === 409) refreshAfterChange(); }
      });
    });
  }

  function openWholesale(productId) {
    const products = state.data.agro_products;
    const st = { frequency: 'Monthly' };
    const body = openModal(`
      <form id="wh-form" class="p-7 sm:p-9" novalidate>
        <p class="eyebrow text-gold-700"><span class="eyebrow-line"></span>B2B Farm Wholesale</p>
        <h3 id="modal-title" class="font-display text-3xl sm:text-4xl font-semibold text-forest mt-2">Request Monthly Auto-Restock</h3>
        <p class="text-ink-500 mt-2">Choose products and volumes. We lock in carton pricing and schedule recurring delivery on our fleet.</p>
        <div class="mt-6 space-y-2.5" id="wh-lines">
          ${products.map((p) => `
            <div class="flex flex-wrap items-center gap-3 p-3 rounded-2xl border border-ivory-300 bg-ivory" data-line="${p.id}">
              <label class="flex items-center gap-3 flex-1 min-w-[220px] cursor-pointer">
                <input type="checkbox" class="w-5 h-5 accent-[#0D2B1D]" data-line-check ${p.id === productId ? 'checked' : ''} aria-label="Include ${esc(p.name)}">
                <span><span class="font-bold text-forest block">${esc(p.name)}</span><span class="text-xs text-ink-500">${esc(p.short)} · retail ${money(p.price_ngn)}</span></span>
              </label>
              <input type="number" class="input !w-28 !h-11 text-center font-bold" min="10" max="10000" step="1" value="${p.id === productId ? 50 : 10}" data-line-units aria-label="${esc(p.name)} units">
              <span class="text-sm font-bold text-forest w-36 text-right" data-line-total></span>
            </div>`).join('')}
        </div>
        <div class="mt-6 grid sm:grid-cols-2 gap-4">
          <label class="field"><span class="label">Farm / business name</span><input class="input" name="business_name" required minlength="2" maxlength="100" aria-label="Farm or business name"></label>
          <label class="field"><span class="label">Contact person</span><input class="input" name="contact_name" required minlength="2" maxlength="80" aria-label="Contact person"></label>
          <label class="field"><span class="label">Phone / WhatsApp</span><input class="input" name="phone" type="tel" required minlength="7" maxlength="24" aria-label="Phone"></label>
          <label class="field"><span class="label">Email <span class="normal-case tracking-normal font-medium">(optional)</span></span><input class="input" name="email" type="email" maxlength="120"></label>
          <label class="field"><span class="label">Delivery zone</span><select class="select" name="delivery_zone" aria-label="Delivery zone">${zoneOptions('ikorodu', false)}</select></label>
          <div class="field"><span class="label">Restock frequency</span>
            <div class="seg w-full grid grid-cols-3" role="radiogroup" aria-label="Frequency">${['Weekly', 'Bi-weekly', 'Monthly'].map((f) => `<button type="button" role="radio" data-frequency="${f}" aria-checked="${f === st.frequency}" class="justify-center">${f}</button>`).join('')}</div>
          </div>
        </div>
        <label class="field mt-4"><span class="label">Notes <span class="normal-case tracking-normal font-medium">(optional)</span></span><input class="input" name="notes" maxlength="300" placeholder="Herd size, delivery days, invoicing details…"></label>
        <div class="summary-box mt-6" id="wh-total" aria-live="polite"></div>
        <div class="form-error" hidden></div>
        <div class="sheet-cta mt-6 flex flex-wrap items-center gap-3">
          <button type="submit" class="btn btn-gold btn-lg"><i data-lucide="repeat"></i>Request Auto-Restock</button>
          <button type="button" class="text-xs text-ink-500 underline underline-offset-4 hover:text-forest" data-action="demo-fill">Demo autofill</button>
        </div>
      </form>`, { size: 'md' });
    const form = $('#wh-form', body);
    const lines = () => $$('[data-line]', form).filter((row) => $('[data-line-check]', row).checked).map((row) => ({ product_id: row.dataset.line, units: parseInt($('[data-line-units]', row).value, 10) || 0 }));
    const recalc = () => {
      let total = 0;
      $$('[data-line]', form).forEach((row) => {
        const p = findProduct(row.dataset.line);
        const units = parseInt($('[data-line-units]', row).value, 10) || 0;
        const on = $('[data-line-check]', row).checked;
        $('[data-line-units]', row).disabled = !on;
        const unit = tierPrice(p, units);
        row.style.opacity = on ? '1' : '.6';
        $('[data-line-total]', row).innerHTML = on ? `${money(unit * units)}<span class="block text-[11px] text-ink-500 font-semibold">${money(unit)} / unit</span>` : '<span class="text-ink-400">Not included</span>';
        if (on) total += unit * units;
      });
      const zone = meta().delivery_zones.find((z) => z.id === form.delivery_zone.value) || { name: '', fee_ngn: 0 };
      $('#wh-total', form).innerHTML = `
        <div class="summary-line"><span>Items subtotal</span><strong>${money(total)}</strong></div>
        <div class="summary-line"><span>Delivery · ${esc(zone.name)}</span><strong>${zone.fee_ngn ? money(zone.fee_ngn) : 'Free'}</strong></div>
        <div class="summary-total"><span class="font-bold text-forest">Estimated per delivery</span><span class="amount">${money(total + zone.fee_ngn)}</span></div>
        <p class="text-xs text-ink-500 text-right mt-1">${money(total)} items + ${money(zone.fee_ngn)} delivery = <strong class="text-forest">${money(total + zone.fee_ngn)}</strong></p>`;
    };
    recalc();
    form.addEventListener('input', recalc);
    form.addEventListener('change', recalc);
    form.addEventListener('click', (e) => {
      const f = e.target.closest('[data-frequency]');
      if (f) { st.frequency = f.dataset.frequency; $$('[data-frequency]', form).forEach((b) => b.setAttribute('aria-checked', String(b === f))); }
      if (e.target.closest('[data-action="demo-fill"]')) {
        form.business_name.value = 'Epe Green Pastures Farm'; form.contact_name.value = 'Mr. Wale Adebanjo'; form.phone.value = '0802 555 0165';
        form.delivery_zone.value = 'epe'; clearFormError(form); recalc();
      }
    });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!checkForm(form)) return;
      const chosen = lines();
      if (!chosen.length) { showFormError(form, 'Tick at least one product to restock.'); return; }
      const low = chosen.find((l) => l.units < 10);
      if (low) { showFormError(form, `${findProduct(low.product_id).name}: wholesale starts at 10 units.`); return; }
      const v = formValues(form);
      withBusy($('button[type="submit"]', form), async () => {
        try {
          const res = await Data.createWholesale({ business_name: v.business_name, contact_name: v.contact_name, phone: v.phone, email: v.email, delivery_zone: v.delivery_zone, frequency: st.frequency, lines: chosen, notes: v.notes });
          await refreshAfterChange();
          const inq = res.inquiry;
          openModal(`
            <div class="p-9 text-center">
              <div class="success-ring !w-24 !h-24"><i data-lucide="repeat"></i></div>
              <p class="eyebrow text-gold-700 mt-6 justify-center"><span class="eyebrow-line"></span>Auto-restock requested<span class="eyebrow-line"></span></p>
              <h3 id="modal-title" class="font-display text-4xl text-forest mt-2">${esc(inq.ref)}</h3>
              <p class="text-ink-500 mt-3 max-w-md mx-auto">${esc(inq.business_name)}: ${esc(inq.frequency.toLowerCase())} delivery to ${esc(zoneName(inq.delivery_zone))}. Our wholesale desk will call ${esc(inq.phone)} to confirm the schedule.</p>
              <div class="summary-box text-left mt-6 max-w-md mx-auto">
                ${inq.lines.map((l) => `<div class="summary-line"><span>${esc(l.name)} × ${l.units}</span><strong>${money(l.line_total_ngn)}</strong></div>`).join('')}
                <div class="summary-line"><span>Delivery · ${esc(zoneName(inq.delivery_zone))}</span><strong>${inq.delivery_fee_ngn ? money(inq.delivery_fee_ngn) : 'Free'}</strong></div>
                <div class="summary-total"><span class="font-bold text-forest">Per delivery</span><span class="amount">${money(inq.est_monthly_ngn)}</span></div>
              </div>
              <div class="mt-7 flex justify-center gap-3"><button type="button" class="btn btn-outline" data-action="goto-mode" data-mode="command"><i data-lucide="layout-dashboard"></i>View in Command</button><button type="button" class="btn btn-forest" data-action="close-modal">Done</button></div>
            </div>`, { size: 'sm' });
          toast(`Wholesale request <strong>${esc(inq.ref)}</strong> logged for ${esc(inq.business_name)}.`, 'ok', 'repeat');
        } catch (err) { showFormError(form, err.message); }
      });
    });
  }

  /* ============================================================= GENETICS */
  function studStatus(s) {
    if (s.booking_type === 'session') return s.straws_available > 0 ? `Semen Banked — ${s.straws_available} Straws Ready` : 'Semen Banked — Fully Allocated';
    return s.status_label;
  }

  function renderStuds() {
    $('#stud-grid').innerHTML = state.data.studs.map((s) => {
      const session = s.booking_type === 'session';
      const soldOut = session && s.straws_available <= 0;
      return `<article class="card stud-card">
        <div class="stud-media">
          ${img(s.image, s.name, session ? 'goat' : 'ram', s.name)}
          <div class="media-shade"></div>
          <span class="stud-status ${s.status}"><span class="pulse"></span>${esc(studStatus(s))}</span>
          <button type="button" class="tag-id absolute bottom-4 left-4" data-action="open-passport" data-id="${s.id}"><i data-lucide="qr-code"></i>${s.id}</button>
        </div>
        <div class="p-7 flex-1 flex flex-col">
          <p class="eyebrow text-gold-700"><span class="eyebrow-line"></span>${esc(s.origin)}</p>
          <h3 class="font-display text-3xl font-semibold text-forest mt-2">${esc(s.name)}</h3>
          <p class="text-ink-500 mt-3 leading-relaxed">${esc(s.description)}</p>
          <dl class="stud-stats mt-6 -mx-7">
            <div><dt>${session ? 'Mature weight' : 'Frame'}</dt><dd>${s.weight_kg}kg</dd></div>
            <div><dt>${session ? 'Straws ready' : 'Waitlist'}</dt><dd>${session ? s.straws_available : s.waitlist_count + ' breeders'}</dd></div>
            <div><dt>Availability</dt><dd>${esc(s.eta)}</dd></div>
          </dl>
          <ul class="benefit-list mt-5 grid sm:grid-cols-2 gap-x-6">${s.highlights.map((h) => `<li><i data-lucide="check"></i><span>${esc(h)}</span></li>`).join('')}</ul>
          <div class="mt-auto pt-6">
            <button type="button" class="btn ${session ? 'btn-forest' : 'btn-gold'} btn-lg btn-block" data-action="open-ai" data-id="${s.id}" ${soldOut ? 'disabled' : ''}>
              <i data-lucide="${session ? 'syringe' : 'calendar-check'}"></i>${soldOut ? 'All straws allocated' : esc(s.cta)}
            </button>
          </div>
        </div>
      </article>`;
    }).join('');
    icons($('#stud-grid'));
  }

  function openAiBooking(id) {
    const s = findStud(id);
    if (!s) return;
    const session = s.booking_type === 'session';
    const female = session ? 'does' : 'ewes';
    const body = openModal(`
      <div class="grid md:grid-cols-[300px_1fr]">
        <div class="relative min-h-[220px] md:rounded-l-[28px] overflow-hidden bg-forest">
          ${img(s.image, s.name, session ? 'goat' : 'ram', s.name, 'absolute inset-0 w-full h-full object-cover')}
          <div class="absolute inset-0 bg-gradient-to-t from-[rgba(7,25,15,.92)] to-transparent"></div>
          <div class="absolute left-6 right-6 bottom-6 text-ivory">
            <span class="stud-status ${s.status} !static"><span class="pulse"></span>${esc(studStatus(s))}</span>
            <p class="font-display text-2xl mt-3">${esc(s.name)}</p>
            <p class="text-sm text-ivory/70">${esc(s.origin)}</p>
          </div>
        </div>
        <form id="ai-form" class="p-7 sm:p-9 space-y-5" novalidate>
          <div>
            <p class="eyebrow text-gold-700"><span class="eyebrow-line"></span>${session ? 'In-house vet AI session' : 'Semen pre-booking waitlist'}</p>
            <h3 id="modal-title" class="font-display text-3xl font-semibold text-forest mt-2">${esc(s.cta)}</h3>
            <p class="text-sm text-ink-500 mt-2">${session ? `${s.straws_available} graded straws remain in the bank. Each ${female.slice(0, -1)} uses one straw.` : `${s.waitlist_count} breeders are already queued for the first collection (${esc(s.eta)}). Waitlist places are allocated in order.`}</p>
          </div>
          <div class="flex items-start gap-3 p-4 rounded-2xl bg-forest-50 border border-forest-100 text-sm text-forest"><i data-lucide="shield-check" class="w-5 h-5 shrink-0 mt-0.5"></i><span>100% controlled artificial insemination by Suprema's in-house vets: zero natural mating contact.</span></div>
          <div class="grid sm:grid-cols-2 gap-4">
            <label class="field"><span class="label">Breeder / farm name</span><input class="input" name="breeder_name" required minlength="2" maxlength="100" aria-label="Breeder or farm name"></label>
            <label class="field"><span class="label">Phone / WhatsApp</span><input class="input" name="phone" type="tel" required minlength="7" maxlength="24" aria-label="Phone"></label>
            <label class="field"><span class="label">Number of ${female}</span><input class="input" name="female_count" type="number" min="1" max="${session ? s.straws_available : 500}" value="${session ? Math.min(4, s.straws_available) : 4}" required aria-label="Number of ${female}"></label>
            <label class="field"><span class="label">Preferred appointment date</span><input class="input" name="preferred_date" type="date" min="${addDays(lagosToday(), 1)}" value="${addDays(lagosToday(), session ? 7 : 45)}" required aria-label="Preferred appointment date"></label>
          </div>
          <label class="field"><span class="label">Farm location <span class="normal-case tracking-normal font-medium">(optional)</span></span><input class="input" name="farm_location" maxlength="120" placeholder="e.g. Epe, Lagos"></label>
          <label class="field"><span class="label">Notes <span class="normal-case tracking-normal font-medium">(optional)</span></span><input class="input" name="notes" maxlength="300" placeholder="Breed of your ${female}, previous lambing/kidding records…"></label>
          <div class="form-error" hidden></div>
          <div class="sheet-cta flex flex-wrap items-center gap-3">
            <button type="submit" class="btn btn-gold btn-lg"><i data-lucide="${session ? 'syringe' : 'calendar-check'}"></i>${session ? 'Book AI Session' : 'Join Waitlist'}</button>
            <button type="button" class="text-xs text-ink-500 underline underline-offset-4 hover:text-forest" data-action="demo-fill">Demo autofill</button>
          </div>
        </form>
      </div>`, { size: 'md' });
    const form = $('#ai-form', body);
    form.addEventListener('click', (e) => {
      if (e.target.closest('[data-action="demo-fill"]')) {
        form.breeder_name.value = session ? 'Ogun Valley Goat Farm' : 'Kaduna Heritage Rams'; form.phone.value = '0816 555 0134';
        form.farm_location.value = session ? 'Abeokuta, Ogun State' : 'Zaria, Kaduna State'; clearFormError(form);
      }
    });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!checkForm(form)) return;
      const v = formValues(form);
      withBusy($('button[type="submit"]', form), async () => {
        try {
          const res = await Data.createAiBooking({ stud_id: s.id, breeder_name: v.breeder_name, phone: v.phone, female_count: parseInt(v.female_count, 10), preferred_date: v.preferred_date, farm_location: v.farm_location, notes: v.notes });
          await refreshAfterChange();
          const b = res.booking;
          openModal(`
            <div class="p-9 text-center">
              <div class="success-ring !w-24 !h-24"><i data-lucide="${session ? 'syringe' : 'calendar-check'}"></i></div>
              <p class="eyebrow text-gold-700 mt-6 justify-center"><span class="eyebrow-line"></span>${session ? 'AI session booked' : 'You are on the waitlist'}<span class="eyebrow-line"></span></p>
              <h3 id="modal-title" class="font-display text-4xl text-forest mt-2">${esc(b.ref)}</h3>
              <p class="text-ink-500 mt-3 max-w-md mx-auto">${esc(b.breeder_name)}: ${b.female_count} ${female} with <strong>${esc(s.name)}</strong>, preferred ${fmtDate(b.preferred_date, { weekday: 'long', day: 'numeric', month: 'long' })}.
                ${session ? `${res.stud.straws_available} straws now remain in the bank.` : `You are breeder #${res.stud.waitlist_count} for the first collection.`}</p>
              <p class="text-sm text-ink-500 mt-3">A Suprema vet will call ${esc(b.phone)} within 24 hours to plan heat synchronisation.</p>
              <div class="mt-7 flex justify-center gap-3"><button type="button" class="btn btn-outline" data-action="goto-mode" data-mode="command"><i data-lucide="layout-dashboard"></i>View in Command</button><button type="button" class="btn btn-forest" data-action="close-modal">Done</button></div>
            </div>`, { size: 'sm' });
          toast(`${session ? 'AI session' : 'Waitlist place'} <strong>${esc(b.ref)}</strong> confirmed for ${esc(b.breeder_name)}.`, 'ok', 'dna');
        } catch (err) { showFormError(form, err.message); if (err.status === 409) refreshAfterChange(); }
      });
    });
  }

  /* ========================================================= CHAMPION CAM */
  const CHART = { green: '#1E7A4C', gold: '#C89B3C', blue: '#2F5FA0', terracotta: '#B5502D', grid: 'rgba(30,41,59,.07)', ink: '#1E293B', muted: '#64748B' };

  function chartDefaults() {
    if (!window.Chart) return;
    const C = window.Chart;
    C.defaults.font.family = '"Plus Jakarta Sans", system-ui, sans-serif';
    C.defaults.font.size = 12;
    C.defaults.color = CHART.muted;
    C.defaults.plugins.legend.display = false;
    Object.assign(C.defaults.plugins.tooltip, {
      backgroundColor: '#0D2B1D', titleColor: '#E4CB93', bodyColor: '#F9F8F4', padding: 10, cornerRadius: 10, displayColors: false,
      titleFont: { weight: '700' }, bodyFont: { weight: '600' }, borderColor: 'rgba(200,155,60,.4)', borderWidth: 1,
    });
  }

  /* Direct label on the latest point (single-series charts need no legend). */
  const endLabel = {
    id: 'endLabel',
    afterDatasetsDraw(chart, _args, opts) {
      if (!opts || !opts.format) return;
      const metaSet = chart.getDatasetMeta(0);
      const pt = metaSet.data[metaSet.data.length - 1];
      if (!pt) return;
      const { ctx } = chart;
      const value = chart.data.datasets[0].data[chart.data.datasets[0].data.length - 1];
      ctx.save();
      ctx.font = '700 12px "Plus Jakarta Sans", sans-serif';
      ctx.fillStyle = CHART.ink;
      ctx.textAlign = 'right';
      ctx.fillText(opts.format(value), pt.x - 8, pt.y - 12);
      ctx.restore();
    },
  };

  function areaFill(hex) {
    return (ctx) => {
      const { chart } = ctx;
      if (!chart.chartArea) return 'transparent';
      const g = chart.ctx.createLinearGradient(0, chart.chartArea.top, 0, chart.chartArea.bottom);
      g.addColorStop(0, hex + '33');
      g.addColorStop(1, hex + '00');
      return g;
    };
  }

  function lineChart(canvas, labels, data, color, unit, extra = {}) {
    return new window.Chart(canvas, {
      type: 'line',
      data: { labels, datasets: [{ data, borderColor: color, backgroundColor: areaFill(color), fill: true, borderWidth: 2, tension: .35, pointRadius: 4, pointHoverRadius: 6, pointBackgroundColor: '#fff', pointBorderColor: color, pointBorderWidth: 2 }] },
      options: {
        maintainAspectRatio: false,
        layout: { padding: { top: 18, right: 6 } },
        interaction: { mode: 'index', intersect: false },
        scales: {
          x: { grid: { display: false }, border: { display: false } },
          y: { grid: { color: CHART.grid }, border: { display: false }, ticks: { callback: (v) => v + unit, maxTicksLimit: 5 }, ...extra.y },
        },
        plugins: { tooltip: { callbacks: { label: (c) => `${c.parsed.y}${unit}` } }, endLabel: { format: (v) => `${v}${unit}` } },
      },
      plugins: [endLabel],
    });
  }

  function initCamCharts() {
    if (!window.Chart || state.charts.weight) return;
    const cam = meta().champion_cam;
    const weeks = cam.progress.map((p) => p.week);
    state.charts.weight = lineChart($('#chart-weight'), weeks, cam.progress.map((p) => p.weight_kg), CHART.green, ' kg', { y: { suggestedMin: 62, suggestedMax: 74 } });
    state.charts.stamina = lineChart($('#chart-stamina'), weeks, cam.progress.map((p) => p.stamina_min), CHART.blue, ' min', { y: { suggestedMin: 10, suggestedMax: 40 } });
    state.charts.salt = new window.Chart($('#chart-salt'), {
      type: 'bar',
      data: { labels: cam.salt_lick_g.map((d) => d.day), datasets: [{ data: cam.salt_lick_g.map((d) => d.g), backgroundColor: CHART.gold, hoverBackgroundColor: '#B3872F', borderRadius: 4, borderSkipped: 'start', maxBarThickness: 26 }] },
      options: {
        maintainAspectRatio: false,
        layout: { padding: { top: 18 } },
        scales: { x: { grid: { display: false }, border: { display: false } }, y: { beginAtZero: true, suggestedMax: 55, grid: { color: CHART.grid }, border: { display: false }, ticks: { callback: (v) => v + ' g', maxTicksLimit: 5 } } },
        plugins: { tooltip: { callbacks: { label: (c) => `${c.parsed.y} g of salt lick` } }, endLabel: { format: (v) => `${v} g today` } },
      },
      plugins: [endLabel],
    });
  }

  function renderCamStatic() {
    const cam = meta().champion_cam;
    const progress = Math.round(cam.plan_week / cam.plan_weeks * 100);
    const avgSalt = Math.round(cam.salt_lick_g.reduce((s, d) => s + d.g, 0) / cam.salt_lick_g.length);
    $('#cam-owner').innerHTML = `
      <div class="flex items-center gap-4 min-w-0">
        <span class="avatar">CA</span>
        <div class="min-w-0">
          <p class="text-[11px] font-bold tracking-[0.18em] uppercase text-gold-700">Owner Portal Preview</p>
          <p class="font-display text-xl sm:text-2xl text-forest font-semibold leading-snug">${esc(cam.owner)} (${esc(cam.owner_location)}) <span class="text-ink-500 font-normal">— ${esc(cam.plan)}</span></p>
        </div>
      </div>
      <div class="flex flex-wrap items-center gap-6">
        <div class="min-w-[170px]"><div class="flex justify-between text-xs font-bold text-ink-500 mb-1.5"><span>Week ${cam.plan_week} of ${cam.plan_weeks}</span><span>${progress}%</span></div><div class="plan-progress"><span style="width:${progress}%"></span></div></div>
        <div><p class="text-[11px] uppercase tracking-[0.16em] text-ink-500 font-bold">Plan fee</p><p class="font-bold text-forest">${money(cam.plan_fee_ngn)} <span class="text-ink-500 font-medium">/ month</span></p></div>
        <div><p class="text-[11px] uppercase tracking-[0.16em] text-ink-500 font-bold">London time</p><p class="font-bold text-forest tabular-nums" id="london-clock">--:--</p></div>
      </div>`;
    const v = cam.vet_clearance;
    $('#cam-side').innerHTML = `
      <div class="vet-clear">
        <div class="flex items-start gap-4">
          <span class="vet-seal"><i data-lucide="shield-check"></i></span>
          <div>
            <p class="text-[11px] font-bold tracking-[0.18em] uppercase text-[#14653D]">Latest vet clearance</p>
            <p class="font-display text-2xl text-forest font-semibold mt-1">${esc(v.result)}</p>
            <p class="text-sm text-ink-500 mt-1">${fmtDate(v.date, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })} · ${esc(v.by)}</p>
          </div>
        </div>
        <p class="text-sm text-forest mt-4 p-3 rounded-xl bg-white/70 border border-[#CFE3D6]">${esc(v.notes)}</p>
      </div>
      <div class="card p-5">
        <div class="flex items-center justify-between"><p class="font-bold text-forest">Conditioning plan</p><span class="badge badge-soft">${esc(cam.athlete.event)}</span></div>
        <div class="mt-3 grid grid-cols-3 gap-2 text-center">
          <div class="rounded-xl bg-ivory p-3"><p class="text-[10px] uppercase tracking-[0.14em] text-ink-500 font-bold">Start</p><p class="font-display text-xl text-forest">${cam.progress[0].weight_kg}kg</p></div>
          <div class="rounded-xl bg-ivory p-3"><p class="text-[10px] uppercase tracking-[0.14em] text-ink-500 font-bold">Now</p><p class="font-display text-xl text-forest">${cam.progress[cam.progress.length - 1].weight_kg}kg</p></div>
          <div class="rounded-xl bg-ivory p-3"><p class="text-[10px] uppercase tracking-[0.14em] text-ink-500 font-bold">Target</p><p class="font-display text-xl text-gold-700">${cam.athlete.target_kg}kg</p></div>
        </div>
        <div class="mt-4">${cam.milestones.map((m) => `<div class="milestone ${m.done ? 'done' : ''}"><span class="dot">${m.done ? '<i data-lucide="check"></i>' : ''}</span><span class="${m.done ? 'text-forest font-semibold' : 'text-ink-500'}">${esc(m.label)}</span></div>`).join('')}</div>
        <p class="text-xs text-ink-500 mt-3 pt-3 border-t border-ivory-300">Salt-lick self-dosing average: <strong class="text-forest">${avgSalt} g/day</strong> (healthy range 30–50 g).</p>
      </div>`;
    applyCamBay(false);
    icons($('#cam-side'));
  }

  function applyCamBay(withStatic = true) {
    const bay = meta().champion_cam.bays[state.cam.bay];
    const other = meta().champion_cam.bays[(state.cam.bay + 1) % 2];
    const swap = () => {
      $('#cam-label').textContent = bay.label;
      $('#cam-animal').textContent = `CAM-0${bay.id} · ${bay.animal.toUpperCase()}`;
      const camImg = $('#cam-img');
      if (camImg && camImg.tagName === 'IMG') { camImg.dataset.label = bay.label; camImg.src = bay.image; }
      state.cam.speed = bay.speed_kmh;
      state.cam.heart = bay.heart_bpm;
      $('#tele-speed').textContent = bay.speed_kmh.toFixed(1);
      $('#tele-incline').textContent = bay.incline_pct;
      $('#tele-heart').textContent = bay.heart_bpm;
      $('#cam-switch span').textContent = `Switch to Bay ${other.id}`;
    };
    if (!withStatic) { swap(); return; }
    const noise = $('#cam-static');
    noise.classList.add('is-on');
    setTimeout(swap, 180);
    setTimeout(() => noise.classList.remove('is-on'), 480);
  }

  function tickCam() {
    if (state.mode !== 'storefront' || state.tab !== 'cam') return;
    const elapsed = Math.floor((Date.now() - state.cam.start) / 1000);
    const hh = String(Math.floor(elapsed / 3600)).padStart(2, '0');
    const mm = String(Math.floor(elapsed % 3600 / 60)).padStart(2, '0');
    const ss = String(elapsed % 60).padStart(2, '0');
    $('#cam-timer').textContent = `${hh}:${mm}:${ss}`;
    $('#cam-clock').textContent = new Intl.DateTimeFormat('en-GB', { timeZone: LAGOS_TZ, day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(new Date()).toUpperCase() + ' WAT';
    const bay = meta().champion_cam.bays[state.cam.bay];
    if (elapsed % 2 === 0) {
      state.cam.heart = Math.max(bay.heart_bpm - 3, Math.min(bay.heart_bpm + 4, state.cam.heart + Math.round(Math.random() * 2 - 1)));
      $('#tele-heart').textContent = state.cam.heart;
    }
    if (elapsed % 5 === 0) $('#tele-speed').textContent = (bay.speed_kmh + (Math.random() < .25 ? (Math.random() < .5 ? -.1 : .1) : 0)).toFixed(1);
    $('#tele-distance').textContent = (bay.speed_kmh * elapsed / 3600).toFixed(2);
    const london = $('#london-clock');
    if (london) london.textContent = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', hour: '2-digit', minute: '2-digit' }).format(new Date()) + ' GMT';
  }

  /* ================================================================ KIOSK */
  function renderKiosk() {
    const list = showroomAnimals().filter((a) => matchCategory(a, state.kioskFilter));
    $$('#kiosk-filters [data-kiosk-filter]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.kioskFilter === state.kioskFilter)));
    $('#kiosk-grid').innerHTML = list.map((a) => {
      const reserved = a.status !== 'Available';
      return `<button type="button" class="card kiosk-card ${reserved ? 'is-reserved' : ''}" data-action="kiosk-open" data-id="${a.id}" ${reserved ? 'aria-disabled="true"' : ''}>
        <div class="animal-media">
          ${img(a.images.profile, a.name, a.category === 'Rare Goats' ? 'goat' : 'ram', `${a.id} · ${a.name}`)}
          <div class="media-shade"></div>
          <div class="media-tags"><span class="tag-id !h-9 !text-sm">${a.id}</span>${a.event_ready ? '<span class="badge badge-gold-solid !h-8 !text-sm"><i data-lucide="award"></i>Event Ready</span>' : ''}</div>
          <div class="media-foot"><span class="weight-pill !text-[40px]">${a.weight_kg}<small>kg</small></span></div>
          ${reserved ? '<div class="reserved-ribbon"><span>Reserved</span></div>' : ''}
        </div>
        <div class="px-6 pt-5 pb-4 flex items-end justify-between gap-4">
          <div class="min-w-0"><p class="font-display text-[28px] leading-tight font-semibold text-forest">${esc(a.name)}</p><p class="text-ink-500 mt-1">${esc(a.breed)} · Vet-certified</p></div>
          ${money(a.price_ngn, 'font-display text-[30px] font-semibold text-forest whitespace-nowrap')}
        </div>
        <span class="kiosk-cta">${reserved ? '<i data-lucide="lock"></i>Already reserved' : '<i data-lucide="hand"></i>Tap to Reserve'}</span>
      </button>`;
    }).join('');
    icons($('#kiosk-grid'));
  }

  function openKioskSheet(id) {
    const a = findAnimal(id);
    if (!a || a.status !== 'Available') { toast(`${esc(id)} has just been reserved. Please choose another animal.`, 'error'); return; }
    const today = lagosToday();
    const days = [0, 1, 2].map((n) => ({ iso: addDays(today, n), label: n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : fmtDate(addDays(today, n), { weekday: 'long' }) }));
    const slots = meta().delivery_slots;
    const openToday = slots.filter((s) => slotOpen(s, today));
    const st = openToday.length
      ? { fulfillment: 'live', handover: 'collect', date: today, slot: openToday.includes(slots[1]) ? slots[1] : openToday[0] }
      : { fulfillment: 'live', handover: 'collect', date: days[1].iso, slot: slots[0] };
    const body = openModal(`
      <div class="grid md:grid-cols-[1fr_1.15fr] kiosk-sheet">
        <div class="p-5 sm:p-7 bg-ivory lg:rounded-l-[32px]">
          <div class="gallery-main" id="kiosk-gallery">${img(a.images.profile, a.name, a.category === 'Rare Goats' ? 'goat' : 'ram', `${a.id} · ${a.name}`)}</div>
          <div class="seg seg-pill w-full grid grid-cols-2 mt-3" role="radiogroup" aria-label="View">
            <button type="button" role="radio" data-kview="photo" aria-checked="true" class="justify-center !h-12 !text-base"><i data-lucide="image"></i>Photo</button>
            <button type="button" role="radio" data-kview="spin" aria-checked="false" class="justify-center !h-12 !text-base"><i data-lucide="rotate-3d"></i>360° View</button>
          </div>
          <p class="font-display text-3xl sm:text-4xl font-semibold text-forest mt-5">${esc(a.name)}</p>
          <p class="text-lg text-ink-500 mt-1">${esc(a.id)} · ${esc(a.breed)}</p>
          <div class="grid grid-cols-3 gap-3 mt-4">
            <div class="fact !p-4"><dt>Weight</dt><dd class="!text-2xl font-display">${a.weight_kg}kg</dd></div>
            <div class="fact !p-4"><dt>Age</dt><dd class="!text-2xl font-display">${a.age_months}m</dd></div>
            <div class="fact !p-4"><dt>Health</dt><dd class="!text-lg flex items-center gap-1.5"><i data-lucide="shield-check" class="w-5 h-5 text-forest-500"></i>Cleared</dd></div>
          </div>
          <div class="mt-4 p-4 rounded-2xl bg-forest text-ivory flex items-end justify-between"><span class="text-ivory/70 text-lg">Fixed price</span>${money(a.price_ngn, 'font-display text-3xl sm:text-4xl text-gold-300')}</div>
        </div>
        <form id="kiosk-form" class="p-5 sm:p-7 lg:p-8 space-y-4" novalidate>
          <h3 id="modal-title" class="font-display text-3xl font-semibold text-forest pr-12">Reserve in 30 seconds</h3>
          <div><p class="label mb-2">How would you like it?</p>
            <div class="kiosk-tiles grid-cols-2" role="radiogroup" aria-label="Fulfillment">
              <button type="button" class="kiosk-tile" role="radio" data-k="fulfillment" data-v="live" aria-checked="true"><i data-lucide="truck"></i><span>Live animal<small>As you see it</small></span></button>
              <button type="button" class="kiosk-tile" role="radio" data-k="fulfillment" data-v="processed" aria-checked="false"><i data-lucide="package"></i><span>Processed &amp; packed<small>+${money(meta().processing_fee_ngn)}</small></span></button>
            </div>
          </div>
          <div><p class="label mb-2">Collection or delivery</p>
            <div class="kiosk-tiles grid-cols-2" role="radiogroup" aria-label="Handover">
              <button type="button" class="kiosk-tile" role="radio" data-k="handover" data-v="collect" aria-checked="true"><i data-lucide="store"></i><span>Collect here<small>Front desk · free</small></span></button>
              <button type="button" class="kiosk-tile" role="radio" data-k="handover" data-v="deliver" aria-checked="false"><i data-lucide="map-pin"></i><span>Deliver in Lagos<small>Choose your zone</small></span></button>
            </div>
            <div class="grid sm:grid-cols-2 gap-3 mt-3" data-delivery-fields hidden>
              <select class="select" name="delivery_zone" aria-label="Delivery zone">${zoneOptions('lekki', false)}</select>
              <input class="input" name="customer_address" required minlength="5" maxlength="200" placeholder="Delivery address" aria-label="Delivery address">
            </div>
          </div>
          <div><p class="label mb-2">When?</p>
            <div class="kiosk-tiles grid-cols-3" role="radiogroup" aria-label="Day">${days.map((d) => `<button type="button" class="kiosk-tile !justify-center !text-center" role="radio" data-k="date" data-v="${d.iso}" aria-checked="${d.iso === st.date}"${d.iso === today && !openToday.length ? ' disabled' : ''}><span>${d.label}<small>${fmtDate(d.iso, { day: 'numeric', month: 'short' })}</small></span></button>`).join('')}</div>
            <div class="kiosk-tiles grid-cols-3 mt-2" role="radiogroup" aria-label="Time window">${slots.map((s) => `<button type="button" class="kiosk-tile !justify-center !text-center !text-[15px]" role="radio" data-k="slot" data-v="${esc(s)}" aria-checked="${s === st.slot}"${slotOpen(s, st.date) ? '' : ' disabled'}><span>${esc(s)}</span></button>`).join('')}</div>
          </div>
          <div class="grid sm:grid-cols-2 gap-4">
            <label class="field"><span class="label">Your name</span><input class="input" name="customer_name" required minlength="2" maxlength="80" autocomplete="off" aria-label="Your name"></label>
            <label class="field"><span class="label">Phone number</span><input class="input" name="customer_phone" type="tel" inputmode="tel" required minlength="7" maxlength="24" autocomplete="off" aria-label="Phone number"></label>
          </div>
          <div class="form-error" hidden></div>
          <div class="sheet-cta is-always">
            <button type="submit" class="btn btn-gold btn-xl btn-block"><i data-lucide="hand"></i>Reserve Now · <span data-kiosk-total></span></button>
            <p class="text-center mt-2"><button type="button" class="text-sm text-ink-500 underline underline-offset-4" data-action="demo-fill">Demo autofill</button></p>
          </div>
        </form>
      </div>`, { size: 'kiosk' });
    const form = $('#kiosk-form', body);
    $('[data-kview]', body).parentElement.addEventListener('click', (e) => {
      const kv = e.target.closest('[data-kview]');
      if (!kv || kv.getAttribute('aria-checked') === 'true') return;
      $$('[data-kview]', body).forEach((b) => b.setAttribute('aria-checked', String(b === kv)));
      const gal = $('#kiosk-gallery', body);
      disposeSpin();
      if (kv.dataset.kview === 'spin') mountSpin(gal, a);
      else gal.innerHTML = img(a.images.profile, a.name, a.category === 'Rare Goats' ? 'goat' : 'ram', `${a.id} · ${a.name}`);
    });
    const total = () => {
      const zone = st.handover === 'collect' ? meta().delivery_zones.find((z) => z.id === 'collect') : meta().delivery_zones.find((z) => z.id === form.delivery_zone.value);
      const t = a.price_ngn + (st.fulfillment === 'processed' ? meta().processing_fee_ngn : 0) + zone.fee_ngn;
      $('[data-kiosk-total]', form).innerHTML = money(t);
    };
    total();
    form.addEventListener('click', (e) => {
      const tile = e.target.closest('[data-k]');
      if (tile) {
        st[tile.dataset.k] = tile.dataset.v;
        $$(`[data-k="${tile.dataset.k}"]`, form).forEach((b) => b.setAttribute('aria-checked', String(b === tile)));
        if (tile.dataset.k === 'date') {
          // Re-evaluate which windows are still bookable for the chosen day.
          $$('[data-k="slot"]', form).forEach((b) => { b.disabled = !slotOpen(b.dataset.v, st.date); });
          if (!slotOpen(st.slot, st.date)) {
            st.slot = slots.find((s) => slotOpen(s, st.date)) || slots[0];
            $$('[data-k="slot"]', form).forEach((b) => b.setAttribute('aria-checked', String(b.dataset.v === st.slot)));
          }
        }
        $('[data-delivery-fields]', form).hidden = st.handover !== 'deliver';
        total();
      }
      if (e.target.closest('[data-action="demo-fill"]')) {
        const p = nextDemoPerson();
        form.customer_name.value = p.name; form.customer_phone.value = p.phone; form.customer_address.value = p.address; clearFormError(form);
      }
    });
    form.delivery_zone.addEventListener('change', total);
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!checkForm(form)) return;
      const v = formValues(form);
      withBusy($('button[type="submit"]', form), async () => {
        try {
          const res = await Data.createOrder({
            item_type: 'animal', item_id: a.id, quantity: 1, fulfillment: st.fulfillment,
            delivery_zone: st.handover === 'collect' ? 'collect' : v.delivery_zone, delivery_date: st.date, delivery_slot: st.slot,
            customer_name: v.customer_name, customer_phone: v.customer_phone, customer_address: st.handover === 'collect' ? '' : v.customer_address,
            notes: '', channel: 'Reception Kiosk',
          });
          await refreshAfterChange();
          kioskSuccess(res.order, a);
        } catch (err) { showFormError(form, err.message); if (err.status === 409) refreshAfterChange(); }
      });
    });
  }

  /* A delivery window is bookable today until one hour before it ends (Lagos time). */
  function slotOpen(slot, dateIso) {
    if (dateIso !== lagosToday()) return true;
    const m = /–\s*(\d{1,2}):(\d{2})\s*(AM|PM)/i.exec(slot);
    if (!m) return true;
    const end = ((Number(m[1]) % 12) + (/pm/i.test(m[3]) ? 12 : 0)) * 60 + Number(m[2]);
    const parts = new Intl.DateTimeFormat('en-GB', { timeZone: LAGOS_TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date());
    const now = Number(parts.find((x) => x.type === 'hour').value) * 60 + Number(parts.find((x) => x.type === 'minute').value);
    return now < end - 60;
  }

  function kioskSuccess(order, a) {
    let remaining = 25;
    openModal(`
      <div class="kiosk-success">
        <div class="success-ring"><i data-lucide="check"></i></div>
        <p class="font-display text-5xl text-forest font-semibold mt-8" id="modal-title">You're reserved, ${esc(firstName(order.customer_name))}!</p>
        <p class="text-xl text-ink-500 mt-3">${esc(a.name)} · ${a.weight_kg}kg · ${money(order.total_ngn, 'font-bold text-forest')}</p>
        <p class="label mt-10">Show this code at the cashier</p>
        <p class="big-code mt-2">${esc(order.ref)}</p>
        <div class="inline-block mt-4"><div class="qr-frame !shadow-none border border-ivory-300">${qrSVG('https://suprema.ng/order/' + order.ref, 132)}</div></div>
        <p class="text-ink-500 mt-6">${order.delivery_zone === 'collect' ? 'Collection' : 'Delivery'}: ${fmtDate(order.delivery_date, { weekday: 'long', day: 'numeric', month: 'long' })} · ${esc(order.delivery_slot)}</p>
        <div class="mt-8 flex justify-center gap-3">
          <button type="button" class="btn btn-forest btn-xl" data-action="close-modal"><i data-lucide="rotate-ccw"></i>Start over</button>
        </div>
        <p class="text-sm text-ink-500 mt-4">Returning to the catalogue in <span id="kiosk-countdown">${remaining}</span>s</p>
      </div>`, { size: 'md', onClose: () => { clearInterval(state.kioskCountdown); state.kioskFilter = 'All'; renderKiosk(); } });
    clearInterval(state.kioskCountdown);
    state.kioskCountdown = setInterval(() => {
      remaining -= 1;
      const el = $('#kiosk-countdown');
      if (el) el.textContent = remaining;
      if (remaining <= 0) { clearInterval(state.kioskCountdown); closeModal(); state.kioskFilter = 'All'; renderKiosk(); }
    }, 1000);
  }

  /* Walk-up kiosk hygiene: after 90s idle, close any sheet and reset the catalogue. */
  function resetKioskIdle() {
    clearTimeout(state.kioskIdle);
    if (state.mode !== 'kiosk') return;
    state.kioskIdle = setTimeout(() => {
      if (state.mode !== 'kiosk') return;
      closeModal();
      state.kioskFilter = 'All';
      renderKiosk();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }, 90000);
  }

  function tickClocks() {
    const now = new Date();
    if (state.mode === 'kiosk') {
      $('#kiosk-clock').textContent = new Intl.DateTimeFormat('en-GB', { timeZone: LAGOS_TZ, hour: '2-digit', minute: '2-digit' }).format(now);
      $('#kiosk-date').textContent = new Intl.DateTimeFormat('en-GB', { timeZone: LAGOS_TZ, weekday: 'long', day: 'numeric', month: 'long' }).format(now);
    }
    if (state.mode === 'command') {
      $('#command-date').textContent = new Intl.DateTimeFormat('en-GB', { timeZone: LAGOS_TZ, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(now) + ' · Lagos';
    }
  }

  /* ============================================================== COMMAND */
  const TONES = ['pending', 'progress', 'done'];

  function renderKPIs() {
    const m = state.data.metrics;
    const salt = findProduct('AGR-001');
    const marginPct = m.salt_lick_margin_pct;
    const bumped = state.prevRevenue !== null && m.revenue_ngn > state.prevRevenue;
    const delta = bumped ? m.revenue_ngn - state.prevRevenue : 0;
    state.prevRevenue = m.revenue_ngn;
    $('#kpi-strip').innerHTML = `
      <div class="kpi"><div class="kpi-accent"></div>
        <p class="kpi-label"><i data-lucide="paw-print"></i>Total animals on-site</p>
        <p class="kpi-value num">${m.herd.total}</p>
        <p class="kpi-sub">${m.animals_available} available in showroom · ${m.animals_reserved} reserved now</p>
      </div>
      <div class="kpi ${bumped ? 'is-bumped' : ''}"><div class="kpi-accent"></div>
        ${bumped ? `<span class="kpi-flash">+${fmt(delta)}</span>` : ''}
        <p class="kpi-label"><i data-lucide="trending-up"></i>Live revenue · this month</p>
        <p class="kpi-value">${money(m.revenue_ngn)}</p>
        <p class="kpi-sub">${money(m.revenue_today_ngn, 'font-bold text-forest')} today · ${m.orders_count} orders · ${m.orders_pending} pending</p>
      </div>
      <div class="kpi"><div class="kpi-accent"></div>
        <p class="kpi-label"><i data-lucide="flask-conical"></i>Salt lick gross margin</p>
        <p class="kpi-value num">~${marginPct}%</p>
        <div class="margin-bar" title="Unit cost vs margin"><span style="width:${100 - marginPct}%"></span><span style="width:${marginPct}%"></span></div>
        <p class="kpi-sub">${money(salt.price_ngn)} retail · ${money(salt.unit_cost_ngn)} unit cost</p>
      </div>
      <div class="kpi"><div class="kpi-accent"></div>
        <p class="kpi-label"><i data-lucide="truck"></i>Active fleet schedule</p>
        <div class="mt-3 space-y-1.5">${m.fleet.map((f) => `
          <div class="fleet-row"><span class="fleet-dot" style="background:${f.status === 'Active' ? '#22A060' : '#C89B3C'}"></span><span class="font-bold text-forest">${esc(f.name)}</span>
          <span class="badge ${f.status === 'Active' ? 'badge-green' : 'badge-soft'} ml-auto">${esc(f.status)}</span></div>
          <p class="text-xs text-ink-500 pl-[19px] -mt-0.5">${esc(f.detail)}</p>`).join('')}</div>
      </div>`;
    icons($('#kpi-strip'));
  }

  function renderHerd() {
    const herd = state.data.metrics.herd;
    const colors = [CHART.green, CHART.gold, CHART.blue, CHART.terracotta];
    $('#herd-total').textContent = herd.total;
    $('#herd-legend').innerHTML = herd.breakdown.map((b, i) => `
      <tr><td><span class="swatch" style="background:${colors[i]}"></span>${esc(b.label)}</td>
      <td class="text-right font-bold text-forest num">${b.count}</td><td class="text-right text-ink-500 num w-14">${Math.round(b.count / herd.total * 100)}%</td></tr>`).join('');
    if (!window.Chart || state.mode !== 'command') return;
    const data = herd.breakdown.map((b) => b.count);
    if (state.charts.herd) { state.charts.herd.data.datasets[0].data = data; state.charts.herd.update(); return; }
    state.charts.herd = new window.Chart($('#chart-herd'), {
      type: 'doughnut',
      data: { labels: herd.breakdown.map((b) => b.label), datasets: [{ data, backgroundColor: colors, borderColor: '#fff', borderWidth: 2, hoverOffset: 6 }] },
      options: { cutout: '72%', maintainAspectRatio: false, plugins: { tooltip: { callbacks: { label: (c) => `${c.label}: ${c.parsed} animals (${Math.round(c.parsed / herd.total * 100)}%)` } } } },
    });
  }

  function feedItems() {
    const d = state.data;
    const items = [];
    d.orders.forEach((o) => items.push({
      key: 'o' + o.id, kind: o.item_type === 'agro' ? 'agro' : 'order', type: 'orders', id: o.id, ref: o.ref, created_at: o.created_at, status: o.status,
      icon: o.item_type === 'agro' ? 'package' : 'shopping-bag', amount: o.total_ngn,
      title: o.item_type === 'agro' ? `${o.quantity} × ${o.item_name}` : o.item_name, tag: o.item_type === 'animal' ? o.item_id : null,
      meta: `${o.customer_name} · ${o.channel} · ${o.item_type === 'agro' ? 'Agro retail' : o.fulfillment === 'processed' ? 'Processed & packed' : 'Live'} · ${o.delivery_zone_name} · ${fmtDate(o.delivery_date, { day: 'numeric', month: 'short' })} ${o.delivery_slot}`,
    }));
    d.group_buys.forEach((g) => items.push({
      key: 'g' + g.id, kind: 'group', type: 'group_buys', id: g.id, ref: g.code, created_at: g.created_at, status: g.status, icon: 'users', amount: g.total_ngn,
      title: `${g.shares}-way Share-a-Ram · ${g.animal_name}`, tag: g.animal_id,
      meta: `${g.participants[0]?.name || 'Organiser'} + ${g.shares - 1} · ${fmt(g.per_person_ngn)} each · ${Number(g.meat_share_kg).toFixed(1)}kg per share`,
    }));
    d.ai_bookings.forEach((b) => items.push({
      key: 'a' + b.id, kind: 'ai', type: 'ai_bookings', id: b.id, ref: b.ref, created_at: b.created_at, status: b.status, icon: b.booking_type === 'session' ? 'syringe' : 'calendar-check', amount: null,
      title: `${b.booking_type === 'session' ? 'AI session' : 'Semen waitlist'} · ${b.stud_name}`, tag: b.stud_id,
      meta: `${b.breeder_name} · ${b.female_count} females · preferred ${fmtDate(b.preferred_date, { day: 'numeric', month: 'short' })}${b.farm_location ? ' · ' + b.farm_location : ''}`,
    }));
    d.wholesale.forEach((w) => items.push({
      key: 'w' + w.id, kind: 'wholesale', type: 'wholesale', id: w.id, ref: w.ref, created_at: w.created_at, status: w.status, icon: 'repeat', amount: w.est_monthly_ngn, per: ' / delivery',
      title: `${w.frequency} auto-restock · ${w.business_name}`, tag: null,
      meta: `${w.contact_name} · ${w.lines.map((l) => `${l.units} × ${l.name.replace('Suprema ', '')}`).join(', ')}`,
    }));
    return items.sort(byNewest);
  }

  function renderFeed() {
    const items = feedItems();
    const counts = { all: items.length, orders: 0, group_buys: 0, ai_bookings: 0, wholesale: 0 };
    items.forEach((i) => { counts[i.type] += 1; });
    const tabs = [['all', 'All'], ['orders', 'Orders'], ['group_buys', 'Group-Buys'], ['ai_bookings', 'AI Bookings'], ['wholesale', 'Wholesale']];
    $('#feed-tabs').innerHTML = tabs.map(([k, label]) => `<button type="button" role="tab" data-feed="${k}" aria-selected="${state.feedFilter === k}">${label}<span>${counts[k]}</span></button>`).join('');
    const firstRender = state.feedSeen === null;
    if (firstRender) state.feedSeen = new Set(items.map((i) => i.key));
    const shown = items.filter((i) => state.feedFilter === 'all' || i.type === state.feedFilter);
    $('#feed-list').innerHTML = shown.length ? shown.map((i) => {
      const flow = meta().status_flows[i.type];
      const isNew = !state.feedSeen.has(i.key);
      const recent = Date.now() - new Date(i.created_at).getTime() < 15 * 60000;
      return `<div class="feed-row ${isNew ? 'is-new' : ''}">
        <span class="feed-icon ${i.kind}"><i data-lucide="${i.icon}"></i></span>
        <div class="feed-main">
          <div class="feed-title"><span class="text-ink-500 font-bold text-xs tracking-wide">${esc(i.ref)}</span>${i.tag ? `<button type="button" class="tag-link" data-action="open-passport" data-id="${esc(i.tag)}"><i data-lucide="qr-code"></i>${esc(i.tag)}</button>` : ''}<span class="truncate">${esc(i.title)}</span>${recent ? '<span class="new-chip">NEW</span>' : ''}</div>
          <p class="feed-meta" title="${esc(i.meta)}">${esc(i.meta)} · ${ago(i.created_at)}</p>
        </div>
        <div class="feed-right">
          ${i.amount !== null ? `<span class="feed-amount">${money(i.amount)}${i.per ? `<span class="text-xs text-ink-500 font-semibold">${i.per}</span>` : ''}</span>` : '<span class="feed-amount is-muted">No charge until AI</span>'}
          <div class="status-seg" role="group" aria-label="Status for ${esc(i.ref)}">${flow.map((s, idx) => `<button type="button" data-status-type="${i.type}" data-status-id="${i.id}" data-status="${s}" data-tone="${TONES[idx]}" aria-pressed="${s === i.status}">${s}</button>`).join('')}</div>
        </div>
      </div>`;
    }).join('') : '<p class="text-center text-ink-500 py-10">Nothing here yet. Place an order in the storefront or kiosk.</p>';
    items.forEach((i) => state.feedSeen.add(i.key));
    icons($('#feed-list'));
  }

  function renderMaternity() {
    const stages = meta().maternity_stages;
    $('#maternity-list').innerHTML = state.data.maternity.map((m) => {
      const final = m.stage_index >= stages.length - 1;
      return `<div class="mat-row" data-mat="${m.id}">
        <div>
          <button type="button" class="tag-link" data-action="open-passport" data-id="${m.tag_id}"><i data-lucide="qr-code"></i>${m.tag_id}</button>
          <p class="font-bold text-forest mt-2">${esc(m.breed)}</p>
          <p class="text-xs text-ink-500">${esc(m.ward)}</p>
        </div>
        <div>
          <div class="stage-track" aria-hidden="true">${stages.map((_, i) => `<span class="${i < m.stage_index ? 'on' : i === m.stage_index ? 'current' : ''}" title="${esc(stages[i])}"></span>`).join('')}</div>
          <p class="stage-label">${esc(m.stage)}</p>
          <p class="text-xs text-ink-500 mt-0.5">${m.history.length > 1
            ? `Vet sign-off: moved from “${esc(m.history[m.history.length - 2].stage)}” ${ago(m.updated_at)}`
            : `${esc(m.milestone_label)} ${fmtDate(m.milestone_date, { day: 'numeric', month: 'short' })} · ${esc(m.notes)}`}</p>
        </div>
        <div class="text-right">
          <button type="button" class="btn ${final ? 'btn-outline' : 'btn-forest'} btn-sm" data-action="advance-stage" data-id="${m.id}" ${final ? 'disabled' : ''}>
            <i data-lucide="${final ? 'circle-check' : 'chevrons-right'}"></i>${final ? 'Cycle complete' : 'Advance Stage'}
          </button>
          <p class="text-[11px] text-ink-500 mt-1.5">Updated ${ago(m.updated_at)}</p>
        </div>
      </div>`;
    }).join('');
    icons($('#maternity-list'));
  }

  function renderRegistry() {
    const chip = (id, label) => `<button type="button" class="tag-link" data-action="open-passport" data-id="${esc(id)}" title="${esc(label)}"><i data-lucide="qr-code"></i>${esc(id)}</button>`;
    const animals = state.data.animals;
    const groups = [
      ['Showroom', animals.filter((a) => a.listed).map((a) => chip(a.id, a.name))],
      ['Reserved & dispatched', animals.filter((a) => !a.listed).map((a) => chip(a.id, `${a.name} · ${a.status}`))],
      ['Maternity ward', state.data.maternity.map((m) => chip(m.tag_id, m.breed))],
      ['Elite studs', state.data.studs.map((s) => chip(s.id, s.name))],
    ];
    $('#registry').innerHTML = groups.map(([title, chips]) => `<div class="registry-group"><p>${title}</p><div>${chips.join('')}</div></div>`).join('') +
      `<div class="p-4 rounded-2xl bg-ivory border border-ivory-300 flex items-center gap-4"><div class="qr-frame !p-1.5 !shadow-none">${qrSVG('https://suprema.ng/passport/SUP-014', 64)}</div><p class="text-xs text-ink-500">Each passport QR resolves to the animal's verified record: lineage, weights, vaccinations and genetics status. Customers scan it at delivery.</p></div>`;
    icons($('#registry'));
  }

  function renderStaff() {
    const cols = [['pos', 'POS sales'], ['stock', 'Stock adjust'], ['pricing', 'Price edits'], ['dispatch', 'Dispatch'], ['finance', 'Finance'], ['staff', 'Staff admin']];
    $('#perm-table').innerHTML = `
      <thead><tr><th>Role</th>${cols.map(([, l]) => `<th>${l}</th>`).join('')}</tr></thead>
      <tbody>${state.data.staff_roles.map((r) => `<tr>
        <td><p class="font-bold text-forest">${esc(r.role)}</p><p class="text-xs text-ink-500">${esc(r.holder)} · ${esc(r.scope)}</p></td>
        ${cols.map(([k, l]) => `<td>${r.permissions[k] ? `<span class="perm-yes" title="${esc(r.role)} can: ${l}"><i data-lucide="check"></i></span>` : `<span class="perm-no" title="${esc(r.role)} cannot: ${l}"><i data-lucide="minus"></i></span>`}</td>`).join('')}
      </tr>`).join('')}</tbody>`;
    icons($('#perm-table'));
  }

  function renderStock() {
    const prev = state.prevStock || {};
    $('#stock-list').innerHTML = state.data.agro_products.map((p) => {
      const dir = prev[p.id] === undefined || prev[p.id] === p.stock ? '' : p.stock > prev[p.id] ? 'tick-up' : 'tick-down';
      const low = p.stock < 60;
      return `<div class="stock-card">
        <div class="flex items-start justify-between gap-2"><p class="font-bold text-forest text-sm leading-snug">${esc(p.name.replace('Suprema ', ''))}</p>${low ? '<span class="badge badge-amber"><i data-lucide="triangle-alert"></i>Reorder</span>' : ''}</div>
        <p class="mt-3"><span class="stock-num ${dir}">${p.stock}</span> <span class="text-sm text-ink-500">${p.unit}s</span></p>
        <p class="text-xs text-ink-500 mt-1">Stock value ${money(p.stock * p.price_ngn, 'font-semibold text-forest')}</p>
        <div class="mt-3 flex gap-2">
          <button type="button" class="btn btn-outline btn-sm flex-1" data-action="stock" data-id="${p.id}" data-delta="-1" ${p.stock ? '' : 'disabled'}><i data-lucide="minus"></i>1 Sale</button>
          <button type="button" class="btn btn-forest btn-sm flex-1" data-action="stock" data-id="${p.id}" data-delta="10"><i data-lucide="plus"></i>10 Restock</button>
        </div>
      </div>`;
    }).join('');
    state.prevStock = Object.fromEntries(state.data.agro_products.map((p) => [p.id, p.stock]));
    const shortName = (id) => (findProduct(id)?.name || id).replace('Suprema ', '').replace('Multivitamin ', '');
    $('#movement-log').innerHTML = state.data.stock_movements.slice(0, 14).map((m) => `
      <div class="mv"><span class="text-xs text-ink-500 tabular-nums">${ymd.format(new Date(m.created_at)) === lagosToday() ? fmtTime(m.created_at) : fmtDate(ymd.format(new Date(m.created_at)), { day: 'numeric', month: 'short' })}</span>
      <span class="min-w-0"><span class="font-semibold text-forest">${esc(shortName(m.product_id))}</span><span class="block text-xs text-ink-500 truncate">${esc(m.reason)}</span></span>
      <span class="mv-delta ${m.delta > 0 ? 'up' : 'down'}">${m.delta > 0 ? '+' : ''}${m.delta}</span>
      <span class="text-xs text-ink-500 tabular-nums">bal ${m.stock_after}</span></div>`).join('');
    icons($('#stock-list'));
  }

  function renderCommand() {
    if (!state.data) return;
    renderKPIs();
    renderHerd();
    renderFeed();
    renderMaternity();
    renderRegistry();
    renderStaff();
    renderStock();
    tickClocks();
    renderStatus();
  }

  /* ============================================================ PASSPORT */
  function passportSubject(id) {
    const a = state.data.animals.find((x) => x.id === id);
    if (a) {
      return {
        id, title: a.name, kind: a.category === 'Rare Goats' ? 'goat' : 'ram', image: a.images.face || a.images.profile, status: a.status,
        facts: [['Breed', a.breed], ['Sex', a.sex], ['Born', fmtDate(a.passport.birth)], ['Live weight', `${a.weight_kg} kg`], ['Location', a.pen], ['Microchip', a.passport.microchip]],
        passport: a.passport, vet: a.vet,
      };
    }
    const m = state.data.maternity.find((x) => x.tag_id === id || x.id === id);
    if (m) {
      return {
        id: m.tag_id, title: m.breed, kind: /doe/i.test(m.breed) ? 'goat' : 'ram', image: /doe/i.test(m.breed) ? 'assets/img/maternity-ward.jpg' : null, status: m.stage,
        facts: [['Ward', m.ward], ['Stage', m.stage], [m.milestone_label, fmtDate(m.milestone_date)], ['Born', fmtDate(m.passport.birth)], ['Notes', m.notes], ['Microchip', m.passport.microchip]],
        passport: m.passport, vet: { cleared: m.passport.vaccinations[m.passport.vaccinations.length - 1].date, by: m.passport.vaccinations[m.passport.vaccinations.length - 1].by },
      };
    }
    const s = findStud(id);
    if (s) {
      return {
        id: s.id, title: s.name, kind: s.booking_type === 'session' ? 'goat' : 'ram', image: s.image, status: studStatus(s),
        facts: [['Origin', s.origin], ['Species', s.species], ['Weight', `${s.weight_kg} kg`], [s.booking_type === 'session' ? 'Straws banked' : 'Waitlist', s.booking_type === 'session' ? s.straws_available : `${s.waitlist_count} breeders`], ['Availability', s.eta], ['Microchip', s.passport.microchip]],
        passport: s.passport, vet: { cleared: s.passport.vaccinations[s.passport.vaccinations.length - 1].date, by: s.passport.vaccinations[s.passport.vaccinations.length - 1].by },
      };
    }
    return null;
  }

  function openPassport(id) {
    const p = passportSubject(id);
    if (!p) { toast(`No passport on file for ${esc(id)}.`, 'error'); return; }
    const statusBadge = /available|cleared|banked/i.test(p.status) ? 'badge-green' : /reserved|pregnant|quarantine|mother/i.test(p.status) ? 'badge-amber' : 'badge-soft';
    openDrawer(`
      <div class="passport-head">
        <p class="eyebrow text-gold-300"><span class="eyebrow-line"></span>Suprema Digital Animal Passport</p>
        <div class="passport-top mt-5 flex items-start gap-5">
          <div class="flex-1 min-w-0">
            <p class="font-display text-5xl font-semibold tracking-wide">${esc(p.id)}</p>
            <p class="text-ivory/80 text-lg mt-1">${esc(p.title)}</p>
            <span class="badge ${statusBadge} mt-4">${esc(p.status)}</span>
            <p class="text-xs text-ivory/50 mt-4 font-mono break-all">suprema.ng/passport/${esc(p.id)}</p>
          </div>
          <div class="qr-frame shrink-0">${qrSVG('https://suprema.ng/passport/' + p.id, 128)}</div>
        </div>
      </div>
      <div class="bg-white">
        <div class="passport-section">
          <div class="flex gap-4 items-stretch">
            <div class="w-32 h-32 rounded-2xl overflow-hidden shrink-0 bg-forest">${img(p.image, p.title, p.kind, p.id, 'w-full h-full object-cover')}</div>
            <dl class="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2.5 text-sm flex-1 min-w-0">${p.facts.map(([k, v]) => `<div><dt class="text-[10.5px] uppercase tracking-[0.14em] text-ink-500 font-bold">${esc(k)}</dt><dd class="font-semibold text-forest">${esc(v)}</dd></div>`).join('')}</dl>
          </div>
        </div>
        <div class="passport-section">
          <h4><i data-lucide="git-branch"></i>Lineage &amp; genetics</h4>
          <div class="grid grid-cols-2 gap-3 text-sm">
            <div class="fact"><dt>Sire</dt><dd>${esc(p.passport.sire)}</dd></div>
            <div class="fact"><dt>Dam</dt><dd>${esc(p.passport.dam)}</dd></div>
          </div>
          <p class="mt-3 flex items-center gap-2 text-sm font-semibold text-forest"><i data-lucide="dna" class="w-4 h-4 text-gold-700"></i>${esc(p.passport.genetics)}</p>
        </div>
        <div class="passport-section">
          <h4><i data-lucide="scale"></i>Weight history</h4>
          <div class="h-40"><canvas id="chart-passport" role="img" aria-label="Weight history for ${esc(p.id)}"></canvas></div>
          <p class="text-xs text-ink-500 mt-2">${p.passport.weights.map((w) => `${fmtDate(w.date, { day: 'numeric', month: 'short' })}: ${w.kg}kg`).join(' · ')}</p>
        </div>
        <div class="passport-section">
          <h4><i data-lucide="syringe"></i>Vaccination &amp; health log</h4>
          ${p.passport.vaccinations.map((v) => `<div class="vacc-row"><i data-lucide="circle-check"></i><div><p class="font-semibold text-forest">${esc(v.treatment)}</p><p class="text-xs text-ink-500">${fmtDate(v.date)} · ${esc(v.by)}</p></div></div>`).join('')}
        </div>
        <div class="passport-section no-print">
          <div class="flex flex-wrap gap-3">
            <button type="button" class="btn btn-forest" data-action="print" data-target="drawer"><i data-lucide="printer"></i>Print passport</button>
            <button type="button" class="btn btn-outline" data-action="copy" data-copy="https://suprema.ng/passport/${esc(p.id)}"><i data-lucide="copy"></i>Copy passport link</button>
          </div>
        </div>
      </div>`);
    if (window.Chart) {
      if (state.charts.passport) state.charts.passport.destroy();
      state.charts.passport = lineChart($('#chart-passport'), p.passport.weights.map((w) => fmtDate(w.date, { month: 'short' })), p.passport.weights.map((w) => w.kg), CHART.green, ' kg');
    }
  }

  function openCredits() {
    openModal(`
      <div class="p-8">
        <p class="eyebrow text-gold-700"><span class="eyebrow-line"></span>Photo credits</p>
        <h3 id="modal-title" class="font-display text-3xl text-forest mt-2">Images &amp; licences</h3>
        <p class="text-sm text-ink-500 mt-2">Demo photography of the matching breeds from Wikimedia Commons, used under the licences below. Replace with Suprema's own herd photos before launch.</p>
        <ul class="mt-5 divide-y divide-ivory-300 text-sm">${meta().image_credits.map((c) => `
          <li class="py-3 flex flex-wrap gap-x-3 gap-y-1 justify-between"><span><span class="font-semibold text-forest">${esc(c.title)}</span> by ${esc(c.author)} <span class="text-ink-500">(${esc(c.files)})</span></span>
          <a class="text-gold-700 font-semibold underline underline-offset-2" href="${esc(c.source)}" target="_blank" rel="noopener">${esc(c.license)}</a></li>`).join('')}</ul>
        <p class="text-xs text-ink-500 mt-4">Fonts: Playfair Display &amp; Plus Jakarta Sans (SIL OFL). Icons: Lucide (ISC). Charts: Chart.js (MIT). 3D viewer: three.js r149 (MIT).</p>
      </div>`, { size: 'md' });
  }

  /* ======================================================== 360° VIEWER
     Two sources, one control model:
       1. Real footage: assets/img/spin/index.json lists animals with a frame set
          extracted from a phone walk-around (tools/make_spin.py). Dragging scrubs
          through the actual photos of that animal.
       2. 3D digital twin (fallback): a Three.js model built from the animal's breed
          profile and verified weight, with estimated measurements overlaid. It is
          always labelled illustrative; the photo tabs show the actual animal. */

  const SPIN_DIRS = ['Front', 'Front-right', 'Right side', 'Rear-right', 'Rear', 'Rear-left', 'Left side', 'Front-left'];
  const SPIN_STOPS = [['Front', 0], ['Right', 90], ['Rear', 180], ['Left', 270]];
  const norm360 = (d) => ((d % 360) + 360) % 360;
  let threePromise = null;
  let spinIndexPromise = null;

  function loadScript(src, timeoutMs) {
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      const timer = setTimeout(() => { s.remove(); reject(new Error('timeout ' + src)); }, timeoutMs);
      s.src = src;
      s.async = true;
      s.onload = () => { clearTimeout(timer); resolve(); };
      s.onerror = () => { clearTimeout(timer); s.remove(); reject(new Error('failed ' + src)); };
      document.head.appendChild(s);
    });
  }

  function loadThree() {
    if (window.THREE) return Promise.resolve(window.THREE);
    if (!threePromise) {
      const local = 'vendor/three-0.149.0.min.js';
      const cdn = 'https://cdn.jsdelivr.net/npm/three@0.149.0/build/three.min.js';
      const attempt = window.SUPREMA_LOCAL_ASSETS ? loadScript(local, 15000) : loadScript(cdn, 6000).catch(() => loadScript(local, 15000));
      threePromise = attempt.then(() => {
        if (!window.THREE) throw new Error('THREE missing after load');
        return window.THREE;
      }).catch((e) => { threePromise = null; throw e; });
    }
    return threePromise;
  }

  function loadSpinIndex() {
    if (!spinIndexPromise) {
      spinIndexPromise = fetch('assets/img/spin/index.json', { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : {}))
        .catch(() => ({}));
    }
    return spinIndexPromise;
  }

  function disposeSpin() {
    if (state.spinViewer) { state.spinViewer.dispose(); state.spinViewer = null; }
  }

  /* Breed profiles: standard withers height / body length (cm) at a reference weight,
     scaled to each animal's verified weight by the cube-root rule. */
  const BREED_TWIN = {
    'Balami': { h: 80, l: 92, refW: 75, leg: 0.58, palette: 'balami', horn: { turns: 1.15, r: 0.15, thick: 0.05, spread: 0.30, color: '#B59A72' }, ear: { len: 0.15, w: 0.05 } },
    'Uda': { h: 76, l: 84, refW: 62, leg: 0.58, palette: 'uda', horn: { turns: 1.05, r: 0.14, thick: 0.042, spread: 0.26, color: '#9C8869' }, ear: { len: 0.15, w: 0.048 } },
    'Yankasa': { h: 67, l: 72, refW: 46, leg: 0.55, palette: 'yankasa', horn: { turns: 0.85, r: 0.12, thick: 0.038, spread: 0.2, color: '#A99377' }, ear: { len: 0.12, w: 0.045 } },
    'Suprema Exotic Cross': { h: 74, l: 88, refW: 74, leg: 0.5, goat: true, palette: 'exoticGoat', horn: { arc: true, r: 0.24, thick: 0.034, spread: 0.08, color: '#6B5846' }, ear: { len: 0.19, w: 0.06 } },
    'Savanna Composite': { h: 62, l: 66, refW: 42, leg: 0.55, palette: 'savanna', horn: { turns: 0.75, r: 0.1, thick: 0.032, spread: 0.16, color: '#A38A68' }, ear: { len: 0.11, w: 0.04 } },
  };

  function spinShell(a, mode) {
    return `<div class="spin-viewer" tabindex="0" role="application" aria-roledescription="360 degree viewer" aria-label="360° view of ${esc(a.id)} ${esc(a.name)}. Drag or use the arrow keys to rotate.">
      <div class="spin-stage"></div>
      <div class="spin-labels" aria-hidden="true"></div>
      <div class="spin-top">
        <span class="spin-badge"><i data-lucide="${mode === 'footage' ? 'video' : 'rotate-3d'}"></i>${mode === 'footage' ? 'Real 360° walk-around' : '3D digital twin'}</span>
        <span class="spin-deg"><svg viewBox="0 0 24 24" class="spin-compass" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" stroke-opacity=".35" stroke-width="1.5"/><path class="spin-needle" d="M12 3 L14.2 12 L12 10.6 L9.8 12 Z" fill="currentColor"/></svg><b>0°</b><small>Front</small></span>
      </div>
      <div class="spin-hint"><i data-lucide="move-3d"></i>Drag to spin · scroll or pinch to zoom</div>
      <p class="spin-note">${mode === 'footage' ? 'Actual footage of this animal, filmed at Suprema.' : 'Biometric 3D proportion preview · Auto-upgrades to real 360° video with Suprema&#39;s 20-sec walk-around scanner'}</p>
      <div class="spin-bar">
        ${SPIN_STOPS.map(([label, deg]) => `<button type="button" class="spin-chip" data-spin-goto="${deg}">${label}</button>`).join('')}
        <span class="flex-1"></span>
        ${mode === 'twin' ? '<button type="button" class="spin-chip spin-icon" data-spin-measure aria-pressed="true" title="Show measurements" aria-label="Toggle measurements"><i data-lucide="ruler"></i></button>' : ''}
        <button type="button" class="spin-chip spin-icon" data-spin-auto aria-pressed="true" title="Auto-spin" aria-label="Toggle auto-spin"><i data-lucide="pause"></i></button>
      </div>
      <div class="spin-loading"><span class="spin-spinner"></span><span data-spin-progress>${mode === 'footage' ? 'Loading footage…' : 'Building 3D twin…'}</span></div>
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

  function bindSpinHud(root, ctl, onMeasure) {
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
      const d = Math.round(norm360(ctl.az));
      if (d === lastShown) return;
      lastShown = d;
      deg.textContent = d + '°';
      dir.textContent = SPIN_DIRS[Math.round(d / 45) % 8];
      needle.setAttribute('transform', `rotate(${d} 12 12)`);
      chips.forEach((c) => c.setAttribute('aria-pressed', String(Math.abs(((d - Number(c.dataset.spinGoto) + 540) % 360) - 180) < 8)));
    };
  }

  async function mountSpin(host, a) {
    disposeSpin();
    const viewer = { disposed: false, cleanup: [], dispose() { this.disposed = true; this.cleanup.forEach((fn) => { try { fn(); } catch (e) { /* already torn down */ } }); this.cleanup = []; } };
    state.spinViewer = viewer;
    const index = await loadSpinIndex();
    if (viewer.disposed) return;
    const footage = index[a.id];
    host.innerHTML = spinShell(a, footage ? 'footage' : 'twin');
    icons(host);
    let root = $('.spin-viewer', host);
    try {
      let shown = false;
      if (footage) {
        try { await buildFootageSpin(root, a, footage, viewer); shown = true; }
        catch (err) {
          console.warn('[suprema] footage unavailable, using 3D twin', err);
          if (viewer.disposed) return;
          viewer.cleanup.forEach((fn) => { try { fn(); } catch (e) { /* partial footage viewer */ } });
          viewer.cleanup = [];
          host.innerHTML = spinShell(a, 'twin');
          icons(host);
          root = $('.spin-viewer', host);
        }
      }
      if (!shown) {
        await loadThree();
        if (viewer.disposed) return;
        buildTwin(root, a, viewer);
      }
      $('.spin-loading', root)?.remove();
    } catch (err) {
      console.warn('[suprema] 360° view unavailable', err);
      if (viewer.disposed) return;
      host.innerHTML = `${img(a.images.profile, a.name, a.category === 'Rare Goats' ? 'goat' : 'ram', a.id)}
        <div class="spin-unavailable"><i data-lucide="rotate-3d"></i><span>The 3D view needs a WebGL-capable browser. Showing the profile photo instead.</span></div>`;
      icons(host);
    }
  }

  async function buildFootageSpin(root, a, entry, viewer) {
    const n = Number(entry.frames) || 0;
    if (!n) throw new Error('empty frame set');
    const pad = Number(entry.pad) || 2;
    const urls = Array.from({ length: n }, (_, i) => `${entry.path}frame_${String(i).padStart(pad, '0')}.jpg`);
    const progress = $('[data-spin-progress]', root);
    let loaded = 0;
    const frames = await Promise.all(urls.map((src) => new Promise((resolve) => {
      const im = new Image();
      im.decoding = 'async';
      im.onload = im.onerror = () => { loaded += 1; if (progress) progress.textContent = `Loading footage ${loaded}/${n}`; resolve(im); };
      im.src = src;
    })));
    if (viewer.disposed) return;
    const okFrames = frames.filter((im) => im.naturalWidth > 0);
    if (okFrames.length < Math.min(8, n)) throw new Error('frames failed to load');
    const view = document.createElement('img');
    view.className = 'spin-frame';
    view.alt = `${a.name}, 360 degree walk-around`;
    view.draggable = false;
    view.src = (frames[Number(entry.front_frame) || 0]?.naturalWidth ? frames[Number(entry.front_frame) || 0] : okFrames[0]).src;
    $('.spin-stage', root).appendChild(view);
    const ctl = spinControls(root, 0);
    ctl.el = 0;
    const hud = bindSpinHud(root, ctl, null);
    const front = Number(entry.front_frame) || 0;
    const dir = Number(entry.direction) === -1 ? -1 : 1;
    let raf = 0;
    let last = performance.now();
    let shown = -1;
    const tick = (now) => {
      if (viewer.disposed) return;
      raf = requestAnimationFrame(tick);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      ctl.step(dt);
      const idx = ((Math.round(norm360(ctl.az) / 360 * n) * dir + front) % n + n) % n;
      if (idx !== shown && frames[idx].naturalWidth) { view.src = frames[idx].src; shown = idx; }
      view.style.transform = `scale(${(1 / ctl.zoom).toFixed(3)})`;
      hud();
    };
    raf = requestAnimationFrame(tick);
    viewer.cleanup.push(() => cancelAnimationFrame(raf), () => ctl.destroy());
  }

  function buildTwin(root, a, viewer) {
    const THREE = window.THREE;
    if (THREE.ColorManagement) THREE.ColorManagement.legacyMode = false;
    const prof = BREED_TWIN[a.breed] || (a.category === 'Rare Goats' ? BREED_TWIN['Suprema Exotic Cross'] : BREED_TWIN['Balami']);
    const sf = Math.cbrt(a.weight_kg / prof.refW);
    const H = prof.h * sf / 100;
    const L = prof.l * sf / 100;
    const goat = !!prof.goat;
    const legLen = prof.leg * H;
    const ry = (H - legLen) * 0.56;
    const rx = L * 0.5 * 0.95;
    const rz = ry * (goat ? 0.95 : 0.9);
    const cy = H - ry;
    const V = (x, y, z) => new THREE.Vector3(x, y, z);
    const col = (hex) => new THREE.Color(hex);
    const mixC = (c1, c2, t) => c1.clone().lerp(c2, Math.min(1, Math.max(0, t)));
    const smooth = (e0, e1, x) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };

    // Key anatomy anchors (model space: +X forward, +Y up, +Z = animal's right side).
    const neckBase = V(rx * 0.78, cy + ry * 0.35, 0);
    const neckTop = V(rx + 0.2 * H, H + (goat ? 0.14 : 0.13) * H, 0);
    const headDir = V(1, goat ? -0.55 : -0.75, 0).normalize();
    const headC = neckTop.clone().addScaledVector(headDir, 0.07 * H).add(V(0, 0.02 * H, 0));
    const muzzleC = headC.clone().addScaledVector(headDir, 0.12 * H);
    const eyeL = headC.clone().addScaledVector(headDir, 0.02 * H).add(V(0, 0.045 * H, -0.07 * H));
    const eyeR = eyeL.clone().setZ(0.07 * H);

    const P = {
      balami: (part) => ({ hoof: '#3A332D', muzzle: '#DCC0AE', eye: '#100C0A' })[part] || (part === 'head' ? '#EFE7D9' : '#ECE4D5'),
      savanna: (part) => ({ hoof: '#3A332D', muzzle: '#B89C78', eye: '#100C0A', head: '#CDB48C' })[part] || '#D7C09C',
      uda: (part, p) => {
        if (part === 'hoof') return '#2A2420';
        if (part === 'eye') return '#0C0A08';
        const dark = col('#2B211C'), light = col('#F1ECE3');
        if (['head', 'muzzle', 'ear', 'neck'].includes(part)) return dark;
        return mixC(light, dark, smooth(-0.04, 0.1, p.x));
      },
      yankasa: (part, p) => {
        if (part === 'hoof') return '#2F2925';
        if (part === 'eye') return '#0C0A08';
        if (part === 'ear' || part === 'muzzle') return '#1E1C1A';
        if (part === 'head') {
          const d = Math.min(p.distanceTo(eyeL), p.distanceTo(eyeR));
          return mixC(col('#1E1C1A'), col('#F3F1EC'), smooth(0.03 * H, 0.07 * H, d));
        }
        return '#F3F1EC';
      },
      exoticGoat: (part, p) => {
        if (part === 'hoof') return '#2A221D';
        if (part === 'eye') return '#C08A2E';
        if (part === 'muzzle' || part === 'beard') return '#24170F';
        if (part === 'ear') return '#6E3A1E';
        if (part === 'head') return mixC(col('#3A2418'), col('#6B3A1F'), smooth(headC.y - 0.06 * H, headC.y + 0.08 * H, p.y));
        if (part === 'neck') return mixC(col('#EEE8DC'), col('#3A2418'), smooth(neckBase.y + 0.02 * H, neckTop.y - 0.04 * H, p.y));
        return '#EEE8DC';
      },
    }[prof.palette];

    const paint = (geo, part) => {
      const pos = geo.attributes.position;
      const colors = new Float32Array(pos.count * 3);
      const p = new THREE.Vector3();
      for (let i = 0; i < pos.count; i++) {
        p.fromBufferAttribute(pos, i);
        const raw = P(part, p);
        const c = raw instanceof THREE.Color ? raw : col(raw);
        const jitter = part === 'eye' ? 1 : 0.95 + Math.random() * 0.08;
        colors[i * 3] = c.r * jitter; colors[i * 3 + 1] = c.g * jitter; colors[i * 3 + 2] = c.b * jitter;
      }
      geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      return geo;
    };

    // Procedural wool/hair bump texture.
    const tex = (() => {
      const cv = document.createElement('canvas');
      cv.width = cv.height = 256;
      const g = cv.getContext('2d');
      g.fillStyle = '#808080';
      g.fillRect(0, 0, 256, 256);
      for (let i = 0; i < (goat ? 1400 : 7000); i++) {
        const x = Math.random() * 256, y = Math.random() * 256, r = goat ? 0.5 + Math.random() * 0.9 : 0.6 + Math.random() * 1.3;
        const v = 110 + Math.random() * 70 | 0;
        g.fillStyle = `rgb(${v},${v},${v})`;
        g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
      }
      const t = new THREE.CanvasTexture(cv);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(goat ? 8 : 16, goat ? 5 : 10);
      return t;
    })();

    const mats = {
      coat: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, bumpMap: tex, bumpScale: goat ? 0.035 : 0.055 }),
      skin: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, metalness: 0 }),
      horn: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0 }),
      eye: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.12, metalness: 0.1 }),
    };

    const scene = new THREE.Scene();
    const model = new THREE.Group();
    const bodyGroup = new THREE.Group();
    const headGroup = new THREE.Group();
    headGroup.position.copy(neckTop);
    model.add(bodyGroup, headGroup);
    const geos = [];

    const add = (geo, part, mat, group = bodyGroup) => {
      paint(geo, part);
      if (group === headGroup) geo.translate(-neckTop.x, -neckTop.y, -neckTop.z);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      group.add(mesh);
      geos.push(geo);
      return mesh;
    };
    const ellipsoid = (c, sx, sy, sz, rotZ = 0, rotX = 0, seg = 40) => {
      const g = new THREE.SphereGeometry(1, seg, Math.round(seg * 0.7));
      g.applyMatrix4(new THREE.Matrix4().compose(c, new THREE.Quaternion().setFromEuler(new THREE.Euler(rotX, 0, rotZ)), V(sx, sy, sz)));
      return g;
    };
    const spindle = (p1, p2, r, extend = 1.2) => {
      const dir = p2.clone().sub(p1);
      const len = dir.length();
      const g = new THREE.SphereGeometry(1, 36, 24);
      const q = new THREE.Quaternion().setFromUnitVectors(V(1, 0, 0), dir.normalize());
      g.applyMatrix4(new THREE.Matrix4().compose(p1.clone().add(p2).multiplyScalar(0.5), q, V(len / 2 * extend, r, r * 0.92)));
      return g;
    };
    const limb = (p1, p2, r1, r2, seg = 20) => {
      const len = p1.distanceTo(p2);
      const g = new THREE.CylinderGeometry(r2, r1, len, seg, 1);
      const q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), p2.clone().sub(p1).normalize());
      g.applyMatrix4(new THREE.Matrix4().compose(p1.clone().add(p2).multiplyScalar(0.5), q, V(1, 1, 1)));
      return g;
    };

    // Body: torso + chest + rump volumes read as one animal.
    add(ellipsoid(V(0, cy, 0), rx, ry, rz, 0, 0, 56), 'body', mats.coat);
    add(ellipsoid(V(rx * 0.55, cy - ry * 0.04, 0), rx * 0.44, ry * 0.94, rz * 0.94), 'body', mats.coat);
    add(ellipsoid(V(-rx * 0.56, cy + ry * 0.03, 0), rx * 0.46, ry * 0.97, rz * 0.98), 'body', mats.coat);
    add(spindle(neckBase, neckTop, ry * (goat ? 0.44 : 0.56)), 'neck', goat ? mats.skin : mats.coat);
    // Brisket and withers fill the junctions so neck, chest and back read as one form.
    add(ellipsoid(V(rx * 0.72, cy - ry * 0.18, 0), rx * 0.3, ry * 0.62, rz * 0.7), 'body', mats.coat);
    add(ellipsoid(V(rx * 0.5, cy + ry * 0.62, 0), rx * 0.34, ry * 0.36, rz * 0.62), 'body', mats.coat);

    // Legs: muscled forearm / gaskin tapering through knee and cannon to the hoof.
    const legSpots = [[rx * 0.55, rz * 0.48, 0.036, 1], [rx * 0.55, -rz * 0.48, 0.036, 1], [-rx * 0.58, rz * 0.5, 0.044, 0], [-rx * 0.58, -rz * 0.5, 0.044, 0]];
    const kneeY = legLen * 0.5;
    const ankleY = 0.055 * H;
    legSpots.forEach(([x, z, r, front]) => {
      const top = V(x, cy - ry * 0.3, z);
      const knee = V(x * (front ? 1.01 : 0.97), kneeY, z * 0.98);
      const ankle = V(x * 1.02, ankleY, z * 0.97);
      const rTop = r * H * (goat ? 1.25 : 1.15);
      add(ellipsoid(V(x, cy - ry * 0.62, z * 0.96), rTop * 1.35, ry * 0.42, rTop * 1.2, 0, 0, 28), 'body', mats.coat);
      add(limb(top, knee, rTop, 0.024 * H, 24), 'leg', mats.skin);
      add(ellipsoid(knee, 0.026 * H, 0.03 * H, 0.025 * H, 0, 0, 20), 'leg', mats.skin);
      add(limb(knee, ankle, 0.022 * H, 0.0175 * H, 18), 'leg', mats.skin);
      add(ellipsoid(ankle, 0.02 * H, 0.018 * H, 0.019 * H, 0, 0, 16), 'leg', mats.skin);
      add(limb(ankle, V(ankle.x, 0, ankle.z), 0.0185 * H, 0.025 * H, 16), 'hoof', mats.skin);
    });

    // Tail.
    if (goat) add(limb(V(-rx * 0.96, cy + ry * 0.55, 0), V(-rx * 1.04, cy + ry * 0.98, 0), 0.022 * H, 0.012 * H), 'body', mats.skin);
    else add(limb(V(-rx * 0.99, cy + ry * 0.25, 0), V(-rx * 1.06, cy - ry * 0.6, 0), 0.04 * H, 0.022 * H), 'body', mats.coat);

    // Head, muzzle, eyes, ears (a throat/poll volume blends the neck into the skull).
    const headAngle = Math.atan2(headDir.y, headDir.x);
    add(ellipsoid(neckTop.clone().lerp(headC, 0.45), 0.085 * H, 0.08 * H, 0.07 * H, headAngle * 0.6), 'head', mats.skin, headGroup);
    add(ellipsoid(headC, 0.15 * H, 0.088 * H, 0.078 * H, headAngle), 'head', mats.skin, headGroup);
    add(ellipsoid(muzzleC, 0.085 * H, 0.062 * H, 0.058 * H, headAngle), 'muzzle', mats.skin, headGroup);
    [eyeL, eyeR].forEach((e) => add(ellipsoid(e, 0.014 * H, 0.014 * H, 0.012 * H, 0, 0, 16), 'eye', mats.eye, headGroup));
    const earBase = headC.clone().addScaledVector(headDir, -0.05 * H).add(V(0, 0.05 * H, 0));
    [-1, 1].forEach((side) => {
      const c = earBase.clone().add(V(-0.025 * H, -prof.ear.len * H * 0.42, side * 0.095 * H));
      add(ellipsoid(c, prof.ear.w * H, prof.ear.len * H * 0.55, 0.014 * H, 0.35, side * 0.38, 24), 'ear', mats.skin, headGroup);
    });
    if (goat) {
      const chin = muzzleC.clone().add(V(-0.02 * H, -0.05 * H, 0));
      add(limb(chin, chin.clone().add(V(-0.01 * H, -0.09 * H, 0)), 0.026 * H, 0.004 * H, 12), 'beard', mats.skin, headGroup);
    }

    // Horns: tapered spiral tubes with growth-ring shading.
    let hornTip = V(0, 0, 0);
    let hornHalfSpan = 0;
    const hornGeo = (side) => {
      const h = prof.horn;
      const base = headC.clone().addScaledVector(headDir, -0.04 * H).add(V(0, 0.07 * H, side * 0.045 * H));
      const pts = [];
      const N = 48;
      const R0 = h.r * H;
      const center = base.clone().add(V(0, -R0, 0));
      for (let i = 0; i <= N; i++) {
        const s = i / N;
        let x, y;
        if (h.arc) {
          const th = THREE.MathUtils.degToRad(95 + s * 115);
          x = base.x + R0 * (Math.cos(th) - Math.cos(THREE.MathUtils.degToRad(95)));
          y = base.y - R0 * 0.35 + R0 * (Math.sin(th) - Math.sin(THREE.MathUtils.degToRad(95))) * 0.55 + R0 * 0.35;
        } else {
          const th = Math.PI / 2 + s * h.turns * Math.PI * 2;
          const r = R0 * (1 - 0.2 * s);
          x = center.x + r * Math.cos(th);
          y = center.y + r * Math.sin(th);
        }
        // Tilt the curl plane outward: the part behind and below the horn base flares
        // away from the skull, so the horns frame the face as on a real ram.
        const u = x - base.x, v = y - base.y;
        const flare = h.arc ? 0.15 : 0.62;
        const z = base.z + side * (h.spread * H * Math.pow(s, 1.15) + Math.max(0, -u) * flare * 0.55 + Math.max(0, -v) * flare);
        pts.push(V(base.x + u * (h.arc ? 1 : 0.9), base.y + v * (h.arc ? 1 : 0.86), z));
      }
      const curve = new THREE.CatmullRomCurve3(pts);
      const tubular = 96, radial = 14;
      const g = new THREE.TubeGeometry(curve, tubular, 1, radial, false);
      const pos = g.attributes.position;
      const colors = new Float32Array(pos.count * 3);
      const baseCol = col(h.color);
      const v = new THREE.Vector3();
      for (let i = 0; i <= tubular; i++) {
        const s = i / tubular;
        const center = curve.getPointAt(s);
        const radius = h.thick * H * (1 - 0.8 * s);
        const ring = 0.84 + 0.16 * (0.5 + 0.5 * Math.sin(i * 1.7));
        const shade = ring * (1 - 0.25 * s);
        for (let j = 0; j <= radial; j++) {
          const k = i * (radial + 1) + j;
          v.fromBufferAttribute(pos, k).sub(center).multiplyScalar(radius).add(center);
          pos.setXYZ(k, v.x, v.y, v.z);
          colors[k * 3] = baseCol.r * shade; colors[k * 3 + 1] = baseCol.g * shade; colors[k * 3 + 2] = baseCol.b * shade;
        }
      }
      pos.needsUpdate = true;
      g.computeVertexNormals();
      g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      if (side === 1) {
        hornTip = pts[pts.length - 1].clone();
        hornHalfSpan = Math.max(...pts.map((q) => Math.abs(q.z))) + h.thick * H * 0.5;
      }
      return g;
    };
    [-1, 1].forEach((side) => {
      const g = hornGeo(side);
      g.translate(-neckTop.x, -neckTop.y, -neckTop.z);
      const mesh = new THREE.Mesh(g, mats.horn);
      mesh.castShadow = true;
      headGroup.add(mesh);
      geos.push(g);
    });

    // Centre the animal on the turntable.
    model.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(model);
    const cx = (box.min.x + box.max.x) / 2;
    const hornSpanCm = Math.round(hornHalfSpan * 2 * 100);
    model.position.x = -cx;

    // Measurement overlay (dashed gold lines + projected labels).
    const measure = new THREE.Group();
    const dashed = new THREE.LineDashedMaterial({ color: 0xC89B3C, dashSize: 0.03, gapSize: 0.02, transparent: true, opacity: 0.95 });
    const line = (pts) => { const g = new THREE.BufferGeometry().setFromPoints(pts); const l = new THREE.Line(g, dashed); l.computeLineDistances(); measure.add(l); geos.push(g); return l; };
    const zSide = box.max.z + 0.12;
    const xW = rx * 0.5;
    line([V(xW, 0.005, zSide), V(xW, H, zSide)]);
    line([V(xW - 0.05, H, zSide), V(xW + 0.05, H, zSide)]);
    line([V(-L / 2, 0.005, zSide + 0.1), V(L / 2, 0.005, zSide + 0.1)]);
    line([V(-L / 2, 0.005, zSide + 0.05), V(-L / 2, 0.005, zSide + 0.15)]);
    line([V(L / 2, 0.005, zSide + 0.05), V(L / 2, 0.005, zSide + 0.15)]);
    model.add(measure);
    const anchor = (p) => { const o = new THREE.Object3D(); o.position.copy(p); model.add(o); return o; };
    const tipWorld = hornTip.clone();
    const labels = [
      { o: anchor(V(0, H + 0.2 * H, 0)), text: `${Number(a.scale.reading_kg).toFixed(1)} kg · verified`, cls: 'is-gold' },
      { o: anchor(V(xW, H * 0.5, zSide)), text: `Height ≈ ${Math.round(H * 100)} cm` },
      { o: anchor(V(0, 0.005, zSide + 0.1)), text: `Length ≈ ${Math.round(L * 100)} cm` },
      { o: anchor(tipWorld), text: `${goat ? 'Horns' : 'Horn span'} ≈ ${hornSpanCm} cm` },
    ];
    const labelLayer = $('.spin-labels', root);
    labelLayer.innerHTML = labels.map((l) => `<span class="spin-label ${l.cls || ''}">${esc(l.text)}</span>`).join('');
    const labelEls = $$('.spin-label', labelLayer);

    // Turntable with a 36-step degree dial.
    const pivot = new THREE.Group();
    pivot.add(model);
    scene.add(pivot);
    const RT = Math.max(L, H) * 0.75 + 0.12;
    const table = new THREE.Mesh(new THREE.CylinderGeometry(RT, RT * 1.015, 0.035, 96), new THREE.MeshStandardMaterial({ color: 0x0A1E14, roughness: 0.42, metalness: 0.18 }));
    table.position.y = -0.0175;
    table.receiveShadow = true;
    pivot.add(table);
    const gold = new THREE.MeshStandardMaterial({ color: 0xC89B3C, roughness: 0.35, metalness: 0.75, emissive: 0x2a1d06 });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(RT * 0.97, 0.0045, 8, 200), gold);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.001;
    pivot.add(ring);
    // Concentric measurement rings: fine gold hairlines, like a biometric scan bed.
    const hair = new THREE.MeshBasicMaterial({ color: 0xC89B3C, transparent: true, opacity: 0.38 });
    [0.78, 0.58, 0.38].forEach((k) => {
      const r = new THREE.Mesh(new THREE.TorusGeometry(RT * k, 0.0022, 6, 160), hair);
      r.rotation.x = Math.PI / 2;
      r.position.y = 0.0015;
      pivot.add(r);
      geos.push(r.geometry);
    });
    for (let i = 0; i < 36; i++) {
      const tick = new THREE.Mesh(new THREE.BoxGeometry(i % 9 === 0 ? 0.07 : 0.035, 0.004, 0.008), gold);
      const ang = (i / 36) * Math.PI * 2;
      tick.position.set(Math.cos(ang) * RT * 0.92, 0.002, Math.sin(ang) * RT * 0.92);
      tick.rotation.y = -ang;
      pivot.add(tick);
      geos.push(tick.geometry);
    }
    geos.push(table.geometry, ring.geometry);

    // Studio lighting: warm key with soft shadows, gold rim, cool fill.
    scene.add(new THREE.HemisphereLight(0xfff8ec, 0x071a11, 0.55));
    const key = new THREE.DirectionalLight(0xfff1dc, 1.2);
    key.position.set(2.2, 3.4, 2.6);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    const sc = key.shadow.camera;
    sc.left = sc.bottom = -1.4; sc.right = sc.top = 1.4; sc.near = 0.5; sc.far = 9;
    key.shadow.bias = -0.0008;
    scene.add(key);
    const rim = new THREE.DirectionalLight(0xe0b35a, 0.7);
    rim.position.set(-2.4, 1.8, -2.4);
    scene.add(rim);
    const fill = new THREE.DirectionalLight(0xcfe2ff, 0.3);
    fill.position.set(-1.8, 1.2, 2.6);
    scene.add(fill);

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    } catch (e) {
      throw new Error('WebGL unavailable');
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.98;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    $('.spin-stage', root).appendChild(renderer.domElement);

    const camera = new THREE.PerspectiveCamera(30, 1, 0.05, 30);
    const target = V(0, H * 0.6, 0);
    const halfFov = Math.tan(THREE.MathUtils.degToRad(15));
    const resize = () => {
      const w = root.clientWidth || 1, hgt = root.clientHeight || 1;
      renderer.setSize(w, hgt, false);
      camera.aspect = w / hgt;
      camera.updateProjectionMatrix();
    };
    resize();
    const ro = window.ResizeObserver ? new ResizeObserver(resize) : null;
    if (ro) ro.observe(root);

    const ctl = spinControls(root, 45);
    const hud = bindSpinHud(root, ctl, (on) => { measure.visible = on; labelLayer.hidden = !on; });
    const tmp = new THREE.Vector3();
    let raf = 0;
    let last = performance.now();
    const t0 = last;
    const tick = (now) => {
      if (viewer.disposed) return;
      raf = requestAnimationFrame(tick);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const t = (now - t0) / 1000;
      ctl.step(dt);
      pivot.rotation.y = THREE.MathUtils.degToRad(ctl.az - 90);
      bodyGroup.scale.y = 1 + Math.sin(t * 1.7) * 0.006;
      headGroup.rotation.z = Math.sin(t * 0.6) * 0.035;
      const dist = Math.max((RT * 1.2) / (halfFov * camera.aspect), (H * 2.05) / (2 * halfFov)) * ctl.zoom;
      const el = THREE.MathUtils.degToRad(ctl.el);
      camera.position.set(0, target.y + Math.sin(el) * dist, Math.cos(el) * dist);
      camera.lookAt(target);
      renderer.render(scene, camera);
      if (!labelLayer.hidden) {
        const w = root.clientWidth, hgt = root.clientHeight;
        labels.forEach((l, i) => {
          l.o.getWorldPosition(tmp).project(camera);
          const el2 = labelEls[i];
          const visible = tmp.z < 1 && Math.abs(tmp.x) < 1.05 && Math.abs(tmp.y) < 1.05;
          el2.style.opacity = visible ? '1' : '0';
          el2.style.transform = `translate(${((tmp.x + 1) / 2 * w).toFixed(1)}px, ${((1 - tmp.y) / 2 * hgt).toFixed(1)}px) translate(-50%, -130%)`;
        });
      }
      hud();
    };
    raf = requestAnimationFrame(tick);

    viewer.cleanup.push(() => {
      cancelAnimationFrame(raf);
      ctl.destroy();
      if (ro) ro.disconnect();
      geos.forEach((g) => g.dispose());
      Object.values(mats).forEach((m) => m.dispose());
      tex.dispose();
      dashed.dispose();
      gold.dispose();
      hair.dispose();
      table.material.dispose();
      key.shadow.map?.dispose();
      renderer.dispose();
      renderer.forceContextLoss?.();
      renderer.domElement.remove();
    });
  }

  /* ======================================================= STATUS & SYNC */
  function renderStatus() {
    const el = $('#api-status');
    el.classList.toggle('is-live', state.live);
    el.classList.toggle('is-static', !state.live);
    $('.api-text', el).textContent = state.live ? 'Live API Connected' : 'Online Static Demo Mode';
    $('#api-detail').textContent = state.live
      ? `FastAPI · SQLite (suprema.db) · ${state.apiBase ? state.apiBase.replace(/^https?:\/\//, '') : location.host}`
      : 'No backend detected: running on seed data, changes saved in this browser';
    const chip = $('#command-sync');
    chip.classList.toggle('is-live', state.live);
    $('span:last-child', chip).textContent = state.live ? 'Live · auto-sync every 5s' : 'Static demo · saved in this browser';
  }

  function renderData() {
    if (!state.data) return;
    renderShowroom();
    renderKiosk();
    renderGroupBuy();
    renderAgro();
    renderStuds();
    if (state.lastSplit) renderSplitResult();
    renderCommand();
  }

  function maybeRerender() {
    const sig = signature();
    if (sig !== state.signature) { state.signature = sig; renderData(); }
  }

  function setCurrency(cur) {
    state.currency = cur;
    try { localStorage.setItem('suprema.currency', cur); } catch (e) { /* storage blocked: keep in memory */ }
    $$('[data-currency]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.currency === cur)));
    refreshPrices();
    if (state.lastSplit) renderSplitResult();
    renderFeed();
  }

  /* ============================================================== EVENTS */
  function bindEvents() {
    document.addEventListener('click', async (e) => {
      const t = e.target;
      const modeBtn = t.closest('[data-mode-btn]');
      if (modeBtn) { navigate(modeBtn.dataset.modeBtn); return; }
      const tabBtn = t.closest('[data-tab-btn]');
      if (tabBtn) { navigate('storefront', tabBtn.dataset.tabBtn); return; }
      const cur = t.closest('[data-currency]');
      if (cur) { setCurrency(cur.dataset.currency); return; }
      const filter = t.closest('[data-filter]');
      if (filter) { state.filters[filter.closest('[data-filter-group]').dataset.filterGroup] = filter.dataset.filter; renderShowroom(); return; }
      const kf = t.closest('[data-kiosk-filter]');
      if (kf) { state.kioskFilter = kf.dataset.kioskFilter; renderKiosk(); return; }
      const am = t.closest('[data-agro-mode]');
      if (am) { state.agroMode = am.dataset.agroMode; renderAgro(); return; }
      const gbA = t.closest('[data-gb-animal]');
      if (gbA) { state.groupBuy.animalId = gbA.dataset.gbAnimal; $$('[data-gb-animal]').forEach((b) => b.setAttribute('aria-checked', String(b === gbA))); renderGroupCalc(); return; }
      const gbS = t.closest('[data-shares]');
      if (gbS) { state.groupBuy.shares = Number(gbS.dataset.shares); $$('#gb-shares [data-shares]').forEach((b) => b.setAttribute('aria-checked', String(b === gbS))); renderGroupCalc(); renderParticipants(); return; }
      const feedTab = t.closest('[data-feed]');
      if (feedTab) { state.feedFilter = feedTab.dataset.feed; renderFeed(); return; }
      const statusBtn = t.closest('[data-status]');
      if (statusBtn) {
        const seg = statusBtn.closest('.status-seg');
        if (statusBtn.getAttribute('aria-pressed') === 'true' || seg.dataset.busy) return;
        const { statusType, statusId, status } = statusBtn.dataset;
        seg.dataset.busy = '1';
        $$('button', seg).forEach((b) => { b.disabled = true; });
        try {
          await Data.setStatus(statusType, statusId, status);
          await refreshAfterChange();
          toast(`Status updated to <strong>${esc(status)}</strong>.`, 'ok', 'circle-check');
        } catch (err) { toast(esc(err.message), 'error'); }
        finally { delete seg.dataset.busy; $$('button', seg).forEach((b) => { b.disabled = false; }); }
        return;
      }
      if (t.closest('[data-close-modal]')) { closeModal(); return; }
      if (t.closest('[data-close-drawer]')) { closeDrawer(); return; }

      const act = t.closest('[data-action]');
      if (!act) return;
      const id = act.dataset.id;
      switch (act.dataset.action) {
        case 'open-animal': openAnimal(id); break;
        case 'open-passport': e.stopPropagation(); openPassport(id); break;
        case 'open-animal-360': e.stopPropagation(); openAnimal(id, 'spin'); break;
        case 'scroll-showroom': $('#showroom').scrollIntoView({ behavior: 'smooth' }); break;
        case 'goto-tab': navigate('storefront', act.dataset.tab); break;
        case 'goto-mode': closeModal(); closeDrawer(); navigate(act.dataset.mode); break;
        case 'reset-filters': state.filters = { category: 'All', weight: 'All' }; renderShowroom(); break;
        case 'close-modal': closeModal(); break;
        case 'split-animal':
          closeModal();
          state.groupBuy.animalId = id;
          state.lastSplit = null;
          renderSplitResult();
          navigate('storefront', 'groupbuy');
          renderGroupBuy();
          toast(`<strong>${esc(id)}</strong> pre-loaded into Share-a-Ram. Choose your shares.`, 'ok', 'users');
          break;
        case 'gb-sample':
          $$('#gb-participants .p-row').forEach((row, i) => {
            const s = SAMPLE_GROUP[i % SAMPLE_GROUP.length];
            $('[name="name"]', row).value = s.name; $('[name="address"]', row).value = s.address; $('[name="gift_note"]', row).value = s.gift_note;
          });
          clearFormError($('#gb-form'));
          break;
        case 'gb-new':
          state.lastSplit = null; renderSplitResult(); $('#gb-participants').innerHTML = ''; renderGroupBuy(); window.scrollTo({ top: 0, behavior: 'smooth' });
          break;
        case 'copy': {
          const text = act.dataset.copyMessage ? $('#gb-result').dataset.message : act.dataset.copy;
          toast((await copyText(text)) ? 'Copied to clipboard.' : 'Copy failed: select the text manually.', 'ok', 'copy');
          break;
        }
        case 'open-agro-buy': openAgroBuy(id); break;
        case 'open-wholesale': openWholesale(act.dataset.product || 'AGR-001'); break;
        case 'open-ai': openAiBooking(id); break;
        case 'open-credits': openCredits(); break;
        case 'kiosk-open': openKioskSheet(id); break;
        case 'refresh-command':
          await withBusy(act, async () => { await Data.sync(); state.signature = signature(); renderData(); });
          toast('Dashboard refreshed.', 'ok', 'refresh-cw');
          break;
        case 'advance-stage':
          await withBusy(act, async () => {
            try {
              const res = await Data.advanceMaternity(id);
              await refreshAfterChange();
              const row = $(`[data-mat="${id}"]`);
              if (row) row.classList.add('just-advanced');
              toast(`<strong>${esc(res.record.tag_id)}</strong> moved to ${esc(res.record.stage)}.`, 'ok', 'baby');
            } catch (err) { toast(esc(err.message), 'error'); }
          });
          break;
        case 'stock':
          await withBusy(act, async () => {
            const delta = Number(act.dataset.delta);
            try {
              const res = await Data.adjustStock(id, delta, delta < 0 ? 'Front desk sale · Cashier' : 'Restock received · Inventory Manager');
              await refreshAfterChange();
              toast(`${esc(res.product.name)}: ${delta > 0 ? '+' : ''}${delta} → <strong>${res.product.stock}</strong> in stock.`, 'ok', delta > 0 ? 'package-plus' : 'receipt');
            } catch (err) { toast(esc(err.message), 'error'); }
          });
          break;
        case 'print':
          document.body.dataset.print = act.dataset.target;
          window.print();
          break;
        default: break;
      }
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { if (!$('#drawer').hidden) closeDrawer(); else closeModal(); }
      if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.animal-card[data-action="open-animal"]')) { e.preventDefault(); openAnimal(e.target.dataset.id); }
    });

    $('#gb-form').addEventListener('submit', (e) => { e.preventDefault(); submitGroupBuy(e.currentTarget); });
    $('#cam-switch').addEventListener('click', () => { state.cam.bay = (state.cam.bay + 1) % 2; applyCamBay(true); });

    const reset = $('#reset-demo');
    let resetTimer = null;
    reset.addEventListener('click', async () => {
      clearTimeout(resetTimer);
      if (!reset.dataset.armed) {
        reset.dataset.armed = '1';
        $('span', reset).textContent = 'Click again to confirm';
        resetTimer = setTimeout(() => { delete reset.dataset.armed; $('span', reset).textContent = 'Reset Demo Data'; }, 3500);
        return;
      }
      delete reset.dataset.armed;
      $('span', reset).textContent = 'Reset Demo Data';
      await withBusy(reset, async () => {
        try {
          await Data.reset();
          state.lastSplit = null;
          state.feedSeen = null;
          state.prevRevenue = null;
          state.prevStock = null;
          $('#gb-participants').innerHTML = '';
          await refreshAfterChange();
          toast('Demo data restored to the seeded baseline.', 'ok', 'rotate-ccw');
        } catch (err) { toast(esc(err.message), 'error'); }
      });
    });

    window.addEventListener('hashchange', applyRoute);
    window.addEventListener('afterprint', () => { delete document.body.dataset.print; });
    ['pointerdown', 'keydown'].forEach((ev) => document.addEventListener(ev, resetKioskIdle, { passive: true }));
    window.addEventListener('storage', (e) => {
      if (!state.live && e.key === LocalStore.key()) { LocalStore.load(); state.data = LocalStore.snapshot(); maybeRerender(); }
    });
    document.addEventListener('visibilitychange', () => { if (!document.hidden && state.live) Data.sync().then(maybeRerender); });

    const header = $('#site-header');
    const setHeaderHeight = () => document.documentElement.style.setProperty('--header-h', header.offsetHeight + 'px');
    setHeaderHeight();
    if (window.ResizeObserver) new ResizeObserver(setHeaderHeight).observe(header);
  }

  /* ================================================================ BOOT */
  async function boot() {
    try {
      chartDefaults();
      await Data.init();
      state.signature = signature();
      $('#year').textContent = new Date().getFullYear();
      $('#hero-herd').textContent = meta().herd.total;
      $$('[data-currency]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.currency === state.currency)));
      bindEvents();
      renderCamStatic();
      renderData();
      renderStatus();
      applyRoute();
      icons();
      setInterval(() => { tickCam(); tickClocks(); }, 1000);
      setInterval(async () => {
        if (!state.live || document.hidden) return;
        if (await Data.sync()) maybeRerender();
      }, 5000);
      console.info(`[suprema] ${state.live ? 'Live API Connected' : 'Online Static Demo Mode'}`);
    } catch (err) {
      console.error('[suprema] boot failed', err);
      toast('Something went wrong while loading. Please refresh the page.', 'error');
    } finally {
      document.body.classList.remove('is-loading');
      $('#splash').classList.add('is-done');
    }
  }

  if (!SEED) {
    document.body.classList.remove('is-loading');
    $('#splash').classList.add('is-done');
    console.error('[suprema] seed_data.js did not load.');
  } else {
    boot();
  }
})();
