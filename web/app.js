/* Pulsar Store frontend — reads index.json (Pulsar Repo v1) and renders the
   catalog, package pages, releases and the search experience. */

'use strict';

const state = {
  packages: [],
  indexUrl: '',
  query: '',
  repoName: 'Pulsar Store',
  error: '',
};

const TYPE_LABELS = {
  flatpak: 'App',
  deb: 'App',
  rpm: 'App',
  arch: 'App',
  appimage: 'App',
  'gnome-extension': 'Extensión',
  'sayri-skill': 'Skill',
  'sayri-plugin': 'Plugin',
  archive: 'Paquete',
  gnome_extension: 'Extensión',
  sayri_skill: 'Skill',
  sayri_plugin: 'Plugin',
};

const TYPE_ROUTES = {
  apps: ['flatpak', 'deb', 'rpm', 'arch', 'appimage', 'archive'],
  extensions: ['gnome-extension', 'gnome_extension'],
  skills: ['sayri-skill', 'sayri_skill'],
  plugins: ['sayri-plugin', 'sayri_plugin'],
};

const COLORS = [
  ['#6f3ff5', '#0a84ff'],
  ['#ff375f', '#ff9f0a'],
  ['#0ea5e9', '#22c55e'],
  ['#8b5cf6', '#ec4899'],
];

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

/* ── Data ─────────────────────────────────────────────────────────────── */

function abs(url, base) {
  if (!url) return '';
  if (/^(https?:|data:|file:)/.test(url)) return url;
  try {
    return new URL(url, base).href;
  } catch {
    return url;
  }
}

function pickAsset(assets) {
  if (!Array.isArray(assets) || assets.length === 0) return null;
  return assets.find((asset) => asset.arch === 'x86_64')
    || assets.find((asset) => asset.arch === 'all' || !asset.arch)
    || assets[0];
}

function normalizeV1(doc, base) {
  state.repoName = doc.name || 'Pulsar Store';
  return (doc.packages || []).map((pkg) => {
    const releases = (pkg.releases || []).slice().sort(
      (a, b) => compareVersions(b.version, a.version)
    );
    const release = releases[0] || { version: '—', assets: [], notes: '' };
    return {
      id: pkg.id,
      name: pkg.name || pkg.id,
      summary: pkg.summary || '',
      description: pkg.description || pkg.summary || '',
      type: pkg.type || 'archive',
      developer: pkg.developer || pkg.author || 'Pulsar',
      license: pkg.license || '',
      homepage: pkg.homepage || pkg.source || '',
      source: pkg.source || '',
      categories: pkg.categories || [],
      featured: Boolean(pkg.featured),
      iconUrl: abs(pkg.icon || pkg.icon_url, base),
      screenshots: (pkg.screenshots || pkg.demo_urls || []).map((url) => abs(url, base)),
      releases,
      version: release.version,
      notes: release.notes || '',
      asset: pickAsset(release.assets),
      metadata: pkg.metadata || {},
    };
  });
}

function normalizeLegacy(doc) {
  return (doc.packages || []).map((pkg) => {
    const asset = pkg.download_url
      ? {
          url: pkg.download_url,
          format: (pkg.formats && Object.keys(pkg.formats)[0]) || '',
          size: 0,
          sha256: pkg.sha256 || '',
        }
      : null;
    return {
      id: pkg.id,
      name: pkg.name || pkg.id,
      summary: pkg.description || '',
      description: pkg.description || '',
      type: pkg.type || 'archive',
      developer: pkg.author || 'Pulsar',
      license: 'Open Source',
      homepage: pkg.github_url || '',
      source: pkg.github_url || '',
      categories: [],
      featured: true,
      iconUrl: abs(pkg.icon_url || '', location.href),
      screenshots: (pkg.demo_urls || []).map((url) => abs(url, location.href)),
      releases: [{ version: pkg.version || '—', assets: asset ? [asset] : [], notes: '' }],
      version: pkg.version || '—',
      notes: '',
      asset,
      metadata: pkg.metadata || {},
    };
  });
}

async function load() {
  const candidates = ['index.json', 'schema/index.json'];
  for (const candidate of candidates) {
    try {
      const response = await fetch(`${candidate}?t=${Date.now()}`, { cache: 'no-store' });
      if (!response.ok) continue;
      const doc = await response.json();
      const base = new URL(candidate, location.href).href;
      state.indexUrl = base;
      state.packages = doc.schema === 'pulsar-repo'
        ? normalizeV1(doc, base)
        : normalizeLegacy(doc);
      state.error = '';
      return;
    } catch (error) {
      state.error = String(error);
    }
  }
  state.error = state.error || 'No se pudo cargar el catálogo.';
}

/* ── Helpers ──────────────────────────────────────────────────────────── */

function compareVersions(a, b) {
  const left = String(a || '0').split(/[.+-]/).map((part) => parseInt(part, 10) || 0);
  const right = String(b || '0').split(/[.+-]/).map((part) => parseInt(part, 10) || 0);
  for (let i = 0; i < Math.max(left.length, right.length); i += 1) {
    const diff = (left[i] || 0) - (right[i] || 0);
    if (diff) return diff;
  }
  return 0;
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function typeLabel(pkg) {
  return TYPE_LABELS[pkg.type] || 'Paquete';
}

function colorFor(pkg) {
  const key = [...String(pkg.id)].reduce((sum, ch) => sum + ch.charCodeAt(0), 0);
  return COLORS[key % COLORS.length];
}

function formatSize(bytes) {
  if (!bytes) return '';
  const units = ['B', 'KB', 'MB', 'GB'];
  let value = Number(bytes);
  let index = 0;
  while (value >= 1024 && index < units.length - 1) {
    value /= 1024;
    index += 1;
  }
  return `${value.toFixed(index === 0 ? 0 : 1)} ${units[index]}`;
}

function iconHTML(pkg, extra = '') {
  if (pkg.iconUrl) {
    const letter = escapeHtml((pkg.name || '?').slice(0, 1).toUpperCase());
    return `<span class="app-icon ${extra}">
      <img src="${escapeHtml(pkg.iconUrl)}" alt="" loading="lazy"
           onerror="this.remove();this.parentNode.insertAdjacentHTML('beforeend','<span class=&quot;letter&quot;>${letter}</span>')">
    </span>`;
  }
  const letter = escapeHtml((pkg.name || '?').slice(0, 1).toUpperCase());
  return `<span class="app-icon ${extra}"><span class="letter">${letter}</span></span>`;
}

function pillHTML(pkg) {
  if (!pkg.asset && pkg.type !== 'flatpak' && pkg.type !== 'gnome_extension') {
    return `<button class="pill" data-action="open" data-id="${escapeHtml(pkg.id)}">Ver</button>`;
  }
  return `<button class="pill" data-action="install" data-id="${escapeHtml(pkg.id)}">Obtener</button>`;
}

function installUrl(pkg) {
  return `pulsar://install/${encodeURIComponent(pkg.id)}`;
}

function install(pkg) {
  window.location.href = installUrl(pkg);
}

/* ── Rendering ────────────────────────────────────────────────────────── */

function visiblePackages(filterTypes = null) {
  const query = state.query.trim().toLowerCase();
  return state.packages.filter((pkg) => {
    if (filterTypes && !filterTypes.includes(pkg.type)) return false;
    if (!query) return true;
    return [pkg.id, pkg.name, pkg.summary, pkg.description, pkg.developer]
      .join(' ').toLowerCase().includes(query);
  });
}

function renderHome(filterTypes = null) {
  const packages = visiblePackages(filterTypes);
  const heroPkg = packages.find((pkg) => pkg.featured) || packages[0];
  const art = $('#hero-art');
  if (art) {
    if (heroPkg && state.query === '') {
      art.innerHTML = `<div class="hero-tile">${
        heroPkg.iconUrl
          ? `<img src="${escapeHtml(heroPkg.iconUrl)}" alt="">`
          : `<span class="fallback">${escapeHtml(heroPkg.name.slice(0, 1))}</span>`
      }</div>`;
    } else {
      art.innerHTML = '';
    }
  }

  const meta = $('#hero-meta');
  if (meta) {
    meta.textContent = state.error
      ? state.error
      : `${state.packages.length} paquetes · ${state.repoName} · checksums SHA-256`;
  }

  const featured = state.query ? [] : packages.filter((pkg) => pkg.featured).slice(0, 4);
  const featuredSection = $('#featured-section');
  featuredSection.hidden = featured.length === 0;
  $('#featured').innerHTML = featured.map((pkg, index) => {
    const [c1, c2] = colorFor(pkg);
    return `<article class="featured" style="--c1:${c1};--c2:${c2}" data-id="${escapeHtml(pkg.id)}">
      <span class="icon">${
        pkg.iconUrl
          ? `<img src="${escapeHtml(pkg.iconUrl)}" alt="" loading="lazy">`
          : `<span class="letter">${escapeHtml(pkg.name.slice(0, 1))}</span>`
      }</span>
      <span class="kicker">${escapeHtml(typeLabel(pkg))} · ${escapeHtml(pkg.developer)}</span>
      <h3>${escapeHtml(pkg.name)}</h3>
      <p>${escapeHtml(pkg.summary)}</p>
      ${pillHTML(pkg)}
    </article>`;
  }).join('');

  const list = $('#app-list');
  list.innerHTML = packages.map((pkg) => `
    <div class="app-row" data-id="${escapeHtml(pkg.id)}">
      ${iconHTML(pkg)}
      <div class="app-copy">
        <h3>${escapeHtml(pkg.name)}</h3>
        <p>${escapeHtml(pkg.summary)}</p>
        <div class="meta">${escapeHtml(pkg.developer)} · v${escapeHtml(pkg.version)} · ${escapeHtml(typeLabel(pkg))}</div>
      </div>
      ${pillHTML(pkg)}
    </div>`).join('');

  $('#empty').hidden = packages.length > 0;
  $('#catalog-title').textContent = state.query
    ? `Resultados para “${state.query}”`
    : (currentRoute() === 'all' ? 'Todas las apps' : 'Aplicaciones');
  $('#catalog-sub').textContent = state.query
    ? `${packages.length} paquetes`
    : 'Todo lo publicado en la tienda oficial.';
  document.title = state.query
    ? `${state.query} — Pulsar Store`
    : 'Pulsar Store — Apps para Pulsar OS';
}

function renderPackage(pkg) {
  const view = $('#view-pkg');
  const [c1, c2] = colorFor(pkg);
  const size = formatSize(pkg.asset && pkg.asset.size);
  const sha = pkg.asset && pkg.asset.sha256;
  const screenshots = pkg.screenshots.length
    ? `<div class="screens">${pkg.screenshots.map((url) => `
        <img src="${escapeHtml(url)}" alt="Captura de ${escapeHtml(pkg.name)}" loading="lazy">`).join('')}</div>`
    : '';
  const notes = pkg.notes ? `<h3>Novedades en ${escapeHtml(pkg.version)}</h3><p>${escapeHtml(pkg.notes)}</p>` : '';

  view.innerHTML = `
    <a class="back" href="#all">‹ Volver a la tienda</a>
    <div class="pkg-hero">
      ${iconHTML(pkg)}
      <div class="info">
        <h1>${escapeHtml(pkg.name)}</h1>
        <p class="dev">${escapeHtml(pkg.developer)}</p>
        <p class="summary">${escapeHtml(pkg.summary)}</p>
      </div>
      <div class="pkg-buy">
        <button class="pill" data-action="install" data-id="${escapeHtml(pkg.id)}"
                style="background:${c1};color:#fff">Obtener</button>
        <small>${escapeHtml(typeLabel(pkg))} · v${escapeHtml(pkg.version)}</small>
      </div>
    </div>
    ${screenshots}
    <div class="pkg-body">
      <div class="prose">
        <h2>Acerca de ${escapeHtml(pkg.name)}</h2>
        <p>${escapeHtml(pkg.description || pkg.summary)}</p>
        ${notes}
        ${pkg.homepage ? `<p><a class="back" href="${escapeHtml(pkg.homepage)}" target="_blank" rel="noopener">Sitio del proyecto ›</a></p>` : ''}
      </div>
      <aside class="side-card">
        <dl>
          <dt>Versión</dt><dd>${escapeHtml(pkg.version)}</dd>
          <dt>Tipo</dt><dd><span class="badge">${escapeHtml(typeLabel(pkg))}</span></dd>
          ${size ? `<dt>Tamaño</dt><dd>${escapeHtml(size)}</dd>` : ''}
          ${pkg.license ? `<dt>Licencia</dt><dd>${escapeHtml(pkg.license)}</dd>` : ''}
          <dt>Repositorio</dt><dd>${escapeHtml(state.repoName)}</dd>
          ${sha ? `<dt>SHA-256</dt><dd class="sha">${escapeHtml(sha.slice(0, 20))}…</dd>` : ''}
        </dl>
        <p style="margin:16px 0 0;font-size:12px;color:var(--text-tertiary)">
          Al pulsar Obtener se abre AppInstall con la ficha verificada del paquete.
        </p>
      </aside>
    </div>
    <div style="background:linear-gradient(140deg,${c1},${c2});height:6px;border-radius:99px;margin-top:40px;opacity:.5"></div>`;
  document.title = `${pkg.name} — Pulsar Store`;
}

function renderUpdates() {
  const releases = [];
  for (const pkg of state.packages) {
    for (const release of pkg.releases) {
      releases.push({ pkg, release });
    }
  }
  releases.sort((a, b) => String(b.release.date || '').localeCompare(String(a.release.date || '')));
  const list = $('#release-list');
  list.innerHTML = releases.slice(0, 40).map(({ pkg, release }) => `
    <article class="release" data-id="${escapeHtml(pkg.id)}">
      ${iconHTML(pkg)}
      <div>
        <h3>${escapeHtml(pkg.name)} <span class="badge">v${escapeHtml(release.version)}</span></h3>
        <p>${escapeHtml(release.notes || pkg.summary)}</p>
      </div>
      <time>${escapeHtml(release.date || typeLabel(pkg))}</time>
    </article>`).join('') || '<p class="empty">Todavía no hay versiones publicadas.</p>';
  document.title = 'Novedades — Pulsar Store';
}

/* ── Routing ──────────────────────────────────────────────────────────── */

function currentRoute() {
  return (location.hash.replace(/^#/, '').split('=')[0] || 'all').toLowerCase();
}

function render() {
  const route = currentRoute();
  const views = ['all', 'pkg', 'submit', 'updates'];
  const show = route === 'pkg' ? 'pkg'
    : route === 'submit' ? 'submit'
      : route === 'updates' ? 'updates'
        : 'all';

  for (const name of views) {
    const element = $(`#view-${name}`);
    if (element) element.hidden = name !== show;
  }

  $$('.nav-links a').forEach((link) => {
    const target = link.dataset.nav;
    const active = target === route
      || (target === 'all' && !['apps', 'extensions', 'skills', 'plugins', 'pkg', 'submit', 'updates'].includes(route));
    link.classList.toggle('active', active);
  });

  if (show === 'pkg') {
    const id = decodeURIComponent(location.hash.replace(/^#pkg=/, ''));
    const pkg = state.packages.find((candidate) => candidate.id === id);
    if (pkg) {
      renderPackage(pkg);
      window.scrollTo({ top: 0, behavior: 'instant' });
      return;
    }
    location.hash = '#all';
    return;
  }
  if (show === 'updates') {
    renderUpdates();
    window.scrollTo({ top: 0, behavior: 'instant' });
    return;
  }
  if (show === 'submit') {
    document.title = 'Publicar — Pulsar Store';
    window.scrollTo({ top: 0, behavior: 'instant' });
    return;
  }

  const routes = TYPE_ROUTES[route];
  if (routes) {
    renderHome(routes);
    document.title = `${route === 'apps' ? 'Apps' : route === 'extensions' ? 'Extensiones' : route === 'skills' ? 'Skills' : 'Plugins'} — Pulsar Store`;
  } else {
    renderHome();
  }
  window.scrollTo({ top: 0, behavior: 'instant' });
}

/* ── Events ───────────────────────────────────────────────────────────── */

document.addEventListener('click', (event) => {
  const action = event.target.closest('[data-action]');
  if (action) {
    event.stopPropagation();
    const pkg = state.packages.find((candidate) => candidate.id === action.dataset.id);
    if (!pkg) return;
    if (action.dataset.action === 'install') install(pkg);
    else location.hash = `#pkg=${encodeURIComponent(pkg.id)}`;
    return;
  }
  const card = event.target.closest('[data-id]');
  if (card && !event.target.closest('a')) {
    location.hash = `#pkg=${encodeURIComponent(card.dataset.id)}`;
  }
});

const search = $('#search');
search.addEventListener('input', () => {
  state.query = search.value;
  if (currentRoute() === 'pkg' || currentRoute() === 'submit' || currentRoute() === 'updates') {
    location.hash = '#all';
  }
  renderHome();
});

document.addEventListener('keydown', (event) => {
  if (event.key === '/' && document.activeElement !== search) {
    event.preventDefault();
    search.focus();
  }
  if (event.key === 'Escape') closeModal();
});

$('#theme').addEventListener('click', () => {
  const dark = document.documentElement.dataset.theme === 'dark';
  const next = dark ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  localStorage.setItem('pulsar-theme', next);
});

/* Modal */
function openModal() {
  $('#get-modal').hidden = false;
}
function closeModal() {
  $('#get-modal').hidden = true;
}
window.openDownloadModal = openModal;
document.addEventListener('click', (event) => {
  if (event.target.closest('a[href="#get"]')) {
    event.preventDefault();
    openModal();
  }
  if (event.target.id === 'get-close' || event.target.id === 'get-modal') closeModal();
});

function bootTheme() {
  const stored = localStorage.getItem('pulsar-theme');
  const dark = stored ? stored === 'dark'
    : window.matchMedia('(prefers-color-scheme: dark)').matches;
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
}

window.addEventListener('hashchange', render);

(async function init() {
  bootTheme();
  await load();
  render();
})();
