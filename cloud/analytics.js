(() => {
  if (!window.crypto?.randomUUID || navigator.globalPrivacyControl || navigator.doNotTrack === '1') return;

  // A fresh identifier for each page load. No account or save data is sent.
  const visitId = crypto.randomUUID();
  const projectToken = 'phc_rmDaPdjpm4njXfDLVebknzTgU56pSddZ7S6RpaBAFzQS';

  const capture = (event, properties = {}) => {
    fetch('https://eu.i.posthog.com/i/v0/e/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      keepalive: true,
      body: JSON.stringify({
        api_key: projectToken,
        event,
        distinct_id: visitId,
        properties: {
          ...properties,
          $process_person_profile: false,
          $geoip_disable: true
        }
      })
    }).catch(() => {});
  };

  // Error tracking (PostHog Error tracking): uncaught errors and failed promises are sent as $exception events.
  // Only the error type, message and code locations are sent; addresses lose their ?query and #hash parts,
  // so sign-in or checkout tokens never leave the page. At most 10 different errors per page load.
  const surface = document.currentScript.dataset.analyticsSurface;
  const clean = (s) => String(s || '').split(/[?#]/)[0];
  const frames = (stack) => String(stack || '').split('\n').map((line) => {
    const m = line.match(/^\s*at (?:(.*?) \()?(.*?):(\d+):(\d+)\)?\s*$/) || line.match(/^\s*(.*?)@(.*?):(\d+):(\d+)\s*$/);
    if (!m) return null;
    const file = clean(m[2]);
    return { platform: 'web:javascript', function: m[1] || '?', filename: file, abs_path: file,
      lineno: +m[3], colno: +m[4], in_app: file.startsWith(location.origin) };
  }).filter(Boolean).slice(0, 30).reverse();
  const seen = new Set();
  // fingerprint: errors with the same fingerprint become one issue in PostHog (without one, every file that
  // failed to load landed in the same issue, named after the first file)
  const report = (type, value, stack, mechanism, fingerprint) => {
    value = String(value || '').slice(0, 300);
    const key = type + value;
    if (seen.has(key) || seen.size >= 10) return;
    seen.add(key);
    const list = frames(stack);
    // errors thrown only inside browser extensions are not the game's
    if (list.length && !list.some((f) => f.in_app)) return;
    capture('$exception', {
      $exception_level: 'error',
      $exception_list: [{ type: type || 'Error', value, mechanism: { handled: false, synthetic: false, type: mechanism },
        stacktrace: { type: 'raw', frames: list } }],
      ...(fingerprint ? { $exception_fingerprint: fingerprint } : {}),
      surface, page: location.pathname
    });
  };
  // files that fail to load (blocked by an ad blocker, a bad connection, a missing file): one issue per script or
  // style file, and one per image folder so a few hundred club logos do not become a few hundred issues
  const KINDS = { SCRIPT: ['ScriptLoadError', 'script'], LINK: ['StyleLoadError', 'style file'], IMG: ['ImageLoadError', 'image'] };
  window.addEventListener('error', (event) => {
    const el = event.target;
    if (el && el !== window && el.tagName) {
      const [type, what] = KINDS[el.tagName] || ['ResourceLoadError', el.tagName.toLowerCase()];
      const url = clean(el.currentSrc || el.src || el.href);
      if (!url) return;
      const group = el.tagName === 'IMG' ? url.replace(/[^/]*$/, '') : url;
      report(type, `Could not load ${what} ${url}`, '', 'onerror', `${type} ${group}`);
      return;
    }
    const err = event.error;
    if (!err && !event.message) return;   // nothing to go on
    if (!err && /^Script error\.?$/.test(event.message || '')) return;   // cross-origin noise with no details
    report(err?.name || 'Error', err?.message || event.message,
      err?.stack || (event.filename ? `at ${event.filename}:${event.lineno}:${event.colno}` : ''), 'onerror');
  }, true);
  window.addEventListener('unhandledrejection', (event) => {
    const r = event.reason;
    report(r?.name || 'UnhandledRejection', r?.message || r, r?.stack, 'onunhandledrejection');
  });

  if (surface === 'landing') {
    capture('landing_page_viewed');
    const trackPlay = (event) => {
      const link = event.target.closest('a[data-play-placement]');
      if (link) capture('play_clicked', { placement: link.dataset.playPlacement });
    };
    document.addEventListener('click', trackPlay);
    document.addEventListener('auxclick', (event) => {
      if (event.button === 1) trackPlay(event);
    });
  } else {
    window.BM_ANALYTICS = capture;
    capture('game_opened');
  }
})();
