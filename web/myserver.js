/* ======================= 내 모바일 (나만 쓰기 · M6 서버) =======================
   PC 프로그램과 아이패드(같은 프로그램 화면)가 성적 자료 전체를 내 서버를 거쳐 맞춘다.
   - 자료는 기기 안에서 암호화해서 올린다. 서버는 여는 열쇠(자료 열쇠)를 모른다.
   - 서버는 판 번호(v)를 매긴다. 각 기기는 마지막으로 맞춘 판(dbv)과, 그 뒤 고쳤는지(dirty)를 기억한다.
   - 맞추기: 서버 판 = 내 판 → 고친 게 있으면 올림 / 서버 판이 더 새것 → 고친 게 없으면 받음, 있으면 어느 쪽을 남길지 묻는다.
   - 기한 없이 보관한다. */
const IS_MY = typeof MY_MOBILE !== 'undefined' && MY_MOBILE;
let MY_QUIET = 0, MYS = { busy: false, timer: null, err: '', at: 0, v: null };
function mySet() {
  const d = { on: false, url: IS_MY ? location.origin : 'https://grades.hanidayo.kr', token: '', k: '', dbv: 0, dirty: false, lastAt: 0, lastErr: '' };
  const m = (DB.settings.my = DB.settings.my || {}); for (const k in d) if (m[k] === undefined) m[k] = d[k];
  if (IS_MY) { m.url = location.origin; m.unlocked = true; }
  return m;
}
const myOn = () => { const m = typeof DB !== 'undefined' && DB && DB.settings && DB.settings.my; return !!(m && m.on && m.token && m.url && (m.k || !IS_MY)); };
const myUrl = (p) => mySet().url.trim().replace(/\/+$/, '') + p;
function quietSave() { MY_QUIET++; try { save(); } finally { MY_QUIET--; } }
async function myFetch(p, opt = {}) {
  const r = await fetch(myUrl(p), { ...opt, cache: 'no-store', headers: { 'X-SG-Token': mySet().token.trim(), ...(opt.headers || {}) } });
  if (!r.ok) { let m = '', j = null; try { j = await r.json(); m = j.error; } catch (e) { } const er = new Error(m || `서버 응답 ${r.status}`); er.status = r.status; er.body = j; throw er; }
  return r;
}
async function myKey() { const m = mySet(); if (!m.k) { m.k = b64url(CRYPTO.rand(32)); quietSave(); } return crypto.subtle.importKey('raw', unb64url(m.k), 'AES-GCM', false, ['encrypt', 'decrypt']); }
// 올릴 때는 이 기기만의 연결 정보(settings.my)를 빼고 올린다
function myExport() { const d = clone(DB); delete d.settings.my; return d; }
async function myPush(base) {
  const box = { sg: 1, kind: 'db', by: IS_MY ? 'mobile' : 'pc', ...(await CRYPTO.enc(await myKey(), myExport())) };
  const r = await (await myFetch('/api/db?base=' + base, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(box) })).json();
  const m = mySet(); m.dbv = r.v; m.dirty = false; quietSave(); return r.v;
}
async function myPullApply() {
  const j = await (await myFetch('/api/db')).json(); if (!j.box) return false;
  const remote = await CRYPTO.dec(await myKey(), j.box);
  const local = DB.settings.my; DB = remote; DB.settings = DB.settings || {}; DB.settings.my = local;
  MY_QUIET++; try { migrate(); } finally { MY_QUIET--; }
  const m = mySet(); m.dbv = j.v; m.dirty = false;
  await persist();
  const a = document.activeElement; if (IS_MY || (!document.querySelector('.modal-bg') && (!a || !/INPUT|TEXTAREA|SELECT/.test(a.tagName)))) renderApp();
  return true;
}
async function mySync(manual) {
  if (!myOn() || MYS.busy) return; MYS.busy = true; const m = mySet(); myPaint();
  try {
    for (let tries = 0; tries < 3; tries++) {
      const v = (await (await myFetch('/api/db/head')).json()).v; MYS.v = v;
      if (IS_MY && !m.dbv) { if (v) await myPullApply(); break; } // 아이패드는 처음엔 PC 자료를 받기만 한다
      if (v === m.dbv) { if (m.dirty) { try { await myPush(v); } catch (e) { if (e.status === 409) continue; throw e; } } break; }
      if (v > m.dbv) {
        if (!IS_MY && !m.dbv) { await myPush(v); break; } // PC를 처음 연결: PC 자료가 기준
        if (!m.dirty) { await myPullApply(); break; }
        // 양쪽 모두 고침 → 묻기
        const pick = await myAskConflict();
        if (pick === 'pull') { await myPullApply(); toast('다른 기기 자료로 맞췄습니다'); }
        else if (pick === 'push') { await myPush(v); toast('이 기기 자료로 올렸습니다'); }
        break;
      }
      // 서버 판이 더 오래됨(서버를 새로 깐 경우 등) → 이 기기 것을 올림
      if (IS_MY && !m.dirty) break;
      await myPush(v); break;
    }
    MYS.err = ''; MYS.at = Date.now(); m.lastAt = MYS.at; m.lastErr = '';
    if (IS_MY && !MYS.v) { if (manual) toast('PC에서 아직 올린 자료가 없습니다. PC 프로그램을 켜 두면 곧 받아 옵니다', 6000); clearTimeout(MYS.wait); MYS.wait = setTimeout(() => mySync(), 5000); }
    else if (manual) toast(IS_MY ? 'PC 자료를 받았습니다' : '맞췄습니다');
  } catch (e) {
    MYS.err = e.message; m.lastErr = e.message;
    if (manual) toast('맞추지 못했습니다: ' + e.message, 5000);
  } finally { MYS.busy = false; myPaint(); }
}
function myAskConflict() {
  return new Promise(res => {
    modal(`<h2>${IS_MY ? 'PC' : '아이패드'}에서도 자료가 바뀌었습니다</h2>
      <p class="note">마지막으로 맞춘 뒤 이 기기와 다른 기기에서 모두 자료를 고쳤습니다. 어느 쪽을 남길까요? 남기지 않은 쪽의 수정은 사라집니다. (서버에 예전 자료 기록이 30개까지 남아 있습니다)</p>
      <div class="row" style="justify-content:flex-end;margin-top:14px;flex-wrap:wrap"><button class="btn" id="cfLater">나중에</button><button class="btn" id="cfPull">${IS_MY ? 'PC' : '아이패드'} 자료 받기</button><button class="btn primary" id="cfPush">이 기기 자료로 올리기</button></div>`, (mm, close) => {
      $('#cfPull', mm).onclick = () => { close(); res('pull'); };
      $('#cfPush', mm).onclick = () => { close(); res('push'); };
      $('#cfLater', mm).onclick = () => { close(); res(''); };
    });
  });
}
function myQueue() { if (!myOn()) return; clearTimeout(MYS.timer); MYS.timer = setTimeout(() => mySync(), IS_MY ? 3000 : 10000); }
function myStatusText() {
  const m = mySet(); if (!m.on) return '꺼짐';
  if (m.lastErr) return `<span class="bad">${esc(m.lastErr)}</span>`;
  return `<span class="ok">켜짐</span>${m.lastAt ? ` · 마지막으로 맞춘 때 ${dt(m.lastAt)}` : ' · 아직 맞춘 적 없음'}${m.dirty ? ' · 올릴 수정 있음' : ''}`;
}
function myPaint() { const s = document.getElementById('myStat'); if (s) s.innerHTML = myStatusText(); }
function mySettingsHTML() {
  const m = mySet();
  if (IS_MY) return `<p class="note" style="margin:0 0 10px">이 기기는 내 서버(${esc(location.host)})를 거쳐 PC 프로그램과 자료를 맞춥니다. 고치면 몇 초 뒤 올라가고, PC 프로그램이 1분 안에 받아 갑니다.</p>
    <div class="row" style="flex-wrap:wrap"><button class="btn primary" id="myNow">지금 맞추기</button><button class="btn danger" id="myForget">이 기기 연결 끊기…</button></div>
    <div class="note" id="myStat" style="margin-top:8px">${myStatusText()}</div>`;
  return `<p class="note" style="margin:0 0 10px">다른 선생님용 [모바일 보내기]와 따로, <b>나만 쓰는 아이패드·휴대폰용 성적 확인</b>입니다. PC 프로그램과 같은 화면(전체 성적 조회, 학생별 조회, 성적 향상자 등)을 쓰고, 자료 전체를 내 서버(M6)를 거쳐 맞춥니다. 기한 없이 보관합니다.</p>
    <label style="display:flex;gap:8px;align-items:center;font-weight:700"><input type="checkbox" id="myOnC" ${m.on ? 'checked' : ''}> 내 모바일 쓰기</label>
    <div style="margin-top:10px;display:grid;grid-template-columns:1fr 1fr;gap:12px"><label>서버 주소<input id="myUrlI" value="${esc(m.url)}" placeholder="https://grades.hanidayo.kr"></label>
      <label>서버 열쇠<input id="myTokI" type="password" value="${esc(m.token)}" placeholder="서버 설치 끝에 나온 열쇠" autocomplete="off"></label></div>
    <div class="row" style="margin-top:10px;flex-wrap:wrap"><button class="btn" id="myTest">연결 확인</button><button class="btn primary" id="myQR">아이패드 연결 QR</button><button class="btn" id="myNow">지금 맞추기</button><button class="btn small danger" id="myRekey">자료 열쇠 바꾸기…</button></div>
    <div class="note" id="myStat" style="margin-top:8px">${myStatusText()}</div>
    <div class="note warn" style="margin-top:8px">서버에는 암호문만 저장되고 여는 열쇠는 이 PC와 연결한 기기에만 있습니다. <b>QR은 모든 성적을 여는 열쇠</b>이니 다른 사람에게 보여 주지 마세요. 기기를 잃어버리면 [자료 열쇠 바꾸기]를 누르세요.</div>`;
}
function bindMySettings(root) {
  if (!root) return; const m = mySet();
  if ($('#myNow', root)) $('#myNow', root).onclick = () => mySync(true);
  if (IS_MY) {
    $('#myForget', root).onclick = () => { if (!confirm('이 기기의 성적 자료를 지우고 연결을 끊을까요? (PC와 서버의 자료는 그대로입니다)')) return; try { localStorage.clear(); } catch (e) { } location.replace(location.pathname); };
    return;
  }
  const keep = () => { m.url = $('#myUrlI', root).value.trim(); m.token = $('#myTokI', root).value.trim(); quietSave(); };
  $('#myUrlI', root).onchange = keep; $('#myTokI', root).onchange = keep;
  $('#myOnC', root).onchange = (e) => { keep(); m.on = e.target.checked; if (m.on) m.dirty = true; quietSave(); myPaint(); if (m.on) mySync(); };
  $('#myTest', root).onclick = async () => { keep(); const s = $('#myStat', root); s.textContent = '확인 중…';
    try { const r = await (await myFetch('/api/db/head')).json(); s.innerHTML = `<span class="ok">연결됨</span> · 서버 자료 ${r.v ? r.v + '번째 판' : '아직 없음'}`; }
    catch (e) { s.innerHTML = `<span class="bad">연결 실패: ${esc(e.message)}</span> — 주소와 서버 열쇠를 확인하세요`; } };
  $('#myQR', root).onclick = async () => {
    keep(); if (!m.token || !m.url) { toast('서버 주소와 서버 열쇠를 먼저 넣으세요'); return; }
    await myKey();
    if (!m.on) { m.on = true; m.dirty = true; $('#myOnC', root).checked = true; quietSave(); }
    await mySync();
    const link = `${m.url.replace(/\/+$/, '')}/#t=${encodeURIComponent(m.token)}&k=${m.k}`;
    let svgq; try { svgq = QR.svg(link, { ecl: 'M', border: 4 }); } catch (e) { toast('QR을 만들지 못했습니다: ' + e.message); return; }
    modal(`<h2>아이패드·휴대폰 카메라로 찍으세요</h2><div class="qrbox">${svgq}</div>
      <p class="note" style="text-align:center">사파리에서 열리면 <b>먼저 공유 → 홈 화면에 추가</b>를 누르고, 홈 화면 아이콘으로 열어 이 기기 잠금 비밀번호를 정하세요.<br><b class="bad">이 QR은 모든 성적을 여는 열쇠입니다. 다른 사람에게 보여 주지 마세요.</b></p>
      <div class="row" style="justify-content:flex-end"><button class="btn primary" data-close>닫기</button></div>`);
  };
  $('#myRekey', root).onclick = async () => {
    if (!confirm('자료 열쇠를 새로 만듭니다. 지금까지 연결한 아이패드·휴대폰은 더 이상 열 수 없고, 새 QR로 다시 연결해야 합니다.\n그 기기에서 아직 맞추지 않은 수정은 사라집니다. 계속할까요?')) return;
    m.k = b64url(CRYPTO.rand(32)); quietSave();
    try { const v = (await (await myFetch('/api/db/head')).json()).v; await myPush(v); toast('열쇠를 바꿨습니다. [아이패드 연결 QR]로 다시 연결하세요', 6000); }
    catch (e) { toast('서버에 올리지 못했습니다: ' + e.message, 5000); }
  };
}

/* ---------- 아이패드·휴대폰 (내 서버에서 연 화면) ---------- */
// 연결 주소(#t=…&k=…)는 잠깐 보관했다가 자료가 준비되면 연결한다.
// 홈 화면에 추가할 때 이 주소가 그대로 담기도록, 연결 전까지는 주소창에서 지우지 않는다.
const MY_PAIR = (() => { if (!IS_MY) return null; const h = new URLSearchParams(location.hash.slice(1)); return h.get('t') && h.get('k') ? { t: h.get('t'), k: h.get('k') } : null; })();
let MY_LOADED = false;
async function myAfterLoad() {
  if (!IS_MY) { if (DB && myOn()) setTimeout(() => mySync(), 1500); return; }
  if (!DB || MY_LOADED) return; MY_LOADED = true;
  const m = mySet();
  if (MY_PAIR && !(m.token === MY_PAIR.t && m.k === MY_PAIR.k)) {
    if (m.on && m.dirty && !confirm('이 기기에 아직 맞추지 않은 수정이 있습니다. 새로 연결하면 사라집니다. 계속할까요?')) { /* 그대로 */ }
    else { Object.assign(m, { on: true, token: MY_PAIR.t, k: MY_PAIR.k, dbv: 0, dirty: false, lastErr: '' }); await persist(); await mySync(true); if (!KEY) mySetLocalPw(); return; }
  }
  if (!myOn()) { myNotPaired(); return; }
  if (!KEY) { mySetLocalPw(); return; }
  mySync();
}
function myNotPaired() {
  modal(`<h2>PC 프로그램과 연결하세요</h2><p class="note">PC 프로그램 <b>[설정 → 내 모바일 → 아이패드 연결 QR]</b>을 이 기기 카메라로 찍으면 연결됩니다.<br>홈 화면 아이콘으로 쓰려면, QR로 연 사파리 화면에서 <b>먼저 공유 → 홈 화면에 추가</b>를 누르고 그 아이콘으로 여세요.</p>
    <div class="row" style="justify-content:flex-end;margin-top:12px"><button class="btn primary" data-close>닫기</button></div>`);
}
// 이 기기 잠금 비밀번호 (기기 안 자료 암호화) — 꼭 정해야 함
function mySetLocalPw() {
  modal(`<h2>이 기기 잠금 비밀번호 정하기</h2><p class="note">이 기기에 저장되는 성적을 암호화합니다. 열 때마다 이 비밀번호를 넣습니다. (PC 비밀번호와 달라도 됩니다)</p>
    <input type="password" id="lp1" placeholder="비밀번호 (4자 이상)" autocomplete="new-password" style="width:100%"><input type="password" id="lp2" placeholder="한 번 더" autocomplete="new-password" style="width:100%;margin-top:8px">
    <div class="row" style="justify-content:flex-end;margin-top:12px"><span class="bad" id="lpm"></span><div class="spacer"></div><button class="btn primary" id="lpGo">정하기</button></div>`, (mm, close) => {
    $$('[data-close]', mm).forEach(b => b.remove());
    $('#lpGo', mm).onclick = async () => {
      const a = $('#lp1', mm).value, b = $('#lp2', mm).value;
      if (a.length < 4) { $('#lpm', mm).textContent = '4자 이상'; return; } if (a !== b) { $('#lpm', mm).textContent = '서로 다릅니다'; return; }
      SALT = CRYPTO.b64(CRYPTO.rand(16)); KEY = await CRYPTO.derive(a, CRYPTO.unb64(SALT), TEACHER_ITER); await persist(); close(); renderApp(); toast('이 기기 자료를 암호화했습니다');
    };
  });
}

/* ---------- 연결: 저장할 때 표시 · 주기적으로 맞추기 ---------- */
(() => {
  const _save = save;
  save = function () { _save(); if (!MY_QUIET && typeof DB !== 'undefined' && DB && DB.settings && DB.settings.my && DB.settings.my.on) { DB.settings.my.dirty = true; myQueue(); } };
  const _migrate = migrate;
  migrate = function () { _migrate(); if (!MY_QUIET) setTimeout(myAfterLoad, 0); };
  setInterval(() => { if (typeof DB !== 'undefined' && DB && document.visibilityState === 'visible') mySync(); }, IS_MY ? 30000 : 60000);
  const kick = () => { if (typeof DB !== 'undefined' && DB && myOn() && Date.now() - (MYS.at || 0) > 8000) mySync(); };
  window.addEventListener('focus', kick); document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') kick(); });
  window.addEventListener('online', kick);
  // 숨은 설정: 왼쪽 아래 버전 글자를 5번 누르면 [설정]에 '내 모바일'이 나타난다 (다른 선생님 화면에는 안 보임)
  document.addEventListener('click', (e) => {
    const v = e.target.closest && e.target.closest('#verTap'); if (!v || typeof DB === 'undefined' || !DB || IS_MY) return;
    const now = Date.now(); window.__vt = (window.__vt || []).filter(t => now - t < 3000); window.__vt.push(now);
    if (window.__vt.length >= 5) { window.__vt = []; const m = mySet(); m.unlocked = !m.unlocked; quietSave(); toast(m.unlocked ? '[설정]에 내 모바일이 나타났습니다' : '내 모바일 설정을 숨겼습니다'); if (UI.tab === 'settings') renderApp(); }
  });
  // 아이패드: 사이드바 펼침 → 아이콘만 → 숨김 (누를 때마다 바뀜, 이 기기에 기억)
  if (IS_MY) {
    const getSB = () => { try { return localStorage.getItem('sg_sb') || 'full'; } catch (e) { return 'full'; } };
    const setSB = (v) => { try { localStorage.setItem('sg_sb', v); } catch (e) { } applySB(); };
    const applySB = () => {
      const sh = document.querySelector('#app .shell'); const st = getSB();
      document.querySelectorAll('.sbfab').forEach(x => x.remove());
      if (!sh) return;
      sh.classList.toggle('sbmini', st === 'mini'); sh.classList.toggle('sbhide', st === 'hide');
      const side = sh.querySelector('.side');
      if (side && !side.querySelector('.sbtog')) { const b = document.createElement('button'); b.className = 'sbtog'; b.title = '사이드바 접기'; b.onclick = () => setSB(getSB() === 'full' ? 'mini' : 'hide'); side.appendChild(b); }
      const t = side && side.querySelector('.sbtog'); if (t) { t.textContent = st === 'full' ? '«' : '✕'; t.title = st === 'full' ? '아이콘만 보기' : '사이드바 숨기기'; }
      if (st === 'hide') { const f = document.createElement('button'); f.className = 'sbfab'; f.textContent = '☰'; f.title = '사이드바 펼치기'; f.onclick = () => setSB('full'); document.body.appendChild(f); }
      if (st === 'mini' && side && !side.querySelector('.sbopen')) { const o = document.createElement('button'); o.className = 'nav sbopen'; o.innerHTML = '<span style="font-size:20px;font-weight:900">»</span>'; o.title = '사이드바 펼치기'; o.onclick = () => setSB('full'); side.insertBefore(o, side.querySelector('.grow')); }
      if (st !== 'mini') sh.querySelectorAll('.sbopen').forEach(x => x.remove());
    };
    const _render = renderApp;
    renderApp = function () { _render.apply(this, arguments); applySB(); };
  }
  // 아이패드: 10분 손대지 않으면 잠금
  if (IS_MY) {
    let idle; const bump = () => { clearTimeout(idle); idle = setTimeout(() => { if (DB && KEY) { MY_LOADED = false; lockNow(); } }, 10 * 60000); };
    ['pointerdown', 'keydown'].forEach(ev => document.addEventListener(ev, bump, true)); bump();
  }
})();
