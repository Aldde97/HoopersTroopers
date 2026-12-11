// Loaded synchronously after the game's UI, before the player can choose a career.
(() => {
  const {version, legacy} = window.BM_RELEASE;
  const releasePath = id => '/play/releases/' + encodeURIComponent(id) + '/';
  const revisionOf = game => game.careerRelease ?? legacy;

  function switchForCareer(game, slot) {
    const revision = revisionOf(game);
    if (revision === version) return false;
    if (!/^[a-f0-9]{40}$/.test(revision)) throw Error('Unknown career version.');
    const url = new URL(releasePath(revision), location.origin);
    url.searchParams.set('resume', slot);
    location.assign(url);
    return true;
  }

  const originalNewGame = newGame;
  newGame = function (...args) {
    const result = originalNewGame.apply(this, args);
    G.careerRelease = version;
    return result;
  };

  // Automatic upgrade: a career saved by an older release is moved to the newest release when it is loaded.
  // A copy of the save is kept first; if the career cannot be loaded in the newest release, the copy is put back,
  // the career opens in its own release again, and it is not tried again until a newer release exists.
  let upgrading = null;
  let latestRequest = null;
  const latestVersion = () => latestRequest || (latestRequest = fetch('/play/release.json', {cache: 'no-store'})
    .then(response => response.ok ? response.json() : null).then(data => (data && data.version) || null).catch(() => null));
  const holdKey = slot => 'bm-upgrade-hold:' + slot;
  const held = (slot, latest) => { try { return localStorage.getItem(holdKey(slot)) === latest; } catch (error) { return false; } };
  const canUpgrade = slot => slot !== 'single' && typeof slotTxt === 'function' && typeof saveZ === 'function' && typeof indexedDB !== 'undefined';
  const backupStore = () => new Promise((resolve, reject) => {
    const owner = typeof accountStorageOwner !== 'undefined' && accountStorageOwner ? accountStorageOwner : 'local';
    const open = indexedDB.open('bm-upgrade-backup:' + owner, 1);
    open.onupgradeneeded = () => open.result.createObjectStore('saves');
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  });
  async function backup(slot, value) {
    const db = await backupStore();
    try {
      if (value === undefined) return await new Promise((resolve, reject) => {
        const request = db.transaction('saves').objectStore('saves').get(slot);
        request.onsuccess = () => resolve(request.result || null);
        request.onerror = () => reject(request.error);
      });
      await new Promise((resolve, reject) => {
        const tx = db.transaction('saves', 'readwrite');
        tx.objectStore('saves').put(value, slot);
        tx.oncomplete = resolve;
        tx.onerror = () => reject(tx.error);
      });
    } finally { db.close(); }
  }
  // true when the page is leaving for another release
  async function routeCareer(game, slot) {
    const revision = revisionOf(game);
    if (canUpgrade(slot)) {
      const latest = await latestVersion();
      // never move a career back to a release it has already left (for example after a rollback)
      const past = game.careerPast || (game.g && game.g.careerPast);
      const left = Array.isArray(past) ? past : [];
      if (latest && revision !== latest && !held(slot, latest) && !left.includes(latest)) {
        if (version !== latest) {
          const url = new URL(releasePath(latest), location.origin);
          url.searchParams.set('resume', slot);
          location.assign(url);
          return true;
        }
        const txt = await slotTxt(slot);
        if (!txt) throw Error('This save could not be read.');
        const meta = (typeof SVL !== 'undefined' && SVL.find(entry => entry.id === slot)) || {id: slot};
        await backup(slot, {txt, meta: JSON.parse(JSON.stringify(meta)), from: revision, to: latest, at: Date.now()});
        upgrading = {slot, from: revision};
        return false;
      }
    }
    return switchForCareer(game, slot);
  }
  async function finishLoad(slot, load) {
    if (!upgrading || upgrading.slot !== slot) return load();
    const {from} = upgrading;
    let failed = false;
    const onError = event => { if (/\/play\//.test(event.filename || '')) failed = true; };
    window.addEventListener('error', onError);
    const hadUiErr = typeof uiErr === 'function' ? uiErr : null;
    if (hadUiErr) uiErr = function () { failed = true; return hadUiErr.apply(this, arguments); };
    try { await load(); } catch (error) { console.error('Upgrade load failed', error); failed = true; }
    await new Promise(resolve => setTimeout(resolve, 1200));
    window.removeEventListener('error', onError);
    if (hadUiErr) uiErr = hadUiErr;
    upgrading = null;
    const refused = typeof UI !== 'undefined' && UI.modal && UI.modal.kind === 'saves' && UI.slMsg && UI.slMsg.bad;
    const loaded = !failed && !refused && G && !G.demo && G.teams && G.teams[G.user] && UI.view === 'main'
      && (typeof SLOT_ID === 'undefined' || SLOT_ID === slot);
    if (loaded) {
      G.careerPast = [...(Array.isArray(G.careerPast) ? G.careerPast : []).filter(id => id !== from), from].slice(-40);
      G.careerRelease = version;
      try { save(); } catch (error) { console.error(error); }
      return;
    }
    // put the old save back and open the career in its own release
    const copy = await backup(slot).catch(() => null);
    try { localStorage.setItem(holdKey(slot), version); } catch (error) {}
    if (copy && copy.txt) {
      try { G = null; await saveZ(copy.txt, slot, copy.meta); while (SAVE_BUSY) await new Promise(resolve => setTimeout(resolve, 20)); } catch (error) { console.error(error); }
    }
    if (/^[a-f0-9]{40}$/.test(from)) {
      const url = new URL(releasePath(from), location.origin);
      url.searchParams.set('resume', slot);
      location.assign(url);
    }
  }

  const originalSave = save;
  save = function () {
    if (G && !G.demo) {
      if (revisionOf(G) !== version) {
        if (!upgrading) throw Error('This career requires another game version.');
      }
      G.careerRelease = version;
    }
    return originalSave();
  };

  const originalSlotLoad = slDoLoad;
  slDoLoad = async function (id) {
    try {
      const game = JSON.parse(await slotTxt(id));
      if (revisionOf(game) !== version && G && !G.demo) {
        save();
        while (SAVE_BUSY) await new Promise(resolve => setTimeout(resolve, 20));
        if (SAVE_WARNED) throw Error('Save your current career before switching.');
      }
      if (!(await routeCareer(game, id))) await finishLoad(id, () => originalSlotLoad(id));
    } catch (error) {
      slOpen({t: error.message, bad: true});
    }
  };

  const originalLoad = ACT.load;
  ACT.load = async function () {
    const game = loadSave();
    if (!game) return originalLoad();
    const slot = typeof IDB_OK !== 'undefined' && IDB_OK && typeof SLOT_ID !== 'undefined' && SLOT_ID ? SLOT_ID : 'single';
    try {
      if (!(await routeCareer(game, slot))) await finishLoad(slot, () => originalLoad());
    } catch (error) {
      toast(error.message);
    }
  };

  const request = new URLSearchParams(location.search);
  const careerIntentKey = 'bm-newcareer';
  const originalStart = ACT.startgame;
  let starting = false;
  ACT.startgame = async function (club = UI.csSel, manager) {
    if (starting) return;
    const input = document.getElementById('mgrName');
    const mgr = (manager ?? input?.value ?? UI.mgr ?? '').trim();
    if (!mgr) {
      if (typeof mgrNeed === 'function') mgrNeed();
      else toast('Enter your manager name to start');
      return;
    }
    if (!(UI.cc || []).some(team => team.short === club)) {
      toast('Choose your club again to start your career.');
      return;
    }

    starting = true;
    try {
      const response = await fetch('/play/release.json', {cache: 'no-store'});
      if (!response.ok) throw Error('Release lookup failed.');
      const latest = (await response.json()).version;
      if (latest !== version) {
        sessionStorage.setItem(careerIntentKey, JSON.stringify({club, mgr, t: Date.now()}));
        location.assign('/play/?new=1');
        return;
      }

      // Older UI releases still read the selected club and name from the screen.
      UI.csSel = club;
      UI.mgr = mgr;
      const currentInput = document.getElementById('mgrName');
      if (currentInput) currentInput.value = mgr;
      originalStart.call(this, club);
    } catch (error) {
      console.error('Could not start career', error);
      toast('Could not start your career. Please try again.');
    } finally {
      starting = false;
    }
  };

  if (request.has('new')) {
    window.BM_RESUME_NEW_CAREER = () => {
      delete window.BM_RESUME_NEW_CAREER;
      let intent;
      try {
        intent = JSON.parse(sessionStorage.getItem(careerIntentKey));
        sessionStorage.removeItem(careerIntentKey);
      } catch (error) {
        console.error('Could not restore career selection', error);
      }
      if (UI.view !== 'start') return;
      if (!intent || typeof intent.club !== 'string' || typeof intent.mgr !== 'string' ||
          !Number.isFinite(intent.t) || Date.now() - intent.t > 600000) {
        toast('Choose your club again to start your career.');
        return;
      }
      if (typeof csData === 'function') csData();
      return ACT.startgame(intent.club, intent.mgr);
    };
  }

  if (request.has('resume') || request.has('new')) SAVE_READY.then(async () => {
    history.replaceState(null, '', location.pathname + location.hash);
    splashHide();
    if (request.has('new')) {
      if (!window.BM_CLOUD) await window.BM_RESUME_NEW_CAREER?.();
      return;
    }
    const slot = request.get('resume');
    if (slot === 'single' && !IDB_OK) ACT.load();
    else await slDoLoad(slot === 'single' ? SLOT_ID : slot);
  });
  // Older game versions also print "Test mode ... unlocks for free" under the button when payments did not load,
  // and the old trust line about card details; both get today's text.
  if (typeof paywallHTML === 'function') {
    const originalPaywall = paywallHTML;
    paywallHTML = function (...args) {
      const local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
      return originalPaywall.apply(this, args).replace('Your card details go to Stripe, never to us.', 'Secure, encrypted payment with Stripe.').replace('Test mode: payment is not connected yet, the button unlocks for free',
        local ? 'Test mode on this computer: the button unlocks for free'
              : 'Payments could not load. Check your connection or ad blocker, then reload the page.');
    };
  }
  // Paywall guard for every game version: when the payment script cannot load (ad blocker, offline, CDN down),
  // older paywalls unlocked the full game for free. Unlock now asks for a reload instead; test mode stays on this computer.
  if (typeof ACT === 'object' && typeof ACT.pwbuy === 'function') {
    const originalBuy = ACT.pwbuy;
    ACT.pwbuy = function (...args) {
      const local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
      if (!local && !(window.BM_PAY && window.BM_PAY.buy)) {
        toast('Payments could not load. Check your connection or ad blocker, then reload the page.');
        return;
      }
      return originalBuy.apply(this, args);
    };
  }
})();
