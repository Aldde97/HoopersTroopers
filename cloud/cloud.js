/* Basketball Manager · accounts and cloud saves (web version only).
   Loaded after the game by the deployed site, with window.BM_CLOUD = {url, anon} (Supabase project URL and public anon key) and
   the supabase-js client. Without both it does nothing and the game plays as before.
   - Gate: a sign-in screen covers the game until the player is signed in and has accepted the terms (16+).
   - Sign-in: email and password (sign up, sign in, forgot password by email link) or Google.
   - Cloud saves: every career slot is uploaded as its gzip file (at most every 3 minutes while playing, and when the tab is hidden);
     after signing in, careers that are newer in the cloud are downloaded into this browser.
   - Bot check: with C.turnstile (a Cloudflare Turnstile site key) sign-up, sign-in, reset and resend send a captchaToken;
     Supabase checks it once CAPTCHA protection is switched on there. Without the key nothing changes.
   - Settings > Account: email, last cloud save, Save to cloud now, Sign out, Delete account (files, rows and the account). */
(function(){
  const C=window.BM_CLOUD||{};if(!C.url||!C.anon||!window.supabase||!window.supabase.createClient)return;
  // v503: supabase-js waits for the browser's login lock with no time limit. When another tab held it (on iPhone a frozen background
  // tab, or the page left for Stripe), the game stayed on "Loading…" for good. Same lock, but after 4 s the login check goes on without it
  // (and later checks do not wait again while it stays taken).
  // The library's "skip if busy" calls (wait 0) and its own time limits behave exactly as before.
  let lockStuck=false;
  const bmLock=async(name,wait,fn)=>{const L=globalThis.navigator&&navigator.locks;if(!L||!L.request)return await fn();
    if(wait===0)return await L.request(name,{mode:'exclusive',ifAvailable:true},async l=>{if(!l){const e=new Error('Auth lock busy');e.isAcquireTimeout=true;throw e;}return await fn();});
    if(wait<0&&lockStuck)return await L.request(name,{mode:'exclusive',ifAvailable:true},async l=>{if(l)lockStuck=false;return await fn();});   // stuck before: no second wait
    const ac=new AbortController();let got=false;const tm=setTimeout(()=>{if(!got)ac.abort();},wait>0?wait:4000);
    try{return await L.request(name,{mode:'exclusive',signal:ac.signal},async()=>{got=true;clearTimeout(tm);return await fn();});}
    catch(e){if(got||!e||e.name!=='AbortError')throw e;if(wait>0){const x=new Error('Auth lock timed out');x.isAcquireTimeout=true;throw x;}
      lockStuck=true;console.warn('login lock busy (another tab?), going on without it');return await fn();}};
  const sb=window.supabase.createClient(C.url,C.anon,{auth:{flowType:'pkce',persistSession:true,autoRefreshToken:true,detectSessionInUrl:true,lock:bmLock}});
  const S={user:null,busy:false,sent:null,err:'',up:{},last:0,lastOk:null,dirty:{},consentNeeded:false};
  window.BM_CLOUD_STATE=S;
  const esc=s=>String(s==null?'':s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  // ---------- bot check (Cloudflare Turnstile) ----------
  const TS=C.turnstile||'';let tsReady=null,tsId=null,tsDead=false;
  function tsLoad(){if(!TS)return Promise.resolve(false);if(tsReady)return tsReady;
    tsReady=new Promise(res=>{const sc=document.createElement('script');sc.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';sc.async=true;
      const t=setTimeout(()=>{tsDead=true;res(false);syncBtns();},10000);
      sc.onload=()=>{clearTimeout(t);res(!!window.turnstile);};sc.onerror=()=>{clearTimeout(t);tsDead=true;res(false);syncBtns();};document.head.appendChild(sc);});
    return tsReady;}
  const capNeeded=()=>!!TS&&!tsDead&&(['in','up','fg'].includes(S.view)||(S.view==='mail'&&!!S.resend));
  async function capMount(){S.cap=null;syncBtns();if(!TS)return;const ok=await tsLoad();const box=gate&&gate.querySelector('#bmCap');if(!ok||!box||!window.turnstile)return;
    try{if(tsId!=null)window.turnstile.remove(tsId);}catch(e){}
    tsId=window.turnstile.render(box,{sitekey:TS,theme:'dark',appearance:'interaction-only',action:S.view,
      callback:t=>{S.cap=t;syncBtns();},'expired-callback':()=>{S.cap=null;syncBtns();},'error-callback':()=>{S.cap=null;syncBtns();const h=gate&&gate.querySelector('#bmCapH');if(h){h.textContent='The bot check could not confirm this browser. Reload the page, or try another browser or network.';h.classList.add('bad');}return true;}});
    const h=gate&&gate.querySelector('#bmCapH');if(h){h.classList.remove('bad');setTimeout(()=>{if(h.isConnected&&!S.cap&&!h.classList.contains('bad'))h.textContent='Still checking… this can take a few seconds on slow connections.';},8000);}}
  const capBox=()=>TS?'<div class="bcap" id="bmCap"></div><div class="bhint" id="bmCapH">Checking that you are not a bot…</div>':'';
  const capOpt=()=>S.cap?{captchaToken:S.cap}:{};
  const capErr=e=>/captcha/i.test((e&&(e.message||e.code))||'');
  const css=`#bmAuth{position:fixed;inset:0;z-index:9999;background:#0c0e13;color:#e9ecef;display:flex;align-items:center;justify-content:center;padding:max(16px,env(safe-area-inset-top)) max(16px,env(safe-area-inset-right)) max(16px,env(safe-area-inset-bottom)) max(16px,env(safe-area-inset-left));overflow:auto;font:15px/1.5 "Barlow",system-ui,sans-serif}
#bmAuth .ba{width:100%;max-width:420px;display:grid;gap:16px}
#bmAuth .bt{font:800 13px/1 "Barlow Condensed",sans-serif;letter-spacing:.18em;color:#ff6b00;text-transform:uppercase}
#bmAuth h1{margin:0;font:800 44px/0.95 "Barlow Condensed","Arial Narrow",sans-serif;text-transform:uppercase;letter-spacing:.01em}
#bmAuth p{margin:0;color:#aab2bd}#bmAuth a{color:#ff8a1f}
#bmAuth input[type=email]{width:100%;box-sizing:border-box;height:50px;border-radius:8px;border:1px solid #2c333d;background:#151a21;color:#fff;font:16px system-ui,sans-serif;padding:0 14px}
#bmAuth input[type=email]:focus{outline:2px solid #ff6b00;border-color:transparent}
#bmAuth .bc{display:flex;gap:10px;align-items:flex-start;font-size:13.5px;color:#c4cbd4;cursor:pointer}#bmAuth .bc input{width:20px;height:20px;margin:1px 0 0;accent-color:#ff6b00;flex:none}
#bmAuth button{height:52px;border-radius:8px;border:0;font:800 17px "Barlow Condensed",sans-serif;letter-spacing:.08em;text-transform:uppercase;cursor:pointer;display:flex;align-items:center;justify-content:center;gap:10px}
#bmAuth .bp{background:#ff6b00;color:#fff}#bmAuth .bp:disabled{opacity:.45;cursor:default}
#bmAuth .bg{background:#fff;color:#14171c}#bmAuth .bg:disabled{opacity:.45;cursor:default}#bmAuth .bl{background:none;color:#aab2bd;height:auto;font:500 14px system-ui,sans-serif;text-transform:none;letter-spacing:0;text-decoration:underline}
#bmAuth .bgw{position:relative;display:flex;justify-content:center;min-height:44px;transition:opacity .15s}#bmAuth .bgw.off{opacity:.45}#bmAuth .bgw.off:after{content:"";position:absolute;inset:0;cursor:default}#bmAuth .bgh{margin:-4px 0 0;text-align:center;font-size:13px;color:#9aa3af}#bmAuth .bgh[hidden]{display:none}
#bmAuth .bor{display:flex;align-items:center;gap:12px;color:#6b7380;font-size:12px;text-transform:uppercase;letter-spacing:.12em}#bmAuth .bor:before,#bmAuth .bor:after{content:"";flex:1;height:1px;background:#2c333d}
#bmAuth .be{color:#ff6b6b;font-size:14px}#bmAuth .bcap:empty{display:none}#bmAuth .bcap{display:flex;justify-content:center}#bmAuth #bmCapH[hidden]{display:none}#bmAuth #bmCapH.bad{color:#ff6b6b}#bmAuth .bk{padding:14px 16px;border-radius:8px;background:#151a21;border:1px solid #2c333d}
#bmAuth .bpw{position:relative}#bmAuth .bpw input{width:100%;box-sizing:border-box;height:50px;border-radius:8px;border:1px solid #2c333d;background:#151a21;color:#fff;font:16px system-ui,sans-serif;padding:0 70px 0 14px}#bmAuth .bpw input:focus{outline:2px solid #ff6b00;border-color:transparent}
#bmAuth .bey{position:absolute;right:6px;top:7px;height:36px;padding:0 12px;background:none;color:#aab2bd;font:600 13px system-ui,sans-serif;text-transform:none;letter-spacing:0}
#bmAuth .bhint{font-size:12.5px;color:#8a939e;margin-top:-8px}#bmAuth .bhint.ok{color:#5fd38d}#bmAuth .br{justify-self:end;margin-top:-8px}#bmAuth .bsw{text-align:center;font-size:14px}#bmAuth .bsw .bl{display:inline;font-size:14px;color:#ff8a1f}
#bmAuth .bf{font-size:12.5px;color:#6b7380;display:flex;gap:14px;flex-wrap:wrap}.bf .bmdc{display:inline-flex!important;flex-direction:row!important;align-items:center;gap:5px}.bf .bmdc svg{width:15px;height:15px;fill:currentColor;flex:none}
.bmacc{display:grid;gap:6px;padding:14px 22px;border-top:1px solid var(--line,#e1e4e8)}.bmacc b{font-size:14px}.bmacc small{color:var(--mut,#6b7380);font-size:12.5px}.bmacc .btns{flex-wrap:wrap}`;
  const st=document.createElement('style');st.textContent=css;document.head.appendChild(st);
  const G_ICON='<svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C36.9 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>';
  // Google: with C.googleClient the sign-in runs on this site (Google Identity Services button + signInWithIdToken),
  // so Google's window names basketball-manager.live instead of the Supabase project domain. Without it, or when Google's
  // script does not load, the redirect button (signInWithOAuth) is used.
  const GCID=C.googleClient||'';let gisReady=null,gisDead=false,gNonce='';
  const gOld=up=>'<button type="button" class="bg"'+(up?' id="bmGoogle" disabled':'')+' data-a="google">'+G_ICON+'Continue with Google</button>';
  const gBtn=up=>!C.google?'':'<div class="bor">or</div>'+(GCID&&!gisDead?'<div class="bgw" id="bmGW"><div id="bmGBtn"></div></div>':gOld(up))+(up?'<p class="bgh" id="bmGHint">Tick the box above to sign up with Google.</p>':'');
  function gisLoad(){if(!gisReady)gisReady=new Promise(res=>{const sc=document.createElement('script');sc.src='https://accounts.google.com/gsi/client';sc.async=true;
      const t=setTimeout(()=>{gisDead=true;res(false);},12000);sc.onload=()=>{clearTimeout(t);let n=0;const w=()=>{if(window.google&&window.google.accounts&&window.google.accounts.id)res(true);else if(++n>200){gisDead=true;res(false);}else setTimeout(w,100);};w();};
      sc.onerror=()=>{clearTimeout(t);gisDead=true;res(false);};document.head.appendChild(sc);});return gisReady;}
  const hex=b=>[...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('');
  async function gisMount(){const box=gate&&gate.querySelector('#bmGBtn');if(!box)return;const v=S.view,ok=await gisLoad();
    if(gate&&gate.querySelector('#bmGBtn')!==box)return;
    if(!ok){const w=gate&&gate.querySelector('#bmGW');if(w)w.outerHTML=gOld(v==='up');syncBtns();return;}
    if(!(window.crypto&&crypto.subtle)){const w=gate&&gate.querySelector('#bmGW');if(w)w.outerHTML=gOld(v==='up');syncBtns();return;}
    gNonce=hex(crypto.getRandomValues(new Uint8Array(16)));const hashed=hex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(gNonce)));
    window.google.accounts.id.initialize({client_id:GCID,nonce:hashed,callback:gisDone,ux_mode:'popup',auto_select:false,itp_support:true,context:v==='up'?'signup':'signin'});
    window.google.accounts.id.renderButton(box,{type:'standard',theme:'filled_black',size:'large',shape:'rectangular',text:v==='up'?'signup_with':'continue_with',logo_alignment:'center',locale:'en',width:Math.min(400,Math.max(240,box.parentNode.clientWidth||360))});
    syncBtns();}
  async function gisDone(r){if(!r||!r.credential)return;const v=S.view;if(v==='up'&&!(gate&&(gate.querySelector('#bmOk')||{}).checked))return;
    S.busy=true;S.err='';syncBtns();try{if(v==='up')localStorage.setItem('bm-consent-pending','1');}catch(e){}
    const {error}=await sb.auth.signInWithIdToken({provider:'google',token:r.credential,nonce:gNonce});S.busy=false;
    if(error){try{localStorage.removeItem('bm-consent-pending');}catch(e){}S.err='Google sign-in did not work. Try again.';v==='up'?viewSignUp():viewSignIn();}}
  let gate=null;
  function show(html){if(!gate){gate=document.createElement('div');gate.id='bmAuth';gate.setAttribute('role','dialog');gate.setAttribute('aria-modal','true');gate.setAttribute('aria-label','Sign in');document.body.appendChild(gate);gate.addEventListener('click',onClick);gate.addEventListener('submit',e=>{e.preventDefault();submit(e.target.dataset.f);});gate.addEventListener('change',syncBtns);}gate.innerHTML=html;syncBtns();if(gate.querySelector('#bmCap'))capMount();if(gate.querySelector('#bmGBtn'))gisMount();}
  function hide(){if(gate){gate.remove();gate=null;}}
  const legal=`<div class="bf"><a href="/terms/" target="_blank" rel="noopener">Terms</a><a href="/privacy/" target="_blank" rel="noopener">Privacy</a><a href="/legal/" target="_blank" rel="noopener">Legal notice</a><a class="bmdc" href="https://discord.gg/G3gCv2wwZ5" target="_blank" rel="noopener"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.317 4.37a19.79 19.79 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.865-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.74 19.74 0 0 0 3.677 4.37a.07.07 0 0 0-.032.028C.533 9.046-.319 13.58.099 18.058a.082.082 0 0 0 .031.056 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.873-1.295 1.226-1.994a.076.076 0 0 0-.042-.106 13.1 13.1 0 0 1-1.872-.892.077.077 0 0 1-.008-.128c.126-.094.252-.192.372-.291a.074.074 0 0 1 .078-.01c3.928 1.793 8.18 1.793 12.061 0a.074.074 0 0 1 .079.009c.12.099.246.198.373.292a.077.077 0 0 1-.007.128 12.3 12.3 0 0 1-1.873.891.077.077 0 0 0-.041.107c.36.698.772 1.363 1.225 1.993a.076.076 0 0 0 .084.029 19.84 19.84 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.03zM8.02 15.331c-1.183 0-2.157-1.086-2.157-2.42 0-1.332.956-2.418 2.157-2.418 1.21 0 2.176 1.095 2.157 2.419 0 1.333-.956 2.419-2.157 2.419zm7.975 0c-1.183 0-2.157-1.086-2.157-2.42 0-1.332.955-2.418 2.157-2.418 1.21 0 2.176 1.095 2.157 2.419 0 1.333-.946 2.419-2.157 2.419z"/></svg>Discord</a></div>`;
  const consentBox=`<label class="bc"><input type="checkbox" id="bmOk"><span>I am 16 or older and accept the <a href="/terms/" target="_blank" rel="noopener">terms</a> and the <a href="/privacy/" target="_blank" rel="noopener">privacy policy</a>.</span></label>`;
  const pwField=(id,ph,ac)=>`<div class="bpw"><input type="password" id="${id}" placeholder="${ph}" autocomplete="${ac}" aria-label="${ph}" minlength="8"><button type="button" class="bey" data-a="eye" aria-label="Show password">Show</button></div>`;
  const emField=()=>`<input type="email" id="bmEmail" placeholder="Email address" autocomplete="email" inputmode="email" aria-label="Email address" value="${esc(S.email||'')}">`;
  const errBox=()=>S.err?`<div class="be" role="alert">${esc(S.err)}</div>`:'';
  const okBox=()=>S.ok?`<div class="bk">${esc(S.ok)}</div>`:'';
  const brand='<div class="bt">Basketball Manager</div>';
  const SEEN='bm-has-account';
  const seen=()=>{try{return localStorage.getItem(SEEN)==='1';}catch(e){return false;}};
  const markSeen=()=>{try{localStorage.setItem(SEEN,'1');}catch(e){}};
  function viewEntry(){if(seen())viewSignIn();else viewSignUp();}   // first screen when nobody is signed in
  function viewSignIn(){S.view='in';show(`<form class="ba" novalidate data-f="in">${brand}<h1>Sign in</h1><p>Your account keeps your careers safe in the cloud, so you can continue on any device.</p>
    ${okBox()}${emField()}${pwField('bmPw','Password','current-password')}<button type="button" class="bl br" data-a="forgot">Forgot password?</button>${capBox()}${errBox()}
    <button type="submit" class="bp" id="bmGo" disabled>${S.busy?'Signing in…':'Sign in'}</button>
    ${gBtn(false)}
    <p class="bsw">New here? <button type="button" class="bl" data-a="toup">Create an account</button></p>${legal}</form>`);}
  function viewSignUp(){S.view='up';show(`<form class="ba" novalidate data-f="up">${brand}<h1>Create account</h1><p>Free. Your careers are saved in the cloud and follow you to every device.</p>
    ${emField()}${pwField('bmPw','Password (at least 8 characters)','new-password')}<div class="bhint" id="bmHint">At least 8 characters</div>${consentBox}${capBox()}${errBox()}
    <button type="submit" class="bp" id="bmGo" disabled>${S.busy?'Creating account…':'Create account'}</button>
    ${gBtn(true)}
    <p class="bsw">Already have an account? <button type="button" class="bl" data-a="toin">Sign in</button></p>${legal}</form>`);}
  function viewForgot(){S.view='fg';show(`<form class="ba" novalidate data-f="fg">${brand}<h1>Reset password</h1><p>Enter your email address and we send you a link to set a new password.</p>
    ${emField()}${capBox()}${errBox()}<button type="submit" class="bp" id="bmGo" disabled>${S.busy?'Sending…':'Send reset link'}</button><button type="button" class="bl" data-a="toin">Back to sign in</button>${legal}</form>`);}
  function viewMail(h,t){S.view='mail';show(`<div class="ba">${brand}<h1>${esc(h)}</h1><div class="bk">${t}</div><p>Nothing there? Look in your spam folder.</p>${S.resend?capBox():''}${errBox()}
    ${S.resend?'<button type="button" class="bl" data-a="resend">Send the email again</button>':''}<button type="button" class="bl" data-a="toin">Back to sign in</button>${legal}</div>`);}
  function viewNewPw(){S.view='np';show(`<form class="ba" novalidate data-f="np">${brand}<h1>New password</h1><p>${S.user?`For <b>${esc(S.user.email||'')}</b>.`:''} Choose a new password with at least 8 characters.</p>
    ${pwField('bmPw','New password','new-password')}<div class="bhint" id="bmHint">At least 8 characters</div>${errBox()}<button type="submit" class="bp" id="bmGo" disabled>${S.busy?'Saving…':'Save password'}</button>
    ${S.pwFromGame?'<button type="button" class="bl" data-a="cancelpw">Cancel</button>':''}</form>`);}
  function viewConsent(){S.view='cs';show(`<div class="ba">${brand}<h1>One more step</h1><p>Signed in as <b>${esc(S.user&&S.user.email)}</b>.</p>${consentBox}${errBox()}
    <button type="button" class="bp" id="bmAgree" data-a="agree" disabled>Start playing</button><button type="button" class="bl" data-a="signout">Sign out</button>${legal}</div>`);}
  function viewLoading(t){show(`<div class="ba">${brand}<h1>${esc(t)}</h1></div>`);}
  const val=id=>{const e=gate&&gate.querySelector('#'+id);return e?e.value:'';};
  const emailOk=()=>/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val('bmEmail').trim());
  function syncBtns(){if(!gate)return;const ok=!!(gate.querySelector('#bmOk')||{}).checked,pw=val('bmPw'),v=S.view,go=gate.querySelector('#bmGo');
    const h=gate.querySelector('#bmHint');if(h){h.textContent=pw.length>=8?'✓ Long enough':`At least 8 characters${pw.length?` (${8-pw.length} more)`:''}`;h.classList.toggle('ok',pw.length>=8);}
    if(go)go.disabled=S.busy||(v==='in'?!(emailOk()&&pw.length>0):v==='up'?!(emailOk()&&pw.length>=8&&ok):v==='fg'?!emailOk():v==='np'?pw.length<8:true);
    const need=capNeeded()&&!S.cap,ch=gate.querySelector('#bmCapH');if(ch)ch.hidden=!need;
    if(go&&need&&v!=='np')go.disabled=true;const rs=gate.querySelector('[data-a="resend"]');if(rs)rs.disabled=need;
    const g=gate.querySelector('#bmGoogle');if(g)g.disabled=S.busy||(v==='up'&&!ok);const gw=gate.querySelector('#bmGW');if(gw)gw.classList.toggle('off',S.busy||(v==='up'&&!ok));const gh=gate.querySelector('#bmGHint');if(gh)gh.hidden=ok;const a=gate.querySelector('#bmAgree');if(a)a.disabled=!ok||S.busy;}
  document.addEventListener('input',e=>{if(e.target&&e.target.id==='bmEmail')S.email=e.target.value;if(gate&&gate.contains(e.target))syncBtns();});
  function onClick(e){const b=e.target.closest('[data-a]');if(!b)return;const a=b.dataset.a;
    if(a==='eye'){const i=b.previousElementSibling;i.type=i.type==='password'?'text':'password';b.textContent=i.type==='password'?'Show':'Hide';b.setAttribute('aria-label',i.type==='password'?'Show password':'Hide password');return;}
    S.err='';S.ok='';
    if(a==='google')google();else if(a==='toup')viewSignUp();else if(a==='toin'){S.resend=null;viewSignIn();}else if(a==='forgot')viewForgot();
    else if(a==='resend')resend();else if(a==='agree')agree();else if(a==='signout')signOut();else if(a==='cancelpw'){S.pwFromGame=false;hide();}else if(a==='reload')location.reload();}
  const back=()=>location.origin+location.pathname;
  async function submit(f){if(S.busy)return;S.err='';S.ok='';const em=val('bmEmail').trim(),pw=val('bmPw');
    const busy=on=>{S.busy=on;const g=gate&&gate.querySelector('#bmGo');if(g){g.disabled=on;if(on)g.textContent={in:'Signing in…',up:'Creating account…',fg:'Sending…',np:'Saving…'}[f];}};
    busy(true);
    if(f==='in'){const {data,error}=await sb.auth.signInWithPassword({email:em,password:pw,options:capOpt()});S.busy=false;
      if(error){const c=error.code||'',m=(error.message||'').toLowerCase();
        if(c==='email_not_confirmed'||m.includes('not confirmed')){S.resend={type:'signup',email:em};S.err='';viewMail('Confirm your email',`Your account is not confirmed yet. Open the link we sent to <b>${esc(em)}</b>.`);return;}
        S.err=capErr(error)?'The bot check failed. Wait a moment and try again.':c==='invalid_credentials'||m.includes('invalid login')?'Wrong email or password.':error.status===429?'Too many attempts. Wait a minute and try again.':'Sign-in failed. Try again.';viewSignIn();return;}
      return;}
    if(f==='up'){const {data,error}=await sb.auth.signUp({email:em,password:pw,options:Object.assign({emailRedirectTo:back(),data:{consent_at:new Date().toISOString(),age16:true}},capOpt())});S.busy=false;
      if(error){const c=error.code||'',m=(error.message||'').toLowerCase();S.err=capErr(error)?'The bot check failed. Wait a moment and try again.':c==='weak_password'||m.includes('weak')?'This password is too easy to guess. Choose a longer or less common one.':c==='user_already_exists'||m.includes('already registered')?'An account with this email already exists. Sign in instead.':error.status===429?'Too many attempts. Wait a minute and try again.':'The account could not be created. Try again.';viewSignUp();return;}
      if(data&&data.user&&Array.isArray(data.user.identities)&&data.user.identities.length===0){S.err='An account with this email already exists. Sign in instead.';viewSignIn();return;}
      markSeen();if(data&&data.session)return;   // email confirmation is off: signed in right away (onAuthStateChange takes over)
      S.resend={type:'signup',email:em};viewMail('Confirm your email',`We sent a link to <b>${esc(em)}</b>. Open it to activate your account; then you are signed in.`);return;}
    if(f==='fg'){const {error}=await sb.auth.resetPasswordForEmail(em,Object.assign({redirectTo:back()+'?reset=1'},capOpt()));S.busy=false;
      if(error&&error.status===429){S.err='Too many requests. Wait a minute and try again.';viewForgot();return;}
      S.resend=null;viewMail('Check your inbox',`If an account exists for <b>${esc(em)}</b>, we sent a link to set a new password. The link works once and expires after an hour.`);return;}
    if(f==='np'){const {data,error}=await sb.auth.updateUser({password:pw});S.busy=false;
      if(error){const m=(error.message||'').toLowerCase();S.err=error.code==='reauthentication_needed'||m.includes('reauthenticat')?'For your security, a password can only be changed within 24 hours of signing in. Sign out, sign back in, then change it (or use Forgot password).':S.err=error.code==='same_password'||m.includes('different')?'Choose a password you have not used before.':error.code==='weak_password'||m.includes('weak')?'This password is too easy to guess.':'The password could not be saved. Try again.';viewNewPw();return;}
      S.recovery=false;const fromGame=S.pwFromGame;S.pwFromGame=false;if(data&&data.user)S.user=data.user;if(fromGame){hide();if(typeof toast==='function')toast('Password changed.');return;}S.ok='';enter();}}
  async function resend(){const R=S.resend;if(!R)return;const {error}=await sb.auth.resend({type:R.type,email:R.email,options:Object.assign({emailRedirectTo:back()},capOpt())});if(gate&&gate.querySelector('#bmCap'))capMount();S.err=error?(error.status===429?'Wait a minute before asking again.':'The email could not be sent.'):'';
    if(!error&&gate){const k=gate.querySelector('.bk');if(k)k.insertAdjacentHTML('beforeend','<br><b>Sent again.</b>');}else viewMail('Confirm your email',`We sent a link to <b>${esc(R.email)}</b>.`);}
  async function google(){S.busy=true;S.err='';try{if(S.view==='up')localStorage.setItem('bm-consent-pending','1');}catch(e){}
    const {error}=await sb.auth.signInWithOAuth({provider:'google',options:{redirectTo:back()}});if(error){S.busy=false;S.err='Google sign-in is not available right now.';S.view==='up'?viewSignUp():viewSignIn();}}
  async function agree(){S.busy=true;syncBtns();const {data,error}=await sb.auth.updateUser({data:{consent_at:new Date().toISOString(),age16:true}});S.busy=false;
    if(error){S.err='That did not work. Try again.';viewConsent();return;}S.user=data.user;enter();}
  // A document may bind to exactly one authenticated account. Switching identities
  // drops all in-memory game state by navigating before the next account can play.
  let boundUser = null;
  let switching = false;
  function identityChanged(user) {
    if (!boundUser || boundUser === user?.id) return false;
    switching = true;
    S.user = null;
    S.dirty = {};
    viewLoading('Switching account…');
    location.reload();
    return true;
  }
  async function wipeLocal(){try{if(typeof SAVE_READY!=='undefined')await SAVE_READY;}catch(e){}
    try{if(typeof IDB_OK!=='undefined'&&IDB_OK)await idbTx(['meta','data'],'readwrite',(m,d)=>{m.clear();d.clear();});}catch(e){}
    try{SVL=[];SLOT_ID=null;SAVE_TXT=null;G=null;}catch(e){}
    for(const k of [SLOT_ACT,KEY,KEYZ])try{localStorage.removeItem(k);}catch(e){}
    S.dirty={};S.up={};S.lastOk=null;}
  async function flush(){if(G&&!G.demo&&typeof save==='function'){try{save();}catch(e){}await new Promise(r=>setTimeout(r,500));}
    try{if(typeof SLOT_ID!=='undefined'&&SLOT_ID&&!S.dirty[SLOT_ID]&&S.user)S.dirty[SLOT_ID]=(SVL||[]).find(x=>x.id===SLOT_ID)||null;}catch(e){}
    for(let i=0;i<40&&S.upBusy;i++)await new Promise(r=>setTimeout(r,250));
    try{await upload(true);}catch(e){}return !Object.keys(S.dirty).length;}
  async function signOut(){closeMenu();
    if(S.user&&!(await flush())){if(typeof toast==='function')toast('Your latest progress is not in the cloud yet. Check your connection and try again.');return;}
    const {error}=await sb.auth.signOut();
    if(error){viewLoading('Sign-out failed. Reload to try again.');return;}
    location.reload();}
  const hasConsent=u=>!!(u&&u.user_metadata&&u.user_metadata.consent_at);
  async function onUser(u){if(switching||identityChanged(u))return;S.user=u;if(!u){if(S.view!=='mail')viewEntry();return;}
    if(S.recovery){viewNewPw();return;}
    if(!hasConsent(u)){let pend=false;try{pend=localStorage.getItem('bm-consent-pending')==='1';}catch(e){}
      if(pend){try{localStorage.removeItem('bm-consent-pending');}catch(e){}const {data}=await sb.auth.updateUser({data:{consent_at:new Date().toISOString(),age16:true}});if(data&&data.user){S.user=data.user;return enter();}}
      viewConsent();return;}
    enter();}
  async function enter(){viewLoading('Loading your careers…');
    if(!S.user || switching)return;
    const id=S.user.id;
    if(typeof openAccountStorage!=='function' || !openAccountStorage(id)){
      // this tab already holds another account's storage (for example after signing in with another account in a second tab):
      // reload once or twice so the page starts clean for the current account, instead of a dead end
      let n=0;try{n=+sessionStorage.getItem('bm-acct-reload')||0;}catch(e){}
      if(n<2){try{sessionStorage.setItem('bm-acct-reload',String(n+1));}catch(e){}switching=true;S.user=null;viewLoading('Switching account…');location.replace('/play/'+location.hash);return;}
      viewLoading('Please reload the page to continue.');return;
    }
    try{sessionStorage.removeItem('bm-acct-reload');}catch(e){}
    boundUser=id;markSeen();
    try{await syncPaid();}catch(e){console.error('purchase check',e);}
    try{await pull();}catch(e){console.error('cloud pull',e);}
    // the title screen picked its buttons before the cloud careers arrived: show Continue career now that they are here
    try{if(document.getElementById('splash')&&typeof splashReady==='function')splashReady();}catch(e){}
    if(switching || S.user?.id!==id)return;
    hide();try{if(typeof render==='function')render();}catch(e){}payReturn();storeReturn();window.BM_RESUME_NEW_CAREER?.();}
  // ---------- cloud saves ----------
  // v502: when the login could not be renewed (for example after the laptop slept or the connection dropped), supabase-js sent
  // requests as an anonymous visitor and the database refused them (cloud save upload, shop orders), with nothing shown to the player.
  // Background jobs now check the login first and try to renew it once; if that fails they pause and the player is told to sign in again.
  let lostTold=false;
  async function liveSession(quiet){if(!boundUser)return false;
    try{const {data}=await sb.auth.getSession();let s=data&&data.session;
      if(!s||s.user?.id!==boundUser||(s.expires_at&&s.expires_at*1000<Date.now()+5000)){const r=await sb.auth.refreshSession();s=r&&r.data&&r.data.session;}
      if(s&&s.user&&s.user.id===boundUser){if(lostTold){lostTold=false;S.err='';}return true;}}catch(e){}
    S.err='Your login has expired. Reload the page and sign in again to save online. This career is still saved in this browser.';
    if(!lostTold&&!quiet){lostTold=true;if(typeof toast==='function')toast('Your login has expired. Reload the page and sign in again to keep saving online.');}
    return false;}
  const path=id=>`${boundUser}/${id}.gz`;
  async function pull(){if(typeof SAVE_READY!=='undefined')await SAVE_READY;if(typeof IDB_OK==='undefined'||!IDB_OK)return;
    const {data:rows,error}=await sb.from('saves').select('slot_id,meta,updated_at').eq('user_id',boundUser).order('updated_at',{ascending:false});if(error||!rows)return;
    let newest=null;
    for(const r of rows){const loc=(SVL||[]).find(s=>s.id===r.slot_id),cs=(r.meta&&r.meta.savedAt)||Date.parse(r.updated_at);
      if(loc&&loc.savedAt>=cs-2000){continue;}
      const {data:blob,error:e2}=await sb.storage.from('saves').download(path(r.slot_id));if(e2||!blob)continue;
      const z=new Uint8Array(await blob.arrayBuffer());await slotPut(r.slot_id,{z},Object.assign({},r.meta||{},{id:r.slot_id,savedAt:cs}));
      if(!newest)newest=r.slot_id;}
    if(newest&&(!SLOT_ID||!G)){SLOT_ID=newest;lsSet(SLOT_ACT,newest);try{SAVE_TXT=await slotTxt(newest);}catch(e){}}
    for(const r of rows)S.up[r.slot_id]=(r.meta&&r.meta.savedAt)||Date.parse(r.updated_at);S.lastOk=rows.length?Date.parse(rows[0].updated_at):S.lastOk;}
  async function upload(force){if(switching||!boundUser||S.user?.id!==boundUser||S.upBusy)return;const ids=Object.keys(S.dirty);if(!ids.length)return;if(!force&&Date.now()-S.last<60000)return;
    if(!(await liveSession(force))){S.last=Date.now();return;}
    S.upBusy=true;S.last=Date.now();
    try{for(const id of ids){const meta=S.dirty[id];delete S.dirty[id];const rec=await idbTx(['data'],'readonly',d=>d.get(id));if(!rec)continue;
        const z=rec.z||(rec.txt?await gz(rec.txt):null);if(!z)continue;
        const {error}=await sb.storage.from('saves').upload(path(id),new Blob([z],{type:'application/gzip'}),{upsert:true,contentType:'application/gzip',cacheControl:'0'});
        if(error){S.dirty[id]=meta;S.err='Cloud save failed. It will try again.';continue;}
        const m=Object.assign({},meta||{});const {error:e2}=await sb.from('saves').upsert({user_id:boundUser,slot_id:id,meta:m,size:z.byteLength||z.length,updated_at:new Date().toISOString()});
        if(e2){S.dirty[id]=meta;const em=e2.message||'';S.err=/one career/.test(em)?'Free version: your account keeps one career. This career is only saved in this browser.':/3 careers/.test(em)?'Your account keeps 3 careers. Delete one to save this career online.':/10 careers/.test(em)?'Cloud limit: at most 10 careers.':'Cloud save failed. It will try again.';continue;}
        S.up[id]=m.savedAt||Date.now();S.lastOk=Date.now();S.err='';}}
    finally{S.upBusy=false;}}
  // every local save marks its slot; uploads follow on a timer, on Save to cloud now, and when the tab is hidden
  if(typeof saveZ==='function'){const z0=saveZ;saveZ=async function(txt,id,meta){const r=await z0.apply(this,arguments);if(S.user&&id&&typeof IDB_OK!=='undefined'&&IDB_OK)S.dirty[id]=meta||S.dirty[id]||null;return r;};}
  if(typeof slotDelete==='function'){const d0=slotDelete;slotDelete=async function(id){const r=await d0.apply(this,arguments);if(S.user&&id){delete S.dirty[id];try{await sb.storage.from('saves').remove([path(id)]);await sb.from('saves').delete().eq('user_id',boundUser).eq('slot_id',id);}catch(e){}}return r;};}
  setInterval(()=>{upload(false).catch(()=>{});},10000);
  // closing the app or switching away on a phone uploads right away, so nobody has to think about saving
  window.addEventListener('pagehide',()=>{upload(true).catch(()=>{});});
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')upload(true).catch(()=>{});});
  // ---------- Settings > Account ----------
  const ago=t=>{if(!t)return 'not yet';const m=Math.round((Date.now()-t)/60000);return m<1?'just now':m<60?`${m} min ago`:m<1440?`${Math.round(m/60)} h ago`:new Date(t).toLocaleDateString('en-GB');};
  function accountHTML(){if(!S.user)return '';const n=Object.keys(S.dirty).length;
    return `<div class="bmacc"><b>Account</b><small>Signed in as ${esc(S.user.email||'Google account')}</small><small>Your careers save automatically to your account${S.lastOk?` · last backup ${ago(S.lastOk)}`:''}${S.err?` · ${esc(S.err)}`:''}</small>
      <div class="btns">${S.err?'<button class="btn sm" data-act="cloudnow">Try again now</button>':''}<button class="btn sm" data-act="cloudpw">Change password</button><button class="btn sm" data-act="cloudout">Sign out</button>${UI.accDel?`<button class="btn sm" data-act="clouddel:0">Keep my account</button><button class="btn sm set-x" data-act="clouddel:2">Delete account and all cloud saves</button>`:`<button class="btn sm" data-act="clouddel:1">Delete account…</button>`}</div>
      ${UI.accDel?'<small>This deletes your account and every career stored in the cloud. Careers saved in this browser stay here. This cannot be undone.</small>':''}</div>`;}
  if(typeof settingsModal==='function'){const m0=settingsModal;settingsModal=function(){const h=m0.apply(this,arguments);const a=accountHTML();if(!a)return h;const k=h.indexOf('</div>',h.indexOf('<h3>Settings</h3>'));return k<0?h.replace('<p class="set-n">',a+'<p class="set-n">'):h.slice(0,k+6)+a+h.slice(k+6);};}
  // ---------- account button in the top bar, Sign out in the phone menu ----------
  const OUT_IC='<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4M10 17l-5-5 5-5M5 12h11"/></svg>';
  const initial=()=>{const e=(S.user&&S.user.email)||'';return esc((e[0]||'?').toUpperCase());};
  if(typeof topbTools==='function'){const t0=topbTools;topbTools=function(){const h=t0.apply(this,arguments);if(!S.user)return h;
    return h.replace('<div class="topb-tl">',`<div class="topb-tl"><button class="topb-b bmav" data-act="cloudmenu" title="Account · ${esc(S.user.email||'')}" aria-label="Account and sign out"><i>${initial()}</i></button>`);};}
  if(typeof bnavHTML==='function'){const b0=bnavHTML;bnavHTML=function(){const h=b0.apply(this,arguments);if(!S.user)return h;
    return h.replace('<span>Settings</span></button>',`<span>Settings</span></button><button class="more-b bmout" data-act="cloudout">${OUT_IC}<span>Sign out</span></button>`);};}
  function closeMenu(){const m=document.getElementById('bmMenu');if(m)m.remove();document.removeEventListener('pointerdown',outside,true);}
  function outside(e){const m=document.getElementById('bmMenu');if(m&&!m.contains(e.target)&&!e.target.closest('.bmav'))closeMenu();}
  function openMenu(){if(document.getElementById('bmMenu')){closeMenu();return;}const b=document.querySelector('.bmav');if(!b)return;const r=b.getBoundingClientRect();
    const m=document.createElement('div');m.id='bmMenu';m.setAttribute('role','menu');
    m.innerHTML=`<div class="bmm-h"><i>${initial()}</i><div><b>Signed in</b><small>${esc(S.user.email||'Google account')}</small><small>Last cloud save: ${ago(S.lastOk)}</small></div></div>
      <button data-m="save">Save to cloud now</button><button data-m="set">Account settings</button><button data-m="out" class="bmm-out">${OUT_IC}<span>Sign out</span></button>`;
    document.body.appendChild(m);const w=m.offsetWidth;m.style.top=Math.round(r.bottom+8)+'px';m.style.left=Math.max(8,Math.min(window.innerWidth-w-8,Math.round(r.right-w)))+'px';
    m.addEventListener('click',e=>{const x=e.target.closest('[data-m]');if(!x)return;const k=x.dataset.m;closeMenu();
      if(k==='out')ACT.cloudout();else if(k==='save')ACT.cloudnow();else{UI.modal={kind:'settings'};render();}});
    setTimeout(()=>document.addEventListener('pointerdown',outside,true),0);}
  window.addEventListener('resize',closeMenu);
  const st2=document.createElement('style');st2.textContent=`
.bmav i{display:grid;place-items:center;width:30px;height:30px;border-radius:50%;background:#ff6b00;color:#fff;font:800 15px 'Barlow Condensed',system-ui,sans-serif;font-style:normal}
#bmMenu{position:fixed;z-index:9999;width:260px;max-width:calc(100vw - 16px);background:var(--card,#fff);color:var(--fg,#121417);border:1px solid var(--line,#e1e4e8);border-radius:12px;box-shadow:0 12px 32px rgba(0,0,0,.28);padding:8px;display:grid;gap:2px}
#bmMenu .bmm-h{display:flex;gap:10px;align-items:center;padding:8px 8px 12px;border-bottom:1px solid var(--line,#e1e4e8);margin-bottom:4px}
#bmMenu .bmm-h i{flex:none;display:grid;place-items:center;width:38px;height:38px;border-radius:50%;background:#ff6b00;color:#fff;font:800 18px 'Barlow Condensed',system-ui,sans-serif;font-style:normal}
#bmMenu .bmm-h div{min-width:0;display:grid}#bmMenu .bmm-h small{font-size:12.5px;color:var(--mut,#6b7380);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#bmMenu button{display:flex;align-items:center;gap:8px;width:100%;text-align:left;background:none;border:0;border-radius:8px;padding:11px 10px;color:inherit;font:600 14.5px system-ui,sans-serif;text-transform:none;letter-spacing:0;cursor:pointer}
#bmMenu button:hover{background:rgba(127,127,127,.12)}
#bmMenu .bmm-out{color:#d32f2f}
.more-b.bmout{color:#e04848}
.bmacc{border-top:0;border-bottom:1px solid var(--line,#e1e4e8);background:rgba(255,107,0,.06)}
.bmacc [data-act="cloudout"]{border-color:#d32f2f;color:#d32f2f}`;document.head.appendChild(st2);
  // v504: with an expired login the delete requests went out as an anonymous visitor and the database refused them
  // ("permission denied"), so the player only saw "could not be deleted, try again later". The login is now renewed first;
  // if it cannot be renewed the player is told to sign in again, then delete.
  async function deleteAccount(){if(!(await liveSession(true))){if(typeof toast==='function')toast('Your login has expired. Sign in again, then delete your account.');UI.accDel=0;viewSignIn();return;}
    try{const ids=(await sb.from('saves').select('slot_id')).data||[];if(ids.length)await sb.storage.from('saves').remove(ids.map(r=>path(r.slot_id)));
      const {error}=await sb.rpc('delete_my_account');if(error)throw error;}catch(e){if(typeof toast==='function')toast('The account could not be deleted. Try again later.');return;}
    S.dirty={};await wipeLocal();await sb.auth.signOut();S.user=null;UI.accDel=0;UI.modal=null;if(typeof toast==='function')toast('Your account and cloud saves are deleted.');setTimeout(()=>location.reload(),1500);}
  if(typeof ACT==='object')Object.assign(ACT,{
    async cloudnow(){if(typeof save==='function'&&G&&!G.demo){save();await new Promise(r=>setTimeout(r,400));}if(typeof SLOT_ID!=='undefined'&&SLOT_ID&&!S.dirty[SLOT_ID])S.dirty[SLOT_ID]=SVL.find(s=>s.id===SLOT_ID)||null;await upload(true);if(typeof toast==='function')toast(S.err?S.err:'Saved to the cloud.');render();},
    async cloudout(){UI.modal=null;await signOut();},
    cloudmenu(){openMenu();},
    cloudpw(){UI.modal=null;render();S.pwFromGame=true;S.err='';viewNewPw();},
    clouddel(k){k=+k;if(k===2){deleteAccount();return;}UI.accDel=k;render();}});
  // ---------- full game purchase (Stripe Checkout through the bm-checkout Edge Function; the webhook records it) ----------
  // The account is the source of truth: after sign-in gamePaid() is set from the purchases table.
  async function ownsGame(){const {data,error}=await sb.from('purchases').select('product').eq('user_id',boundUser).maybeSingle();if(error)throw error;return !!data;}
  async function syncPaid(){if(!S.user||typeof gamePaid!=='function')return;gamePaid(await ownsGame());}
  // the full-game flag belongs to the account, not the browser: another account signed in on the same browser no longer counts as paid
  if(typeof gamePaid==='function'){const PK=()=>'bm-paid-v1:'+(boundUser||'none');
    gamePaid=function(v){if(v!=null){try{if(v)localStorage.setItem(PK(),'1');else localStorage.removeItem(PK());}catch(e){}}try{return localStorage.getItem(PK())==='1';}catch(e){return false;}};
    try{localStorage.removeItem('bm-paid-v1');}catch(e){}}
  // free version: before a new career starts, and when the club list opens, the account's careers from the cloud are loaded first,
  // so a career started on another device or tab counts and the game shows "Starting a new career replaces ..."
  let lastPull=0;
  const freshPull=async()=>{if(!S.user||!boundUser||switching)return;lastPull=Date.now();try{await pull();}catch(e){console.error('cloud pull',e);}};
  if(typeof ACT==='object'&&typeof ACT.startgame==='function'){const sg0=ACT.startgame;ACT.startgame=async function(...a){if(S.user&&boundUser&&!gamePaid())await freshPull();return sg0.apply(this,a);};}
  if(typeof render==='function'){const r0=render;render=function(){const r=r0.apply(this,arguments);
    try{if(S.user&&boundUser&&UI.view==='start'&&Date.now()-lastPull>20000){const n=(SVL||[]).length;freshPull().then(()=>{if(UI.view==='start'&&(SVL||[]).length!==n)render();});}}catch(e){}return r;};}
  async function payReturn(){let q;try{q=new URLSearchParams(location.search);}catch(e){return;}const v=q.get('paid');if(v==null)return;
    q.delete('paid');try{history.replaceState(null,'',location.pathname+(q.toString()?'?'+q:'')+location.hash);}catch(e){}
    // v499: coming back from Stripe (paid or not) used to stop on the title screen, so the player had to find their career again.
    // The game now presses Continue career for them as soon as the title screen offers it.
    const resume=async()=>{for(let i=0;i<40;i++){const sp=document.getElementById('splash');if(!sp||sp.classList.contains('out'))return;
      const b=sp.querySelector('#splGo:not([hidden]) [data-act="splgo:cont"]');if(b){b.click();return;}await new Promise(r=>setTimeout(r,200));}};
    if(v!=='1'){if(typeof toast==='function')toast('Payment cancelled. Nothing was charged.');resume();return;}
    if(typeof toast==='function')toast('Confirming your payment…');
    for(let i=0;i<20;i++){try{if(await ownsGame()){gamePaid(true);try{UI.modal=null;}catch(e){}if(typeof render==='function')render();if(typeof toast==='function')toast('Full game unlocked. Thank you!');resume();return;}}catch(e){}
      await new Promise(r=>setTimeout(r,1500));}
    if(typeof toast==='function')toast('Payment received. The unlock can take a minute: reopen the game or use Restore purchase.');}
  window.BM_PAY={label:'Secure payment with Stripe · Apple Pay · Google Pay · Card',
    async buy(){if(!S.user){if(typeof toast==='function')toast('Your sign-in has expired. Sign in again, then tap Unlock.');viewSignIn();return 'signin';}const {data,error}=await sb.functions.invoke('bm-checkout',{body:{}});
      if(error||!data){if(typeof toast==='function')toast('The payment page could not be opened. Try again in a moment.');return false;}
      if(data.paid)return true;if(data.url){location.href=data.url;return new Promise(()=>{});}return false;},
    async restore(){try{return await ownsGame();}catch(e){return false;}}};
  // ---------- store: superstar signing, transfer money, wage money ----------
  // Checkout through bm-checkout with {item,pid,slot}; after payment the webhook writes a row in store_orders. The game delivers
  // open orders into the loaded career (window.BM_STORE_APPLY, from ui.js) and then marks them claimed, so each one arrives once.
  // An order made in another career waits until that career is open; one whose career was deleted goes to the open career.
  async function openOrders(){const {data,error}=await sb.from('store_orders').select('id,sku,pid,slot').eq('user_id',boundUser).is('claimed_at',null).order('paid_at');if(error)throw error;return data||[];}
  let stBusy=false;
  async function deliverOrders(){if(stBusy||!S.user||!boundUser||typeof window.BM_STORE_APPLY!=='function')return 0;if(!(await liveSession()))return 0;stBusy=true;let n=0;
    try{const L=await openOrders();for(const o of L){
      const here=typeof SLOT_ID==='undefined'||!SLOT_ID||!o.slot||o.slot===SLOT_ID||!(SVL||[]).some(x=>x.id===o.slot);if(!here)continue;
      if(window.BM_STORE_APPLY(o)!=='done')continue;n++;
      const {error}=await sb.from('store_orders').update({claimed_at:new Date().toISOString()}).eq('id',o.id);if(error)console.error('store claim',error.message);}}
    catch(e){console.error('store orders',e);}finally{stBusy=false;}return n;}
  async function storeReturn(){let q;try{q=new URLSearchParams(location.search);}catch(e){return;}const v=q.get('store');
    if(v!=null){q.delete('store');q.delete('sid');try{history.replaceState(null,'',location.pathname+(q.toString()?'?'+q:'')+location.hash);}catch(e){}
      for(let i=0;i<40;i++){const sp=document.getElementById('splash');if(!sp||sp.classList.contains('out'))break;
        const b=sp.querySelector('#splGo:not([hidden]) [data-act="splgo:cont"]');if(b){b.click();break;}await new Promise(r=>setTimeout(r,200));}
      if(v!=='1'){if(typeof toast==='function')toast('Payment cancelled. Nothing was charged.');}
      else{if(typeof toast==='function')toast('Confirming your payment…');
        for(let i=0;i<30;i++){if(await deliverOrders())return;await new Promise(r=>setTimeout(r,1500));}
        if(typeof toast==='function')toast('Payment received. It can take a minute to arrive in your club.');}}
    else deliverOrders();}
  setInterval(()=>{if(!document.hidden)deliverOrders();},45000);
  // a career that has just been opened gets its waiting orders at once
  if(typeof render==='function'){let dSlot=null;const r1=render;render=function(){const r=r1.apply(this,arguments);try{if(S.user&&boundUser&&typeof G!=='undefined'&&G&&!G.demo&&UI.view==='main'){const k=(typeof SLOT_ID!=='undefined'&&SLOT_ID)||'one';if(k!==dSlot){dSlot=k;setTimeout(deliverOrders,300);}}}catch(e){}return r;};}
  window.BM_STORE={
    async buy(sku,meta){meta=meta||{};if(!S.user){if(typeof toast==='function')toast('Sign in first, then buy in the Shop.');viewSignIn();return false;}
      const {data,error}=await sb.functions.invoke('bm-checkout',{body:{item:sku,pid:meta.pid==null?null:meta.pid,slot:meta.slot||null}});
      if(error||!data||!data.url){if(typeof toast==='function')toast('The payment page could not be opened. Try again in a moment.');return false;}
      location.href=data.url;return new Promise(()=>{});}};
  // ---------- deleting the last-played career from the start screen ----------
  // The game refused to delete the active slot (the career shown on the start screen) and said nothing.
  // On the start screen it is detached first; inside that career the player gets a clear message.
  if(typeof ACT==='object'&&typeof ACT.sldelok==='function'&&typeof slotDelete==='function'){
    ACT.sldelok=async function(id){
      if(typeof SLOT_ID!=='undefined'&&id===SLOT_ID){
        if(typeof G!=='undefined'&&G&&!G.demo&&UI.view!=='start'){UI.slDel=null;slOpen({t:'You are playing this career. Open the start screen first, then delete it.',bad:1});return;}
        try{if(typeof slotDetach==='function')slotDetach();G=null;}catch(e){}}
      await slotDelete(id);UI.slDel=null;
      if(UI.view==='start'||typeof G==='undefined'||!G){try{UI.modal=null;render();}catch(e){}if(typeof toast==='function')toast('Career deleted');}
      else slOpen({t:'Career deleted.'});};}
  // ---------- paywall safety net for older game versions ----------
  // Careers stay on the game release they started with. Releases from before the paywall (ui.js v458) have no paywallHTML,
  // so this installs the same paywall (copied from ui.js) into them; newer releases keep their own.
  // v497: paywall text brighter, also for older game versions
  try{const st=document.createElement('style');st.textContent=`.pw-p,.pw-safe,.pw-pr small{color:#f0f2f5!important}.pw-f span,.pw-pt span{color:#d6dbe1!important}.pw-pay{color:#cdd3da!important}.pw-mut{color:#e2e6ea!important}.pw-x{color:#e2e6ea!important}`;document.head.appendChild(st);}catch(e){}
  // v498: on iPhone Safari, taps on the Unlock button did nothing. The buy bar was position:sticky inside the scrolling paywall,
  // and iOS Safari sends taps on such bars to the content underneath. On phones the bar is now fixed to the screen instead,
  // with room left at the end of the scrolling content so nothing is hidden behind it. All game versions load this file.
  try{const st=document.createElement('style');st.textContent=`@media (max-width:760px){.pw-ovl .pw-buy{position:fixed!important;left:0!important;right:0!important;bottom:0!important;margin:0!important;z-index:3}.pw-ovl .pw-r{padding-bottom:calc(185px + env(safe-area-inset-bottom,0px))!important}}`;document.head.appendChild(st);}catch(e){}
  // v500: on phones the price and card logos were below the first screen, behind the buy bar. The price block now comes straight
  // after the headline and the feature grid moves below it; the three boxes inside the $9 box (repeats of the grid) are hidden on phones.
  try{const st=document.createElement('style');st.textContent=`@media (max-width:760px){.pw-ovl .pw{background:#101317;gap:14px}.pw-ovl .pw-l{display:contents}.pw-ovl .pw-l>*{margin-left:max(18px,env(safe-area-inset-left,0px));margin-right:max(18px,env(safe-area-inset-right,0px))}.pw-ovl .pw-k{order:1;margin-top:calc(18px + env(safe-area-inset-top,0px))}.pw-ovl .pw-hd,.pw-ovl .pw-p{order:1}.pw-ovl .pw .pw-r{order:2;flex:none;padding-top:0;padding-bottom:0!important}.pw-ovl .pw-pt{display:none}.pw-ovl .pw-fs{order:3}.pw-ovl .pw-safe{order:4;margin-bottom:calc(185px + env(safe-area-inset-bottom,0px))}}`;document.head.appendChild(st);}catch(e){}
  // v501: on tall phones the leftover space collected in one block above the pinned buy bar. It is now spread evenly
  // between the sections; when the content is taller than the screen nothing changes.
  try{const st=document.createElement('style');st.textContent=`@media (max-width:760px){.pw-ovl .pw{justify-content:space-between}}`;document.head.appendChild(st);}catch(e){}
  function installPaywallFallback(){if(typeof window.paywallHTML==='function'||typeof seasonHTML!=='function'||typeof modalHTML!=='function'||typeof ACT!=='object'||typeof gamePaid!=='function')return;
/* ===== Paywall after the free season (v458) · design: "Basketball Manager Paywall" artifact (Locked, Main, PhoneReview, PhonePaywall) =====
   The free version plays one season. "Start next season" opens the unlock screen until gamePaid() is true.
   Real payment plugs in through window.BM_PAY = {buy():Promise<boolean>, restore():Promise<boolean>, label:'…'}; without it the
   button is a test unlock (no money involved), so the flow can be tried before a payment provider exists. */
const PW_PRICE='$9';
const PW_IC={
  trophy:'<path d="M7 4h10v5a5 5 0 01-10 0z"/><path d="M7 6H4c0 3 1.5 4.5 3.5 4.5M17 6h3c0 3-1.5 4.5-3.5 4.5M12 14v3M8 21h8M9.5 17h5v4h-5z"/>',
  cup:'<path d="M7 4h10v5a5 5 0 01-10 0z"/><path d="M12 14v3M8 21h8M9.5 17h5v4h-5z"/>',
  loop:'<path d="M4 12a8 8 0 108-8 8 8 0 00-6 2.7M4 4v3.5h3.5"/>',
  shield:'<path d="M12 3l8 3v6c0 4.5-3.4 8-8 9-4.6-1-8-4.5-8-9V6z"/>',
  flag:'<path d="M5 21V4M5 5h13l-2.5 4L18 13H5"/>',
  globe:'<circle cx="12" cy="12" r="9"/><path d="M5.6 5.6c3.5 3 3.5 9.8 0 12.8M18.4 5.6c-3.5 3-3.5 9.8 0 12.8M3 12h18"/>',
  save:'<path d="M5 3h11l3 3v15H5z"/><path d="M8 3v5h7V3M8 21v-7h8v7"/>',
  lock:'<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 018 0v4"/>',
  lockdot:'<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 018 0v4"/><circle cx="12" cy="16" r="1.4"/>',
  ok:'<path d="M12 3l8 3v6c0 4.5-3.4 8-8 9-4.6-1-8-4.5-8-9V6z"/><path d="M8.5 12l2.5 2.5 4.5-5"/>',
  chev:'<path d="M8 4l8 8-8 8"/>',x:'<path d="M6 6l12 12M18 6L6 18"/>'
};
const pwI=(k,s,c,w)=>`<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="${c||'currentColor'}" stroke-width="${w||1.9}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${PW_IC[k]}</svg>`;
const pwNext=()=>`${G.season+1}/${String(G.season+2).slice(2)}`;
function pwSeasonFacts(){const h=(G.history||[])[0]||{},T=G.teams[G.user];
  const champ=h.dom?h.dom.champ===G.user:h.champ===G.user;const fin=(h.dom&&h.dom.finish)||h.finish||'';
  return {h,T,champ,fin,season:h.season||seasonStr()};}
function pwStats(){let clubs=0;for(const t of G.teams)if(t&&!t.nt)clubs++;let leagues=Object.keys(typeof NLCFG==='object'?NLCFG:{}).length+1;try{if(typeof compList==='function')leagues=compList().filter(x=>!['ec','bcl','fec','pok','nt'].includes(x.k)).length;}catch(e){}   // national leagues + the EuroLeague (matches the landing page)
  return {clubs:clubs>=100?Math.floor(clubs/50)*50+'+':String(clubs),leagues};}
/* season review: the locked next-season card (design 1 and 3) */
function pwLockCard(){const F=pwSeasonFacts(),nx=pwNext();
  const head=F.champ?`Defend the title in ${nx} with Pro`:`Take ${esc(F.T.name)} into ${nx} with Pro`;
  return `<section class="pw-lock" aria-label="Next season"><div class="pw-li">${pwI('lockdot',38,'#ffcf5a')}</div>
    <div class="pw-lt"><span class="pw-k">Your free season is complete</span><h2>${head}</h2><span class="pw-ls">Your career, squad and save stay exactly as they are.</span></div>
    <div class="pw-la"><button class="pw-cta" data-act="newseason">${pwI('lock',18,'currentColor',2.6)}Start ${nx} season</button><span class="pw-ls2">One-time payment of ${PW_PRICE} · no subscription</span></div></section>`;}
const _seasonHTMLv458=seasonHTML;
seasonHTML=function(){const h=_seasonHTMLv458.apply(this,arguments);if(gamePaid())return h;
  const b=h.indexOf('<button class="btn p" data-act="newseason">');if(b<0)return h;const e=h.indexOf('</button>',b)+9;
  const wrap=h.lastIndexOf('<div class="btns"',b);
  return h.slice(0,wrap)+pwLockCard()+h.slice(wrap,b)+h.slice(e);};
/* the unlock screen (design 2 and 4) */
function paywallHTML(){const F=pwSeasonFacts(),S=pwStats(),pay=window.BM_PAY;
  const tile=(ic,b,s)=>`<div class="pw-f">${pwI(ic,26,'#ff8a1f')}<div><b>${b}</b><span>${s}</span></div></div>`;
  const what=F.champ?'won the title':F.fin?`finished ${esc(String(F.fin).replace(/<[^>]+>/g,''))}`:'finished the season';
  return `<div class="ovl pw-ovl" data-act="ovl"><section class="pw" role="dialog" aria-modal="true" aria-label="Unlock the full game">
    <button class="pw-x" data-act="pwclose" aria-label="Close">${pwI('x',18,'currentColor',2.4)}</button>
    <div class="pw-l">
      <span class="pw-k">Season ${esc(F.season)} complete</span>
      <div class="pw-hd"><div class="pw-tr">${pwI('trophy',46,'#ffcf5a',1.8)}</div><h1>Your career is just getting started</h1></div>
      <p class="pw-p">${esc(F.T.name)} ${what}. Keep the squad, the staff and your save, and play on with everything below.</p>
      <div class="pw-fs">${tile('loop','Unlimited','seasons')}${tile('cup',S.leagues,'leagues')}${tile('shield',S.clubs,'playable clubs')}${tile('flag','National teams','EuroBasket and World Cup')}${tile('globe','NBA and NCAA','draft, cap, NIL')}${tile('save','3 careers','at the same time')}</div>
      <div class="pw-safe">${pwI('ok',26,'#5fe08f',2)}<span>Unlocking keeps this career and all your progress. Your free career stays saved either way.</span></div>
    </div>
    <div class="pw-r">
      <h2>Unlock the full game</h2>
      <div class="pw-price"><div class="pw-pr"><b>${PW_PRICE}</b><span><em>One-time</em><small>No subscription, no ads. Yours for good.</small></span></div>
        <div class="pw-pt"><div><b>Every season</b><span>no limit</span></div><div><b>3 careers</b><span>at the same time</span></div><div><b>Every update</b><span>included</span></div></div></div>
      ${pay?`<div class="pw-trust"><div class="pw-tm" aria-label="Accepted payment methods"><img class="pw-mk pw-ap" src="data:image/svg+xml;base64,PHN2ZyB2ZXJzaW9uPSIxLjEiIGlkPSJBcnR3b3JrIiB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHhtbG5zOnhsaW5rPSJodHRwOi8vd3d3LnczLm9yZy8xOTk5L3hsaW5rIiB4PSIwcHgiIHk9IjBweCIgd2lkdGg9IjE2NS41MjEwN3B4IiBoZWlnaHQ9IjEwNS45NjUxcHgiIHZpZXdCb3g9IjAgMCAxNjUuNTIxMDcgMTA1Ljk2NTEiIGVuYWJsZS1iYWNrZ3JvdW5kPSJuZXcgMCAwIDE2NS41MjEwNyAxMDUuOTY1MSIgeG1sOnNwYWNlPSJwcmVzZXJ2ZSI+IDxnPiA8cGF0aCBpZD0iWE1MSURfNF8iIGQ9Ik0xNTAuNjk4MDcsMEgxNC44MjMxOGMtMC41NjU5LDAtMS4xMzI4LDAtMS42OTc2OSwwLjAwMzNjLTAuNDc3NTEsMC4wMDM0LTAuOTUzOTEsMC4wMDg3LTEuNDMwMzEsMC4wMjE3IGMtMS4wMzksMC4wMjgxLTIuMDg2OSwwLjA4OTQtMy4xMTI5LDAuMjczOGMtMS4wNDI0LDAuMTg3Ni0yLjAxMjQsMC40OTM2LTIuOTU4NywwLjk3NTQgYy0wLjkzMDMsMC40NzMxLTEuNzgyLDEuMDkxOS0yLjUyMDA5LDEuODMwM2MtMC43Mzg0MSwwLjczODQtMS4zNTcyMSwxLjU4ODctMS44MzAyMSwyLjUyIGMtMC40ODE5LDAuOTQ2My0wLjc4ODEsMS45MTY2LTAuOTc0NCwyLjk1OThjLTAuMTg1MzksMS4wMjYzLTAuMjQ3MSwyLjA3NC0wLjI3NTEsMy4xMTE5IGMtMC4wMTI4LDAuNDc2NC0wLjAxODI5LDAuOTUyOC0wLjAyMTQsMS40MjkxYy0wLjAwMzMsMC41NjYxLTAuMDAyMiwxLjEzMTgtMC4wMDIyLDEuNjk4OVY5MS4xNDIgYzAsMC41NjcxLTAuMDAxMSwxLjEzMTgxLDAuMDAyMiwxLjY5OTAxYzAuMDAzMTEsMC40NzYzLDAuMDA4NiwwLjk1MjcsMC4wMjE0LDEuNDI5MSBjMC4wMjgsMS4wMzY5OSwwLjA4OTcxLDIuMDg0NjksMC4yNzUxLDMuMTEwNjljMC4xODYzLDEuMDQzNiwwLjQ5MjUsMi4wMTM1LDAuOTc0NCwyLjk1OTkgYzAuNDczLDAuOTMxMywxLjA5MTgsMS43ODI3LDEuODMwMjEsMi41MmMwLjczODA5LDAuNzM5NiwxLjU4OTc5LDEuMzU4MywyLjUyMDA5LDEuODMwMiBjMC45NDYzLDAuNDgzMSwxLjkxNjMsMC43ODkyLDIuOTU4NywwLjk3NjdjMS4wMjYsMC4xODMyLDIuMDczOSwwLjI0NTYsMy4xMTI5LDAuMjczN2MwLjQ3NjQsMC4wMTA4LDAuOTUyOCwwLjAxNzIsMS40MzAzMSwwLjAxOTQgYzAuNTY0ODksMC4wMDQ0LDEuMTMxNzksMC4wMDQ0LDEuNjk3NjksMC4wMDQ0aDEzNS44NzQ4OWMwLjU2NDksMCwxLjEzMTgxLDAsMS42OTY1OS0wLjAwNDQgYzAuNDc2NDEtMC4wMDIyLDAuOTUyODItMC4wMDg2LDEuNDMxNC0wLjAxOTRjMS4wMzY4LTAuMDI4MSwyLjA4NDUtMC4wOTA1LDMuMTEzMDEtMC4yNzM3IGMxLjA0MS0wLjE4NzUsMi4wMTEyLTAuNDkzNiwyLjk1NzYtMC45NzY3YzAuOTMxMy0wLjQ3MTksMS43ODA1LTEuMDkwNiwyLjUyMDExLTEuODMwMmMwLjczNzItMC43MzczLDEuMzU1OTktMS41ODg3LDEuODMwMi0yLjUyIGMwLjQ4Mjk5LTAuOTQ2NCwwLjc4ODg5LTEuOTE2MywwLjk3NDI5LTIuOTU5OWMwLjE4NTUtMS4wMjYsMC4yNDU3LTIuMDczNywwLjI3MzgtMy4xMTA2OSBjMC4wMTMtMC40NzY0LDAuMDE5NDEtMC45NTI4LDAuMDIxNjEtMS40MjkxYzAuMDA0MzktMC41NjcyLDAuMDA0MzktMS4xMzE5LDAuMDA0MzktMS42OTkwMVYxNC44MjQyIGMwLTAuNTY3MSwwLTEuMTMyOC0wLjAwNDM5LTEuNjk4OWMtMC4wMDIyLTAuNDc2My0wLjAwODYxLTAuOTUyNy0wLjAyMTYxLTEuNDI5MWMtMC4wMjgxMS0xLjAzNzktMC4wODgzLTIuMDg1Ni0wLjI3MzgtMy4xMTE5IGMtMC4xODUzOS0xLjA0MzItMC40OTEzLTIuMDEzNS0wLjk3NDI5LTIuOTU5OGMtMC40NzQyMS0wLjkzMTMtMS4wOTMtMS43ODE2LTEuODMwMi0yLjUyIGMtMC43Mzk2MS0wLjczODQtMS41ODg4MS0xLjM1NzItMi41MjAxMS0xLjgzMDNjLTAuOTQ2NC0wLjQ4MTgtMS45MTY2LTAuNzg3OC0yLjk1NzYtMC45NzU0IGMtMS4wMjg1LTAuMTg0NC0yLjA3NjItMC4yNDU3LTMuMTEzMDEtMC4yNzM4Yy0wLjQ3ODU4LTAuMDEzLTAuOTU0OTktMC4wMTgzLTEuNDMxNC0wLjAyMTdDMTUxLjgyOTg4LDAsMTUxLjI2Mjk3LDAsMTUwLjY5ODA3LDAgTDE1MC42OTgwNywweiIvPiA8cGF0aCBpZD0iWE1MSURfM18iIGZpbGw9IiNGRkZGRkYiIGQ9Ik0xNTAuNjk4MDcsMy41MzJsMS42NzE0OSwwLjAwMzJjMC40NTI4LDAuMDAzMiwwLjkwNTYxLDAuMDA4MSwxLjM2MDkyLDAuMDIwNSBjMC43OTIwMSwwLjAyMTQsMS43MTg0OSwwLjA2NDMsMi41ODIwOSwwLjIxOTFjMC43NTA3LDAuMTM1MiwxLjM4MDI5LDAuMzQwOCwxLjk4NDUsMC42NDg0IGMwLjU5NjUsMC4zMDMxLDEuMTQzMDEsMC43MDAzLDEuNjIwMTksMS4xNzY4YzAuNDc5LDAuNDc5NywwLjg3NjcxLDEuMDI3MSwxLjE4MzgxLDEuNjMwMiBjMC4zMDU4OSwwLjU5OTUsMC41MTAxOSwxLjIyNjEsMC42NDQ1OSwxLjk4MjNjMC4xNTQ0LDAuODU0MiwwLjE5NzEsMS43ODMyLDAuMjE4ODEsMi41ODAxIGMwLjAxMjE5LDAuNDQ5OCwwLjAxODE5LDAuODk5NiwwLjAyMDQsMS4zNjAxYzAuMDA0MjksMC41NTY5LDAuMDA0MiwxLjExMzUsMC4wMDQyLDEuNjcxNVY5MS4xNDIgYzAsMC41NTgsMC4wMDAwOSwxLjExMzYtMC4wMDQzLDEuNjgyNGMtMC4wMDIxMSwwLjQ0OTctMC4wMDgxLDAuODk5NS0wLjAyMDQsMS4zNTAxYy0wLjAyMTYxLDAuNzk1Ny0wLjA2NDMsMS43MjQyLTAuMjIwNiwyLjU4ODUgYy0wLjEzMjUxLDAuNzQ1OC0wLjMzNjcsMS4zNzI1LTAuNjQ0MjksMS45NzVjLTAuMzA2MjEsMC42MDE2LTAuNzAzMzEsMS4xNDg0LTEuMTgwMjIsMS42MjUxIGMtMC40Nzk4OSwwLjQ4LTEuMDI0NiwwLjg3Ni0xLjYyODE5LDEuMTgxOWMtMC41OTk3LDAuMzA2MS0xLjIyODIxLDAuNTExNTEtMS45NzE1MSwwLjY0NTMgYy0wLjg4MTA5LDAuMTU3LTEuODQ2MzksMC4yMDAyLTIuNTczMzksMC4yMTk5Yy0wLjQ1NzQsMC4wMTAzLTAuOTEyNiwwLjAxNjQ5LTEuMzc4ODksMC4wMTg3IGMtMC41NTU3MSwwLjAwNDMtMS4xMTM0LDAuMDA0Mi0xLjY2OTIsMC4wMDQySDE0LjgyMzE4Yy0wLjAwNzQsMC0wLjAxNDYsMC0wLjAyMjEsMGMtMC41NDk0LDAtMS4wOTk5LDAtMS42NTkzLTAuMDA0MyBjLTAuNDU2MS0wLjAwMjExLTAuOTExMi0wLjAwODItMS4zNTEyLTAuMDE4MmMtMC43NDM2LTAuMDIwMS0xLjcwOTUtMC4wNjMyLTIuNTgzNC0wLjIxOTMgYy0wLjc0OTY5LTAuMTM0OC0xLjM3ODItMC4zNDAyLTEuOTg1OC0wLjY1MDNjLTAuNTk3ODktMC4zMDMyLTEuMTQyMi0wLjY5ODgtMS42MjIzLTEuMTc5NyBjLTAuNDc2NC0wLjQ3NTYtMC44NzIzLTEuMDIwNy0xLjE3ODQtMS42MjMyYy0wLjMwNjQtMC42MDE5LTAuNTExNC0xLjIzMDUtMC42NDYxOS0xLjk4NTIgYy0wLjE1NTgxLTAuODYyNi0wLjE5ODYxLTEuNzg3NC0wLjIyLTIuNTc3N2MtMC4wMTIyMS0wLjQ1MjUtMC4wMTczMS0wLjkwNDktMC4wMjAyMS0xLjM1NDdsLTAuMDAyMi0xLjMyNzlsMC4wMDAxLTAuMzUwNlYxNC44MjQyIGwtMC4wMDAxLTAuMzUwNmwwLjAwMjEtMS4zMjUxYzAuMDAzLTAuNDUyNSwwLjAwODEtMC45MDQ5LDAuMDIwMzEtMS4zNTdjMC4wMjEzOS0wLjc5MTEsMC4wNjQxOS0xLjcxNjMsMC4yMjEyOS0yLjU4NjEgYzAuMTMzNi0wLjc0NzksMC4zMzg1LTEuMzc2NSwwLjY0NjUtMS45ODE0YzAuMzAzNy0wLjU5NzksMC43MDAzLTEuMTQzNywxLjE3OTIxLTEuNjIyNSBjMC40NzctMC40NzcyLDEuMDIzMDktMC44NzM5LDEuNjI0NzktMS4xNzk5YzAuNjAxMS0wLjMwNjEsMS4yMzA4LTAuNTExNiwxLjk4MDUtMC42NDY1YzAuODYzOC0wLjE1NTIsMS43OTA5LTAuMTk4LDIuNTg0OS0wLjIxOTUgYzAuNDUyNi0wLjAxMjMsMC45MDUyLTAuMDE3MiwxLjM1NDQtMC4wMjAzbDEuNjc3MS0wLjAwMzNIMTUwLjY5ODA3Ii8+IDxnPiA8Zz4gPHBhdGggZD0iTTQ1LjE4NjIsMzUuNjQwNTNjMS40MTcyNC0xLjc3MjY2LDIuMzc4OTctNC4xNTI4MiwyLjEyNTMyLTYuNTg1MDZjLTIuMDc0NjQsMC4xMDMxNi00LjYwNjM0LDEuMzY4NzEtNi4wNzIwNywzLjE0Mjc2IGMtMS4zMTYwNywxLjUxOTItMi40ODA5LDMuOTk5MDItMi4xNzcyMyw2LjMyOTNDNDEuMzkxMTEsMzguNzI5NTQsNDMuNzE3ODUsMzcuMzYzNDUsNDUuMTg2MiwzNS42NDA1MyIvPiA8cGF0aCBkPSJNNDcuMjg1MDYsMzguOTgyNTJjLTMuMzgyMTEtMC4yMDE0Ni02LjI1NzczLDEuOTE5NTEtNy44NzI4NiwxLjkxOTUxYy0xLjYxNjAyLDAtNC4wODkzMS0xLjgxNzk5LTYuNzY0MzgtMS43Njg5OSBjLTMuNDgxNzcsMC4wNTExNC02LjcxMjQ1LDIuMDE5NzYtOC40NzkzLDUuMTUwNzljLTMuNjM0MTEsNi4yNjM2LTAuOTU5MDQsMTUuNTU0NzEsMi41NzQ5NCwyMC42NTYwNiBjMS43MTYxOCwyLjUyMzgsMy43ODQ0Nyw1LjMwMjY5LDYuNTA5NzYsNS4yMDI4N2MyLjU3NDk0LTAuMTAxMDQsMy41ODQyMS0xLjY2NzMyLDYuNzE0MTYtMS42NjczMiBjMy4xMjc2NSwwLDQuMDM2NzksMS42NjczMiw2Ljc2MjUyLDEuNjE2ODFjMi44MjY2NS0wLjA1MDU0LDQuNTkzODEtMi41MjUwNiw2LjMwOTk3LTUuMDUxMzIgYzEuOTY4NzgtMi44NzcsMi43NzQ3My01LjY1NDk4LDIuODI1NDItNS44MDc0OGMtMC4wNTA3LTAuMDUwNTEtNS40NTA1OC0yLjEyMjA0LTUuNTAwNjUtOC4zMzM1OCBjLTAuMDUwOTgtNS4yMDEwMSw0LjIzOTUxLTcuNjc0OSw0LjQ0MTQ0LTcuODI4MzJDNTIuMzgzMiwzOS40ODgxLDQ4LjU5NzUsMzkuMDg0MDQsNDcuMjg1MDYsMzguOTgyNTIiLz4gPC9nPiA8Zz4gPHBhdGggZD0iTTc2LjczMzg1LDMxLjk0MzgxYzcuMzUwOTYsMCwxMi40Njk3LDUuMDY3MDgsMTIuNDY5NywxMi40NDQzN2MwLDcuNDAzNjMtNS4yMjQwNywxMi40OTcwNC0xMi42NTQwMywxMi40OTcwNGgtOC4xMzg5MiB2MTIuOTQzMThoLTUuODgwMzd2LTM3Ljg4NDZINzYuNzMzODV6IE02OC40MTA1OSw1MS45NDkzaDYuNzQ3MzJjNS4xMTk3NSwwLDguMDMzNi0yLjc1NjM2LDguMDMzNi03LjUzNDc5IGMwLTQuNzc3OTItMi45MTM4NS03LjUwODQ1LTguMDA3MjctNy41MDg0NWgtNi43NzM2NVY1MS45NDkzeiIvPiA8cGF0aCBkPSJNOTAuNzM5OTcsNjEuOTc4NjRjMC00LjgzMTEsMy43MDE4Mi03Ljc5NzYxLDEwLjI2NTgzLTguMTY1MjZsNy41NjA2MS0wLjQ0NjE0di0yLjEyNjM5IGMwLTMuMDcxODUtMi4wNzQyMy00LjkwOTU5LTUuNTM5MDUtNC45MDk1OWMtMy4yODI1MSwwLTUuMzMwNDEsMS41NzQ5Mi01LjgyODcxLDQuMDQzMTNoLTUuMzU1NzQgYzAuMzE0OTktNC45ODg1OSw0LjU2Nzc3LTguNjY0MDcsMTEuMzk0MS04LjY2NDA3YzYuNjk0NjYsMCwxMC45NzM3NywzLjU0NDMyLDEwLjk3Mzc3LDkuMDgzODh2MTkuMDM0MjFoLTUuNDM0NzJ2LTQuNTQxOTQgaC0wLjEzMDY1Yy0xLjYwMTI1LDMuMDcxODUtNS4wOTM0MSw1LjAxNDQxLTguNzE2MjMsNS4wMTQ0MUM5NC41MjA3OCw3MC4zMDA4OCw5MC43Mzk5Nyw2Ni45NDAzOCw5MC43Mzk5Nyw2MS45Nzg2NHogTTEwOC41NjY0MSw1OS40ODQ2di0yLjE3OTA1bC02LjgsMC40MTk4MWMtMy4zODY4MywwLjIzNjQ5LTUuMzAzMDYsMS43MzI5MS01LjMwMzA2LDQuMDk1NzkgYzAsMi40MTUwNCwxLjk5NTIzLDMuOTkwNDYsNS4wNDA3NSwzLjk5MDQ2QzEwNS40NjgyMyw2NS44MTE2MSwxMDguNTY2NDEsNjMuMDgxMDgsMTA4LjU2NjQxLDU5LjQ4NDZ6Ii8+IDxwYXRoIGQ9Ik0xMTkuMzQxNjcsNzkuOTg4OXYtNC41OTQ2YzAuNDE5MywwLjEwNDgzLDEuMzY0MjUsMC4xMDQ4MywxLjgzNzIzLDAuMTA0ODNjMi42MjUyLDAsNC4wNDMxMy0xLjEwMjQ1LDQuOTA5MDgtMy45Mzc4IGMwLTAuMDUyNjcsMC40OTkzMS0xLjY4MDI1LDAuNDk5MzEtMS43MDY1OGwtOS45NzYxNi0yNy42NDU2Mmg2LjE0MjY4bDYuOTg0MzIsMjIuNDczNzFoMC4xMDQzMmw2Ljk4NDMzLTIyLjQ3MzcxaDUuOTg1NyBsLTEwLjM0NDgzLDI5LjA2MzA0Yy0yLjM2MTg2LDYuNjk1MTctNS4wOTI0LDguODQ3ODktMTAuODE1NzcsOC44NDc4OUMxMjEuMTc4OTEsODAuMTIwMDYsMTE5Ljc2MDk4LDgwLjA2NzM5LDExOS4zNDE2Nyw3OS45ODg5IHoiLz4gPC9nPiA8L2c+IDwvZz4gPGc+IDwvZz4gPGc+IDwvZz4gPGc+IDwvZz4gPGc+IDwvZz4gPGc+IDwvZz4gPGc+IDwvZz4gPC9zdmc+" alt="Apple Pay"><img class="pw-mk pw-gp" src="data:image/svg+xml;base64,PHN2ZyB2ZXJzaW9uPSIxLjEiIGlkPSJHX1BheV9BY2NlcHRhbmNlX01hcmsiIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyIgeG1sbnM6eGxpbms9Imh0dHA6Ly93d3cudzMub3JnLzE5OTkveGxpbmsiIHg9IjBweCIgeT0iMHB4IiB2aWV3Qm94PSIxNzAuNyAxNzAgNzUyIDQwMCIgIHhtbDpzcGFjZT0icHJlc2VydmUiPiA8cGF0aCBpZD0iQmFzZV8xXyIgZmlsbD0iI0ZGRkZGRiIgZD0iTTcyMi43LDE3MGgtMzUyYy0xMTAsMC0yMDAsOTAtMjAwLDIwMGwwLDBjMCwxMTAsOTAsMjAwLDIwMCwyMDBoMzUyYzExMCwwLDIwMC05MCwyMDAtMjAwbDAsMCBDOTIyLjcsMjYwLDgzMi43LDE3MCw3MjIuNywxNzB6Ii8+IDxwYXRoIGlkPSJPdXRsaW5lIiBmaWxsPSIjM0M0MDQzIiBkPSJNNzIyLjcsMTg2LjJjMjQuNywwLDQ4LjcsNC45LDcxLjMsMTQuNWMyMS45LDkuMyw0MS41LDIyLjYsNTguNSwzOS41IGMxNi45LDE2LjksMzAuMiwzNi42LDM5LjUsNTguNWM5LjYsMjIuNiwxNC41LDQ2LjYsMTQuNSw3MS4zcy00LjksNDguNy0xNC41LDcxLjNjLTkuMywyMS45LTIyLjYsNDEuNS0zOS41LDU4LjUgYy0xNi45LDE2LjktMzYuNiwzMC4yLTU4LjUsMzkuNWMtMjIuNiw5LjYtNDYuNiwxNC41LTcxLjMsMTQuNWgtMzUyYy0yNC43LDAtNDguNy00LjktNzEuMy0xNC41Yy0yMS45LTkuMy00MS41LTIyLjYtNTguNS0zOS41IGMtMTYuOS0xNi45LTMwLjItMzYuNi0zOS41LTU4LjVjLTkuNi0yMi42LTE0LjUtNDYuNi0xNC41LTcxLjNzNC45LTQ4LjcsMTQuNS03MS4zYzkuMy0yMS45LDIyLjYtNDEuNSwzOS41LTU4LjUgYzE2LjktMTYuOSwzNi42LTMwLjIsNTguNS0zOS41YzIyLjYtOS42LDQ2LjYtMTQuNSw3MS4zLTE0LjVMNzIyLjcsMTg2LjIgTTcyMi43LDE3MGgtMzUyYy0xMTAsMC0yMDAsOTAtMjAwLDIwMGwwLDAgYzAsMTEwLDkwLDIwMCwyMDAsMjAwaDM1MmMxMTAsMCwyMDAtOTAsMjAwLTIwMGwwLDBDOTIyLjcsMjYwLDgzMi43LDE3MCw3MjIuNywxNzBMNzIyLjcsMTcweiIvPiA8ZyBpZD0iR19QYXlfTG9ja3VwXzFfIj4gPGcgaWQ9IlBheV9UeXBlZmFjZV8zXyI+IDxwYXRoIGlkPSJMZXR0ZXJfcF8zXyIgZmlsbD0iIzNDNDA0MyIgZD0iTTUyOS4zLDM4NC4ydjYwLjVoLTE5LjJWMjk1LjNINTYxYzEyLjksMCwyMy45LDQuMywzMi45LDEyLjkgYzkuMiw4LjYsMTMuOCwxOS4xLDEzLjgsMzEuNWMwLDEyLjctNC42LDIzLjItMTMuOCwzMS43Yy04LjksOC41LTE5LjksMTIuNy0zMi45LDEyLjdoLTMxLjdWMzg0LjJ6IE01MjkuMywzMTMuN3Y1Mi4xaDMyLjEgYzcuNiwwLDE0LTIuNiwxOS03LjdjNS4xLTUuMSw3LjctMTEuMyw3LjctMTguM2MwLTYuOS0yLjYtMTMtNy43LTE4LjFjLTUtNS4zLTExLjMtNy45LTE5LTcuOWgtMzIuMVYzMTMuN3oiLz4gPHBhdGggaWQ9IkxldHRlcl9hXzNfIiBmaWxsPSIjM0M0MDQzIiBkPSJNNjU3LjksMzM5LjFjMTQuMiwwLDI1LjQsMy44LDMzLjYsMTEuNGM4LjIsNy42LDEyLjMsMTgsMTIuMywzMS4ydjYzaC0xOC4zdi0xNC4yaC0wLjggYy03LjksMTEuNy0xOC41LDE3LjUtMzEuNywxNy41Yy0xMS4zLDAtMjAuNy0zLjMtMjguMy0xMHMtMTEuNC0xNS0xMS40LTI1YzAtMTAuNiw0LTE5LDEyLTI1LjJjOC02LjMsMTguNy05LjQsMzItOS40IGMxMS40LDAsMjAuOCwyLjEsMjguMSw2LjN2LTQuNGMwLTYuNy0yLjYtMTIuMy03LjktMTdjLTUuMy00LjctMTEuNS03LTE4LjYtN2MtMTAuNywwLTE5LjIsNC41LTI1LjQsMTMuNmwtMTYuOS0xMC42IEM2MjUuOSwzNDUuOCw2MzkuNywzMzkuMSw2NTcuOSwzMzkuMXogTTYzMy4xLDQxMy4zYzAsNSwyLjEsOS4yLDYuNCwxMi41YzQuMiwzLjMsOS4yLDUsMTQuOSw1YzguMSwwLDE1LjMtMywyMS42LTkgczkuNS0xMyw5LjUtMjEuMWMtNi00LjctMTQuMy03LjEtMjUtNy4xYy03LjgsMC0xNC4zLDEuOS0xOS41LDUuNkM2MzUuNyw0MDMuMSw2MzMuMSw0MDcuOCw2MzMuMSw0MTMuM3oiLz4gPHBhdGggaWQ9IkxldHRlcl95XzNfIiBmaWxsPSIjM0M0MDQzIiBkPSJNODA4LjIsMzQyLjRsLTY0LDE0Ny4yaC0xOS44bDIzLjgtNTEuNUw3MDYsMzQyLjRoMjAuOWwzMC40LDczLjRoMC40bDI5LjYtNzMuNEg4MDguMnoiIC8+IDwvZz4gPGcgaWQ9IkdfTWFya18xXyI+IDxwYXRoIGlkPSJCbHVlXzUwMCIgZmlsbD0iIzQyODVGNCIgZD0iTTQ1Mi45MywzNzJjMC02LjI2LTAuNTYtMTIuMjUtMS42LTE4LjAxaC04MC40OHYzM0w0MTcuMiwzODcgYy0xLjg4LDEwLjk4LTcuOTMsMjAuMzQtMTcuMiwyNi41OHYyMS40MWgyNy41OUM0NDMuNyw0MjAuMDgsNDUyLjkzLDM5OC4wNCw0NTIuOTMsMzcyeiIvPiA8cGF0aCBpZD0iR3JlZW5fNTAwXzFfIiBmaWxsPSIjMzRBODUzIiBkPSJNNDAwLjAxLDQxMy41OGMtNy42OCw1LjE4LTE3LjU3LDguMjEtMjkuMTQsOC4yMWMtMjIuMzUsMC00MS4zMS0xNS4wNi00OC4xLTM1LjM2IGgtMjguNDZ2MjIuMDhjMTQuMSwyNy45OCw0My4wOCw0Ny4xOCw3Ni41Niw0Ny4xOGMyMy4xNCwwLDQyLjU4LTcuNjEsNTYuNzMtMjAuNzFMNDAwLjAxLDQxMy41OHoiLz4gPHBhdGggaWQ9IlllbGxvd181MDBfMV8iIGZpbGw9IiNGQUJCMDUiIGQ9Ik0zMjAuMDksMzcwLjA1YzAtNS43LDAuOTUtMTEuMjEsMi42OC0xNi4zOXYtMjIuMDhoLTI4LjQ2IGMtNS44MywxMS41Ny05LjExLDI0LjYzLTkuMTEsMzguNDdzMy4yOSwyNi45LDkuMTEsMzguNDdsMjguNDYtMjIuMDhDMzIxLjA0LDM4MS4yNiwzMjAuMDksMzc1Ljc1LDMyMC4wOSwzNzAuMDV6Ii8+IDxwYXRoIGlkPSJSZWRfNTAwIiBmaWxsPSIjRTk0MjM1IiBkPSJNMzcwLjg3LDMxOC4zYzEyLjYzLDAsMjMuOTQsNC4zNSwzMi44NywxMi44NWwyNC40NS0yNC40MyBjLTE0Ljg1LTEzLjgzLTM0LjIxLTIyLjMyLTU3LjMyLTIyLjMyYy0zMy40NywwLTYyLjQ2LDE5LjItNzYuNTYsNDcuMThsMjguNDYsMjIuMDhDMzI5LjU2LDMzMy4zNiwzNDguNTIsMzE4LjMsMzcwLjg3LDMxOC4zeiIvPiA8L2c+IDwvZz4gPC9zdmc+" alt="Google Pay"><span class="pw-m pw-cd"><img src="data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIGRhdGEtbmFtZT0iTGF5ZXIgMSIgdmlld0JveD0iMCAwIDI5NS4yIDE0NCI+PHBhdGggZmlsbD0iIzE0MzRjYiIgZD0ibTEyMC43NyAzNy4yNy0yOS4xOSA2OS42NEg3Mi41NEw1OC4xOCA1MS4zM2MtLjg3LTMuNDItMS42My00LjY4LTQuMjgtNi4xMmE3NS4yIDc1LjIgMCAwIDAtMTcuNzctNS45M2wuNDItMi4wMmgzMC42NmMyIDAgMy45NC43MSA1LjQ3IDIuMDFhOC40MiA4LjQyIDAgMCAxIDIuODQgNS4wOWw3LjU5IDQwLjMgMTguNzUtNDcuNGgxOC45MlptNzQuNjIgNDYuOWMuMDgtMTguMzgtMjUuNDEtMTkuMzktMjUuMjQtMjcuNi4wNi0yLjUgMi40My01LjE1IDcuNjQtNS44MyA2LjA5LS41OCAxMi4yMy41IDE3Ljc2IDMuMTFsMy4xNy0xNC43NkE0OC41IDQ4LjUgMCAwIDAgMTgxLjg3IDM2Yy0xNy44MSAwLTMwLjM0IDkuNDctMzAuNDQgMjMuMDItLjEyIDEwLjAzIDguOTQgMTUuNjIgMTUuNzcgMTguOTUgNy4wMiAzLjQxIDkuMzcgNS42IDkuMzQgOC42NS0uMDUgNC42Ny01LjYgNi43NC0xMC43OCA2LjgyLTYuNDQuMTQtMTIuODEtMS4zOC0xOC41LTQuNEwxNDQgMTA0LjNjNC4yMSAxLjkzIDExLjk4IDMuNjIgMjAuMDMgMy43IDE4LjkzIDAgMzEuMy05LjM1IDMxLjM2LTIzLjgzbTQ3LjAyIDIyLjc0aDE2LjY2bC0xNC41NC02OS42NGgtMTUuMzhhOC4xOSA4LjE5IDAgMCAwLTcuNjcgNS4xbC0yNy4wMyA2NC41M2gxOC45MWwzLjc2LTEwLjRoMjMuMTFsMi4xOCAxMC40Wm0tMjAuMS0yNC42NyA5LjQ4LTI2LjE1IDUuNDYgMjYuMTV6bS03NS43OS00NC45Ny0xNC45IDY5LjY0SDExMy42bDE0LjktNjkuNjRoMTguMDFaIi8+PC9zdmc+" alt="Visa"></span><span class="pw-m pw-cd"><img src="data:image/svg+xml;base64,PHN2ZyB2ZXJzaW9uPSIxLjEiIGlkPSJMYXllcl8xIiB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHhtbG5zOnhsaW5rPSJodHRwOi8vd3d3LnczLm9yZy8xOTk5L3hsaW5rIiB4PSIwcHgiIHk9IjBweCIgdmlld0JveD0iMCAwIDE1Mi40IDEwOCIgc3R5bGU9ImVuYWJsZS1iYWNrZ3JvdW5kOm5ldyAwIDAgMTUyLjQgMTA4OyIgeG1sOnNwYWNlPSJwcmVzZXJ2ZSI+IDxzdHlsZSB0eXBlPSJ0ZXh0L2NzcyI+IC5zdDB7ZmlsbDpub25lO30gLnN0MXtmaWxsOiNGRjVGMDA7fSAuc3Qye2ZpbGw6I0VCMDAxQjt9IC5zdDN7ZmlsbDojRjc5RTFCO30gPC9zdHlsZT4gPGc+IDxyZWN0IHk9IjAiIGNsYXNzPSJzdDAiIHdpZHRoPSIxNTIuNCIgaGVpZ2h0PSIxMDgiLz4gPGc+IDxyZWN0IHg9IjYwLjQiIHk9IjI1LjciIGNsYXNzPSJzdDEiIHdpZHRoPSIzMS41IiBoZWlnaHQ9IjU2LjYiLz4gPHBhdGggY2xhc3M9InN0MiIgZD0iTTYyLjQsNTRjMC0xMSw1LjEtMjEuNSwxMy43LTI4LjNjLTE1LjYtMTIuMy0zOC4zLTkuNi01MC42LDYuMUMxMy4zLDQ3LjQsMTYsNzAsMzEuNyw4Mi4zIGMxMy4xLDEwLjMsMzEuNCwxMC4zLDQ0LjUsMEM2Ny41LDc1LjUsNjIuNCw2NSw2Mi40LDU0eiIvPiA8cGF0aCBjbGFzcz0ic3QzIiBkPSJNMTM0LjQsNTRjMCwxOS45LTE2LjEsMzYtMzYsMzZjLTguMSwwLTE1LjktMi43LTIyLjItNy43YzE1LjYtMTIuMywxOC4zLTM0LjksNi01MC42Yy0xLjgtMi4yLTMuOC00LjMtNi02IGMxNS42LTEyLjMsMzguMy05LjYsNTAuNSw2LjFDMTMxLjcsMzguMSwxMzQuNCw0NS45LDEzNC40LDU0eiIvPiA8L2c+IDwvZz4gPC9zdmc+" alt="Mastercard"></span></div><ul class="pw-tl"><li>${pwI('ok',16,'#5fe08f',2.4)}<span>One payment of ${PW_PRICE}. You are never charged again.</span></li><li>${pwI('ok',16,'#5fe08f',2.4)}<span>Saved to your account. Works on every device.</span></li><li>${pwI('ok',16,'#5fe08f',2.4)}<span>Secure, encrypted payment with Stripe.</span></li></ul></div>`:''}
      <div class="pw-buy"><button class="pw-cta pw-big" data-act="pwbuy"${UI.pwBusy?' disabled':''}>${UI.pwBusy?'Opening payment…':`Continue my career · ${PW_PRICE}`}${pwI('chev',20,'currentColor',3)}</button>
        <p class="pw-pay">${pwI('lock',14,'currentColor',2.4)}${pay?'Secure checkout by <b>Stripe</b>':'Test mode: payment is not connected yet, the button unlocks for free'}</p>
        <div class="pw-ft">${pay&&pay.restore?'<button class="pw-lnk" data-act="pwrestore">Restore purchase</button>':'<span></span>'}<button class="pw-lnk pw-mut" data-act="pwclose">Not now, back to the season review</button></div></div>
    </div></section></div>`;}
const _modalHTMLv458=modalHTML;
modalHTML=function(){if(UI.modal&&UI.modal.kind==='paywall')return paywallHTML();return _modalHTMLv458.apply(this,arguments);};
const _newseasonv458=ACT.newseason;
Object.assign(ACT,{
  newseason(){if(!gamePaid()&&G&&!G.demo){UI.modal={kind:'paywall'};render();return;}return _newseasonv458.apply(this,arguments);},
  pwclose(){UI.modal=null;UI.pwBusy=0;render();},
  async pwbuy(){if(UI.pwBusy)return;const pay=window.BM_PAY;let ok=false;
    if(pay&&pay.buy){UI.pwBusy=1;render();try{ok=await pay.buy();}catch(e){console.error('pay',e);}UI.pwBusy=0;}
    else ok=true;
    if(ok==='signin'){render();return;}
    if(!ok){render();toast('The payment did not go through. Nothing was charged.');return;}
    gamePaid(true);UI.modal=null;render();toast(pay?'Full game unlocked. Thank you!':'Unlocked (test mode, no payment)');},
  async pwrestore(){const pay=window.BM_PAY;if(!pay||!pay.restore)return;let ok=false;try{ok=await pay.restore();}catch(e){}
    if(ok){gamePaid(true);UI.modal=null;render();toast('Purchase restored');}else toast('No purchase found for this account.');}
});
(function(){const st=document.createElement('style');st.textContent=`
.pw-k{font:800 13px 'Barlow Condensed',sans-serif;letter-spacing:.2em;text-transform:uppercase;color:#ff8a1f}
.pw-lock{display:flex;align-items:center;gap:28px;padding:26px 30px;border-radius:10px;background:#121417;color:#e9ecef;box-shadow:0 16px 40px rgba(0,0,0,.18);max-width:960px;margin:0 auto 14px;width:100%;box-sizing:border-box}
.pw-li{width:72px;height:72px;border-radius:16px;background:#22262c;display:flex;align-items:center;justify-content:center;flex:none}
.pw-lt{flex:1;min-width:0;display:flex;flex-direction:column;gap:6px}
.pw-lock h2{margin:0;font:italic 900 34px/1 'Barlow Condensed',sans-serif;text-transform:uppercase;color:#fff;text-wrap:balance}
.pw-ls{font-size:15px;color:#b9c0c8}.pw-ls2{font-size:13px;color:#9aa3ad}
.pw-la{display:flex;flex-direction:column;align-items:flex-end;gap:10px;flex:none}
.pw-cta{height:58px;display:inline-flex;align-items:center;justify-content:center;gap:12px;padding:0 28px;border:0;border-radius:8px;background:#ff6b00;color:#fff;font:800 23px 'Barlow Condensed',sans-serif;letter-spacing:.1em;text-transform:uppercase;cursor:pointer}
.pw-cta:hover{filter:brightness(1.08)}.pw-cta[disabled]{opacity:.6;cursor:default}
@media (max-width:760px){.pw-lock{flex-direction:column;align-items:stretch;gap:12px;padding:18px 16px}.pw-lock .pw-li{display:none}.pw-lock h2{font-size:24px}.pw-ls{font-size:14px}.pw-la{align-items:stretch}.pw-cta{height:52px;font-size:18px;letter-spacing:.06em;padding:0 14px;gap:8px;white-space:nowrap}.pw-ls2{text-align:center;font-size:12px}}
.pw-ovl{align-items:center;z-index:10000}
.pw{position:relative;width:min(1200px,calc(100vw - 48px));max-height:calc(100vh - 48px);overflow:auto;display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);background:#15181d;border-radius:14px;box-shadow:0 40px 120px rgba(0,0,0,.6);color:#e9ecef;font-family:Barlow,'Helvetica Neue',Arial,sans-serif;text-align:left}
.pw-l{padding:48px 48px 40px;display:flex;flex-direction:column;gap:24px;background:#101317}
.pw-r{padding:48px 48px 40px;display:flex;flex-direction:column;gap:16px}
.pw-x{position:absolute;top:18px;right:18px;width:44px;height:44px;border-radius:50%;border:0;background:#22262c;color:#b9c0c8;display:flex;align-items:center;justify-content:center;cursor:pointer;z-index:2;padding:0}
.pw-hd{display:flex;align-items:center;gap:20px}
.pw-tr{width:84px;height:84px;border-radius:50%;background:#1e2228;display:flex;align-items:center;justify-content:center;flex:none}
.pw h1{margin:0;font:italic 900 46px/.95 'Barlow Condensed',sans-serif;text-transform:uppercase;letter-spacing:.01em;color:#fff;text-wrap:balance}
.pw-p{margin:0;font-size:16px;line-height:1.5;color:#b9c0c8;max-width:440px}
.pw-fs{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
.pw-f{display:flex;align-items:center;gap:12px;padding:14px;border-radius:10px;background:#1a1e24}.pw-f svg{flex:none}
.pw-f b{display:block;font:800 22px/1 'Barlow Condensed',sans-serif;color:#fff}.pw-f span{font-size:13px;color:#9aa3ad}
.pw-safe{margin-top:auto;display:flex;align-items:center;gap:14px;padding-top:18px;border-top:1px solid #262b32;font-size:14px;color:#9aa3ad}.pw-safe svg{flex:none}
.pw-r h2{margin:0;font:800 26px 'Barlow Condensed',sans-serif;letter-spacing:.06em;text-transform:uppercase;color:#fff}
.pw-price{padding:26px 24px;border-radius:12px;background:#22180f;border:2px solid #ff6b00;display:flex;flex-direction:column;gap:14px}
.pw-pr{display:flex;align-items:baseline;gap:14px}.pw-pr>b{font:italic 900 88px/.9 'Barlow Condensed',sans-serif;color:#fff}
.pw-pr>span{display:flex;flex-direction:column;gap:2px}.pw-pr em{font:800 20px 'Barlow Condensed',sans-serif;font-style:normal;letter-spacing:.08em;text-transform:uppercase;color:#ff8a1f}.pw-pr small{font-size:14px;color:#b9c0c8}
.pw-pt{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}.pw-pt>div{padding:10px;border-radius:8px;background:#2a1f14;text-align:center}
.pw-pt b{display:block;font:800 18px/1 'Barlow Condensed',sans-serif;color:#fff}.pw-pt span{font-size:12px;color:#b9c0c8}
.pw-buy{display:flex;flex-direction:column;gap:12px;flex:1}
.pw-big{width:100%;height:60px;margin-top:8px;font-size:24px}
.pw-pay{margin:0;display:flex;justify-content:center;align-items:center;gap:8px;font-size:13px;color:#9aa3ad;text-align:center}.pw-pay svg{flex:none} .pw-trust{display:flex;flex-direction:column;gap:12px} .pw-tm{display:flex;flex-wrap:wrap;justify-content:center;align-items:center;gap:10px} .pw-mk{height:30px;width:auto;display:block}.pw-ap{aspect-ratio:165.52/105.97}.pw-gp{aspect-ratio:752/400} .pw-m{height:30px;box-sizing:border-box;padding:0 10px;border-radius:5px;background:#fff;border:1px solid #000;color:#15181d;display:inline-flex;align-items:center;gap:0;font:700 12.5px/1 system-ui,-apple-system,'Segoe UI',sans-serif;letter-spacing:0;text-transform:none;white-space:nowrap} .pw-cd{padding:0 4px}.pw-cd img{height:26px;width:auto;display:block} .pw-tl{list-style:none;margin:0 auto;padding:0;width:fit-content;max-width:100%;display:flex;flex-direction:column;gap:7px} .pw-tl li{display:flex;align-items:flex-start;gap:9px;font-size:13.5px;line-height:1.35;color:#c4cad1}.pw-tl svg{flex:none;margin-top:1px} .pw-pay b{color:#e2e6ea;font-weight:700}
.pw-ft{margin-top:auto;display:flex;justify-content:space-between;align-items:center;gap:12px;padding-top:18px;border-top:1px solid #262b32}
.pw-lnk{background:none;border:0;padding:0;min-height:44px;font:500 14px Barlow,system-ui,sans-serif;color:#ff8a1f;cursor:pointer;text-transform:none;letter-spacing:0}.pw-lnk:hover{color:#ffb066}.pw-mut{color:#b9c0c8}
@media (max-width:760px){
 .pw-ovl{padding:0!important;align-items:stretch}
 .pw{width:100vw;max-height:none;height:100dvh;border-radius:0;grid-template-columns:minmax(0,1fr);overflow:auto;display:flex;flex-direction:column}
 .pw-l{order:1;padding:calc(18px + env(safe-area-inset-top,0px)) max(18px,env(safe-area-inset-right,0px)) 0 max(18px,env(safe-area-inset-left,0px));gap:14px;background:#101317}
 .pw-r{order:2;padding:14px max(18px,env(safe-area-inset-right,0px)) 0 max(18px,env(safe-area-inset-left,0px));gap:14px;background:#101317;flex:1}
 .pw-r h2{display:none}
 .pw-x{top:calc(10px + env(safe-area-inset-top,0px));right:10px}
 .pw-l>.pw-k{padding-right:52px}
 .pw-tr{width:60px;height:60px}.pw-tr svg{width:34px;height:34px}
 .pw h1{font-size:32px}.pw-p{font-size:14px}
 .pw-fs{gap:8px}.pw-f{padding:10px;gap:10px}.pw-f svg{width:22px;height:22px}.pw-f b{font-size:17px}.pw-f span{font-size:11px}
 .pw-fs .pw-f:nth-child(n+5){display:none}
 .pw-safe{order:3;margin-top:0;padding-top:0;border-top:0;font-size:12.5px}.pw-safe svg{width:18px;height:18px}
 .pw-l{display:flex}.pw-l .pw-fs{order:2}.pw-l .pw-safe{order:4}
 .pw-price{padding:16px;gap:12px}.pw-pr>b{font-size:64px}.pw-pr em{font-size:17px}.pw-pr small{font-size:13px}
 .pw-pt{gap:6px}.pw-pt>div{padding:8px 4px}.pw-pt b{font-size:15px}.pw-pt span{font-size:11px}
 .pw-buy{position:sticky;bottom:0;margin:0 calc(-1 * max(18px,env(safe-area-inset-left,0px)));padding:14px max(18px,env(safe-area-inset-right,0px)) calc(14px + env(safe-area-inset-bottom,0px)) max(18px,env(safe-area-inset-left,0px));background:#15181d;border-top:1px solid #262b32;box-shadow:0 -12px 30px rgba(0,0,0,.35);gap:10px;flex:none;margin-top:auto}
 .pw-big{height:56px;font-size:21px;margin-top:0}.pw-pay{font-size:11.5px}.pw-trust{padding:0 0 4px;gap:8px}.pw-r{gap:10px}.pw-mk,.pw-m{height:27px}.pw-cd img{height:23px}.pw-tl{gap:4px}.pw-tl li{font-size:13px;line-height:1.3}
 .pw-ft{padding-top:0;border-top:0;margin-top:0}
}`;document.head.appendChild(st);})();
  window.paywallHTML=paywallHTML;}
  try{installPaywallFallback();}catch(e){console.error('paywall fallback',e);}
  // ---------- start ----------
  try{const q=new URLSearchParams(location.search);if(q.get('reset')==='1'){S.recovery=true;q.delete('reset');history.replaceState(null,'',location.pathname+(q.toString()?'?'+q:'')+location.hash);}}catch(e){}
  viewLoading('Loading…');
  // v503: never a dead end: if the first login check has not answered after 15 s, offer a reload
  setTimeout(()=>{try{if(gate&&!boundUser&&!switching&&((gate.querySelector('h1')||{}).textContent||'').trim()==='Loading…')
    show(`<div class="ba">${brand}<h1>Still loading…</h1><p>This is taking longer than usual. Reloading the page usually fixes it.</p><button type="button" class="bp" data-a="reload">Reload</button></div>`);}catch(e){}},15000);
  sb.auth.onAuthStateChange((ev,session)=>{if(switching||identityChanged(session?.user))return;if(ev==='PASSWORD_RECOVERY'){S.recovery=true;S.user=session&&session.user;viewNewPw();return;}if(ev==='INITIAL_SESSION')return;if(ev==='SIGNED_IN'&&S.user&&session&&session.user&&session.user.id===S.user.id)return;if(ev==='TOKEN_REFRESHED'||ev==='USER_UPDATED')return;onUser(session?session.user:null);});
  sb.auth.getSession().then(({data})=>onUser(data&&data.session?data.session.user:null)).catch(()=>viewEntry());
})();
