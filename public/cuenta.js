/* Account page: iccount session, profile, packages, API tokens and submissions. */
(() => {
  'use strict';

  const $ = (selector) => document.querySelector(selector);
  const loading = $('#account-loading');
  const out = $('#account-out');
  const inside = $('#account-in');
  const errorBox = $('#account-error');

  const STATUS = {
    queued: { label: 'Queued', icon: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>' },
    auditing: { label: 'Auditing', icon: '<path d="M12 2v4"/><path d="m16.2 7.8 2.9-2.9"/><path d="M18 12h4"/><path d="m16.2 16.2 2.9 2.9"/><path d="M12 18v4"/><path d="m4.9 19.1 2.9-2.9"/><path d="M2 12h4"/><path d="m4.9 4.9 2.9 2.9"/>' },
    approved: { label: 'Published', icon: '<path d="M20 6 9 17l-5-5"/>' },
    rejected: { label: 'Rejected', icon: '<circle cx="12" cy="12" r="10"/><path d="m15 9-6 6"/><path d="m9 9 6 6"/>' },
    error: { label: 'Error', icon: '<circle cx="12" cy="12" r="10"/><path d="M12 8v4"/><path d="M12 16h.01"/>' },
  };

  const icon = (paths) => `<svg viewBox="0 0 24 24" width="12" height="12" fill="none"
    stroke="currentColor" stroke-width="2" stroke-linecap="round"
    stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;

  const formatDate = (value) => {
    if (!value) return '';
    const date = new Date(Number(value));
    if (Number.isNaN(date.getTime())) return '';
    return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  };

  const showError = (message) => { errorBox.textContent = message || ''; };

  /* ── Packages ──────────────────────────────────────────────────────────── */

  const renderPackages = (packages) => {
    const list = $('#packages-list');
    const empty = $('#packages-empty');
    const subLinks = $('#submissions-links');
    list.textContent = '';
    empty.hidden = packages.length > 0;
    if (subLinks) subLinks.hidden = packages.length === 0;
    if (!packages.length) return;

    for (const pkg of packages) {
      const row = document.createElement('article');
      row.className = 'sub-row';

      const main = document.createElement('div');
      main.className = 'sub-main';

      const title = document.createElement('h3');
      title.textContent = pkg.name || pkg.id;

      const meta = document.createElement('p');
      meta.className = 'meta';
      meta.textContent = [pkg.id, pkg.type, pkg.version ? `v${pkg.version}` : ''].filter(Boolean).join(' · ');

      const actions = document.createElement('div');
      actions.className = 'sub-actions';

      const viewLink = document.createElement('a');
      viewLink.className = 'detail';
      viewLink.href = `/package/${encodeURIComponent(pkg.id)}`;
      viewLink.textContent = 'View in store';

      const updateLink = document.createElement('a');
      updateLink.className = 'detail';
      updateLink.href = `/update?id=${encodeURIComponent(pkg.id)}`;
      updateLink.textContent = 'Send update';

      const editLink = document.createElement('a');
      editLink.className = 'detail';
      editLink.href = `/edit?id=${encodeURIComponent(pkg.id)}`;
      editLink.textContent = 'Edit details';

      actions.append(viewLink, updateLink, editLink);
      main.append(title, meta, actions);
      row.append(main);
      list.append(row);
    }
  };

  const loadPackages = async () => {
    try {
      const [mineRes, catRes] = await Promise.all([
        fetch('/api/packages/mine', { headers: { Accept: 'application/json' } }),
        fetch('/index.json', { headers: { Accept: 'application/json' } }),
      ]);
      if (!mineRes.ok) return;
      const mineData = await mineRes.json();
      const ownedSet = new Set(Array.isArray(mineData.owned_ids) ? mineData.owned_ids : []);
      const catalog = catRes.ok ? await catRes.json() : { packages: [] };
      const byId = new Map((catalog.packages || []).map((p) => [p.id, p]));
      const packages = [...ownedSet].map((id) => {
        const pkg = byId.get(id);
        return {
          id,
          name: pkg?.name || id,
          type: pkg?.type || '',
          version: pkg?.releases?.[0]?.version || '',
        };
      });
      renderPackages(packages);
    } catch {
      /* No bloqueamos el resto de la cuenta si falla. */
    }
  };

  /* ── Submissions ───────────────────────────────────────────────────────── */

  const renderSubmissions = (submissions) => {
    const list = $('#submissions');
    const empty = $('#submissions-empty');
    list.textContent = '';
    empty.hidden = submissions.length > 0;
    if (!submissions.length) return;

    for (const submission of submissions) {
      const status = STATUS[submission.status] || STATUS.error;
      const row = document.createElement('article');
      row.className = 'sub-row';

      const main = document.createElement('div');
      main.className = 'sub-main';

      const title = document.createElement('h3');
      title.textContent = `${submission.name} v${submission.version}`;

      const meta = document.createElement('p');
      meta.className = 'meta';
      const details = [submission.type, formatDate(submission.created_at)];
      if (submission.status === 'approved' && submission.release_url) details.push('Release published');
      if (submission.error) details.push(submission.error);
      meta.textContent = details.filter(Boolean).join(' · ');

      const actions = document.createElement('div');
      actions.className = 'sub-actions';

      const link = document.createElement('a');
      link.className = 'detail';
      link.href = `/publish?id=${encodeURIComponent(submission.id)}`;
      link.textContent = 'View report';
      actions.append(link);

      if (submission.status === 'approved' && submission.slug) {
        const pkgLink = document.createElement('a');
        pkgLink.className = 'detail';
        pkgLink.href = `/package/${encodeURIComponent(submission.slug)}`;
        pkgLink.textContent = 'View package';
        actions.append(pkgLink);
      }

      const pill = document.createElement('span');
      pill.className = `status-pill status ${submission.status}`;
      pill.innerHTML = `${icon(status.icon)}<span></span>`;
      pill.querySelector('span').textContent = status.label;

      main.append(title, meta, actions);
      row.append(main, pill);
      list.append(row);
    }
  };

  const loadSubmissions = async () => {
    const response = await fetch('/api/submissions', { headers: { Accept: 'application/json' } });
    if (!response.ok) {
      showError('Could not load your submissions.');
      return;
    }
    const data = await response.json();
    renderSubmissions(Array.isArray(data.submissions) ? data.submissions : []);
  };

  /* ── API Tokens ────────────────────────────────────────────────────────── */

  const tokenForm = $('#token-form');
  const tokenStatus = $('#token-status');
  const tokenReveal = $('#token-reveal');

  const setTokenStatus = (message, ok = false) => {
    tokenStatus.textContent = message || '';
    tokenStatus.classList.toggle('ok', Boolean(ok));
  };

  const renderTokens = (tokens) => {
    const list = $('#tokens-list');
    const empty = $('#tokens-empty');
    list.textContent = '';
    empty.hidden = tokens.length > 0;
    if (!tokens.length) return;

    for (const token of tokens) {
      const row = document.createElement('article');
      row.className = 'sub-row';

      const main = document.createElement('div');
      main.className = 'sub-main';

      const title = document.createElement('h3');
      title.textContent = `${token.name} (${token.token_prefix}…)`;

      const meta = document.createElement('p');
      meta.className = 'meta';
      const parts = [
        `Scopes: ${token.scopes.join(', ')}`,
        token.allowed_packages?.length ? `Packages: ${token.allowed_packages.join(', ')}` : 'All packages',
        token.last_used_at ? `Last used ${formatDate(token.last_used_at)}` : 'Never used',
        token.expires_at ? `Expires ${formatDate(token.expires_at)}` : 'No expiration',
      ];
      meta.textContent = parts.join(' · ');

      main.append(title, meta);

      const revokeBtn = document.createElement('button');
      revokeBtn.className = 'ghost danger-btn';
      revokeBtn.type = 'button';
      revokeBtn.textContent = 'Revoke';
      revokeBtn.addEventListener('click', async () => {
        revokeBtn.disabled = true;
        try {
          const res = await fetch(`/api/tokens/${encodeURIComponent(token.id)}`, { method: 'DELETE' });
          if (!res.ok) throw new Error('Could not revoke token.');
          await loadTokens();
        } catch (error) {
          setTokenStatus(error.message || 'Could not revoke token.');
          revokeBtn.disabled = false;
        }
      });

      row.append(main, revokeBtn);
      list.append(row);
    }
  };

  const loadTokens = async () => {
    try {
      const response = await fetch('/api/tokens', { headers: { Accept: 'application/json' } });
      if (!response.ok) return;
      const data = await response.json();
      renderTokens(Array.isArray(data.tokens) ? data.tokens : []);
    } catch {
      /* Silencioso si D1 aún no tiene la migración aplicada. */
    }
  };

  tokenForm?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = $('#token-create');
    setTokenStatus('');
    button.disabled = true;

    const scopes = Array.from(tokenForm.querySelectorAll('input[name="scope"]:checked'))
      .map((el) => el.value);
    const pkgInput = $('#token-packages').value.trim();
    const firstPkg = pkgInput.split(',')[0]?.trim() || 'my-app';

    try {
      const response = await fetch('/api/tokens', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          name: $('#token-name').value.trim(),
          allowed_packages: pkgInput,
          scopes,
          expires_in_days: $('#token-expiry').value || null,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || `Failed (${response.status}).`);

      $('#token-raw').textContent = data.raw_token;
      $('#token-snippet').textContent = [
        '- name: Publish to 3pp Store',
        '  uses: InledGroup/store/.github/actions/publish@main',
        '  with:',
        '    token: ${{ secrets.PULSAR_3PP_TOKEN }}',
        `    package-id: ${firstPkg}`,
        '    version: ${{ github.ref_name }}',
        `    asset-url: https://github.com/\${{ github.repository }}/releases/download/\${{ github.ref_name }}/${firstPkg}.deb`,
      ].join('\n');
      tokenReveal.hidden = false;
      tokenForm.reset();
      setTokenStatus('Token created.', true);
      await loadTokens();
    } catch (error) {
      setTokenStatus(error.message || 'Could not create token.');
    } finally {
      button.disabled = false;
    }
  });

  $('#token-copy')?.addEventListener('click', async () => {
    const raw = $('#token-raw')?.textContent || '';
    if (!raw) return;
    await navigator.clipboard?.writeText(raw);
    $('#token-copy').textContent = 'Copied';
    setTimeout(() => { $('#token-copy').textContent = 'Copy token'; }, 1600);
  });

  /* ── Perfil ────────────────────────────────────────────────────────────── */

  const form = $('#profile-form');
  const profileStatus = $('#profile-status');
  const profileView = $('#profile-view');

  const setProfileStatus = (message, ok = false) => {
    profileStatus.textContent = message || '';
    profileStatus.classList.toggle('ok', Boolean(ok));
  };

  const viewLink = (handle) => `/profile/?u=${encodeURIComponent(handle)}`;

  const submitProfile = async () => {
    const button = $('#profile-save');
    setProfileStatus('');
    button.disabled = true;
    try {
      const response = await fetch('/api/profile', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          handle: $('#profile-handle').value,
          display_name: $('#profile-display').value,
          avatar_url: $('#profile-avatar').value,
          bio: $('#profile-bio').value,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (response.status === 401) {
        window.location.href = '/auth/login?next=/account';
        return;
      }
      if (!response.ok) throw new Error(data.error || `Save failed (${response.status}).`);
      setProfileStatus('Profile saved.', true);
      profileView.href = viewLink(data.profile.handle);
      profileView.hidden = false;
    } catch (error) {
      setProfileStatus(error.message || 'Could not save your profile.');
    } finally {
      button.disabled = false;
    }
  };

  form?.addEventListener('submit', (event) => {
    event.preventDefault();
    submitProfile();
  });

  const loadProfile = async () => {
    let response;
    try {
      response = await fetch('/api/profile', { headers: { Accept: 'application/json' } });
    } catch {
      setProfileStatus('Could not load your saved profile. You can still fill it in and save.');
      return;
    }
    if (!response.ok) {
      setProfileStatus('Could not load your saved profile. You can still fill it in and save.');
      return;
    }
    const { profile } = await response.json();
    $('#profile-handle').value = profile.handle || '';
    $('#profile-display').value = profile.display_name || '';
    $('#profile-avatar').value = profile.avatar_url || '';
    $('#profile-bio').value = profile.bio || '';
    if (profile.handle) {
      profileView.href = viewLink(profile.handle);
      profileView.hidden = false;
    }
  };

  const init = async () => {
    const params = new URLSearchParams(location.search);
    if (params.get('error')) showError(params.get('error'));

    let response;
    try {
      response = await fetch('/api/auth/me', { headers: { Accept: 'application/json' } });
    } catch {
      loading.hidden = true;
      out.hidden = false;
      showError('Could not reach the store.');
      return;
    }

    loading.hidden = true;
    if (response.status === 401) {
      out.hidden = false;
      return;
    }
    if (!response.ok) {
      out.hidden = false;
      showError('Could not check your session.');
      return;
    }

    const { user } = await response.json();
    inside.hidden = false;

    $('#account-name').textContent = user.name || user.sub;
    $('#account-email').textContent = user.email || 'Iccount account';
    if (user.picture) {
      const avatar = $('#account-avatar');
      avatar.textContent = '';
      const image = document.createElement('img');
      image.src = user.picture;
      image.alt = '';
      image.referrerPolicy = 'no-referrer';
      avatar.append(image);
    }

    if (user.admin) {
      const adminLink = $('#account-admin');
      if (adminLink) adminLink.hidden = false;
    }
    if (user.banned) {
      showError('This account is suspended. Publishing and tokens are blocked.');
    }

    $('#account-logout').addEventListener('click', async () => {
      try {
        await fetch('/auth/logout', { method: 'POST' });
      } finally {
        location.href = '/';
      }
    });

    await Promise.all([loadProfile(), loadPackages(), loadTokens(), loadSubmissions()]);
  };

  init();
})();
