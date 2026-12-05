(() => {
  'use strict';
  const btn = document.getElementById('copy-docs-md');
  if (!btn) return;
  btn.addEventListener('click', async () => {
    btn.disabled = true;
    try {
      const res = await fetch('/SKILL.md');
      if (!res.ok) throw new Error('Could not fetch SKILL.md');
      const md = await res.text();
      await navigator.clipboard?.writeText(md);
      btn.textContent = 'Copied Markdown!';
      setTimeout(() => {
        btn.textContent = 'Copy as Markdown';
        btn.disabled = false;
      }, 1800);
    } catch {
      btn.textContent = 'Copy failed';
      setTimeout(() => {
        btn.textContent = 'Copy as Markdown';
        btn.disabled = false;
      }, 1800);
    }
  });
})();
