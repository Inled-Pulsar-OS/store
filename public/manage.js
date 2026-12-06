/* Update / edit forms: real submissions with live GitHub Actions stages. */
(() => {
  'use strict';
  const $ = (selector) => document.querySelector(selector);
  const app = $('#manage-app');
  const kind = app ? app.dataset.kind : 'update';
  const loading = $('#manage-loading');
  const gate = $('#manage-gate');
  const errorBox = $('#manage-error');
  const form = $('#manage-form');
  const select = $('#manage-package');
  const submit = $('#manage-submit');
  const processPanel = $('#manage-process');

  const STATUS = {
    queued: 'Queued', auditing: 'Auditing', approved: 'Published',
    rejected: 'Rejected', error: 'Error',
  };

  let catalog = [];
  let mine = { ids: [], handle: '', admin: false, banned: [] };
  let timer = null;

  const showError = (message) => { errorBox.textContent = message || ''; };
  const normalize = (value) => String(value || '')
    .toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

  const setStatus = (status) => {
    const pill = $('#manage-status');
    pill.className = `status-pill ${status}`;
    pill.textContent = STATUS[status] || status;
  };

  const renderEvents = (submission) => {
    const target = $('#manage-timeline');
    target.textContent = '';
    const events = Array.isArray(submission.events) ? submission.events : [];
    if (!events.length) {
      const waiting = document.createElement('p');
      waiting.className = 'hint';
      waiting.textContent = 'Waiting for GitHub Actions…';
      target.append(waiting);
      return;
    }
    const inProgress = submission.status === 'queued' || submission.status === 'auditing';
    events.forEach((event, idx) => {
      const isLast = idx === events.length - 1;
      const stateClass = inProgress && isLast
        ? 'active'
        : (event.status === 'fail' ? 'fail' : event.status === 'warn' ? 'warn' : 'ok');
      const row = document.createElement('div');
      row.className = `timeline-row ${stateClass}`;
      const dot = document.createElement('span');
      dot.className = 'timeline-dot';
      const copy = document.createElement('div');
      const title = document.createElement('strong');
      title.textContent = event.stage || 'Audit';
      const body = document.createElement('p');
      body.textContent = event.message || '';
      const time = document.createElement('time');
      time.textContent = event.at ? new Date(Number(event.at)).toLocaleTimeString('en-GB') : '';
      copy.append(title, body);
      row.append(dot, copy, time);
      target.append(row);
    });
  };

  const render = (submission) => {
    processPanel.hidden = false;
    form.hidden = true;
    $('#manage-process-title').textContent = `${submission.name} v${submission.version}`;
    setStatus(submission.status);
    const message = $('#manage-message');
    if (submission.status === 'queued') message.textContent = 'Queued. A GitHub Actions runner will pick it up shortly.';
    else if (submission.status === 'auditing') message.textContent = 'GitHub Actions is working on it. Steps appear below as they finish.';
    else if (submission.status === 'approved') message.textContent = 'Done. The catalog will show the change on the next deployment.';
    else if (submission.status === 'rejected') message.textContent = 'The audit rejected it. Check the report in your account and try again.';
    else message.textContent = submission.error || 'The audit failed. Try again later.';

    renderEvents(submission);

    const support = $('#manage-support');
    if (support) support.hidden = submission.status !== 'error';

    const release = $('#manage-release');
    if (submission.release_url) {
      release.href = submission.release_url;
      release.hidden = false;
    } else {
      release.hidden = true;
    }
    const detail = $('#manage-detail');
    detail.href = `/package/${encodeURIComponent(submission.slug || submission.id)}`;
    detail.hidden = submission.status !== 'approved';
  };

  const poll = async (id) => {
    try {
      const response = await fetch(`/api/submissions/${encodeURIComponent(id)}`, {
        headers: { Accept: 'application/json' },
      });
      if (response.ok) {
        const { submission } = await response.json();
        render(submission);
        if (['approved', 'rejected', 'error'].includes(submission.status)) {
          clearTimeout(timer);
          return;
        }
      }
    } catch { /* retry */ }
    timer = setTimeout(() => poll(id), 4000);
  };

  const prefill = () => {
    const selected = catalog.find((pkg) => pkg.id === select.value);
    if (!selected) return;
    $('#manage-source').value = selected.source || selected.homepage || '';
    $('#manage-current').textContent = `${selected.name} · v${selected.version || '—'} · ${selected.type}`;
    if (kind === 'update') {
      $('#manage-asset').value = '';
      $('#manage-version').value = '';
      $('#manage-notes').value = '';
    } else {
      $('#manage-name').value = selected.name || '';
      $('#manage-summary').value = selected.summary || '';
      $('#manage-description').value = selected.description || '';
      $('#manage-readme').value = '';
      $('#manage-icon').value = selected.icon || '';
      $('#manage-developer').value = selected.developer || '';
      $('#manage-license').value = selected.license || '';
    }
  };

  const loadCatalog = async () => {
    const [catalogResponse, mineResponse] = await Promise.all([
      fetch('/index.json'),
      fetch('/api/packages/mine', { headers: { Accept: 'application/json' } }),
    ]);
    if (!catalogResponse.ok) throw new Error('Could not load the catalog.');
    if (!mineResponse.ok) throw new Error('Could not check which packages belong to you.');
    const data = await catalogResponse.json();
    mine = await mineResponse.json();
    const all = Array.isArray(data.packages) ? data.packages : [];
    const ownedHandle = normalize(mine.handle);
    catalog = all.filter((pkg) => {
      if (mine.admin) return true;
      if (mine.banned.includes(pkg.id)) return false;
      return mine.ids.includes(pkg.id)
        || (ownedHandle && normalize(pkg.developer) === ownedHandle);
    });

    select.textContent = '';
    for (const pkg of catalog) {
      const option = document.createElement('option');
      option.value = pkg.id;
      option.textContent = `${pkg.name} (v${pkg.version || '—'})`;
      select.append(option);
    }
    if (catalog.length) {
      select.value = new URLSearchParams(location.search).get('id') || catalog[0].id;
      prefill();
    } else {
      form.hidden = true;
      showError('You have not published any package yet. Publish one first, and from then on you will be able to send updates and edit its details.');
    }
  };

  select.addEventListener('change', prefill);

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    showError('');
    const selected = catalog.find((pkg) => pkg.id === select.value);
    if (!selected) return showError('Choose a package.');

    const payload = {
      kind,
      id: selected.id,
      name: kind === 'update' ? selected.name : $('#manage-name').value,
      version: kind === 'update' ? $('#manage-version').value : selected.version,
      type: selected.type,
      summary: kind === 'update' ? selected.summary : $('#manage-summary').value,
      description: kind === 'update' ? (selected.description || '') : $('#manage-description').value,
      readme: kind === 'update' ? '' : $('#manage-readme').value,
      repo: selected.source || selected.homepage || '',
      asset: kind === 'update' ? $('#manage-asset').value : '',
      icon: kind === 'update' ? (selected.icon || '') : $('#manage-icon').value,
      developer: kind === 'update' ? (selected.developer || '') : $('#manage-developer').value,
      license: kind === 'update' ? (selected.license || '') : $('#manage-license').value,
      notes: kind === 'update' ? $('#manage-notes').value : '',
    };

    submit.disabled = true;
    let response;
    try {
      response = await fetch('/api/submissions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(payload),
      });
    } catch {
      submit.disabled = false;
      return showError('Could not reach the store.');
    }
    submit.disabled = false;
    const data = await response.json().catch(() => ({}));
    if (!response.ok) return showError(data.error || `Submission failed (${response.status}).`);

    history.replaceState(null, '', `${location.pathname}?id=${encodeURIComponent(data.submission.id)}`);
    render(data.submission);
    clearTimeout(timer);
    timer = setTimeout(() => poll(data.submission.id), 2500);
  });

  const init = async () => {
    let response;
    try {
      response = await fetch('/api/auth/me', { headers: { Accept: 'application/json' } });
    } catch {
      loading.hidden = true;
      gate.hidden = false;
      return showError('Could not reach the store.');
    }
    loading.hidden = true;
    if (response.status === 401) {
      gate.hidden = false;
      return;
    }
    if (!response.ok) {
      gate.hidden = false;
      return showError('Could not check your session.');
    }
    app.hidden = false;
    try {
      await loadCatalog();
    } catch (error) {
      showError(error.message);
    }
    const id = new URLSearchParams(location.search).get('id');
    if (id) {
      try {
        const existing = await fetch(`/api/submissions/${encodeURIComponent(id)}`, {
          headers: { Accept: 'application/json' },
        });
        if (existing.ok) {
          const { submission } = await existing.json();
          render(submission);
          if (['queued', 'auditing'].includes(submission.status)) {
            timer = setTimeout(() => poll(id), 2500);
          }
        }
      } catch { /* ignore */ }
    }
  };

  init();
})();
