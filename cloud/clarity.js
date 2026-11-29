(() => {
  const landing = document.currentScript.dataset.claritySurface === 'landing';
  const project = 'zlfonmgojl';
  const key = 'bm-clarity-consent';
  const maxAge = 180 * 24 * 60 * 60 * 1000;
  let active = false;

  function preference() {
    try {
      const saved = JSON.parse(localStorage.getItem(key));
      return saved && saved.expires > Date.now() ? saved.choice : null;
    } catch {
      return null;
    }
  }

  function start(analyticsStorage) {
    if (active) return;
    active = true;
    // Mask page text, including account details and user-entered names.
    document.body.setAttribute('data-clarity-mask', 'true');
    window.clarity = window.clarity || function () {
      (window.clarity.q = window.clarity.q || []).push(arguments);
    };
    window.clarity('consentv2', { analytics_Storage: analyticsStorage, ad_Storage: 'denied' });
    const script = document.createElement('script');
    script.async = true;
    script.src = 'https://www.clarity.ms/tag/' + project;
    document.head.append(script);
  }

  function stop() {
    if (!active) return;
    window.clarity('consentv2', { analytics_Storage: 'denied', ad_Storage: 'denied' });
    for (const name of ['_clck', '_clsk']) {
      document.cookie = name + '=; Max-Age=0; Path=/; Secure; SameSite=Lax';
      document.cookie = name + '=; Max-Age=0; Path=/; Domain=' + location.hostname + '; Secure; SameSite=Lax';
    }
    location.reload();
  }

  function init() {
    // Account callbacks can contain credentials in the URL.
    const parameters = new URLSearchParams(location.search + '&' + location.hash.slice(1));
    const callback = ['access_token', 'refresh_token', 'token', 'token_hash', 'code', 'error', 'reset']
      .some(name => parameters.has(name));

    if (landing) {
      if (!callback) start('denied');
      return;
    }

    const panel = document.createElement('details');
    panel.className = 'bm-analytics-settings';
    panel.innerHTML = '<summary>Analytics settings</summary><div><p>Microsoft Clarity uses optional cookies, heatmaps and session recordings to help us improve Basketball Manager. You can turn it off here at any time. <a href="/privacy/">Privacy policy</a></p><div class="bm-analytics-actions"><button type="button" value="denied">Decline</button><button type="button" value="granted">I’m 18+ and allow analytics</button></div></div>';
    const stylesheet = document.createElement('style');
    stylesheet.textContent = '.bm-analytics-settings{position:fixed;bottom:max(.75rem,env(safe-area-inset-bottom));left:max(.75rem,env(safe-area-inset-left));z-index:10001;width:max-content;max-width:calc(100vw - 1.5rem);background:#151a21;color:#e9ecef;border:1px solid #586474;border-radius:8px;font:14px/1.45 system-ui,sans-serif}.bm-analytics-settings summary{padding:.45rem .65rem;cursor:pointer}.bm-analytics-settings>div{box-sizing:border-box;width:24rem;max-width:100%;padding:0 .65rem .65rem}.bm-analytics-settings p{margin:0 0 .6rem}.bm-analytics-settings a{color:#ffad66}.bm-analytics-actions{display:flex;flex-wrap:wrap;gap:.45rem}.bm-analytics-actions button{padding:.4rem .55rem;border:1px solid #788598;border-radius:4px;background:#252c36;color:#fff;font:inherit;cursor:pointer}';
    document.head.append(stylesheet);
    document.body.append(panel);
    panel.open = !preference();
    panel.querySelectorAll('button').forEach(button => {
      button.addEventListener('click', () => {
        const choice = button.value;
        try {
          localStorage.setItem(key, JSON.stringify({ choice, expires: Date.now() + maxAge }));
        } catch {
          // Leave analytics off when the choice cannot be saved.
          panel.open = false;
          return;
        }
        panel.open = false;
        panel.querySelector('summary').focus();
        if (choice === 'granted' && !callback) start('granted');
        if (choice === 'denied') stop();
      });
    });
    window.addEventListener('storage', event => {
      if ((event.key === key || event.key === null) && preference() !== 'granted') stop();
    });
    if (preference() === 'granted' && !callback) start('granted');
  }

  document.addEventListener('DOMContentLoaded', init, { once: true });
})();
