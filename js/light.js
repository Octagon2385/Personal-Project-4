// Runs before the first paint, so the page never flashes in the wrong light or on the wrong screen.
(() => {
  let choice = 'auto';
  try { choice = JSON.parse(localStorage.getItem('clink:settings') || '{}').light || 'auto'; } catch { /* use the phone's setting */ }
  const dark = choice === 'auto' ? matchMedia('(prefers-color-scheme: dark)').matches : choice === 'night';
  const root = document.documentElement;
  root.dataset.light = dark ? 'night' : 'day';
  // A shared bill, or one that was open before the page was reloaded.
  const { step } = history.state || {};
  const link = location.hash.length > 20;
  if (link || (step && step !== 'home')) {
    root.classList.add('opening');
    // Which outline to show while the app downloads: the receipt, or everyone's slips.
    root.dataset.opening = !link && (step === 'check' || step === 'pour') ? 'paper' : 'slips';
  }
})();
