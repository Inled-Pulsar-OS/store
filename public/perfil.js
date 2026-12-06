/* Public creator profile: real data from D1 + catalog packages. */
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

  const hueClass = (value) => {
    let hash = 7;
    for (const ch of String(value || '')) hash = (hash * 31 + ch.charCodeAt(0)) % 360;
    return `mono-${hash % 8}`;
  };

  const showError = (message) => {
    loading.hidden = true;
    errorBox.textContent = message;
  };

  const renderPackages = (packages) => {
    const target = $('#profile-packages');
    const empty = $('#profile-packages-empty');
    target.textContent = '';
    empty.hidden = packages.length > 0;
    if (!packages.length) return;

    for (const pkg of packages) {
      const link = document.createElement('a');
      link.className = 'cell';
      link.href = `/package/${encodeURIComponent(pkg.id)}`;

      const iconWrap = document.createElement('span');
      iconWrap.className = 'cell-icon';
      if (pkg.icon && /^https?:\/\//i.test(pkg.icon)) {
        const img = document.createElement('img');
        img.src = pkg.icon;
        img.alt = '';
        img.loading = 'lazy';
        img.referrerPolicy = 'no-referrer';
        iconWrap.append(img);
      } else {
        const mono = document.createElement('span');
        mono.className = `monogram ${hueClass(pkg.id)}`;
        mono.textContent = (pkg.name || '?').trim().slice(0, 1).toUpperCase() || '?';
        iconWrap.append(mono);
      }

      const copy = document.createElement('span');
      copy.className = 'cell-copy';
      const name = document.createElement('span');
      name.className = 'cell-name';
      name.textContent = pkg.name;
      const summary = document.createElement('span');
      summary.className = 'cell-sub';
      summary.textContent = pkg.summary || '';
      copy.append(name, summary);

      const see = document.createElement('span');
      see.className = 'see';
      see.textContent = 'View';

      link.append(iconWrap, copy, see);
      target.append(link);
    }
  };

  const init = async () => {
    if (!handle) {
      showError('No creator was specified.');
      return;
    }

    let profile = null;
    try {
      const response = await fetch(`/api/profiles/${encodeURIComponent(handle)}`, {
        headers: { Accept: 'application/json' },
      });
      if (response.ok) {
        const data = await response.json();
        profile = data.profile;
      } else if (response.status !== 404) {
        showError('Could not load this profile.');
        return;
      }
    } catch {
      showError('Could not reach the store.');
      return;
    }

    let catalogPackages = [];
    try {
      const catRes = await fetch('/index.json');
      if (catRes.ok) {
        const catalog = await catRes.json();
        const displayNorm = profile?.display_name ? normalize(profile.display_name) : '';
        catalogPackages = (catalog.packages || []).filter((pkg) => {
          const devNorm = normalize(pkg.developer);
          return devNorm === handle || (displayNorm && devNorm === displayNorm);
        });
      }
    } catch {
      /* Sin catálogo: seguimos con lo que tengamos. */
    }

    if (!profile && !catalogPackages.length) {
      showError('This creator does not have a profile yet.');
      return;
    }

    const displayName = profile?.display_name || catalogPackages[0]?.developer || handle;
    const finalHandle = profile?.handle || handle;

    loading.hidden = true;
    $('#profile-card').hidden = false;

    document.title = `${displayName} — 3pp store`;
    $('#profile-name').textContent = displayName;
    $('#profile-handle').textContent = `@${finalHandle}`;
    $('#profile-fact-handle').textContent = `@${finalHandle}`;
    const pkgCount = catalogPackages.length;
    $('#profile-fact-count').innerHTML = `${pkgCount} <small>${pkgCount === 1 ? 'package' : 'packages'}</small>`;
    $('#profile-count-small').textContent = `${pkgCount} ${pkgCount === 1 ? 'package' : 'packages'}`;

    const shareBtn = $('#profile-share');
    if (shareBtn) {
      const shareUrl = `${location.origin}/profile/?u=${encodeURIComponent(finalHandle)}`;
      shareBtn.addEventListener('click', async () => {
        if (navigator.share) {
          try {
            await navigator.share({ title: `${displayName} — 3pp store`, url: shareUrl });
            return;
          } catch { /* fallback to clipboard */ }
        }
        try {
          await navigator.clipboard.writeText(shareUrl);
          shareBtn.textContent = 'Copied!';
          setTimeout(() => { shareBtn.textContent = 'Share'; }, 1600);
        } catch {
          window.prompt('Copy creator profile URL:', shareUrl);
        }
      });
    }

    if (profile?.bio_html) {
      $('#profile-bio').innerHTML = profile.bio_html;
      $('#profile-bio-panel').hidden = false;
    } else if (!profile) {
      const bioEl = $('#profile-bio');
      bioEl.textContent = '';
      const p = document.createElement('p');
      p.append('This creator profile has not been claimed yet. Are you the author? Write to ');
      const mail = document.createElement('a');
      mail.href = 'mailto:hi@inled.es';
      mail.textContent = 'hi@inled.es';
      p.append(mail, ' to claim your profile.');
      bioEl.append(p);
      $('#profile-bio-panel').hidden = false;
    }

    const avatar = $('#profile-avatar');
    avatar.textContent = '';
    if (profile?.avatar_url && /^https?:\/\//i.test(profile.avatar_url)) {
      const image = document.createElement('img');
      image.src = profile.avatar_url;
      image.alt = `${displayName} avatar`;
      image.referrerPolicy = 'no-referrer';
      avatar.append(image);
    } else {
      const mono = document.createElement('span');
      mono.className = `monogram ${hueClass(finalHandle)}`;
      mono.textContent = displayName.charAt(0).toUpperCase();
      avatar.append(mono);
    }

    renderPackages(catalogPackages);
  };

  init();
})();
