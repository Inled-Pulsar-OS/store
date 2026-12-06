/* Publishing form and real audit tracking. */
(() => {
  'use strict';

  const $ = (selector) => document.querySelector(selector);
  const loading = $('#publish-loading');
  const gate = $('#publish-gate');
  const app = $('#publish-app');
  const form = $('#publish-form');
  const panel = $('#submission-panel');
  const errorBox = $('#publish-error');
  const submit = $('#publish-submit');

  const STATUS = {
    queued: 'Queued',
    auditing: 'Auditing',
    approved: 'Published',
    rejected: 'Rejected',
    error: 'Error',
  };

  const CHECK_ICON = {
    ok: '<path d="M20 6 9 17l-5-5"/>',
    warn: '<circle cx="12" cy="12" r="10"/><path d="M12 8v4"/><path d="M12 16h.01"/>',
    fail: '<circle cx="12" cy="12" r="10"/><path d="m15 9-6 6"/><path d="m9 9 6 6"/>',
  };

  let timer = null;
  let polling = 0;

  const showError = (message) => { errorBox.textContent = message || ''; };

  const setBusy = (busy) => {
    submit.disabled = busy;
    $('#publish-submit-label').textContent = busy ? 'Sending…' : 'Send to audit';
  };

  const setStatus = (status) => {
    const pill = $('#submission-status');
    pill.className = `status-pill ${status}`;
    pill.textContent = STATUS[status] || 'Unknown';
  };

  const renderChecks = (report) => {
    const target = $('#submission-report');
    target.textContent = '';

    const summary = document.createElement('p');
    summary.className = 'summary';
    summary.textContent = report.summary || 'The auditor returned no summary.';
    target.append(summary);

    const meta = document.createElement('p');
    meta.className = 'hint';
    const parts = [];
    if (report.score !== undefined) parts.push(`Score: ${report.score}/100`);
    if (report.audited_by) parts.push(report.audited_by);
    if (report.virustotal_detections !== undefined && report.virustotal_detections !== null) {
      parts.push(`VirusTotal: ${report.virustotal_detections} detections`);
    }
    meta.textContent = parts.join(' · ');
    target.append(meta);

    if (Array.isArray(report.checks) && report.checks.length) {
      const list = document.createElement('div');
      list.className = 'checks';
      for (const check of report.checks) {
        const state = ['ok', 'warn', 'fail'].includes(check.status) ? check.status : 'warn';
        const item = document.createElement('div');
        item.className = `check ${state}`;
        item.innerHTML = `<svg viewBox="0 0 24 24" width="15" height="15" fill="none"
          stroke="currentColor" stroke-width="2" stroke-linecap="round"
          stroke-linejoin="round" aria-hidden="true">${CHECK_ICON[state]}</svg>`;
        const copy = document.createElement('div');
        const label = document.createElement('b');
        label.textContent = check.label || check.id || 'Check';
        const detail = document.createElement('span');
        detail.textContent = check.detail ? ` ${check.detail}` : '';
        copy.append(label, document.createElement('br'), detail);
        item.append(copy);
        list.append(item);
      }
      target.append(list);
    }

    target.hidden = false;
  };

  const renderTimeline = (submission) => {
    const target = $('#submission-timeline');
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

  const renderSubmission = (submission) => {
    panel.hidden = false;
    $('#submission-title').textContent = `${submission.name} v${submission.version}`;
    setStatus(submission.status);

    const message = $('#submission-message');
    const report = submission.report;
    const release = $('#submission-release');

    if (submission.status === 'queued') {
      message.textContent = 'Queued. GitHub Actions will pick it up as soon as a runner is free.';
    } else if (submission.status === 'auditing') {
      message.textContent = 'Downloading and auditing the package in GitHub Actions…';
    } else if (submission.status === 'approved') {
      message.textContent = 'Audit passed and release created. The catalog will update on the next deployment.';
    } else if (submission.status === 'rejected') {
      message.textContent = 'The audit rejected it. Fix the package and submit it again.';
    } else {
      message.textContent = submission.error || 'The audit failed. Try again later.';
    }

    if (submission.release_url) {
      release.href = submission.release_url;
      release.hidden = false;
    } else {
      release.hidden = true;
    }

    renderTimeline(submission);

    const support = $('#submission-support');
    if (support) support.hidden = submission.status !== 'error';

    if (report && (submission.status === 'approved' || submission.status === 'rejected')) {
      renderChecks(report);
    } else {
      $('#submission-report').hidden = true;
    }
  };

  const stopPolling = () => {
    if (timer) clearTimeout(timer);
    timer = null;
  };

  const poll = async (id) => {
    polling += 1;
    if (polling > 400) {
      stopPolling();
      return;
    }
    try {
      const response = await fetch(`/api/submissions/${encodeURIComponent(id)}`, {
        headers: { Accept: 'application/json' },
      });
      if (response.status === 401) {
        stopPolling();
        return;
      }
      if (response.ok) {
        const { submission } = await response.json();
        renderSubmission(submission);
        if (['approved', 'rejected', 'error'].includes(submission.status)) {
          stopPolling();
          return;
        }
      }
    } catch {
      /* retry on the next tick */
    }
    timer = setTimeout(() => poll(id), 6000);
  };

  const startPolling = (id) => {
    stopPolling();
    polling = 0;
    timer = setTimeout(() => poll(id), 3000);
  };

  const showForm = () => {
    stopPolling();
    panel.hidden = true;
    form.hidden = false;
    showError('');
    history.replaceState(null, '', '/publish');
  };

  const loadSubmission = async (id) => {
    const response = await fetch(`/api/submissions/${encodeURIComponent(id)}`, {
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) {
      showError('That submission was not found or does not belong to you.');
      form.hidden = false;
      return;
    }
    const { submission } = await response.json();
    form.hidden = true;
    renderSubmission(submission);
    if (['queued', 'auditing'].includes(submission.status)) startPolling(id);
  };

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    showError('');

    const data = Object.fromEntries(new FormData(form).entries());
    if (!String(data.description || '').trim() && !String(data.readme || '').trim()) {
      showError('Add a description or a README.');
      return;
    }

    setBusy(true);
    let response;
    try {
      response = await fetch('/api/submissions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(data),
      });
    } catch {
      setBusy(false);
      showError('Could not reach the store. Check your connection.');
      return;
    }
    setBusy(false);

    if (!response.ok) {
      let message = `The submission failed (${response.status}).`;
      try {
        const body = await response.json();
        if (body.error) message = body.error;
      } catch { /* no JSON */ }
      showError(message);
      return;
    }

    const { submission } = await response.json();
    form.hidden = true;
    history.replaceState(null, '', `/publish?id=${encodeURIComponent(submission.id)}`);
    renderSubmission(submission);
    startPolling(submission.id);
  });

  $('#submission-new').addEventListener('click', showForm);

  const init = async () => {
    const params = new URLSearchParams(location.search);
    const id = params.get('id');

    let response;
    try {
      response = await fetch('/api/auth/me', { headers: { Accept: 'application/json' } });
    } catch {
      loading.hidden = true;
      gate.hidden = false;
      showError('Could not reach the store.');
      return;
    }

    loading.hidden = true;
    if (response.status === 401) {
      gate.hidden = false;
      return;
    }
    if (!response.ok) {
      gate.hidden = false;
      showError('Could not check your session.');
      return;
    }

    app.hidden = false;
    const { user } = await response.json();
    let handle = '';
    try {
      const profRes = await fetch('/api/profile', { headers: { Accept: 'application/json' } });
      if (profRes.ok) {
        const profData = await profRes.json();
        handle = profData?.profile?.handle || '';
      }
    } catch { /* fallback to user.name */ }
    if (user) form.developer.value = handle || user.name || '';

    if (id) await loadSubmission(id);
  };

  init();
})();
