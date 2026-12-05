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
  const modal = $('#get-modal');
  const openModal = () => {
    if (!modal) return;
    modal.hidden = false;
    $('.modal-close', modal)?.focus();
  };
  const closeModal = () => { if (modal) modal.hidden = true; };

  document.addEventListener('click', (event) => {
    if (event.target.closest('[data-open-installer]')) {
      event.preventDefault();
      openModal();
      return;
    }
    if (event.target.closest('#get-close') || event.target === modal) closeModal();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && modal && !modal.hidden) closeModal();
  });

  /* ── Buscador ────────────────────────────────────────────────────────── */
  const search = $('#search');
  const cells = $$('[data-search]');
  const empty = $('#home-empty');
  const title = $('#catalog-title') || $('#home-title');

  const filter = () => {
    const query = String(search?.value || '').trim().toLowerCase();
    let visible = 0;
    for (const cell of cells) {
      const match = !query || cell.dataset.search.includes(query);
      cell.hidden = !match;
      if (match) visible += 1;
    }
    if (empty) empty.hidden = visible > 0;
    if (title) {
      title.textContent = query
        ? `Results for “${search.value.trim()}”`
        : title.dataset.default || title.textContent;
    }
  };

  if (title) title.dataset.default = title.textContent;
  search?.addEventListener('input', filter);
  search?.addEventListener('search', filter);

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
