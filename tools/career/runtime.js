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

  const originalSave = save;
  save = function () {
    if (G && !G.demo) {
      if (revisionOf(G) !== version) throw Error('This career requires another game version.');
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
      if (!switchForCareer(game, id)) await originalSlotLoad(id);
    } catch (error) {
      slOpen({t: error.message, bad: true});
    }
  };

  const originalLoad = ACT.load;
  ACT.load = function () {
    const game = loadSave();
    if (!game || !switchForCareer(game, 'single')) originalLoad();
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
})();
