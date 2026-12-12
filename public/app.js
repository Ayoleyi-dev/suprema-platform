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
  const daysBetween = (fromIso, toIso) => Math.round((Date.parse(toIso + 'T12:00:00Z') - Date.parse(fromIso + 'T12:00:00Z')) / 86400000);
  const lagosDateOf = (ts) => ymd.format(new Date(ts));

  /* ------------------------------------------------------ business rules
     Mirror of backend/rules.py with the same integer arithmetic, so the static
     engine and the API agree on every price, date, weight and loyalty tier. */
  const Rules = {
    volumePct(m, units) {
      let pct = 0;
      [...(m.volume_tiers || [])].sort((a, b) => a.min_units - b.min_units).forEach((t) => { if (units >= t.min_units) pct = t.pct; });
      return pct;
    },
    volumePrice: (price, pct) => Math.floor((price * (100 - pct) + 50) / 100),
    deposit: (m, total) => Math.ceil((total * ((m.reserve_hold || {}).deposit_pct ?? 20)) / 100000) * 1000,
    addMonths(isoDate, n) {
      const [y, mo, d] = isoDate.split('-').map(Number);
      const m0 = mo - 1 + n;
      const yy = y + Math.floor(m0 / 12);
      const mm = ((m0 % 12) + 12) % 12 + 1;
      const last = new Date(Date.UTC(yy, mm, 0)).getUTCDate();
      return `${yy}-${String(mm).padStart(2, '0')}-${String(Math.min(d, last)).padStart(2, '0')}`;
    },
    raiseQuote(m, starterId, planId, months) {
      const prog = m.raise_program || {};
      const starter = (prog.starters || []).find((s) => s.id === starterId);
      const plan = (prog.plans || []).find((p) => p.id === planId);
      if (!starter || !plan || !(prog.timelines || []).includes(months)) return null;
      const grown = starter.weight_kg + starter.gain_kg_month * plan.gain_boost * months;
      return {
        starter, plan, monthly_fee_ngn: plan.monthly_ngn, starter_price_ngn: starter.price_ngn,
        paid_today_ngn: starter.price_ngn + plan.monthly_ngn, total_ngn: starter.price_ngn + plan.monthly_ngn * months,
        start_weight_kg: starter.weight_kg, projected_weight_kg: round1(Math.min(starter.mature_kg, grown)),
      };
    },
    weightClassFor(m, kg) {
      const classes = [...((m.sports || {}).weight_classes || [])].sort((a, b) => a.min_kg - b.min_kg);
      let found = null;
      classes.forEach((c) => { if (kg >= c.min_kg) found = c; });
      if (found && found === classes[classes.length - 1] && kg > found.max_kg) return null;
      return found;
    },
    hospitalityQuote(m, rams, handlers, nights, services) {
      const lines = [];
      ((m.sports || {}).hospitality_services || []).forEach((svc) => {
        if (!services.includes(svc.id)) return;
        const qty = svc.unit === 'handler' ? handlers : rams;
        if (qty <= 0) return;
        lines.push({ service: svc.id, label: svc.label, unit: svc.unit, qty, nights, unit_price_ngn: svc.price_ngn, line_total_ngn: svc.price_ngn * qty * nights });
      });
      return { lines, est_total_ngn: lines.reduce((s, l) => s + l.line_total_ngn, 0) };
    },
    phoneKey(phone) { const digits = String(phone || '').replace(/\D/g, ''); return digits.length >= 7 ? digits.slice(-10) : ''; },
    customerKey(name, phone, email) {
      const k = Rules.phoneKey(phone);
      if (k) return 'p:' + k;
      if (String(email || '').trim()) return 'e:' + String(email).trim().toLowerCase();
      return 'n:' + String(name || '').toLowerCase().split(/\s+/).filter(Boolean).join(' ');
    },
    loyaltyTier(m, spend) {
      const tiers = [...(m.loyalty_tiers || [])].sort((a, b) => b.min_ngn - a.min_ngn);
      return tiers.find((t) => spend >= t.min_ngn) || { id: 'new', label: 'New', min_ngn: 0 };
    },
    /* Collections must be in ascending id order: the first record seen decides name and email. */
    aggregateCrm(m, d) {
      const people = new Map();
      const touch = (name, phone, email, amount, when, source, { counted = true, account = false, raiseSub = false } = {}) => {
        const key = Rules.customerKey(name, phone, email);
        let c = people.get(key);
        if (!c) {
          c = { key, name: String(name || '').trim(), phone: String(phone || '').trim(), email: String(email || '').trim(), total_spend_ngn: 0, orders_count: 0, last_activity: when, has_account: false, raise_subscriber: false, sources: [] };
          people.set(key, c);
        }
        if (!c.email && String(email || '').trim()) c.email = String(email).trim();
        if (!c.phone && String(phone || '').trim()) c.phone = String(phone).trim();
        c.total_spend_ngn += Number(amount) || 0;
        if (counted) c.orders_count += 1;
        if (when && when > c.last_activity) c.last_activity = when;
        c.has_account = c.has_account || !!account;
        c.raise_subscriber = c.raise_subscriber || !!raiseSub;
        if (source && !c.sources.includes(source)) c.sources.push(source);
        return c;
      };
      (d.crm_customers || []).forEach((r) => {
        const c = touch(r.name, r.phone, r.email, r.lifetime_spend_ngn, r.last_activity, 'Customer file', { counted: false, account: r.has_account });
        c.orders_count += r.orders_hist;
      });
      (d.orders || []).forEach((o) => {
        if (o.status !== 'Cancelled') touch(o.customer_name, o.customer_phone, '', o.total_ngn, o.created_at, o.order_type === 'hold' ? 'Reserve & Hold' : o.item_type === 'agro' ? 'Agro-Store' : 'Livestock order');
      });
      (d.group_buys || []).forEach((g) => {
        if (g.organiser_name) touch(g.organiser_name, g.organiser_phone, g.organiser_email, g.organiser_share_ngn || g.per_person_ngn, g.created_at, 'Share-a-Ram');
        // People who joined an open split from a shared link are customers too.
        (g.participants || []).forEach((p) => { if (p.joined && p.phone) touch(p.name, p.phone, '', p.amount_ngn || 0, p.joined_at || g.created_at, 'Share-a-Ram'); });
      });
      (d.raise_plans || []).forEach((p) => touch(p.customer_name, p.phone, p.email, p.paid_today_ngn, p.created_at, 'Buy & Raise', { raiseSub: p.status !== 'Completed' }));
      (d.sport_bookings || []).forEach((b) => touch(b.name, b.phone, '', b.amount_ngn, b.created_at, 'Sports & Arena'));
      (d.hospitality || []).forEach((h) => touch(h.contact_name, h.phone, h.email, h.est_total_ngn, h.created_at, 'Arena hospitality'));
      (d.ai_bookings || []).forEach((b) => touch(b.breeder_name, b.phone, '', 0, b.created_at, 'Genetics & AI', { counted: false }));
      (d.challenges || []).forEach((c) => touch(c.challenger_owner, c.phone, '', 0, c.created_at, 'Arena challenge', { counted: false }));
      const rows = [...people.values()];
      rows.forEach((c) => { const t = Rules.loyaltyTier(m, c.total_spend_ngn); c.tier = t.id; c.tier_label = t.label; });
      return rows.sort((a, b) => (b.total_spend_ngn - a.total_spend_ngn) || (a.last_activity < b.last_activity ? 1 : a.last_activity > b.last_activity ? -1 : 0) || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
    },
    crmSummary: (rows) => ({
      total: rows.length,
      vip_gold: rows.filter((c) => c.tier === 'vip_gold').length,
      loyal_silver: rows.filter((c) => c.tier === 'loyal_silver').length,
      new: rows.filter((c) => c.tier === 'new').length,
      with_account: rows.filter((c) => c.has_account).length,
      raise_subscribers: rows.filter((c) => c.raise_subscriber).length,
      lifetime_value_ngn: rows.reduce((s, c) => s + c.total_spend_ngn, 0),
    }),
    /* Everyone pays the price rounded down; the organiser's share absorbs the remainder. */
    splitShares: (total, shares) => { const per = Math.floor(total / shares); return { per, organiser: total - per * (shares - 1) }; },
    /* Custom Share-a-Ram (backend/rules.py has the same rules and messages). Shares are whole naira. */
    groupRules: (m) => { const g = m.group_buy || {}; return { lo: g.min_shares ?? 2, hi: g.max_shares ?? 10, minPct: g.min_share_pct ?? 10, openHours: g.open_hours ?? 48 }; },
    minShareNgn: (total, pct) => Math.ceil(total * pct / 100),
    shareMeatKg: (meatTotal, amount, total) => round1(meatTotal * amount / total),
    customSplitProblem(total, amounts, open, minPct, maxPeople) {
      const floor = Rules.minShareNgn(total, minPct);
      const low = amounts.findIndex((a) => !(a >= floor));
      if (low >= 0) return `Person ${low + 1}: each share must be at least ${minPct}% of the price.`;
      if (open && open < floor) return `The part left open must be at least ${minPct}% of the price, or nothing.`;
      if (amounts.reduce((s, a) => s + a, 0) + open !== total) return 'The shares must add up to 100% of the price.';
      if (!open && amounts.length < 2) return 'A split needs at least 2 people, or leave part of it open for others to join.';
      if (amounts.length + (open ? 1 : 0) > maxPeople) return `A split has at most ${maxPeople} people.`;
      return null;
    },
    openLeftNgn: (gb) => (gb.open_ngn || 0) - (gb.participants || []).filter((p) => p.joined).reduce((s, p) => s + (p.amount_ngn || 0), 0),
    shareAmountNgn(gb, share) {
      const person = gb.participants[share - 1];
      if (person && person.amount_ngn) return person.amount_ngn;
      return share === 1 && gb.organiser_share_ngn ? gb.organiser_share_ngn : gb.per_person_ngn;
    },
    joinProblem(left, amount, minNgn, people, maxPeople) {
      if (left <= 0) return 'This split is already full.';
      if (people >= maxPeople) return `This split already has ${maxPeople} people.`;
      if (amount > left) return 'That is more than is still open.';
      if (amount < Math.min(minNgn, left)) return 'That share is below the minimum.';
      const rest = left - amount;
      if (rest > 0 && rest < minNgn) return 'Take all that is left, or leave at least the minimum for someone else.';
      if (rest && people + 1 >= maxPeople) return 'You are the last place in this split, so take all that is left.';
      return null;
    },
    campaignRecipients(rows, audience, channel) {
      let list = rows;
      if (audience === 'vip_gold') list = list.filter((c) => c.tier === 'vip_gold');
      else if (audience === 'raise_subscribers') list = list.filter((c) => c.raise_subscriber);
      const field = channel === 'Email' ? 'email' : 'phone';
      return list.filter((c) => c[field]);
    },
  };
  const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
  const byIdAsc = (rows) => [...(rows || [])].sort((a, b) => a.id - b.id);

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
    agroTier: 'retail',
    calc: { productId: 'AGR-001', qty: 12 },
    feedFilter: 'all',
    groupBuy: { animalId: null, shares: 4, step: 1, mode: 'equal', open: false, rows: [] },
    sportsTab: 'booking',
    sports: { eventId: null, classId: 'light', mode: 'entry', seats: 2, tier: 'standard' },
    role: localStorage.getItem('suprema.role') || 'owner',
    cmdTab: 'ops',
    inboxFilter: 'unreviewed',
    crm: { tier: 'all', q: '' },
    lookupQ: '',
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
  // Photos or 360° animal pictures across the site (header switch); Data Saver and reduced motion start on photos.
  state.mediaView = (() => {
    try { const v = localStorage.getItem('suprema.mediaView'); if (v === 'photo' || v === '360') return v; } catch (e) { /* storage blocked */ }
    return navigator.connection?.saveData || matchMedia('(prefers-reduced-motion: reduce)').matches ? 'photo' : '360';
  })();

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
  /* A total that always equals the sum of its displayed parts: each part is rounded to the
     display currency's smallest unit first (kobo-free naira, pence, cents), then added. */
  function fmtSum(parts, cur = state.currency) {
    if (cur === 'NGN') return '₦' + NUM.NGN.format(parts.reduce((s, p) => s + Math.round(Number(p) || 0), 0));
    const cents = parts.reduce((s, p) => s + Math.round((Number(p) || 0) / rates()[cur] * 100), 0);
    return NUM[cur].format(cents / 100);
  }
  const moneySum = (parts, cls = '') => `<span class="num ${cls}" data-ngn-sum="${parts.map((p) => Number(p) || 0).join(',')}">${fmtSum(parts)}</span>`;
  const ngnRef = (ngn) => `<span class="ngn-ref" data-ngn-ref="${Number(ngn) || 0}"${state.currency === 'NGN' ? ' hidden' : ''}>≈ ₦${NUM.NGN.format(Math.round(ngn))}</span>`;
  function refreshPrices(root = document) {
    $$('[data-ngn]', root).forEach((el) => { el.textContent = fmt(el.dataset.ngn); });
    $$('[data-ngn-sum]', root).forEach((el) => { el.textContent = fmtSum(el.dataset.ngnSum.split(',')); });
    $$('[data-pct-label]', root).forEach((el) => { el.textContent = el.dataset.pctLabel.replace('{amt}', fmt(el.dataset.amt)); });
    $$('[data-ngn-ref]', root).forEach((el) => { el.hidden = state.currency === 'NGN'; });
    $$('option[data-fee]', root).forEach((el) => { el.textContent = zoneLabel(el.dataset.name, Number(el.dataset.fee)); });
  }

  /* ================================================================ DATA */
  const API_PATHS = {
    orders: 'orders', group_buys: 'group-buys', ai_bookings: 'ai-bookings', wholesale: 'wholesale',
    raise_plans: 'raise-plans', sport_bookings: 'sport-bookings', challenges: 'challenges', hospitality: 'hospitality',
  };
  /* Collections every snapshot carries (live dashboard payload and static engine alike). */
  const COLLECTIONS = ['orders', 'group_buys', 'ai_bookings', 'wholesale', 'stock_movements', 'raise_plans', 'sport_bookings', 'challenges', 'hospitality', 'reports', 'crm_customers', 'crm_campaigns'];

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
          if (parsed && Array.isArray(parsed.animals) && parsed.seq && COLLECTIONS.every((k) => Array.isArray(parsed[k]))) { this.db = parsed; return; }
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
      this.db = { meta: d.meta, animals: d.animals, agro_products: d.agro_products, studs: d.studs, maternity: d.maternity, staff_roles: d.staff_roles, seq: {} };
      COLLECTIONS.forEach((k) => { this.db[k] = d[k] || []; this.db.seq[k] = maxId(this.db[k]); });
      this.save();
    },
    crm() {
      const d = this.db;
      const rows = Rules.aggregateCrm(d.meta, {
        crm_customers: byIdAsc(d.crm_customers), orders: byIdAsc(d.orders), group_buys: byIdAsc(d.group_buys), raise_plans: byIdAsc(d.raise_plans),
        sport_bookings: byIdAsc(d.sport_bookings), hospitality: byIdAsc(d.hospitality), ai_bookings: byIdAsc(d.ai_bookings), challenges: byIdAsc(d.challenges),
      });
      return { customers: rows, campaigns: [...d.crm_campaigns].sort(byNewest), summary: Rules.crmSummary(rows) };
    },
    snapshot() {
      const d = this.db;
      const names = Object.fromEntries(d.agro_products.map((p) => [p.id, p.name]));
      const out = { meta: d.meta, animals: d.animals, agro_products: d.agro_products, studs: d.studs, maternity: d.maternity, staff_roles: d.staff_roles };
      COLLECTIONS.forEach((k) => { out[k] = [...d[k]].sort(byNewest); });
      out.stock_movements = out.stock_movements.slice(0, 30).map((m) => ({ ...m, product_name: names[m.product_id] }));
      out.crm = this.crm();
      out.metrics = this.metrics();
      return clone(out);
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
        holds_active: d.orders.filter((o) => o.order_type === 'hold' && o.status !== 'Completed').length,
        group_buys_count: d.group_buys.length,
        ai_bookings_count: d.ai_bookings.length,
        wholesale_count: d.wholesale.length,
        raise_plans_count: d.raise_plans.length,
        raise_active: d.raise_plans.filter((p) => p.status !== 'Completed').length,
        sport_bookings_count: d.sport_bookings.length,
        challenges_count: d.challenges.length,
        hospitality_count: d.hospitality.length,
        reports_unreviewed: d.reports.filter((r) => !r.reviewed).length,
        animals_available: count('Available'),
        animals_reserved: count('Reserved'),
        salt_lick_margin_pct: salt ? Math.round((salt.price_ngn - salt.unit_cost_ngn) / salt.price_ngn * 100) : 0,
        agro_stock_value_ngn: d.agro_products.reduce((s, p) => s + p.stock * p.price_ngn, 0),
      };
    },
    stamp(kind, row) {
      const ts = isoNow();
      const rec = { id: ++this.db.seq[kind], ...row, created_at: ts, updated_at: ts };
      this.db[kind].push(rec);
      return rec;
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
      const today = lagosToday();
      if (!p.delivery_date || p.delivery_date < today) throw new AppError('Delivery date cannot be in the past.', 422);
      const orderType = p.order_type === 'hold' ? 'hold' : 'standard';
      if (orderType === 'hold') {
        const rh = meta.reserve_hold || {};
        if (p.item_type !== 'animal') throw new AppError('Reserve & Hold is for animals only.', 422);
        const days = daysBetween(today, p.delivery_date);
        if (!(days >= (rh.min_days ?? 1) && days <= (rh.max_days ?? 50))) throw new AppError(`Choose a slaughter / pickup deadline between ${rh.min_days ?? 1} and ${rh.max_days ?? 50} days from today.`, 422);
      }
      if (!meta.delivery_slots.includes(p.delivery_slot)) throw new AppError('Please choose one of the listed delivery windows.', 422);
      const zone = this.zone(p.delivery_zone);
      const address = (p.customer_address || '').trim();
      if (zone.id !== 'collect' && address.length < 5) throw new AppError('Please enter a Lagos delivery address.', 422);
      let quantity, unit, list, name, fulfillment = null, processing = 0, discount = 0, animal = null, product = null;
      if (p.item_type === 'animal') {
        if ((p.quantity ?? 1) !== 1) throw new AppError('Each animal is unique: quantity must be 1.', 422);
        animal = d.animals.find((a) => a.id === p.item_id);
        if (!animal) throw new AppError(`Animal ${p.item_id} not found.`, 404);
        if (animal.status !== 'Available') throw new AppError(`${animal.id} ${animal.name} has just been reserved. Please choose another animal.`, 409);
        quantity = 1; unit = animal.price_ngn; list = unit; name = animal.name;
        fulfillment = p.fulfillment || 'live';
        if (fulfillment === 'processed') processing = meta.processing_fee_ngn;
      } else {
        product = d.agro_products.find((x) => x.id === p.item_id);
        if (!product) throw new AppError(`Product ${p.item_id} not found.`, 404);
        quantity = parseInt(p.quantity, 10);
        if (!(quantity >= 1 && quantity <= 500)) throw new AppError('Quantity must be between 1 and 500.', 422);
        if (product.stock < quantity) throw new AppError(`Only ${product.stock} × ${product.name} left in stock.`, 409);
        discount = Rules.volumePct(meta, quantity);
        list = product.price_ngn; unit = Rules.volumePrice(list, discount); name = product.name;
      }
      const total = unit * quantity + processing + zone.fee_ngn;
      const id = ++d.seq.orders;
      const ts = isoNow();
      const order = {
        id, ref: `ORD-${1000 + id}`, item_type: p.item_type, item_id: p.item_id, item_name: name, quantity, unit_price_ngn: unit,
        fulfillment, processing_fee_ngn: processing, delivery_zone: zone.id, delivery_zone_name: zone.name, delivery_fee_ngn: zone.fee_ngn,
        delivery_date: p.delivery_date, delivery_slot: p.delivery_slot, customer_name: p.customer_name.trim(), customer_phone: p.customer_phone.trim(),
        customer_address: address || (zone.id === 'collect' ? 'Collect at front desk' : ''), notes: (p.notes || '').trim(),
        channel: p.channel || 'Storefront', total_ngn: total, status: 'Pending', order_type: orderType,
        deposit_ngn: orderType === 'hold' ? Rules.deposit(meta, total) : 0, discount_pct: discount, list_unit_price_ngn: list, created_at: ts, updated_at: ts,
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
      const label = { orders: 'order', group_buys: 'group_buy', ai_bookings: 'booking', wholesale: 'inquiry', raise_plans: 'raise_plan', sport_bookings: 'booking', challenges: 'challenge', hospitality: 'booking' }[kind];
      return this.commit({ [label]: rec });
    },
    createGroupBuy(p) {
      const d = this.db;
      const lim = Rules.groupRules(d.meta);
      // The same request shapes the API accepts (GroupBuyIn / ParticipantIn in backend/main.py).
      if (![undefined, 'equal', 'custom'].includes(p.split_mode)) throw new AppError('Please check: split_mode must be equal or custom', 422);
      if (p.open_ngn !== undefined && !(Number.isSafeInteger(p.open_ngn) && p.open_ngn >= 0)) throw new AppError('Please check: open_ngn must be a whole number of naira', 422);
      (p.participants || []).forEach((x, i) => {
        if (![undefined, 'delivery', 'pickup'].includes(x.fulfilment)) throw new AppError(`Please check: participant ${i + 1} fulfilment must be delivery or pickup`, 422);
        if (x.amount_ngn != null && !(Number.isSafeInteger(x.amount_ngn) && x.amount_ngn >= 1)) throw new AppError(`Please check: participant ${i + 1} amount_ngn must be a whole number of naira`, 422);
      });
      const custom = p.split_mode === 'custom';
      const open = custom ? (p.open_ngn || 0) : 0;
      if (!Number.isInteger(p.shares) || p.shares < 1 || p.shares > lim.hi) throw new AppError(`Please check: Shares should be between ${lim.lo} and ${lim.hi}`, 422);
      if (!Array.isArray(p.participants) || p.participants.length !== p.shares) throw new AppError(`Please add exactly ${p.shares} participants.`, 422);
      if (!custom && p.shares < lim.lo) throw new AppError(`Please check: Shares should be between ${lim.lo} and ${lim.hi}`, 422);
      if (!custom && Number(p.open_ngn)) throw new AppError('Only a custom split can leave part of the animal open.', 422);
      p.participants.forEach((x, i) => {
        if ((x.name || '').trim().length < 2) throw new AppError(`Participant ${i + 1}: please enter a name.`, 422);
      });
      p.participants.forEach((x, i) => checkHandover(d.meta, `Participant ${i + 1}`, x.fulfilment, x.address, x.lga));
      const org = p.organiser || null;
      if (org) {
        validatePerson(org.name, org.phone);
        if (String(org.email || '').trim() && !EMAIL_RE.test(org.email.trim())) throw new AppError('Please check: Lead organiser email enter a valid email address', 422);
      }
      const animal = d.animals.find((a) => a.id === p.animal_id);
      if (!animal) throw new AppError(`Animal ${p.animal_id} not found.`, 404);
      if (animal.status !== 'Available') throw new AppError(`${animal.id} ${animal.name} is no longer available for a split.`, 409);
      const dressing = d.meta.dressing_pct[animal.category] ?? 0.48;
      const price = animal.price_ngn;
      const meatTotal = round1(animal.weight_kg * dressing);
      let amounts; let meats; let per; let organiserShare; let meatShare;
      if (custom) {
        amounts = p.participants.map((x) => Number(x.amount_ngn) || 0);
        const problem = Rules.customSplitProblem(price, amounts, open, lim.minPct, lim.hi);
        if (problem) throw new AppError(problem, 422);
        [per, organiserShare, meatShare] = [0, amounts[0], 0];
        meats = amounts.map((a) => Rules.shareMeatKg(meatTotal, a, price));
      } else {
        const split = Rules.splitShares(price, p.shares);
        [per, organiserShare, meatShare] = [split.per, split.organiser, round1(animal.weight_kg * dressing / p.shares)];
        amounts = p.participants.map((_, i) => (i === 0 ? organiserShare : per));
        meats = amounts.map(() => meatShare);
      }
      let code;
      do { code = 'SUP-' + Array.from({ length: 4 }, () => 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 31)]).join(''); }
      while (d.group_buys.some((g) => g.code === code));
      const gb = this.stamp('group_buys', {
        code, animal_id: animal.id, animal_name: animal.name, shares: p.shares, total_ngn: price,
        per_person_ngn: per, organiser_share_ngn: organiserShare, meat_share_kg: meatShare, meat_total_kg: meatTotal,
        split_mode: custom ? 'custom' : 'equal', open_ngn: open, open_until: open ? isoAt(Date.now() + lim.openHours * 3600000) : '',
        participants: p.participants.map((x, i) => {
          const delivery = (x.fulfilment || 'delivery') === 'delivery';
          return { name: x.name.trim(), fulfilment: delivery ? 'delivery' : 'pickup', address: delivery ? (x.address || '').trim() : '', lga: delivery ? (x.lga || '').trim() : '',
            remark: (x.remark ?? x.gift_note ?? '').trim(), amount_ngn: amounts[i], meat_kg: meats[i] };
        }),
        status: 'Pending', organiser_name: org ? org.name.trim() : p.participants[0].name.trim(), organiser_phone: org ? org.phone.trim() : '',
        organiser_email: org ? (org.email || '').trim() : '',
      });
      if (org && org.save_account) this.upsertAccount(gb.organiser_name, gb.organiser_phone, gb.organiser_email, gb.created_at);
      animal.status = 'Reserved'; animal.reserved_by = code;
      return this.commit({ group_buy: gb, share_url: siteLink(`split/${code}`), account_saved: !!(org && org.save_account) });
    },
    payGroupShare(code, share, method) {
      const gb = this.db.group_buys.find((g) => g.code.toLowerCase() === String(code).toLowerCase());
      if (!gb) throw new AppError(`Split ${code} not found.`, 404);
      const pay = sharePayment(gb, gb.participants[share - 1], share, method);
      Object.assign(gb.participants[share - 1], pay.fields);
      gb.updated_at = pay.fields.paid_at;
      return this.commit({ group_buy: gb, payment: pay.payment });
    },
    joinGroupBuy(code, p) {
      const gb = this.db.group_buys.find((g) => g.code.toLowerCase() === String(code).toLowerCase());
      if (!gb) throw new AppError(`Split ${code} not found.`, 404);
      const person = joinedPerson(this.db.meta, gb, p);
      gb.participants.push(person);
      gb.shares = gb.participants.length;
      gb.updated_at = person.joined_at;
      return this.commit({ group_buy: gb, share: gb.shares });
    },
    // Joining a split from a shared link this browser never stored: the place is kept on this phone.
    joinLinkSplit(split, p) {
      const person = joinedPerson(this.db.meta, split, p);
      const book = (this.db.link_joins ||= {});
      (book[split.code] ||= []).push(person);
      this.save();
      return clone({ share: split.participants.length + 1 });
    },
    // A split opened from a shared link that this browser never stored: payments are kept on this phone.
    payLinkShare(split, share, method) {
      const book = (this.db.link_payments ||= {});
      const mine = (book[split.code] ||= {});
      const pay = sharePayment(split, { ...split.participants[share - 1], ...(mine[share] || {}) }, share, method);
      mine[share] = pay.fields;
      this.save();
      return clone({ payment: pay.payment });
    },
    upsertAccount(name, phone, email, ts) {
      const key = Rules.phoneKey(phone);
      const existing = key && byIdAsc(this.db.crm_customers).find((c) => Rules.phoneKey(c.phone) === key);
      if (existing) {
        existing.has_account = true;
        if (email) existing.email = email;
        existing.last_activity = ts; existing.updated_at = ts;
        return;
      }
      this.stamp('crm_customers', { name, email, phone, source: 'Share-a-Ram account', lifetime_spend_ngn: 0, orders_hist: 0, has_account: true, last_activity: ts });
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
      const whAddress = (p.delivery_address || '').trim();
      if (zone.id !== 'collect' && whAddress.length < 5) throw new AppError("Please enter the farm's delivery address.", 422);
      if (!p.lines || !p.lines.length) throw new AppError('Choose at least one product (10+ units).', 422);
      if (!(d.meta.wholesale_frequencies || ['Monthly']).includes(p.frequency || 'Monthly')) throw new AppError('Choose how often we should deliver.', 422);
      const lines = p.lines.map((l) => {
        const product = d.agro_products.find((x) => x.id === l.product_id);
        if (!product) throw new AppError(`Product ${l.product_id} not found.`, 404);
        if (!(l.units >= 10)) throw new AppError(`${product.name}: wholesale starts at 10 units.`, 422);
        if (l.units > 10000) throw new AppError(`${product.name}: maximum 10,000 units per delivery.`, 422);
        const unit = Rules.volumePrice(product.price_ngn, Rules.volumePct(d.meta, l.units));
        return { product_id: product.id, name: product.name, units: l.units, unit_price_ngn: unit, line_total_ngn: unit * l.units };
      });
      const ts = isoNow();
      const id = ++d.seq.wholesale;
      const items = lines.reduce((s, l) => s + l.line_total_ngn, 0);
      const inquiry = {
        id, ref: `WHL-${3106 + id}`, business_name: p.business_name.trim(), contact_name: p.contact_name.trim(), phone: p.phone.trim(),
        email: (p.email || '').trim(), delivery_zone: zone.id, delivery_address: zone.id === 'collect' ? '' : whAddress, frequency: p.frequency || 'Monthly', lines,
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
      if (!Number.isInteger(delta) || delta === 0 || delta < -1000 || delta > 1000) throw new AppError('Please check: Stock change must be a whole number between -1000 and 1000, not zero', 422);
      const product = d.agro_products.find((p) => p.id === id);
      if (!product) throw new AppError(`Product ${id} not found.`, 404);
      if (product.stock + delta < 0) throw new AppError(`Cannot remove ${Math.abs(delta)}: only ${product.stock} × ${product.name} in stock.`, 409);
      product.stock += delta;
      const movement = { id: ++d.seq.stock_movements, product_id: id, delta, reason: reason || (delta < 0 ? 'Front desk sale' : 'Restock received'), stock_after: product.stock, created_at: isoNow(), product_name: product.name };
      d.stock_movements.push(movement);
      return this.commit({ product, movement });
    },
    createRaisePlan(p) {
      const d = this.db;
      validatePerson(p.customer_name, p.phone);
      if (String(p.email || '').trim() && !EMAIL_RE.test(String(p.email).trim())) throw new AppError('Please check: Email enter a valid email address', 422);
      const months = Number(p.months);
      const q = Rules.raiseQuote(d.meta, p.starter_id, p.plan_id, months);
      if (!q) throw new AppError('Choose a starter animal, a 6, 12, 18 or 24-month timeline and a care plan.', 422);
      const plan = this.stamp('raise_plans', {
        starter_id: q.starter.id, starter_name: q.starter.name, months, plan_id: q.plan.id, plan_name: q.plan.name, monthly_fee_ngn: q.monthly_fee_ngn,
        starter_price_ngn: q.starter_price_ngn, paid_today_ngn: q.paid_today_ngn, total_ngn: q.total_ngn, start_weight_kg: q.start_weight_kg,
        projected_weight_kg: q.projected_weight_kg, target_date: Rules.addMonths(lagosToday(), months), customer_name: p.customer_name.trim(),
        phone: p.phone.trim(), email: (p.email || '').trim(), notes: (p.notes || '').trim(), channel: p.channel === 'Reception Kiosk' ? 'Reception Kiosk' : 'Storefront', status: 'Pending',
      });
      plan.ref = `RSP-${5000 + plan.id}`;
      return this.commit({ raise_plan: plan });
    },
    createSportBooking(p) {
      const d = this.db, sports = d.meta.sports, today = lagosToday();
      validatePerson(p.name, p.phone);
      const type = p.booking_type;
      if (!['entry', 'spectator', 'gym'].includes(type)) throw new AppError('Choose a booking type.', 422);
      const pkgSvcs = p.package_services ?? [];
      const pkgNights = p.package_nights ?? 0;
      const pkgHandlers = p.package_handlers ?? 0;
      if (!Array.isArray(pkgSvcs) || pkgSvcs.length > 10) throw new AppError('Please check: Package services should be a list of at most 10.', 422);
      if (!Number.isInteger(pkgNights) || pkgNights < 0 || pkgNights > 14) throw new AppError('Please check: Nights should be between 0 and 14.', 422);
      if (!Number.isInteger(pkgHandlers) || pkgHandlers < 0 || pkgHandlers > 10) throw new AppError('Please check: Handlers should be between 0 and 10.', 422);
      const kgIn = Number(p.ram_weight_kg ?? 0);
      if (!Number.isFinite(kgIn) || kgIn < 0 || kgIn > 200) throw new AppError('Please check: Ram weight should be between 0 and 200 kg', 422);
      const row = { booking_type: type, event_id: '', event_name: '', event_date: null, weight_class: '', ram_name: (p.ram_name || '').trim(), ram_weight_kg: Number(p.ram_weight_kg) || 0,
        name: p.name.trim(), phone: p.phone.trim(), seats: 0, seat_tier: '', session_type: '', session_date: null, session_slot: '', amount_ngn: 0, notes: (p.notes || '').trim(), status: 'Pending',
        package: {}, package_ngn: 0 };
      if (type === 'entry' || type === 'spectator') {
        const event = sports.events.find((e) => e.id === p.event_id);
        if (!event) throw new AppError('Please choose one of the listed arena events.', 422);
        if (event.date < today) throw new AppError(`${event.name} has already taken place.`, 422);
        Object.assign(row, { event_id: event.id, event_name: event.name, event_date: event.date });
        if (type === 'entry') {
          if (row.ram_name.length < 2) throw new AppError("Please enter your ram's name.", 422);
          const cls = Rules.weightClassFor(d.meta, row.ram_weight_kg);
          if (!cls) throw new AppError("Arena fights start at 45kg. Enter your ram's weighed-in weight (45kg or more).", 422);
          const cap = event.classes[cls.id];
          const taken = cap.taken + d.sport_bookings.filter((b) => b.booking_type === 'entry' && b.event_id === event.id && b.weight_class === cls.id).length;
          if (taken >= cap.capacity) throw new AppError(`${cls.label} (${cls.range}) is full for ${event.name}. Try another event date.`, 409);
          Object.assign(row, { weight_class: cls.id, amount_ngn: event.entry_fee_ngn });
          const svcIds = pkgSvcs;
          if (svcIds.length) {
            if (svcIds.some((x) => !sports.hospitality_services.some((h) => h.id === x))) throw new AppError('Please choose package services from the list.', 422);
            const nights = pkgNights;
            if (nights < 1) throw new AppError('Choose at least 1 night for the fight-week package.', 422);
            const lodging = svcIds.includes('lodging');
            const handlers = lodging ? pkgHandlers : 0;
            if (lodging && handlers < 1) throw new AppError('Handler accommodation needs at least 1 handler.', 422);
            const q = Rules.hospitalityQuote(d.meta, 1, handlers, nights, svcIds);
            Object.assign(row, { package: { services: q.lines.map((l) => l.service), nights, handlers, lines: q.lines }, package_ngn: q.est_total_ngn, amount_ngn: event.entry_fee_ngn + q.est_total_ngn });
          }
        } else {
          const tier = sports.seat_tiers.find((t) => t.id === p.seat_tier);
          if (!tier) throw new AppError('Please choose a seat type.', 422);
          const seats = parseInt(p.seats, 10) || 0;
          if (seats < 1) throw new AppError('Please choose at least 1 seat.', 422);
          if (seats > 20) throw new AppError('Please check: Seats should be at most 20.', 422);
          const cap = event.seats[tier.id];
          const sold = cap.sold + d.sport_bookings.filter((b) => b.booking_type === 'spectator' && b.event_id === event.id && b.seat_tier === tier.id).reduce((s, b) => s + b.seats, 0);
          if (sold + seats > cap.capacity) throw new AppError(`Only ${Math.max(0, cap.capacity - sold)} ${tier.label.toLowerCase()} seats left for ${event.name}.`, 409);
          Object.assign(row, { ram_name: '', ram_weight_kg: 0, seats, seat_tier: tier.id, amount_ngn: tier.price_ngn * seats });
        }
      } else {
        const session = sports.gym_sessions.find((s) => s.id === p.session_type);
        if (!session) throw new AppError('Please choose a gym session type.', 422);
        if (row.ram_name.length < 2) throw new AppError("Please enter your ram's name.", 422);
        if (!p.session_date || p.session_date < today) throw new AppError('Session date cannot be in the past.', 422);
        if (!sports.gym_slots.includes(p.session_slot)) throw new AppError('Please choose one of the listed gym times.', 422);
        Object.assign(row, { session_type: session.id, session_date: p.session_date, session_slot: p.session_slot, amount_ngn: session.price_ngn });
      }
      const booking = this.stamp('sport_bookings', row);
      booking.ref = `SPT-${6000 + booking.id}`;
      return this.commit({ booking });
    },
    createChallenge(p) {
      const d = this.db, today = lagosToday();
      validatePerson(p.challenger_owner, p.phone);
      if ((p.challenger_ram || '').trim().length < 2) throw new AppError("Please enter your ram's name.", 422);
      const kg = Number(p.challenger_weight_kg);
      if (!(kg >= 30 && kg <= 200)) throw new AppError("Please check: Your ram's weight should be between 30 and 200 kg", 422);
      if (!p.proposed_date || p.proposed_date < addDays(today, 1) || p.proposed_date > addDays(today, 180)) throw new AppError('Propose a fight date between tomorrow and 6 months from now.', 422);
      const contender = d.meta.sports.contenders.find((c) => c.id === p.contender_id);
      if (!contender) throw new AppError(`Contender ${p.contender_id} not found.`, 404);
      const theirs = d.meta.sports.weight_classes.find((c) => c.id === contender.class);
      const mine = Rules.weightClassFor(d.meta, kg);
      if (!mine || mine.id !== theirs.id) throw new AppError(`${contender.name} fights at ${theirs.label} (${theirs.range}). Your ram must weigh in within that class.`, 422);
      const ch = this.stamp('challenges', {
        contender_id: contender.id, contender_name: contender.name, weight_class: theirs.id, challenger_ram: p.challenger_ram.trim(),
        challenger_owner: p.challenger_owner.trim(), challenger_weight_kg: kg, proposed_date: p.proposed_date, phone: p.phone.trim(), notes: (p.notes || '').trim(), status: 'Pending',
      });
      ch.ref = `CHL-${7000 + ch.id}`;
      return this.commit({ challenge: ch });
    },
    createHospitality(p) {
      const d = this.db, sports = d.meta.sports;
      validatePerson(p.contact_name, p.phone);
      if ((p.team_name || '').trim().length < 2) throw new AppError('Please enter the team or stable name.', 422);
      if (String(p.email || '').trim() && !EMAIL_RE.test(String(p.email).trim())) throw new AppError('Please check: Email enter a valid email address', 422);
      if (!p.arrival_date || p.arrival_date < lagosToday()) throw new AppError('Arrival date cannot be in the past.', 422);
      const nights = parseInt(p.nights, 10), rams = parseInt(p.rams, 10), handlers = parseInt(p.handlers, 10) || 0;
      if (!(nights >= 1 && nights <= 21)) throw new AppError('Please check: Nights should be between 1 and 21', 422);
      if (!(rams >= 1 && rams <= 30)) throw new AppError('Please check: Number of rams should be between 1 and 30', 422);
      if (!(handlers >= 0 && handlers <= 30)) throw new AppError('Please check: Handlers should be between 0 and 30', 422);
      if (!sports.countries.includes(p.country)) throw new AppError("Please choose the team's country.", 422);
      const known = sports.hospitality_services.map((s) => s.id);
      const services = [...new Set(p.services || [])].filter((s) => known.includes(s));
      if (!services.length) throw new AppError('Choose at least one service.', 422);
      const q = Rules.hospitalityQuote(d.meta, rams, handlers, nights, services);
      if (!q.lines.length) throw new AppError('Add at least one handler for Handler Accommodation, or choose another service.', 422);
      const b = this.stamp('hospitality', {
        team_name: p.team_name.trim(), country: p.country, contact_name: p.contact_name.trim(), phone: p.phone.trim(), email: (p.email || '').trim(),
        arrival_date: p.arrival_date, nights, rams, handlers, services, lines: q.lines, est_total_ngn: q.est_total_ngn, notes: (p.notes || '').trim(), status: 'Pending',
      });
      b.ref = `HSP-${8000 + b.id}`;
      return this.commit({ booking: b });
    },
    createReport(p) {
      const d = this.db;
      const role = (d.meta.command_roles || []).find((r) => r.id === p.role);
      if (!role || !role.reports_to.length) throw new AppError('Reports are submitted by staff roles (the Owner receives them).', 422);
      const title = (p.title || '').trim(), summary = (p.summary || '').trim();
      if (title.length < 4) throw new AppError('Please check: Title should have at least 4 characters', 422);
      if (summary.length < 10) throw new AppError('Please check: Summary should have at least 10 characters', 422);
      if (!d.meta.report_options.shifts.includes(p.shift)) throw new AppError('Please choose the shift this report covers.', 422);
      if (!d.meta.report_options.flags.includes(p.flag)) throw new AppError('Please choose a status: On track, Needs attention or Urgent.', 422);
      const r = this.stamp('reports', { role: role.id, author: role.holder, title, summary, shift: p.shift, flag: p.flag, recipients: [...role.reports_to], reviewed: false, reviewed_by: '', reviewed_at: null });
      r.ref = `RPT-${9000 + r.id}`;
      return this.commit({ report: r });
    },
    reviewReport(id, reviewed, reviewerId) {
      const d = this.db;
      const rec = d.reports.find((r) => r.id === Number(id));
      if (!rec) throw new AppError(`Report ${id} not found.`, 404);
      const reviewer = (d.meta.command_roles || []).find((r) => r.id === reviewerId);
      if (!reviewer || !reviewer.reads.includes(rec.role)) throw new AppError('Only a manager above the author can review this report.', 403);
      const ts = isoNow();
      Object.assign(rec, { reviewed: !!reviewed, reviewed_by: reviewed ? reviewer.id : '', reviewed_at: reviewed ? ts : null, updated_at: ts });
      return this.commit({ report: rec });
    },
    createCampaign(p) {
      const d = this.db;
      if (!['Email', 'WhatsApp'].includes(p.channel)) throw new AppError('Choose Email or WhatsApp.', 422);
      const audience = (d.meta.campaign_audiences || []).find((a) => a.id === p.audience);
      if (!audience) throw new AppError('Choose who receives the offer.', 422);
      const message = (p.message || '').trim(), subject = (p.subject || '').trim();
      if (message.length < 10) throw new AppError('Please check: Message should have at least 10 characters', 422);
      if (p.channel === 'Email' && subject.length < 3) throw new AppError('Please add an email subject line.', 422);
      const recipients = Rules.campaignRecipients(this.crm().customers, audience.id, p.channel);
      if (!recipients.length) throw new AppError(`No ${audience.label.toLowerCase()} have ${p.channel === 'Email' ? 'an email address' : 'a phone number'} on file.`, 409);
      const c = { id: ++d.seq.crm_campaigns, channel: p.channel, audience: audience.id, audience_label: audience.label, subject, message, offer: (p.offer || '').trim(),
        recipients_count: recipients.length, recipient_names: recipients.map((r) => r.name), created_at: isoNow() };
      c.ref = `CMP-${100 + c.id}`;
      d.crm_campaigns.push(c);
      return this.commit({ campaign: c });
    },
  };

  function checkHandover(m, who, fulfilment, address, lga) {
    if ((fulfilment || 'delivery') === 'delivery' && String(address || '').trim().length < 3) throw new AppError(`${who}: please enter a Lagos address, or choose pickup.`, 422);
    if (lga && !m.delivery_zones.some((z) => z.lga === lga)) throw new AppError(`${who}: choose a Lagos LGA from the list.`, 422);
  }

  /* One more person taking part of a split's open part (the API's join route has the same checks). */
  function joinedPerson(m, gb, p) {
    const lim = Rules.groupRules(m);
    validatePerson(p.name, p.phone);
    if (![undefined, 'delivery', 'pickup'].includes(p.fulfilment)) throw new AppError('Please check: fulfilment must be delivery or pickup', 422);
    checkHandover(m, 'Your details', p.fulfilment, p.address, p.lga);
    const left = Rules.openLeftNgn(gb);
    if (!gb.open_ngn || left <= 0) throw new AppError('This split has no open part left to join.', 409);
    if ((gb.status && gb.status !== 'Pending') || (gb.open_until && isoNow() > gb.open_until)) throw new AppError('This split has closed to new people.', 409);
    const amount = Number(p.amount_ngn);
    if (!Number.isSafeInteger(amount) || amount < 1) throw new AppError('Please check: amount_ngn must be a whole number of naira', 422);
    const problem = Rules.joinProblem(left, amount, Rules.minShareNgn(gb.total_ngn, lim.minPct), gb.participants.length, lim.hi);
    if (problem) throw new AppError(problem, gb.participants.length >= lim.hi ? 409 : 422);
    const delivery = (p.fulfilment || 'delivery') === 'delivery';
    return { name: p.name.trim(), fulfilment: delivery ? 'delivery' : 'pickup', address: delivery ? p.address.trim() : '', lga: delivery ? (p.lga || '').trim() : '', remark: '',
      amount_ngn: amount, meat_kg: Rules.shareMeatKg(gb.meat_total_kg, amount, gb.total_ngn), joined: true, joined_at: isoNow(), phone: p.phone.trim() };
  }

  function validatePerson(name, phone) {
    if ((name || '').trim().length < 2) throw new AppError('Please enter a name (at least 2 characters).', 422);
    const digits = (phone || '').replace(/\D/g, '').length;
    if (digits < 7 || digits > 15) throw new AppError('Please enter a valid phone number.', 422);
  }

  const tierPrice = (product, units) => Rules.volumePrice(product.price_ngn, Rules.volumePct(meta(), units));

  /* Expand seed_data.js into the same shapes backend/seed.py writes to SQLite. */
  // One demo payment for one share of a split. No money moves; the organiser's share covers the rounding.
  function sharePayment(gb, person, share, method) {
    if (!Number.isInteger(share) || share < 1 || share > gb.participants.length) throw new AppError(`This split has ${gb.participants.length} shares.`, 422);
    if (!['card', 'transfer', 'ussd'].includes(method)) throw new AppError('Choose a payment method.', 422);
    if (person.paid) throw new AppError(`${person.name}'s share is already paid.`, 409);
    const amount = Rules.shareAmountNgn(gb, share);
    const ts = isoNow();
    const ref = `PAY-${gb.code.slice(4)}-${share}`;
    return { fields: { paid: true, paid_at: ts, pay_ref: ref, pay_method: method, paid_ngn: amount }, payment: { ref, share, amount_ngn: amount, method, name: person.name, paid_at: ts } };
  }

  function buildFromSeed() {
    const s = clone(SEED);
    const now = Date.now();
    const today = lagosToday();
    const at = (min) => isoAt(now - min * 60000);
    const day = (n) => addDays(today, n);
    (s.meta.sports?.events || []).forEach((e) => { e.date = day(e.date_offset_days); });
    const zones = Object.fromEntries(s.meta.delivery_zones.map((z) => [z.id, z.name]));
    const strip = ({ offset_minutes, preferred_date_offset_days, delivery_offset_days, session_date_offset_days, proposed_date_offset_days, arrival_offset_days, last_activity_offset_minutes, ...rest }) => rest;
    const orders = s.orders.map((o, i) => {
      const created = at(o.offset_minutes);
      const delivery = o.delivery_offset_days !== undefined ? day(o.delivery_offset_days) : lagosDateOf(Date.parse(created) + 86400000);
      return { id: i + 1, order_type: 'standard', deposit_ngn: 0, discount_pct: 0, list_unit_price_ngn: o.unit_price_ngn, ...strip(o), delivery_zone_name: zones[o.delivery_zone], delivery_date: delivery, created_at: created, updated_at: created };
    });
    const stamp = (rows, extra = () => ({})) => rows.map((r, i) => { const ts = at(r.offset_minutes); return { id: i + 1, ...strip(r), ...extra(r, ts), created_at: ts, updated_at: ts }; });
    const ai = s.ai_bookings.map((b, i) => {
      const ts = at(b.offset_minutes);
      return { id: i + 1, ...strip(b), preferred_date: day(b.preferred_date_offset_days), created_at: ts, updated_at: ts };
    });
    const events = Object.fromEntries((s.meta.sports?.events || []).map((e) => [e.id, e]));
    const contenders = Object.fromEntries((s.meta.sports?.contenders || []).map((c) => [c.id, c]));
    const roles = Object.fromEntries((s.meta.command_roles || []).map((r) => [r.id, r]));
    const audiences = Object.fromEntries((s.meta.campaign_audiences || []).map((a) => [a.id, a.label]));
    const raise_plans = stamp(s.raise_plans || [], (p, ts) => {
      const q = Rules.raiseQuote(s.meta, p.starter_id, p.plan_id, p.months);
      return { starter_name: q.starter.name, plan_name: q.plan.name, monthly_fee_ngn: q.monthly_fee_ngn, starter_price_ngn: q.starter_price_ngn, paid_today_ngn: q.paid_today_ngn,
        total_ngn: q.total_ngn, start_weight_kg: q.start_weight_kg, projected_weight_kg: q.projected_weight_kg, target_date: Rules.addMonths(lagosDateOf(ts), p.months) };
    });
    const sport_bookings = stamp(s.sport_bookings || [], (b) => ({
      event_name: events[b.event_id]?.name || '', event_date: events[b.event_id]?.date || null,
      session_date: b.session_date_offset_days !== undefined ? day(b.session_date_offset_days) : null,
    }));
    const challenges = stamp(s.challenges || [], (c) => ({ contender_name: contenders[c.contender_id].name, weight_class: contenders[c.contender_id].class, proposed_date: day(c.proposed_date_offset_days) }));
    const hospitality = stamp(s.hospitality_bookings || [], (h) => {
      const q = Rules.hospitalityQuote(s.meta, h.rams, h.handlers, h.nights, h.services);
      return { arrival_date: day(h.arrival_offset_days), lines: q.lines, est_total_ngn: q.est_total_ngn };
    });
    const reports = stamp(s.staff_reports || [], (r, ts) => ({ author: roles[r.role].holder, reviewed_at: r.reviewed ? ts : null }));
    const crm_customers = (s.crm_customers || []).map((c, i) => { const ts = at(c.last_activity_offset_minutes); return { id: i + 1, ...strip(c), last_activity: ts, created_at: ts, updated_at: ts }; });
    const crm_campaigns = (s.crm_campaigns || []).map((c, i) => ({ id: i + 1, ...strip(c), audience_label: audiences[c.audience], recipient_names: [], created_at: at(c.offset_minutes) }));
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
    const db = {
      meta: s.meta, animals: s.animals, agro_products: s.agro_products, studs: s.studs, maternity, staff_roles: s.staff_roles,
      orders, group_buys: stamp(s.group_buys), ai_bookings: ai, wholesale: stamp(s.wholesale, () => ({ delivery_address: '' })), stock_movements,
      raise_plans, sport_bookings, challenges, hospitality, reports, crm_customers, crm_campaigns, seq: {},
    };
    COLLECTIONS.forEach((k) => { db.seq[k] = db[k].length; });
    return db;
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
    payGroupShare: (code, share, method) => Data.run('POST', `/api/group-buys/${encodeURIComponent(code)}/pay`, { share, method }, () => LocalStore.payGroupShare(code, share, method)),
    joinGroupBuy: (code, p) => Data.run('POST', `/api/group-buys/${encodeURIComponent(code)}/join`, p, () => LocalStore.joinGroupBuy(code, p)),
    createAiBooking: (p) => Data.run('POST', '/api/ai-bookings', p, () => LocalStore.createAiBooking(p)),
    createWholesale: (p) => Data.run('POST', '/api/wholesale', p, () => LocalStore.createWholesale(p)),
    advanceMaternity: (id) => Data.run('PATCH', `/api/maternity/${encodeURIComponent(id)}`, { action: 'advance' }, () => LocalStore.advanceMaternity(id)),
    adjustStock: (id, delta, reason) => Data.run('PATCH', `/api/agro-stock/${encodeURIComponent(id)}`, { delta, reason }, () => LocalStore.adjustStock(id, delta, reason)),
    createRaisePlan: (p) => Data.run('POST', '/api/raise-plans', p, () => LocalStore.createRaisePlan(p)),
    createSportBooking: (p) => Data.run('POST', '/api/sport-bookings', p, () => LocalStore.createSportBooking(p)),
    createChallenge: (p) => Data.run('POST', '/api/challenges', p, () => LocalStore.createChallenge(p)),
    createHospitality: (p) => Data.run('POST', '/api/hospitality', p, () => LocalStore.createHospitality(p)),
    createReport: (p) => Data.run('POST', '/api/reports', p, () => LocalStore.createReport(p)),
    reviewReport: (id, reviewed, reviewer) => Data.run('PATCH', `/api/reports/${id}`, { reviewed, reviewer }, () => LocalStore.reviewReport(id, reviewed, reviewer)),
    createCampaign: (p) => Data.run('POST', '/api/crm/campaign', p, () => LocalStore.createCampaign(p)),
    reset: () => Data.run('POST', '/api/reset', {}, () => { LocalStore.reset(); return { status: 'reset' }; }),
  };

  async function refreshAfterChange() {
    await Data.sync();
    state.signature = signature();
    renderData();
  }

  function signature() {
    const d = state.data;
    return JSON.stringify([d.animals, d.agro_products, d.studs, d.maternity, d.metrics, ...COLLECTIONS.map((k) => d[k])]);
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

  /* `spin` (an animal ID) marks a picture that turns in 360° when the header switch is on 360°;
     `spin:drag` also lets a single big picture be dragged round. See upgradeSpinSlots. */
  function img(src, alt, kind, label, cls = '', spin = '') {
    const [spinId, spinOpt] = String(spin || '').split(':');
    const spinAttr = spinId ? ` data-spin="${esc(spinId)}"${spinOpt === 'drag' ? ' data-spin-drag' : ''}` : '';
    if (!src) return `<div class="img-fallback ${cls}" role="img" aria-label="${esc(alt)}"${spinAttr}>${artSVG(kind, label)}</div>`;
    return `<img src="${esc(src)}" alt="${esc(alt)}" loading="lazy" decoding="async" class="${cls}" data-fallback="${kind}" data-label="${esc(label)}"${spinAttr}>`;
  }

  window.SupremaImageFallback = function (el) {
    if (!el || el.dataset.fbApplied) return;
    // Phones on mobile data drop the odd download: try the photo twice more before drawing the illustration.
    const src = el.getAttribute('src') || '';
    const tries = Number(el.dataset.retry || 0);
    if (src && !src.startsWith('data:') && tries < 2) {
      el.dataset.retry = String(tries + 1);
      setTimeout(() => {
        if (!el.isConnected || el.getAttribute('src') !== src) return; // the photo changed meanwhile (e.g. camera bay)
        const base = src.replace(/[?&]retry=\d+$/, '');
        el.setAttribute('src', `${base}${base.includes('?') ? '&' : '?'}retry=${tries + 1}`);
      }, tries ? 3000 : 1000);
      return;
    }
    el.dataset.fbApplied = '1';
    const div = document.createElement('div');
    div.dataset.broken = src.replace(/[?&]retry=\d+$/, '');
    // Keep the photo so it can come back when the connection does (or the camera switches bay).
    const photo = el.cloneNode(false);
    photo.removeAttribute('data-fb-applied'); photo.removeAttribute('data-retry'); photo.setAttribute('src', div.dataset.broken);
    div.supremaPhoto = photo;
    div.className = (el.className || '') + ' img-fallback';
    if (el.id) div.id = el.id;
    ['spin', 'spinDrag', 'spinMode'].forEach((k) => { if (k in el.dataset) div.dataset[k] = el.dataset[k]; });
    div.setAttribute('role', 'img');
    div.setAttribute('aria-label', el.alt || 'Suprema');
    const alt = el.alt || '';
    div.innerHTML = artSVG(el.dataset.fallback || 'flock', el.dataset.label || (alt.length <= 28 ? alt : 'Suprema'));
    el.replaceWith(div);
  };
  window.SupremaRestorePhoto = function (div, src) {
    if (!div || !div.supremaPhoto) return null;
    const photo = div.supremaPhoto;
    const fresh = div.dataset.broken || photo.getAttribute('src') || '';
    photo.setAttribute('src', src || `${fresh}${fresh.includes('?') ? '&' : '?'}retry=9`);
    div.replaceWith(photo);
    return photo;
  };
  window.addEventListener('online', () => document.querySelectorAll('.img-fallback[data-broken]').forEach((d) => window.SupremaRestorePhoto(d)));
  (window.__imgFailures || []).forEach(window.SupremaImageFallback);
  window.__imgFailures = [];

  /* The official crest, placed in product artwork. Coordinates use the old 40-unit emblem box, so
     every illustration keeps its layout; the crest follows any skew of the surface it sits on. */
  const CREST_SRC = 'assets/img/suprema-crest.png';
  const EMBLEM = (x, y, s) => `<image href="${CREST_SRC}" x="${x + 2 * s}" y="${y + 2 * s}" width="${36 * s}" height="${36 * s}" preserveAspectRatio="xMidYMid meet"/>`;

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

  function boxSVG(o = {}) {
    const band = o.band || '#0D2B1D', band2 = o.band2 || '#123826', top = o.top || '#FFFFFF', left = o.left || '#F1EFE7', right = o.right || '#E1DCCE';
    const icon = o.icon === 'dna'
      ? '<path d="M14 -32 C 32 -24 14 -14 32 -6 M32 -32 C 14 -24 32 -14 14 -6 M17 -27 h12 M17 -11 h12" stroke="#0D2B1D" stroke-width="2.6" fill="none" stroke-linecap="round"/>'
      : '<path d="M23 -28 v18 M14 -19 h18" stroke="#0D2B1D" stroke-width="4" stroke-linecap="round"/>';
    return `<svg viewBox="0 0 240 240" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${esc(o.aria || 'Vet Deworming and Multivitamin Pack')}">
      <ellipse cx="124" cy="214" rx="86" ry="10" fill="#000" opacity=".16"/>
      <path d="M44 70 L128 38 L204 66 L120 98 Z" fill="${top}"/>
      <path d="M44 70 L120 98 L120 206 L44 176 Z" fill="${left}"/>
      <path d="M204 66 L120 98 L120 206 L204 174 Z" fill="${right}"/>
      <path d="M44 112 L120 140 L120 166 L44 138 Z" fill="${band}"/>
      <path d="M204 108 L120 140 L120 166 L204 134 Z" fill="${band2}"/>
      <path d="M44 70 L120 98 L204 66" fill="none" stroke="#fff" stroke-opacity=".7" stroke-width="1.5"/>
      <g transform="matrix(1 .368 0 1 52 120)">
        <text x="32" y="15" text-anchor="middle" font-family="Playfair Display, Georgia, serif" font-size="10" letter-spacing="2" fill="#E4CB93">SUPREMA</text>
        <text x="32" y="25" text-anchor="middle" font-family="Plus Jakarta Sans, sans-serif" font-size="5.6" font-weight="800" letter-spacing=".8" fill="#F9F8F4">${esc(o.label || 'VET PACK · 10 HEAD')}</text>
      </g>
      <g transform="matrix(1 -.381 0 1 146 104)"><rect x="8" y="-34" width="30" height="30" rx="7" fill="#C89B3C"/>${icon}</g>
      <g transform="matrix(1 .368 0 1 56 76)">${EMBLEM(12, 2, .9, '#C89B3C')}</g>
    </svg>`;
  }

  function treadmillSVG() {
    const slats = Array.from({ length: 12 }, (_, i) => { const x = 44 + i * 14; return `<path d="M${x} 164 L${x + 28} 148" stroke="#C89B3C" stroke-opacity=".28" stroke-width="1.4"/>`; }).join('');
    return `<svg viewBox="0 0 270 230" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Suprema Custom Animal Treadmill">
      <ellipse cx="136" cy="206" rx="118" ry="9" fill="#000" opacity=".18"/>
      <path d="M30 168 L206 168 L238 150 L62 150 Z" fill="#202824"/>${slats}
      <path d="M30 168 L206 168 L206 186 L30 186 Z" fill="#0D2B1D"/>
      <path d="M206 168 L238 150 L238 168 L206 186 Z" fill="#123826"/>
      <rect x="40" y="172" width="150" height="9" rx="2" fill="#C89B3C" opacity=".85"/>
      <text x="115" y="179.6" text-anchor="middle" font-family="Plus Jakarta Sans, sans-serif" font-size="6.4" font-weight="800" letter-spacing="2" fill="#0D2B1D">SUPREMA · BUILT IN LAGOS</text>
      <g stroke="#9EA9A6" stroke-width="5" stroke-linecap="round" fill="none">
        <path d="M74 150 L74 96 M190 150 L190 96 M96 138 L96 84 M212 138 L212 84"/>
      </g>
      <g stroke="#C9D1CF" stroke-width="6" stroke-linecap="round" fill="none"><path d="M70 96 L196 96"/><path d="M92 84 L216 84" stroke="#B8C1BE"/></g>
      <path d="M224 150 L224 70" stroke="#7F8B88" stroke-width="7" stroke-linecap="round"/>
      <path d="M204 56 L246 46 L250 74 L208 84 Z" fill="#0D2B1D" stroke="#C89B3C" stroke-width="1.5"/>
      <rect x="214" y="58" width="26" height="12" rx="2" transform="rotate(-13 227 64)" fill="#7CFFB2" opacity=".85"/>
      <text x="227" y="67" text-anchor="middle" transform="rotate(-13 227 64)" font-family="ui-monospace, Consolas, monospace" font-size="7" font-weight="800" fill="#031008">4.5</text>
      <circle cx="40" cy="177" r="9" fill="#1A4A33" stroke="#C89B3C" stroke-width="1.5"/><circle cx="198" cy="177" r="9" fill="#1A4A33" stroke="#C89B3C" stroke-width="1.5"/>
      ${EMBLEM(118, 108, .95, '#C89B3C')}
    </svg>`;
  }

  function cageSVG() {
    const front = Array.from({ length: 6 }, (_, i) => { const x = 50 + i * 10.5; const y = 82 + i * 4.6; return `<path d="M${x} ${y} L${x} ${y + 92}"/>`; }).join('');
    const side = Array.from({ length: 9 }, (_, i) => { const x = 114 + i * 11.5; const y = 104 - i * 3.1; return `<path d="M${x} ${y} L${x} ${y + 92}"/>`; }).join('');
    return `<svg viewBox="0 0 240 240" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Heavy-Duty Transport and Show Cage">
      <ellipse cx="128" cy="214" rx="96" ry="10" fill="#000" opacity=".18"/>
      <path d="M40 76 L144 48 L214 74 L110 102 Z" fill="#DDE3E1"/>
      <path d="M40 76 L110 102 L110 204 L40 176 Z" fill="#AEB8B5" opacity=".35"/>
      <path d="M110 102 L214 74 L214 176 L110 204 Z" fill="#8E9A97" opacity=".3"/>
      <g stroke="#55615E" stroke-width="3" stroke-linecap="round">${front}${side}</g>
      <g fill="none" stroke="#3E4845" stroke-width="5" stroke-linejoin="round">
        <path d="M40 76 L110 102 L214 74"/><path d="M40 176 L110 204 L214 176"/><path d="M40 76 L40 176 M110 102 L110 204 M214 74 L214 176"/>
      </g>
      <path d="M40 176 L110 204 L214 176 L214 184 L110 212 L40 184 Z" fill="#2A332F"/>
      <rect x="66" y="124" width="10" height="26" rx="3" transform="skewY(20.4)" fill="#C89B3C" stroke="#7A5B1C"/>
      <g transform="matrix(1 -.27 0 1 132 128)"><rect width="66" height="24" rx="4" fill="#0D2B1D" stroke="#C89B3C"/><image href="${CREST_SRC}" x="3" y="3" width="18" height="18"/><text x="43" y="11" text-anchor="middle" font-family="Playfair Display, Georgia, serif" font-size="8" letter-spacing="1.6" fill="#E4CB93">SUPREMA</text><text x="43" y="19.5" text-anchor="middle" font-family="Plus Jakarta Sans, sans-serif" font-size="4.6" font-weight="800" letter-spacing=".6" fill="#F9F8F4">SHOW &amp; TRANSPORT</text></g>
    </svg>`;
  }

  function chainSVG() {
    const u = uid();
    const links = Array.from({ length: 13 }, (_, i) => {
      const t = i / 12; const x = 46 + t * 150; const y = 150 - Math.sin(t * Math.PI) * 58;
      return `<ellipse cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" rx="9" ry="5.2" transform="rotate(${i % 2 ? 70 : -20} ${x.toFixed(1)} ${y.toFixed(1)})" fill="none" stroke="url(#steel${u})" stroke-width="3.6"/>`;
    }).join('');
    return `<svg viewBox="0 0 240 240" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Pro Stainless Chain and Heavy-Duty Leash and Halter Set">
      <defs><linearGradient id="steel${u}" x1="0" x2="1"><stop offset="0" stop-color="#E8EDEB"/><stop offset=".5" stop-color="#9EA9A6"/><stop offset="1" stop-color="#F4F7F6"/></linearGradient></defs>
      <ellipse cx="120" cy="212" rx="92" ry="9" fill="#000" opacity=".15"/>
      <path d="M58 190 C 30 160 40 112 82 104 C 120 98 150 120 150 150 C 150 182 112 200 58 190 Z" fill="none" stroke="#0D2B1D" stroke-width="12" stroke-linejoin="round"/>
      <path d="M58 190 C 30 160 40 112 82 104 C 120 98 150 120 150 150 C 150 182 112 200 58 190 Z" fill="none" stroke="#C89B3C" stroke-width="2" stroke-dasharray="5 5" opacity=".85"/>
      <path d="M92 104 C 98 132 96 160 86 192" fill="none" stroke="#123826" stroke-width="9" stroke-linecap="round"/>
      <rect x="128" y="150" width="34" height="20" rx="5" fill="#C89B3C"/><text x="145" y="163" text-anchor="middle" font-family="Playfair Display, Georgia, serif" font-size="7" letter-spacing="1" fill="#0D2B1D">SUPREMA</text>
      ${links}
      <circle cx="196" cy="150" r="9" fill="none" stroke="#C89B3C" stroke-width="4"/>
      <path d="M150 150 C 176 200 214 196 214 168" fill="none" stroke="#7A5B1C" stroke-width="5" stroke-linecap="round" opacity=".9"/>
    </svg>`;
  }

  function guardSVG() {
    return `<svg viewBox="0 0 240 240" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Arena Protective Horn and Muzzle Guard Kit">
      <ellipse cx="120" cy="214" rx="94" ry="9" fill="#000" opacity=".15"/>
      <g transform="rotate(-18 66 104)"><path d="M40 136 C 40 92 58 62 84 50 C 78 74 92 104 92 136 Z" fill="#0D2B1D"/><path d="M44 128 C 46 96 60 72 80 60" fill="none" stroke="#C89B3C" stroke-width="2" stroke-dasharray="4 4"/><rect x="36" y="128" width="60" height="14" rx="7" fill="#C89B3C"/></g>
      <g transform="rotate(18 174 104) translate(108 0)"><path d="M40 136 C 40 92 58 62 84 50 C 78 74 92 104 92 136 Z" fill="#0D2B1D"/><path d="M44 128 C 46 96 60 72 80 60" fill="none" stroke="#C89B3C" stroke-width="2" stroke-dasharray="4 4"/><rect x="36" y="128" width="60" height="14" rx="7" fill="#C89B3C"/></g>
      <path d="M72 148 C 72 132 168 132 168 148 L 160 196 C 158 206 82 206 80 196 Z" fill="#F1EFE7" stroke="#123826" stroke-width="4"/>
      <g stroke="#123826" stroke-width="3" fill="none"><path d="M96 140 L 98 202 M120 137 L120 204 M144 140 L142 202 M76 164 C 100 158 140 158 164 164 M80 184 C 104 178 136 178 160 184"/></g>
      <path d="M72 150 C 40 146 30 164 44 178 M168 150 C 200 146 210 164 196 178" fill="none" stroke="#7A5B1C" stroke-width="5" stroke-linecap="round"/>
      <rect x="98" y="108" width="44" height="18" rx="5" fill="#0D2B1D" stroke="#C89B3C"/><text x="120" y="120.5" text-anchor="middle" font-family="Playfair Display, Georgia, serif" font-size="7.5" letter-spacing="1.2" fill="#E4CB93">SUPREMA</text>
    </svg>`;
  }

  /* Social platform marks, drawn as plain glyphs (the vendored icon set has no brand logos). */
  function brandIcon(platform) {
    const g = {
      instagram: '<rect x="3.5" y="3.5" width="17" height="17" rx="5" fill="none" stroke="currentColor" stroke-width="1.9"/><circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" stroke-width="1.9"/><circle cx="17.2" cy="6.8" r="1.2" fill="currentColor"/>',
      tiktok: '<path d="M14.5 3v11.2a3.8 3.8 0 1 1-3.8-3.8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M14.5 3c.6 2.6 2.4 4.3 5 4.6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
      youtube: '<rect x="2.5" y="5.5" width="19" height="13" rx="4" fill="none" stroke="currentColor" stroke-width="1.9"/><path d="M10 9.2v5.6l4.8-2.8z" fill="currentColor"/>',
      whatsapp: '<path d="M4.5 19.5l1.1-3.6A8 8 0 1 1 8.4 18.6z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/><path d="M9.2 8.6c.3 2.6 2.4 4.9 5.2 5.6l1-1.1-1.8-.9-.8.8c-1-.4-2-1.4-2.4-2.4l.8-.8-.8-1.8z" fill="currentColor"/>',
      x: '<path d="M4.5 4h3.8l11.2 16h-3.8z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M19.2 4l-6.1 7M10.9 13l-6.1 7" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>',
    }[platform] || '';
    return `<svg viewBox="0 0 24 24" class="brand-glyph" aria-hidden="true">${g}</svg>`;
  }

  function productArt(p) {
    if (p.visual === 'saltlick') return saltLickSVG();
    if (p.visual === 'box') return boxSVG();
    if (p.visual === 'breedingkit') return boxSVG({ aria: p.name, label: 'BREEDING & AI KIT', icon: 'dna', band: '#5B1F4A', band2: '#6E2A5A', top: '#FBF7EE', left: '#F6EDD9', right: '#EFDFBB' });
    if (p.visual === 'treadmill') return treadmillSVG();
    if (p.visual === 'cage') return cageSVG();
    if (p.visual === 'chain') return chainSVG();
    if (p.visual === 'guard') return guardSVG();
    if (p.visual === 'bag-ivory') return bagSVG({ aria: p.name, bag: '#F3EDE0', shade: '#DCD3BF', label: '#0D2B1D', accent: '#C89B3C', ink: '#F9F8F4', chipInk: '#0D2B1D', line1: 'MATERNITY & EWE', line2: 'NUTRITION BLEND' });
    return bagSVG({ aria: p.name, bag: '#1F5A3C', shade: '#0F3323', label: '#F9F8F4', accent: '#C89B3C', ink: '#0D2B1D', chipInk: '#0D2B1D', line1: 'CONDITIONING', line2: 'FINISHING FEED' });
  }

  /* QR codes and share links open this demo itself: the laptop's address when phones are on the
     same Wi-Fi (start.ps1 -Lan), otherwise the public copy, because a phone can't open localhost or a file. */
  const PUBLIC_SITE = 'https://ayoleyi-dev.github.io/suprema-platform/';
  function siteBase() {
    const { protocol, hostname, origin, pathname } = location;
    const local = !/^https?:$/.test(protocol) || ['localhost', '127.0.0.1', '[::1]', ''].includes(hostname);
    return local ? PUBLIC_SITE : origin + pathname.replace(/index\.html$/, '');
  }
  const siteLink = (path) => `${siteBase()}#/${path}`;
  const shortLink = (path) => siteLink(path).replace(/^https?:\/\//, '');

  function qrSVG(text, px = 148) {
    if (!window.qrcode) {
      return `<svg width="${px}" height="${px}" viewBox="0 0 10 10" role="img" aria-label="QR code unavailable"><rect width="10" height="10" fill="#fff"/><text x="5" y="5.4" font-size="1" text-anchor="middle" fill="#0D2B1D">${esc(text)}</text></svg>`;
    }
    const qr = window.qrcode(0, 'M');
    qr.addData(text);
    qr.make();
    const n = qr.getModuleCount();
    const q = 2;
    const units = n + 2 * q;
    const size = Math.max(3, Math.round(px / units)) * units; // whole screen pixels per square keeps edges sharp for cameras
    let d = '';
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += `M${c + q} ${r + q}h1v1h-1z`;
    return `<svg width="${size}" height="${size}" viewBox="0 0 ${units} ${units}" shape-rendering="crispEdges" role="img" aria-label="QR code for ${esc(text)}"><rect width="100%" height="100%" fill="#fff"/><path d="${d}" fill="#0D2B1D"/></svg>`;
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
    { name: 'Adaeze Okonkwo', phone: '0803 555 0110', address: '12 Admiralty Way, Lekki Phase 1' },
    { name: 'Babajide Martins', phone: '0809 555 0123', address: '4 Glover Road, Ikoyi' },
    { name: 'Halima Yusuf', phone: '0812 555 0134', address: '27 Isaac John Street, GRA Ikeja' },
    { name: 'Tolulope Adebayo', phone: '0706 555 0145', address: '9 Akerele Street, Surulere' },
  ];
  let demoIndex = 0;
  const nextDemoPerson = () => DEMO_PEOPLE[(demoIndex++) % DEMO_PEOPLE.length];
  const SAMPLE_GROUP = [
    { name: 'Adaeze Okonkwo', address: '12 Admiralty Way, Lekki Phase 1', remark: 'Call at the gate' },
    { name: 'Chief & Mrs. Nwosu', address: '18 Bourdillon Road, Ikoyi', remark: 'Happy anniversary from Adaeze' },
    { name: 'Funke Bello', address: '7 Allen Avenue, Ikeja', remark: '' },
    { name: 'The Ogunleye Family', address: '22 Bode Thomas Street, Surulere', remark: "Season's greetings from Adaeze & Emeka" },
    { name: 'Emeka Obi', address: '3 Ajose Adeogun Street, Victoria Island', remark: 'Deliver after 4pm' },
    { name: 'Pastor Kunle Ade', address: '15 Chevron Drive, Lekki', remark: 'Happy Birthday, Pastor!' },
    { name: 'Zainab Lawal', address: '41 Awolowo Way, Ikeja', remark: '' },
    { name: 'Mama Ronke', address: '6 Herbert Macaulay Way, Yaba', remark: 'With love from Funke' },
    { name: 'Uncle Segun Bakare', address: '11 Ogudu Road, Gbagada', remark: 'Call before you arrive' },
    { name: 'Ngozi Eze', address: '2 Festac Town 3rd Avenue', remark: '' },
  ];
  const SAMPLE_ORGANISER = { name: 'Adaeze Okonkwo', phone: '0803 555 0110', email: 'adaeze.okonkwo@example.com' };

  /* ========================================================== NAVIGATION */
  const MODES = ['storefront', 'kiosk', 'command'];
  const TABS = ['showroom', 'groupbuy', 'raise', 'agro', 'genetics', 'sports'];
  const TAB_ALIASES = { cam: 'sports', arena: 'sports', 'buy-raise': 'raise' };
  const SPORTS_TABS = ['booking', 'challenge', 'hospitality', 'gym'];
  const ABOUT_TABS = ['showroom', 'sports'];

  function parseHash() {
    const [mode, rawTab, sub] = location.hash.replace(/^#\/?/, '').split('/');
    const alias = TAB_ALIASES[rawTab];
    const tab = TABS.includes(rawTab) ? rawTab : alias || (mode === 'storefront' || !MODES.includes(mode) ? 'showroom' : state.tab);
    // #/storefront/cam keeps working and opens the training cam inside the sports arm.
    if (rawTab === 'cam') state.sportsTab = 'gym';
    if (tab === 'sports' && SPORTS_TABS.includes(sub)) state.sportsTab = sub;
    return { mode: MODES.includes(mode) ? mode : 'storefront', tab };
  }

  function navigate(mode, tab) {
    const target = mode === 'storefront' ? `#/storefront/${tab || state.tab}` : `#/${mode}`;
    if (location.hash !== target) location.hash = target;
    else applyRoute();
  }

  /* Smoothly glide to (0, 0) on every mode, tab, sub-tab and role switch. Each frame sets the
     position itself, so scroll momentum still running (touchpad flick, smooth wheel) cannot
     drag the page back down; the top is then held briefly unless the user deliberately
     touches, clicks or presses a key. Reduced-motion users jump straight to the top. */
  let scrollJob = 0;
  function scrollTopHard() {
    const html = document.documentElement;
    const job = ++scrollJob;
    html.style.scrollBehavior = 'auto';
    const from = window.scrollY;
    const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const dur = reduce || from < 2 ? 0 : Math.min(440, 220 + from / 14);
    const t0 = performance.now();
    let released = false;
    const release = () => { released = true; };
    const events = ['pointerdown', 'touchstart', 'keydown'];
    events.forEach((ev) => window.addEventListener(ev, release, { passive: true, capture: true }));
    const done = () => { events.forEach((ev) => window.removeEventListener(ev, release, { capture: true })); if (job === scrollJob) html.style.scrollBehavior = ''; };
    const step = (now) => {
      if (job !== scrollJob) { done(); return; }
      const t = dur ? Math.min(1, (now - t0) / dur) : 1;
      const eased = 1 - Math.pow(1 - t, 3);
      if (!released) window.scrollTo(0, Math.round(from * (1 - eased)));
      if (!released && now < t0 + dur + 450) { requestAnimationFrame(step); return; }
      done();
    };
    if (!dur) window.scrollTo(0, 0);
    requestAnimationFrame(step);
    // Frames can be throttled (busy tab, background render): always finish exactly at the top.
    setTimeout(() => { if (job === scrollJob && !released && window.scrollY !== 0) window.scrollTo(0, 0); }, dur + 90);
  }

  /* Scroll an element into view below the sticky header (and storefront tabs). */
  function scrollToEl(el, behavior = 'smooth') {
    if (!el) return;
    const header = $('#site-header')?.offsetHeight || 0;
    const nav = state.mode === 'storefront' ? ($('.storefront-nav')?.offsetHeight || 0) : 0;
    window.scrollTo({ top: Math.max(0, el.getBoundingClientRect().top + window.scrollY - header - nav - 12), behavior });
  }

  /* Keep the selected storefront tab visible in the swipeable tab strip on phones. */
  // Charts sized while hidden (or before the tablet was turned) are re-measured when they show again.
  function resizeCharts() { Object.values(state.charts).forEach((c) => { try { c?.resize?.(); } catch (e) { /* chart not mounted */ } }); }

  function centreActiveTab() {
    const strip = $('.tab-strip');
    const act = $('[data-tab-btn][aria-selected="true"]');
    if (!strip || !act || strip.scrollWidth <= strip.clientWidth) return;
    const delta = act.getBoundingClientRect().left - strip.getBoundingClientRect().left - (strip.clientWidth - act.offsetWidth) / 2;
    strip.scrollBy({ left: delta, behavior: 'smooth' });
  }

  /* Scanned QR codes and shared links land here. Records made on another device in the online
     demo (each browser keeps its own) get a clear note instead of an error. */
  const DEEP_LINK = /^#\/(passport|order|ticket|split)\/([^/?#]+)(?:\/([A-Za-z0-9_-]*))?\/?$/i;
  function openDeepLink(kind, id, payload) {
    const same = (x) => String(x || '').toLowerCase() === id.toLowerCase();
    if (kind === 'passport') return openPassport(id.toUpperCase());
    if (kind === 'split' && openSplitPage(id, payload)) return undefined;
    const found = kind === 'order' ? state.data.orders.find((o) => same(o.ref))
      : kind === 'ticket' ? state.data.sport_bookings.find((b) => same(b.ref))
        : state.data.group_buys.find((g) => same(g.code));
    if (found && kind === 'order') return showReceipt(found);
    if (found && kind === 'ticket') return sportsConfirm(found);
    const what = { order: 'receipt', ticket: 'arena ticket', split: 'Share-a-Ram split' }[kind];
    openModal(`<div class="p-7 sm:p-9 text-center">
      <div class="success-ring !w-20 !h-20"><i data-lucide="qr-code"></i></div>
      <p class="eyebrow text-gold-700 mt-6 justify-center"><span class="eyebrow-line"></span>Suprema ${esc(what)}<span class="eyebrow-line"></span></p>
      <h3 id="modal-title" class="font-display text-4xl text-forest mt-2 break-all">${esc(id.toUpperCase())}</h3>
      <p class="text-ink-500 mt-4 max-w-sm mx-auto">This ${esc(what)} was created on another device. In this online demo each device keeps its own records; on the live Suprema system every phone and the front desk see the same record the moment the code is scanned.</p>
      <div class="mt-7 flex justify-center gap-3 flex-wrap"><button type="button" class="btn btn-forest" data-action="close-modal"><i data-lucide="sparkles"></i>Browse Suprema</button></div>
    </div>`, { size: 'sm' });
    return undefined;
  }

  function applyRoute() {
    const deep = location.hash.match(DEEP_LINK);
    if (deep) {
      const kind = deep[1].toLowerCase();
      let id;
      try { id = decodeURIComponent(deep[2]); } catch (e) { id = deep[2]; }
      const isStud = kind === 'passport' && state.data.studs.some((st) => st.id.toLowerCase() === id.toLowerCase());
      const tab = { passport: isStud ? 'genetics' : 'showroom', order: 'showroom', ticket: 'sports', split: 'groupbuy' }[kind];
      try { history.replaceState(null, '', `#/storefront/${tab}`); } catch (e) { /* the route below still lands */ }
      if (location.hash !== `#/storefront/${tab}`) { state.pendingDeep = [kind, id, deep[3] || '']; location.hash = `#/storefront/${tab}`; return; }
      applyRoute();
      openDeepLink(kind, id, deep[3] || '');
      return;
    }
    if (state.pendingDeep) { const [k, i, pl] = state.pendingDeep; state.pendingDeep = null; setTimeout(() => openDeepLink(k, i, pl), 0); }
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
    $('#about').hidden = !ABOUT_TABS.includes(tab);
    if (modeChanged || tabChanged) { scrollTopHard(); centreActiveTab(); }
    if (mode === 'storefront' && tab === 'sports') applySportsTab();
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
        ${img(a.images.profile, `${a.name}, ${a.breed}`, a.category === 'Rare Goats' ? 'goat' : 'ram', `${a.id} · ${a.name}`, '', a.id)}
        <div class="media-shade"></div>
        <div class="media-tags">
          <div class="flex flex-col items-start gap-1.5">
            <button type="button" class="tag-id" data-action="open-passport" data-id="${a.id}" aria-label="Open digital passport for ${a.id}"><i data-lucide="qr-code"></i>${a.id}</button>
            <button type="button" class="badge badge-glass spin-card-chip" data-action="open-animal-360" data-id="${a.id}" aria-label="Open the 360° view of ${a.id}"><i data-lucide="rotate-3d"></i><span class="chip-360">360° View</span><span class="chip-soon">360° soon</span></button>
          </div>
          <div class="flex flex-col items-end gap-1.5 ac-flags">
            ${a.event_ready ? '<span class="badge badge-gold-solid"><i data-lucide="award"></i>Event Ready</span>' : ''}
            ${a.category === 'Rare Goats' ? '<span class="badge badge-glass"><i data-lucide="star"></i>Rare Breed</span>' : ''}
          </div>
        </div>
        <div class="media-foot">
          <span class="weight-pill">${a.weight_kg}<small>kg verified</small></span>
          <span class="badge badge-glass ac-vet"><i data-lucide="shield-check"></i>Vet-cleared</span>
          <button type="button" class="badge badge-glass spin-card-chip spin-mini" data-action="open-animal-360" data-id="${a.id}" aria-label="Open the 360° view of ${a.id}"><i data-lucide="rotate-3d"></i><span class="chip-360">360°</span><span class="chip-soon">Soon</span></button>
        </div>
        ${reserved ? '<div class="reserved-ribbon"><span>Reserved</span></div>' : ''}
      </div>
      <div class="p-5 flex-1 flex flex-col ac-body">
        <p class="text-[11px] font-bold tracking-[0.16em] uppercase text-gold-700 ac-eyebrow">${esc(a.breed)} · ${a.age_months} months</p>
        <h3 class="font-display text-[26px] leading-tight font-semibold text-forest mt-1.5 ac-title">${esc(a.name)}</h3>
        <p class="text-sm text-ink-500 mt-2 flex-1 ac-headline">${esc(a.headline)}</p>
        <div class="mt-5 flex items-end justify-between gap-4 pt-4 border-t border-ivory-300 ac-foot">
          <div>
            <p class="text-[10.5px] uppercase tracking-[0.16em] text-ink-500 font-bold ac-price-label">Fixed price</p>
            ${money(a.price_ngn, 'font-display text-[26px] font-semibold text-forest leading-tight ac-price')}
          </div>
          <span class="btn ${reserved ? 'btn-outline' : 'btn-forest'} btn-sm ac-cta">${reserved ? 'View details' : '<span class="hidden sm:inline">View &amp; Reserve</span><span class="sm:hidden">Inspect / Order</span>'}<i data-lucide="arrow-right"></i></span>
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
      <div class="col-span-2 xl:col-span-3 card p-8 sm:p-12 text-center">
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

  function orderTypeTiles(selected) {
    const rh = meta().reserve_hold;
    return `<div class="choice-tiles sm:grid-cols-2" role="radiogroup" aria-label="Buy now or reserve">
      <button type="button" class="choice-tile" role="radio" data-order-type="standard" aria-checked="${selected === 'standard'}">
        <span class="choice-icon"><i data-lucide="zap"></i></span>
        <span><span class="font-bold block">Buy now</span><span class="choice-sub block">Delivered in a 2-hour window you choose</span></span>
      </button>
      <button type="button" class="choice-tile" role="radio" data-order-type="hold" aria-checked="${selected === 'hold'}">
        <span class="choice-icon"><i data-lucide="calendar-clock"></i></span>
        <span><span class="font-bold block">Reserve &amp; Hold (up to ${rh.max_days} days)</span><span class="choice-sub block">Lock it today for a birthday, Sallah or Christmas · ${rh.deposit_pct}% lock</span></span>
      </button>
    </div>`;
  }

  /* Nearest listed occasion inside the hold window, else two weeks out. */
  function defaultHoldDate() {
    const rh = meta().reserve_hold, today = lagosToday();
    const occ = (rh.occasions || []).map((o) => o.date).filter((d) => daysBetween(today, d) >= Math.max(rh.min_days, 3) && daysBetween(today, d) <= rh.max_days).sort()[0];
    return occ ? addDays(occ, -1) : addDays(today, 14);
  }

  function holdCountdown(dateIso, ctx = 'checkout') {
    const rh = meta().reserve_hold, today = lagosToday();
    const days = daysBetween(today, dateIso);
    const chips = [];
    (rh.occasions || []).forEach((o) => {
      const eve = addDays(o.date, -1);
      if (daysBetween(today, eve) >= rh.min_days && daysBetween(today, o.date) <= rh.max_days) chips.push([`${o.label} eve`, eve]);
    });
    [14, 30, rh.max_days].forEach((n) => chips.push([n === rh.max_days ? `Max · ${n} days` : `${n} days`, addDays(today, n)]));
    return `<div class="hold-countdown ${ctx === 'kiosk' ? 'is-kiosk' : ''}">
      <div class="hold-count"><span class="hold-days num">${Math.max(0, days)}</span><span class="hold-days-label">day${days === 1 ? '' : 's'} away</span></div>
      <div class="min-w-0"><p class="font-bold text-forest">Held for you until ${fmtDate(dateIso, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}</p>
        <p class="text-xs text-ink-500 mt-0.5">We keep it fed, vet-checked and safe at Suprema, then hand it over live or slaughtered on that day.</p>
        <div class="hold-chips">${chips.map(([label, d]) => `<button type="button" class="hold-chip" data-hold-date="${d}" aria-pressed="${d === dateIso}">${esc(label)}</button>`).join('')}</div>
      </div>
    </div>`;
  }

  const slotPills = (selected) => `<div class="slot-pills" role="radiogroup" aria-label="Delivery window">${meta().delivery_slots.map((s) =>
    `<button type="button" role="radio" data-slot="${esc(s)}" aria-checked="${s === selected}"><i data-lucide="clock"></i>${esc(s)}</button>`).join('')}</div>`;

  const zoneLabel = (name, fee) => `${name}${fee ? ` · +${fmt(fee)}` : ' · Free'}`;

  /* ---------- Doorstep delivery anywhere in Lagos, priced silently from the customer's LGA ----------
     The customer picks Doorstep or Collect, types a street address and (or lets us detect) one of the
     20 Lagos LGAs. Fees never appear in the list: the LGA's tier fee shows only in the order summary. */
  const lgaZones = () => meta().delivery_zones.filter((z) => z.lga);
  const zoneById = (id) => meta().delivery_zones.find((z) => z.id === id) || null;
  const deliveryZone = (id) => zoneById(id) || { id: '', name: '', fee_ngn: 0, pending: true };
  const deliveryLabel = (id, name) => (id === 'collect' ? name : String(id).startsWith('lga-') ? `Doorstep Delivery (${name})` : `Delivery · ${name}`);
  const kwCache = new Map();
  function detectLga(address) {
    const text = String(address || '').toLowerCase();
    if (!text.trim()) return null;
    for (const [kw, lga] of meta().lga_keywords || []) {
      let re = kwCache.get(kw);
      if (!re) { re = new RegExp(`(^|[^a-z0-9])${kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^a-z0-9])`); kwCache.set(kw, re); }
      if (re.test(text)) return lga;
    }
    return null;
  }
  const lgaOptions = (byName = false) => '<option value="">Choose your LGA…</option>' +
    lgaZones().map((z) => `<option value="${esc(byName ? z.lga : z.id)}">${esc(z.lga)}</option>`).join('');
  function deliveryFields({ mode = 'doorstep', addressName = 'customer_address' } = {}) {
    return `<div class="delivery-block" data-delivery>
      <input type="hidden" name="delivery_zone" value="${mode === 'collect' ? 'collect' : ''}">
      <div class="choice-tiles sm:grid-cols-2" role="radiogroup" aria-label="Delivery or collection">
        <button type="button" class="choice-tile" role="radio" data-dmode="doorstep" aria-checked="${mode === 'doorstep'}"><span class="choice-icon"><i data-lucide="truck"></i></span><span><span class="font-bold block">Doorstep Delivery</span><span class="choice-sub block">Anywhere in Lagos</span></span></button>
        <button type="button" class="choice-tile" role="radio" data-dmode="collect" aria-checked="${mode === 'collect'}"><span class="choice-icon"><i data-lucide="store"></i></span><span><span class="font-bold block">Collect at Suprema Front Desk</span><span class="choice-sub block">Free</span></span></button>
      </div>
      <div class="delivery-fields" data-doorstep ${mode === 'collect' ? 'hidden' : ''}>
        <label class="field"><span class="label">Full street address</span><input class="input" name="${addressName}" data-lga-address required minlength="5" maxlength="200" autocomplete="street-address" placeholder="e.g. 12 Admiralty Way, Lekki Phase 1" aria-label="Full street address"></label>
        <label class="field"><span class="label">Lagos LGA</span><select class="select" name="delivery_lga" data-lga-select required aria-label="Lagos LGA">${lgaOptions()}</select><span class="hint lga-hint" data-lga-hint></span></label>
      </div>
    </div>`;
  }
  /* Typing a known area picks the LGA automatically, unless the customer has chosen one themselves. */
  function bindLga(address, select, hint, onChange) {
    let manual = false;
    const sync = () => {
      const lga = detectLga(address.value);
      const opt = lga && [...select.options].find((o) => o.textContent === lga);
      if (opt && !manual && select.value !== opt.value) { select.value = opt.value; select.classList.remove('is-invalid'); onChange?.(); }
      if (hint) hint.textContent = opt && select.value === opt.value ? `Detected from your address: ${lga} LGA` : '';
    };
    address.addEventListener('input', sync);
    select.addEventListener('change', () => { manual = !!select.value; if (hint) hint.textContent = ''; onChange?.(); });
    return { sync, reset: () => { manual = false; } };
  }
  /* Doorstep / collect switch for a form; keeps its hidden delivery_zone field current. */
  function bindDelivery(form, onChange) {
    const block = $('[data-delivery]', form);
    const hidden = $('input[name="delivery_zone"]', block);
    const select = $('[data-lga-select]', block);
    const fields = $('[data-doorstep]', block);
    const update = () => { hidden.value = fields.hidden ? 'collect' : select.value; onChange?.(); };
    const lga = bindLga($('[data-lga-address]', block), select, $('[data-lga-hint]', block), update);
    const setMode = (mode) => {
      $$('[data-dmode]', block).forEach((b) => b.setAttribute('aria-checked', String(b.dataset.dmode === mode)));
      fields.hidden = mode === 'collect';
      update();
    };
    block.addEventListener('click', (e) => { const t = e.target.closest('[data-dmode]'); if (t) setMode(t.dataset.dmode); });
    update();
    return { setMode, sync: lga.sync };
  }
  function deliverySummaryLine(zone) {
    if (zone.id === 'collect') return '<div class="summary-line"><span>Collect at Suprema Front Desk</span><strong>Free</strong></div>';
    if (zone.pending) return '<div class="summary-line"><span>Doorstep Delivery<small class="summary-note">Choose your LGA to calculate delivery</small></span><strong>—</strong></div>';
    return `<div class="summary-line"><span>${esc(deliveryLabel(zone.id, zone.name))}<small class="summary-note">Calculated automatically from your LGA</small></span><strong>${moneySum([zone.fee_ngn])}</strong></div>`;
  }

  function openAnimal(id, initialView) {
    const a = findAnimal(id);
    if (!a) return;
    const reserved = a.status !== 'Available';
    const ck = { fulfillment: 'live', slot: meta().delivery_slots[0], view: 'profile', orderType: 'standard' };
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
          <div class="mt-4 p-4 rounded-2xl bg-white border border-ivory-300 flex flex-wrap items-center gap-4">
            <div class="qr-frame !p-1.5 !shadow-none border border-ivory-300">${qrSVG(siteLink('passport/' + a.id), 92)}</div>
            <div class="flex-1 min-w-[140px] text-sm"><p class="font-bold text-forest">Digital Animal Passport</p><p class="text-ink-500">Lineage, weight history and full vaccination log. Scan it with your phone camera.</p></div>
            <button type="button" class="btn btn-outline btn-sm basis-full sm:basis-auto justify-center" data-action="open-passport" data-id="${a.id}">Open passport</button>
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
            <div><p class="label mb-2.5">How would you like to buy?</p>${orderTypeTiles(ck.orderType)}</div>
            <div><p class="label mb-2.5">Fulfillment</p>${fulfillmentTiles(ck.fulfillment)}</div>
            <div class="grid gap-4">
              <label class="field sm:max-w-[260px]"><span class="label" data-date-label>Delivery date</span><input class="input" type="date" name="delivery_date" min="${lagosToday()}" value="${tomorrow}" required aria-label="Delivery date"></label>
              <div data-hold-panel hidden></div>
              <div class="field"><span class="label">Two-hour window</span>${slotPills(ck.slot)}</div>
            </div>
            <div><p class="label mb-2.5">Delivery</p>${deliveryFields({ mode: 'doorstep' })}</div>
            <div class="grid sm:grid-cols-2 gap-4">
              <label class="field"><span class="label">Full name</span><input class="input" name="customer_name" autocomplete="name" required minlength="2" maxlength="80" placeholder="e.g. Adaeze Okonkwo" aria-label="Full name"></label>
              <label class="field"><span class="label">Phone / WhatsApp</span><input class="input" name="customer_phone" type="tel" autocomplete="tel" required minlength="7" maxlength="24" placeholder="0803 000 0000" aria-label="Phone number"></label>
            </div>
            <label class="field"><span class="label">Notes for the dispatch team <span class="normal-case tracking-normal font-medium">(optional)</span></span><input class="input" name="notes" maxlength="300" placeholder="Gate code, preferred cuts, landmark…"></label>
            <div class="summary-box" id="checkout-summary"></div>
            <div class="form-error" hidden></div>
            <div class="sheet-cta flex flex-wrap gap-3">
              <button type="submit" class="btn btn-gold btn-lg flex-1 min-w-[min(100%,250px)]"><i data-lucide="lock"></i>Confirm Order</button>
              <button type="button" class="btn btn-outline btn-lg" data-action="split-animal" data-id="${a.id}"><i data-lucide="users"></i><span class="sm:hidden">Split</span><span class="hidden sm:inline">Split with Friends</span></button>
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
    const dateInput = form.delivery_date;
    const rh = meta().reserve_hold;
    const holdDefault = defaultHoldDate();
    const summary = () => {
      const hold = ck.orderType === 'hold';
      const zone = deliveryZone(form.delivery_zone.value);
      const processing = ck.fulfillment === 'processed' ? meta().processing_fee_ngn : 0;
      const total = a.price_ngn + processing + zone.fee_ngn;
      const deposit = hold ? Rules.deposit(meta(), total) : 0;
      $('#checkout-summary', form).innerHTML = `
        <div class="summary-line"><span>${esc(a.id)} ${esc(a.name)}</span><strong>${money(a.price_ngn)}</strong></div>
        <div class="summary-line"><span>${ck.fulfillment === 'processed' ? 'Slaughter, cleaning &amp; hygienic packaging' : 'Live delivery handling'}</span><strong>${processing ? money(processing) : 'Included'}</strong></div>
        ${deliverySummaryLine(zone)}
        <div class="summary-total"><span class="font-bold text-forest">Total</span><span class="text-right"><span class="amount">${moneySum([a.price_ngn, processing, zone.fee_ngn])}</span><br>${ngnRef(total)}</span></div>
        ${hold ? `<div class="hold-split"><div><span>Reservation lock today (${rh.deposit_pct}%)</span><strong>${money(deposit, 'text-forest')}</strong></div><div><span>Balance at handover</span><strong>${moneySum([total, -deposit])}</strong></div></div>` : ''}`;
      $('button[type="submit"]', form).innerHTML = hold ? `<i data-lucide="lock-keyhole"></i>Reserve &amp; Hold · lock ${money(deposit)}` : '<i data-lucide="lock"></i>Confirm Order';
      icons($('button[type="submit"]', form));
    };
    const syncHold = () => {
      const hold = ck.orderType === 'hold';
      $('[data-date-label]', form).textContent = hold ? 'Slaughter / pickup deadline' : 'Delivery date';
      dateInput.min = hold ? addDays(lagosToday(), rh.min_days) : lagosToday();
      dateInput.max = hold ? addDays(lagosToday(), rh.max_days) : '';
      if (hold && (!ck.holdPicked || dateInput.value < dateInput.min || dateInput.value > dateInput.max)) { dateInput.value = holdDefault; ck.holdPicked = true; }
      if (!hold && dateInput.value > addDays(lagosToday(), 14)) dateInput.value = tomorrow;
      const panel = $('[data-hold-panel]', form);
      panel.hidden = !hold;
      if (hold) panel.innerHTML = holdCountdown(dateInput.value, 'checkout');
      $$('[data-fulfillment] .choice-sub', form)[0].textContent = hold ? 'Handed over live on your deadline' : 'Calm transport in our livestock rig';
      icons(panel);
    };
    const dl = bindDelivery(form, summary);
    form.addEventListener('click', (e) => {
      const ot = e.target.closest('[data-order-type]');
      if (ot) { ck.orderType = ot.dataset.orderType; $$('[data-order-type]', form).forEach((b) => b.setAttribute('aria-checked', String(b === ot))); syncHold(); summary(); clearFormError(form); }
      const chip = e.target.closest('[data-hold-date]');
      if (chip) { dateInput.value = chip.dataset.holdDate; ck.holdPicked = true; syncHold(); }
      const f = e.target.closest('[data-fulfillment]');
      if (f) { ck.fulfillment = f.dataset.fulfillment; $$('[data-fulfillment]', form).forEach((b) => b.setAttribute('aria-checked', String(b === f))); summary(); }
      const s = e.target.closest('[data-slot]');
      if (s) { ck.slot = s.dataset.slot; $$('[data-slot]', form).forEach((b) => b.setAttribute('aria-checked', String(b === s))); }
      if (e.target.closest('[data-action="demo-fill"]')) {
        const p = nextDemoPerson();
        form.customer_name.value = p.name; form.customer_phone.value = p.phone; form.customer_address.value = p.address;
        dl.setMode('doorstep'); dl.sync(); summary(); clearFormError(form);
      }
    });
    dateInput.addEventListener('change', () => { if (ck.orderType === 'hold') syncHold(); });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!checkForm(form)) return;
      const v = formValues(form);
      const payload = {
        item_type: 'animal', item_id: a.id, quantity: 1, fulfillment: ck.fulfillment, order_type: ck.orderType, delivery_zone: v.delivery_zone, delivery_date: v.delivery_date,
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
    const hold = order.order_type === 'hold';
    const lines = [[order.quantity > 1 ? `${order.item_name} × ${order.quantity}` : `${order.item_id} · ${order.item_name}`, order.unit_price_ngn * order.quantity]];
    if (order.processing_fee_ngn) lines.push(['Slaughter, cleaning & hygienic packaging', order.processing_fee_ngn]);
    lines.push([deliveryLabel(order.delivery_zone, order.delivery_zone_name), order.delivery_fee_ngn]);
    const saved = order.discount_pct ? (order.list_unit_price_ngn - order.unit_price_ngn) * order.quantity : 0;
    const fulfilment = order.item_type === 'agro' ? (order.discount_pct ? `Agro-store · ${order.discount_pct}% volume discount` : 'Agro-store retail') : order.fulfillment === 'processed' ? 'Slaughtered, cleaned & packaged' : 'Live delivery';
    const days = hold ? daysBetween(lagosToday(), order.delivery_date) : 0;
    openModal(`
      <div class="receipt">
        <div class="receipt-head">
          <div class="mx-auto w-16 h-16 rounded-full grid place-items-center bg-[rgba(200,155,60,.15)] border border-[rgba(200,155,60,.45)] text-gold-300"><i data-lucide="${hold ? 'calendar-clock' : 'check'}" class="w-8 h-8"></i></div>
          <p class="eyebrow text-gold-300 mt-5 justify-center"><span class="eyebrow-line"></span>${hold ? 'Reserved &amp; held for you' : 'Order confirmed'}<span class="eyebrow-line"></span></p>
          <h3 id="modal-title" class="font-display text-5xl mt-3 tracking-wide">${esc(order.ref)}</h3>
          <p class="text-ivory/70 mt-3">Thank you, ${esc(firstName(order.customer_name))}. ${hold ? `We'll keep ${esc(order.item_name)} fed and vet-checked until ${fmtDate(order.delivery_date, { weekday: 'long', day: 'numeric', month: 'long' })}.` : `Our dispatch desk will confirm on ${esc(order.customer_phone)}.`}</p>
          <p class="receipt-brand"><img src="assets/img/suprema-crest.png" alt="" width="22" height="22" class="brand-crest">SUPREMA · Genetics • Livestock • Sports</p>
        </div>
        <div class="receipt-perf"></div>
        <div class="receipt-body">
          <div class="grid sm:grid-cols-[1fr_auto] gap-6 items-start">
            <dl class="kv">
              <dt>Placed</dt><dd>${fmtDateTime(order.created_at)} WAT · ${esc(order.channel)}</dd>
              <dt>Customer</dt><dd>${esc(order.customer_name)}</dd>
              ${hold ? `<dt>Reserve &amp; Hold</dt><dd>Until ${fmtDate(order.delivery_date, { weekday: 'short', day: 'numeric', month: 'short' })} · ${days} day${days === 1 ? '' : 's'} from today</dd>` : ''}
              <dt>Fulfilment</dt><dd>${esc(fulfilment)}${hold ? ' at your deadline' : ''}</dd>
              <dt>${order.delivery_zone === 'collect' ? 'Collection' : 'Delivery'}</dt><dd>${fmtDate(order.delivery_date, { weekday: 'short', day: 'numeric', month: 'short' })} · ${esc(order.delivery_slot)}</dd>
              <dt>Address</dt><dd>${esc(order.customer_address || order.delivery_zone_name)}</dd>
              ${a ? `<dt>Vet certificate</dt><dd>${esc(a.vet.certificate)} · ${esc(a.vet.by)}</dd>` : ''}
            </dl>
            <div class="text-center"><div class="qr-frame !shadow-none border border-ivory-300">${qrSVG(siteLink('order/' + order.ref), 120)}</div><p class="text-[10.5px] uppercase tracking-[0.16em] text-ink-500 mt-2 font-bold">Scan at handover</p></div>
          </div>
          <div class="summary-box mt-6">
            ${lines.map(([k, v]) => `<div class="summary-line"><span>${esc(k)}</span><strong>${v ? money(v) : 'Free'}</strong></div>`).join('')}
            ${saved ? `<div class="summary-line text-forest-500"><span>You saved with volume pricing (${order.discount_pct}% off)</span><strong class="!text-[#14653D]">${money(saved)}</strong></div>` : ''}
            <div class="summary-total"><span class="font-bold text-forest">Total</span><span class="text-right"><span class="amount">${moneySum(lines.map(([, v]) => v))}</span><br>${ngnRef(order.total_ngn)}</span></div>
            ${hold ? `<div class="hold-split"><div><span>Reservation lock paid today</span><strong>${money(order.deposit_ngn, 'text-forest')}</strong></div><div><span>Balance at handover</span><strong>${moneySum([order.total_ngn, -order.deposit_ngn])}</strong></div></div>` : ''}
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

  /* Step 1 list: search (name, breed, tag, category) and category pills narrow the list; the
     selected animal stays selected (and in the summary bar) even when filtered out of view. */
  function gbFiltered(list) {
    const words = String(state.groupBuy.q || '').toLowerCase().split(/\s+/).filter(Boolean);
    const cat = state.groupBuy.cat || 'All';
    return list.filter((a) => matchCategory(a, cat) && words.every((w) => `${a.id} ${a.name} ${a.breed} ${a.category}`.toLowerCase().includes(w)));
  }
  function renderGbList() {
    const all = groupAnimals();
    const list = gbFiltered(all);
    $$('#gb-cats [data-gb-cat]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.gbCat === (state.groupBuy.cat || 'All'))));
    $('#gb-count').textContent = all.length ? `Showing ${list.length} of ${all.length} available` : '';
    $('#gb-animals').innerHTML = !all.length
      ? `<div class="p-5 rounded-2xl bg-ivory text-sm text-ink-500 sm:col-span-2">Every showroom animal is currently reserved. Use <strong>Reset Demo Data</strong> in Suprema Command to restock the showroom.</div>`
      : !list.length
        ? `<p class="gb-empty sm:col-span-2">No animals match${state.groupBuy.q ? ` “${esc(state.groupBuy.q)}”` : ''}. <button type="button" class="link-forest" data-action="gb-clear-filter">Clear filter</button></p>`
        : list.map((a) => `
      <button type="button" class="gb-option" role="radio" data-gb-animal="${a.id}" aria-checked="${a.id === state.groupBuy.animalId}">
        <span class="gb-thumb">${img(a.images.profile, a.name, a.category === 'Rare Goats' ? 'goat' : 'ram', a.id, '', a.id)}</span>
        <span class="min-w-0 flex-1"><span class="block font-bold text-forest text-sm leading-tight truncate">${esc(a.name)}</span><span class="block text-xs text-ink-500 mt-0.5">${a.weight_kg}kg · ${money(a.price_ngn, 'font-semibold text-forest')}</span></span>
        <span class="gb-radio"></span>
      </button>`).join('');
    icons($('#gb-animals'));
  }

  function renderGroupBuy() {
    const list = groupAnimals();
    if (!list.some((a) => a.id === state.groupBuy.animalId)) state.groupBuy.animalId = list[0]?.id || null;
    renderGbList();
    syncShareControls();
    renderGroupCalc();
    if (!$('#gb-participants').children.length) renderParticipants();
    setGbStep(state.groupBuy.step, false);
    icons($('#gb-animals'));
  }

  /* A split is 2–10 people; with custom shares and the rest left open, the organiser can start alone. */
  const shareLimits = () => {
    const lim = Rules.groupRules(meta());
    return { min_shares: gbOpen() ? 1 : lim.lo, max_shares: lim.hi };
  };
  function syncShareControls() {
    const { min_shares: lo, max_shares: hi } = shareLimits();
    const n = state.groupBuy.shares;
    const custom = gbCustom();
    $('#gb-share-count').textContent = n;
    $('#gb-share-count').nextElementSibling.textContent = n === 1 ? 'person so far' : (gbOpen() ? 'people so far' : 'people sharing');
    $$('#gb-share-chips [data-shares]').forEach((b) => { b.setAttribute('aria-checked', String(Number(b.dataset.shares) === n)); if (b.dataset.shares === '1') b.hidden = lo > 1; });
    $('#gb-share-chips').classList.toggle('has-one', lo === 1);
    $('[data-share-step="-1"]').disabled = n <= lo;
    $('[data-share-step="1"]').disabled = n >= hi;
    $$('[data-split-mode]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.splitMode === state.groupBuy.mode)));
    const minPct = Rules.groupRules(meta()).minPct;
    $('#gb-mode-hint').textContent = custom
      ? `Set each person's part in % or ₦ (at least ${minPct}% each). Their meat matches what they pay.`
      : 'Everyone pays the same and gets the same amount of meat.';
    $('#gb-open-field').hidden = !custom;
    $('#gb-open-rest').checked = gbOpen();
  }
  function setShares(n) {
    const { min_shares: lo, max_shares: hi } = shareLimits();
    const next = Math.min(hi, Math.max(lo, n));
    if (next === state.groupBuy.shares) return;
    state.groupBuy.shares = next;
    gbRows().length = Math.min(gbRows().length, next);
    syncShareControls(); renderParticipants(); renderGroupCalc();
  }

  /* ---- Custom shares. Each person's part is typed in % (kept in hundredths) or in naira; the
     amount sent to the API is always whole naira, so "split the rest equally" can be exact. */
  const gbCustom = () => state.groupBuy.mode === 'custom';
  const gbOpen = () => gbCustom() && !!state.groupBuy.open;
  const gbRows = () => (state.groupBuy.rows ||= []);
  const pctText = (bp) => (bp / 100).toFixed(2).replace(/\.?0+$/, '');
  const bpOf = (amount, total) => (total ? Math.round(amount / total * 10000) : 0);
  const rowAmount = (r, price) => (!r ? 0 : r.unit === 'pct' ? Math.round(price * r.bp / 10000) : r.ngn || 0);
  function gbAmounts(price) {
    const n = state.groupBuy.shares;
    const amounts = Array.from({ length: n }, (_, i) => rowAmount(gbRows()[i], price));
    const sum = amounts.reduce((s, a) => s + a, 0);
    // Percentages that add up to 100% can miss the price by a naira or two: the last share typed in %
    // takes it. Naira someone typed are never changed.
    const lastPct = gbRows().slice(0, n).map((r) => r?.unit).lastIndexOf('pct');
    if (!gbOpen() && lastPct >= 0 && sum !== price && Math.abs(price - sum) <= n && amounts.every((a) => a > 0)) amounts[lastPct] += price - sum;
    return amounts;
  }
  function setSplitMode(mode) {
    if (mode === state.groupBuy.mode) return;
    state.groupBuy.mode = mode;
    if (mode === 'equal') { state.groupBuy.open = false; if (state.groupBuy.shares < 2) state.groupBuy.shares = 2; }
    const a = findAnimal(state.groupBuy.animalId);
    // Custom starts from the equal split, so the meter begins at 100% and people adjust from there.
    if (mode === 'custom' && a && !gbRows().some(Boolean)) {
      const split = Rules.splitShares(a.price_ngn, state.groupBuy.shares);
      state.groupBuy.rows = Array.from({ length: state.groupBuy.shares }, (_, i) => ({ unit: 'ngn', ngn: i === 0 ? split.organiser : split.per }));
    }
    syncShareControls(); renderParticipants(); renderGroupCalc();
  }
  function setOpenRest(on) {
    state.groupBuy.open = on;
    const alone = !on && state.groupBuy.shares < 2;
    if (alone) state.groupBuy.shares = 2;
    syncShareControls();
    if (alone) renderParticipants();
    renderGroupCalc(null);
  }
  // A new animal keeps everyone's percentage: naira typed for the old price become percentages.
  function keepSharesFor(newId) {
    const old = findAnimal(state.groupBuy.animalId);
    if (old && newId !== old.id) state.groupBuy.rows = gbRows().map((r) => (r && r.unit === 'ngn' ? { unit: 'pct', bp: bpOf(r.ngn, old.price_ngn) } : r));
  }
  // "I pay 50%, the others split the rest": blank shares share what's left; with none blank, everyone after the organiser does.
  function splitRestTargets(n) {
    const blank = n.amounts.map((x, i) => (x ? -1 : i)).filter((i) => i >= 0);
    if (blank.length || gbOpen()) return blank;
    return n.amounts.map((_, i) => i).slice(1);
  }
  function splitRestEqually() {
    const n = groupNumbers();
    if (!n?.custom) return;
    const targets = splitRestTargets(n);
    const rest = n.a.price_ngn - n.amounts.reduce((s, x, i) => s + (targets.includes(i) ? 0 : x), 0);
    if (!targets.length || rest <= 0) { toast('Nothing left to share out. Lower someone\'s share first.', 'error', 'circle-alert'); return; }
    const per = Math.floor(rest / targets.length);
    targets.forEach((i, k) => { gbRows()[i] = { unit: 'ngn', ngn: k === targets.length - 1 ? rest - per * (targets.length - 1) : per }; });
    renderGroupCalc(null);
  }
  function onShareInput(t) {
    const n = groupNumbers();
    if (!n) return;
    const i = Number(t.closest('.p-row').dataset.row);
    if (t.matches('[data-share-pct]')) {
      const p = parseFloat(t.value.replace(',', '.'));
      gbRows()[i] = Number.isFinite(p) && p > 0 ? { unit: 'pct', bp: Math.round(Math.min(p, 100) * 100) } : null;
    } else {
      const v = Number(t.value.replace(/\D/g, ''));
      gbRows()[i] = v > 0 ? { unit: 'ngn', ngn: Math.min(v, n.a.price_ngn) } : null;
    }
    renderGroupCalc(t);
  }
  /* Each row's other field and meat line follow what was typed; the field being typed in is left alone. */
  function syncShareFields(skip) {
    const n = groupNumbers();
    if (!n?.custom) return;
    const price = n.a.price_ngn;
    $$('#gb-participants .p-row').forEach((row, i) => {
      const pct = $('[data-share-pct]', row);
      if (!pct) return;
      const r = gbRows()[i];
      const amt = n.amounts[i] || 0;
      if (pct !== skip) pct.value = r ? (r.unit === 'pct' ? pctText(r.bp) : pctText(bpOf(amt, price))) : '';
      const ngn = $('[data-share-ngn]', row);
      if (ngn !== skip) ngn.value = r ? NUM.NGN.format(amt) : '';
      const low = amt > 0 && amt < n.minNgn;
      row.classList.toggle('is-low', low);
      $('[data-share-meat]', row).textContent = low ? `At least ${n.lim.minPct}% (${fmt(n.minNgn)})`
        : amt ? `≈ ${Rules.shareMeatKg(n.meatTotal, amt, price).toFixed(1)} kg of meat` : `Set a share: at least ${n.lim.minPct}%`;
    });
  }
  function shareFieldHtml(i) {
    const placeholder = NUM.NGN.format(Math.round((findAnimal(state.groupBuy.animalId)?.price_ngn || 0) / 4));
    return `<div class="p-field p-share"><span class="p-label">Their share</span>
      <div class="share-pair">
        <label class="share-box"><input class="input" data-share-pct inputmode="decimal" autocomplete="off" placeholder="25" aria-label="Person ${i + 1} share in percent"><span>%</span></label>
        <span class="share-eq" aria-hidden="true">=</span>
        <label class="share-box is-ngn"><span>₦</span><input class="input" data-share-ngn inputmode="numeric" autocomplete="off" placeholder="${placeholder}" aria-label="Person ${i + 1} share in naira"></label>
      </div>
      <span class="share-meat" data-share-meat></span></div>`;
  }

  /* "70% of 100% taken": one bar, a segment per person, the rest open or still to share out. */
  const ALLOC_COLORS = ['#1E7A4C', '#C89B3C', '#5E8C6A', '#946F22', '#2F6B4F', '#D9B867', '#3E9C6A', '#B8862F', '#7FB08F', '#E4CB93']; // read on white and on the dark card
  function allocStatus(n) {
    const price = n.a.price_ngn;
    const blank = n.amounts.findIndex((x) => !x);
    const low = n.amounts.findIndex((x) => x > 0 && x < n.minNgn);
    if (n.set > price) return [false, `That's ${pctText(bpOf(n.set - price, price))}% too much. Lower someone's share.`];
    if (blank >= 0) return [false, `Set a share for person ${blank + 1}, or tap "Split the rest equally".`];
    if (low >= 0) return [false, `Person ${low + 1} needs at least ${n.lim.minPct}% (${fmt(n.minNgn)}).`];
    if (n.left > 0 && !gbOpen()) return [false, `${pctText(bpOf(n.left, price))}% is still to share out. Split it, or leave it open for others.`];
    if (gbOpen() && n.left <= 0) return [false, 'Nothing is left open yet. Lower a share to leave room for others.'];
    if (gbOpen() && n.left < n.minNgn) return [false, `Leave at least ${n.lim.minPct}% open, or share it out.`];
    if (n.problem) return [false, n.problem];
    return [true, gbOpen() ? `${pctText(bpOf(n.left, price))}% open for others to join, from ${fmt(n.minNgn)} each.` : 'The shares add up to 100%.'];
  }
  function allocBar(n, dark = false) {
    const price = n.a.price_ngn;
    const segs = n.amounts.map((amt, i) => (amt > 0 ? `<span style="width:${Math.min(amt, price) / price * 100}%;background:${ALLOC_COLORS[i % ALLOC_COLORS.length]}" title="Person ${i + 1}: ${pctText(bpOf(amt, price))}%"></span>` : '')).join('');
    const rest = n.left > 0 ? `<span class="${gbOpen() ? 'is-open' : 'is-empty'}" style="width:${n.left / price * 100}%"></span>` : '';
    return `<div class="alloc-bar${dark ? ' is-dark' : ''}${n.set > price ? ' is-over' : ''}">${segs}${rest}</div>`;
  }
  function renderAlloc() {
    const box = $('#gb-alloc');
    const n = groupNumbers();
    box.hidden = !n?.custom;
    if (box.hidden) return;
    const price = n.a.price_ngn;
    const [ok, status] = allocStatus(n);
    const canSplit = splitRestTargets(n).length > 0 && price - n.amounts.reduce((s, x, i) => s + (splitRestTargets(n).includes(i) ? 0 : x), 0) > 0;
    box.innerHTML = `<div class="alloc-top">
        <p class="alloc-line"><b>${pctText(bpOf(Math.min(n.set, price), price))}%</b> of 100% taken${n.left > 0 ? `<span> · ${pctText(bpOf(n.left, price))}% ${gbOpen() ? 'open for others' : 'left'} (${money(n.left)})</span>` : ''}</p>
        <button type="button" class="btn btn-ghost btn-sm" data-action="gb-split-rest"${canSplit ? '' : ' disabled'}><i data-lucide="equal"></i>Split the rest equally</button>
      </div>
      ${allocBar(n)}
      <p class="alloc-status ${ok ? 'is-ok' : 'is-warn'}"><i data-lucide="${ok ? 'circle-check' : 'circle-alert'}"></i><span>${esc(status)}</span></p>`;
    icons(box);
  }

  /* Phones get a guided 2-step wizard; wider screens show both steps side by side. */
  const isPhone = () => window.matchMedia('(max-width: 768px)').matches;
  function setGbStep(step, scroll = true) {
    state.groupBuy.step = step;
    const form = $('#gb-form');
    form.dataset.step = String(step);
    $('#gb-step-label').textContent = `Step ${step} of 2`;
    $('#gb-step-name').textContent = step === 1 ? 'Pick animal, shares & your details' : 'Photo check, addresses & remarks';
    if (step === 2) {
      renderGbSummary();
      const first = $('#gb-participants .p-row [name="name"]');
      const org = form.organiser_name.value.trim();
      if (first && !first.value.trim() && org) first.value = org;
    }
    if (scroll && isPhone()) scrollToEl(form);
  }

  /* Live split status above "Who's sharing?" (desktop and phone step 2 alike). */
  function renderGbSummary() {
    const n = groupNumbers();
    const box = $('#gb-summary');
    if (!n) {
      box.innerHTML = '<p class="gb-sum-empty"><i data-lucide="info"></i>Choose an available animal in step 1 to see your split here.</p>';
      icons(box);
      return;
    }
    box.innerHTML = `<div class="gb-sum-media">${img(n.a.images.profile, n.a.name, n.a.category === 'Rare Goats' ? 'goat' : 'ram', n.a.id, '', n.a.id)}</div>
      <div class="min-w-0 flex-1">
        <p class="gb-sum-tag">${esc(n.a.id)} · Your split</p>
        <p class="gb-sum-name">${esc(n.a.name)} <span>· ${n.a.weight_kg}kg</span></p>
        ${n.custom ? `<p class="gb-sum-price">${money(n.a.price_ngn, 'font-bold text-forest')} <span>· custom shares</span></p>
        <p class="gb-sum-meta">${pctText(bpOf(Math.min(n.set, n.a.price_ngn), n.a.price_ngn))}% taken${n.left > 0 ? ` · ${pctText(bpOf(n.left, n.a.price_ngn))}% ${gbOpen() ? 'open for others' : 'left'}` : ''} · ≈ ${(n.meatTotal / 10).toFixed(1)} kg meat per 10%</p>`
    : `<p class="gb-sum-price">${money(n.per, 'font-bold text-forest')} <span>/ person × ${n.shares} shares</span></p>
        <p class="gb-sum-meta">Total ${money(n.a.price_ngn, 'font-semibold text-forest')}${n.organiser !== n.per ? ` · organiser pays ${money(n.organiser, 'font-semibold text-forest')}` : ''} · ≈ ${n.meat.toFixed(1)} kg meat per share</p>`}
      </div>
      <button type="button" class="btn btn-ghost btn-sm shrink-0 !px-3 self-start gb-edit" data-action="gb-back" aria-label="Change animal or shares" title="Change animal or shares"><i data-lucide="pencil"></i></button>`;
    icons(box);
  }

  /* Same validity test checkForm applies, without touching the UI. */
  function formOk(root) {
    $$('input[type="tel"]', root).forEach((el) => {
      const digits = el.value.replace(/\D/g, '').length;
      el.setCustomValidity(el.value && (digits < 7 || digits > 15 || /[^0-9+()\s-]/.test(el.value)) ? 'Enter a valid phone number' : '');
    });
    return $$('input, select, textarea', root).every((el) => el.disabled || el.closest('[hidden]') || el.checkValidity());
  }

  function groupNumbers() {
    const a = findAnimal(state.groupBuy.animalId);
    if (!a) return null;
    const shares = state.groupBuy.shares;
    const dressing = meta().dressing_pct[a.category] ?? 0.48;
    const split = Rules.splitShares(a.price_ngn, shares);
    const base = { a, shares, dressing, per: split.per, organiser: split.organiser, meat: round1(a.weight_kg * dressing / shares), meatTotal: round1(a.weight_kg * dressing), custom: gbCustom() };
    if (!base.custom) return base;
    const lim = Rules.groupRules(meta());
    const price = a.price_ngn;
    const amounts = gbAmounts(price);
    const set = amounts.reduce((s, x) => s + x, 0);
    const left = price - set;
    const open = gbOpen() ? Math.max(0, left) : 0;
    return { ...base, lim, amounts, set, left, open, minNgn: Rules.minShareNgn(price, lim.minPct), problem: Rules.customSplitProblem(price, amounts, open, lim.minPct, lim.hi) };
  }

  /* Custom shares in the dark calculation card: what's set, what's left or open, and meat per 10%. */
  function customCalcHtml(n) {
    const price = n.a.price_ngn;
    return `
      <div class="mt-4">
        <div class="calc-row"><span class="text-ivory/70">Total price</span>${money(price, 'font-bold text-lg')}</div>
        <div class="calc-row"><span class="text-ivory/70">Shares set</span><span class="text-right">${money(Math.min(n.set, price), 'calc-big')}<br><span class="text-xs text-ivory/50">${pctText(bpOf(Math.min(n.set, price), price))}% across ${n.shares} ${n.shares === 1 ? 'person' : 'people'}</span></span></div>
        ${n.left > 0 ? `<div class="calc-row"><span class="text-ivory/70">${gbOpen() ? 'Open for others to join' : 'Still to share out'}</span><span class="text-right font-bold">${money(n.left)}<br><span class="text-xs text-ivory/50 font-normal">${pctText(bpOf(n.left, price))}% · from ${fmt(n.minNgn)} a person</span></span></div>` : ''}
        <div class="calc-row"><span class="text-ivory/70">Meat follows money</span><span class="font-display text-3xl text-ivory">${(n.meatTotal / 10).toFixed(1)}<span class="text-base text-ivory/60"> kg per 10%</span></span></div>
      </div>
      ${allocBar(n, true)}
      <p class="text-xs text-ivory/60 mt-4 leading-relaxed">From a ${Math.round(n.dressing * 100)}% dressing yield on ${n.a.weight_kg}kg verified live weight (≈ ${n.meatTotal.toFixed(1)} kg of meat in all). Each share is weighed to its part on a calibrated scale and vacuum-packed.</p>`;
  }

  function renderGroupCalc(skip = document.activeElement) {
    const n = groupNumbers();
    const el = $('#gb-calc');
    renderGbSummary();
    syncShareFields(skip);
    renderAlloc();
    if (!n) { el.innerHTML = '<p class="font-display text-2xl">No animal selected</p><p class="text-ivory/70 mt-2">Choose an available animal to see the split.</p>'; return; }
    if (n.custom) {
      el.innerHTML = `<p class="eyebrow text-gold-300"><span class="eyebrow-line"></span>Live split calculation · custom shares</p>
        <p class="font-display text-2xl mt-3">${esc(n.a.name)} <span class="text-ivory/50 text-lg">· ${n.a.id}</span></p>${customCalcHtml(n)}`;
      return;
    }
    el.innerHTML = `
      <p class="eyebrow text-gold-300"><span class="eyebrow-line"></span>Live split calculation</p>
      <p class="font-display text-2xl mt-3">${esc(n.a.name)} <span class="text-ivory/50 text-lg">· ${n.a.id}</span></p>
      <div class="mt-4">
        <div class="calc-row"><span class="text-ivory/70">Total price</span>${money(n.a.price_ngn, 'font-bold text-lg')}</div>
        <div class="calc-row"><span class="text-ivory/70">Exact cost per person</span><span class="text-right">${money(n.per, 'calc-big')}<br><span class="text-xs text-ivory/50">${n.shares} people sharing</span></span></div>
        ${n.organiser !== n.per ? `<div class="calc-row"><span class="text-ivory/70">Organiser's share</span><span class="text-right font-bold">${money(n.organiser)}<br><span class="text-xs text-ivory/50 font-normal">covers the ${money(n.organiser - n.per)} rounding, so the group pays exactly ${money(n.a.price_ngn)}</span></span></div>` : ''}
        <div class="calc-row"><span class="text-ivory/70">Est. dressed meat share</span><span class="font-display text-3xl text-ivory">${n.meat.toFixed(1)}<span class="text-base text-ivory/60"> kg each</span></span></div>
      </div>
      <div class="portion-dots" aria-hidden="true">${Array.from({ length: n.shares }, (_, i) => `<span style="animation-delay:${i * 40}ms">${i + 1}</span>`).join('')}</div>
      <p class="text-xs text-ivory/60 mt-4 leading-relaxed">Based on a ${Math.round(n.dressing * 100)}% dressing yield from ${n.a.weight_kg}kg verified live weight. Every share is weighed equally on a calibrated scale and hygienically vacuum-packed before dispatch.</p>`;
  }

  function renderParticipants() {
    const wrap = $('#gb-participants');
    const existing = $$('.p-row', wrap).map((row) => formValues(row));
    const custom = gbCustom();
    wrap.innerHTML = Array.from({ length: state.groupBuy.shares }, (_, i) => {
      const v = existing[i] || {};
      const pickup = v.fulfilment === 'pickup';
      return `<div class="p-row${custom ? ' is-custom' : ''}${pickup ? ' is-pickup' : ''}" data-row="${i}" style="animation-delay:${i * 30}ms">
        <div class="p-num"><span class="p-num-n">${i + 1}</span><span class="p-num-label">Person ${i + 1}${i === 0 ? ' · Organiser' : ''}</span></div>
        <label class="p-field p-name"><span class="p-label">Name</span><input class="input" name="name" required minlength="2" maxlength="80" placeholder="${i === 0 ? 'Your name (organiser)' : 'Name'}" aria-label="Participant ${i + 1} name" value="${esc(v.name)}"></label>
        <div class="p-field p-handover"><span class="p-label">Delivery or pickup</span>
          <div class="seg seg-handover" role="radiogroup" aria-label="Participant ${i + 1}: delivery or pickup">
            <button type="button" role="radio" data-fulfil="delivery" aria-checked="${!pickup}"><i data-lucide="truck"></i>Delivery</button>
            <button type="button" role="radio" data-fulfil="pickup" aria-checked="${pickup}"><i data-lucide="store"></i>Pickup</button>
          </div>
          <input type="hidden" name="fulfilment" value="${pickup ? 'pickup' : 'delivery'}"></div>
        <label class="p-field p-address"${pickup ? ' hidden' : ''}><span class="p-label">Delivery address</span><input class="input" name="address" data-lga-address required minlength="3" maxlength="200" placeholder="Street address, e.g. 14 Onike Road, Yaba" aria-label="Participant ${i + 1} delivery address" value="${esc(v.address)}"></label>
        <label class="p-field p-lga"${pickup ? ' hidden' : ''}><span class="p-label">Lagos LGA</span><select class="select" name="lga" data-lga-select required aria-label="Participant ${i + 1} Lagos LGA">${lgaOptions(true)}</select><span class="hint lga-hint" data-lga-hint></span></label>
        <p class="p-pickup"${pickup ? '' : ' hidden'}><i data-lucide="store"></i><span>Collects at the Suprema front desk. We message them when their share is ready.</span></p>
        ${custom ? shareFieldHtml(i) : ''}
        <label class="p-field p-remark"><span class="p-label">Remark (optional)</span><input class="input" name="remark" maxlength="120" placeholder="Remark (optional)" title="e.g. Happy Birthday, call at the gate" aria-label="Participant ${i + 1} remark (optional)" value="${esc(v.remark)}"></label>
      </div>`;
    }).join('') + `<div class="flex justify-end"><button type="button" class="btn btn-ghost btn-sm" data-action="gb-sample"><i data-lucide="wand-sparkles"></i>Fill sample Lagos group</button></div>`;
    // Each person's LGA is picked from their address as they type (delivery is included in the split).
    $$('.p-row', wrap).forEach((row, i) => {
      const sel = $('[data-lga-select]', row);
      if (existing[i]?.lga) sel.value = existing[i].lga;
      const lga = bindLga($('[data-lga-address]', row), sel, $('[data-lga-hint]', row));
      if (!sel.value) lga.sync();
      row.syncLga = lga.sync;
    });
    icons(wrap);
    syncShareFields(null);
    renderAlloc();
  }

  /* Demo shares: with the rest open, the organiser takes the most and leaves about 30% for others;
     otherwise "I pay 50%, the others split the rest" (equal shares from 7 people up). `equal` starts over evenly. */
  function sampleShares(equal = false) {
    const a = findAnimal(state.groupBuy.animalId);
    if (!a) return;
    const k = state.groupBuy.shares;
    if (gbOpen()) state.groupBuy.rows = Array.from({ length: k }, (_, i) => ({ unit: 'pct', bp: i === 0 ? Math.max(1000, 7000 - 1000 * (k - 1)) : 1000 }));
    else if (!equal && k >= 2 && k <= 6) { state.groupBuy.rows = [{ unit: 'pct', bp: 5000 }]; splitRestEqually(); return; }
    else { const split = Rules.splitShares(a.price_ngn, k); state.groupBuy.rows = Array.from({ length: k }, (_, i) => ({ unit: 'ngn', ngn: i === 0 ? split.organiser : split.per })); }
    renderGroupCalc(null);
  }

  /* Delivery or pickup, per person: pickup needs no address. */
  function setFulfilment(row, mode) {
    const pickup = mode === 'pickup';
    $$('[data-fulfil]', row).forEach((b) => b.setAttribute('aria-checked', String(b.dataset.fulfil === mode)));
    $('[name="fulfilment"]', row).value = mode;
    $('.p-address', row).hidden = pickup;
    $('.p-lga', row).hidden = pickup;
    $('.p-pickup', row).hidden = !pickup;
    row.classList.toggle('is-pickup', pickup);
    $$('.is-invalid', row).forEach((el) => { if (el.closest('[hidden]')) el.classList.remove('is-invalid'); });
  }

  /* ------------------------------------------------ shared split page + demo payments
     The share link carries the split itself (animal, amounts, first names and LGAs; never addresses or
     phone numbers), so it opens on any phone, even one that has never seen this split. */
  const b64url = {
    enc(str) { let bin = ''; new TextEncoder().encode(str).forEach((b) => { bin += String.fromCharCode(b); }); return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); },
    dec(str) { const bin = atob(str.replace(/-/g, '+').replace(/_/g, '/')); return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0))); },
  };
  /* Link format v2 carries each person's amount, meat and handover, plus the open part; v1 links (equal
     splits from before custom shares) still open. A split with an open part goes out to strangers, so
     its link and page show first names and an initial only. */
  const TITLE_WORDS = /^(the|mr|mrs|ms|miss|dr|chief|alhaji|alhaja|pastor|engr|prof|mama|baba|aunty|uncle|&|and)\.?$/i;
  function shortName(name) {
    const words = String(name || '').trim().split(/\s+/).filter(Boolean);
    const core = words.filter((w) => !TITLE_WORDS.test(w));
    const use = core.length ? core : words;
    return use.length > 1 ? `${use[0]} ${use[use.length - 1][0].toUpperCase()}.` : (use[0] || '');
  }
  const isOpenSplit = (gb) => (gb.open_ngn || 0) > 0;
  const shownName = (gb, name) => (isOpenSplit(gb) ? shortName(name) : name);
  const meatTotalOf = (gb) => gb.meat_total_kg || round1((Number(gb.meat_share_kg) || 0) * gb.participants.length);
  const pctOfTotal = (amt, total) => pctText(bpOf(amt, total));
  const fmtWhen = (iso) => new Intl.DateTimeFormat('en-GB', { timeZone: LAGOS_TZ, weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true }).format(new Date(iso));
  const shareAmount = (gb, share) => Rules.shareAmountNgn(gb, share);

  const splitPayload = (gb) => {
    const pub = isOpenSplit(gb);
    return b64url.enc(JSON.stringify({
      v: 2, a: gb.animal_id, s: gb.participants.length, t: gb.total_ngn, p: gb.per_person_ngn, o: gb.organiser_share_ngn || gb.per_person_ngn, m: gb.meat_share_kg,
      mt: gb.meat_total_kg || 0, sm: gb.split_mode === 'custom' ? 'c' : 'e', op: gb.open_ngn || 0, u: gb.open_until || '',
      n: gb.participants.map((x) => String(pub ? shortName(x.name) : x.name || '').slice(0, 32)), l: gb.participants.map((x) => x.lga || ''),
      x: gb.participants.map((_, i) => shareAmount(gb, i + 1)), k: gb.participants.map((x) => Number(x.meat_kg ?? gb.meat_share_kg) || 0),
      f: gb.participants.map((x) => (x.fulfilment === 'pickup' ? 'p' : 'd')), j: gb.participants.map((x) => (x.joined ? 1 : 0)),
    }));
  };
  const splitLink = (gb) => siteLink(`split/${gb.code}/${splitPayload(gb)}`);
  function splitFromPayload(code, payload) {
    if (!payload || payload.length > 4096 || !/^SUP-[A-Z0-9]{4}$/i.test(code)) return null;
    try {
      const x = JSON.parse(b64url.dec(payload));
      if (!x || typeof x !== 'object' || ![1, 2].includes(x.v) || typeof x.a !== 'string' || !x.a || x.a.length > 16) return null;
      const okMoney = (n) => Number.isSafeInteger(n) && n >= 0 && n <= 100000000;
      const okKg = (n) => Number.isFinite(n) && n >= 0 && n <= 1000;
      if (![x.p, x.o, x.t].every(okMoney) || !(x.t > 0) || !okKg(x.m) || !Number.isInteger(x.s) || x.s < (x.v === 2 ? 1 : 2) || x.s > 10 || !Array.isArray(x.n) || x.n.length !== x.s) return null;
      const list = (k) => (x.v === 2 && Array.isArray(x[k]) && x[k].length === x.s ? x[k] : null);
      const amounts = list('x');
      const meats = list('k');
      if (x.v === 2) {
        // A v2 link always carries every amount, and they plus the open part make exactly the price.
        const open = x.op ?? 0;
        if (!amounts || !amounts.every((n) => okMoney(n) && n > 0) || !okMoney(open) || amounts.reduce((s, n) => s + n, 0) + open !== x.t) return null;
        if ((meats && !meats.every(okKg)) || !okKg(x.mt ?? 0) || !['c', 'e', undefined].includes(x.sm)) return null;
        if (x.u && (typeof x.u !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(x.u) || Number.isNaN(Date.parse(x.u)))) return null;
      }
      const lgas = Array.isArray(x.l) ? x.l : [];
      const handover = list('f') || [];
      const joined = list('j') || [];
      const a = findAnimal(x.a);
      return { code: code.toUpperCase(), animal_id: x.a, animal_name: a ? a.name : x.a, shares: x.s, per_person_ngn: x.p, organiser_share_ngn: x.o, total_ngn: x.t,
        meat_share_kg: x.m, meat_total_kg: x.mt || 0, split_mode: x.sm === 'c' ? 'custom' : 'equal', open_ngn: x.op || 0, open_until: x.u || '', status: 'Pending',
        participants: x.n.map((name, i) => ({ name: String(name).slice(0, 40), lga: String(lgas[i] || '').slice(0, 30), fulfilment: handover[i] === 'p' ? 'pickup' : 'delivery',
          ...(amounts ? { amount_ngn: amounts[i] } : {}), ...(meats ? { meat_kg: meats[i] } : {}), ...(joined[i] ? { joined: true } : {}) })),
        fromLink: true };
    } catch (e) { return null; }
  }
  function currentSplit() {
    const { code, payload } = state.splitView || {};
    if (!code) return null;
    const rec = state.data.group_buys.find((g) => g.code.toLowerCase() === code.toLowerCase());
    if (rec) return { ...rec, participants: rec.participants.map((x) => ({ ...x })), fromLink: false };
    const linked = payload ? splitFromPayload(code, payload) : null;
    if (!linked) return null;
    if (!LocalStore.db) LocalStore.load();
    // People who joined on this phone, then payments made on this phone, on top of what the link carries.
    const joins = (LocalStore.db.link_joins || {})[linked.code] || [];
    linked.participants = [...linked.participants, ...joins.map((p) => ({ ...p }))];
    linked.shares = linked.participants.length;
    const paid = (LocalStore.db.link_payments || {})[linked.code] || {};
    linked.participants = linked.participants.map((x, i) => ({ ...x, ...(paid[i + 1] || {}) }));
    return linked;
  }
  const initialsOf = (name) => String(name).replace(/^(mr|mrs|ms|dr|chief|alhaji|pastor|engr)\.?\s+/i, '').split(/\s+/).filter(Boolean).map((w) => w[0]).slice(0, 2).join('').toUpperCase();

  /* Paid, claimed (waiting to pay) and open always add up to the whole animal. */
  function splitProgress(gb) {
    const total = gb.total_ngn;
    const amounts = gb.participants.map((_, i) => shareAmount(gb, i + 1));
    const claimed = amounts.reduce((s, a) => s + a, 0);
    const paid = gb.participants.reduce((s, x, i) => s + (x.paid ? amounts[i] : 0), 0);
    const open = isOpenSplit(gb) ? Math.max(0, Rules.openLeftNgn(gb)) : 0;
    const expired = !!(isOpenSplit(gb) && gb.open_until && isoNow() > gb.open_until);
    return { total, claimed, paid, open, expired, people: gb.participants.length, paidCount: gb.participants.filter((x) => x.paid).length };
  }
  function progressHtml(pr) {
    const w = (amt) => `${(amt / pr.total * 100).toFixed(2)}%`;
    const waiting = Math.max(0, pr.claimed - pr.paid);
    const line = pr.open > 0
      ? `<b>${pctOfTotal(pr.claimed, pr.total)}%</b> of 100% taken · ${pctOfTotal(pr.open, pr.total)}% open (${money(pr.open)} left)`
      : `<b>100%</b> taken · ${pr.paidCount} of ${pr.people} paid`;
    return `<div class="split-progress">
      <div class="flex flex-wrap justify-between gap-x-3 gap-y-1 text-sm text-forest"><span data-split-count>${line}</span><span class="font-semibold">${money(pr.paid)} of ${money(pr.total)} paid</span></div>
      <div class="split-bar is-stacked mt-2" role="img" aria-label="${pctOfTotal(pr.paid, pr.total)}% paid, ${pctOfTotal(waiting, pr.total)}% waiting to pay, ${pctOfTotal(pr.open, pr.total)}% open">
        <span class="is-paid" style="width:${w(pr.paid)}"></span><span class="is-claimed" style="width:${w(waiting)}"></span><span class="is-open" style="width:${w(pr.open)}"></span>
      </div>
      <div class="split-key"><span><i class="k-paid"></i>Paid ${pctOfTotal(pr.paid, pr.total)}%</span><span><i class="k-claimed"></i>Waiting to pay ${pctOfTotal(waiting, pr.total)}%</span>${pr.open > 0 ? `<span><i class="k-open"></i>Open ${pctOfTotal(pr.open, pr.total)}%</span>` : ''}</div>
    </div>`;
  }
  function openCardHtml(gb, pr) {
    if (!isOpenSplit(gb) || pr.open <= 0) return '';
    const lim = Rules.groupRules(meta());
    const minNgn = Math.min(Rules.minShareNgn(gb.total_ngn, lim.minPct), pr.open);
    if (pr.expired) {
      return `<div class="split-open is-closed mt-4"><span class="split-open-icon"><i data-lucide="hourglass"></i></span><div class="min-w-0"><p class="font-bold text-forest">The open part closed ${esc(fmtWhen(gb.open_until))}</p>
        <p class="text-sm text-ink-500 mt-0.5">${pctOfTotal(pr.open, pr.total)}% wasn't taken. ${esc(firstName(shownName(gb, gb.participants[0]?.name)))} can take it, or Suprema refunds everyone who paid.</p></div></div>`;
    }
    if (pr.people >= lim.hi) return '';
    return `<div class="split-open mt-4"><span class="split-open-icon"><i data-lucide="user-plus"></i></span>
      <div class="min-w-0 flex-1"><p class="font-bold text-forest">${pctOfTotal(pr.open, pr.total)}% still open · ${money(pr.open)}</p>
        <p class="text-sm text-ink-500 mt-0.5">Anyone can take ${lim.minPct}% or more, from ${money(minNgn)} for ≈ ${Rules.shareMeatKg(meatTotalOf(gb), minNgn, gb.total_ngn).toFixed(1)} kg of meat.${gb.open_until ? ` Open until ${esc(fmtWhen(gb.open_until))}.` : ''}</p></div>
      <button type="button" class="btn btn-gold shrink-0" data-action="split-join"><i data-lucide="user-plus"></i>Join this split</button></div>`;
  }
  function splitPeopleHtml(gb) {
    return gb.participants.map((x, i) => {
      const amt = shareAmount(gb, i + 1);
      const where = x.fulfilment === 'pickup' ? 'Pickup' : x.lga ? `${esc(x.lga)} LGA` : 'Delivery';
      const meat = Number(x.meat_kg ?? gb.meat_share_kg) || 0;
      const rounding = i === 0 && gb.split_mode !== 'custom' && amt !== gb.per_person_ngn ? ' · covers the rounding' : '';
      return `<div class="split-person${x.paid ? ' is-paid' : ''}">
        <span class="role-avatar is-light">${esc(initialsOf(shownName(gb, x.name)) || '?')}</span>
        <span class="min-w-0 flex-1"><span class="font-semibold text-forest block truncate">${esc(shownName(gb, x.name))}${x.joined ? ' <span class="split-joined">joined</span>' : ''}</span>
          <span class="text-xs text-ink-500 block truncate">${i === 0 ? '<b class="text-gold-700">Organiser</b> · ' : ''}${where} · ${money(amt)} (${pctOfTotal(amt, gb.total_ngn)}%)${meat ? ` · ≈${meat.toFixed(1)}kg` : ''}${rounding}</span></span>
        ${x.paid ? '<span class="badge badge-green shrink-0"><i data-lucide="circle-check"></i>Paid</span>' : `<button type="button" class="btn btn-gold btn-sm shrink-0" data-action="split-pay" data-share="${i + 1}">Pay share</button>`}
      </div>`;
    }).join('');
  }
  function splitLiveHtml(gb) {
    const pr = splitProgress(gb);
    const done = pr.paid >= pr.total;
    return `${progressHtml(pr)}
      ${done ? '<div class="split-done mt-4"><i data-lucide="party-popper"></i><span><b>Fully paid!</b> Suprema will weigh, cut and package each share, then deliver it across Lagos or have it ready for pickup.</span></div>' : ''}
      ${openCardHtml(gb, pr)}
      <p class="label mt-6 mb-2">Who's sharing</p>
      <div class="split-people">${splitPeopleHtml(gb)}</div>`;
  }

  function openSplitPage(code, payload) {
    state.splitView = { code, payload: payload || '' };
    const gb = currentSplit();
    if (!gb) return false;
    const a = findAnimal(gb.animal_id);
    const link = splitLink(gb);
    const custom = gb.split_mode === 'custom';
    const live = splitLiveHtml(gb);
    openModal(`<div class="split-page">
      <div class="split-hero">
        <div class="split-media">${img(a?.images?.profile, gb.animal_name, a?.category === 'Rare Goats' ? 'goat' : 'ram', gb.animal_id, 'w-full h-full object-cover', a ? `${a.id}:drag` : '')}</div>
        <div class="min-w-0">
          <p class="eyebrow text-gold-300"><span class="eyebrow-line"></span>Share-a-Ram · ${esc(gb.code)}</p>
          <h3 id="modal-title" class="font-display text-3xl sm:text-4xl text-white mt-2">${esc(gb.animal_name)}</h3>
          <p class="text-ivory/75 text-sm mt-1">${esc(gb.animal_id)}${a ? ` · ${a.weight_kg}kg · vet-certified` : ''} · ${custom ? (isOpenSplit(gb) ? 'custom shares, open to join' : 'custom shares') : `shared by ${gb.shares} households`}</p>
          <div class="split-stats mt-4">${custom
            ? `<div><span>Whole animal</span><b>${money(gb.total_ngn)}</b></div><div><span>Meat in all</span><b>≈${meatTotalOf(gb).toFixed(1)}kg</b></div><div><span>Per 10%</span><b>${money(Math.round(gb.total_ngn / 10))}</b></div>`
            : `<div><span>Each share</span><b>${money(gb.per_person_ngn)}</b></div><div><span>Meat per share</span><b>≈${Number(gb.meat_share_kg).toFixed(1)}kg</b></div><div><span>Whole animal</span><b>${money(gb.total_ngn)}</b></div>`}</div>
        </div>
      </div>
      <div class="p-5 sm:p-7">
        <div data-split-live data-sig="${esc(live)}">${live}</div>
        <div class="mt-6 flex flex-wrap gap-3">
          <button type="button" class="btn btn-whatsapp" data-action="split-share-photo"><i data-lucide="image"></i>Share with photo</button>
          <a class="btn btn-outline" href="https://wa.me/?text=${encodeURIComponent(splitMessage(gb, link))}" target="_blank" rel="noopener"><i data-lucide="message-circle"></i>WhatsApp text</a>
          <button type="button" class="btn btn-outline" data-action="copy" data-copy="${esc(link)}"><i data-lucide="link"></i>Copy link</button>
        </div>
        <p class="text-xs text-ink-500 mt-5 flex items-start gap-2"><i data-lucide="info" class="w-4 h-4 shrink-0 mt-0.5"></i><span>Demo payments: no money is charged.${gb.fromLink ? ' Joins and payments made on this phone show here; with the Suprema system online, everyone in the split sees them at once.' : ''}</span></p>
      </div>
    </div>`, { size: 'md' });
    prepareShareCard(gb);
    return true;
  }

  /* Live mode polls every few seconds: someone joining or paying on another phone appears here. */
  function refreshSplitPage() {
    const box = $('#modal-body [data-split-live]');
    if (!box || $('#modal').hidden) return;
    const gb = currentSplit();
    if (!gb) return;
    const html = splitLiveHtml(gb);
    if (box.dataset.sig === html) return;
    box.dataset.sig = html;
    box.innerHTML = html;
    icons(box);
    prepareShareCard(gb);
  }

  /* -------------------------------------------- joining an open split from the link */
  function joinSizes(gb) {
    const pr = splitProgress(gb);
    const lim = Rules.groupRules(meta());
    const minNgn = Rules.minShareNgn(gb.total_ngn, lim.minPct);
    // 10% steps that leave nothing or at least the minimum for the next person, then "all that's left".
    const sizes = [];
    for (let pct = 10; pct < 100; pct += 10) {
      const amt = Rules.minShareNgn(gb.total_ngn, pct);
      if (amt < pr.open && !Rules.joinProblem(pr.open, amt, minNgn, gb.participants.length, lim.hi)) sizes.push({ amt, label: `${pct}%` });
    }
    if (!Rules.joinProblem(pr.open, pr.open, minNgn, gb.participants.length, lim.hi)) sizes.push({ amt: pr.open, label: sizes.length ? `All ${pctOfTotal(pr.open, gb.total_ngn)}%` : `${pctOfTotal(pr.open, gb.total_ngn)}%`, all: true });
    return sizes;
  }
  function openJoinSplit() {
    const gb = currentSplit();
    if (!gb) return;
    const sizes = joinSizes(gb);
    const pr = splitProgress(gb);
    if (!sizes.length || pr.expired) { toast('This split has no open part left to join.', 'error', 'circle-alert'); refreshSplitPage(); return; }
    const pick = sizes[0].amt;
    const kg = (amt) => Rules.shareMeatKg(meatTotalOf(gb), amt, gb.total_ngn).toFixed(1);
    openModal(`<div class="p-6 sm:p-8">
      <button type="button" class="text-sm font-semibold text-forest inline-flex items-center gap-1.5" data-action="split-back"><i data-lucide="arrow-left" class="w-4 h-4"></i>Back to the split</button>
      <p class="eyebrow text-gold-700 mt-5"><span class="eyebrow-line"></span>Join the split · ${esc(gb.code)}</p>
      <h3 id="modal-title" class="font-display text-3xl sm:text-4xl text-forest mt-2">Take part of ${esc(gb.animal_name)}</h3>
      <p class="text-ink-500 mt-1">${pctOfTotal(pr.open, gb.total_ngn)}% is still open. Pick your part: you pay when you join, and your meat matches what you pay.</p>
      <form id="join-form" class="mt-5" novalidate>
        <p class="label mb-2">Your part</p>
        <div class="join-sizes" role="radiogroup" aria-label="Your part">${sizes.map((s) => `<button type="button" role="radio" aria-checked="${s.amt === pick}" data-join-size="${s.amt}"><b>${s.label}</b><span>${fmt(s.amt)}</span><small>≈ ${kg(s.amt)} kg</small></button>`).join('')}</div>
        <input type="hidden" name="amount_ngn" value="${pick}">
        <div class="grid sm:grid-cols-2 gap-3 mt-5">
          <label class="field"><span class="label">Your name</span><input class="input" name="name" required minlength="2" maxlength="80" autocomplete="name" placeholder="e.g. Kemi Lawal" aria-label="Your name"></label>
          <label class="field"><span class="label">Phone / WhatsApp</span><input class="input" name="phone" type="tel" required minlength="7" maxlength="24" autocomplete="tel" placeholder="0803 000 0000" aria-label="Your phone or WhatsApp number"></label>
        </div>
        <div class="seg w-full grid grid-cols-2 mt-4" role="radiogroup" aria-label="Delivery or pickup">
          <button type="button" role="radio" class="justify-center" data-join-fulfil="delivery" aria-checked="true"><i data-lucide="truck"></i>Deliver to me</button>
          <button type="button" role="radio" class="justify-center" data-join-fulfil="pickup" aria-checked="false"><i data-lucide="store"></i>I'll pick up</button>
        </div>
        <input type="hidden" name="fulfilment" value="delivery">
        <div class="grid sm:grid-cols-2 gap-3 mt-3" data-join-address>
          <label class="field"><span class="label">Delivery address</span><input class="input" name="address" data-lga-address required minlength="3" maxlength="200" autocomplete="street-address" placeholder="e.g. 5 Awolowo Road, Ikoyi" aria-label="Delivery address"></label>
          <label class="field"><span class="label">Lagos LGA</span><select class="select" name="lga" data-lga-select required aria-label="Lagos LGA">${lgaOptions(true)}</select><span class="hint lga-hint" data-lga-hint></span></label>
        </div>
        <p class="p-pickup mt-3" data-join-pickup hidden><i data-lucide="store"></i><span>Collect at the Suprema front desk. We message you when your share is ready.</span></p>
        <p class="text-xs text-ink-500 mt-4 flex items-start gap-2"><i data-lucide="lock" class="w-4 h-4 shrink-0 mt-0.5"></i><span>Only Suprema sees your phone number and address. Others in the split see your first name and initial.</span></p>
        <div class="form-error mt-3" hidden></div>
        <button type="submit" class="btn btn-gold btn-lg btn-block mt-5"><i data-lucide="user-plus"></i>Join and pay <span data-join-total>${fmt(pick)}</span></button>
        <p class="mt-3 text-center"><button type="button" class="text-xs text-ink-500 underline underline-offset-4 hover:text-forest" data-action="join-demo">Demo autofill</button></p>
      </form>
    </div>`, { size: 'sm' });
    const form = $('#join-form');
    const lga = bindLga(form.address, form.lga, $('[data-lga-hint]', form));
    form.addEventListener('click', (e) => {
      const size = e.target.closest('[data-join-size]');
      if (size) {
        $$('[data-join-size]', form).forEach((b) => b.setAttribute('aria-checked', String(b === size)));
        form.amount_ngn.value = size.dataset.joinSize;
        $('[data-join-total]', form).textContent = fmt(Number(size.dataset.joinSize));
      }
      const how = e.target.closest('[data-join-fulfil]');
      if (how) {
        $$('[data-join-fulfil]', form).forEach((b) => b.setAttribute('aria-checked', String(b === how)));
        form.fulfilment.value = how.dataset.joinFulfil;
        $('[data-join-address]', form).hidden = how.dataset.joinFulfil === 'pickup';
        $('[data-join-pickup]', form).hidden = how.dataset.joinFulfil !== 'pickup';
      }
      if (e.target.closest('[data-action="join-demo"]')) {
        form.name.value = 'Kemi Lawal'; form.phone.value = '0809 555 0123'; form.address.value = '5 Awolowo Road, Ikoyi'; lga.sync(); clearFormError(form);
      }
    });
    form.addEventListener('submit', (e) => { e.preventDefault(); submitJoin(form); });
  }
  async function submitJoin(form) {
    if (!checkForm(form)) return;
    const gb = currentSplit();
    if (!gb) return;
    const v = formValues(form);
    const pickup = v.fulfilment === 'pickup';
    const body = { name: v.name, phone: v.phone, amount_ngn: Number(v.amount_ngn), fulfilment: pickup ? 'pickup' : 'delivery', address: pickup ? '' : v.address, lga: pickup ? '' : v.lga };
    await withBusy($('button[type="submit"]', form), async () => {
      try {
        // In live mode a split created moments ago may not have synced yet: fetch before deciding.
        let target = gb;
        if (gb.fromLink && state.live) { try { await Data.sync(); } catch (e) { /* offline: keep it on this phone */ } target = currentSplit() || gb; }
        let share;
        if (target.fromLink) { if (!LocalStore.db) LocalStore.load(); share = LocalStore.joinLinkSplit(target, body).share; }
        else { share = (await Data.joinGroupBuy(target.code, body)).share; await refreshAfterChange(); }
        toast(`You're in, ${esc(firstName(body.name))}. Now pay your part to hold it.`, 'ok', 'user-plus');
        openSharePayment(share);
      } catch (err) {
        showFormError(form, err.message);
        if (err.status === 409 && !gb.fromLink) refreshAfterChange();
      }
    });
  }

  /* ---------------------------------------------- forwarding with the animal's photo
     WhatsApp can't read a picture for one split from a single-page site, so the phone's share sheet
     gets a photo card (drawn here) along with the message and link. Where a browser can't share files,
     the card opens in a preview to save, next to the WhatsApp text. */
  const loadImage = (src) => new Promise((resolve, reject) => { const im = new Image(); im.onload = () => resolve(im); im.onerror = reject; im.src = src; });
  async function drawShareCard(gb, withPhoto = true) {
    const a = findAnimal(gb.animal_id);
    const pr = splitProgress(gb);
    const W = 1080;
    const c = document.createElement('canvas');
    c.width = W; c.height = W;
    const g = c.getContext('2d');
    try { await Promise.all([document.fonts.load('600 72px "Playfair Display"'), document.fonts.load('700 34px "Plus Jakarta Sans"'), document.fonts.load('800 26px "Plus Jakarta Sans"')]); } catch (e) { /* system fonts */ }
    g.fillStyle = '#07190F'; g.fillRect(0, 0, W, W);
    const photo = withPhoto && a?.images?.profile ? await loadImage(a.images.profile).catch(() => null) : null;
    const PH = 600;
    if (photo) {
      const s = Math.max(W / photo.naturalWidth, PH / photo.naturalHeight);
      const dw = photo.naturalWidth * s; const dh = photo.naturalHeight * s;
      g.drawImage(photo, (W - dw) / 2, (PH - dh) / 2, dw, dh);
    }
    const fade = g.createLinearGradient(0, PH - 260, 0, PH + 10);
    fade.addColorStop(0, 'rgba(7,25,15,0)'); fade.addColorStop(1, '#07190F');
    g.fillStyle = fade; g.fillRect(0, PH - 260, W, 280);
    g.fillStyle = 'rgba(7,25,15,.78)';
    g.beginPath(); g.roundRect(48, 48, 420, 64, 32); g.fill();
    g.fillStyle = '#E4CB93'; g.font = '800 26px "Plus Jakarta Sans", sans-serif'; g.textBaseline = 'middle';
    g.fillText('SUPREMA · SHARE-A-RAM', 80, 81);
    g.textBaseline = 'alphabetic';
    g.fillStyle = '#FFFFFF'; g.font = '600 72px "Playfair Display", Georgia, serif';
    g.fillText(gb.animal_name, 64, PH + 40, W - 128);
    g.fillStyle = 'rgba(249,248,244,.75)'; g.font = '600 30px "Plus Jakarta Sans", sans-serif';
    g.fillText(`${gb.animal_id}${a ? ` · ${a.weight_kg}kg · vet-certified` : ''} · ${gb.code}`, 64, PH + 92, W - 128);
    // The paid / claimed / open bar, as on the split page.
    const bx = 64; const by = PH + 140; const bw = W - 128; const bh = 26;
    g.fillStyle = 'rgba(249,248,244,.14)'; g.beginPath(); g.roundRect(bx, by, bw, bh, 13); g.fill();
    g.save(); g.beginPath(); g.roundRect(bx, by, bw, bh, 13); g.clip();
    const paidW = bw * pr.paid / pr.total; const claimW = bw * Math.max(0, pr.claimed - pr.paid) / pr.total;
    g.fillStyle = '#1E7A4C'; g.fillRect(bx, by, paidW, bh);
    g.fillStyle = '#C89B3C'; g.fillRect(bx + paidW, by, claimW, bh);
    g.restore();
    g.fillStyle = '#FFFFFF'; g.font = '700 40px "Plus Jakarta Sans", sans-serif';
    const open = pr.open > 0 && !pr.expired;
    g.fillText(open ? `${pctOfTotal(pr.claimed, pr.total)}% taken · ${pctOfTotal(pr.open, pr.total)}% still open` : `Shared by ${pr.people} · ${pr.paidCount} of ${pr.people} paid`, 64, by + 92, W - 128);
    const lim = Rules.groupRules(meta());
    const minNgn = Math.min(Rules.minShareNgn(gb.total_ngn, lim.minPct), pr.open || Infinity);
    g.fillStyle = '#E4CB93'; g.font = '700 34px "Plus Jakarta Sans", sans-serif';
    const cta = open ? `Join from ${fmt(minNgn)} for ≈ ${Rules.shareMeatKg(meatTotalOf(gb), minNgn, gb.total_ngn).toFixed(1)} kg of meat`
      : gb.split_mode === 'custom' ? `Whole animal ${fmt(gb.total_ngn)} · meat matches what you pay` : `${fmt(gb.per_person_ngn)} a share · ≈ ${Number(gb.meat_share_kg).toFixed(1)} kg each`;
    g.fillText(cta, 64, by + 148, W - 128);
    g.fillStyle = 'rgba(249,248,244,.6)'; g.font = '600 26px "Plus Jakarta Sans", sans-serif';
    g.fillText(open ? `Open the link to join and pay your part${gb.open_until ? ` · until ${fmtWhen(gb.open_until)}` : ''}` : 'Open the link to see who\'s in and pay your share', 64, W - 56, W - 128);
    const blob = await new Promise((resolve) => { try { c.toBlob(resolve, 'image/png'); } catch (e) { resolve(null); } });
    // A page opened from disk taints the canvas with its own photo: draw the card without it instead.
    if (!blob && withPhoto) return drawShareCard(gb, false);
    return blob ? new File([blob], `suprema-${gb.code.toLowerCase()}.png`, { type: 'image/png' }) : null;
  }
  // Drawn ahead of the tap, because a phone only allows the share sheet straight after a tap.
  function prepareShareCard(gb) {
    const key = JSON.stringify([gb.code, splitProgress(gb), state.currency]);
    if (state.shareCard?.key === key) return state.shareCard.ready;
    const ready = drawShareCard(gb).catch(() => null);
    state.shareCard = { key, code: gb.code, ready, file: null };
    ready.then((file) => { if (state.shareCard?.key === key) state.shareCard.file = file; });
    return ready;
  }
  async function shareSplitWithPhoto(code) {
    if (code) state.splitView = { code, payload: '' };
    const gb = currentSplit();
    if (!gb) return;
    const link = splitLink(gb);
    const text = splitMessage(gb, link);
    const file = state.shareCard?.code === gb.code && state.shareCard.file ? state.shareCard.file : await prepareShareCard(gb);
    if (file && navigator.canShare?.({ files: [file], text })) {
      try { await navigator.share({ files: [file], text }); return; } catch (e) { if (e.name === 'AbortError') return; }
    }
    openShareCardPreview(gb, file, text);
  }
  function openShareCardPreview(gb, file, text) {
    const url = file ? URL.createObjectURL(file) : '';
    openModal(`<div class="p-6 sm:p-8">
      <button type="button" class="text-sm font-semibold text-forest inline-flex items-center gap-1.5" data-action="split-back"><i data-lucide="arrow-left" class="w-4 h-4"></i>Back to the split</button>
      <p class="eyebrow text-gold-700 mt-5"><span class="eyebrow-line"></span>Photo card · ${esc(gb.code)}</p>
      <h3 id="modal-title" class="font-display text-3xl text-forest mt-2">Send it with the photo</h3>
      <p class="text-ink-500 mt-1 text-sm">Save the card, then attach it in WhatsApp with the message. On a phone, "Share with photo" sends both in one go.</p>
      ${url ? `<img src="${url}" alt="Share-a-Ram card for ${esc(gb.animal_name)}" class="share-card-img mt-5">` : '<p class="form-error mt-4">The photo card could not be drawn in this browser.</p>'}
      <div class="mt-5 flex flex-wrap gap-3">
        ${url ? `<a class="btn btn-forest" href="${url}" download="${esc(file.name)}"><i data-lucide="download"></i>Save photo</a>` : ''}
        <a class="btn btn-whatsapp" href="https://wa.me/?text=${encodeURIComponent(text)}" target="_blank" rel="noopener"><i data-lucide="message-circle"></i>Open WhatsApp</a>
      </div>
    </div>`, { size: 'sm', onClose: () => { if (url) setTimeout(() => URL.revokeObjectURL(url), 1000); } });
  }

  function openSharePayment(share, method = 'card') {
    const gb = currentSplit();
    if (!gb) return;
    const person = gb.participants[share - 1];
    const amount = shareAmount(gb, share);
    const ref = `${gb.code}-${share}`;
    const body = {
      card: `<div class="pay-card"><span class="pay-chip"></span><p class="pay-number">4242 4242 4242 4242</p><div class="flex justify-between text-xs mt-3 uppercase tracking-wider"><span class="truncate">${esc(person.name)}</span><span>12/29</span></div></div>
        <p class="text-xs text-ink-500 mt-3">A demo card is filled in for you. Nothing is charged and no card details are collected.</p>`,
      transfer: `<dl class="kv"><dt>Bank</dt><dd>Demo Bank</dd><dt>Account name</dt><dd>Suprema Livestock &amp; Genetics</dd><dt>Account number</dt><dd class="font-mono">0123456789</dd><dt>Amount</dt><dd>${money(amount)}</dd><dt>Reference</dt><dd class="font-mono">${esc(ref)}</dd></dl>
        <p class="text-xs text-ink-500 mt-3">Demo account details: please don't send real money.</p>`,
      ussd: `<p class="text-sm text-ink-500">Dial this code on your phone</p><p class="big-code mt-1">*000*${amount}#</p><p class="text-xs text-ink-500 mt-2">Demo code: it doesn't work on a real phone line.</p>`,
    }[method];
    const cta = { card: `Pay ${fmt(amount)}`, transfer: "I've made the transfer", ussd: "I've dialled the code" }[method];
    openModal(`<div class="p-6 sm:p-8">
      <button type="button" class="text-sm font-semibold text-forest inline-flex items-center gap-1.5" data-action="split-back"><i data-lucide="arrow-left" class="w-4 h-4"></i>Back to the split</button>
      <p class="eyebrow text-gold-700 mt-5"><span class="eyebrow-line"></span>Pay your share · ${esc(gb.code)}</p>
      <h3 id="modal-title" class="font-display text-4xl text-forest mt-2">${money(amount)}</h3>
      <p class="text-ink-500 mt-1">${gb.split_mode === 'custom' ? `${pctOfTotal(amount, gb.total_ngn)}% · ≈${(Number(person.meat_kg) || 0).toFixed(1)}kg` : `Share ${share} of ${gb.shares}`} · ${esc(shownName(gb, person.name))} · ${esc(gb.animal_name)}</p>
      <div class="seg w-full grid grid-cols-3 mt-5" role="radiogroup" aria-label="Payment method">
        ${[['card', 'credit-card', 'Card'], ['transfer', 'landmark', 'Transfer'], ['ussd', 'smartphone', 'USSD']].map(([id, icon, label]) => `<button type="button" role="radio" class="justify-center" aria-checked="${id === method}" data-action="split-method" data-share="${share}" data-method="${id}"><i data-lucide="${icon}"></i>${label}</button>`).join('')}
      </div>
      <div class="mt-5">${body}</div>
      <div class="form-error mt-4" hidden></div>
      <button type="button" class="btn btn-gold btn-lg btn-block mt-6" data-action="split-pay-confirm" data-share="${share}" data-method="${method}"><i data-lucide="lock"></i>${cta}</button>
      <p class="text-xs text-ink-500 mt-3 text-center">Demo payment · no money moves</p>
    </div>`, { size: 'sm' });
  }

  async function confirmSharePayment(btn, share, method) {
    const gb = currentSplit();
    if (!gb) return;
    await withBusy(btn, async () => {
      try {
        await new Promise((r) => setTimeout(r, 1100)); // the "processing" moment a real gateway would have
        if ($('#modal').hidden || state.splitView?.code !== gb.code) return; // closed meanwhile: no payment
        // In live mode a split created moments ago may not have synced yet: fetch before deciding.
        let target = gb;
        if (gb.fromLink && state.live) { try { await Data.sync(); } catch (e) { /* offline: keep it on this phone */ } target = currentSplit() || gb; }
        let res;
        if (target.fromLink) { if (!LocalStore.db) LocalStore.load(); res = LocalStore.payLinkShare(target, share, method); }
        else { res = await Data.payGroupShare(target.code, share, method); await refreshAfterChange(); }
        const pay = res.payment;
        openModal(`<div class="p-7 sm:p-9 text-center">
          <div class="success-ring !w-24 !h-24"><i data-lucide="check"></i></div>
          <p class="eyebrow text-gold-700 mt-6 justify-center"><span class="eyebrow-line"></span>Payment received<span class="eyebrow-line"></span></p>
          <h3 id="modal-title" class="font-display text-4xl text-forest mt-2">${money(pay.amount_ngn)}</h3>
          <p class="text-ink-500 mt-2">Thank you, ${esc(firstName(pay.name))}. Your share of ${esc(gb.animal_name)} is paid.</p>
          <dl class="kv text-left mt-6 max-w-sm mx-auto"><dt>Receipt</dt><dd class="font-mono">${esc(pay.ref)}</dd><dt>Split</dt><dd>${esc(gb.code)} · ${gb.split_mode === 'custom' ? `${pctOfTotal(pay.amount_ngn, gb.total_ngn)}% share` : `share ${pay.share} of ${gb.shares}`}</dd><dt>Method</dt><dd>${{ card: 'Card', transfer: 'Bank transfer', ussd: 'USSD' }[pay.method]} (demo)</dd></dl>
          <button type="button" class="btn btn-forest btn-lg mt-7" data-action="split-back"><i data-lucide="users"></i>Back to the split</button>
        </div>`, { size: 'sm' });
        toast(`<strong>${esc(pay.ref)}</strong>: ${esc(firstName(pay.name))} paid ${fmt(pay.amount_ngn)} for ${esc(gb.code)}.`, 'ok', 'wallet');
      } catch (err) {
        showFormError($('#modal-body'), err.message);
        if (err.status === 409 && !gb.fromLink) refreshAfterChange();
      }
    });
  }

  /* The WhatsApp text: an invite for a closed split, a broadcast (groups, Status) while part is open. */
  function splitMessage(gb, url) {
    const a = findAnimal(gb.animal_id);
    const pr = splitProgress(gb);
    const head = `*${gb.animal_id} ${gb.animal_name}*${a ? ` (${a.weight_kg}kg, vet-certified)` : ''}`;
    if (pr.open > 0 && !pr.expired) {
      const lim = Rules.groupRules(meta());
      const minNgn = Math.min(Rules.minShareNgn(gb.total_ngn, lim.minPct), pr.open);
      return [
        `🐏 *Suprema Share-a-Ram*: join our split!`,
        ``,
        `${head}: *${pctOfTotal(pr.claimed, pr.total)}% taken, ${pctOfTotal(pr.open, pr.total)}% still open*.`,
        ``,
        `• Take ${lim.minPct}% or more: from *${fmt(minNgn)}*, or *${fmt(pr.open)}* for all that's left`,
        `• Your meat matches what you pay: about *${(meatTotalOf(gb) / 10).toFixed(1)}kg* per 10%`,
        `• Delivered to your address in Lagos, or pick up at Suprema`,
        ...(gb.open_until ? [`• Open until ${fmtWhen(gb.open_until)}`] : []),
        ``,
        `Join and pay your part 👉 ${url}`,
      ].join('\n');
    }
    if (gb.split_mode === 'custom') {
      return [
        `🐏 *Suprema Share-a-Ram*: you're invited!`,
        ``,
        `I've reserved ${head} for us to share:`,
        ``,
        ...gb.participants.map((x, i) => { const amt = shareAmount(gb, i + 1); return `• ${shownName(gb, x.name)}: *${fmt(amt)}* (${pctOfTotal(amt, gb.total_ngn)}%), ≈${(Number(x.meat_kg) || 0).toFixed(1)}kg, ${x.fulfilment === 'pickup' ? 'pickup' : 'delivered'}`; }),
        ``,
        `See who's in and pay your share 👉 ${url}`,
      ].join('\n');
    }
    return [
      `🐏 *Suprema Share-a-Ram*: you're invited!`,
      ``,
      `I've reserved ${head} to split ${gb.shares} ways.`,
      ``,
      `• Your share: *${fmt(gb.per_person_ngn)}*`,
      `• Est. dressed meat: *${Number(gb.meat_share_kg).toFixed(1)}kg* each, weighed equally & hygienically packaged`,
      `• Delivered to each address across Lagos, or picked up at Suprema`,
      ``,
      `See who's in and pay your share 👉 ${url}`,
    ].join('\n');
  }

  function renderSplitResult() {
    const box = $('#gb-result');
    const res = state.lastSplit;
    if (!res) { box.hidden = true; box.innerHTML = ''; return; }
    // The stored split, once synced, includes anyone who has joined or paid since.
    const gb = state.data.group_buys.find((g) => g.code === res.group_buy.code) || res.group_buy;
    const shareUrl = splitLink(gb);
    const msg = splitMessage(gb, shareUrl);
    const display = shortLink(`split/${gb.code}`) + '/…';
    const pr = splitProgress(gb);
    const summary = gb.split_mode === 'custom'
      ? `Custom shares · ${pctOfTotal(pr.claimed, pr.total)}% taken${pr.open > 0 ? ` · ${pctOfTotal(pr.open, pr.total)}% open for others` : ''} · logged live in Suprema Command`
      : `${gb.shares} shares of ${money(gb.per_person_ngn, 'font-bold text-forest')} · logged live in Suprema Command`;
    box.hidden = false;
    box.innerHTML = `
      <div class="card p-6 border-[rgba(200,155,60,.5)]">
        <div class="flex flex-wrap items-start justify-between gap-4">
          <div>
            <span class="badge badge-green"><i data-lucide="circle-check"></i>Split created &amp; animal reserved</span>
            ${res.account_saved ? '<span class="badge badge-soft ml-1"><i data-lucide="user-check"></i>Suprema account saved</span>' : ''}
            <p class="font-display text-3xl text-forest mt-3">${esc(gb.code)}</p>
            <p class="text-sm text-ink-500 mt-1">${summary}</p>
          </div>
          <button type="button" class="btn btn-ghost btn-sm" data-action="gb-new"><i data-lucide="plus"></i>Start another split</button>
        </div>
        <div class="split-link mt-5"><i data-lucide="link" class="w-4 h-4 shrink-0"></i><code>${esc(display)}</code><button type="button" class="btn btn-gold btn-sm" data-action="copy" data-copy="${esc(shareUrl)}"><i data-lucide="copy"></i>Copy link</button></div>
        <p class="label mt-6 mb-2">${pr.open > 0 ? 'WhatsApp broadcast preview · for groups and Status' : 'WhatsApp invite preview'}</p>
        <div class="wa-frame"><div class="wa-bubble">${esc(msg).replace(/\*([^*\n]+)\*/g, '<strong>$1</strong>')}<span class="wa-meta">${fmtTime(gb.created_at)}<i data-lucide="check-check"></i></span></div></div>
        <div class="mt-5 flex flex-wrap gap-3">
          <button type="button" class="btn btn-whatsapp" data-action="split-share-photo" data-code="${esc(gb.code)}"><i data-lucide="image"></i>Share with photo</button>
          <a class="btn btn-outline" href="https://wa.me/?text=${encodeURIComponent(msg)}" target="_blank" rel="noopener"><i data-lucide="message-circle"></i>WhatsApp text</a>
          <button type="button" class="btn btn-outline" data-action="copy" data-copy-message="1"><i data-lucide="copy"></i>Copy message</button>
          <button type="button" class="btn btn-forest" data-action="split-open" data-code="${esc(gb.code)}"><i data-lucide="users"></i>Open the split page</button>
        </div>
      </div>`;
    box.dataset.message = msg;
    icons(box);
  }

  /* Step 1 must be complete before step 2 (phones) or the submit (everywhere). */
  function gbStepOneOk() {
    const step1 = $('[data-gb-step="1"]');
    if (!state.groupBuy.animalId) { setGbStep(1); showFormError(step1, 'Choose an available animal first.'); return false; }
    if (!formOk(step1)) { setGbStep(1); checkForm(step1); return false; }
    clearFormError(step1);
    return true;
  }

  async function submitGroupBuy(form) {
    if (isPhone() && state.groupBuy.step === 1) { if (gbStepOneOk()) setGbStep(2); return; }
    if (!gbStepOneOk()) return;
    const step2 = $('[data-gb-step="2"]');
    if (!checkForm(step2)) return;
    const n = groupNumbers();
    if (n.custom) {
      const [ok, status] = allocStatus(n);
      if (!ok) { showFormError(step2, status); $('#gb-alloc').scrollIntoView({ block: 'center', behavior: 'smooth' }); return; }
    }
    const participants = $$('.p-row', form).map((row, i) => ({ ...formValues(row), ...(n.custom ? { amount_ngn: n.amounts[i] } : {}) }));
    const save = form.save_account.checked;
    const organiser = { name: form.organiser_name.value.trim(), phone: form.organiser_phone.value.trim(), email: save ? form.organiser_email.value.trim() : '', save_account: save };
    const payload = { animal_id: state.groupBuy.animalId, shares: state.groupBuy.shares, participants, organiser, split_mode: n.custom ? 'custom' : 'equal', open_ngn: n.custom ? n.open : 0 };
    await withBusy($('button[type="submit"]', form), async () => {
      try {
        const res = await Data.createGroupBuy(payload);
        state.lastSplit = res;
        await refreshAfterChange();
        renderSplitResult();
        scrollToEl($('#gb-result'));
        const made = res.group_buy;
        toast(`Split <strong>${esc(made.code)}</strong> created: ${made.split_mode === 'custom' ? `custom shares${made.open_ngn ? `, ${pctText(bpOf(made.open_ngn, made.total_ngn))}% open for others` : ''}` : `${made.shares} shares of ${fmt(made.per_person_ngn)}`}.${res.account_saved ? ' Your Suprema account is saved.' : ''}`, 'ok', 'users');
      } catch (err) {
        showFormError(step2, err.message);
        if (err.status === 409) refreshAfterChange();
      }
    });
  }

  /* ============================================================ AGRO-STORE */
  const tierOf = (id) => meta().pricing_modes.find((m) => m.id === id) || meta().pricing_modes[0];
  const marketOf = (p) => p.market_price_ngn || p.imported_avg_ngn || p.price_ngn;

  /* Four-step "buy more, save more" price strip; the active step glows. */
  function volumeStrip(p, units, dark = false) {
    const tiers = meta().volume_tiers;
    const active = Rules.volumePct(meta(), units);
    return `<div class="vol-strip ${dark ? 'is-dark' : ''}" aria-label="Volume pricing for ${esc(p.name)}">${tiers.map((t) => `
      <div class="vol-cell ${t.pct === active ? 'is-on' : ''}"><span class="vol-range">${esc(t.range)}</span><span class="vol-price">${money(Rules.volumePrice(p.price_ngn, t.pct))}</span><span class="vol-off">${t.pct ? `−${t.pct}%` : 'Base'}</span></div>`).join('')}</div>`;
  }

  function stockLine(p) {
    const pct = Math.min(100, Math.round(p.stock / (p.stock_target || 250) * 100));
    const low = p.stock <= (p.reorder_at ?? 60);
    return `<div class="mt-4"><div class="flex justify-between text-xs font-semibold mb-1.5"><span class="text-ink-500">In stock</span><span class="${low ? 'text-[#B45309]' : 'text-forest'}">${p.stock} ${p.unit}${p.stock === 1 ? '' : 's'}${low ? ' · low' : ''}</span></div><div class="stock-meter"><span style="width:${pct}%"></span></div></div>`;
  }

  function renderAgro() {
    const tier = tierOf(state.agroTier);
    const bulk = tier.id !== 'retail';
    $$('#agro-mode [data-agro-tier]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.agroTier === tier.id)));
    $('#agro-b2b-banner').hidden = !bulk;
    $('#agro-b2b-title').textContent = tier.id === 'bulk' ? 'Bulk pricing · 50+ units · 20% off' : 'Wholesale pricing · 10–49 units · 12% off';
    const products = state.data.agro_products;
    const flag = products.find((p) => p.flagship);
    const save = flag.imported_avg_ngn - flag.price_ngn;
    const pct = Math.round(save / flag.imported_avg_ngn * 100);
    const flagUnit = Rules.volumePrice(flag.price_ngn, Rules.volumePct(meta(), tier.min_units));
    $('#agro-flagship').innerHTML = `
      <article class="flagship">
        <div class="flagship-visual">
          <span class="badge badge-gold absolute top-6 left-6"><i data-lucide="flask-conical"></i>Suprema R&amp;D · Made in Lagos</span>
          ${saltLickSVG()}
        </div>
        <div class="p-7 lg:p-10 min-w-0">
          <p class="eyebrow text-gold-300"><span class="eyebrow-line"></span>Flagship product</p>
          <h3 class="font-display text-4xl font-semibold mt-3">${esc(flag.name)}</h3>
          <p class="text-gold-300 font-semibold mt-1">${esc(flag.short)}</p>
          <p class="text-ivory/75 mt-4 leading-relaxed">${esc(flag.description)}</p>
          <ul class="benefit-list mt-4">${flag.benefits.map((b) => `<li><i data-lucide="check"></i><span class="text-ivory/85">${esc(b)}</span></li>`).join('')}</ul>
          <div class="price-slash" role="img" aria-label="Imported market price ${fmt(flag.imported_avg_ngn)}, Suprema price ${fmt(flag.price_ngn)}: save ${fmt(save)}, ${pct}% cheaper">
            <div class="ps-row">
              <span class="ps-label">Imported market price</span>
              <div class="ps-track"><span class="ps-fill"></span><span class="ps-amount"><span class="ps-strike-wrap">${money(flag.imported_avg_ngn)}<span class="ps-strike" aria-hidden="true"></span></span></span></div>
            </div>
            <div class="ps-row">
              <span class="ps-label is-gold">Suprema price</span>
              <div class="ps-lock">
                <span class="ps-bar" style="width:${Math.max(18, 100 - pct)}%"></span>
                <span class="ps-price">${money(flag.price_ngn)}</span>
                <span class="ps-save" data-pct-label="SAVE {amt} (${pct}% CHEAPER)" data-amt="${save}">SAVE ${fmt(save)} (${pct}% CHEAPER)</span>
              </div>
            </div>
          </div>
          <p class="text-sm text-ivory/60 mt-4">Same minerals, a quarter of the price, and no waiting for imports.</p>
          <div class="mt-6 pt-6 border-t border-[rgba(249,248,244,.12)]">
            ${volumeStrip(flag, tier.min_units, true)}
            <div class="flex flex-wrap items-center gap-5 mt-5">
              <div>${money(flagUnit, 'font-display text-4xl font-semibold text-gold-300')}<span class="text-ivory/60 text-sm"> / ${flag.unit}${bulk ? ` at ${tier.range} units` : ''}</span><p class="text-xs text-ivory/50 mt-1">${flag.stock} blocks in stock</p></div>
              <div class="flex flex-wrap gap-3 ml-auto">
                ${agroCta(flag, tier, 'btn-gold btn-lg')}
                ${bulk ? `<button type="button" class="btn btn-glass" data-action="open-wholesale" data-product="${flag.id}"><i data-lucide="repeat"></i>Monthly auto-restock</button>` : ''}
              </div>
            </div>
          </div>
        </div>
      </article>`;
    $('#agro-grid').innerHTML = products.filter((p) => !p.flagship && p.section !== 'equipment').map((p) => productCard(p, tier)).join('');
    $('#equip-grid').innerHTML = products.filter((p) => p.section === 'equipment').map((p) => productCard(p, tier)).join('');
    renderAgroCalc();
    icons($('#agro-flagship'));
    icons($('#agro-grid'));
    icons($('#equip-grid'));
  }

  /* Retail buys from stock; wholesale/bulk buys too when stock covers the tier, else asks for a quote. */
  function agroCta(p, tier, cls = 'btn-forest') {
    if (!p.stock) return `<button type="button" class="btn ${cls}" disabled><i data-lucide="ban"></i>Sold out</button>`;
    if (tier.id === 'retail') return `<button type="button" class="btn ${cls}" data-action="open-agro-buy" data-id="${p.id}" data-qty="1"><i data-lucide="shopping-bag"></i>Buy</button>`;
    if (p.stock >= tier.min_units) return `<button type="button" class="btn ${cls}" data-action="open-agro-buy" data-id="${p.id}" data-qty="${tier.min_units}"><i data-lucide="shopping-bag"></i>Buy ${tier.min_units}+</button>`;
    return `<button type="button" class="btn ${cls}" data-action="open-wholesale" data-product="${p.id}" data-units="${tier.min_units}" data-frequency="One-off"><i data-lucide="file-text"></i>Request ${tier.label.toLowerCase()} order</button>`;
  }

  function productCard(p, tier) {
    const pct = Rules.volumePct(meta(), tier.min_units);
    const unit = Rules.volumePrice(p.price_ngn, pct);
    const market = marketOf(p);
    const equipment = p.section === 'equipment';
    return `<article class="card product-card">
      <div class="product-visual ${equipment ? 'is-equipment' : ''}">${productArt(p)}${pct ? `<span class="product-off">−${pct}%</span>` : ''}</div>
      <div class="p-6 flex-1 flex flex-col">
        <p class="text-[11px] font-bold tracking-[0.16em] uppercase text-gold-700">${esc(p.short)}</p>
        <h3 class="font-display text-[22px] leading-tight font-semibold text-forest mt-1.5">${esc(p.name)}</h3>
        <p class="text-sm text-ink-500 mt-2">${esc(p.description)}</p>
        <ul class="benefit-list mt-3">${p.benefits.slice(0, 2).map((b) => `<li><i data-lucide="check"></i><span>${esc(b)}</span></li>`).join('')}</ul>
        <div class="mt-auto pt-5">
          <div class="flex items-end justify-between gap-3 flex-wrap">
            <div class="min-w-0">
              <p class="text-[11px] text-ink-500 font-semibold">Market <s>${money(market)}</s>${pct ? ` · Retail <s>${money(p.price_ngn)}</s>` : ''}</p>
              ${money(unit, 'font-display text-[28px] font-semibold text-forest leading-tight')}<span class="text-ink-500 text-sm"> / ${p.unit}</span>
            </div>
            ${agroCta(p, tier)}
          </div>
          ${volumeStrip(p, tier.min_units)}
          ${stockLine(p)}
          ${tier.id !== 'retail' && !equipment ? `<button type="button" class="link-forest mt-3" data-action="open-wholesale" data-product="${p.id}" data-units="${tier.min_units}"><i data-lucide="repeat"></i>Set up monthly auto-restock</button>` : ''}
        </div>
      </div>
    </article>`;
  }

  /* "Buy More, Save More" calculator: pick any product and quantity, see the live tier price. */
  function renderAgroCalc() {
    const products = state.data.agro_products;
    if (!products.some((p) => p.id === state.calc.productId)) state.calc.productId = products[0].id;
    const p = findProduct(state.calc.productId);
    const qty = Math.min(500, Math.max(1, state.calc.qty));
    const pct = Rules.volumePct(meta(), qty);
    const unit = Rules.volumePrice(p.price_ngn, pct);
    const total = unit * qty;
    const base = p.price_ngn * qty;
    const market = marketOf(p) * qty;
    const next = meta().volume_tiers.find((t) => t.min_units > qty);
    $('#agro-calc').innerHTML = `
      <section class="calc-strip" aria-label="Buy more, save more calculator">
        <div class="calc-strip-head">
          <div><p class="eyebrow text-gold-300"><span class="eyebrow-line"></span>Buy More, Save More</p>
            <h3 class="font-display text-2xl sm:text-3xl font-semibold mt-2">The more you buy, the less you pay</h3>
            <p class="text-ivory/70 text-sm mt-1">1–4 base price · 5–9 save 5% · 10–49 wholesale 12% off · 50+ bulk 20% off. Applied automatically.</p></div>
        </div>
        <div class="calc-strip-body">
          <div class="calc-inputs">
            <label class="field"><span class="label !text-ivory/60">Product</span>
              <select class="select" data-calc-product aria-label="Calculator product">${products.map((x) => `<option value="${x.id}"${x.id === p.id ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>
            <div class="field"><span class="label !text-ivory/60">Quantity</span>
              <div class="qty-row">
                <button type="button" class="qty-btn" data-calc-step="-1" aria-label="Fewer"><i data-lucide="minus"></i></button>
                <input class="input qty-input" type="number" min="1" max="500" value="${qty}" data-calc-qty aria-label="Calculator quantity">
                <button type="button" class="qty-btn" data-calc-step="1" aria-label="More"><i data-lucide="plus"></i></button>
              </div>
              <input type="range" min="1" max="100" value="${Math.min(100, qty)}" data-calc-range class="calc-range" aria-label="Quantity slider">
            </div>
            <div class="calc-tiers">${meta().volume_tiers.map((t) => `<button type="button" class="calc-tier ${t.pct === pct ? 'is-on' : ''}" data-calc-jump="${t.min_units}"><b>${esc(t.range)}</b><span>${esc(t.label)}</span></button>`).join('')}</div>
          </div>
          <div class="calc-out" aria-live="polite">
            <div class="calc-out-row"><span>Unit price</span><strong>${money(unit)}${pct ? `<s class="calc-was">${money(p.price_ngn)}</s>` : ''}</strong></div>
            <div class="calc-out-row"><span>${qty} × ${esc(p.unit)}${qty === 1 ? '' : 's'}</span><strong class="calc-total">${money(total)}</strong></div>
            <div class="calc-save"><i data-lucide="badge-percent"></i><span>${pct ? `Volume discount saves you <b>${money(base - total)}</b> (${pct}% off).` : 'Buy 5 or more to start saving.'}</span></div>
            <div class="calc-save is-market"><i data-lucide="trending-down"></i><span><b>${money(market - total)}</b> cheaper than the outside market (${money(market)}).</span></div>
            ${next ? `<p class="text-xs text-ivory/60 mt-2">Add ${next.min_units - qty} more to unlock ${esc(next.label.toLowerCase())}.</p>` : ''}
            <div class="mt-4">${qty <= p.stock
              ? `<button type="button" class="btn btn-gold btn-block" data-action="open-agro-buy" data-id="${p.id}" data-qty="${qty}"><i data-lucide="shopping-bag"></i>Buy ${qty} now</button>`
              : `<button type="button" class="btn btn-gold btn-block" data-action="open-wholesale" data-product="${p.id}" data-units="${Math.max(10, qty)}" data-frequency="One-off"><i data-lucide="file-text"></i>Request this bulk order (${p.stock} in stock)</button>`}</div>
          </div>
        </div>
      </section>`;
    icons($('#agro-calc'));
  }

  const restockTitle = (f) => (f === 'One-off' ? 'Request a Bulk Order' : `Request ${f} Auto-Restock`);

  function openAgroBuy(id, initialQty = 1) {
    const p = findProduct(id);
    if (!p) return;
    const max = Math.min(500, p.stock);
    const st = { slot: meta().delivery_slots[1], qty: Math.min(max, Math.max(1, initialQty)) };
    const body = openModal(`
      <div class="grid md:grid-cols-[260px_1fr]">
        <div class="bg-ivory p-7 grid place-items-center md:rounded-l-[28px]"><div class="w-full max-w-[220px]">${productArt(p)}</div></div>
        <form class="p-7 space-y-5 min-w-0" id="agro-form" novalidate>
          <div>
            <p class="eyebrow text-gold-700"><span class="eyebrow-line"></span>Agro-Store · ${p.section === 'equipment' ? 'Pro Equipment' : 'Nutrition &amp; Vet'}</p>
            <h3 id="modal-title" class="font-display text-3xl font-semibold text-forest mt-2">${esc(p.name)}</h3>
            <p class="text-sm text-ink-500 mt-1">${esc(p.short)} · ${money(p.price_ngn, 'font-bold text-forest')} per ${p.unit} · ${p.stock} in stock</p>
          </div>
          <div class="field"><span class="label">Quantity</span>
            <div class="flex items-center gap-3 flex-wrap">
              <button type="button" class="btn btn-outline btn-sm !w-11 !px-0" data-qty="-1" aria-label="Decrease quantity"><i data-lucide="minus"></i></button>
              <input class="input !w-24 text-center font-bold" name="quantity" type="number" min="1" max="${max}" value="${st.qty}" required aria-label="Quantity">
              <button type="button" class="btn btn-outline btn-sm !w-11 !px-0" data-qty="1" aria-label="Increase quantity"><i data-lucide="plus"></i></button>
            </div>
            <div data-buy-strip></div>
          </div>
          <div><p class="label mb-2">Delivery</p>${deliveryFields({ mode: 'collect' })}</div>
          <div class="grid gap-4">
            <label class="field sm:max-w-[240px]"><span class="label">Date</span><input class="input" type="date" name="delivery_date" min="${lagosToday()}" value="${addDays(lagosToday(), 1)}" required aria-label="Date"></label>
            <div class="field"><span class="label">Window</span>${slotPills(st.slot)}</div>
          </div>
          <div class="grid sm:grid-cols-2 gap-4">
            <label class="field"><span class="label">Name / farm</span><input class="input" name="customer_name" required minlength="2" maxlength="80" aria-label="Name or farm"></label>
            <label class="field"><span class="label">Phone</span><input class="input" name="customer_phone" type="tel" required minlength="7" maxlength="24" aria-label="Phone"></label>
          </div>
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
      st.qty = Math.min(max, Math.max(1, parseInt(form.quantity.value, 10) || 1));
      const pct = Rules.volumePct(meta(), st.qty);
      const unit = Rules.volumePrice(p.price_ngn, pct);
      const zone = deliveryZone(form.delivery_zone.value);
      $('[data-buy-strip]', form).innerHTML = volumeStrip(p, st.qty);
      const market = marketOf(p) * st.qty;
      $('#agro-summary', form).innerHTML = `
        <div class="summary-line"><span>${esc(p.name)} × ${st.qty} @ ${money(unit)}</span><strong>${money(unit * st.qty)}</strong></div>
        ${pct ? `<div class="summary-line"><span>Volume discount (${pct}% off ${money(p.price_ngn)})</span><strong class="!text-[#14653D]">−${money((p.price_ngn - unit) * st.qty)}</strong></div>` : ''}
        ${deliverySummaryLine(zone)}
        <div class="summary-total"><span class="font-bold text-forest">Total</span><span class="amount">${moneySum([unit * st.qty, zone.fee_ngn])}</span></div>
        <p class="text-xs text-[#14653D] font-semibold mt-2 flex items-center gap-1.5"><i data-lucide="trending-down" class="w-4 h-4"></i>${money(market - unit * st.qty)} cheaper than the outside market</p>`;
      icons($('#agro-summary', form));
    };
    const dl = bindDelivery(form, summary);
    form.addEventListener('input', summary);
    form.addEventListener('click', (e) => {
      const q = e.target.closest('[data-qty]');
      if (q) { form.quantity.value = Math.min(max, Math.max(1, (parseInt(form.quantity.value, 10) || 1) + Number(q.dataset.qty))); summary(); }
      const s = e.target.closest('[data-slot]');
      if (s) { st.slot = s.dataset.slot; $$('[data-slot]', form).forEach((b) => b.setAttribute('aria-checked', String(b === s))); }
      if (e.target.closest('[data-action="demo-fill"]')) {
        const d = nextDemoPerson();
        form.customer_name.value = d.name; form.customer_phone.value = d.phone; form.customer_address.value = d.address;
        dl.sync(); summary();
        clearFormError(form);
      }
    });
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
          toast(`<strong>${esc(res.order.ref)}</strong>: ${st.qty} × ${esc(p.name)} ordered${res.order.discount_pct ? ` at ${res.order.discount_pct}% off` : ''}. Stock updated live.`, 'ok', 'package');
        } catch (err) { showFormError(form, err.message); if (err.status === 409) refreshAfterChange(); }
      });
    });
  }

  function openWholesale(productId, units = 10, frequency) {
    const products = state.data.agro_products;
    const picked = findProduct(productId);
    const st = { frequency: frequency || (picked?.section === 'equipment' ? 'One-off' : 'Monthly') };
    const startUnits = Math.max(10, Number(units) || 10);
    const section = (title, list) => `<p class="wh-section">${title}</p>${list.map((p) => `
            <div class="wh-line" data-line="${p.id}">
              <label class="flex items-center gap-3 flex-1 min-w-0 cursor-pointer">
                <input type="checkbox" class="w-5 h-5 shrink-0 accent-[#0D2B1D]" data-line-check ${p.id === productId ? 'checked' : ''} aria-label="Include ${esc(p.name)}">
                <span class="min-w-0"><span class="font-bold text-forest block leading-snug">${esc(p.name)}</span><span class="text-xs text-ink-500">${esc(p.short)} · retail ${money(p.price_ngn)}</span></span>
              </label>
              <input type="number" class="input !w-24 !h-11 text-center font-bold shrink-0" min="10" max="10000" step="1" value="${p.id === productId ? startUnits : 10}" data-line-units aria-label="${esc(p.name)} units">
              <span class="wh-line-total" data-line-total></span>
            </div>`).join('')}`;
    const body = openModal(`
      <form id="wh-form" class="p-6 sm:p-9" novalidate>
        <p class="eyebrow text-gold-700"><span class="eyebrow-line"></span>Wholesale &amp; Bulk · 10+ units</p>
        <h3 id="modal-title" class="font-display text-3xl sm:text-4xl font-semibold text-forest mt-2">${restockTitle(st.frequency)}</h3>
        <p class="text-ink-500 mt-2">Tick products and set units. 10–49 units get 12% off, 50+ get 20% off, and our fleet delivers on your schedule.</p>
        <div class="mt-6 space-y-2" id="wh-lines">
          ${section('Nutrition, meds &amp; breeding', products.filter((p) => p.section !== 'equipment'))}
          ${section('Pro livestock &amp; sports equipment', products.filter((p) => p.section === 'equipment'))}
        </div>
        <div class="mt-6 grid sm:grid-cols-2 gap-4">
          <label class="field"><span class="label">Farm / business name</span><input class="input" name="business_name" required minlength="2" maxlength="100" aria-label="Farm or business name"></label>
          <label class="field"><span class="label">Contact person</span><input class="input" name="contact_name" required minlength="2" maxlength="80" aria-label="Contact person"></label>
          <label class="field"><span class="label">Phone / WhatsApp</span><input class="input" name="phone" type="tel" required minlength="7" maxlength="24" aria-label="Phone"></label>
          <label class="field"><span class="label">Email <span class="normal-case tracking-normal font-medium">(optional)</span></span><input class="input" name="email" type="email" maxlength="120"></label>
          <div class="field"><span class="label">How often?</span>
            <div class="seg w-full grid grid-cols-4" role="radiogroup" aria-label="Frequency">${meta().wholesale_frequencies.map((f) => `<button type="button" role="radio" data-frequency="${f}" aria-checked="${f === st.frequency}" class="justify-center !px-1 !text-[12.5px]">${f}</button>`).join('')}</div>
          </div>
        </div>
        <div class="mt-5"><p class="label mb-2">Delivery</p>${deliveryFields({ mode: 'doorstep', addressName: 'delivery_address' })}</div>
        <label class="field mt-4"><span class="label">Notes <span class="normal-case tracking-normal font-medium">(optional)</span></span><input class="input" name="notes" maxlength="300" placeholder="Herd size, delivery days, invoicing details…"></label>
        <div class="summary-box mt-6" id="wh-total" aria-live="polite"></div>
        <div class="form-error" hidden></div>
        <div class="sheet-cta mt-6 flex flex-wrap items-center gap-3">
          <button type="submit" class="btn btn-gold btn-lg"><i data-lucide="send"></i>Send Request</button>
          <button type="button" class="text-xs text-ink-500 underline underline-offset-4 hover:text-forest" data-action="demo-fill">Demo autofill</button>
        </div>
      </form>`, { size: 'md' });
    const form = $('#wh-form', body);
    const lines = () => $$('[data-line]', form).filter((row) => $('[data-line-check]', row).checked).map((row) => ({ product_id: row.dataset.line, units: parseInt($('[data-line-units]', row).value, 10) || 0 }));
    /* Every amount is shown in the chosen currency and the total is the sum of exactly those
       displayed amounts, so Items + Delivery = Estimated total always adds up on screen. */
    const recalc = () => {
      const parts = [];
      $$('[data-line]', form).forEach((row) => {
        const p = findProduct(row.dataset.line);
        const units = parseInt($('[data-line-units]', row).value, 10) || 0;
        const on = $('[data-line-check]', row).checked;
        $('[data-line-units]', row).disabled = !on;
        row.classList.toggle('is-on', on);
        if (!on) { $('[data-line-total]', row).innerHTML = '<span class="text-ink-400">Not included</span>'; return; }
        if (units < 10) { $('[data-line-total]', row).innerHTML = '<span class="text-[#9A3412] text-xs font-bold">Min. 10 units</span>'; return; }
        const pct = Rules.volumePct(meta(), units);
        const unit = Rules.volumePrice(p.price_ngn, pct);
        parts.push(unit * units);
        $('[data-line-total]', row).innerHTML = `${money(unit * units)}<span class="block text-[11px] text-ink-500 font-semibold">${money(unit)} / unit · −${pct}%</span>`;
      });
      const zone = deliveryZone(form.delivery_zone.value);
      $('#wh-total', form).innerHTML = `
        <div class="summary-line"><span>Items (${parts.length} product${parts.length === 1 ? '' : 's'})</span><strong>${moneySum(parts)}</strong></div>
        ${deliverySummaryLine(zone)}
        <div class="summary-total"><span class="font-bold text-forest">Estimated total${st.frequency === 'One-off' ? '' : ' per delivery'}</span><span class="amount">${moneySum([...parts, zone.fee_ngn])}</span></div>
        <p class="wh-equation">${moneySum(parts)} items + ${moneySum([zone.fee_ngn])} delivery = <strong>${moneySum([...parts, zone.fee_ngn])}</strong></p>`;
    };
    const dl = bindDelivery(form, recalc);
    form.addEventListener('input', recalc);
    form.addEventListener('change', recalc);
    form.addEventListener('click', (e) => {
      const f = e.target.closest('[data-frequency]');
      if (f) { st.frequency = f.dataset.frequency; $$('[data-frequency]', form).forEach((b) => b.setAttribute('aria-checked', String(b === f))); $('#modal-title').textContent = restockTitle(st.frequency); recalc(); }
      if (e.target.closest('[data-action="demo-fill"]')) {
        form.business_name.value = 'Epe Green Pastures Farm'; form.contact_name.value = 'Mr. Wale Adebanjo'; form.phone.value = '0802 555 0165';
        form.delivery_address.value = 'Km 4 Epe–Ijebu-Ode Road, Epe'; dl.setMode('doorstep'); dl.sync(); clearFormError(form); recalc();
      }
    });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!checkForm(form)) return;
      const chosen = lines();
      if (!chosen.length) { showFormError(form, 'Tick at least one product.'); return; }
      const low = chosen.find((l) => l.units < 10);
      if (low) { showFormError(form, `${findProduct(low.product_id).name}: wholesale starts at 10 units.`); return; }
      const v = formValues(form);
      withBusy($('button[type="submit"]', form), async () => {
        try {
          const res = await Data.createWholesale({ business_name: v.business_name, contact_name: v.contact_name, phone: v.phone, email: v.email, delivery_zone: v.delivery_zone, delivery_address: v.delivery_zone === 'collect' ? '' : v.delivery_address, frequency: st.frequency, lines: chosen, notes: v.notes });
          await refreshAfterChange();
          const inq = res.inquiry;
          const parts = inq.lines.map((l) => l.line_total_ngn);
          openModal(`
            <div class="p-7 sm:p-9 text-center">
              <div class="success-ring !w-24 !h-24"><i data-lucide="${inq.frequency === 'One-off' ? 'file-check' : 'repeat'}"></i></div>
              <p class="eyebrow text-gold-700 mt-6 justify-center"><span class="eyebrow-line"></span>${inq.frequency === 'One-off' ? 'Bulk order requested' : 'Auto-restock requested'}<span class="eyebrow-line"></span></p>
              <h3 id="modal-title" class="font-display text-4xl text-forest mt-2">${esc(inq.ref)}</h3>
              <p class="text-ink-500 mt-3 max-w-md mx-auto">${esc(inq.business_name)}: ${inq.frequency === 'One-off' ? 'one-off delivery' : esc(inq.frequency.toLowerCase()) + ' delivery'} to ${esc(zoneName(inq.delivery_zone))}. Our wholesale desk will call ${esc(inq.phone)} to confirm.</p>
              <div class="summary-box text-left mt-6 max-w-md mx-auto">
                ${inq.lines.map((l) => `<div class="summary-line"><span>${esc(l.name)} × ${l.units}</span><strong>${money(l.line_total_ngn)}</strong></div>`).join('')}
                <div class="summary-line"><span>${esc(deliveryLabel(inq.delivery_zone, zoneName(inq.delivery_zone)))}</span><strong>${inq.delivery_fee_ngn ? moneySum([inq.delivery_fee_ngn]) : 'Free'}</strong></div>
                <div class="summary-total"><span class="font-bold text-forest">${inq.frequency === 'One-off' ? 'Estimated total' : 'Per delivery'}</span><span class="amount">${moneySum([...parts, inq.delivery_fee_ngn])}</span></div>
              </div>
              <div class="mt-7 flex justify-center gap-3 flex-wrap"><button type="button" class="btn btn-outline" data-action="goto-mode" data-mode="command"><i data-lucide="layout-dashboard"></i>View in Command</button><button type="button" class="btn btn-forest" data-action="close-modal">Done</button></div>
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
      let camImg = $('#cam-img');
      if (camImg && camImg.tagName !== 'IMG') camImg = window.SupremaRestorePhoto(camImg, bay.image) || camImg;
      if (camImg && camImg.tagName === 'IMG') { delete camImg.dataset.retry; camImg.dataset.label = bay.label; camImg.src = bay.image; }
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
    if (state.mode !== 'storefront' || state.tab !== 'sports' || state.sportsTab !== 'gym') return;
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

  /* ========================================================= BUY & RAISE
     One planner, two homes: the storefront tab and a kiosk / front-desk modal.
     Everything is scoped to its own <form>, so both can exist at once. */
  function raisePlannerHTML(channel) {
    const prog = meta().raise_program;
    const kiosk = channel === 'Reception Kiosk';
    return `<form class="raise-planner ${kiosk ? 'is-kiosk' : ''}" data-raise-form data-channel="${channel}" novalidate>
      <div class="raise-grid">
        <div class="space-y-6 min-w-0">
          <section class="card p-6">
            <div class="step-head"><span class="step-num">1</span><div><p class="font-semibold">Pick a young starter animal</p><p class="text-sm text-ink-500">Healthy, vet-checked and affordable today.</p></div></div>
            <div class="raise-starters mt-4" role="radiogroup" aria-label="Starter animal">${prog.starters.map((s, i) => `
              <button type="button" role="radio" class="raise-starter" data-raise-starter="${s.id}" aria-checked="${i === 0}">
                <span class="raise-starter-img">${img(s.image, s.name, s.kind, s.name)}<span class="raise-age">${s.age_months} months</span></span>
                <span class="raise-starter-body"><span class="font-bold text-forest block leading-tight">${esc(s.name)}</span><span class="text-xs text-ink-500 block mt-0.5">${s.weight_kg}kg today · ${esc(s.breed)}</span><span class="block mt-1.5">${money(s.price_ngn, 'font-display text-xl font-semibold text-forest')}</span></span>
              </button>`).join('')}</div>
          </section>
          <section class="card p-6">
            <div class="step-head"><span class="step-num">2</span><div><p class="font-semibold">How long should we raise it?</p><p class="text-sm text-ink-500">We work out the ready date and expected weight for you.</p></div></div>
            <div class="raise-months mt-4" role="radiogroup" aria-label="Raising timeline" data-raise-months-wrap></div>
          </section>
          <section class="card p-6">
            <div class="step-head"><span class="step-num">3</span><div><p class="font-semibold">Choose a monthly care plan</p><p class="text-sm text-ink-500">Billed monthly. Cancel any time before the next month.</p></div></div>
            <div class="raise-plans mt-4" role="radiogroup" aria-label="Care plan">${prog.plans.map((p, i) => `
              <button type="button" role="radio" class="raise-plan ${p.id === 'champion' ? 'is-champion' : ''}" data-raise-plan="${p.id}" aria-checked="${i === 0}">
                <span class="flex items-start justify-between gap-3"><span class="font-bold text-forest text-lg">${esc(p.name)}</span>${p.id === 'champion' ? '<span class="badge badge-gold-solid"><i data-lucide="crown"></i>Best growth</span>' : ''}</span>
                <span class="block mt-1">${money(p.monthly_ngn, 'font-display text-2xl font-semibold text-forest')}<span class="text-sm text-ink-500"> / month</span></span>
                <span class="raise-includes">${p.includes.map((x) => `<span><i data-lucide="check"></i>${esc(x)}</span>`).join('')}</span>
              </button>`).join('')}</div>
          </section>
          <section class="card p-6">
            <div class="step-head"><span class="step-num">4</span><div><p class="font-semibold">Your details</p><p class="text-sm text-ink-500">We send monthly updates and the ready-date reminder here.</p></div></div>
            <div class="grid sm:grid-cols-2 gap-4 mt-4">
              <label class="field"><span class="label">Full name</span><input class="input" name="customer_name" required minlength="2" maxlength="80" autocomplete="name" aria-label="Full name"></label>
              <label class="field"><span class="label">Phone / WhatsApp</span><input class="input" name="phone" type="tel" required minlength="7" maxlength="24" autocomplete="tel" aria-label="Phone"></label>
              <label class="field"><span class="label">Email <span class="normal-case tracking-normal font-medium">(optional)</span></span><input class="input" name="email" type="email" maxlength="120" autocomplete="email" aria-label="Email"></label>
              <label class="field"><span class="label">What's it for? <span class="normal-case tracking-normal font-medium">(optional)</span></span><input class="input" name="notes" maxlength="300" placeholder="e.g. Sallah 2027, wedding, naming ceremony"></label>
            </div>
            <p class="mt-3"><button type="button" class="text-xs text-ink-500 underline underline-offset-4 hover:text-forest" data-raise-demo>Demo autofill</button></p>
            <div class="form-error" hidden></div>
            <button type="submit" class="btn btn-gold btn-lg btn-block mt-5 raise-submit"><i data-lucide="sprout"></i><span>Start my Buy &amp; Raise plan · pay <span data-raise-paytoday></span> today</span></button>
          </section>
        </div>
        <aside class="raise-summary" data-raise-summary aria-live="polite"></aside>
      </div>
    </form>`;
  }

  function bindRaisePlanner(form) {
    const prog = meta().raise_program;
    const st = { starter: prog.starters[0].id, months: 12, plan: prog.plans[0].id };
    const channel = form.dataset.channel;
    const draw = () => {
      const q = Rules.raiseQuote(meta(), st.starter, st.plan, st.months);
      const s = q.starter;
      $('[data-raise-months-wrap]', form).innerHTML = prog.timelines.map((m) => {
        const mq = Rules.raiseQuote(meta(), st.starter, st.plan, m);
        return `<button type="button" role="radio" class="raise-month" data-raise-months="${m}" aria-checked="${m === st.months}">
          <span class="font-display text-2xl font-semibold">${m}<small> months</small></span>
          <span class="text-xs block mt-1">Ready ${fmtDate(Rules.addMonths(lagosToday(), m), { month: 'short', year: 'numeric' })}</span>
          <span class="raise-month-kg">~${mq.projected_weight_kg}kg</span>
        </button>`;
      }).join('');
      const target = Rules.addMonths(lagosToday(), st.months);
      const growth = Math.round((q.projected_weight_kg - s.weight_kg) / (s.mature_kg - s.weight_kg) * 100);
      $('[data-raise-summary]', form).innerHTML = `
        <div class="raise-sum-card">
          <div class="raise-sum-media">${img(s.image, s.name, s.kind, s.name)}<span class="badge badge-gold-solid absolute top-3 left-3"><i data-lucide="sprout"></i>Buy &amp; Raise</span></div>
          <div class="p-5">
            <p class="text-[11px] font-bold tracking-[0.16em] uppercase text-gold-700">Your plan</p>
            <p class="font-display text-2xl font-semibold text-forest mt-1 leading-tight">${esc(s.name)}</p>
            <p class="text-sm text-ink-500 mt-1">${esc(q.plan.name)} · ${st.months} months</p>
            <div class="raise-growth mt-4" aria-label="Expected growth">
              <div class="flex justify-between text-xs font-bold text-ink-500"><span>Today ${s.weight_kg}kg</span><span class="text-forest">Ready ~${q.projected_weight_kg}kg</span></div>
              <div class="raise-growth-bar"><span style="width:${Math.max(8, Math.min(100, growth))}%"></span></div>
            </div>
            <div class="raise-date"><i data-lucide="calendar-heart"></i><span>Target slaughter / event day<br><strong>${fmtDate(target, { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' })}</strong></span></div>
            <div class="summary-box mt-4">
              <div class="summary-line"><span>Starter animal</span><strong>${money(q.starter_price_ngn)}</strong></div>
              <div class="summary-line"><span>First month of ${esc(q.plan.name)}</span><strong>${money(q.monthly_fee_ngn)}</strong></div>
              <div class="summary-total"><span class="font-bold text-forest">Pay today</span><span class="amount">${moneySum([q.starter_price_ngn, q.monthly_fee_ngn])}</span></div>
              <p class="text-xs text-ink-500 mt-2">Then ${money(q.monthly_fee_ngn, 'font-bold text-forest')} a month for ${st.months - 1} more months · ${moneySum([q.starter_price_ngn, q.monthly_fee_ngn * st.months], 'font-bold text-forest')} in total.</p>
            </div>
            <button type="submit" class="btn btn-gold btn-lg btn-block mt-4"><i data-lucide="sprout"></i>Start my Buy &amp; Raise plan</button>
            <p class="text-[11px] text-ink-500 mt-2 text-center">Weights are estimates from breed growth records. Your animal is vet-checked every month.</p>
          </div>
        </div>`;
      // The button under "Your details" shows what is paid today, so it always sits right after the form.
      $('[data-raise-paytoday]', form).innerHTML = moneySum([q.starter_price_ngn, q.monthly_fee_ngn]);
      icons(form);
    };
    draw();
    form.addEventListener('click', (e) => {
      const a = e.target.closest('[data-raise-starter]');
      if (a) { st.starter = a.dataset.raiseStarter; $$('[data-raise-starter]', form).forEach((b) => b.setAttribute('aria-checked', String(b === a))); draw(); return; }
      const m = e.target.closest('[data-raise-months]');
      if (m) { st.months = Number(m.dataset.raiseMonths); draw(); return; }
      const p = e.target.closest('[data-raise-plan]');
      if (p) { st.plan = p.dataset.raisePlan; $$('[data-raise-plan]', form).forEach((b) => b.setAttribute('aria-checked', String(b === p))); draw(); return; }
      if (e.target.closest('[data-raise-demo]')) {
        const d = nextDemoPerson();
        form.customer_name.value = d.name; form.phone.value = d.phone; form.email.value = d.name.toLowerCase().replace(/[^a-z]+/g, '.') + '@example.com';
        form.notes.value = 'Eid-el-Kabir 2027 family ram'; clearFormError(form);
      }
    });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!checkForm(form)) return;
      const v = formValues(form);
      // Two buttons submit this form (under the details and in the summary card): one request only.
      if (form.dataset.busy) return;
      form.dataset.busy = '1';
      Promise.resolve(withBusy(e.submitter || $('button[type="submit"]', form), async () => {
        try {
          const res = await Data.createRaisePlan({ starter_id: st.starter, months: st.months, plan_id: st.plan, customer_name: v.customer_name, phone: v.phone, email: v.email, notes: v.notes, channel });
          await refreshAfterChange();
          showRaiseSummary(form, res.raise_plan);
          toast(`Buy &amp; Raise plan <strong>${esc(res.raise_plan.ref)}</strong> started for ${esc(firstName(res.raise_plan.customer_name))}.`, 'ok', 'sprout');
        } catch (err) { showFormError(form, err.message); }
      })).finally(() => { delete form.dataset.busy; });
    });
  }

  function showRaiseSummary(form, plan) {
    const starter = meta().raise_program.starters.find((s) => s.id === plan.starter_id);
    const host = form.parentElement;
    const kiosk = form.dataset.channel === 'Reception Kiosk';
    const bills = [1, 2, 3].map((n) => Rules.addMonths(lagosDateOf(plan.created_at), n));
    host.innerHTML = `<div class="raise-done">
      <div class="raise-done-head">
        <div class="success-ring !w-20 !h-20"><i data-lucide="sprout"></i></div>
        <div class="min-w-0"><p class="eyebrow text-gold-700"><span class="eyebrow-line"></span>Subscription confirmed</p><h3 ${kiosk ? 'id="modal-title" ' : ''}class="font-display text-4xl text-forest mt-1">${esc(plan.ref)}</h3>
          <p class="text-ink-500 mt-1">Thank you, ${esc(firstName(plan.customer_name))}. We'll send your first weight &amp; photo update in a month.</p></div>
      </div>
      <div class="raise-done-grid">
        <div class="raise-done-media">${img(starter?.image, plan.starter_name, starter?.kind || 'ram', plan.starter_name)}</div>
        <dl class="kv">
          <dt>Animal</dt><dd>${esc(plan.starter_name)} · ${plan.start_weight_kg}kg today</dd>
          <dt>Care plan</dt><dd>${esc(plan.plan_name)} · ${money(plan.monthly_fee_ngn)} / month</dd>
          <dt>Raising for</dt><dd>${plan.months} months</dd>
          <dt>Ready on</dt><dd>${fmtDate(plan.target_date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</dd>
          <dt>Expected weight</dt><dd>~${plan.projected_weight_kg}kg</dd>
          <dt>Paid today</dt><dd>${money(plan.paid_today_ngn)}</dd>
          <dt>Plan total</dt><dd>${money(plan.total_ngn)}</dd>
          <dt>Next bills</dt><dd>${bills.map((b) => fmtDate(b, { day: 'numeric', month: 'short' })).join(' · ')}</dd>
        </dl>
      </div>
      <div class="mt-6 flex flex-wrap gap-3">
        ${kiosk ? '' : '<button type="button" class="btn btn-outline" data-action="goto-mode" data-mode="command"><i data-lucide="layout-dashboard"></i>See it in Suprema Command</button>'}
        <button type="button" class="btn btn-forest" data-action="raise-again"><i data-lucide="plus"></i>Start another plan</button>
        ${kiosk ? '<button type="button" class="btn btn-gold" data-action="close-modal">Done</button>' : ''}
      </div>
    </div>`;
    icons(host);
    if (!kiosk) scrollToEl(host);
  }

  function renderRaisePage() {
    const host = $('#raise-page');
    host.innerHTML = raisePlannerHTML('Storefront');
    bindRaisePlanner($('[data-raise-form]', host));
  }

  function openRaiseModal(channel = 'Reception Kiosk') {
    const body = openModal(`<div class="p-5 sm:p-8">
      <p class="eyebrow text-gold-700"><span class="eyebrow-line"></span>Buy &amp; Raise · ${channel === 'Reception Kiosk' ? 'Front desk' : 'Storefront'}</p>
      <h3 id="modal-title" class="font-display text-3xl sm:text-4xl font-semibold text-forest mt-2 pr-12">Buy young. We raise it for you.</h3>
      <p class="text-ink-500 mt-1 mb-6">A young animal at a low price today, raised at Suprema until your event day.</p>
      <div data-raise-host>${raisePlannerHTML(channel)}</div>
    </div>`, { size: 'kiosk' });
    bindRaisePlanner($('[data-raise-form]', body));
  }

  /* ===================================================== SPORTS & ARENA */
  const sportsMeta = () => meta().sports;
  const upcomingEvents = () => sportsMeta().events.filter((e) => e.date >= lagosToday()).sort((a, b) => a.date.localeCompare(b.date));
  const classById = (id) => sportsMeta().weight_classes.find((c) => c.id === id);
  function classSlots(event, classId) {
    const cap = event.classes[classId];
    const taken = cap.taken + state.data.sport_bookings.filter((b) => b.booking_type === 'entry' && b.event_id === event.id && b.weight_class === classId).length;
    return { capacity: cap.capacity, taken, left: Math.max(0, cap.capacity - taken) };
  }
  function seatSlots(event, tierId) {
    const cap = event.seats[tierId];
    const sold = cap.sold + state.data.sport_bookings.filter((b) => b.booking_type === 'spectator' && b.event_id === event.id && b.seat_tier === tierId).reduce((s, b) => s + b.seats, 0);
    return { capacity: cap.capacity, sold, left: Math.max(0, cap.capacity - sold) };
  }
  const flagLabel = (origin) => esc(origin);

  function applySportsTab() {
    const tab = SPORTS_TABS.includes(state.sportsTab) ? state.sportsTab : 'booking';
    $$('[data-sports-panel]').forEach((el) => { el.hidden = el.dataset.sportsPanel !== tab; });
    $$('[data-sports-tab]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.sportsTab === tab)));
    if (tab === 'gym') { initCamCharts(); requestAnimationFrame(resizeCharts); tickCam(); }
    const strip = $('.sub-tabs');
    const act = $('[data-sports-tab][aria-selected="true"]');
    if (strip && act && strip.scrollWidth > strip.clientWidth) strip.scrollBy({ left: act.getBoundingClientRect().left - strip.getBoundingClientRect().left - (strip.clientWidth - act.offsetWidth) / 2, behavior: 'smooth' });
  }

  function setSportsTab(tab) {
    if (!SPORTS_TABS.includes(tab)) return;
    const changed = tab !== state.sportsTab;
    state.sportsTab = tab;
    if (state.mode === 'storefront' && state.tab === 'sports') {
      try { history.replaceState(null, '', `#/storefront/sports/${tab}`); } catch (e) { /* file:// may refuse; the tab still switches */ }
      applySportsTab();
      if (changed) scrollTopHard();
    } else navigate('storefront', 'sports');
  }

  function renderSports() {
    const events = upcomingEvents();
    if (!events.some((e) => e.id === state.sports.eventId)) state.sports.eventId = events[0]?.id || null;
    const ev = events.find((e) => e.id === state.sports.eventId);
    // Hero: next event countdown.
    const next = events[0];
    $('#arena-next').innerHTML = next ? `<div class="arena-next">
      <p class="text-[11px] font-bold tracking-[0.18em] uppercase text-gold-300">Next fight night</p>
      <p class="font-display text-2xl mt-1">${esc(next.name)}</p>
      <p class="text-ivory/70 text-sm mt-1">${fmtDate(next.date, { weekday: 'long', day: 'numeric', month: 'long' })} · ${esc(next.venue)}</p>
      <div class="arena-next-stats">${sportsMeta().weight_classes.map((c) => { const sl = classSlots(next, c.id); return `<div><b class="num">${sl.left}</b><span>${esc(c.label)} slots left</span></div>`; }).join('')}<div><b class="num">${daysBetween(lagosToday(), next.date)}</b><span>days to go</span></div></div>
    </div>` : '';

    // Availability widget.
    const avail = $('#sp-availability');
    avail.innerHTML = ev ? `
      <p class="label mb-2">Event date</p>
      <div class="sp-events" role="radiogroup" aria-label="Arena event">${events.map((e) => `
        <button type="button" role="radio" class="sp-event" data-sp-event="${e.id}" aria-checked="${e.id === ev.id}">
          <span class="sp-event-date"><b>${fmtDate(e.date, { day: 'numeric' })}</b>${fmtDate(e.date, { month: 'short' })}</span>
          <span class="min-w-0"><span class="font-bold text-forest block leading-tight">${esc(e.name)}</span><span class="text-xs text-ink-500">${fmtDate(e.date, { weekday: 'long' })} · entry ${money(e.entry_fee_ngn)}</span></span>
        </button>`).join('')}</div>
      <p class="label mt-5 mb-2">Weight class</p>
      <div class="sp-classes" role="radiogroup" aria-label="Weight class">${sportsMeta().weight_classes.map((c) => {
        const sl = classSlots(ev, c.id);
        const pct = Math.round(sl.taken / sl.capacity * 100);
        return `<button type="button" role="radio" class="sp-class ${sl.left === 0 ? 'is-full' : sl.left <= 2 ? 'is-low' : ''}" data-sp-class="${c.id}" aria-checked="${c.id === state.sports.classId}">
          <span class="flex items-baseline justify-between gap-2"><span class="font-bold text-forest">${esc(c.label)}</span><span class="text-xs text-ink-500">${esc(c.range)}</span></span>
          <span class="sp-meter"><span style="width:${pct}%"></span></span>
          <span class="sp-left">${sl.left === 0 ? 'Full' : `${sl.left} of ${sl.capacity} slots left`}</span>
        </button>`;
      }).join('')}</div>
      ${spVerdict(ev)}
      <div class="sp-seats">${sportsMeta().seat_tiers.map((t) => { const sl = seatSlots(ev, t.id); return `<div><span class="text-xs text-ink-500">${esc(t.label)} · ${money(t.price_ngn)}</span><b class="num">${sl.left}</b><span class="text-xs text-ink-500">seats left</span></div>`; }).join('')}</div>`
      : '<p class="text-ink-500">No upcoming events. New fight nights are announced on @SupremaSportsArena.</p>';
    $('#sp-event-line').textContent = ev ? `${ev.name} · ${fmtDate(ev.date, { weekday: 'short', day: 'numeric', month: 'short' })} · ${ev.venue}` : 'No upcoming events';
    $('#sp-tiers').innerHTML = sportsMeta().seat_tiers.map((t) => `<button type="button" role="radio" data-sp-tier="${t.id}" aria-checked="${t.id === state.sports.tier}" class="justify-center !px-2">${esc(t.label.replace(' stand', ''))}</button>`).join('');
    updateSportsSummary();

    // Recent bookings.
    const recent = [...state.data.sport_bookings].slice(0, 5);
    $('#sp-recent').innerHTML = recent.length ? recent.map((b) => `<div class="mini-row">
      <span class="mini-icon ${b.booking_type}"><i data-lucide="${b.booking_type === 'entry' ? 'swords' : b.booking_type === 'spectator' ? 'armchair' : 'dumbbell'}"></i></span>
      <span class="min-w-0 flex-1"><span class="font-semibold text-forest block truncate">${b.booking_type === 'entry' ? `${esc(b.ram_name)} · ${esc(classById(b.weight_class)?.label || '')}` : b.booking_type === 'spectator' ? `${b.seats} ${esc(b.seat_tier)} seat${b.seats === 1 ? '' : 's'}` : `Gym · ${esc(b.ram_name)}`}</span>
        <span class="text-xs text-ink-500 block truncate">${esc(b.name)} · ${b.booking_type === 'gym' ? `${fmtDate(b.session_date, { day: 'numeric', month: 'short' })} ${esc(b.session_slot)}` : esc(b.event_name)} · ${ago(b.created_at)}</span></span>
      <span class="text-right shrink-0"><span class="font-bold text-forest text-sm block">${money(b.amount_ngn)}</span><span class="status-chip s-${esc(b.status.toLowerCase())}">${esc(b.status)}</span></span>
    </div>`).join('') : '<p class="text-sm text-ink-500">No bookings yet.</p>';

    // Contenders + challenge board.
    $('#sp-contenders').innerHTML = sportsMeta().contenders.map((c) => {
      const cls = classById(c.class);
      return `<article class="card contender">
        <div class="contender-media">${img(c.image, c.name, 'ram', c.name)}<span class="contender-rank">#${c.rank}</span><span class="badge badge-glass absolute top-3 right-3">${esc(cls.label)}</span></div>
        <div class="p-5 flex-1 flex flex-col">
          <p class="font-display text-2xl font-semibold text-forest leading-tight">${esc(c.name)}</p>
          <p class="text-sm text-ink-500 mt-1">${esc(c.owner)}</p>
          <dl class="contender-stats mt-4">
            <div><dt>Origin</dt><dd>${flagLabel(c.origin)}</dd></div>
            <div><dt>Weight</dt><dd>${c.weight_kg}kg</dd></div>
            <div><dt>Record</dt><dd><span class="text-[#14653D]">${c.wins}W</span>–<span class="text-[#9A3412]">${c.losses}L</span></dd></div>
            <div><dt>Streak</dt><dd>${esc(c.streak)}</dd></div>
          </dl>
          <button type="button" class="btn btn-forest btn-block mt-auto" data-action="issue-challenge" data-id="${c.id}"><i data-lucide="swords"></i>Issue Challenge</button>
        </div>
      </article>`;
    }).join('');
    const board = state.data.challenges;
    $('#sp-board').innerHTML = board.length ? board.map((c) => `<div class="board-row">
      <span class="board-vs"><b>${esc(c.challenger_ram)}</b><i>vs</i><b>${esc(c.contender_name)}</b></span>
      <span class="text-sm text-ink-500 min-w-0">${esc(c.challenger_owner)} · ${c.challenger_weight_kg}kg · ${esc(classById(c.weight_class)?.label || '')} · proposed ${fmtDate(c.proposed_date, { weekday: 'short', day: 'numeric', month: 'short' })}</span>
      <span class="board-right"><span class="status-chip s-${esc(c.status.toLowerCase())}">${esc(c.status)}</span><span class="text-xs text-ink-500">${esc(c.ref)} · ${ago(c.created_at)}</span></span>
    </div>`).join('') : '<p class="text-sm text-ink-500 py-4">No challenges yet. Be the first.</p>';

    // Hospitality lists.
    $('#hsp-list').innerHTML = state.data.hospitality.length ? state.data.hospitality.map((h) => `<div class="mini-row">
      <span class="mini-icon hospitality"><i data-lucide="globe"></i></span>
      <span class="min-w-0 flex-1"><span class="font-semibold text-forest block truncate">${esc(h.team_name)} · ${esc(h.country)}</span><span class="text-xs text-ink-500 block truncate">${h.rams} rams · ${h.handlers} handlers · arrives ${fmtDate(h.arrival_date, { day: 'numeric', month: 'short' })} · ${h.nights} nights</span></span>
      <span class="text-right shrink-0"><span class="font-bold text-forest text-sm block">${money(h.est_total_ngn)}</span><span class="status-chip s-${esc(h.status.toLowerCase())}">${esc(h.status)}</span></span>
    </div>`).join('') : '<p class="text-sm text-ink-500">No teams booked yet.</p>';
    icons($('[data-tab-panel="sports"]'));
  }

  /* The booking form is rendered once (in index.html) so live re-renders never wipe typing. */
  function spVerdict(ev) {
    const c = classById(state.sports.classId); const sl = classSlots(ev, c.id);
    return `<div class="sp-verdict ${sl.left === 0 ? 'is-full' : sl.left <= 2 ? 'is-low' : ''}"><i data-lucide="${sl.left ? 'circle-check' : 'circle-x'}"></i><span>${sl.left ? `<b>${sl.left} ${c.label} slot${sl.left === 1 ? '' : 's'} left</b> for ${esc(ev.name)} on ${fmtDate(ev.date, { weekday: 'short', day: 'numeric', month: 'short' })}.` : `<b>${c.label} is full</b> for this event. Try another date.`}</span></div>`;
  }

  /* The optional fight-week package on a fight entry: hospitality services for one ram (+ handler rooms). */
  const PKG_SHORT = { stabling: 'Hospitality suite', feeding: 'Feeding', vet: 'Vet checks', gym: 'Treadmill gym', lodging: 'Handler room' };
  function fightPackage(form) {
    if (!form.pkg_on.checked) return null;
    const services = $$('[data-sp-pkg-svc]', form).filter((c) => c.checked).map((c) => c.value);
    const nights = Math.min(14, Math.max(1, parseInt(form.pkg_nights.value, 10) || 1));
    const handlers = services.includes('lodging') ? Math.min(10, Math.max(1, parseInt(form.pkg_handlers.value, 10) || 1)) : 0;
    return { services, nights, handlers, quote: Rules.hospitalityQuote(meta(), 1, handlers, nights, services) };
  }
  const packageText = (pkg) => `${(pkg.services || []).map((x) => PKG_SHORT[x] || x).join(', ')} · ${pkg.nights} night${pkg.nights === 1 ? '' : 's'}${pkg.handlers ? ` · ${pkg.handlers} handler${pkg.handlers === 1 ? '' : 's'}` : ''}`;

  function updateSportsSummary() {
    const form = $('#sp-form');
    const ev = sportsMeta().events.find((e) => e.id === state.sports.eventId);
    const entry = state.sports.mode === 'entry';
    $('[data-sp-entry]', form).hidden = !entry;
    $('[data-sp-package]', form).hidden = !entry;
    $('[data-sp-spectator]', form).hidden = entry;
    $$('[data-sp-mode]', form).forEach((b) => b.setAttribute('aria-checked', String(b.dataset.spMode === state.sports.mode)));
    $('#sp-submit-label').textContent = entry ? 'Book Fight Slot' : 'Reserve Seats';
    if (!ev) { $('#sp-summary').innerHTML = ''; return; }
    if (entry) {
      const kg = parseFloat(form.ram_weight_kg.value);
      const cls = kg ? Rules.weightClassFor(meta(), kg) : null;
      const hint = $('#sp-class-hint');
      if (kg && cls) {
        const sl = classSlots(ev, cls.id);
        hint.innerHTML = `Weighs in as <b>${esc(cls.label)}</b> (${esc(cls.range)}) · ${sl.left ? `${sl.left} slot${sl.left === 1 ? '' : 's'} left` : 'class full'}`;
        hint.className = 'hint ' + (sl.left ? 'text-[#14653D]' : 'text-[#9A3412]');
        if (state.sports.classId !== cls.id) {
          state.sports.classId = cls.id;
          $$('[data-sp-class]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.spClass === cls.id)));
          const verdict = $('.sp-verdict');
          if (verdict) { verdict.outerHTML = spVerdict(ev); icons($('.sp-verdict').parentElement); }
        }
      } else {
        hint.textContent = kg && kg < 45 ? 'Arena fights start at 45kg.' : 'Lightweight 45–55kg · Middleweight 56–68kg · Heavyweight 69kg+';
        hint.className = 'hint';
      }
      const pkg = fightPackage(form);
      $('[data-sp-pkg-body]', form).hidden = !pkg;
      $('[data-sp-pkg-handlers-field]', form).hidden = !(pkg && pkg.services.includes('lodging'));
      const lines = pkg ? pkg.quote.lines : [];
      $('#sp-summary').innerHTML = `<div class="summary-line"><span>Fight entry · ${esc(ev.name)}</span><strong>${money(ev.entry_fee_ngn)}</strong></div>
        <div class="summary-line"><span>Weigh-in, vet check &amp; protective guards</span><strong>Included</strong></div>
        ${lines.map((l) => `<div class="summary-line"><span>${esc(PKG_SHORT[l.service] || l.label)} · ${l.unit === 'handler' ? `${l.qty} handler${l.qty === 1 ? '' : 's'} × ` : ''}${l.nights} night${l.nights === 1 ? '' : 's'}</span><strong>${money(l.line_total_ngn)}</strong></div>`).join('')}
        ${pkg && !lines.length ? '<p class="text-xs text-ink-500 py-1">Tick at least one package service, or untick the package.</p>' : ''}
        <div class="summary-total"><span class="font-bold text-forest">${lines.length ? 'Total with fight-week package' : 'Entry fee'}</span><span class="amount">${moneySum([ev.entry_fee_ngn, ...lines.map((l) => l.line_total_ngn)])}</span></div>`;
    } else {
      const tier = sportsMeta().seat_tiers.find((t) => t.id === state.sports.tier);
      const seats = Math.min(20, Math.max(1, parseInt(form.seats.value, 10) || 1));
      const sl = seatSlots(ev, tier.id);
      $('#sp-summary').innerHTML = `<div class="summary-line"><span>${seats} × ${esc(tier.label)} · ${money(tier.price_ngn)}</span><strong>${money(tier.price_ngn * seats)}</strong></div>
        <div class="summary-line"><span>${sl.left} ${esc(tier.label.toLowerCase())} seats left</span><strong>QR e-tickets</strong></div>
        <div class="summary-total"><span class="font-bold text-forest">Total</span><span class="amount">${money(tier.price_ngn * seats)}</span></div>`;
    }
  }

  function bindSportsForms() {
    const form = $('#sp-form');
    const defaultPkg = ['stabling', 'feeding', 'vet', 'gym'];
    $('#sp-pkg-checks').innerHTML = sportsMeta().hospitality_services.map((x) => `<label class="svc-check"><input type="checkbox" value="${x.id}"${defaultPkg.includes(x.id) ? ' checked' : ''} data-sp-pkg-svc><span class="account-box" aria-hidden="true"><i data-lucide="check"></i></span><span class="min-w-0">${esc(PKG_SHORT[x.id] || x.label)}<small class="block text-ink-500 font-semibold">${money(x.price_ngn)} / ${x.unit === 'handler' ? 'handler' : 'night'}${x.unit === 'handler' ? ' / night' : ''}</small></span></label>`).join('');
    icons($('#sp-pkg-checks'));
    form.addEventListener('input', updateSportsSummary);
    form.addEventListener('change', updateSportsSummary);
    form.addEventListener('click', (e) => {
      const m = e.target.closest('[data-sp-mode]');
      if (m) { state.sports.mode = m.dataset.spMode; clearFormError(form); updateSportsSummary(); }
      const t = e.target.closest('[data-sp-tier]');
      if (t) { state.sports.tier = t.dataset.spTier; $$('[data-sp-tier]', form).forEach((b) => b.setAttribute('aria-checked', String(b === t))); updateSportsSummary(); }
      const s = e.target.closest('[data-sp-seat]');
      if (s) { form.seats.value = Math.min(20, Math.max(1, (parseInt(form.seats.value, 10) || 1) + Number(s.dataset.spSeat))); updateSportsSummary(); }
      const ps = e.target.closest('[data-sp-pkg-step]');
      if (ps) { const f = form[ps.dataset.spPkgStep]; f.value = Math.min(Number(f.max), Math.max(Number(f.min), (parseInt(f.value, 10) || 1) + Number(ps.dataset.dir))); updateSportsSummary(); }
      if (e.target.closest('[data-action="sp-demo"]')) {
        if (state.sports.mode === 'entry') {
          const cls = classById(state.sports.classId);
          form.ram_name.value = 'Eko Warrior'; form.ram_weight_kg.value = cls.id === 'light' ? 52 : cls.id === 'middle' ? 64 : 76;
          form.owner_name.value = 'Lagos Island Stable · Mr. Sanni'; form.owner_phone.value = '0806 555 0102';
          form.pkg_on.checked = true;
        } else { form.spec_name.value = 'Tolulope Adebayo'; form.spec_phone.value = '0706 555 0145'; }
        clearFormError(form); updateSportsSummary();
      }
    });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!checkForm(form)) return;
      const v = formValues(form);
      const entry = state.sports.mode === 'entry';
      const pkg = entry ? fightPackage(form) : null;
      if (pkg && !pkg.services.length) { showFormError(form, 'Tick at least one fight-week package service, or untick the package.'); return; }
      const payload = entry
        ? { booking_type: 'entry', event_id: state.sports.eventId, ram_name: v.ram_name, ram_weight_kg: parseFloat(v.ram_weight_kg), name: v.owner_name, phone: v.owner_phone,
          ...(pkg ? { package_services: pkg.services, package_nights: pkg.nights, package_handlers: pkg.handlers } : {}) }
        : { booking_type: 'spectator', event_id: state.sports.eventId, name: v.spec_name, phone: v.spec_phone, seats: parseInt(v.seats, 10), seat_tier: state.sports.tier };
      withBusy($('button[type="submit"]', form), async () => {
        try {
          const res = await Data.createSportBooking(payload);
          await refreshAfterChange();
          sportsConfirm(res.booking);
          if (entry) { form.ram_name.value = ''; form.ram_weight_kg.value = ''; form.pkg_on.checked = false; updateSportsSummary(); }
          toast(`<strong>${esc(res.booking.ref)}</strong>: ${entry ? `${esc(res.booking.ram_name)} entered in ${esc(classById(res.booking.weight_class).label)}` : `${res.booking.seats} seats reserved`}.`, 'ok', entry ? 'swords' : 'ticket');
        } catch (err) { showFormError(form, err.message); if (err.status === 409) refreshAfterChange(); }
      });
    });

    // Hospitality: services and countries come from the dataset.
    const hf = $('#hsp-form');
    const svcs = sportsMeta().hospitality_services;
    $('#hsp-country').innerHTML = sportsMeta().countries.map((c) => `<option>${esc(c)}</option>`).join('');
    hf.arrival_date.min = lagosToday();
    hf.arrival_date.value = addDays(lagosToday(), 14);
    $('#hsp-services').innerHTML = svcs.map((s) => `<div class="svc-card"><span class="svc-icon"><i data-lucide="${esc(s.icon)}"></i></span><span class="min-w-0"><span class="font-bold text-forest block">${esc(s.label)}</span><span class="text-xs text-ink-500">${esc(s.detail)}</span></span><span class="svc-price">${money(s.price_ngn)}<small>/${s.unit}/night</small></span></div>`).join('');
    $('#hsp-checks').innerHTML = svcs.map((s) => `<label class="svc-check"><input type="checkbox" value="${s.id}" checked data-hsp-svc><span class="account-box" aria-hidden="true"><i data-lucide="check"></i></span><span>${esc(s.label)}</span></label>`).join('');
    const quote = () => {
      const services = $$('[data-hsp-svc]', hf).filter((c) => c.checked).map((c) => c.value);
      const q = Rules.hospitalityQuote(meta(), parseInt(hf.rams.value, 10) || 0, parseInt(hf.handlers.value, 10) || 0, parseInt(hf.nights.value, 10) || 0, services);
      $('#hsp-estimate').innerHTML = q.lines.length ? `${q.lines.map((l) => `<div class="summary-line"><span>${esc(l.label)} · ${l.qty} ${l.unit}${l.qty === 1 ? '' : 's'} × ${l.nights} night${l.nights === 1 ? '' : 's'}</span><strong>${money(l.line_total_ngn)}</strong></div>`).join('')}
        <div class="summary-total"><span class="font-bold text-forest">Estimated total</span><span class="amount">${moneySum(q.lines.map((l) => l.line_total_ngn))}</span></div>` : '<p class="text-sm text-ink-500">Choose at least one service to see the estimate.</p>';
      return services;
    };
    quote();
    hf.addEventListener('input', quote);
    hf.addEventListener('change', quote);
    hf.addEventListener('click', (e) => {
      if (!e.target.closest('[data-action="hsp-demo"]')) return;
      hf.team_name.value = 'Lomé Lightning Camp'; hf.country.value = 'Togo'; hf.contact_name.value = 'Kodjo Agbodjan'; hf.phone.value = '+228 90 55 01 77';
      hf.email.value = 'kodjo.agbodjan@example.com'; hf.nights.value = 4; hf.rams.value = 2; hf.handlers.value = 2; clearFormError(hf); quote();
    });
    hf.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!checkForm(hf)) return;
      const services = quote();
      if (!services.length) { showFormError(hf, 'Choose at least one service.'); return; }
      const v = formValues(hf);
      withBusy($('button[type="submit"]', hf), async () => {
        try {
          const res = await Data.createHospitality({ team_name: v.team_name, country: v.country, contact_name: v.contact_name, phone: v.phone, email: v.email, arrival_date: v.arrival_date,
            nights: parseInt(v.nights, 10), rams: parseInt(v.rams, 10), handlers: parseInt(v.handlers, 10), services, notes: v.notes });
          await refreshAfterChange();
          sportsConfirm(res.booking, 'hospitality');
          toast(`Hospitality <strong>${esc(res.booking.ref)}</strong> booked for ${esc(res.booking.team_name)} (${esc(res.booking.country)}).`, 'ok', 'globe');
        } catch (err) { showFormError(hf, err.message); }
      });
    });
  }

  function sportsConfirm(b, kind = b.booking_type) {
    const rows = kind === 'hospitality'
      ? [['Team', `${b.team_name} · ${b.country}`], ['Arrival', `${fmtDate(b.arrival_date, { weekday: 'short', day: 'numeric', month: 'short' })} · ${b.nights} nights`], ['Animals & crew', `${b.rams} rams · ${b.handlers} handlers`], ['Services', b.lines.map((l) => l.label).join(', ')], ['Estimated total', fmt(b.est_total_ngn)]]
      : kind === 'entry' ? [['Event', `${b.event_name} · ${fmtDate(b.event_date, { weekday: 'short', day: 'numeric', month: 'short' })}`], ['Ram', `${b.ram_name} · ${b.ram_weight_kg}kg · ${classById(b.weight_class)?.label}`], ['Owner', b.name], ['Entry fee', fmt(b.amount_ngn - (b.package_ngn || 0))],
          ...(b.package_ngn ? [['Fight-week package', `${packageText(b.package)} · ${fmt(b.package_ngn)}`], ['Total', fmt(b.amount_ngn)]] : [])]
        : kind === 'spectator' ? [['Event', `${b.event_name} · ${fmtDate(b.event_date, { weekday: 'short', day: 'numeric', month: 'short' })}`], ['Seats', `${b.seats} × ${b.seat_tier}`], ['Name', b.name], ['Total', fmt(b.amount_ngn)]]
          : [['Session', (sportsMeta().gym_sessions.find((s) => s.id === b.session_type) || {}).label], ['When', `${fmtDate(b.session_date, { weekday: 'short', day: 'numeric', month: 'short' })} · ${b.session_slot}`], ['Ram', b.ram_name], ['Fee', fmt(b.amount_ngn)]];
    openModal(`<div class="p-7 sm:p-9 text-center">
      <div class="success-ring !w-24 !h-24"><i data-lucide="${kind === 'hospitality' ? 'globe' : kind === 'entry' ? 'swords' : kind === 'spectator' ? 'ticket' : 'dumbbell'}"></i></div>
      <p class="eyebrow text-gold-700 mt-6 justify-center"><span class="eyebrow-line"></span>Suprema Sports &amp; Arena<span class="eyebrow-line"></span></p>
      <h3 id="modal-title" class="font-display text-4xl text-forest mt-2">${esc(b.ref)}</h3>
      <dl class="kv text-left mt-6 max-w-md mx-auto">${rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>
      ${kind === 'spectator' ? `<div class="inline-block mt-5"><div class="qr-frame !shadow-none border border-ivory-300">${qrSVG(siteLink('ticket/' + b.ref), 128)}</div><p class="text-[10.5px] uppercase tracking-[0.16em] text-ink-500 mt-2 font-bold">Show at the arena gate</p></div>` : ''}
      <p class="text-sm text-ink-500 mt-5">Our arena desk will confirm on ${esc(b.phone)}. Every animal is weighed in and vet-checked on arrival.</p>
      <div class="mt-7 flex justify-center gap-3 flex-wrap"><button type="button" class="btn btn-outline" data-action="goto-mode" data-mode="command"><i data-lucide="layout-dashboard"></i>View in Command</button><button type="button" class="btn btn-forest" data-action="close-modal">Done</button></div>
    </div>`, { size: 'sm' });
  }

  function openChallenge(id) {
    const c = sportsMeta().contenders.find((x) => x.id === id);
    if (!c) return;
    const cls = classById(c.class);
    const classes = [...sportsMeta().weight_classes].sort((x, y) => x.min_kg - y.min_kg);
    const nextCls = classes[classes.indexOf(cls) + 1];
    const maxKg = nextCls ? (nextCls.min_kg - 0.1).toFixed(1) : cls.max_kg;
    const body = openModal(`<div class="grid md:grid-cols-[260px_1fr]">
      <div class="relative min-h-[200px] md:rounded-l-[28px] overflow-hidden bg-forest">
        ${img(c.image, c.name, 'ram', c.name, 'absolute inset-0 w-full h-full object-cover')}
        <div class="absolute inset-0 bg-gradient-to-t from-[rgba(7,25,15,.94)] to-transparent"></div>
        <div class="absolute left-5 right-5 bottom-5 text-ivory"><span class="contender-rank !static">#${c.rank}</span><p class="font-display text-2xl mt-2">${esc(c.name)}</p><p class="text-sm text-ivory/70">${esc(c.origin)} · ${c.wins}W–${c.losses}L · ${esc(cls.label)}</p></div>
      </div>
      <form id="challenge-form" class="p-6 sm:p-8 space-y-4 min-w-0" novalidate>
        <div><p class="eyebrow text-gold-700"><span class="eyebrow-line"></span>Issue a Challenge</p><h3 id="modal-title" class="font-display text-3xl font-semibold text-forest mt-2">Challenge ${esc(c.name)}</h3>
          <p class="text-sm text-ink-500 mt-1">${esc(c.name)} fights at <b>${esc(cls.label)} (${esc(cls.range)})</b>. Your ram must weigh in within that class.</p></div>
        <div class="grid sm:grid-cols-2 gap-4">
          <label class="field"><span class="label">Your ram's name</span><input class="input" name="challenger_ram" required minlength="2" maxlength="60" aria-label="Your ram's name"></label>
          <label class="field"><span class="label">Weight (kg)</span><input class="input" name="challenger_weight_kg" type="number" min="${cls.min_kg}" max="${maxKg}" step="0.1" required aria-label="Your ram's weight"></label>
          <label class="field"><span class="label">Owner / stable</span><input class="input" name="challenger_owner" required minlength="2" maxlength="80" aria-label="Owner or stable"></label>
          <label class="field"><span class="label">Phone / WhatsApp</span><input class="input" name="phone" type="tel" required minlength="7" maxlength="24" aria-label="Phone"></label>
          <label class="field sm:col-span-2"><span class="label">Proposed fight date</span><input class="input" name="proposed_date" type="date" min="${addDays(lagosToday(), 1)}" max="${addDays(lagosToday(), 180)}" value="${upcomingEvents()[0]?.date || addDays(lagosToday(), 21)}" required aria-label="Proposed fight date"></label>
        </div>
        <label class="field"><span class="label">Notes <span class="normal-case tracking-normal font-medium">(optional)</span></span><input class="input" name="notes" maxlength="300" placeholder="Rounds, rules, travel plans…"></label>
        <div class="form-error" hidden></div>
        <div class="sheet-cta flex flex-wrap items-center gap-3"><button type="submit" class="btn btn-gold btn-lg flex-1"><i data-lucide="swords"></i>Send Challenge</button><button type="button" class="text-xs text-ink-500 underline underline-offset-4 hover:text-forest" data-action="demo-fill">Demo autofill</button></div>
      </form>
    </div>`, { size: 'md' });
    const form = $('#challenge-form', body);
    form.addEventListener('click', (e) => {
      if (!e.target.closest('[data-action="demo-fill"]')) return;
      form.challenger_ram.value = 'Iron Gate'; form.challenger_weight_kg.value = c.class === 'light' ? 52 : c.class === 'middle' ? 65 : 77;
      form.challenger_owner.value = 'Surulere Rams Club · Mr. Bakare'; form.phone.value = '0809 555 0123'; clearFormError(form);
    });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!checkForm(form)) return;
      const v = formValues(form);
      withBusy($('button[type="submit"]', form), async () => {
        try {
          const res = await Data.createChallenge({ contender_id: c.id, challenger_ram: v.challenger_ram, challenger_owner: v.challenger_owner, challenger_weight_kg: parseFloat(v.challenger_weight_kg), proposed_date: v.proposed_date, phone: v.phone, notes: v.notes });
          await refreshAfterChange();
          closeModal();
          setSportsTab('challenge');
          toast(`Challenge <strong>${esc(res.challenge.ref)}</strong> sent: ${esc(res.challenge.challenger_ram)} vs ${esc(res.challenge.contender_name)}. It's on the Challenge Board.`, 'ok', 'swords');
          requestAnimationFrame(() => { $('#sp-board .board-row')?.classList.add('is-new'); });
        } catch (err) { showFormError(form, err.message); }
      });
    });
  }

  function openGymBooking() {
    const sp = sportsMeta();
    const st = { session: sp.gym_sessions[0].id, slot: sp.gym_slots[0] };
    const body = openModal(`<form id="gym-form" class="p-6 sm:p-9 space-y-5" novalidate>
      <div><p class="eyebrow text-gold-700"><span class="eyebrow-line"></span>Gym, Fitness &amp; Live Training Cam</p><h3 id="modal-title" class="font-display text-3xl sm:text-4xl font-semibold text-forest mt-2 pr-12">Book a Gym &amp; Fitness Session</h3>
        <p class="text-ink-500 mt-1">Your ram trains on our custom treadmills with a handler and vet nearby. Owners can watch live on the training cam.</p></div>
      <div class="choice-tiles" role="radiogroup" aria-label="Session type">${sp.gym_sessions.map((s, i) => `<button type="button" class="choice-tile" role="radio" data-gym-session="${s.id}" aria-checked="${i === 0}"><span class="choice-icon"><i data-lucide="${s.id === 'treadmill' ? 'activity' : s.id === 'strength' ? 'dumbbell' : 'footprints'}"></i></span><span class="flex-1"><span class="font-bold block">${esc(s.label)}</span></span><span class="font-bold">${money(s.price_ngn)}</span></button>`).join('')}</div>
      <div class="grid sm:grid-cols-2 gap-4">
        <label class="field"><span class="label">Date</span><input class="input" name="session_date" type="date" min="${lagosToday()}" max="${addDays(lagosToday(), 60)}" value="${addDays(lagosToday(), 1)}" required aria-label="Session date"></label>
        <div class="field"><span class="label">Time</span><div class="slot-pills" role="radiogroup" aria-label="Session time">${sp.gym_slots.map((s, i) => `<button type="button" role="radio" data-gym-slot="${esc(s)}" aria-checked="${i === 0}"><i data-lucide="clock"></i>${esc(s)}</button>`).join('')}</div></div>
        <label class="field"><span class="label">Ram's name</span><input class="input" name="ram_name" required minlength="2" maxlength="60" aria-label="Ram's name"></label>
        <label class="field"><span class="label">Weight (kg) <span class="normal-case tracking-normal font-medium">(optional)</span></span><input class="input" name="ram_weight_kg" type="number" min="0" max="200" step="0.1" aria-label="Ram weight"></label>
        <label class="field"><span class="label">Owner name</span><input class="input" name="name" required minlength="2" maxlength="80" aria-label="Owner name"></label>
        <label class="field"><span class="label">Phone / WhatsApp</span><input class="input" name="phone" type="tel" required minlength="7" maxlength="24" aria-label="Phone"></label>
      </div>
      <div class="form-error" hidden></div>
      <div class="sheet-cta flex flex-wrap items-center gap-3"><button type="submit" class="btn btn-gold btn-lg flex-1"><i data-lucide="calendar-plus"></i>Book Session</button><button type="button" class="text-xs text-ink-500 underline underline-offset-4 hover:text-forest" data-action="demo-fill">Demo autofill</button></div>
    </form>`, { size: 'md' });
    const form = $('#gym-form', body);
    form.addEventListener('click', (e) => {
      const s = e.target.closest('[data-gym-session]');
      if (s) { st.session = s.dataset.gymSession; $$('[data-gym-session]', form).forEach((b) => b.setAttribute('aria-checked', String(b === s))); }
      const t = e.target.closest('[data-gym-slot]');
      if (t) { st.slot = t.dataset.gymSlot; $$('[data-gym-slot]', form).forEach((b) => b.setAttribute('aria-checked', String(b === t))); }
      if (e.target.closest('[data-action="demo-fill"]')) { form.ram_name.value = 'Kabiyesi'; form.ram_weight_kg.value = 71; form.name.value = 'Chief Adewale'; form.phone.value = '+44 7700 900 412'; clearFormError(form); }
    });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!checkForm(form)) return;
      const v = formValues(form);
      withBusy($('button[type="submit"]', form), async () => {
        try {
          const res = await Data.createSportBooking({ booking_type: 'gym', session_type: st.session, session_date: v.session_date, session_slot: st.slot, ram_name: v.ram_name, ram_weight_kg: parseFloat(v.ram_weight_kg) || 0, name: v.name, phone: v.phone });
          await refreshAfterChange();
          sportsConfirm(res.booking, 'gym');
          toast(`Gym session <strong>${esc(res.booking.ref)}</strong> booked for ${esc(res.booking.ram_name)}.`, 'ok', 'dumbbell');
        } catch (err) { showFormError(form, err.message); }
      });
    });
  }

  /* ============================================================= ABOUT */
  function renderAbout() {
    const soc = meta().social;
    $('#about-arms').innerHTML = soc.arms.map((a) => `<div class="arm-card ${a.id === 'sports' ? 'is-sports' : ''}">
      <p class="text-[11px] font-bold tracking-[0.18em] uppercase ${a.id === 'sports' ? 'text-[#F3B49F]' : 'text-gold-300'}">${esc(a.name)}</p>
      <p class="font-display text-xl mt-1 break-all">${esc(a.handle)}</p>
      <p class="text-xs text-ivory/55 mt-1">${esc(a.sub)}</p>
      <div class="arm-links">${a.links.map((l) => `<a class="social-btn" href="${esc(l.url)}" target="_blank" rel="noopener" aria-label="${esc(a.name)} on ${esc(l.label)}">${brandIcon(l.platform)}<span>${esc(l.label)}</span></a>`).join('')}</div>
    </div>`).join('');
    $('#about-posts').innerHTML = soc.posts.map((p) => {
      const arm = soc.arms.find((a) => a.id === p.arm);
      const link = arm.links.find((l) => l.platform === String(p.platform).toLowerCase()) || arm.links[0];
      return `<a class="post-card" href="${esc(link.url)}" target="_blank" rel="noopener" aria-label="${esc(p.platform)} post: ${esc(p.caption)}">
        <span class="post-media">${img(p.image, p.caption, 'flock', arm.handle)}<span class="post-play"><i data-lucide="play"></i></span><span class="post-dur">${esc(p.duration)}</span><span class="post-platform">${brandIcon(/tiktok/i.test(p.platform) ? 'tiktok' : /youtube/i.test(p.platform) ? 'youtube' : 'instagram')}${esc(p.platform)}</span></span>
        <span class="post-body"><span class="post-caption">${esc(p.caption)}</span><span class="post-meta"><span>${esc(arm.handle)}</span><span><i data-lucide="eye"></i>${esc(p.views)} views</span></span></span>
      </a>`;
    }).join('');
    icons($('#about'));
    // The barn tour plays (muted) only while it is on screen, so it costs nothing elsewhere.
    const tour = $('#about-tour video');
    if (tour && window.IntersectionObserver && !state.tourObserver) {
      state.tourObserver = new IntersectionObserver((entries) => entries.forEach((en) => {
        if (en.isIntersecting) { tour.preload = 'auto'; tour.play().catch(() => { /* autoplay refused: the poster stays */ }); } else tour.pause();
      }), { threshold: 0.35 });
      state.tourObserver.observe(tour);
    }
  }

  function openTour() {
    openModal(`<div class="p-5 sm:p-7">
      <p class="eyebrow text-gold-700"><span class="eyebrow-line"></span>Clean facility · 360° camera</p>
      <h3 id="modal-title" class="font-display text-3xl font-semibold text-forest mt-2 pr-12">Tour our clean indoor pens</h3>
      <p class="text-ink-500 mt-1 mb-4">Fresh straw, steel pens and daylight panels: where animals rest before they go home with you.</p>
      <video class="tour-modal-video rounded-2xl" controls autoplay muted loop playsinline poster="assets/img/barn-tour.jpg" aria-label="Clean indoor pens, filmed with a 360-degree camera"><source src="assets/video/barn-tour.mp4" type="video/mp4"></video>
    </div>`, { size: 'md' });
  }

  /* ================================================================ KIOSK */
  function renderKiosk() {
    const list = showroomAnimals().filter((a) => matchCategory(a, state.kioskFilter));
    $$('#kiosk-filters [data-kiosk-filter]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.kioskFilter === state.kioskFilter)));
    $('#kiosk-grid').innerHTML = list.map((a) => {
      const reserved = a.status !== 'Available';
      return `<button type="button" class="card kiosk-card ${reserved ? 'is-reserved' : ''}" data-action="kiosk-open" data-id="${a.id}" ${reserved ? 'aria-disabled="true"' : ''}>
        <div class="animal-media">
          ${img(a.images.profile, a.name, a.category === 'Rare Goats' ? 'goat' : 'ram', `${a.id} · ${a.name}`, '', a.id)}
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
    st.orderType = 'standard';
    st.holdDate = defaultHoldDate();
    const rh = meta().reserve_hold;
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
          <div class="kiosk-mode" role="radiogroup" aria-label="Buy now or reserve and hold">
            <button type="button" role="radio" data-k="orderType" data-v="standard" aria-checked="true"><i data-lucide="zap"></i><span>Buy Now<small>Collect or deliver within 3 days</small></span></button>
            <button type="button" role="radio" data-k="orderType" data-v="hold" aria-checked="false"><i data-lucide="calendar-clock"></i><span>Reserve &amp; Hold (Up to ${rh.max_days} Days)<small>Lock it today for your event</small></span></button>
          </div>
          <div><p class="label mb-2" data-kiosk-fulfil-label>How would you like it?</p>
            <div class="kiosk-tiles grid-cols-2" role="radiogroup" aria-label="Fulfillment">
              <button type="button" class="kiosk-tile" role="radio" data-k="fulfillment" data-v="live" aria-checked="true"><i data-lucide="truck"></i><span>Live animal<small data-k-live-sub>As you see it</small></span></button>
              <button type="button" class="kiosk-tile" role="radio" data-k="fulfillment" data-v="processed" aria-checked="false"><i data-lucide="package"></i><span>Slaughtered &amp; packed<small>+${money(meta().processing_fee_ngn)}</small></span></button>
            </div>
          </div>
          <div><p class="label mb-2">Collection or delivery</p>
            <div class="kiosk-tiles grid-cols-2" role="radiogroup" aria-label="Handover">
              <button type="button" class="kiosk-tile" role="radio" data-k="handover" data-v="collect" aria-checked="true"><i data-lucide="store"></i><span>Collect at front desk<small>Suprema · free</small></span></button>
              <button type="button" class="kiosk-tile" role="radio" data-k="handover" data-v="deliver" aria-checked="false"><i data-lucide="map-pin"></i><span>Doorstep delivery<small>Anywhere in Lagos</small></span></button>
            </div>
            <div class="grid sm:grid-cols-2 gap-3 mt-3" data-delivery-fields hidden>
              <input class="input" name="customer_address" data-lga-address required minlength="5" maxlength="200" placeholder="Full street address" aria-label="Full street address">
              <label class="field"><select class="select" name="delivery_zone" data-lga-select required aria-label="Lagos LGA">${lgaOptions()}</select><span class="hint lga-hint" data-lga-hint></span></label>
              <p class="kiosk-delivery-line sm:col-span-2" data-kiosk-delivery></p>
            </div>
          </div>
          <div><p class="label mb-2" data-kiosk-when-label>When?</p>
            <div class="kiosk-tiles grid-cols-3" role="radiogroup" aria-label="Day" data-kiosk-days>${days.map((d) => `<button type="button" class="kiosk-tile !justify-center !text-center" role="radio" data-k="date" data-v="${d.iso}" aria-checked="${d.iso === st.date}"${d.iso === today && !openToday.length ? ' disabled' : ''}><span>${d.label}<small>${fmtDate(d.iso, { day: 'numeric', month: 'short' })}</small></span></button>`).join('')}</div>
            <div data-kiosk-hold hidden>
              <div class="hold-slider">
                <button type="button" class="qty-btn is-big" data-hold-step="-1" aria-label="One day earlier"><i data-lucide="minus"></i></button>
                <input type="range" min="${rh.min_days}" max="${rh.max_days}" value="${daysBetween(today, st.holdDate)}" data-hold-range aria-label="Days until slaughter or pickup">
                <button type="button" class="qty-btn is-big" data-hold-step="1" aria-label="One day later"><i data-lucide="plus"></i></button>
              </div>
              <div data-hold-display></div>
            </div>
            <div class="kiosk-tiles grid-cols-3 mt-2" role="radiogroup" aria-label="Time window">${slots.map((s) => `<button type="button" class="kiosk-tile !justify-center !text-center !text-[15px]" role="radio" data-k="slot" data-v="${esc(s)}" aria-checked="${s === st.slot}"${slotOpen(s, st.date) ? '' : ' disabled'}><span>${esc(s)}</span></button>`).join('')}</div>
          </div>
          <div class="grid sm:grid-cols-2 gap-4">
            <label class="field"><span class="label">Your name</span><input class="input" name="customer_name" required minlength="2" maxlength="80" autocomplete="off" aria-label="Your name"></label>
            <label class="field"><span class="label">Phone number</span><input class="input" name="customer_phone" type="tel" inputmode="tel" required minlength="7" maxlength="24" autocomplete="off" aria-label="Phone number"></label>
          </div>
          <div class="form-error" hidden></div>
          <div class="sheet-cta is-always">
            <button type="submit" class="btn btn-gold btn-xl btn-block"><i data-lucide="hand"></i>Reserve Now · <span data-kiosk-total></span></button>
            <p class="text-center mt-3"><button type="button" class="text-sm text-ink-500 underline underline-offset-4" data-action="demo-fill">Demo autofill</button></p>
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
    // With 360° pictures on, an animal that has been filmed opens on its 360° view.
    if (prefers360(a.id)) $('[data-kview="spin"]', body).click();
    const total = () => {
      const zone = st.handover === 'collect' ? zoneById('collect') : deliveryZone(form.delivery_zone.value);
      $('[data-kiosk-delivery]', form).innerHTML = st.handover === 'collect' ? '' : zone.pending ? 'Choose your LGA: delivery is calculated automatically.'
        : `${esc(deliveryLabel(zone.id, zone.name))}: <b>${money(zone.fee_ngn)}</b> · calculated automatically from your LGA`;
      const t = a.price_ngn + (st.fulfillment === 'processed' ? meta().processing_fee_ngn : 0) + zone.fee_ngn;
      const btn = $('button[type="submit"]', form);
      btn.innerHTML = st.orderType === 'hold'
        ? `<i data-lucide="lock-keyhole"></i>Reserve &amp; Hold · lock ${money(Rules.deposit(meta(), t))}`
        : `<i data-lucide="hand"></i>Reserve Now · ${money(t)}`;
      icons(btn);
    };
    const syncHold = () => {
      const hold = st.orderType === 'hold';
      $('[data-kiosk-days]', form).hidden = hold;
      $('[data-kiosk-hold]', form).hidden = !hold;
      $('[data-kiosk-when-label]', form).textContent = hold ? 'Slaughter / pickup deadline' : 'When?';
      $('[data-kiosk-fulfil-label]', form).textContent = hold ? 'On your deadline, we hand it over…' : 'How would you like it?';
      $('[data-k-live-sub]', form).textContent = hold ? 'Live on your day' : 'As you see it';
      const when = hold ? st.holdDate : st.date;
      $$('[data-k="slot"]', form).forEach((b) => { b.disabled = !slotOpen(b.dataset.v, when); });
      if (!slotOpen(st.slot, when)) {
        st.slot = slots.find((x) => slotOpen(x, when)) || slots[0];
        $$('[data-k="slot"]', form).forEach((b) => b.setAttribute('aria-checked', String(b.dataset.v === st.slot)));
      }
      if (hold) {
        $('[data-hold-range]', form).value = daysBetween(today, st.holdDate);
        $('[data-hold-display]', form).innerHTML = holdCountdown(st.holdDate, 'kiosk');
        icons($('[data-hold-display]', form));
      }
    };
    total();
    form.addEventListener('input', (e) => {
      if (!e.target.matches('[data-hold-range]')) return;
      st.holdDate = addDays(today, Number(e.target.value)); syncHold();
    });
    form.addEventListener('click', (e) => {
      const hs = e.target.closest('[data-hold-step]');
      if (hs) { const n = Math.min(rh.max_days, Math.max(rh.min_days, daysBetween(today, st.holdDate) + Number(hs.dataset.holdStep))); st.holdDate = addDays(today, n); syncHold(); return; }
      const hc = e.target.closest('[data-hold-date]');
      if (hc) { st.holdDate = hc.dataset.holdDate; syncHold(); return; }
      const tile = e.target.closest('[data-k]');
      if (tile) {
        st[tile.dataset.k] = tile.dataset.v;
        $$(`[data-k="${tile.dataset.k}"]`, form).forEach((b) => b.setAttribute('aria-checked', String(b === tile)));
        if (tile.dataset.k === 'orderType') { syncHold(); clearFormError(form); }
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
        form.customer_name.value = p.name; form.customer_phone.value = p.phone; form.customer_address.value = p.address; kioskLga.sync(); total(); clearFormError(form);
      }
    });
    const kioskLga = bindLga(form.customer_address, form.delivery_zone, $('[data-lga-hint]', form), total);
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!checkForm(form)) return;
      const v = formValues(form);
      withBusy($('button[type="submit"]', form), async () => {
        try {
          const hold = st.orderType === 'hold';
          const res = await Data.createOrder({
            item_type: 'animal', item_id: a.id, quantity: 1, fulfillment: st.fulfillment, order_type: st.orderType,
            delivery_zone: st.handover === 'collect' ? 'collect' : v.delivery_zone, delivery_date: hold ? st.holdDate : st.date, delivery_slot: st.slot,
            customer_name: v.customer_name, customer_phone: v.customer_phone, customer_address: st.handover === 'collect' ? '' : v.customer_address,
            notes: hold ? 'Reserve & Hold from the reception kiosk' : '', channel: 'Reception Kiosk',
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
    let remaining = 45;
    openModal(`
      <div class="kiosk-success">
        <div class="success-ring"><i data-lucide="check"></i></div>
        <p class="kiosk-lockup is-dark mt-6"><img src="assets/img/suprema-crest.png" alt="" width="36" height="36" class="brand-crest kiosk-crest">SUPREMA <span>Genetics • Livestock • Sports</span></p>
        <p class="font-display text-5xl text-forest font-semibold mt-4" id="modal-title">${order.order_type === 'hold' ? 'Held for you' : "You're reserved"}, ${esc(firstName(order.customer_name))}!</p>
        <p class="text-xl text-ink-500 mt-3">${esc(a.name)} · ${a.weight_kg}kg · ${money(order.total_ngn, 'font-bold text-forest')}</p>
        ${order.order_type === 'hold' ? `<div class="hold-split is-kiosk mt-5"><div><span>Pay the reservation lock now</span><strong>${money(order.deposit_ngn, 'text-forest')}</strong></div><div><span>Balance on ${fmtDate(order.delivery_date, { day: 'numeric', month: 'short' })}</span><strong>${moneySum([order.total_ngn, -order.deposit_ngn])}</strong></div></div>` : ''}
        <p class="label mt-8">Show this code at the cashier</p>
        <p class="big-code mt-2">${esc(order.ref)}</p>
        <div class="inline-block mt-4"><div class="qr-frame !shadow-none border border-ivory-300">${qrSVG(siteLink('order/' + order.ref), 140)}</div></div>
        <p class="text-ink-500 mt-6">${order.order_type === 'hold' ? `Held until ${fmtDate(order.delivery_date, { weekday: 'long', day: 'numeric', month: 'long' })} (${daysBetween(lagosToday(), order.delivery_date)} days) · ${order.fulfillment === 'processed' ? 'slaughtered & packed' : 'live'} · ` : `${order.delivery_zone === 'collect' ? 'Collection' : 'Delivery'}: ${fmtDate(order.delivery_date, { weekday: 'long', day: 'numeric', month: 'long' })} · `}${esc(order.delivery_slot)}</p>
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

  /* ============================================================== COMMAND
     One-click "view as" roles (no login wall during the pitch). Each role gets its own
     panel layout; panels are static in index.html and filled here, so forms keep their
     typing when live data re-renders. */
  const TONES = ['pending', 'progress', 'done'];
  const ROLE_LAYOUT = {
    owner: [['feed', 8], ['herd', 4], ['inbox', 7], ['holds', 5], ['raise', 6], ['sports', 6], ['maternity', 8], ['registry', 4], ['stock', 6], ['staff', 6]],
    manager: [['feed', 7], ['inbox', 5], ['sports', 12], ['holds', 6], ['raise', 6], ['report', 5], ['staff', 7], ['stock', 12]],
    supervisor: [['feed', 7], ['inbox', 5], ['maternity', 8], ['registry', 4], ['report', 12]],
    receptionist: [['feed', 7], ['lookup', 5], ['holds', 6], ['raise', 6], ['report', 12]],
    geneticist: [['studbank', 5], ['feed', 7], ['maternity', 8], ['registry', 4], ['report', 12]],
    farm_worker: [['tasks', 7], ['pens', 5], ['report', 12]],
  };
  const ROLE_TITLES = {
    owner: 'Executive & Operations Overview', manager: 'Operations, Sports & Staff', supervisor: 'Daily Orders & Pen Operations',
    receptionist: 'Front Desk & Walk-ins', geneticist: 'Breeding, AI & Maternity', farm_worker: "Today's Farm Tasks",
  };
  const CRM_ROLES = ['owner', 'manager'];
  const roles = () => meta().command_roles;
  const roleById = (id) => roles().find((r) => r.id === id);
  const currentRole = () => roleById(state.role) || roles()[0];
  const roleLabel = (id) => roleById(id)?.label || id;

  function setRole(id) {
    if (!roleById(id) || id === state.role) return;
    state.role = id;
    try { localStorage.setItem('suprema.role', id); } catch (e) { /* storage blocked: keep in memory */ }
    if (!CRM_ROLES.includes(id)) state.cmdTab = 'ops';
    state.feedFilter = 'all';
    state.reportFormRole = null;
    renderCommand();
    scrollTopHard();
    toast(`Viewing Suprema Command as <strong>${esc(currentRole().label)}</strong> (${esc(currentRole().holder)}).`, 'ok', 'user-round');
  }

  function renderRoleBar() {
    $('#role-bar').innerHTML = `<span class="role-bar-label">View as</span>` + roles().map((r) => `
      <button type="button" role="tab" data-role="${r.id}" aria-selected="${r.id === state.role}" title="${esc(r.holder)} · ${esc(r.title)}">
        <span class="role-avatar">${esc(r.initials)}</span><span class="role-text"><b>${esc(r.label)}</b><small>${esc(r.id === 'owner' ? `(${r.holder})` : r.holder)}</small></span>
      </button>`).join('');
    const r = currentRole();
    $('#command-role-label').textContent = `${r.label} view · ${r.holder}`;
    $('#command-title').textContent = ROLE_TITLES[r.id] || 'Suprema Command';
    const tabs = [['ops', 'layout-dashboard', r.id === 'owner' ? 'Operations' : 'My workspace']];
    if (CRM_ROLES.includes(r.id)) tabs.push(['crm', 'heart-handshake', 'CRM & Loyalty']);
    $('#cmd-tabs').hidden = tabs.length < 2;
    $('#cmd-tabs').innerHTML = tabs.map(([k, ic, label]) => `<button type="button" role="tab" data-cmd-tab="${k}" aria-selected="${state.cmdTab === k}"><i data-lucide="${ic}"></i>${label}${k === 'crm' ? `<span>${state.data.crm.summary.total}</span>` : ''}</button>`).join('');
    $$('[data-cmd-panel]').forEach((el) => { el.hidden = el.dataset.cmdPanel !== state.cmdTab; });
    icons($('#cmd-tabs'));
    const act = $('#role-bar [aria-selected="true"]');
    const bar = $('#role-bar');
    if (act && bar.scrollWidth > bar.clientWidth) bar.scrollTo({ left: act.offsetLeft - (bar.clientWidth - act.offsetWidth) / 2, behavior: 'smooth' });
  }

  function applyLayout() {
    const layout = ROLE_LAYOUT[state.role] || ROLE_LAYOUT.owner;
    const order = Object.fromEntries(layout.map(([k, span], i) => [k, { i, span }]));
    $$('#cmd-grid > [data-panel]').forEach((el) => {
      const o = order[el.dataset.panel];
      el.hidden = !o;
      if (o) { el.style.order = o.i; el.dataset.span = o.span; }
    });
  }
  const panelOn = (k) => (ROLE_LAYOUT[state.role] || []).some(([p]) => p === k);

  /* ------------------------------------------------------------ KPIs */
  const kpi = ({ icon, label, value, sub, extra = '', cls = '' }) => `<div class="kpi ${cls}"><div class="kpi-accent"></div>${extra}<p class="kpi-label"><i data-lucide="${icon}"></i>${label}</p><p class="kpi-value">${value}</p>${sub ? `<p class="kpi-sub">${sub}</p>` : ''}</div>`;

  function renderKPIs() {
    const d = state.data, m = d.metrics, today = lagosToday();
    const role = state.role;
    const salt = findProduct('AGR-001');
    const bumped = state.prevRevenue !== null && m.revenue_ngn > state.prevRevenue;
    const delta = bumped ? m.revenue_ngn - state.prevRevenue : 0;
    state.prevRevenue = m.revenue_ngn;
    const holds = d.orders.filter((o) => o.order_type === 'hold' && o.status !== 'Completed');
    const sportsRev = d.sport_bookings.reduce((s, b) => s + b.amount_ngn, 0) + d.hospitality.reduce((s, h) => s + h.est_total_ngn, 0);
    const inbox = d.reports.filter((r) => currentRole().reads.includes(r.role));
    const unreviewed = inbox.filter((r) => !r.reviewed).length;
    const isToday = (ts) => lagosDateOf(ts) === today;
    const walkins = d.orders.filter((o) => ['Reception Kiosk', 'Front Desk POS'].includes(o.channel));
    const pregnant = d.maternity.filter((x) => x.stage_index === 0).length;
    const tasks = farmTaskState();
    const tasksDone = meta().farm_tasks.filter((t) => tasks[t.id]).length;
    const weights = weightLog();
    const cards = {
      herd: kpi({ icon: 'paw-print', label: 'Animals on-site', value: `<span class="num">${m.herd.total}</span>`, sub: `${m.animals_available} in showroom · ${m.animals_reserved} reserved now` }),
      revenue: kpi({ icon: 'trending-up', label: 'Live revenue · this month', value: money(m.revenue_ngn), sub: `${money(m.revenue_today_ngn, 'font-bold text-forest')} today · ${m.orders_count} orders · ${m.orders_pending} pending`, cls: bumped ? 'is-bumped' : '', extra: bumped ? `<span class="kpi-flash">+${fmt(delta)}</span>` : '' }),
      margin: kpi({ icon: 'flask-conical', label: 'Salt lick gross margin', value: `<span class="num">~${m.salt_lick_margin_pct}%</span>`, sub: `${money(salt.price_ngn)} retail · ${money(salt.unit_cost_ngn)} unit cost`, extra: '' }).replace('</p><p class="kpi-sub">', `</p><div class="margin-bar" title="Unit cost vs margin"><span style="width:${100 - m.salt_lick_margin_pct}%"></span><span style="width:${m.salt_lick_margin_pct}%"></span></div><p class="kpi-sub">`),
      fleet: `<div class="kpi"><div class="kpi-accent"></div><p class="kpi-label"><i data-lucide="truck"></i>Active fleet schedule</p><div class="mt-3 space-y-1.5">${m.fleet.map((f) => `
          <div class="fleet-row"><span class="fleet-dot" style="background:${f.status === 'Active' ? '#22A060' : '#C89B3C'}"></span><span class="font-bold text-forest">${esc(f.name)}</span>
          <span class="badge ${f.status === 'Active' ? 'badge-green' : 'badge-soft'} ml-auto">${esc(f.status)}</span></div>
          <p class="text-xs text-ink-500 pl-[19px] -mt-0.5">${esc(f.detail)}</p>`).join('')}</div></div>`,
      raise: kpi({ icon: 'sprout', label: 'Buy & Raise plans', value: `<span class="num">${m.raise_active}</span>`, sub: `${d.raise_plans.filter((p) => p.status === 'Pending').length} new to set up · ${money(d.raise_plans.reduce((s, p) => s + p.total_ngn, 0), 'font-bold text-forest')} contracted` }),
      sports: kpi({ icon: 'swords', label: 'Sports & Arena', value: money(sportsRev), sub: `${d.sport_bookings.filter((b) => b.booking_type === 'entry').length} fight entries · ${d.sport_bookings.filter((b) => b.booking_type === 'spectator').reduce((s, b) => s + b.seats, 0)} seats · ${d.hospitality.length} teams` }),
      holds: kpi({ icon: 'calendar-clock', label: '50-day holds', value: `<span class="num">${holds.length}</span>`, sub: `${money(holds.reduce((s, o) => s + o.deposit_ngn, 0), 'font-bold text-forest')} in reservation locks` }),
      reports: kpi({ icon: 'inbox', label: 'Reports to review', value: `<span class="num">${unreviewed}</span>`, sub: `${inbox.length} in your inbox · ${inbox.filter((r) => r.flag !== 'On track').length} need attention` }),
      pending: kpi({ icon: 'package-check', label: 'Orders to dispatch', value: `<span class="num">${d.orders.filter((o) => o.status === 'Pending' && o.order_type !== 'hold').length}</span>`, sub: `${d.group_buys.filter((g) => g.status === 'Pending').length} splits pending · ${d.orders.filter((o) => isToday(o.created_at)).length} new today` }),
      ward: kpi({ icon: 'baby', label: 'Maternity ward', value: `<span class="num">${d.maternity.length}</span>`, sub: `${pregnant} pregnant · ${d.maternity.length - pregnant} nursing or released` }),
      saltStock: kpi({ icon: 'boxes', label: 'Salt licks in store', value: `<span class="num">${salt.stock}</span>`, sub: `${d.agro_products.filter((p) => p.stock <= (p.reorder_at ?? 60)).length} products at reorder level` }),
      walkins: kpi({ icon: 'store', label: 'Walk-ins today', value: `<span class="num">${walkins.filter((o) => isToday(o.created_at)).length}</span>`, sub: `${money(walkins.filter((o) => isToday(o.created_at)).reduce((s, o) => s + o.total_ngn, 0), 'font-bold text-forest')} at the desk today` }),
      crm: kpi({ icon: 'contact', label: 'Customers on file', value: `<span class="num">${d.crm.summary.total}</span>`, sub: `${d.crm.summary.vip_gold} VIP Gold · ${d.crm.summary.with_account} with accounts` }),
      straws: kpi({ icon: 'dna', label: 'Straws banked', value: `<span class="num">${d.studs.reduce((s, x) => s + (x.booking_type === 'session' ? x.straws_available : 0), 0)}</span>`, sub: `${d.studs.reduce((s, x) => s + (x.booking_type === 'waitlist' ? x.waitlist_count : 0), 0)} breeders on the Garut waitlist` }),
      ai: kpi({ icon: 'syringe', label: 'AI appointments', value: `<span class="num">${d.ai_bookings.filter((b) => b.status !== 'Completed').length}</span>`, sub: `${d.ai_bookings.filter((b) => b.status === 'Pending').length} pending · ${d.ai_bookings.filter((b) => b.status === 'Confirmed').length} confirmed` }),
      tasks: kpi({ icon: 'clipboard-check', label: 'Tasks done today', value: `<span class="num">${tasksDone}/${meta().farm_tasks.length}</span>`, sub: `<span class="task-meter"><span style="width:${Math.round(tasksDone / meta().farm_tasks.length * 100)}%"></span></span>` }),
      weights: kpi({ icon: 'scale', label: 'Weights logged', value: `<span class="num">${weights.length}</span>`, sub: `${meta().weight_log_animals.length} show animals to weigh` }),
      pens: kpi({ icon: 'sparkles', label: 'Pens left to clean', value: `<span class="num">${meta().farm_tasks.filter((t) => t.group === 'Pen cleaning' && !tasks[t.id]).length}</span>`, sub: 'Muck out, bedding & disinfect' }),
    };
    const sets = {
      owner: ['herd', 'revenue', 'margin', 'fleet', 'raise', 'sports', 'holds', 'reports'],
      manager: ['revenue', 'sports', 'holds', 'reports'],
      supervisor: ['pending', 'ward', 'reports', 'saltStock'],
      receptionist: ['walkins', 'holds', 'raise', 'crm'],
      geneticist: ['straws', 'ai', 'ward', 'saltStock'],
      farm_worker: ['tasks', 'saltStock', 'weights', 'pens'],
    };
    $('#kpi-strip').innerHTML = (sets[role] || sets.owner).map((k) => cards[k]).join('');
    icons($('#kpi-strip'));
  }

  function renderHerd() {
    const herd = state.data.metrics.herd;
    const colors = [CHART.green, CHART.gold, CHART.blue, CHART.terracotta];
    $('#herd-total').textContent = herd.total;
    $('#herd-legend').innerHTML = herd.breakdown.map((b, i) => `
      <tr><td><span class="swatch" style="background:${colors[i]}"></span>${esc(b.label)}</td>
      <td class="text-right font-bold text-forest num">${b.count}</td><td class="text-right text-ink-500 num w-14">${Math.round(b.count / herd.total * 100)}%</td></tr>`).join('');
    // The chart is only built while its panel is visible, so it never measures a hidden canvas.
    if (!window.Chart || state.mode !== 'command' || !panelOn('herd') || state.cmdTab !== 'ops') return;
    const data = herd.breakdown.map((b) => b.count);
    if (state.charts.herd && state.charts.herd.canvas !== $('#chart-herd')) { state.charts.herd.destroy(); state.charts.herd = null; }
    if (state.charts.herd) { state.charts.herd.data.datasets[0].data = data; state.charts.herd.update(); state.charts.herd.resize(); return; }
    state.charts.herd = new window.Chart($('#chart-herd'), {
      type: 'doughnut',
      data: { labels: herd.breakdown.map((b) => b.label), datasets: [{ data, backgroundColor: colors, borderColor: '#fff', borderWidth: 2, hoverOffset: 6 }] },
      options: { cutout: '72%', maintainAspectRatio: false, plugins: { tooltip: { callbacks: { label: (c) => `${c.label}: ${c.parsed} animals (${Math.round(c.parsed / herd.total * 100)}%)` } } } },
    });
  }

  /* ------------------------------------------------------------ live feed */
  const FEED_GROUPS = { orders: ['orders'], group_buys: ['group_buys'], raise_plans: ['raise_plans'], sports: ['sport_bookings', 'challenges', 'hospitality'], ai_bookings: ['ai_bookings'], wholesale: ['wholesale'] };
  const FEED_LABELS = { all: 'All', orders: 'Orders', group_buys: 'Group-Buys', raise_plans: 'Buy & Raise', sports: 'Sports', ai_bookings: 'AI Bookings', wholesale: 'Wholesale' };
  const ROLE_FEED = {
    owner: { groups: ['orders', 'group_buys', 'raise_plans', 'sports', 'ai_bookings', 'wholesale'], title: 'Live orders, splits, plans & arena bookings', sub: 'Everything placed in the storefront, kiosk or arena lands here instantly' },
    manager: { groups: ['orders', 'group_buys', 'raise_plans', 'sports', 'wholesale'], title: 'Operations feed', sub: 'Orders, Buy & Raise intake, arena bookings and wholesale' },
    supervisor: { groups: ['orders', 'group_buys', 'raise_plans'], title: "Today's orders & dispatch", sub: 'Move each order from Pending to Dispatched to Completed' },
    receptionist: { groups: ['orders', 'raise_plans'], title: 'Walk-in orders & reservations', sub: 'Kiosk and front-desk sales, holds and Buy & Raise intake', filter: (i) => i.type !== 'orders' || ['Reception Kiosk', 'Front Desk POS'].includes(i.channel) },
    geneticist: { groups: ['ai_bookings'], title: 'AI vet appointments', sub: 'Confirm, then complete each insemination session' },
    farm_worker: { groups: [], title: '', sub: '' },
  };

  function feedItems() {
    const d = state.data;
    const items = [];
    const sportClass = (id) => sportsMeta().weight_classes.find((c) => c.id === id)?.label || '';
    d.orders.forEach((o) => items.push({
      key: 'o' + o.id, kind: o.order_type === 'hold' ? 'hold' : o.item_type === 'agro' ? 'agro' : 'order', type: 'orders', channel: o.channel, id: o.id, ref: o.ref, created_at: o.created_at, status: o.status,
      icon: o.order_type === 'hold' ? 'calendar-clock' : o.item_type === 'agro' ? 'package' : 'shopping-bag', amount: o.total_ngn,
      title: o.item_type === 'agro' ? `${o.quantity} × ${o.item_name}` : o.item_name, tag: o.item_type === 'animal' ? o.item_id : null,
      chip: o.order_type === 'hold' ? `Hold · ${daysBetween(lagosToday(), o.delivery_date)}d` : o.discount_pct ? `−${o.discount_pct}%` : '',
      meta: `${o.customer_name} · ${o.channel} · ${o.order_type === 'hold' ? `held until ${fmtDate(o.delivery_date, { day: 'numeric', month: 'short' })} · ${fmt(o.deposit_ngn)} lock` : o.item_type === 'agro' ? 'Agro retail' : o.fulfillment === 'processed' ? 'Processed & packed' : 'Live'} · ${o.delivery_zone_name}${o.order_type === 'hold' ? '' : ` · ${fmtDate(o.delivery_date, { day: 'numeric', month: 'short' })} ${o.delivery_slot}`}`,
    }));
    d.group_buys.forEach((g) => {
      const paid = g.participants.some((x) => x.paid) ? ` · ${g.participants.filter((x) => x.paid).length}/${g.participants.length} paid` : '';
      const who = `${g.organiser_name || g.participants[0]?.name || 'Organiser'}${g.participants.length > 1 ? ` + ${g.participants.length - 1}` : ''}`;
      const pickups = g.participants.filter((x) => x.fulfilment === 'pickup').length;
      const custom = g.split_mode === 'custom';
      const open = custom && g.open_ngn ? Math.max(0, Rules.openLeftNgn(g)) : 0;
      items.push({
        key: 'g' + g.id, kind: 'group', type: 'group_buys', id: g.id, ref: g.code, created_at: g.created_at, status: g.status, icon: 'users', amount: g.total_ngn,
        title: `${custom ? 'Custom' : `${g.shares}-way`} Share-a-Ram · ${g.animal_name}`, tag: g.animal_id,
        meta: custom
          ? `${who} · custom shares${open ? ` · ${pctText(bpOf(g.total_ngn - open, g.total_ngn))}% taken, ${pctText(bpOf(open, g.total_ngn))}% open` : ''}${pickups ? ` · ${pickups} pickup` : ''}${paid}`
          : `${who} · ${fmt(g.per_person_ngn)} each · ${Number(g.meat_share_kg).toFixed(1)}kg per share${pickups ? ` · ${pickups} pickup` : ''}${paid}`,
      });
    });
    d.raise_plans.forEach((p) => items.push({
      key: 'r' + p.id, kind: 'raise', type: 'raise_plans', id: p.id, ref: p.ref, created_at: p.created_at, status: p.status, icon: 'sprout', amount: p.paid_today_ngn, per: ' today',
      title: `Buy & Raise · ${p.starter_name}`, tag: null, chip: `${p.months} mo`,
      meta: `${p.customer_name} · ${p.plan_name} ${fmt(p.monthly_fee_ngn)}/mo · ready ${fmtDate(p.target_date, { month: 'short', year: 'numeric' })} at ~${p.projected_weight_kg}kg · ${p.channel}`,
    }));
    d.sport_bookings.forEach((b) => items.push({
      key: 's' + b.id, kind: 'sport', type: 'sport_bookings', id: b.id, ref: b.ref, created_at: b.created_at, status: b.status, icon: b.booking_type === 'entry' ? 'swords' : b.booking_type === 'spectator' ? 'armchair' : 'dumbbell', amount: b.amount_ngn,
      title: b.booking_type === 'entry' ? `Fight entry · ${b.ram_name} (${sportClass(b.weight_class)})` : b.booking_type === 'spectator' ? `${b.seats} ${b.seat_tier} seats · ${b.event_name}` : `Gym session · ${b.ram_name}`, tag: null,
      meta: `${b.name} · ${b.booking_type === 'gym' ? `${fmtDate(b.session_date, { day: 'numeric', month: 'short' })} ${b.session_slot}` : `${b.event_name} · ${fmtDate(b.event_date, { day: 'numeric', month: 'short' })}`}${b.package_ngn ? ' · + fight-week package' : ''}`,
    }));
    d.challenges.forEach((c) => items.push({
      key: 'c' + c.id, kind: 'challenge', type: 'challenges', id: c.id, ref: c.ref, created_at: c.created_at, status: c.status, icon: 'swords', amount: null, muted: 'Matchmaking',
      title: `Challenge · ${c.challenger_ram} vs ${c.contender_name}`, tag: null,
      meta: `${c.challenger_owner} · ${c.challenger_weight_kg}kg ${sportClass(c.weight_class)} · proposed ${fmtDate(c.proposed_date, { day: 'numeric', month: 'short' })}`,
    }));
    d.hospitality.forEach((h) => items.push({
      key: 'h' + h.id, kind: 'hospitality', type: 'hospitality', id: h.id, ref: h.ref, created_at: h.created_at, status: h.status, icon: 'globe', amount: h.est_total_ngn,
      title: `Visiting team · ${h.team_name} (${h.country})`, tag: null,
      meta: `${h.contact_name} · ${h.rams} rams, ${h.handlers} handlers · arrives ${fmtDate(h.arrival_date, { day: 'numeric', month: 'short' })} · ${h.nights} nights`,
    }));
    d.ai_bookings.forEach((b) => items.push({
      key: 'a' + b.id, kind: 'ai', type: 'ai_bookings', id: b.id, ref: b.ref, created_at: b.created_at, status: b.status, icon: b.booking_type === 'session' ? 'syringe' : 'calendar-check', amount: null, muted: 'No charge until AI',
      title: `${b.booking_type === 'session' ? 'AI session' : 'Semen waitlist'} · ${b.stud_name}`, tag: b.stud_id,
      meta: `${b.breeder_name} · ${b.female_count} females · preferred ${fmtDate(b.preferred_date, { day: 'numeric', month: 'short' })}${b.farm_location ? ' · ' + b.farm_location : ''}`,
    }));
    d.wholesale.forEach((w) => items.push({
      key: 'w' + w.id, kind: 'wholesale', type: 'wholesale', id: w.id, ref: w.ref, created_at: w.created_at, status: w.status, icon: 'repeat', amount: w.est_monthly_ngn, per: w.frequency === 'One-off' ? '' : ' / delivery',
      title: `${w.frequency} ${w.frequency === 'One-off' ? 'bulk order' : 'auto-restock'} · ${w.business_name}`, tag: null,
      meta: `${w.contact_name} · ${w.lines.map((l) => `${l.units} × ${l.name.replace('Suprema ', '')}`).join(', ')}`,
    }));
    return items.sort(byNewest);
  }

  function renderFeed() {
    const cfg = ROLE_FEED[state.role] || ROLE_FEED.owner;
    if (!cfg.groups.length) return;
    $('#feed-title').textContent = cfg.title;
    $('#feed-sub').textContent = cfg.sub;
    const types = cfg.groups.flatMap((g) => FEED_GROUPS[g]);
    const items = feedItems().filter((i) => types.includes(i.type) && (!cfg.filter || cfg.filter(i)));
    if (state.feedFilter !== 'all' && !cfg.groups.includes(state.feedFilter)) state.feedFilter = 'all';
    const counts = { all: items.length };
    cfg.groups.forEach((g) => { counts[g] = items.filter((i) => FEED_GROUPS[g].includes(i.type)).length; });
    const tabs = cfg.groups.length > 1 ? ['all', ...cfg.groups] : [];
    $('#feed-tabs').hidden = !tabs.length;
    $('#feed-tabs').innerHTML = tabs.map((k) => `<button type="button" role="tab" data-feed="${k}" aria-selected="${state.feedFilter === k}">${FEED_LABELS[k]}<span>${counts[k]}</span></button>`).join('');
    const firstRender = state.feedSeen === null;
    if (firstRender) state.feedSeen = new Set(feedItems().map((i) => i.key));
    const shown = items.filter((i) => state.feedFilter === 'all' || FEED_GROUPS[state.feedFilter].includes(i.type));
    $('#feed-list').innerHTML = shown.length ? shown.map((i) => {
      const flow = meta().status_flows[i.type];
      const isNew = !state.feedSeen.has(i.key);
      const recent = Date.now() - new Date(i.created_at).getTime() < 15 * 60000;
      return `<div class="feed-row ${isNew ? 'is-new' : ''}">
        <span class="feed-icon ${i.kind}"><i data-lucide="${i.icon}"></i></span>
        <div class="feed-main">
          <div class="feed-title"><span class="text-ink-500 font-bold text-xs tracking-wide">${esc(i.ref)}</span>${i.tag ? `<button type="button" class="tag-link" data-action="open-passport" data-id="${esc(i.tag)}"><i data-lucide="qr-code"></i>${esc(i.tag)}</button>` : ''}<span class="truncate">${esc(i.title)}</span>${i.chip ? `<span class="feed-chip">${esc(i.chip)}</span>` : ''}${recent ? '<span class="new-chip">NEW</span>' : ''}</div>
          <p class="feed-meta" title="${esc(i.meta)}">${esc(i.meta)} · ${ago(i.created_at)}</p>
        </div>
        <div class="feed-right">
          ${i.amount !== null ? `<span class="feed-amount">${money(i.amount)}${i.per ? `<span class="text-xs text-ink-500 font-semibold">${i.per}</span>` : ''}</span>` : `<span class="feed-amount is-muted">${esc(i.muted || '')}</span>`}
          <div class="status-seg" role="group" aria-label="Status for ${esc(i.ref)}">${flow.map((s, idx) => `<button type="button" data-status-type="${i.type}" data-status-id="${i.id}" data-status="${s}" data-tone="${TONES[idx]}" aria-pressed="${s === i.status}">${s}</button>`).join('')}</div>
        </div>
      </div>`;
    }).join('') : '<p class="text-center text-ink-500 py-10">Nothing here yet. Place an order in the storefront or kiosk.</p>';
    feedItems().forEach((i) => state.feedSeen.add(i.key));
    icons($('#feed-list'));
  }

  /* --------------------------------------------------- front-desk panels */
  function renderHolds() {
    const holds = state.data.orders.filter((o) => o.order_type === 'hold').sort((a, b) => a.delivery_date.localeCompare(b.delivery_date));
    $('#holds-list').innerHTML = holds.length ? holds.map((o) => {
      const days = daysBetween(lagosToday(), o.delivery_date);
      return `<div class="hold-row">
        <span class="hold-badge ${days <= 3 ? 'is-soon' : ''}"><b class="num">${Math.max(0, days)}</b><small>days</small></span>
        <span class="min-w-0 flex-1"><span class="flex flex-wrap items-center gap-1.5"><button type="button" class="tag-link" data-action="open-passport" data-id="${esc(o.item_id)}"><i data-lucide="qr-code"></i>${esc(o.item_id)}</button><span class="font-semibold text-forest truncate">${esc(o.item_name)}</span></span>
          <span class="text-xs text-ink-500 block mt-1">${esc(o.customer_name)} · until ${fmtDate(o.delivery_date, { weekday: 'short', day: 'numeric', month: 'short' })} · ${o.fulfillment === 'processed' ? 'slaughtered & packed' : 'live'} · ${esc(o.channel)}</span></span>
        <span class="text-right shrink-0"><span class="text-xs text-ink-500 block">Lock paid</span><span class="font-bold text-forest">${money(o.deposit_ngn)}</span><span class="status-chip s-${esc(o.status.toLowerCase())}">${esc(o.status)}</span></span>
      </div>`;
    }).join('') : '<p class="text-sm text-ink-500 py-4">No animals on hold. Use Reserve &amp; Hold in the kiosk or showroom.</p>';
    icons($('#holds-list'));
  }

  function renderRaiseList() {
    const plans = state.data.raise_plans;
    $('#raise-list').innerHTML = plans.length ? plans.slice(0, 6).map((p) => {
      const elapsed = Math.max(0, daysBetween(lagosDateOf(p.created_at), lagosToday()));
      const totalDays = Math.max(1, daysBetween(lagosDateOf(p.created_at), p.target_date));
      return `<div class="raise-row">
        <span class="mini-icon raise"><i data-lucide="sprout"></i></span>
        <span class="min-w-0 flex-1"><span class="font-semibold text-forest block truncate">${esc(p.ref)} · ${esc(p.starter_name)}</span>
          <span class="text-xs text-ink-500 block truncate">${esc(p.customer_name)} · ${esc(p.plan_name)} · ${p.months} months · ready ${fmtDate(p.target_date, { day: 'numeric', month: 'short', year: 'numeric' })}</span>
          <span class="raise-progress"><span style="width:${Math.min(100, Math.round(elapsed / totalDays * 100))}%"></span></span></span>
        <span class="text-right shrink-0"><span class="text-xs text-ink-500 block">~${p.projected_weight_kg}kg</span><span class="font-bold text-forest text-sm">${money(p.monthly_fee_ngn)}<small class="text-ink-500">/mo</small></span><span class="status-chip s-${esc(p.status.toLowerCase())}">${esc(p.status)}</span></span>
      </div>`;
    }).join('') : '<p class="text-sm text-ink-500 py-4">No Buy &amp; Raise plans yet.</p>';
    icons($('#raise-list'));
  }

  function renderLookup() {
    const q = state.lookupQ.trim().toLowerCase();
    const digits = q.replace(/\D/g, '');
    const coded = q.length >= 4 ? [...state.data.orders, ...state.data.raise_plans, ...state.data.sport_bookings].filter((o) => String(o.ref || '').toLowerCase().includes(q)) : [];
    const codePhones = new Set(coded.map((o) => String(o.customer_phone || o.phone || '').replace(/\D/g, '')).filter(Boolean));
    const rows = state.data.crm.customers.filter((c) => !q || c.name.toLowerCase().includes(q) || (digits.length >= 3 && c.phone.replace(/\D/g, '').includes(digits)) || c.email.toLowerCase().includes(q) || codePhones.has(c.phone.replace(/\D/g, '')));
    $('#lookup-list').innerHTML = rows.length ? rows.slice(0, q ? 8 : 5).map((c) => `<div class="lookup-row">
      <span class="role-avatar is-light">${esc(c.name.replace(/^(mr|mrs|ms|dr|chief|alhaji|pastor|engr)\.?\s+/i, '').split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase())}</span>
      <span class="min-w-0 flex-1"><span class="font-semibold text-forest block truncate">${esc(c.name)}</span><span class="text-xs text-ink-500 block truncate">${esc(c.phone || c.email || '—')} · ${c.orders_count} orders · last seen ${ago(c.last_activity)}</span></span>
      <span class="text-right shrink-0">${tierBadge(c)}<span class="block text-sm font-bold text-forest mt-1">${money(c.total_spend_ngn)}</span></span>
    </div>`).join('') + (coded.length ? `<p class="text-xs text-[#14653D] font-semibold mt-2">Matched code ${coded.slice(0, 3).map((o) => esc(o.ref)).join(', ')}</p>` : q ? '' : '<p class="text-xs text-ink-500 mt-2">Showing top customers. Type to search all.</p>') : `<p class="text-sm text-ink-500 py-4">No customer matches “${esc(state.lookupQ)}”.</p>`;
    icons($('#lookup-list'));
  }

  const tierBadge = (c) => `<span class="tier-badge t-${c.tier}">${c.tier === 'vip_gold' ? '<i data-lucide="crown"></i>' : c.tier === 'loyal_silver' ? '<i data-lucide="medal"></i>' : ''}${esc(c.tier_label)}</span>`;

  function renderSportsOps() {
    const events = upcomingEvents();
    const d = state.data;
    $('#sports-ops').innerHTML = `
      <div class="ops-events">${events.map((e) => `<div class="ops-event">
        <div class="flex items-baseline justify-between gap-2"><p class="font-bold text-forest text-sm leading-tight">${esc(e.name)}</p><span class="text-xs text-ink-500 shrink-0">${fmtDate(e.date, { day: 'numeric', month: 'short' })}</span></div>
        ${sportsMeta().weight_classes.map((c) => { const sl = classSlots(e, c.id); return `<div class="ops-class"><span>${esc(c.label)}</span><span class="sp-meter"><span style="width:${Math.round(sl.taken / sl.capacity * 100)}%"></span></span><b class="${sl.left <= 1 ? 'text-[#9A3412]' : ''}">${sl.taken}/${sl.capacity}</b></div>`; }).join('')}
        <p class="text-xs text-ink-500 mt-1.5">${sportsMeta().seat_tiers.map((t) => { const sl = seatSlots(e, t.id); return `${sl.sold}/${sl.capacity} ${t.id}`; }).join(' · ')} seats sold</p>
      </div>`).join('')}</div>
      <div class="grid sm:grid-cols-3 gap-3 mt-4">
        <div class="ops-stat"><b class="num">${d.sport_bookings.length}</b><span>arena bookings</span></div>
        <div class="ops-stat"><b class="num">${d.challenges.filter((c) => c.status === 'Pending').length}</b><span>challenges awaiting matchmaking</span></div>
        <div class="ops-stat"><b class="num">${d.hospitality.reduce((s, h) => s + h.rams, 0)}</b><span>visiting rams stabled or booked</span></div>
      </div>
      <button type="button" class="link-forest mt-4" data-action="goto-sports"><i data-lucide="arrow-up-right"></i>Open the Sports &amp; Arena site</button>`;
    icons($('#sports-ops'));
  }

  function renderStudBank() {
    const d = state.data;
    $('#studbank-list').innerHTML = d.studs.map((s) => {
      const session = s.booking_type === 'session';
      const pending = d.ai_bookings.filter((b) => b.stud_id === s.id && b.status !== 'Completed').length;
      return `<div class="stud-row">
        <span class="stud-thumb">${img(s.image, s.name, session ? 'goat' : 'ram', s.name)}</span>
        <span class="min-w-0 flex-1"><button type="button" class="tag-link" data-action="open-passport" data-id="${esc(s.id)}"><i data-lucide="qr-code"></i>${esc(s.id)}</button>
          <span class="font-semibold text-forest block mt-1 truncate">${esc(s.name)}</span><span class="text-xs text-ink-500 block">${esc(s.eta)} · ${pending} open booking${pending === 1 ? '' : 's'}</span></span>
        <span class="text-right shrink-0"><span class="font-display text-3xl text-forest leading-none num">${session ? s.straws_available : s.waitlist_count}</span><span class="block text-[11px] text-ink-500 font-bold uppercase tracking-wide">${session ? 'straws' : 'waitlist'}</span></span>
      </div>`;
    }).join('') + '<div class="flex items-start gap-3 p-3 rounded-xl bg-forest-50 border border-forest-100 text-xs text-forest mt-3"><i data-lucide="shield-check" class="w-4 h-4 shrink-0"></i><span>100% controlled AI by in-house vets: zero natural mating contact.</span></div>';
    icons($('#studbank-list'));
  }

  /* ------------------------------------------------- farm worker (local) */
  const tasksKey = () => 'suprema.tasks.' + lagosToday();
  const weightsKey = () => 'suprema.weights.' + lagosToday();
  const readJSON = (k, fb) => { try { return JSON.parse(localStorage.getItem(k)) ?? fb; } catch (e) { return fb; } };
  const writeJSON = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* storage blocked: lasts until refresh */ } };
  const farmTaskState = () => readJSON(tasksKey(), {});
  const weightLog = () => readJSON(weightsKey(), []);

  function renderTasks() {
    const done = farmTaskState();
    const groups = {};
    meta().farm_tasks.filter((t) => t.group !== 'Pen cleaning').forEach((t) => { (groups[t.group] = groups[t.group] || []).push(t); });
    const count = meta().farm_tasks.filter((t) => done[t.id]).length;
    $('#tasks-sub').textContent = `${count} of ${meta().farm_tasks.length} done today · salt-lick ticks take a block from store`;
    $('#tasks-list').innerHTML = Object.entries(groups).map(([g, list]) => `<p class="task-group">${esc(g)}</p>${list.map((t) => taskRow(t, done)).join('')}`).join('');
    renderPens(done);
    icons($('#tasks-list'));
  }

  const taskRow = (t, done) => `<button type="button" class="task-row ${done[t.id] ? 'is-done' : ''}" data-task="${t.id}" aria-pressed="${!!done[t.id]}" ${done[t.id] && t.stock_product ? 'disabled' : ''}>
    <span class="task-box"><i data-lucide="check"></i></span>
    <span class="min-w-0 flex-1 text-left"><span class="font-semibold block">${esc(t.label)}</span><span class="text-xs text-ink-500">${t.time ? esc(t.time) + ' · ' : ''}${done[t.id] ? `Done at ${fmtTime(done[t.id])}${t.stock_product ? ' · 1 block logged' : ''}` : t.stock_product ? 'Takes 1 block from the store' : 'To do'}</span></span>
  </button>`;

  function renderPens(done = farmTaskState()) {
    $('#pens-list').innerHTML = `<p class="task-group">Pen cleaning</p>` + meta().farm_tasks.filter((t) => t.group === 'Pen cleaning').map((t) => taskRow(t, done)).join('');
    const sel = $('#weight-animal');
    if (!sel.options.length) sel.innerHTML = meta().weight_log_animals.map((id) => { const a = findAnimal(id); return `<option value="${id}">${id} · ${esc(a?.name || '')}</option>`; }).join('');
    const logs = weightLog();
    $('#weight-log').innerHTML = logs.length ? logs.slice().reverse().map((w) => { const a = findAnimal(w.animal); const diff = a ? round1(w.kg - a.weight_kg) : 0; return `<div class="mv"><span class="text-xs text-ink-500 tabular-nums">${fmtTime(w.at)}</span><span class="min-w-0"><span class="font-semibold text-forest">${esc(w.animal)}</span><span class="block text-xs text-ink-500 truncate">${esc(a?.name || '')}</span></span><span class="font-bold text-forest">${w.kg}kg</span><span class="text-xs ${diff >= 0 ? 'text-[#14653D]' : 'text-[#B45309]'}">${diff >= 0 ? '+' : ''}${diff}kg</span></div>`; }).join('') : '<p class="text-sm text-ink-500">No weights logged yet today.</p>';
    $('#weight-log').classList.toggle('movement-log', logs.length > 0);
    icons($('#pens-list'));
  }

  async function toggleTask(id, btn) {
    const t = meta().farm_tasks.find((x) => x.id === id);
    const done = farmTaskState();
    if (done[id] && t.stock_product) return;
    if (!done[id] && t.stock_product) {
      await withBusy(btn, async () => {
        try {
          await Data.adjustStock(t.stock_product, -1, `${t.label.replace('New salt-lick block · ', 'Salt-lick replenishment · ')} · Farm Worker`);
          done[id] = isoNow(); writeJSON(tasksKey(), done);
          await refreshAfterChange();
          toast(`Logged: ${esc(t.label)}. Salt-lick store is now <strong>${findProduct(t.stock_product).stock}</strong>.`, 'ok', 'boxes');
        } catch (err) { toast(esc(err.message), 'error'); }
      });
      return;
    }
    if (done[id]) delete done[id]; else done[id] = isoNow();
    writeJSON(tasksKey(), done);
    renderTasks(); renderKPIs();
  }

  /* ------------------------------------------------------ reports module */
  const flagTone = (f) => (f === 'Urgent' ? 'urgent' : f === 'Needs attention' ? 'attention' : 'ok');

  function renderInbox() {
    const me = currentRole();
    const all = state.data.reports.filter((r) => me.reads.includes(r.role));
    const unrev = all.filter((r) => !r.reviewed);
    $('#inbox-count').textContent = unrev.length ? `${unrev.length} new` : '';
    $('#inbox-sub').textContent = me.id === 'owner' ? 'All staff and manager reports' : `Reports from ${me.reads.map(roleLabel).join(', ').replace(/, ([^,]*)$/, ' and $1')}`;
    $('#inbox-tabs').innerHTML = [['unreviewed', 'To review', unrev.length], ['all', 'All', all.length]].map(([k, l, n]) => `<button type="button" role="tab" data-inbox="${k}" aria-selected="${state.inboxFilter === k}">${l}<span>${n}</span></button>`).join('');
    const shown = state.inboxFilter === 'all' ? all : unrev;
    $('#inbox-list').innerHTML = shown.length ? shown.map((r) => {
      const author = roleById(r.role);
      return `<article class="report-card ${r.reviewed ? 'is-reviewed' : ''}">
        <div class="flex items-start gap-3">
          <span class="role-avatar is-light">${esc(author?.initials || '?')}</span>
          <div class="min-w-0 flex-1">
            <p class="text-xs text-ink-500"><b class="text-forest">${esc(r.author)}</b> · ${esc(roleLabel(r.role))} → ${r.recipients.map(roleLabel).map(esc).join(' &amp; ')} · ${ago(r.created_at)}</p>
            <p class="font-semibold text-forest mt-1 leading-snug">${esc(r.title)}</p>
          </div>
          <span class="flag-chip f-${flagTone(r.flag)}">${esc(r.flag)}</span>
        </div>
        <p class="report-text">${esc(r.summary)}</p>
        <div class="flex flex-wrap items-center justify-between gap-2 mt-3">
          <span class="text-xs text-ink-500">${esc(r.ref)} · ${esc(r.shift)}${r.reviewed ? ` · reviewed by ${esc(roleLabel(r.reviewed_by))}` : ''}</span>
          <button type="button" class="review-btn" data-review="${r.id}" data-reviewed="${r.reviewed}" aria-pressed="${r.reviewed}"><i data-lucide="${r.reviewed ? 'check-check' : 'check'}"></i>${r.reviewed ? 'Reviewed' : 'Mark Reviewed'}</button>
        </div>
      </article>`;
    }).join('') : `<p class="text-sm text-ink-500 py-6 text-center">${state.inboxFilter === 'all' ? 'No reports yet.' : 'All caught up. Nothing waiting for review.'}</p>`;
    icons($('#inbox-list'));
  }

  function renderReportForm() {
    const me = currentRole();
    if (!me.reports_to.length) return;
    const form = $('#report-form');
    if (state.reportFormRole !== me.id) {
      state.reportFormRole = me.id;
      form.reset();
      clearFormError(form);
      $('#report-title').textContent = `${me.report_name} → ${me.reports_to.map(roleLabel).join(' & ')}`;
      $('#report-route').textContent = `From ${me.holder}, ${me.title}`;
      $('#report-shift').innerHTML = meta().report_options.shifts.map((s) => `<option${s === (me.id === 'farm_worker' ? meta().report_options.shifts[0] : 'Full day') ? ' selected' : ''}>${esc(s)}</option>`).join('');
      state.reportFlag = meta().report_options.flags[0];
      $('#report-flags').innerHTML = meta().report_options.flags.map((f) => `<button type="button" role="radio" data-report-flag="${esc(f)}" aria-checked="${f === state.reportFlag}" class="justify-center !px-1 !text-[12.5px]">${esc(f)}</button>`).join('');
      $('#report-recipients').innerHTML = `<i data-lucide="corner-up-right"></i><span>Auto-routed to <b>${me.reports_to.map((id) => `${esc(roleLabel(id))} (${esc(roleById(id).holder)})`).join(' and ')}</b></span>`;
      icons($('#report-recipients'));
    }
    const mine = state.data.reports.filter((r) => r.role === me.id).slice(0, 3);
    $('#my-reports').innerHTML = mine.length ? mine.map((r) => `<div class="mv"><span class="text-xs text-ink-500 tabular-nums">${ago(r.created_at)}</span><span class="min-w-0"><span class="font-semibold text-forest block truncate">${esc(r.title)}</span><span class="block text-xs text-ink-500 truncate">${esc(r.ref)} → ${r.recipients.map(roleLabel).map(esc).join(' & ')}</span></span><span class="flag-chip f-${flagTone(r.flag)}">${esc(r.flag)}</span><span class="text-xs ${r.reviewed ? 'text-[#14653D] font-bold' : 'text-ink-500'}">${r.reviewed ? 'Reviewed' : 'Sent'}</span></div>`).join('') : '<p class="text-sm text-ink-500">No reports sent yet.</p>';
    $('#my-reports').classList.toggle('movement-log', mine.length > 0);
  }

  /* One click drafts a plain-English summary from what the system already knows. */
  function draftReport() {
    const d = state.data, today = lagosToday(), me = currentRole();
    const isToday = (ts) => lagosDateOf(ts) === today;
    const date = fmtDate(today, { weekday: 'short', day: 'numeric', month: 'short' });
    const lines = [];
    let title = `${me.report_name} · ${date}`;
    if (me.id === 'farm_worker') {
      const done = farmTaskState();
      const fin = meta().farm_tasks.filter((t) => done[t.id]);
      const left = meta().farm_tasks.filter((t) => !done[t.id]);
      lines.push(`Done (${fin.length}/${meta().farm_tasks.length}): ${fin.map((t) => t.label).join('; ') || 'nothing ticked yet'}.`);
      if (left.length) lines.push(`Still to do: ${left.map((t) => t.label).join('; ')}.`);
      const w = weightLog();
      if (w.length) lines.push(`Weights logged: ${w.map((x) => `${x.animal} ${x.kg}kg`).join(', ')}.`);
      title = `Shift summary: ${fin.length} of ${meta().farm_tasks.length} tasks done`;
    } else if (me.id === 'receptionist') {
      const walk = d.orders.filter((o) => isToday(o.created_at) && ['Reception Kiosk', 'Front Desk POS'].includes(o.channel));
      const holds = walk.filter((o) => o.order_type === 'hold');
      const raise = d.raise_plans.filter((p) => isToday(p.created_at));
      lines.push(`${walk.length} walk-in order${walk.length === 1 ? '' : 's'} today worth ${fmt(walk.reduce((s, o) => s + o.total_ngn, 0))}.`);
      if (holds.length) lines.push(`${holds.length} Reserve & Hold: ${holds.map((o) => `${o.customer_name} until ${fmtDate(o.delivery_date, { day: 'numeric', month: 'short' })}`).join('; ')}.`);
      lines.push(`${raise.length} Buy & Raise intake${raise.length === 1 ? '' : 's'} today.`);
      lines.push('Cash and transfers to be matched against the POS at close.');
      title = `End-of-day desk report: ${walk.length} walk-ins, ${holds.length} hold${holds.length === 1 ? '' : 's'}`;
    } else if (me.id === 'geneticist') {
      const banked = d.studs.filter((s) => s.booking_type === 'session').reduce((s, x) => s + x.straws_available, 0);
      lines.push(`Semen bank: ${banked} graded straws banked. ${d.ai_bookings.filter((b) => b.status === 'Pending').length} AI booking(s) pending, ${d.ai_bookings.filter((b) => b.status === 'Confirmed').length} confirmed.`);
      lines.push(`Maternity: ${d.maternity.map((m) => `${m.tag_id} ${m.stage}`).join('; ')}.`);
      title = `Breeding & vet update: ${banked} straws banked`;
    } else if (me.id === 'supervisor') {
      const pend = d.orders.filter((o) => o.status === 'Pending' && o.order_type !== 'hold');
      lines.push(`${pend.length} order(s) waiting for dispatch, ${d.orders.filter((o) => o.status === 'Dispatched').length} out for delivery.`);
      lines.push(`${d.reports.filter((r) => me.reads.includes(r.role) && !r.reviewed).length} staff report(s) still to review.`);
      lines.push(`Salt-lick store at ${findProduct('AGR-001').stock} blocks. Maternity ward: ${d.maternity.length} females.`);
      title = `Supervisor daily report: ${pend.length} orders to dispatch`;
    } else if (me.id === 'manager') {
      const m = d.metrics;
      lines.push(`Revenue today ${fmt(m.revenue_today_ngn)}; ${m.orders_pending} orders pending; ${m.holds_active} animals on Reserve & Hold.`);
      lines.push(`Arena: ${d.sport_bookings.length} bookings, ${d.challenges.filter((c) => c.status === 'Pending').length} challenges awaiting matchmaking, ${d.hospitality.length} visiting teams.`);
      lines.push(`Buy & Raise: ${m.raise_active} active plans.`);
      title = `Manager summary: ${fmt(m.revenue_today_ngn)} today, ${m.holds_active} holds`;
    }
    const form = $('#report-form');
    form.title.value = title.slice(0, 100);
    form.summary.value = lines.join(' ').slice(0, 1500);
    clearFormError(form);
    toast('Draft filled from today\'s activity. Edit anything before sending.', 'ok', 'wand-sparkles');
  }

  /* ------------------------------------------------- existing back-office */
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
      ['Reserved, held & dispatched', animals.filter((a) => !a.listed).map((a) => chip(a.id, `${a.name} · ${a.status}`))],
      ['Maternity ward', state.data.maternity.map((m) => chip(m.tag_id, m.breed))],
      ['Elite studs', state.data.studs.map((s) => chip(s.id, s.name))],
    ];
    $('#registry').innerHTML = groups.map(([title, chips]) => `<div class="registry-group"><p>${title}</p><div>${chips.join('')}</div></div>`).join('') +
      `<div class="p-4 rounded-2xl bg-ivory border border-ivory-300 flex items-center gap-4"><div class="qr-frame !p-1.5 !shadow-none shrink-0">${qrSVG(siteLink('passport/SUP-014'), 88)}</div><p class="text-xs text-ink-500">Each passport QR resolves to the animal's verified record: lineage, weights, vaccinations and genetics status. Customers scan it at delivery.</p></div>`;
    icons($('#registry'));
  }

  function renderStaff() {
    const cols = [['pos', 'POS sales'], ['stock', 'Stock'], ['pricing', 'Prices'], ['dispatch', 'Dispatch'], ['breeding', 'Breeding'], ['finance', 'Finance'], ['crm', 'CRM'], ['staff', 'Staff admin']];
    $('#perm-table').innerHTML = `
      <thead><tr><th>Role</th>${cols.map(([, l]) => `<th>${l}</th>`).join('')}</tr></thead>
      <tbody>${state.data.staff_roles.map((r) => `<tr class="${r.id === state.role ? 'is-me' : ''}">
        <td><p class="font-bold text-forest">${esc(r.role)}</p><p class="text-xs text-ink-500">${esc(r.holder)} · ${esc(r.scope)}</p></td>
        ${cols.map(([k, l]) => `<td>${r.permissions[k] ? `<span class="perm-yes" title="${esc(r.role)} can: ${l}"><i data-lucide="check"></i></span>` : `<span class="perm-no" title="${esc(r.role)} cannot: ${l}"><i data-lucide="minus"></i></span>`}</td>`).join('')}
      </tr>`).join('')}</tbody>`;
    icons($('#perm-table'));
  }

  function renderStock() {
    const prev = state.prevStock || {};
    $('#stock-list').innerHTML = state.data.agro_products.map((p) => {
      const dir = prev[p.id] === undefined || prev[p.id] === p.stock ? '' : p.stock > prev[p.id] ? 'tick-up' : 'tick-down';
      const low = p.stock <= (p.reorder_at ?? 60);
      const restock = Math.max(1, Math.round((p.stock_target || 100) / 20));
      return `<div class="stock-card">
        <div class="flex items-start justify-between gap-2"><p class="font-bold text-forest text-sm leading-snug">${esc(p.name.replace('Suprema ', ''))}</p>${low ? '<span class="badge badge-amber"><i data-lucide="triangle-alert"></i>Reorder</span>' : ''}</div>
        <p class="mt-3"><span class="stock-num ${dir}">${p.stock}</span> <span class="text-sm text-ink-500">${p.unit}s</span></p>
        <p class="text-xs text-ink-500 mt-1">Stock value ${money(p.stock * p.price_ngn, 'font-semibold text-forest')}</p>
        <div class="mt-3 flex gap-2">
          <button type="button" class="btn btn-outline btn-sm flex-1" data-action="stock" data-id="${p.id}" data-delta="-1" ${p.stock ? '' : 'disabled'}><i data-lucide="minus"></i>1 Sale</button>
          <button type="button" class="btn btn-forest btn-sm flex-1" data-action="stock" data-id="${p.id}" data-delta="${restock}"><i data-lucide="plus"></i>${restock} Restock</button>
        </div>
      </div>`;
    }).join('');
    state.prevStock = Object.fromEntries(state.data.agro_products.map((p) => [p.id, p.stock]));
    const shortName = (id) => (findProduct(id)?.name || id).replace('Suprema ', '').replace('Multivitamin ', '');
    $('#movement-log').innerHTML = state.data.stock_movements.slice(0, 14).map((m) => `
      <div class="mv"><span class="text-xs text-ink-500 tabular-nums">${lagosDateOf(m.created_at) === lagosToday() ? fmtTime(m.created_at) : fmtDate(lagosDateOf(m.created_at), { day: 'numeric', month: 'short' })}</span>
      <span class="min-w-0"><span class="font-semibold text-forest block truncate">${esc(shortName(m.product_id))}</span><span class="block text-xs text-ink-500 truncate">${esc(m.reason)}</span></span>
      <span class="mv-delta ${m.delta > 0 ? 'up' : 'down'}">${m.delta > 0 ? '+' : ''}${m.delta}</span>
      <span class="text-xs text-ink-500 tabular-nums">bal ${m.stock_after}</span></div>`).join('');
    icons($('#stock-list'));
  }

  /* ------------------------------------------------------------------ CRM */
  function renderCRM() {
    const crm = state.data.crm;
    const s = crm.summary;
    $('#crm-kpis').innerHTML = [
      kpi({ icon: 'contact', label: 'Customers', value: `<span class="num">${s.total}</span>`, sub: `${s.with_account} with Suprema accounts` }),
      kpi({ icon: 'crown', label: 'VIP Gold', value: `<span class="num">${s.vip_gold}</span>`, sub: `${fmt(meta().loyalty_tiers.find((t) => t.id === 'vip_gold').min_ngn)}+ lifetime spend` }),
      kpi({ icon: 'medal', label: 'Loyal Silver', value: `<span class="num">${s.loyal_silver}</span>`, sub: `${fmt(meta().loyalty_tiers.find((t) => t.id === 'loyal_silver').min_ngn)}+ lifetime spend` }),
      kpi({ icon: 'sprout', label: 'Buy & Raise subscribers', value: `<span class="num">${s.raise_subscribers}</span>`, sub: 'Monthly care plans running' }),
      kpi({ icon: 'wallet', label: 'Customer lifetime value', value: money(s.lifetime_value_ngn), sub: 'All tracked spend', cls: 'col-span-2 xl:col-span-1' }),
    ].join('');
    const top = crm.customers.slice(0, 4);
    $('#crm-top').innerHTML = top.map((c, i) => `<div class="top-card ${c.tier}">
      <div class="flex items-start justify-between gap-2"><span class="top-rank">#${i + 1}</span>${tierBadge(c)}</div>
      <p class="font-display text-xl text-forest font-semibold mt-2 leading-tight">${esc(c.name)}</p>
      <p class="text-xs text-ink-500 mt-1 truncate">${esc(c.sources.join(' · '))}</p>
      <div class="flex items-end justify-between gap-2 mt-3"><span>${money(c.total_spend_ngn, 'font-display text-2xl font-semibold text-forest')}<span class="block text-xs text-ink-500">${c.orders_count} orders</span></span>
        <button type="button" class="btn btn-outline btn-sm" data-action="open-campaign" data-audience="vip_gold" aria-label="Send a seasonal gift to ${esc(c.name)} and other VIP customers"><i data-lucide="gift"></i>Gift</button></div>
    </div>`).join('');
    const filters = [['all', 'All', s.total], ['vip_gold', 'VIP Gold', s.vip_gold], ['loyal_silver', 'Loyal Silver', s.loyal_silver], ['new', 'New', s.new], ['raise', 'Buy & Raise', s.raise_subscribers]];
    $('#crm-tiers').innerHTML = filters.map(([k, l, n]) => `<button type="button" role="tab" data-crm-tier="${k}" aria-selected="${state.crm.tier === k}">${l}<span>${n}</span></button>`).join('');
    renderCrmTable();
    $('#crm-campaigns').innerHTML = crm.campaigns.length ? crm.campaigns.map((c) => `<div class="campaign-row">
      <span class="mini-icon ${c.channel === 'Email' ? 'email' : 'whatsapp'}">${c.channel === 'Email' ? '<i data-lucide="mail"></i>' : brandIcon('whatsapp')}</span>
      <span class="min-w-0 flex-1"><span class="font-semibold text-forest block truncate">${esc(c.subject || c.offer || 'Promo offer')}</span><span class="text-xs text-ink-500 block truncate">${esc(c.ref)} · ${esc(c.channel)} → ${esc(c.audience_label)} · ${ago(c.created_at)}</span></span>
      <span class="text-right shrink-0"><b class="text-forest num">${c.recipients_count}</b><span class="block text-xs text-ink-500">sent</span></span>
    </div>`).join('') : '<p class="text-sm text-ink-500">No campaigns sent yet.</p>';
    icons($('[data-cmd-panel="crm"]'));
  }

  function renderCrmTable() {
    const q = state.crm.q.trim().toLowerCase();
    const digits = q.replace(/\D/g, '');
    const rows = state.data.crm.customers.filter((c) => (state.crm.tier === 'all' || (state.crm.tier === 'raise' ? c.raise_subscriber : c.tier === state.crm.tier))
      && (!q || c.name.toLowerCase().includes(q) || c.email.toLowerCase().includes(q) || (digits.length >= 3 && c.phone.replace(/\D/g, '').includes(digits))));
    $('#crm-table').innerHTML = `<div class="crm-row crm-head" role="row"><span>Customer</span><span>Email</span><span>Phone</span><span class="text-right">Total spend</span><span class="text-right">Orders</span><span>Last activity</span><span>Tier</span></div>` +
      (rows.length ? rows.map((c) => `<div class="crm-row" role="row">
        <span class="crm-name"><b>${esc(c.name)}</b>${c.has_account ? '<i data-lucide="user-check" title="Has a Suprema account"></i>' : ''}<small>${esc(c.sources.join(' · '))}</small></span>
        <span class="crm-cell" data-label="Email">${c.email ? esc(c.email) : '<span class="text-ink-400">—</span>'}</span>
        <span class="crm-cell" data-label="Phone">${esc(c.phone || '—')}</span>
        <span class="crm-cell text-right font-bold text-forest" data-label="Total spend">${money(c.total_spend_ngn)}</span>
        <span class="crm-cell text-right" data-label="Orders">${c.orders_count}</span>
        <span class="crm-cell" data-label="Last activity">${ago(c.last_activity)}</span>
        <span class="crm-cell" data-label="Tier">${tierBadge(c)}</span>
      </div>`).join('') : '<p class="text-sm text-ink-500 py-6 text-center">No customers match.</p>');
    icons($('#crm-table'));
  }

  const CAMPAIGN_TEMPLATES = [
    { id: 'xmas', label: 'Christmas Ram Gift Hamper', subject: 'A Christmas gift for you from Suprema', offer: 'Free Lagos delivery + a free salt-lick block', message: "Season's greetings from all of us at Suprema! As thanks for your loyalty, reserve your Christmas ram before 20 December and we'll deliver it free anywhere in Lagos, with a complimentary Suprema salt-lick block. Reply YES and we'll hold one for you." },
    { id: 'sallah', label: 'Sallah early-bird', subject: 'Lock your Sallah ram early (up to 50 days)', offer: '5% off when you Reserve & Hold early', message: 'Sallah is coming! Reserve & Hold your ram today with a small lock and we will keep it healthy and vet-checked at Suprema until your day. Early-bird customers get 5% off.' },
    { id: 'raise', label: 'Buy & Raise update', subject: 'Your Buy & Raise animal is growing well', offer: 'Free upgrade to Champion Care for 1 month', message: 'Your young animal is growing well at Suprema. This month, upgrade to Champion Care free for one month: premium ration, salt licks and a weight & photo update.' },
  ];

  function openCampaign(audience = 'vip_gold') {
    const crm = state.data.crm;
    const st = { channel: 'WhatsApp', audience };
    const body = openModal(`<form id="campaign-form" class="p-6 sm:p-9 space-y-5" novalidate>
      <div><p class="eyebrow text-gold-700"><span class="eyebrow-line"></span>CRM &amp; Loyalty</p><h3 id="modal-title" class="font-display text-3xl sm:text-4xl font-semibold text-forest mt-2 pr-12">Send Seasonal Gift / Promo Offer</h3>
        <p class="text-ink-500 mt-1">Compose once; we send it to everyone in the group with a phone or email on file.</p></div>
      <div class="grid sm:grid-cols-2 gap-4">
        <div class="field"><span class="label">Send by</span><div class="seg w-full grid grid-cols-2" role="radiogroup" aria-label="Channel">
          <button type="button" role="radio" data-camp-channel="WhatsApp" aria-checked="true" class="justify-center">${brandIcon('whatsapp')}WhatsApp</button>
          <button type="button" role="radio" data-camp-channel="Email" aria-checked="false" class="justify-center"><i data-lucide="mail"></i>Email</button></div></div>
        <label class="field"><span class="label">Send to</span><select class="select" name="audience" aria-label="Audience">${meta().campaign_audiences.map((a) => `<option value="${a.id}"${a.id === audience ? ' selected' : ''}>${esc(a.label)}</option>`).join('')}</select></label>
      </div>
      <div><p class="label mb-2">Start from a template</p><div class="flex flex-wrap gap-2">${CAMPAIGN_TEMPLATES.map((t) => `<button type="button" class="chip" data-camp-template="${t.id}">${esc(t.label)}</button>`).join('')}</div></div>
      <label class="field" data-camp-subject><span class="label">Email subject</span><input class="input" name="subject" maxlength="100" aria-label="Email subject"></label>
      <label class="field"><span class="label">Offer <span class="normal-case tracking-normal font-medium">(optional)</span></span><input class="input" name="offer" maxlength="120" placeholder="e.g. Free delivery + free salt-lick block" aria-label="Offer"></label>
      <label class="field"><span class="label">Message</span><textarea class="textarea" name="message" rows="4" required minlength="10" maxlength="600" aria-label="Message"></textarea></label>
      <div class="camp-preview" data-camp-preview></div>
      <div class="form-error" hidden></div>
      <div class="sheet-cta flex flex-wrap items-center gap-3"><button type="submit" class="btn btn-gold btn-lg flex-1"><i data-lucide="send"></i><span data-camp-send>Send</span></button></div>
    </form>`, { size: 'md' });
    const form = $('#campaign-form', body);
    const apply = (t) => { form.subject.value = t.subject; form.offer.value = t.offer; form.message.value = t.message; };
    apply(CAMPAIGN_TEMPLATES[0]);
    const preview = () => {
      st.audience = form.audience.value;
      const email = st.channel === 'Email';
      $('[data-camp-subject]', form).hidden = !email;
      form.subject.required = email;
      const recips = Rules.campaignRecipients(crm.customers, st.audience, st.channel);
      const first = recips[0] ? firstName(recips[0].name) : 'there';
      $('[data-camp-preview]', form).innerHTML = email
        ? `<div class="email-preview"><p class="text-xs text-ink-500">To: ${recips.length} ${esc(meta().campaign_audiences.find((a) => a.id === st.audience).label.toLowerCase())} · From: Suprema &lt;hello@suprema.ng&gt;</p><p class="font-bold text-forest mt-1">${esc(form.subject.value || '(no subject)')}</p><p class="text-sm mt-2 whitespace-pre-wrap">Dear ${esc(first)},\n\n${esc(form.message.value)}${form.offer.value ? `\n\n🎁 ${esc(form.offer.value)}` : ''}</p></div>`
        : `<div class="wa-frame"><div class="wa-bubble">Hello ${esc(first)}! ${esc(form.message.value)}${form.offer.value ? `\n\n🎁 <strong>${esc(form.offer.value)}</strong>` : ''}<span class="wa-meta">${fmtTime(isoNow())}<i data-lucide="check-check"></i></span></div></div>`;
      $('[data-camp-send]', form).textContent = recips.length ? `Send to ${recips.length} customer${recips.length === 1 ? '' : 's'}` : 'No one to send to';
      icons($('[data-camp-preview]', form));
    };
    preview();
    form.addEventListener('input', preview);
    form.addEventListener('change', preview);
    form.addEventListener('click', (e) => {
      const ch = e.target.closest('[data-camp-channel]');
      if (ch) { st.channel = ch.dataset.campChannel; $$('[data-camp-channel]', form).forEach((b) => b.setAttribute('aria-checked', String(b === ch))); preview(); }
      const t = e.target.closest('[data-camp-template]');
      if (t) { apply(CAMPAIGN_TEMPLATES.find((x) => x.id === t.dataset.campTemplate)); preview(); }
    });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!checkForm(form)) return;
      const v = formValues(form);
      withBusy($('button[type="submit"]', form), async () => {
        try {
          const res = await Data.createCampaign({ channel: st.channel, audience: v.audience, subject: st.channel === 'Email' ? v.subject : (v.subject || ''), message: v.message, offer: v.offer });
          await refreshAfterChange();
          closeModal();
          toast(`<strong>${esc(res.campaign.ref)}</strong>: ${esc(res.campaign.channel)} offer sent to ${res.campaign.recipients_count} ${esc(res.campaign.audience_label.toLowerCase())}. Logged in the campaign log.`, 'ok', 'send');
        } catch (err) { showFormError(form, err.message); }
      });
    });
  }

  function renderCommand() {
    if (!state.data) return;
    renderRoleBar();
    applyLayout();
    renderStatus();
    tickClocks();
    if (state.cmdTab === 'crm' && CRM_ROLES.includes(state.role)) { renderCRM(); return; }
    renderKPIs();
    const on = panelOn;
    if (on('herd')) renderHerd();
    if (on('feed')) renderFeed();
    if (on('holds')) renderHolds();
    if (on('raise')) renderRaiseList();
    if (on('lookup')) renderLookup();
    if (on('sports')) renderSportsOps();
    if (on('studbank')) renderStudBank();
    if (on('maternity')) renderMaternity();
    if (on('registry')) renderRegistry();
    if (on('tasks') || on('pens')) renderTasks();
    if (on('staff')) renderStaff();
    if (on('stock')) renderStock();
    if (on('inbox')) renderInbox();
    if (on('report')) renderReportForm();
  }

  /* ============================================================ PASSPORT */
  function passportSubject(id) {
    const a = state.data.animals.find((x) => x.id === id);
    if (a) {
      return {
        id, title: a.name, kind: a.category === 'Rare Goats' ? 'goat' : 'ram', image: a.images.face || a.images.profile, status: a.status, spin: `${a.id}:drag`,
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
        <img class="brand-watermark" src="assets/img/suprema-logo-3d.jpg" alt="" aria-hidden="true">
        <p class="eyebrow text-gold-300"><span class="eyebrow-line"></span>Suprema Digital Animal Passport</p>
        <div class="passport-top mt-5 flex items-start gap-5">
          <div class="flex-1 min-w-0">
            <p class="font-display text-5xl font-semibold tracking-wide">${esc(p.id)}</p>
            <p class="text-ivory/80 text-lg mt-1">${esc(p.title)}</p>
            <span class="badge ${statusBadge} mt-4">${esc(p.status)}</span>
            <p class="text-xs text-ivory/50 mt-4 font-mono break-all">${esc(shortLink('passport/' + p.id))}</p>
          </div>
          <div class="qr-frame shrink-0">${qrSVG(siteLink('passport/' + p.id), 136)}</div>
        </div>
      </div>
      <div class="bg-white">
        <div class="passport-section">
          <div class="flex gap-4 items-stretch">
            <div class="w-32 h-32 rounded-2xl overflow-hidden shrink-0 bg-forest">${img(p.image, p.title, p.kind, p.id, 'w-full h-full object-cover', p.spin || '')}</div>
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
            <button type="button" class="btn btn-outline" data-action="copy" data-copy="${esc(siteLink('passport/' + p.id))}"><i data-lucide="copy"></i>Copy passport link</button>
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
        <p class="text-sm text-ink-500 mt-2">Demo photography of the matching breeds from Wikimedia Commons, plus AI-generated 360° preview clips, used as listed below. Replace with Suprema's own herd photos and on-site walk-around footage before launch.</p>
        <ul class="mt-5 divide-y divide-ivory-300 text-sm">${meta().image_credits.map((c) => `
          <li class="py-3 flex flex-wrap gap-x-3 gap-y-1 justify-between"><span><span class="font-semibold text-forest">${esc(c.title)}</span> by ${esc(c.author)} <span class="text-ink-500">(${esc(c.files)})</span></span>
          ${c.source ? `<a class="text-gold-700 font-semibold underline underline-offset-2" href="${esc(c.source)}" target="_blank" rel="noopener">${esc(c.license)}</a>` : `<span class="text-gold-700 font-semibold">${esc(c.license)}</span>`}</li>`).join('')}</ul>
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
    // Browsers refuse fetch() on file:// pages; there the 3D twin is shown instead of footage.
    if (location.protocol === 'file:') return Promise.resolve({});
    if (!spinIndexPromise) {
      spinIndexPromise = fetch('assets/img/spin/index.json', { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : {}))
        .catch(() => ({}))
        .then((index) => { spinIndexLoaded = index; return index; });
    }
    return spinIndexPromise;
  }

  /* ================================================ 360° PICTURES ACROSS THE SITE
     The header's Photos / 360° switch applies to every animal picture tagged with img(..., spin):
     showroom and kiosk cards, Share-a-Ram, the split page and the passport. With 360° on, an
     animal that has been filmed turns slowly in place: its sprite.webp (24 pictures in one small
     image, written by tools/make_spin.py) is drawn on a canvas over the photo, cross-fading from
     picture to picture, and only while it is on screen. An animal not filmed yet keeps its photo
     with a "360° soon" badge. Moving the mouse across a picture turns it; big single pictures
     (split page, passport) can be dragged round. Reduced motion holds the front view. */
  let spinIndexLoaded = null;
  const hasFootage = (id) => !!spinIndexLoaded?.[id]?.sprite;
  const prefers360 = (id) => state.mediaView === '360' && hasFootage(id);
  const spinThumbs = new Set();
  const thumbOf = new WeakMap();
  const spriteCache = new Map();
  const SPIN_LAP_MS = 9000;

  function setMediaView(view) {
    if (view !== 'photo' && view !== '360') return;
    state.mediaView = view;
    try { localStorage.setItem('suprema.mediaView', view); } catch (e) { /* storage blocked: keep in memory */ }
    syncMediaSwitch();
    upgradeSpinSlots();
    if (view === '360' && navigator.connection?.saveData) toast('360° pictures are on. They use about 250 KB per animal shown.', 'ok', 'rotate-3d');
  }
  function syncMediaSwitch() {
    $$('[data-media]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.media === state.mediaView)));
  }

  function loadSprite(url) {
    if (!spriteCache.has(url)) {
      spriteCache.set(url, new Promise((resolve, reject) => {
        const im = new Image();
        im.decoding = 'async';
        im.onload = () => (im.decode ? im.decode().catch(() => {}) : Promise.resolve()).then(() => resolve(im));
        im.onerror = () => { spriteCache.delete(url); reject(new Error('sprite failed ' + url)); };
        im.src = url;
      }));
    }
    return spriteCache.get(url);
  }

  // The tile nearest the frame that shows the animal's face.
  function frontTile(entry) {
    const picks = entry.sprite.frames || [];
    const front = Number(entry.front_frame) || 0;
    let best = 0;
    picks.forEach((f, i) => { if (Math.abs(f - front) < Math.abs(picks[best] - front)) best = i; });
    return best;
  }

  const thumbSeen = 'IntersectionObserver' in window
    ? new IntersectionObserver((entries) => entries.forEach((e) => { const t = thumbOf.get(e.target); if (t) { t.visible = e.isIntersecting; if (t.visible) kickSpinLoop(); } }), { rootMargin: '120px' })
    : null;
  const thumbSize = 'ResizeObserver' in window
    ? new ResizeObserver((entries) => entries.forEach((e) => { const t = thumbOf.get(e.target); if (t) { t.w = e.contentRect.width; t.h = e.contentRect.height; drawThumb(t); } }))
    : null;

  /* Every tagged picture whose layer doesn't match the switch gets one: a turning canvas, a
     "360° soon" badge, or (on Photos) nothing. Runs after any render (see watchSpinSlots). */
  async function upgradeSpinSlots() {
    spinThumbs.forEach((t) => { if (!t.canvas.isConnected) detachThumb(t); });
    const mode = state.mediaView;
    const els = $$('[data-spin]').filter((el) => el.dataset.spinMode !== mode);
    if (!els.length) return;
    const index = mode === '360' ? await loadSpinIndex() : {};
    els.forEach((el) => {
      const host = el.parentElement;
      if (!el.isConnected || !host || el.dataset.spinMode === state.mediaView) return;
      el.dataset.spinMode = state.mediaView;
      $$(':scope > .spin-layer', host).forEach((layer) => { const t = thumbOf.get($('canvas', layer)); if (t) detachThumb(t); layer.remove(); });
      host.classList.remove('has-spin', 'spin-soon-host', 'spin-live-host');
      if (state.mediaView !== '360') return;
      const entry = index[el.dataset.spin];
      const layer = document.createElement('span');
      layer.className = 'spin-layer';
      layer.setAttribute('aria-hidden', 'true');
      host.classList.add('has-spin');
      if (entry?.sprite) {
        layer.innerHTML = '<canvas class="spin-thumb"></canvas>';
        el.after(layer);
        host.classList.add('spin-live-host');
        attachThumb(host, layer, entry, el.hasAttribute('data-spin-drag'));
      } else {
        layer.innerHTML = '<span class="spin-soon"><i data-lucide="rotate-3d"></i><span>360° soon</span></span>';
        el.after(layer);
        host.classList.add('spin-soon-host');
        icons(layer);
      }
    });
  }

  function attachThumb(host, layer, entry, drag) {
    const canvas = $('canvas', layer);
    const sp = entry.sprite;
    const t = { host, canvas, entry, sp, img: null, pos: frontTile(entry), dir: 1, last: 0, hover: null, holdUntil: 0, visible: !thumbSeen, w: 0, h: 0, off: [] };
    t.full = (Number(entry.arc) || 360) >= 360;
    thumbOf.set(canvas, t);
    spinThumbs.add(t);
    thumbSeen?.observe(canvas);
    thumbSize?.observe(canvas);
    const on = (type, fn, opts) => { host.addEventListener(type, fn, opts); t.off.push(() => host.removeEventListener(type, fn, opts)); };
    // Laptops: the mouse's place across the picture picks the angle.
    on('pointermove', (e) => { if (e.pointerType === 'mouse' && !t.drag) { const r = host.getBoundingClientRect(); t.hover = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)); kickSpinLoop(); } });
    on('pointerleave', () => { t.hover = null; t.holdUntil = performance.now() + 600; });
    if (drag) {
      host.classList.add('spin-drag');
      on('pointerdown', (e) => { if (e.button) return; t.drag = { x: e.clientX, y: e.clientY, pos: t.pos, moved: false, id: e.pointerId }; });
      on('pointermove', (e) => {
        const d = t.drag;
        if (!d || e.pointerId !== d.id) return;
        const dx = e.clientX - d.x;
        // Only a mostly sideways move turns the animal; an up-down swipe is left to scroll the page.
        if (!d.moved && (Math.abs(dx) < 8 || Math.abs(dx) < Math.abs(e.clientY - d.y) * 1.2)) return;
        if (!d.moved) { d.moved = true; try { host.setPointerCapture(d.id); } catch (err) { /* released */ } }
        const width = host.getBoundingClientRect().width || 1;
        t.pos = d.pos - dx / width * sp.tiles;
        if (!t.full) t.pos = Math.min(sp.tiles - 1, Math.max(0, t.pos));
        t.holdUntil = performance.now() + 1500;
        drawThumb(t);
      });
      const end = (e) => { if (t.drag && e.pointerId === t.drag.id) { t.dragged = e.type === 'pointerup' && t.drag.moved; t.drag = null; t.holdUntil = performance.now() + 1500; } };
      on('pointerup', end); on('pointercancel', end);
      // A drag ends in a click; it turned the animal, so it must not also open the photo zoom.
      on('click', (e) => { if (t.dragged) { t.dragged = false; e.stopPropagation(); e.preventDefault(); } }, true);
    }
    loadSprite(entry.path + sp.file).then((im) => { t.img = im; drawThumb(t); kickSpinLoop(); })
      .catch(() => { detachThumb(t); layer.remove(); host.classList.remove('has-spin', 'spin-live-host'); });
  }
  function detachThumb(t) {
    t.off.forEach((fn) => fn());
    t.off = [];
    thumbSeen?.unobserve(t.canvas);
    thumbSize?.unobserve(t.canvas);
    spinThumbs.delete(t);
  }

  function drawThumb(t) {
    if (!t.img || !t.canvas.isConnected) return;
    const w = t.w || t.canvas.clientWidth;
    const h = t.h || t.canvas.clientHeight;
    if (!w || !h) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = Math.round(w * dpr);
    const H = Math.round(h * dpr);
    const c = t.canvas;
    if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
    const g = c.getContext('2d');
    const { tiles, cols, tile_w: tw, tile_h: th } = t.sp;
    const i0 = Math.floor(t.pos);
    const f = t.pos - i0;
    const a = ((i0 % tiles) + tiles) % tiles;
    const b = t.full ? (a + 1) % tiles : Math.min(tiles - 1, a + 1);
    // Landscape footage fills the picture; a portrait clip in a wide picture is shown whole on the
    // studio green, so horns and hooves are never cut off.
    const whole = th > tw && W / H > (tw / th) * 1.15;
    const s = whole ? Math.min(W / tw, H / th) : Math.max(W / tw, H / th);
    const dw = tw * s;
    const dh = th * s;
    const dx = (W - dw) / 2;
    const dy = (H - dh) / 2;
    g.globalAlpha = 1;
    if (whole) { g.fillStyle = '#0D2B1D'; g.fillRect(0, 0, W, H); }
    g.drawImage(t.img, (a % cols) * tw, Math.floor(a / cols) * th, tw, th, dx, dy, dw, dh);
    if (f > 0.02 && b !== a) {
      g.globalAlpha = f;
      g.drawImage(t.img, (b % cols) * tw, Math.floor(b / cols) * th, tw, th, dx, dy, dw, dh);
      g.globalAlpha = 1;
    }
  }

  let spinRaf = 0;
  function kickSpinLoop() { if (!spinRaf && spinThumbs.size) spinRaf = requestAnimationFrame(spinLoop); }
  function spinLoop(now) {
    spinRaf = 0;
    if (document.hidden) return;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const covered = document.body.classList.contains('has-overlay') || document.body.classList.contains('lb-open');
    let running = false;
    spinThumbs.forEach((t) => {
      if (!t.canvas.isConnected) { detachThumb(t); return; }
      if (!t.visible || !t.img || !(t.w || t.canvas.clientWidth)) return;
      // Hidden behind the window: no drawing, but keep the loop alive to resume once it closes.
      if (covered && !t.canvas.closest('#modal, #drawer')) { running = true; t.last = 0; return; }
      const dt = t.last ? Math.min(100, now - t.last) : 16;
      t.last = now;
      const n = t.sp.tiles;
      const before = t.pos;
      if (t.hover != null) {
        // Glide toward the angle under the mouse.
        const target = t.hover * (t.full ? n : n - 1);
        let d = target - t.pos;
        if (t.full) { d = ((d % n) + n + n / 2) % n - n / 2; }
        t.pos += d * Math.min(1, dt / 90);
        running = running || Math.abs(d) > 0.01;
      } else if (!t.drag && !still && now > t.holdUntil) {
        const step = dt * n / SPIN_LAP_MS;
        if (t.full) t.pos = (t.pos + step) % n;
        else {
          // A partial lap sweeps back and forth instead of jumping.
          t.pos += step * t.dir;
          if (t.pos >= n - 1) { t.pos = n - 1; t.dir = -1; }
          if (t.pos <= 0) { t.pos = 0; t.dir = 1; }
        }
        running = true;
      } else if (now <= t.holdUntil) running = true;
      if (t.pos !== before) drawThumb(t);
    });
    if (running) spinRaf = requestAnimationFrame(spinLoop);
    else spinThumbs.forEach((t) => { t.last = 0; });
  }
  document.addEventListener('visibilitychange', () => { spinThumbs.forEach((t) => { t.last = 0; }); if (!document.hidden) kickSpinLoop(); });

  /* Renders replace markup all over the page; one observer catches new tagged pictures. */
  function watchSpinSlots() {
    let queued = false;
    new MutationObserver((records) => {
      if (queued || !records.some((r) => [...r.addedNodes].some((n) => n.nodeType === 1 && !n.classList?.contains('spin-layer')))) return;
      queued = true;
      requestAnimationFrame(() => { queued = false; upgradeSpinSlots(); });
    }).observe(document.body, { childList: true, subtree: true });
    upgradeSpinSlots();
  }

  function disposeSpin() {
    if (state.spinViewer) { state.spinViewer.dispose(); state.spinViewer = null; }
    $$('.is-portrait-spin').forEach((el) => el.classList.remove('is-portrait-spin'));
  }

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

  /* Breed profiles: standard withers height / body length (cm) at a reference weight,
     scaled to each animal's verified weight by the cube-root rule. */
  const BREED_TWIN = {
    'Balami': { h: 80, l: 92, refW: 75, leg: 0.58, palette: 'balami', horn: { turns: 1.15, r: 0.15, thick: 0.05, spread: 0.30, color: '#B59A72' }, ear: { len: 0.15, w: 0.05 } },
    'Uda': { h: 76, l: 84, refW: 62, leg: 0.58, palette: 'uda', horn: { turns: 1.05, r: 0.14, thick: 0.042, spread: 0.26, color: '#9C8869' }, ear: { len: 0.15, w: 0.048 } },
    'Yankasa': { h: 67, l: 72, refW: 46, leg: 0.55, palette: 'yankasa', horn: { turns: 0.85, r: 0.12, thick: 0.038, spread: 0.2, color: '#A99377' }, ear: { len: 0.12, w: 0.045 } },
    'Suprema Exotic Cross': { h: 74, l: 88, refW: 74, leg: 0.5, goat: true, palette: 'exoticGoat', horn: { arc: true, r: 0.24, thick: 0.034, spread: 0.08, color: '#6B5846' }, ear: { len: 0.19, w: 0.06 } },
    'Savanna Composite': { h: 62, l: 66, refW: 42, leg: 0.55, palette: 'savanna', horn: { turns: 0.75, r: 0.1, thick: 0.032, spread: 0.16, color: '#A38A68' }, ear: { len: 0.11, w: 0.04 } },
  };

  function spinShell(a, mode, entry = null) {
    const model = mode === 'footage' && entry ? spinModel(entry) : null;
    const stops = SPIN_STOPS.filter(([, deg]) => !model || model.covers(deg));
    return `<div class="spin-viewer" tabindex="0" role="application" aria-roledescription="360 degree viewer" aria-label="360° view of ${esc(a.id)} ${esc(a.name)}. Drag or use the arrow keys to rotate.">
      <div class="spin-stage"></div>
      <div class="spin-labels" aria-hidden="true"></div>
      <div class="spin-top">
        <span class="spin-badge"><i data-lucide="${mode === 'footage' ? 'video' : 'rotate-3d'}"></i>${mode === 'footage' ? esc(entry?.badge || 'Real 360° walk-around') : '3D digital twin'}</span>
        <span class="spin-deg"><svg viewBox="0 0 24 24" class="spin-compass" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" stroke-opacity=".35" stroke-width="1.5"/><path class="spin-needle" d="M12 3 L14.2 12 L12 10.6 L9.8 12 Z" fill="currentColor"/></svg><b>0°</b><small>Front</small></span>
      </div>
      <div class="spin-hint"><i data-lucide="move-3d"></i>Drag to spin · scroll or pinch to zoom</div>
      <p class="spin-note">${mode === 'footage' ? esc(entry?.label || 'Actual footage of this animal, filmed at Suprema.') : 'Studio 3D twin built from this animal&#39;s verified weight &amp; breed · Gold ring = measured turntable · Real 360° walk-around video replaces it once filmed'}</p>
      <div class="spin-bar">
        ${stops.map(([label, deg]) => `<button type="button" class="spin-chip" data-spin-goto="${deg}">${label}</button>`).join('')}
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

  async function mountSpin(host, a) {
    disposeSpin();
    const viewer = { disposed: false, cleanup: [], dispose() { this.disposed = true; this.cleanup.forEach((fn) => { try { fn(); } catch (e) { /* already torn down */ } }); this.cleanup = []; } };
    state.spinViewer = viewer;
    const index = await loadSpinIndex();
    if (viewer.disposed) return;
    const footage = index[a.id];
    host.innerHTML = spinShell(a, footage ? 'footage' : 'twin', footage || null);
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

  /* Footage spin, drawn on a canvas. Every frame is decoded once up front (at the size it is
     shown), so turning never waits for a JPEG decode; while the animal turns the two nearest
     frames are cross-faded, so motion is continuous instead of jumping 5° at a time, and when
     it comes to rest the view settles exactly on the closest real frame. */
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
    const model = spinModel(entry);
    if (entry.fit === 'contain') {
      root.classList.add('is-contain');
      if (okFrames[0].naturalHeight > okFrames[0].naturalWidth) root.parentElement?.classList.add('is-portrait-spin');
    }
    const canvas = document.createElement('canvas');
    canvas.className = 'spin-frame spin-canvas';
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', `${a.name}, interactive 360 degree preview`);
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
    const table = new THREE.Mesh(new THREE.CylinderGeometry(RT, RT * 1.015, 0.035, 96), new THREE.MeshStandardMaterial({ color: 0x071A11, roughness: 0.38, metalness: 0.2 }));
    table.position.y = -0.0175;
    table.receiveShadow = true;
    pivot.add(table);
    const gold = new THREE.MeshStandardMaterial({ color: 0xD6B265, roughness: 0.3, metalness: 0.8, emissive: 0x4a3410, emissiveIntensity: 0.9 });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(RT * 0.97, 0.0075, 10, 220), gold);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.001;
    pivot.add(ring);
    // Concentric measurement rings: fine gold hairlines, like a biometric scan bed.
    const hair = new THREE.MeshBasicMaterial({ color: 0xC89B3C, transparent: true, opacity: 0.45 });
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
  /* Which version of the site this is. The GitHub Pages deploy stamps the commit id into index.html
     and writes version.json; a copy opened from this PC shows "local". Phones that already have the
     site open check version.json every few minutes and offer a refresh when a newer version is out. */
  const metaContent = (name) => document.querySelector(`meta[name="${name}"]`)?.content || '';
  const BUILD = /^[0-9a-f]{7,40}$/i.test(metaContent('suprema-build')) ? metaContent('suprema-build') : 'local';
  const BUILT = /^\d{4}-\d\d-\d\dT/.test(metaContent('suprema-built')) ? metaContent('suprema-built') : '';
  let updateOffered = false;
  async function checkForUpdate() {
    if (BUILD === 'local' || updateOffered || !/^https?:$/.test(location.protocol)) return false;
    try {
      const r = await fetch(`version.json?t=${Date.now()}`, { cache: 'no-store' });
      if (!r.ok) return false;
      const v = await r.json();
      if (!v.build || v.build === BUILD) return false;
      updateOffered = true;
      const bar = document.createElement('div');
      bar.className = 'update-bar';
      bar.setAttribute('role', 'status');
      bar.innerHTML = '<i data-lucide="refresh-cw"></i><span>A newer version is available</span><button type="button" class="btn btn-gold btn-sm">Refresh</button>';
      $('button', bar).addEventListener('click', () => {
        // A new address skips any copy of the page the phone kept; the hash keeps the same screen.
        const u = new URL(location.href); u.searchParams.set('v', v.build); location.replace(u.toString());
      });
      document.body.appendChild(bar);
      icons(bar);
      return true;
    } catch (e) { return false; /* offline for a moment: try again later */ }
  }

  function renderStatus() {
    const el = $('#api-status');
    el.classList.toggle('is-live', state.live);
    el.classList.toggle('is-static', !state.live);
    $('.api-text', el).textContent = state.live ? 'Live API Connected' : 'Online Static Demo Mode';
    $('#build-stamp').textContent = BUILD === 'local' ? 'Version: local copy on this computer'
      : `Version ${BUILD}${BUILT ? ` · published ${new Date(BUILT).toLocaleString('en-GB', { timeZone: 'Africa/Lagos', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} WAT` : ''}`;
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
    renderSports();
    if (state.lastSplit) renderSplitResult();
    renderCommand();
    refreshSplitPage();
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
    // Text built from formatted amounts (feed meta, WhatsApp previews) is redrawn.
    if (state.mode === 'command') renderCommand();
  }

  /* Reset returns every screen to its first-load state, not just the data. */
  function resetUiState() {
    closeModal(); closeDrawer();
    Object.assign(state, {
      lastSplit: null, feedSeen: null, prevRevenue: null, prevStock: null, feedFilter: 'all', inboxFilter: 'unreviewed', lookupQ: '',
      crm: { tier: 'all', q: '' }, filters: { category: 'All', weight: 'All' }, kioskFilter: 'All', agroTier: 'retail', calc: { productId: 'AGR-001', qty: 12 },
      reportFormRole: null,
    });
    state.groupBuy = { animalId: null, shares: 4, step: 1, mode: 'equal', open: false, rows: [] };
    state.sports = { eventId: null, classId: 'light', mode: 'entry', seats: 2, tier: 'standard' };
    $('#gb-participants').innerHTML = '';
    $('#gb-form').reset();
    $('#gb-email-field').hidden = true;
    $('#sp-form').reset();
    $('#hsp-form').reset();
    $('#hsp-form').arrival_date.value = addDays(lagosToday(), 14);
    $('#hsp-form').dispatchEvent(new Event('change'));
    ['#gb-form', '#sp-form', '#hsp-form', '#report-form'].forEach((sel) => { const f = $(sel); clearFormError(f); $$('.form-error', f).forEach((x) => { x.hidden = true; }); });
    $('#lookup-q').value = '';
    $('#crm-q').value = '';
    $('#weight-form').reset();
    try { Object.keys(localStorage).filter((k) => /^suprema\.(tasks|weights)\./.test(k)).forEach((k) => localStorage.removeItem(k)); } catch (e) { /* storage blocked */ }
    renderRaisePage();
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
      const mediaBtn = t.closest('[data-media]');
      // On phones only the 360° button shows, and it toggles.
      if (mediaBtn) { const alone = !$('[data-media="photo"]').offsetParent; setMediaView(alone && mediaBtn.dataset.media === state.mediaView ? 'photo' : mediaBtn.dataset.media); return; }
      const filter = t.closest('[data-filter]');
      if (filter) { state.filters[filter.closest('[data-filter-group]').dataset.filterGroup] = filter.dataset.filter; renderShowroom(); return; }
      const kf = t.closest('[data-kiosk-filter]');
      if (kf) { state.kioskFilter = kf.dataset.kioskFilter; renderKiosk(); return; }
      const at = t.closest('[data-agro-tier]');
      if (at) {
        state.agroTier = at.dataset.agroTier;
        state.calc.qty = Math.max(tierOf(state.agroTier).min_units, state.agroTier === 'retail' ? 1 : 0) || 1;
        renderAgro(); return;
      }
      const cj = t.closest('[data-calc-jump]');
      if (cj) { state.calc.qty = Number(cj.dataset.calcJump); renderAgroCalc(); return; }
      const cs = t.closest('[data-calc-step]');
      if (cs) { state.calc.qty = Math.min(500, Math.max(1, state.calc.qty + Number(cs.dataset.calcStep))); renderAgroCalc(); return; }
      const gbA = t.closest('[data-gb-animal]');
      if (gbA) { keepSharesFor(gbA.dataset.gbAnimal); state.groupBuy.animalId = gbA.dataset.gbAnimal; $$('[data-gb-animal]').forEach((b) => b.setAttribute('aria-checked', String(b === gbA))); renderGroupCalc(null); clearFormError($('[data-gb-step="1"]')); return; }
      const gbMode = t.closest('[data-split-mode]');
      if (gbMode) { setSplitMode(gbMode.dataset.splitMode); return; }
      const fulfil = t.closest('[data-fulfil]');
      if (fulfil && fulfil.closest('.p-row')) { setFulfilment(fulfil.closest('.p-row'), fulfil.dataset.fulfil); return; }
      const gbS = t.closest('[data-shares]');
      if (gbS) { setShares(Number(gbS.dataset.shares)); return; }
      const gbCat = t.closest('[data-gb-cat]');
      if (gbCat) { state.groupBuy.cat = gbCat.dataset.gbCat; renderGbList(); return; }
      const gbStep = t.closest('[data-share-step]');
      if (gbStep) { setShares(state.groupBuy.shares + Number(gbStep.dataset.shareStep)); return; }
      const feedTab = t.closest('[data-feed]');
      if (feedTab) { state.feedFilter = feedTab.dataset.feed; renderFeed(); return; }
      const st = t.closest('[data-sports-tab]');
      if (st) { setSportsTab(st.dataset.sportsTab); return; }
      const spe = t.closest('[data-sp-event]');
      if (spe) { state.sports.eventId = spe.dataset.spEvent; renderSports(); return; }
      const spc = t.closest('[data-sp-class]');
      if (spc) { state.sports.classId = spc.dataset.spClass; state.sports.mode = 'entry'; renderSports(); return; }
      const roleBtn = t.closest('[data-role]');
      if (roleBtn) { setRole(roleBtn.dataset.role); return; }
      const cmdTab = t.closest('[data-cmd-tab]');
      if (cmdTab) { if (cmdTab.dataset.cmdTab !== state.cmdTab) { state.cmdTab = cmdTab.dataset.cmdTab; renderCommand(); scrollTopHard(); } return; }
      const inboxTab = t.closest('[data-inbox]');
      if (inboxTab) { state.inboxFilter = inboxTab.dataset.inbox; renderInbox(); return; }
      const crmTier = t.closest('[data-crm-tier]');
      if (crmTier) { state.crm.tier = crmTier.dataset.crmTier; $$('[data-crm-tier]').forEach((b) => b.setAttribute('aria-selected', String(b === crmTier))); renderCrmTable(); return; }
      const flag = t.closest('[data-report-flag]');
      if (flag) { state.reportFlag = flag.dataset.reportFlag; $$('[data-report-flag]').forEach((b) => b.setAttribute('aria-checked', String(b === flag))); return; }
      const task = t.closest('[data-task]');
      if (task) { await toggleTask(task.dataset.task, task); return; }
      const review = t.closest('[data-review]');
      if (review) {
        await withBusy(review, async () => {
          const next = review.dataset.reviewed !== 'true';
          try {
            const res = await Data.reviewReport(review.dataset.review, next, state.role);
            await refreshAfterChange();
            toast(next ? `<strong>${esc(res.report.ref)}</strong> marked reviewed.` : `<strong>${esc(res.report.ref)}</strong> moved back to “To review”.`, 'ok', 'check-check');
          } catch (err) { toast(esc(err.message), 'error'); }
        });
        return;
      }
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
        case 'open-animal': openAnimal(id, prefers360(id) ? 'spin' : undefined); break;
        case 'split-open': openSplitPage(act.dataset.code); break;
        case 'split-back': if (!openSplitPage(state.splitView?.code, state.splitView?.payload)) closeModal(); break;
        case 'split-pay': openSharePayment(Number(act.dataset.share)); break;
        case 'split-method': openSharePayment(Number(act.dataset.share), act.dataset.method); break;
        case 'split-pay-confirm': confirmSharePayment(act, Number(act.dataset.share), act.dataset.method); break;
        case 'split-join': openJoinSplit(); break;
        case 'split-share-photo': shareSplitWithPhoto(act.dataset.code); break;
        case 'open-passport': e.stopPropagation(); openPassport(id); break;
        case 'open-animal-360': e.stopPropagation(); openAnimal(id, 'spin'); break;
        case 'scroll-showroom': scrollToEl($('#showroom')); break;
        case 'scroll-about': scrollToEl($('#about')); break;
        case 'goto-tab': navigate('storefront', act.dataset.tab); break;
        case 'goto-mode': closeModal(); closeDrawer(); navigate(act.dataset.mode); break;
        case 'goto-sports': state.sportsTab = 'booking'; navigate('storefront', 'sports'); break;
        case 'sports-tab': setSportsTab(act.dataset.sports); break;
        case 'reset-filters': state.filters = { category: 'All', weight: 'All' }; renderShowroom(); break;
        case 'close-modal': closeModal(); break;
        case 'split-animal':
          closeModal();
          state.groupBuy.animalId = id;
          state.groupBuy.step = 1;
          state.lastSplit = null;
          renderSplitResult();
          navigate('storefront', 'groupbuy');
          renderGroupBuy();
          toast(`<strong>${esc(id)}</strong> pre-loaded into Share-a-Ram. Choose your shares.`, 'ok', 'users');
          break;
        case 'gb-sample':
          $$('#gb-participants .p-row').forEach((row, i) => {
            const s = SAMPLE_GROUP[i % SAMPLE_GROUP.length];
            $('[name="name"]', row).value = s.name; $('[name="address"]', row).value = s.address; $('[name="remark"]', row).value = s.remark;
            row.syncLga?.();
            // One person collects at the front desk, to show both handovers.
            setFulfilment(row, i === 1 ? 'pickup' : 'delivery');
          });
          if (gbCustom()) sampleShares();
          clearFormError($('[data-gb-step="2"]'));
          break;
        case 'gb-split-rest': splitRestEqually(); break;
        case 'gb-organiser-demo': {
          const f = $('#gb-form');
          f.organiser_name.value = SAMPLE_ORGANISER.name; f.organiser_phone.value = SAMPLE_ORGANISER.phone;
          f.save_account.checked = true; $('#gb-email-field').hidden = false; f.organiser_email.value = SAMPLE_ORGANISER.email;
          clearFormError($('[data-gb-step="1"]'));
          break;
        }
        case 'gb-clear-filter': state.groupBuy.q = ''; state.groupBuy.cat = 'All'; $('#gb-search').value = ''; renderGbList(); $('#gb-search').focus(); break;
        case 'gb-next': if (gbStepOneOk()) setGbStep(2); break;
        case 'gb-back': setGbStep(1); break;
        case 'gb-new':
          state.lastSplit = null; state.groupBuy.step = 1; state.groupBuy.rows = []; renderSplitResult(); $('#gb-participants').innerHTML = ''; renderGroupBuy();
          if (gbCustom()) sampleShares(true);
          scrollTopHard();
          break;
        case 'copy': {
          const text = act.dataset.copyMessage ? $('#gb-result').dataset.message : act.dataset.copy;
          toast((await copyText(text)) ? 'Copied to clipboard.' : 'Copy failed: select the text manually.', 'ok', 'copy');
          break;
        }
        case 'open-agro-buy': openAgroBuy(id, Number(act.dataset.qty) || 1); break;
        case 'open-wholesale': openWholesale(act.dataset.product || 'AGR-001', act.dataset.units, act.dataset.frequency); break;
        case 'open-ai': openAiBooking(id); break;
        case 'open-credits': openCredits(); break;
        case 'open-tour': openTour(); break;
        case 'kiosk-open': openKioskSheet(id); break;
        case 'kiosk-raise': openRaiseModal('Reception Kiosk'); break;
        case 'raise-intake': openRaiseModal('Reception Kiosk'); break;
        case 'raise-again': {
          const host = act.closest('[data-raise-host]') || act.closest('#raise-page');
          if (host && host.id === 'raise-page') { renderRaisePage(); scrollToEl(host); }
          else if (host) { host.innerHTML = raisePlannerHTML('Reception Kiosk'); bindRaisePlanner($('[data-raise-form]', host)); $('#modal-panel').scrollTop = 0; }
          break;
        }
        case 'issue-challenge': openChallenge(id); break;
        case 'open-gym': openGymBooking(); break;
        case 'open-campaign': openCampaign(act.dataset.audience || 'vip_gold'); break;
        case 'report-draft': draftReport(); break;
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
              const res = await Data.adjustStock(id, delta, delta < 0 ? 'Front desk sale · Cashier' : 'Restock received · Inventory');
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

    // Calculator and search inputs.
    document.addEventListener('input', (e) => {
      const t = e.target;
      if (t.matches('[data-calc-qty]')) { const n = parseInt(t.value, 10); if (n >= 1) { state.calc.qty = Math.min(500, n); clearTimeout(state.calcTimer); state.calcTimer = setTimeout(() => { renderAgroCalc(); $('[data-calc-qty]')?.focus(); }, 350); } }
      if (t.matches('[data-calc-range]')) { state.calc.qty = Number(t.value); const out = $('[data-calc-qty]'); if (out) out.value = t.value; clearTimeout(state.calcTimer); state.calcTimer = setTimeout(renderAgroCalc, 60); }
      if (t.id === 'lookup-q') { state.lookupQ = t.value; renderLookup(); icons($('#lookup-list')); }
      if (t.id === 'gb-search') { state.groupBuy.q = t.value; renderGbList(); }
      if (t.matches('#gb-participants [data-share-pct], #gb-participants [data-share-ngn]')) onShareInput(t);
      if (t.id === 'crm-q') { state.crm.q = t.value; renderCrmTable(); }
      if (t.matches('#gb-form [name="organiser_name"]')) {
        const first = $('#gb-participants .p-row [name="name"]');
        if (first && (!first.value.trim() || first.value === state.groupBuy.lastOrg)) first.value = t.value;
        state.groupBuy.lastOrg = t.value;
      }
    });
    document.addEventListener('change', (e) => {
      if (e.target.matches('[data-calc-product]')) { state.calc.productId = e.target.value; renderAgroCalc(); }
      if (e.target.id === 'gb-save-account') { $('#gb-email-field').hidden = !e.target.checked; if (e.target.checked) $('#gb-form').organiser_email.focus(); }
      if (e.target.id === 'gb-open-rest') setOpenRest(e.target.checked);
      if (e.target.matches('[data-share-pct], [data-share-ngn]')) syncShareFields(null); // tidy the number once they leave the field
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && e.target.id === 'gb-search') { e.preventDefault(); return; }
      if (e.key === 'Escape') { if (!$('#drawer').hidden) closeDrawer(); else closeModal(); }
      if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.animal-card[data-action="open-animal"]')) { e.preventDefault(); openAnimal(e.target.dataset.id); }
    });

    $('#gb-form').addEventListener('submit', (e) => { e.preventDefault(); submitGroupBuy(e.currentTarget); });
    $('#cam-switch').addEventListener('click', () => { state.cam.bay = (state.cam.bay + 1) % 2; applyCamBay(true); });
    bindSportsForms();

    $('#report-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const form = e.currentTarget;
      if (!checkForm(form)) return;
      const v = formValues(form);
      withBusy($('button[type="submit"]', form), async () => {
        try {
          const res = await Data.createReport({ role: state.role, title: v.title, summary: v.summary, shift: v.shift, flag: state.reportFlag || 'On track' });
          form.title.value = ''; form.summary.value = '';
          await refreshAfterChange();
          toast(`Report <strong>${esc(res.report.ref)}</strong> sent to ${res.report.recipients.map(roleLabel).map(esc).join(' &amp; ')}. It's in their inbox now.`, 'ok', 'send');
        } catch (err) { showFormError(form, err.message); }
      });
    });
    $('#weight-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const form = e.currentTarget;
      const kg = parseFloat(form.kg.value);
      if (!(kg >= 10 && kg <= 200)) { form.kg.classList.add('is-invalid'); form.kg.focus(); return; }
      form.kg.classList.remove('is-invalid');
      const logs = weightLog();
      logs.push({ animal: form.animal.value, kg: round1(kg), at: isoNow() });
      writeJSON(weightsKey(), logs);
      form.kg.value = '';
      renderPens(); renderKPIs();
      toast(`Weight logged: <strong>${esc(form.animal.value)}</strong> ${round1(kg)}kg.`, 'ok', 'scale');
    });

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
          // A reset re-dates arena events from today, so live mode re-reads the settings too.
          if (state.live) { try { state.data.meta = (await Api.req('GET', '/api/bootstrap')).meta; } catch (e) { /* keep the current settings */ } }
          resetUiState();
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
    // Crossing the 768px line swaps the Share-a-Ram wizard and side-by-side layouts.
    window.matchMedia('(max-width: 768px)').addEventListener?.('change', () => setGbStep(state.groupBuy.step, false));

    const header = $('#site-header');
    const setHeaderHeight = () => document.documentElement.style.setProperty('--header-h', header.offsetHeight + 'px');
    setHeaderHeight();
    if (window.ResizeObserver) new ResizeObserver(setHeaderHeight).observe(header);
  }

  /* Video posters far down the page load as the visitor scrolls near them, so a phone's first
     load spends its bandwidth on what is on screen. */
  function deferPosters() {
    const vids = $$('video[data-poster]');
    const show = (v) => { v.poster = v.dataset.poster; v.removeAttribute('data-poster'); };
    if (!('IntersectionObserver' in window)) { vids.forEach(show); return; }
    const io = new IntersectionObserver((entries) => entries.forEach((e) => { if (e.isIntersecting) { show(e.target); io.unobserve(e.target); } }), { rootMargin: '800px 0px' });
    vids.forEach((v) => io.observe(v));
  }

  /* ================================================================ BOOT */
  async function boot() {
    try {
      chartDefaults();
      await Data.init();
      if (!roleById(state.role)) state.role = 'owner';
      state.signature = signature();
      $('#year').textContent = new Date().getFullYear();
      $('#hero-herd').textContent = meta().herd.total;
      $$('[data-currency]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.currency === state.currency)));
      bindEvents();
      syncMediaSwitch();
      watchSpinSlots();
      renderCamStatic();
      renderRaisePage();
      renderAbout();
      renderData();
      renderStatus();
      applyRoute();
      icons();
      setInterval(() => { tickCam(); tickClocks(); }, 1000);
      setInterval(async () => {
        if (!state.live || document.hidden) return;
        if (await Data.sync()) maybeRerender();
      }, 5000);
      deferPosters();
      setTimeout(checkForUpdate, 8000);
      setInterval(() => { if (!document.hidden) checkForUpdate(); }, 180000);
      document.addEventListener('visibilitychange', () => { if (!document.hidden) checkForUpdate(); });
      // Turning a tablet: re-fit the charts and keep the active tab in view.
      window.addEventListener('orientationchange', () => setTimeout(() => { resizeCharts(); centreActiveTab(); }, 250));
      console.info(`[suprema] ${state.live ? 'Live API Connected' : 'Online Static Demo Mode'}`);
    } catch (err) {
      console.error('[suprema] boot failed', err);
      toast('Something went wrong while loading. Please refresh the page.', 'error');
    } finally {
      document.body.classList.remove('is-loading');
      $('#splash').classList.add('is-done');
    }
  }

  /* Read-only handle for automated checks (parity tests drive the same Data facade the UI uses). */
  window.SupremaApp = { Data, Rules, state, LocalStore, BUILD, checkForUpdate };

  if (!SEED) {
    document.body.classList.remove('is-loading');
    $('#splash').classList.add('is-done');
    console.error('[suprema] seed_data.js did not load.');
  } else {
    boot();
  }
})();
