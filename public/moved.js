/* The store lives at 3pp.inled.es; keep the old domain as a signpost. */
(() => {
  if (location.hostname !== 'store-os.inled.es') return;
  const banner = document.getElementById('moved-banner');
  const link = document.getElementById('moved-link');
  if (!banner || !link) return;
  const target = `https://3pp.inled.es${location.pathname}${location.search}${location.hash}`;
  link.href = target;
  banner.hidden = false;
  document.body.classList.add('has-moved-banner');
})();
