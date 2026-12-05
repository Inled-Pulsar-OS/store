/* Tema antes del primer pintado: evita el destello claro/oscuro. */
(() => {
  try {
    const saved = localStorage.getItem('pulsar-theme');
    const light = window.matchMedia('(prefers-color-scheme: light)').matches;
    document.documentElement.dataset.theme = saved || (light ? 'light' : 'dark');
  } catch {
    document.documentElement.dataset.theme = 'dark';
  }
})();
