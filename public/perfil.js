/* Public creator profile: real data from D1, no placeholders. */
(() => {
  'use strict';
  const $ = (selector) => document.querySelector(selector);
  const handle = (new URLSearchParams(location.search).get('u') || '').trim().toLowerCase();
  const loading = $('#profile-loading');
  const errorBox = $('#profile-error');

  const normalize = (value) => String(value || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

  const showError = (message) => {
    loading.hidden = true;
    errorBox.textContent = message;
  };

  const renderPackages = async (profileHandle) => {
    const target = $('#profile-packages');
    try {
      const response = await fetch('/index.json');
      const catalog = await response.json();
      const packages = (catalog.packages || []).filter(
        (pkg) => normalize(pkg.developer) === profileHandle,
      );
      if (!packages.length) {
        target.textContent = 'No published packages yet.';
        return;
      }
      for (const pkg of packages) {
        const link = document.createElement('a');
        link.className = 'profile-package';
        link.href = `/paquete/${encodeURIComponent(pkg.id)}`;
        const name = document.createElement('strong');
        name.textContent = pkg.name;
        const summary = document.createElement('span');
        summary.textContent = pkg.summary || '';
        link.append(name, summary);
        target.append(link);
      }
    } catch {
      target.textContent = 'Could not load packages.';
    }
  };

  const init = async () => {
    if (!handle) {
      showError('No creator was specified.');
      return;
    }
    let response;
    try {
      response = await fetch(`/api/profiles/${encodeURIComponent(handle)}`, {
        headers: { Accept: 'application/json' },
      });
    } catch {
      showError('Could not reach the store.');
      return;
    }
    if (response.status === 404) {
      showError('This creator does not have a profile yet.');
      return;
    }
    if (!response.ok) {
      showError('Could not load this profile.');
      return;
    }
    const { profile } = await response.json();
    loading.hidden = true;
    $('#profile-card').hidden = false;

    document.title = `${profile.display_name} — 3pp store`;
    $('#profile-name').textContent = profile.display_name;
    $('#profile-handle').textContent = `@${profile.handle}`;
    $('#profile-bio').innerHTML = profile.bio_html || '';

    const avatar = $('#profile-avatar');
    if (profile.avatar_url) {
      const image = document.createElement('img');
      image.src = profile.avatar_url;
      image.alt = '';
      image.referrerPolicy = 'no-referrer';
      avatar.append(image);
    } else {
      avatar.textContent = (profile.display_name || profile.handle).charAt(0).toUpperCase();
      avatar.classList.add('monogram');
    }

    await renderPackages(profile.handle);
  };

  init();
})();
