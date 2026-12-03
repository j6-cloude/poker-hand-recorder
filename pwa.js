(() => {
  'use strict';

  if (window.isSecureContext && location.protocol !== 'file:' && 'serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(console.error);
  }

  const button = document.querySelector('[data-pwa-install]');
  if (!button) return;

  let promptEvent;
  function updateButton() {
    button.textContent = document.documentElement.lang.startsWith('en') ? 'Install' : '安装';
    button.hidden = !promptEvent;
  }

  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    promptEvent = event;
    updateButton();
  });

  button.addEventListener('click', async () => {
    const event = promptEvent;
    promptEvent = undefined;
    updateButton();
    if (event) await event.prompt().catch(console.error);
  });

  window.addEventListener('appinstalled', () => {
    promptEvent = undefined;
    updateButton();
  });

  new MutationObserver(updateButton).observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['lang'],
  });
  updateButton();
})();
