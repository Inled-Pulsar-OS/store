/* Interacciones comunes: tema, buscador, modal de AppInstall, copiar y el
   color del hero a partir del icono real de cada app. */
(() => {
  'use strict';

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

  /* ── Tema ────────────────────────────────────────────────────────────── */
  const themeButton = $('#theme');
  const themeLabel = $('#theme-label');
  const syncTheme = () => {
    const theme = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
    if (themeLabel) themeLabel.textContent = theme === 'light' ? 'Light theme' : 'Dark theme';
  };
  syncTheme();

  themeButton?.addEventListener('click', () => {
    const next = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem('pulsar-theme', next); } catch { /* modo privado */ }
    syncTheme();
  });

  /* ── Modal AppInstall ────────────────────────────────────────────────── */
  /* Get shows why AppInstall is needed, then hands the install link to the
     browser so its external-protocol dialog opens AppInstall. */
  const modal = $('#get-modal');
  const countdown = $('#get-countdown');
  const openButton = $('#get-open');
  let handoff = '';
  let timers = [];

  const clearTimers = () => {
    for (const timer of timers) clearTimeout(timer);
    timers = [];
  };

  const askBrowser = (url) => {
    // Un enlace de esquema propio hace que el navegador pregunte si abrir
    // AppInstall con su manejador registrado (x-scheme-handler/appinstall).
    window.location.href = url;
  };

  const openModal = (appInstallUrl = '') => {
    if (!modal) return;
    modal.hidden = false;
    clearTimers();
    handoff = appInstallUrl;
    if (countdown) {
      countdown.hidden = !handoff;
      countdown.textContent = '';
      countdown.classList.remove('muted');
    }
    if (openButton) openButton.hidden = !handoff;

    if (handoff) {
      let seconds = 5;
      const tick = () => {
        if (seconds > 0) {
          countdown.textContent = `Opening AppInstall in ${seconds}s…`;
          seconds -= 1;
          timers.push(setTimeout(tick, 1000));
          return;
        }
        countdown.textContent = 'Asking your browser to open AppInstall…';
        askBrowser(handoff);
        timers.push(setTimeout(() => {
          countdown.classList.add('muted');
          countdown.textContent = 'If nothing opened, AppInstall is not installed yet or your browser blocked the app link. Use one of the buttons below.';
        }, 4000));
      };
      tick();
    }
    $('.modal-close', modal)?.focus();
  };
  const closeModal = () => {
    if (modal) modal.hidden = true;
    clearTimers();
  };

  document.addEventListener('click', (event) => {
    const opener = event.target.closest('[data-open-installer]');
    if (opener) {
      event.preventDefault();
      openModal(opener.dataset.appinstall || '');
      return;
    }
    if (event.target.closest('#get-open') && handoff) {
      clearTimers();
      if (countdown) {
        countdown.classList.remove('muted');
        countdown.textContent = 'Asking your browser to open AppInstall…';
      }
      askBrowser(handoff);
      return;
    }
    if (event.target.closest('#get-close') || event.target === modal) closeModal();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && modal && !modal.hidden) closeModal();
  });

  /* ── Paquetes retirados por administración ───────────────────────────── */
  const hideRemoved = async () => {
    const cells = $$('.cell[data-pkg]');
    if (!cells.length) return;
    try {
      const response = await fetch('/api/banned', { headers: { Accept: 'application/json' } });
      if (!response.ok) return;
      const data = await response.json();
      const removed = new Set(Array.isArray(data.packages) ? data.packages : []);
      for (const element of cells) {
        if (removed.has(element.dataset.pkg)) element.remove();
      }
      const detail = $('.view-pkg[data-pkg]');
      if (detail && removed.has(detail.dataset.pkg)) {
        const notice = $('#pkg-removed');
        if (notice) notice.hidden = false;
        const install = detail.querySelector('.get');
        if (install) install.disabled = true;
      }
    } catch {
      /* Sin conexión: se queda el catálogo compilado. */
    }
  };
  hideRemoved();

  /* ── Botón de administración en sidebar (solo admins) ────────────────── */
  const sideAdmin = $('#side-admin');
  if (sideAdmin) {
    fetch('/api/auth/me', { headers: { Accept: 'application/json' } })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.user?.admin) sideAdmin.hidden = false;
      })
      .catch(() => {});
  }

  /* ── Mobile drawer ───────────────────────────────────────────────────── */
  const sidebar = $('#sidebar');
  const menuToggle = $('#menu-toggle');
  const drawerClose = $('#drawer-close');
  const backdrop = $('#drawer-backdrop');

  const setDrawer = (open) => {
    if (!sidebar) return;
    sidebar.classList.toggle('open', open);
    if (backdrop) backdrop.hidden = !open;
    if (menuToggle) menuToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    document.body.style.overflow = open ? 'hidden' : '';
  };

  menuToggle?.addEventListener('click', () => setDrawer(!sidebar?.classList.contains('open')));
  drawerClose?.addEventListener('click', () => setDrawer(false));
  backdrop?.addEventListener('click', () => setDrawer(false));
  sidebar?.addEventListener('click', (event) => {
    if (event.target.closest('a')) setDrawer(false);
  });

  /* ── Buscador ────────────────────────────────────────────────────────── */
  const search = $('#search');
  const mobileSearch = $('#mobile-search');
  const cells = $$('[data-search]');
  const empty = $('#home-empty');
  const title = $('#catalog-title') || $('#home-title');

  const filter = (sourceInput) => {
    const active = sourceInput || search || mobileSearch;
    const raw = String(active?.value || '');
    if (search && search !== active) search.value = raw;
    if (mobileSearch && mobileSearch !== active) mobileSearch.value = raw;
    const query = raw.trim().toLowerCase();
    let visible = 0;
    for (const cell of cells) {
      const match = !query || cell.dataset.search.includes(query);
      cell.hidden = !match;
      if (match) visible += 1;
    }
    if (empty) empty.hidden = visible > 0;
    if (title) {
      title.textContent = query
        ? `Results for “${raw.trim()}”`
        : title.dataset.default || title.textContent;
    }
  };

  if (title) title.dataset.default = title.textContent;
  if ((search || mobileSearch) && cells.length) {
    const initialQuery = new URLSearchParams(location.search).get('q');
    if (initialQuery) {
      if (search) search.value = initialQuery;
      if (mobileSearch) mobileSearch.value = initialQuery;
      filter(search || mobileSearch);
    }
  }
  for (const input of [search, mobileSearch]) {
    input?.addEventListener('input', () => filter(input));
    input?.addEventListener('search', () => filter(input));
    input?.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && !cells.length) {
        event.preventDefault();
        const q = String(input.value || '').trim();
        location.href = q ? `/?q=${encodeURIComponent(q)}` : '/';
      }
    });
  }

  /* ── Hover marquee para textos largos en tarjetas de paquetes ────────── */
  const updateMarquee = (cell) => {
    for (const el of cell.querySelectorAll('.cell-name, .cell-sub')) {
      const overflow = el.scrollWidth - el.clientWidth;
      if (overflow > 4) {
        const dist = overflow + 8;
        const duration = Math.max(4, dist / 22);
        el.style.setProperty('--marquee-shift', `-${dist}px`);
        el.style.setProperty('--marquee-duration', `${duration.toFixed(2)}s`);
        el.classList.add('is-overflowing');
      } else {
        el.classList.remove('is-overflowing');
        el.style.removeProperty('--marquee-shift');
        el.style.removeProperty('--marquee-duration');
      }
    }
  };
  document.addEventListener('mouseover', (event) => {
    const cell = event.target.closest('.cell');
    if (cell) updateMarquee(cell);
  });
  document.addEventListener('focusin', (event) => {
    const cell = event.target.closest('.cell');
    if (cell) updateMarquee(cell);
  });

  /* ── Copiar comando ──────────────────────────────────────────────────── */
  const copyText = async (value) => {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(value);
      return;
    }
    const area = document.createElement('textarea');
    area.value = value;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.append(area);
    area.select();
    document.execCommand('copy');
    area.remove();
  };

  $$('[data-copy]').forEach((button) => {
    button.addEventListener('click', async () => {
      const code = $('code', button);
      const original = code.textContent;
      try {
        await copyText(button.dataset.copy);
        code.textContent = 'Copied';
        button.classList.add('copied');
        setTimeout(() => {
          code.textContent = original;
          button.classList.remove('copied');
        }, 1600);
      } catch {
        code.textContent = 'Copy failed';
        setTimeout(() => { code.textContent = original; }, 2000);
      }
    });
  });

  /* ── Color del hero desde el icono ───────────────────────────────────── */
  const hero = $('.pkg-hero[data-icon]');
  const iconUrl = hero?.dataset.icon;
  if (hero && iconUrl) {
    const photo = document.createElement('img');
    photo.className = 'hero-photo';
    photo.alt = '';
    photo.src = iconUrl;
    photo.referrerPolicy = 'no-referrer';
    hero.prepend(photo);

    const image = new Image();
    image.crossOrigin = 'anonymous';
    image.onload = () => {
      try {
        const size = 48;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const context = canvas.getContext('2d', { willReadFrequently: true });
        if (!context) return;
        context.drawImage(image, 0, 0, size, size);
        const { data } = context.getImageData(0, 0, size, size);
        const buckets = new Map();
        for (let i = 0; i < data.length; i += 4) {
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const a = data[i + 3];
          if (a < 200) continue;
          const max = Math.max(r, g, b);
          const min = Math.min(r, g, b);
          if (max < 28 || min > 240 || max - min < 16) continue;
          const key = `${r >> 4}-${g >> 4}-${b >> 4}`;
          const entry = buckets.get(key) || { r: 0, g: 0, b: 0, n: 0 };
          entry.r += r; entry.g += g; entry.b += b; entry.n += 1;
          buckets.set(key, entry);
        }
        const colors = [...buckets.values()]
          .sort((left, right) => right.n - left.n)
          .map((entry) => [entry.r / entry.n, entry.g / entry.n, entry.b / entry.n]);
        if (!colors.length) return;
        const lift = (color, amount) => `#${color.map((value) => Math.max(0, Math.min(255, Math.round(value + amount))).toString(16).padStart(2, '0')).join('')}`;
        hero.style.setProperty('--c1', lift(colors[0], 18));
        hero.style.setProperty('--c2', lift(colors[1] || colors[0], 4));
      } catch {
        /* Canvas contaminado (icono sin CORS): queda el icono desenfocado. */
      }
    };
    image.src = iconUrl;
  }
})();
