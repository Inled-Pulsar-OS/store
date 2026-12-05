/* Administration: accounts, package ownership and bans. Real D1 data. */
(() => {
  'use strict';

  const $ = (selector) => document.querySelector(selector);
  const loading = $('#admin-loading');
  const gate = $('#admin-gate');
  const panel = $('#admin-panel');
  const errorBox = $('#admin-error');

  const showError = (message) => { errorBox.textContent = message || ''; };
  const formatDate = (value) => {
    const date = new Date(Number(value));
    if (Number.isNaN(date.getTime())) return '—';
    return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  };

  const cell = (text, className = '') => {
    const element = document.createElement('span');
    if (className) element.className = className;
    element.textContent = text;
    return element;
  };

  const button = (label, role, handler) => {
    const element = document.createElement('button');
    element.type = 'button';
    element.className = `ghost ${role || ''}`.trim();
    element.textContent = label;
    element.addEventListener('click', handler);
    return element;
  };

  const act = async (payload) => {
    showError('');
    try {
      const response = await fetch('/api/admin/actions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || `Action failed (${response.status}).`);
    } catch (error) {
      showError(error.message || 'Could not apply the change.');
    }
    await load();
  };

  const renderStats = (data) => {
    const target = $('#admin-stats');
    target.textContent = '';
    const stats = [
      ['Accounts', data.users.length],
      ['Suspended', data.users.filter((user) => user.banned).length],
      ['Packages', data.packages.length],
      ['Removed', data.packages.filter((pkg) => pkg.banned).length],
    ];
    for (const [label, value] of stats) {
      const card = document.createElement('div');
      card.className = 'admin-stat';
      card.append(cell(label, 'admin-stat-label'), cell(String(value), 'admin-stat-value'));
      target.append(card);
    }
  };

  const renderUsers = (users) => {
    const target = $('#admin-users');
    target.textContent = '';
    for (const user of users) {
      const row = document.createElement('div');
      row.className = 'admin-row';

      const copy = document.createElement('div');
      copy.className = 'admin-row-copy';
      copy.append(
        cell(user.name || user.email || user.id, 'admin-row-title'),
        cell([user.handle ? `@${user.handle}` : '', user.email].filter(Boolean).join(' · '), 'admin-row-meta'),
      );
      if (user.banned) {
        copy.append(cell(`Suspended${user.ban_reason ? `: ${user.ban_reason}` : ''}`, 'admin-badge banned'));
      }

      const actions = document.createElement('div');
      actions.className = 'admin-row-actions';
      if (user.banned) {
        actions.append(button('Restore', '', () => act({ action: 'user.unban', user_id: user.id })));
      } else {
        actions.append(button('Suspend', 'danger', () => {
          const reason = window.prompt(`Why is ${user.email || user.id} suspended?`) ?? null;
          if (reason === null) return;
          act({ action: 'user.ban', user_id: user.id, reason });
        }));
      }

      row.append(copy, actions);
      target.append(row);
    }
    if (!users.length) target.append(cell('No accounts yet.', 'admin-row-meta'));
  };

  const renderPackages = (packages) => {
    const target = $('#admin-packages');
    target.textContent = '';
    for (const pkg of packages) {
      const row = document.createElement('div');
      row.className = 'admin-row';

      const copy = document.createElement('div');
      copy.className = 'admin-row-copy';
      copy.append(
        cell(pkg.name, 'admin-row-title'),
        cell(`${pkg.id}${pkg.listed ? '' : ' · not listed'}`, 'admin-row-meta'),
        cell(pkg.owner_handle ? `Owner: @${pkg.owner_handle}` : 'Owner: unassigned', 'admin-row-meta'),
      );
      if (pkg.banned) {
        copy.append(cell(`Removed${pkg.ban_reason ? `: ${pkg.ban_reason}` : ''}`, 'admin-badge banned'));
      }

      const actions = document.createElement('div');
      actions.className = 'admin-row-actions';
      actions.append(button('Assign', '', () => {
        const handle = window.prompt(`3pp handle that should own ${pkg.id} (empty to unassign):`, pkg.owner_handle);
        if (handle === null) return;
        act({ action: 'package.assign', id: pkg.id, handle: handle.trim() });
      }));
      if (pkg.banned) {
        actions.append(button('Restore', '', () => act({ action: 'package.unban', id: pkg.id })));
      } else {
        actions.append(button('Remove', 'danger', () => {
          const reason = window.prompt(`Why is ${pkg.id} removed from the store?`) ?? null;
          if (reason === null) return;
          act({ action: 'package.ban', id: pkg.id, reason });
        }));
      }

      row.append(copy, actions);
      target.append(row);
    }
    if (!packages.length) target.append(cell('No packages yet.', 'admin-row-meta'));
  };

  const renderSubmissions = (submissions) => {
    const target = $('#admin-submissions');
    target.textContent = '';
    for (const submission of submissions) {
      const row = document.createElement('div');
      row.className = 'admin-row';
      const copy = document.createElement('div');
      copy.className = 'admin-row-copy';
      copy.append(
        cell(`${submission.name} v${submission.version}`, 'admin-row-title'),
        cell([submission.slug, submission.kind, submission.user_label, formatDate(submission.created_at)]
          .filter(Boolean).join(' · '), 'admin-row-meta'),
      );
      row.append(copy, cell(submission.status, `status-pill ${submission.status}`));
      target.append(row);
    }
    if (!submissions.length) target.append(cell('No submissions yet.', 'admin-row-meta'));
  };

  const load = async () => {
    let response;
    try {
      response = await fetch('/api/admin/overview', { headers: { Accept: 'application/json' } });
    } catch {
      loading.hidden = true;
      showError('Could not reach the store.');
      return;
    }
    loading.hidden = true;
    if (response.status === 401) {
      gate.hidden = false;
      return;
    }
    if (response.status === 403) {
      gate.hidden = false;
      showError('Administrators only.');
      return;
    }
    if (!response.ok) {
      showError('Could not load the administration data.');
      return;
    }

    const data = await response.json();
    panel.hidden = false;
    gate.hidden = true;

    // El catálogo es estático: se une con la propiedad y los baneos de D1.
    const names = {};
    try {
      const catalog = await fetch('/index.json');
      if (catalog.ok) {
        const doc = await catalog.json();
        for (const pkg of doc.packages || []) names[pkg.id] = pkg.name || pkg.id;
      }
    } catch { /* sin catálogo: se listan solo los paquetes con registro */ }

    const records = new Map((data.packages || []).map((row) => [row.id, row]));
    const accounts = new Map((data.users || []).map((row) => [row.id, row]));
    const ids = new Set([...Object.keys(names), ...records.keys()]);
    data.packages = [...ids].sort().map((id) => {
      const record = records.get(id) || { id, owner_id: '', banned: false, ban_reason: '' };
      const owner = record.owner_id ? accounts.get(record.owner_id) : null;
      return {
        ...record,
        name: names[id] || id,
        listed: Boolean(names[id]),
        owner_handle: owner?.handle || '',
        owner_name: owner?.name || owner?.email || '',
      };
    });

    data.users = data.users || [];
    data.submissions = data.submissions || [];
    renderStats(data);
    renderUsers(data.users);
    renderPackages(data.packages);
    renderSubmissions(data.submissions);
  };

  load();
})();
