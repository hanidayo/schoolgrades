/* ===== 내 모바일 앱 (나만 쓰기) — mobile.js 위에 덮어 쓰는 부분 =====
   - 자료는 내 서버(M6)에서 받아 오고, 이 기기에는 암호화된 채로 기한 없이 보관한다.
   - 고친 점수는 서버로 바로 보내고, PC 프로그램이 1분 안에 받아 반영한다.
   - 처음 연결은 PC [설정 → 내 모바일 앱 → 휴대폰 연결 QR] 한 번. 손대지 않으면 PIN으로 잠긴다. */
const MY_STORE = 'sg_my_v1', NEVER = 8.64e15;
let MYTOK = '', ML = null, MYSYNC = { at: 0, busy: false, err: '' };
// ML = { byTerm: {termId: [edit]}, outbox: [edit], sent: [edit] }  (암호화해서 S.local에 보관)

loadS = function () { try { return JSON.parse(localStorage.getItem(MY_STORE)); } catch (e) { return null; } };
saveS = function () { try { localStorage.setItem(MY_STORE, JSON.stringify(S)); } catch (e) { toast('기기 저장 공간이 부족합니다'); } };
wipe = function (msg) { localStorage.removeItem(MY_STORE); S = null; KRAW = null; PKG = null; EDITS = []; ML = null; MYTOK = ''; home(msg); };
const myFetchM = async (p, opt = {}) => { const r = await fetch(p, { ...opt, cache: 'no-store', headers: { 'X-SG-Token': MYTOK, ...(opt.headers || {}) } }); if (!r.ok && r.status !== 304) { let m = ''; try { m = (await r.json()).error; } catch (e) { } throw new Error(m || `서버 응답 ${r.status}`); } return r; };
const isStandalone = () => navigator.standalone === true || (window.matchMedia && matchMedia('(display-mode: standalone)').matches);
const linkHash = () => `t=${encodeURIComponent(MYTOK)}&k=${b64u.enc(KRAW)}`;
let stripLater = false;
// 홈 화면 앱은 사파리와 저장 공간이 따로라서, 추가하기 전에 연결 정보를 주소에 잠깐 담아 둔다
function homePrep() {
  history.replaceState(null, '', location.pathname + '#' + linkHash()); stripLater = true;
  const bg = document.createElement('div'); bg.className = 'pop-bg';
  bg.innerHTML = `<div class="clay pop"><h2 class="h">홈 화면에 추가하기</h2>
    <p class="note">준비됐습니다. 지금 사파리 아래쪽 <b>공유 버튼(□↑) → 홈 화면에 추가</b>를 누르세요.<br>홈 화면의 아이콘을 처음 열면 PIN을 한 번 더 정합니다. 그다음부터는 아이콘으로 바로 쓰면 됩니다.</p>
    <p class="note">안 되면: 홈 화면 앱에서 [연결 코드 붙여넣기]를 누르고, 아래 [연결 코드 복사]로 복사한 코드를 붙여넣으세요.</p>
    <div class="row" style="margin-top:12px"><button class="btn" id="hpCopy">연결 코드 복사</button><div class="spacer"></div><button class="btn primary" id="hpOk">확인</button></div></div>`;
  document.body.appendChild(bg);
  $('#hpOk', bg).onclick = () => bg.remove();
  $('#hpCopy', bg).onclick = async () => { try { await navigator.clipboard.writeText(linkHash()); toast('복사했습니다. 다른 사람에게 보내지 마세요'); } catch (e) { toast('복사하지 못했습니다'); } };
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && stripLater) { setTimeout(() => { history.replaceState(null, '', location.pathname); stripLater = false; }, 1500); } });
const termName = (t) => `${t.year}-${t.sem}학기 ${t.config.subject}`;

boot = async function () {
  if (!window.crypto || !crypto.subtle) { root().innerHTML = '<div class="clay lock"><h2 class="h">지원하지 않는 브라우저</h2><p class="note">사파리 또는 크롬 최신 버전으로 열어 주세요.</p></div>'; return; }
  S = loadS();
  const h = new URLSearchParams(location.hash.slice(1));
  if (h.get('t') && h.get('k')) {
    history.replaceState(null, '', location.pathname);
    if (S && S.kh && S.kh === await CRYPTO.sha(h.get('t') + '|' + h.get('k'))) { lockScreen(); return; } // 홈 화면 아이콘으로 다시 연 경우
    await mySetup(h.get('t'), h.get('k')); return;
  }
  if (S) lockScreen(); else home();
};
home = function (msg) {
  root().innerHTML = `<div class="mwrap"><div class="clay lock">
    <div class="logo"><img src="${ICON}" alt="" width="56" height="56"><div><h1 class="h">성적 확인 · 내 모바일</h1><div class="note">나만 쓰는 성적 보기 앱</div></div></div>
    ${msg ? `<div class="banner">${esc(msg)}</div>` : ''}
    <p class="note" style="margin-top:14px">PC 프로그램의 <b>[설정 → 내 모바일 앱 → 휴대폰 연결 QR]</b>을 이 기기 카메라로 찍으면 연결됩니다. 처음 한 번만 하면 됩니다.</p>
    <p class="note" style="margin-top:10px">성적은 이 기기 안에 암호화되어 저장되고, 기한 없이 남습니다.</p>
    ${isStandalone() ? '<button class="btn primary big" id="paste" style="width:100%;margin-top:12px">연결 코드 붙여넣기</button><p class="note" style="margin-top:6px">사파리에서 연결한 뒤 [메뉴 → 홈 화면에 추가 준비 → 연결 코드 복사]로 복사한 코드를 붙여넣으세요.</p>' : ''}</div></div>`;
  if ($('#paste')) $('#paste').onclick = async () => {
    let v = ''; try { v = await navigator.clipboard.readText(); } catch (e) { }
    if (!/t=.+&k=/.test(v)) v = await askText('연결 코드', '복사한 연결 코드를 붙여넣으세요'); if (!v) return;
    const h = new URLSearchParams(v.trim().replace(/^.*#/, '')); if (!h.get('t') || !h.get('k')) { toast('연결 코드가 아닙니다'); return; }
    await mySetup(h.get('t'), h.get('k'));
  };
};
async function mySetup(tok, k) {
  root().innerHTML = '<div class="mwrap"><div class="clay lock"><h2 class="h">연결하는 중…</h2><p class="note">내 서버에 연결하고 있어요.</p></div></div>';
  try { MYTOK = tok; await myFetchM('/api/ping'); }
  catch (e) { MYTOK = ''; home('연결하지 못했습니다: ' + e.message); return; }
  if (S && !confirm('이 기기에 이미 연결된 자료가 있습니다. 새로 연결할까요? (보내지 않은 수정은 사라집니다)')) { lockScreen(); return; }
  const raw = b64u.dec(k); const pin = await setPin(); if (!pin) { home(); return; }
  const s = CRYPTO.rand(16); const pk = await CRYPTO.derive(pin, s, 200000);
  const iv = CRYPTO.rand(12); const wk = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, pk, raw);
  KRAW = raw; const key = await keyFromRaw(raw);
  ML = { byTerm: {}, outbox: [], sent: [] };
  S = { mine: 1, exp: NEVER, kh: await CRYPTO.sha(tok + '|' + k), title: '내 성적 자료', wk: { s: CRYPTO.b64(s), i: CRYPTO.b64(iv), c: CRYPTO.b64(wk) }, tk: await CRYPTO.enc(key, MYTOK), local: await CRYPTO.enc(key, ML), blob: null, etag: '', termId: '', editCount: 0, sentCount: 0 };
  saveS();
  await mySync(true);
  if (!PKG) { root().innerHTML = `<div class="mwrap"><div class="clay lock"><h2 class="h">연결됐습니다</h2><p class="note">아직 PC에서 올린 자료가 없습니다. PC 프로그램에서 [지금 올리기]를 누른 뒤 아래를 누르세요.</p><button class="btn primary big" id="rt" style="width:100%;margin-top:10px">다시 받기</button></div></div>`; $('#rt').onclick = () => mySync(true).then(() => PKG && mainView()); return; }
  toast('연결했습니다', 3000); mainView();
  if (!isStandalone()) setTimeout(() => { if (confirm('홈 화면 아이콘으로 쓰려면 지금 준비할까요?\n(아이폰·아이패드는 홈 화면 앱이 사파리와 따로 저장해서 한 번 더 연결해야 합니다)')) homePrep(); }, 600);
}
lockScreen = function () {
  document.querySelectorAll('.pop-bg').forEach(x => x.remove()); // 잠글 때 열려 있던 창은 닫는다
  if (!S) return home();
  KRAW = null; PKG = null; EDITS = []; ML = null; MYTOK = '';
  pinPad('잠금 해제', '내 성적 자료', async (pin, err) => {
    try {
      const pk = await CRYPTO.derive(pin, CRYPTO.unb64(S.wk.s), 200000);
      KRAW = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: CRYPTO.unb64(S.wk.i) }, pk, CRYPTO.unb64(S.wk.c)));
    } catch (e) { S.fails = (S.fails || 0) + 1; saveS(); if (S.fails >= 10) { wipe('PIN을 10번 틀려 이 기기의 자료를 지웠습니다. PC에서 QR로 다시 연결하세요.'); return; } err(`PIN이 올바르지 않습니다 (${S.fails}/10)`); return; }
    try {
      const key = await keyFromRaw(KRAW);
      MYTOK = await CRYPTO.dec(key, S.tk);
      try { ML = await CRYPTO.dec(key, S.local); } catch (e) { ML = null; }
      if (!ML || typeof ML !== 'object') ML = {};
      ML.byTerm = ML.byTerm || {}; ML.outbox = ML.outbox || []; ML.sent = ML.sent || [];
    } catch (e) { err('열지 못했습니다: ' + e.message); return; }
    let shown = false, why = '';
    if (S.blob) { try { await myLoadPkg(S.blob); shown = safeMain(); } catch (e) { why = e.message; } }
    if (shown) { mySync(false); return; }
    S.blob = null; S.etag = ''; PKG = null;
    myWait('자료 받는 중…', '내 서버에서 성적을 받고 있어요.');
    await mySync(false);
    if (PKG && safeMain()) return;
    myWait('자료를 열지 못했습니다', MYSYNC.err ? `서버 연결: ${MYSYNC.err}` : (MYSHOWERR || why || 'PC 프로그램에서 아직 올린 자료가 없습니다. PC 프로그램에서 [지금 올리기]를 누른 뒤 다시 받으세요.'), true);
  });
};
// 받은 묶음 풀기 + 아직 PC에 반영되지 않은 내 수정 다시 얹기
async function myLoadPkg(box) {
  const key = await keyFromRaw(KRAW); const pkg = await CRYPTO.dec(key, box);
  const applied = new Set(pkg.applied || []);
  pkg.exp = NEVER; pkg.title = '내 성적 자료';
  ML.sent = (ML.sent || []).filter(x => !applied.has(x.id));
  Object.keys(ML.byTerm || {}).forEach(tid => { ML.byTerm[tid] = (ML.byTerm[tid] || []).filter(x => !applied.has(x.id) && pkg.terms.some(t => t.id === tid)); if (!ML.byTerm[tid].length) delete ML.byTerm[tid]; });
  PKG = pkg;
  for (const t of pkg.terms) for (const x of (ML.byTerm[t.id] || [])) { const sc = (t.scores[x.sid] = t.scores[x.sid] || {}); if (x.nv === '' || x.nv == null) delete sc[x.key]; else sc[x.key] = isNaN(+x.nv) ? x.nv : +x.nv; }
  const pick = pkg.terms.find(t => t.id === S.termId) || pkg.terms.find(t => t.id === pkg.cur) || pkg.terms[pkg.terms.length - 1];
  if (!pick) throw new Error('자료에 과목이 없습니다');
  PKG.term = pick; S.termId = pick.id; EDITS = ML.byTerm[pick.id] || [];
  await myPersist();
}
let MYSHOWERR = '';
// 화면 그리기에서 오류가 나면 멈추지 말고 이유를 남긴다
function safeMain() { try { mainView(); MYSHOWERR = ''; return true; } catch (e) { MYSHOWERR = '화면 오류: ' + (e && e.message || e); console.error(e); return false; } }
window.addEventListener('unhandledrejection', (ev) => { const m = ev.reason && ev.reason.message || String(ev.reason); toast('오류: ' + m, 6000); });
window.addEventListener('error', (ev) => { toast('오류: ' + ev.message, 6000); });
function myWait(title, msg, retry) {
  root().innerHTML = `<div class="mwrap"><div class="clay lock"><h2 class="h">${esc(title)}</h2><p class="note">${esc(msg)}</p>${retry ? '<button class="btn primary big" id="rt" style="width:100%;margin-top:12px">다시 받기</button><button class="btn" id="rl" style="width:100%;margin-top:8px">잠그기</button>' : ''}</div></div>`;
  if (retry) { $('#rt').onclick = async () => { myWait('자료 받는 중…', '내 서버에서 성적을 받고 있어요.'); S.etag = ''; S.blob = null; await mySync(false); if (PKG && safeMain()) return; myWait('자료를 열지 못했습니다', MYSYNC.err ? `서버 연결: ${MYSYNC.err}` : (MYSHOWERR || 'PC 프로그램에서 아직 올린 자료가 없습니다.'), true); }; $('#rl').onclick = () => lockScreen(); }
}
async function myPersist() { if (!KRAW || !ML) return; const key = await keyFromRaw(KRAW); S.local = await CRYPTO.enc(key, ML); S.editCount = S.sentCount = EDITS.length; saveS(); }
// 서버와 맞추기: 내 수정 보내기 → 새 자료 받기
async function mySync(first) {
  if (MYSYNC.busy || !KRAW || !MYTOK) return; MYSYNC.busy = true;
  try {
    if ((ML.outbox || []).length) {
      const key = await keyFromRaw(KRAW);
      const box = { sg: 1, kind: 'mine-edits', n: ML.outbox.length, ...(await CRYPTO.enc(key, { edits: ML.outbox, at: new Date().toISOString() })) };
      await myFetchM('/api/edits', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(box) });
      ML.sent = [...(ML.sent || []), ...ML.outbox]; ML.outbox = []; await myPersist();
    }
    const r = await myFetchM('/api/pkg', { headers: S.etag && S.blob && PKG ? { 'If-None-Match': S.etag } : {} }).catch(e => { if (/아직 올라온/.test(e.message)) return null; throw e; });
    if (r && r.status === 200) {
      const box = await r.json(); S.blob = box; S.etag = r.headers.get('ETag') || ''; saveS();
      const busy = document.activeElement && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName);
      await myLoadPkg(box); if (!first && !busy && document.querySelector('.show')) { safeMain(); }
    }
    MYSYNC.at = Date.now(); MYSYNC.err = '';
  } catch (e) { MYSYNC.err = e.message; if (first) toast('서버와 맞추지 못했습니다: ' + e.message, 4000); }
  finally { MYSYNC.busy = false; const c = document.getElementById('mySync'); if (c) c.innerHTML = mySyncText(); }
}
function mySyncText() {
  const n = (ML && (ML.outbox || []).length) || 0, w = (ML && (ML.sent || []).length) || 0;
  if (MYSYNC.err) return `<span class="bad">⚠ 연결 안 됨</span>`;
  if (n) return `보낼 수정 ${n}건`;
  if (w) return `PC 반영 기다림 ${w}건`;
  return MYSYNC.at ? `✓ ${new Date(MYSYNC.at).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })} 맞춤` : '';
}
// 고친 점수 기록 → 서버로 보내기
persistEdits = async function () {
  const tid = PKG.term.id, prev = ML.byTerm[tid] || [];
  // 이미 보낸 수정을 되돌렸으면 되돌림도 보낸다
  for (const p of prev) if (!EDITS.some(x => x.sid === p.sid && x.key === p.key) && (ML.sent || []).some(y => y.id === p.id))
    ML.outbox.push({ ...p, id: 'e' + Date.now().toString(36) + CRYPTO.code(5), ov: p.nv, nv: p.ov, at: new Date().toISOString() });
  ML.outbox = (ML.outbox || []).filter(y => y.termId !== tid || EDITS.some(x => x.sid === y.sid && x.key === y.key) || !prev.some(p => p.id === y.id));
  ML.byTerm[tid] = EDITS;
  for (const x of EDITS) {
    if (!x.id) x.id = 'e' + Date.now().toString(36) + CRYPTO.code(5);
    x.termId = tid;
    const o = (ML.outbox || []).findIndex(y => y.termId === tid && y.sid === x.sid && y.key === x.key);
    if (o >= 0) { if (ML.outbox[o].id !== x.id) ML.outbox[o] = { ...x }; } else if (!(ML.sent || []).some(y => y.id === x.id)) ML.outbox.push({ ...x });
  }
  await myPersist(); setTimeout(() => mySync(false), 300);
};
// 화면: 과목 고르기 + 맞춤 상태
const _myMain = mainView;
mainView = function () {
  _myMain();
  const bar = document.querySelector('.show-bar'); if (!bar || !PKG.terms) return;
  const sel = document.createElement('select'); sel.id = 'myT'; sel.style.maxWidth = '220px';
  sel.innerHTML = [...PKG.terms].sort((a, b) => b.year - a.year || b.sem - a.sem || a.config.subject.localeCompare(b.config.subject)).map(t => `<option value="${t.id}" ${t.id === PKG.term.id ? 'selected' : ''}>${esc(termName(t))}</option>`).join('');
  bar.insertBefore(sel, bar.firstChild);
  sel.onchange = async () => { ML.byTerm[PKG.term.id] = EDITS; const t = PKG.terms.find(x => x.id === sel.value); PKG.term = t; S.termId = t.id; EDITS = ML.byTerm[t.id] || []; VIEW.sid = null; await myPersist(); mainView(); };
  const st = document.createElement('span'); st.id = 'mySync'; st.className = 'dent pos'; st.style.fontSize = '13px'; st.innerHTML = mySyncText();
  const sp = bar.querySelector('.spacer'); if (sp) bar.insertBefore(st, sp.nextSibling);
  document.querySelectorAll('.show > .banner').forEach(b => b.remove());
};
menu = function () {
  const n = (ML.outbox || []).length, w = (ML.sent || []).length;
  const bg = document.createElement('div'); bg.className = 'pop-bg';
  bg.innerHTML = `<div class="clay pop"><h2 class="h">메뉴</h2>
    <p class="note">내 성적 자료 · 과목 ${PKG.terms.length}개<br>PC에서 올린 때 ${PKG.created ? new Date(PKG.created).toLocaleString('ko-KR') : '-'}<br>${MYSYNC.err ? `<b class="bad">서버 연결 안 됨: ${esc(MYSYNC.err)}</b>` : `마지막으로 맞춘 때 ${MYSYNC.at ? new Date(MYSYNC.at).toLocaleTimeString('ko-KR') : '-'}`}</p>
    <p class="note">${n ? `<b>보낼 수정 ${n}건</b> — 인터넷이 되면 자동으로 보냅니다. ` : ''}${w ? `PC 반영을 기다리는 수정 ${w}건 (PC 프로그램이 켜져 있으면 1분 안에 반영)` : (n ? '' : '모든 수정이 PC에 반영됐습니다.')}</p>
    <button class="btn primary big" id="mSync" style="width:100%">지금 새로 받기</button>
    ${isStandalone() ? '' : '<button class="btn big" id="mHome" style="width:100%;margin-top:8px">홈 화면에 추가 준비</button>'}
    <div class="row" style="margin-top:14px"><button class="btn" id="mLock">지금 잠그기</button><button class="btn danger" id="mWipe">이 기기 연결 끊기</button><div class="spacer"></div><button class="btn" id="mClose">닫기</button></div></div>`;
  document.body.appendChild(bg);
  const close = () => bg.remove();
  $('#mClose', bg).onclick = close; bg.addEventListener('mousedown', ev => { if (ev.target === bg) close(); });
  $('#mLock', bg).onclick = () => { close(); lockScreen(); };
  if ($('#mHome', bg)) $('#mHome', bg).onclick = () => { close(); homePrep(); };
  $('#mSync', bg).onclick = async () => { close(); S.etag = ''; await mySync(true); if (PKG) mainView(); toast(MYSYNC.err ? '받지 못했습니다' : '새로 받았습니다'); };
  $('#mWipe', bg).onclick = () => { if (confirm(`이 기기에 저장된 성적을 지우고 연결을 끊을까요?${n ? `\n보내지 않은 수정 ${n}건도 사라집니다.` : ''}\n(서버와 PC의 자료는 그대로입니다)`)) { close(); wipe('연결을 끊었습니다.'); } };
};
setInterval(() => { if (PKG && document.visibilityState === 'visible') mySync(false); }, 120000);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && PKG) mySync(false); });
window.addEventListener('online', () => { if (PKG) mySync(false); });
window.addEventListener('hashchange', () => { const h = new URLSearchParams(location.hash.slice(1)); if (h.get('t') && h.get('k')) boot(); });
boot();
