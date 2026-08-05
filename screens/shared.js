// Shared discovery helpers — Foodbridge Module Settlement.
// Plain script tag, no module system, no build step. Loaded by every screen.

// --- Live-preview store -----------------------------------------------------
// A localStorage-backed mock backend so the prototype behaves like production:
// actions taken on one screen (start an audit, submit a count, resolve a
// variance, create a ticket, close a settlement) are actually persisted and
// visible when navigating to another screen — not just held in that page's
// own in-memory variables and lost on the next click. Seeded once from
// seed-data/seed.json; every screen reads/writes through loadStore()/saveStore()
// instead of fetching the static file directly. Still no real server — this is
// the browser's own storage standing in for one, same disposability as before
// (resetStore() wipes it back to the original seed).
const STORE_KEY = 'fbms_discovery_store_v1';

function loadStore() {
  const cached = localStorage.getItem(STORE_KEY);
  if (cached) {
    try { return Promise.resolve(JSON.parse(cached)); } catch (e) { /* fall through to reseed */ }
  }
  return fetch('../seed-data/seed.json').then((r) => r.json()).then((seed) => {
    localStorage.setItem(STORE_KEY, JSON.stringify(seed));
    return seed;
  });
}

function saveStore(data) {
  localStorage.setItem(STORE_KEY, JSON.stringify(data));
}

function resetStore() {
  localStorage.removeItem(STORE_KEY);
}

// Next sequential id for a "<PREFIX>-<number>" id scheme, e.g. nextId(seed.stockAudits, 'SA') -> 'SA-3003'.
function nextId(list, prefix) {
  const re = new RegExp('^' + prefix + '-(\\d+)$');
  const max = list.reduce((m, x) => {
    const match = re.exec(String(x.id));
    return match ? Math.max(m, parseInt(match[1], 10)) : m;
  }, 0);
  return `${prefix}-${max + 1}`;
}

function nowIso() {
  return new Date().toISOString();
}

// Injects a small "reset demo data" control into every screen's .topbar, so the
// live-preview store can always be cleared back to the original seed regardless
// of which screen was opened directly.
function initResetControl() {
  const topbar = document.querySelector('.topbar');
  if (!topbar || document.getElementById('resetDemoBtn')) return;
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.id = 'resetDemoBtn';
  btn.className = 'btn reset-demo';
  btn.textContent = '↺ Reset demo data';
  btn.title = 'Clears every audit, resolution, ticket, and snapshot created in this live preview and restores the original seed data.';
  btn.addEventListener('click', () => {
    resetStore();
    const inScreens = location.pathname.includes('/screens/');
    location.href = inScreens ? '../index.html' : 'index.html';
  });
  const rolePill = topbar.querySelector('.role-pill');
  if (rolePill) {
    const right = document.createElement('div');
    right.className = 'topbar-right';
    rolePill.parentNode.insertBefore(right, rolePill);
    right.appendChild(rolePill);
    right.appendChild(btn);
  } else {
    topbar.appendChild(btn);
  }
}
document.addEventListener('DOMContentLoaded', initResetControl);

function qp(name, fallback) {
  const v = new URLSearchParams(location.search).get(name);
  return v === null ? fallback : v;
}

function byId(list, id) {
  return list.find((x) => x.id === id);
}

function fmtDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) +
    ' ' + d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
}

function fmtDateOnly(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

function daysAgo(iso) {
  if (!iso) return '—';
  const ms = Date.now() - new Date(iso).getTime();
  const days = Math.max(0, Math.round(ms / 86400000));
  return days === 0 ? 'today' : days + (days === 1 ? ' day ago' : ' days ago');
}

function statusBadge(status) {
  const label = status.replaceAll('_', ' ');
  return `<span class="badge status-${status.toLowerCase()}">${label}</span>`;
}

// Generic signed-quantity display — used for ledger entry quantities (screens 08/09),
// where positive means stock was added: positive = green, negative = red.
function varianceLabel(v) {
  if (v === null || v === undefined) return '<span class="note">not counted</span>';
  if (v === 0) return '<span class="variance-zero">0</span>';
  const cls = v < 0 ? 'variance-neg' : 'variance-pos';
  const sign = v > 0 ? '+' : '';
  return `<span class="${cls}">${sign}${v}</span>`;
}

// Audit product variance display (screens 03/04/05/06): variance = Expected − Actual
// (human decision 2026-08-05, see discovery Addendum 013 — reverses this module's own
// prior reading of §4.1/§18.3's `Actual − Expected`). Here positive means shortfall, so
// the color mapping is the opposite of varianceLabel's: positive = red, negative = green.
function auditVarianceLabel(v) {
  if (v === null || v === undefined) return '<span class="note">not counted</span>';
  if (v === 0) return '<span class="variance-zero">0</span>';
  const cls = v > 0 ? 'variance-neg' : 'variance-pos';
  const sign = v > 0 ? '+' : '';
  return `<span class="${cls}">${sign}${v}</span>`;
}

function userName(users, id) {
  const u = byId(users, id);
  return u ? u.name : id || '—';
}

function warehouseName(warehouses, id) {
  const w = byId(warehouses, id);
  return w ? w.name : id || '—';
}

function productName(products, id) {
  const p = byId(products, id);
  return p ? p.name : id || '—';
}

// A Stock Audit's "expected" quantity can only ever be what's physically at that
// warehouse right now (§2.3) — never OUTBOUND_WAREHOUSE/DELIVERED, which the spec's
// general stock_count config (§12) allows for other, non-physical-count consumers.
// So audit scope is always AT_WAREHOUSE, scoped to this product+warehouse, never
// configurable. Human decision, 2026-08-05 — see discovery Addendum 012.
function expectedAtWarehouse(seed, productId, warehouseId) {
  return seed.ledgerEntries
    .filter((le) => le.productId === productId && le.warehouseId === warehouseId &&
      le.shipmentStage === 'AT_WAREHOUSE' && le.stockCountContribution)
    .reduce((sum, le) => sum + le.quantity, 0);
}

function initTabs(root) {
  root.querySelectorAll('.tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      root.querySelectorAll('.tab').forEach((t) => t.classList.remove('active'));
      root.querySelectorAll('.tab-panel').forEach((p) => p.classList.remove('active'));
      tab.classList.add('active');
      root.querySelector('#' + tab.dataset.panel).classList.add('active');
    });
  });
}

// Makes a <tr class="clickable" onclick="..."> keyboard-operable (accessibility floor: no
// onclick on a non-interactive element without a keyboard path). Adds tabindex, a button-ish
// role, and Enter/Space activation that fires the tr's own onclick handler.
function makeRowsKeyboardAccessible(selector) {
  document.querySelectorAll(selector).forEach((row) => {
    row.setAttribute('tabindex', '0');
    row.setAttribute('role', 'button');
    row.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        row.click();
      }
    });
  });
}
