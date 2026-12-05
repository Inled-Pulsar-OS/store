/* Account page: iccount session and submission list. Nothing mocked: all data
   comes from /api/auth/me and /api/submissions. */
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
    const date = new Date(Number(value));
    if (Number.isNaN(date.getTime())) return '';
    return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  };

  const showError = (message) => { errorBox.textContent = message || ''; };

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

      const title = document.createElement('h3');
      title.textContent = `${submission.name} v${submission.version}`;

      const meta = document.createElement('p');
      meta.className = 'meta';
      const details = [submission.type, formatDate(submission.created_at)];
      if (submission.status === 'approved' && submission.release_url) details.push('Release published');
      if (submission.error) details.push(submission.error);
      meta.textContent = details.filter(Boolean).join(' · ');

      const pill = document.createElement('span');
      pill.className = `status-pill status ${submission.status}`;
      pill.innerHTML = `${icon(status.icon)}<span></span>`;
      pill.querySelector('span').textContent = status.label;

      const link = document.createElement('a');
      link.className = 'detail';
      link.href = `/publicar?id=${encodeURIComponent(submission.id)}`;
      link.textContent = 'View report';

      row.append(title, meta, link, pill);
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

    $('#account-logout').addEventListener('click', async () => {
      try {
        await fetch('/auth/logout', { method: 'POST' });
      } finally {
        location.href = '/';
      }
    });

    await loadProfile();
    await loadSubmissions();
  };

  const loadProfile = async () => {
    const form = $('#profile-form');
    const status = $('#profile-status');
    let response;
    try {
      response = await fetch('/api/profile', { headers: { Accept: 'application/json' } });
    } catch {
      status.textContent = 'Could not load your profile.';
      return;
    }
    if (!response.ok) {
      status.textContent = 'Could not load your profile.';
      return;
    }
    const { profile } = await response.json();
    form.handle.value = profile.handle || '';
    form.display_name.value = profile.display_name || '';
    form.avatar_url.value = profile.avatar_url || '';
    form.bio.value = profile.bio || '';
    $('#profile-view').href = `/perfil/?u=${encodeURIComponent(profile.handle || '')}`;

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      status.textContent = '';
      const button = $('#profile-save');
      button.disabled = true;
      try {
        const saved = await fetch('/api/profile', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({
            handle: form.handle.value,
            display_name: form.display_name.value,
            avatar_url: form.avatar_url.value,
            bio: form.bio.value,
          }),
        });
        const data = await saved.json().catch(() => ({}));
        if (!saved.ok) throw new Error(data.error || `Save failed (${saved.status}).`);
        status.textContent = 'Profile saved.';
        $('#profile-view').href = `/perfil/?u=${encodeURIComponent(data.profile.handle)}`;
      } catch (error) {
        status.textContent = error.message || 'Could not save your profile.';
      } finally {
        button.disabled = false;
      }
    });
  };

  init();
})();
