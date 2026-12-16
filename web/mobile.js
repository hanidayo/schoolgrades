/* ===== 모바일·태블릿 보기 (아이패드·갤럭시탭 공용 웹) =====
   - 성적은 이 기기 브라우저 저장소에만 암호화된 채로 저장됩니다. 서버로 보내지 않습니다.
   - 기한이 지나면 열 때 자동으로 지웁니다. 일정 시간 손대지 않으면 PIN으로 잠깁니다. */
const STORE = 'sg_mobile_v1', IDLE_MIN = 10;
let S = null;          // 저장된 상태(암호문)
let KRAW = null;       // 묶음 열쇠(메모리에서만)
let PKG = null, EDITS = [], VIEW = { sid: null, blind: false, edit: false };
let idleTimer = null;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const root = () => document.getElementById('m');
const b64u = { enc: (u8) => CRYPTO.b64(u8).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''), dec: (s) => CRYPTO.unb64(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)) };
async function keyFromRaw(raw) { return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']); }
function toast(msg, ms = 2600) { const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg; document.body.appendChild(t); setTimeout(() => t.remove(), ms); }
function loadS() { try { return JSON.parse(localStorage.getItem(STORE)); } catch (e) { return null; } }
function saveS() { try { localStorage.setItem(STORE, JSON.stringify(S)); } catch (e) { toast('기기 저장 공간이 부족합니다'); } }
function wipe(msg) { localStorage.removeItem(STORE); S = null; KRAW = null; PKG = null; EDITS = []; home(msg); }
const leftText = (exp) => { const ms = exp - Date.now(); if (ms <= 0) return '기한 지남'; const h = Math.floor(ms / 3600000); return h >= 24 ? `${Math.floor(h / 24)}일 ${h % 24}시간 남음` : `${h}시간 ${Math.floor(ms % 3600000 / 60000)}분 남음`; };

/* ---------- 시작 ---------- */
async function boot() {
  if (!window.crypto || !crypto.subtle) { root().innerHTML = '<div class="clay lock"><h2 class="h">지원하지 않는 브라우저</h2><p class="note">사파리 또는 크롬 최신 버전으로 열어 주세요.</p></div>'; return; }
  S = loadS();
  if (S && Date.now() > S.exp) { wipe('기한이 지나 이 기기에 저장된 성적을 삭제했습니다.'); S = null; }
  const h = new URLSearchParams(location.hash.slice(1));
  if (h.get('k')) { history.replaceState(null, '', location.pathname); await receive(h); return; }
  if (S) lockScreen(); else home();
}
function home(msg) {
  root().innerHTML = `<div class="mwrap"><div class="clay lock">
    <div class="logo"><img src="${ICON}" alt="" width="56" height="56"><div><h1 class="h">성적 확인 · 모바일</h1><div class="note">선생님 성적 확인 프로그램의 보기 화면</div></div></div>
    ${msg ? `<div class="banner">${esc(msg)}</div>` : ''}
    <p class="note" style="margin-top:14px">교무실 프로그램의 <b>[학생 확인 → 모바일로 보내기]</b>에서 만든 <b>QR</b>을 이 기기 카메라로 찍으면 바로 열립니다. 파일로 받았다면 아래에서 고르세요.</p>
    <label class="btn primary big" style="display:block;text-align:center;margin-top:10px">파일로 열기<input type="file" id="pick" accept=".sgm,.json,application/octet-stream" hidden></label>
    <p class="note" style="margin-top:14px">성적은 이 기기 안에만 암호화되어 저장되고, 정해진 기한이 지나면 자동으로 지워집니다. 아이패드는 <b>공유 → 홈 화면에 추가</b>로 앱처럼 쓰는 것을 권합니다.</p></div></div>`;
  $('#pick').onchange = async (e) => { const f = e.target.files[0]; if (!f) return; try { const box = JSON.parse(await f.text()); await openBox(box, null); } catch (err) { toast('파일을 읽지 못했습니다: ' + err.message, 4000); } };
}

/* ---------- 받기 ---------- */
async function receive(h) {
  root().innerHTML = '<div class="mwrap"><div class="clay lock"><h2 class="h">성적 받는 중…</h2><p class="note" id="rmsg">클라우드에서 암호화된 파일을 내려받고 있어요.</p></div></div>';
  try {
    const p = h.get('p'); let url;
    if (p === 'g') url = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(h.get('f'))}?alt=media&key=${encodeURIComponent(h.get('a'))}`;
    else if (p === 'o' || p === 'u') url = new TextDecoder().decode(b64u.dec(h.get('u')));
    else throw new Error('알 수 없는 주소입니다');
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) throw new Error(res.status === 404 ? '파일이 없습니다. 기한이 지나 지워졌을 수 있어요.' : `내려받기 실패 (${res.status})`);
    const box = await res.json();
    await openBox(box, b64u.dec(h.get('k')));
  } catch (err) { home('받지 못했습니다: ' + err.message + ' — QR이 오래됐다면 교무실에서 다시 만들어 주세요.'); }
}
async function openBox(box, raw) {
  if (!box || box.sg !== 1 || box.kind !== 'mobile') throw new Error('성적 확인 모바일 파일이 아닙니다');
  if (Date.now() > box.exp) { home('기한이 지난 파일이라 열 수 없습니다.'); return; }
  if (!raw) {
    if (!box.wrap) throw new Error('이 파일은 QR로만 열 수 있습니다');
    const pw = await askText('파일 비밀번호', '교무실에서 정한 비밀번호를 입력하세요', 'password'); if (pw == null) { home(); return; }
    try { const k = await CRYPTO.derive(pw, CRYPTO.unb64(box.wrap.s), box.wrap.iter || 310000); raw = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: CRYPTO.unb64(box.wrap.i) }, k, CRYPTO.unb64(box.wrap.c))); }
    catch (e) { toast('비밀번호가 올바르지 않습니다'); home(); return; }
  }
  const pkg = await CRYPTO.dec(await keyFromRaw(raw), box);
  if (S && S.pkgId !== box.id && S.edits && (S.editCount || 0) > (S.sentCount || 0)) {
    if (!confirm('이 기기에 아직 교무실로 보내지 않은 수정 내용이 있습니다. 새 성적으로 바꾸면 그 수정은 사라집니다. 계속할까요?')) { lockScreen(); return; }
  }
  const pin = await setPin(); if (!pin) { home(); return; }
  const s = CRYPTO.rand(16); const pk = await CRYPTO.derive(pin, s, 200000);
  const iv = CRYPTO.rand(12); const wk = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, pk, raw);
  S = { pkgId: box.id, exp: box.exp, title: pkg.title, created: pkg.created, blob: { i: box.i, c: box.c }, wk: { s: CRYPTO.b64(s), i: CRYPTO.b64(iv), c: CRYPTO.b64(wk) }, edits: null, editCount: 0, sentCount: 0 };
  saveS(); KRAW = raw; PKG = pkg; EDITS = [];
  toast('성적을 불러왔습니다. 받은 원본 파일이 있다면 지워 주세요.', 4000);
  mainView();
}

/* ---------- PIN ---------- */
function pinPad(title, sub, cb) {
  let v = '';
  root().innerHTML = `<div class="mwrap"><div class="clay lock pinbox"><h2 class="h">${esc(title)}</h2><p class="note">${esc(sub)}</p>
    <div class="pindots">${'<i></i>'.repeat(6)}</div><div class="kpad">${[1, 2, 3, 4, 5, 6, 7, 8, 9, '지움', 0, '확인'].map(k => `<button class="puff ${typeof k === 'number' ? 'h num' : ''}" data-k="${k}">${k}</button>`).join('')}</div>
    <div class="note" id="pmsg"></div>${S ? '<button class="btn small danger" id="forget" style="margin-top:12px">이 기기에서 성적 지우기</button>' : ''}</div></div>`;
  const paint = () => $$('.pindots i').forEach((d, i) => d.classList.toggle('on', i < v.length));
  $$('[data-k]').forEach(b => b.onclick = () => { const k = b.dataset.k; if (k === '지움') v = v.slice(0, -1); else if (k === '확인') { if (v.length >= 4) cb(v, (m) => { $('#pmsg').textContent = m; v = ''; paint(); }); else $('#pmsg').textContent = '4~6자리를 입력하세요'; return; } else if (v.length < 6) v += k; paint(); if (v.length === 6) cb(v, (m) => { $('#pmsg').textContent = m; v = ''; paint(); }); });
  if ($('#forget')) $('#forget').onclick = () => { if (confirm('이 기기에 저장된 성적과 보내지 않은 수정을 모두 지울까요?')) wipe('지웠습니다.'); };
}
function setPin() {
  return new Promise(res => {
    pinPad('잠금 PIN 만들기', '이 기기에서 성적을 열 때 쓸 4~6자리 숫자 (교실에서 자리를 비우면 자동으로 잠깁니다)', (p1) => {
      pinPad('한 번 더 입력', '같은 PIN을 다시 입력하세요', (p2, err) => { if (p1 === p2) res(p1); else { toast('PIN이 서로 다릅니다'); setPin().then(res); } });
    });
  });
}
function lockScreen() {
  if (!S) return home();
  KRAW = null; PKG = null; EDITS = [];
  pinPad('잠금 해제', `${S.title || ''} · ${leftText(S.exp)}`, async (pin, err) => {
    try {
      const pk = await CRYPTO.derive(pin, CRYPTO.unb64(S.wk.s), 200000);
      KRAW = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: CRYPTO.unb64(S.wk.i) }, pk, CRYPTO.unb64(S.wk.c)));
      const k = await keyFromRaw(KRAW);
      PKG = await CRYPTO.dec(k, S.blob);
      EDITS = S.edits ? await CRYPTO.dec(k, S.edits) : [];
      if (Date.now() > PKG.exp) { wipe('기한이 지나 이 기기에 저장된 성적을 삭제했습니다.'); return; }
      EDITS.forEach(ed => setScore(ed.sid, ed.key, ed.nv));
      mainView();
    } catch (e) { S.fails = (S.fails || 0) + 1; saveS(); if (S.fails >= 10) { wipe('PIN을 10번 틀려 성적을 지웠습니다.'); return; } err(`PIN이 올바르지 않습니다 (${S.fails}/10)`); }
  });
}
function bumpIdle() { clearTimeout(idleTimer); idleTimer = setTimeout(() => { if (PKG) { lockScreen(); toast('오래 사용하지 않아 잠갔습니다'); } }, IDLE_MIN * 60000); }
['pointerdown', 'keydown'].forEach(ev => document.addEventListener(ev, bumpIdle, true));
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && S && Date.now() > S.exp) wipe('기한이 지나 이 기기에 저장된 성적을 삭제했습니다.'); });

/* ---------- 보기 ---------- */
const term = () => PKG.term;
const nameOf = (sid) => (PKG.term.roster.find(e => e.sid === sid) || {}).name || '';
const shown = () => rosterSorted(PKG.term).filter(e => e.name);
function setScore(sid, k, v) { const sc = (PKG.term.scores[sid] = PKG.term.scores[sid] || {}); if (v === '' || v == null) delete sc[k]; else sc[k] = isNaN(+v) ? v : +v; }
function mainView() {
  SCHOOL_LEVEL = PKG.level === 'middle' ? 'middle' : 'high';
  S.fails = 0; saveS(); bumpIdle();
  const list = shown(); if (!VIEW.sid || !list.find(e => e.sid === VIEW.sid)) VIEW.sid = list[0] && list[0].sid;
  const e = list.find(x => x.sid === VIEW.sid); const cls = [...new Set(list.map(x => x.cls))];
  const inCls = list.filter(x => x.cls === e.cls); const i = inCls.indexOf(e);
  const R = computeTerm(term());
  const unsent = EDITS.length - (S.sentCount || 0);
  const soon = S.exp - Date.now() < 86400000;
  root().innerHTML = `<div class="show">
    ${soon || unsent > 0 ? `<div class="banner ${soon && unsent > 0 ? 'hot' : ''}" style="max-width:1300px;margin:0 auto 12px">${soon ? `⏳ ${leftText(S.exp)} — 기한이 지나면 자동으로 지워집니다. ` : ''}${unsent > 0 ? `교무실로 보내지 않은 수정 <b>${unsent}건</b>이 있어요.` : ''}</div>` : ''}
    <div class="show-bar">
      <select id="shC">${cls.map(c => `<option value="${c}" ${c === e.cls ? 'selected' : ''}>${c}반</option>`).join('')}</select>
      <button class="puff arrow" id="shP" aria-label="이전 학생">◀</button>
      <select id="shS">${inCls.map(x => `<option value="${x.sid}" ${x.sid === e.sid ? 'selected' : ''}>${x.no}번 ${esc(x.name)}</option>`).join('')}</select>
      <button class="puff arrow" id="shN" aria-label="다음 학생">▶</button>
      <span class="dent pos">${i + 1} / ${inCls.length}</span><div class="spacer"></div>
      <button class="btn" id="shB">${VIEW.blind ? '보이기' : '가리기'}</button>
      <button class="btn ${VIEW.edit ? 'primary' : ''}" id="shE">${VIEW.edit ? '수정 끝' : '수정'}</button>
      <button class="btn" id="shM">메뉴</button></div>
    ${VIEW.edit ? editPanel(e, R[e.sid]) : ''}
    ${renderDash(studentView(term(), R[e.sid], e.name, { R }), { cls: 'student fit' + (VIEW.blind ? ' blind' : ''), fit: true })}
    ${VIEW.blind ? '<div class="show-hide">다음 학생이 오면 [보이기]를 누르세요</div>' : ''}</div>`;
  $('#shC').onchange = (ev) => { VIEW.sid = list.find(x => x.cls === +ev.target.value).sid; mainView(); };
  $('#shS').onchange = (ev) => { VIEW.sid = ev.target.value; mainView(); };
  const go = (d) => { const j = i + d; if (j < 0 || j >= inCls.length) { toast(d > 0 ? '반의 마지막 학생입니다' : '반의 첫 학생입니다', 1200); return; } VIEW.sid = inCls[j].sid; mainView(); };
  $('#shP').onclick = () => go(-1); $('#shN').onclick = () => go(1);
  $('#shB').onclick = () => { VIEW.blind = !VIEW.blind; mainView(); };
  $('#shE').onclick = () => { VIEW.edit = !VIEW.edit; mainView(); };
  $('#shM').onclick = menu;
  fitDash($('.show'), { widthOnly: VIEW.edit });
  if (VIEW.edit) bindEdit(e);
  // 좌우 쓸기로 학생 이동
  let sx = null; const sh = $('.show');
  sh.addEventListener('touchstart', (ev) => { sx = ev.touches[0].clientX; }, { passive: true });
  sh.addEventListener('touchend', (ev) => { if (sx == null || VIEW.edit) return; const dx = ev.changedTouches[0].clientX - sx; if (Math.abs(dx) > 90) go(dx < 0 ? 1 : -1); sx = null; });
}
function editFields(cfg) {
  const f = [];
  cfg.areas.forEach(a => {
    if (a.type === 'direct') f.push({ key: a.id + '.score', label: `${a.name} 점수`, max: a.max });
    else { a.items.forEach(it => f.push({ key: itemKey(a, it), label: `${a.name} · ${it.name}`, max: it.max, marks: a.type === 'deduct' ? Object.keys(it.marks || {}) : null })); }
  });
  cfg.exams.forEach(x => f.push({ key: examKey(x), label: x.name, max: x.max }));
  return f;
}
function editPanel(e) {
  const sc = term().scores[e.sid] || {};
  return `<section class="clay card editbox"><h2 class="h">${esc(e.name)} 점수 수정 <small>바꾼 내용은 기록으로 남고, 메뉴의 [수정 내용 보내기]로 교무실에 보냅니다</small></h2>
    <div class="egrid">${editFields(term().config).map(f => `<label><span>${esc(f.label)}${f.max ? ` <small>/${fmt(f.max)}</small>` : ''}</span>${f.marks ? `<select data-k="${f.key}">${['', ...f.marks].map(m => `<option value="${esc(m)}" ${String(sc[f.key] ?? '') === m ? 'selected' : ''}>${esc(m || '·')}</option>`).join('')}</select>` : `<input data-k="${f.key}" inputmode="decimal" value="${esc(sc[f.key] ?? '')}">`}</label>`).join('')}</div>
    <label class="memo-in"><span>메모 (선택)</span><input id="ememo" placeholder="예) 보고서 제출 확인, 채점 오류 정정"></label></section>`;
}
function bindEdit(e) {
  $$('.egrid [data-k]').forEach(el => el.onchange = async () => {
    const k = el.dataset.k, sc = term().scores[e.sid] || {}; const ov = sc[k] ?? ''; let nv = el.value.trim(); if (nv !== '' && !isNaN(+nv)) nv = +nv;
    if (String(ov) === String(nv)) return;
    const f = editFields(term().config).find(x => x.key === k);
    if (typeof nv === 'number' && f.max && (nv < 0 || nv > f.max)) { toast(`0~${fmt(f.max)} 사이로 입력하세요`); el.value = ov; return; }
    const first = EDITS.find(x => x.sid === e.sid && x.key === k);
    const rec = { sid: e.sid, hb: hakbun(term().config, e), name: e.name, key: k, label: f.label, ov: first ? first.ov : ov, nv, memo: $('#ememo').value.trim(), at: new Date().toISOString() };
    EDITS = EDITS.filter(x => !(x.sid === e.sid && x.key === k));
    if (String(rec.ov) !== String(nv)) EDITS.push(rec);
    setScore(e.sid, k, nv); await persistEdits(); toast(`${f.label}: ${ov === '' ? '빈칸' : ov} → ${nv === '' ? '빈칸' : nv}`); mainView();
  });
}
async function persistEdits() { const k = await keyFromRaw(KRAW); S.edits = await CRYPTO.enc(k, EDITS); S.editCount = EDITS.length; if ((S.sentCount || 0) > EDITS.length) S.sentCount = EDITS.length; saveS(); }

/* ---------- 메뉴 ---------- */
function menu() {
  const unsent = EDITS.length - (S.sentCount || 0);
  const bg = document.createElement('div'); bg.className = 'pop-bg';
  bg.innerHTML = `<div class="clay pop"><h2 class="h">메뉴</h2>
    <p class="note">${esc(S.title || '')}<br>받은 시각 ${new Date(S.created || Date.now()).toLocaleString('ko-KR')} · <b>${leftText(S.exp)}</b></p>
    <button class="btn primary big" id="mSend" style="width:100%">수정 내용 파일로 보내기 (${EDITS.length}건${unsent > 0 ? `, 새로 ${unsent}건` : ''})</button>
    <p class="note" style="margin:8px 2px 0">암호화된 수정 파일(.sge)이 만들어지고 공유 메뉴가 열립니다. <b>카카오톡 나에게 · 에어드롭 · 파일에 저장(드라이브)</b> 등으로 PC에 옮긴 뒤, 프로그램의 [학생 확인]에 끌어다 놓으세요. 파일 안의 점수는 이 자료를 보낸 PC에서만 열립니다.</p>
    <div class="elist">${EDITS.map((x, i) => `<div class="erow"><span><b>${esc(x.hb)} ${esc(x.name)}</b> · ${esc(x.label)}<br><small>${esc(String(x.ov === '' ? '빈칸' : x.ov))} → <b>${esc(String(x.nv === '' ? '빈칸' : x.nv))}</b>${x.memo ? ` · ${esc(x.memo)}` : ''}</small></span><button class="btn small" data-undo="${i}">되돌리기</button></div>`).join('') || '<p class="note">수정한 내용이 없습니다.</p>'}</div>
    <div class="row" style="margin-top:14px"><button class="btn" id="mLock">지금 잠그기</button><button class="btn danger" id="mWipe">이 기기에서 지우기</button><div class="spacer"></div><button class="btn" id="mClose">닫기</button></div></div>`;
  document.body.appendChild(bg);
  const close = () => bg.remove();
  $('#mClose', bg).onclick = close; bg.addEventListener('mousedown', ev => { if (ev.target === bg) close(); });
  $('#mLock', bg).onclick = () => { close(); lockScreen(); };
  $('#mWipe', bg).onclick = () => { if ((unsent <= 0 || confirm(`보내지 않은 수정 ${unsent}건도 함께 지워집니다. 지울까요?`)) && confirm('이 기기에 저장된 성적을 지울까요?')) { close(); wipe('지웠습니다.'); } };
  $$('[data-undo]', bg).forEach(b => b.onclick = async () => { const x = EDITS[+b.dataset.undo]; setScore(x.sid, x.key, x.ov); EDITS.splice(+b.dataset.undo, 1); await persistEdits(); close(); mainView(); menu(); });
  $('#mSend', bg).onclick = async () => {
    if (!EDITS.length) { toast('보낼 수정 내용이 없습니다'); return; }
    const k = await keyFromRaw(KRAW); const enc = await CRYPTO.enc(k, { edits: EDITS, pkgId: S.pkgId, at: new Date().toISOString() });
    const box = { sg: 1, kind: 'edits', id: S.pkgId, n: EDITS.length, ...enc };
    const name = `성적수정_${new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '')}.sge`;
    const file = new File([JSON.stringify(box)], name, { type: 'application/octet-stream' });
    try {
      if (navigator.canShare && navigator.canShare({ files: [file] })) await navigator.share({ files: [file], title: '성적 수정 내용' });
      else { const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => a.remove(), 1000); }
      S.sentCount = EDITS.length; saveS(); close(); toast('수정 내용 파일을 만들었습니다. 교무실 프로그램에 끌어다 놓으면 반영 여부를 묻습니다.', 5000); mainView();
    } catch (err) { if (err.name !== 'AbortError') toast('보내기 실패: ' + err.message); }
  };
}
function askText(title, sub, type = 'text') {
  return new Promise(res => {
    const bg = document.createElement('div'); bg.className = 'pop-bg';
    bg.innerHTML = `<div class="clay pop"><h2 class="h">${esc(title)}</h2><p class="note">${esc(sub)}</p><input id="atx" type="${type}" style="width:100%;font-size:18px"><div class="row" style="margin-top:14px;justify-content:flex-end"><button class="btn" id="aN">취소</button><button class="btn primary" id="aY">확인</button></div></div>`;
    document.body.appendChild(bg); const inp = $('#atx', bg); inp.focus();
    $('#aN', bg).onclick = () => { bg.remove(); res(null); }; $('#aY', bg).onclick = () => { const v = inp.value; bg.remove(); res(v); };
    inp.onkeydown = (e) => { if (e.key === 'Enter') $('#aY', bg).click(); };
  });
}
window.addEventListener('hashchange', () => { if (new URLSearchParams(location.hash.slice(1)).get('k')) boot(); });
boot();
