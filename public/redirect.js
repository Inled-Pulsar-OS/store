(() => {
  const s = document.currentScript || document.querySelector('script[data-to]');
  const to = s && s.getAttribute('data-to');
  if (to) location.replace(to + location.search + location.hash);
})();
