(() => {
  const project = 'zlfonmgojl';

  function init() {
    // Account callbacks can contain credentials in the URL.
    const parameters = new URLSearchParams(location.search + '&' + location.hash.slice(1));
    const callback = ['access_token', 'refresh_token', 'token', 'token_hash', 'code', 'error', 'reset']
      .some(name => parameters.has(name));

    if (callback) return;

    // Mask page text, including account details and user-entered names.
    document.body.setAttribute('data-clarity-mask', 'true');
    window.clarity = window.clarity || function () {
      (window.clarity.q = window.clarity.q || []).push(arguments);
    };
    window.clarity('consentv2', { analytics_Storage: 'denied', ad_Storage: 'denied' });
    const script = document.createElement('script');
    script.async = true;
    script.src = 'https://www.clarity.ms/tag/' + project;
    document.head.append(script);
  }

  document.addEventListener('DOMContentLoaded', init, { once: true });
})();
