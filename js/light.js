// Runs before the first paint, so the page never flashes in the wrong light or on the wrong screen.
(() => {
  let choice = 'auto';
  try { choice = JSON.parse(localStorage.getItem('clink:settings') || '{}').light || 'auto'; } catch { /* use the phone's setting */ }
  const dark = choice === 'auto' ? matchMedia('(prefers-color-scheme: dark)').matches : choice === 'night';
  const root = document.documentElement;
  root.dataset.light = dark ? 'night' : 'day';
  // A shared bill, or one that was open before the page was reloaded.
  const { step } = history.state || {};
  if (location.hash.length > 20 || (step && step !== 'home')) root.classList.add('opening');
})();
