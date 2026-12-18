/* ===== 교사용 앱 ===== */
const LS = 'scorecheck.v1';
const APP_VERSION = '1.4', APP_REPO = 'hanidayo/schoolgrades', APP_AUTHOR = 'hanidayo';
let UPDATE = null;
const API = (() => { try { return location.protocol.startsWith('http') ? new URLSearchParams(location.search).get('t') : null; } catch (e) { return null; } })();
let DB = null, KEY = null, SALT = null;
const UI = { tab: 'view', sid: null, cls: null, gridCls: 'all', inSub: 'grid', outSub: 'neis', vCls: 'all', vSort: 'hb', vDir: 1, vQ: '', vBasis: 'total' };
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const app = () => document.getElementById('app');

function toast(msg, ms = 2400, btn) {
  const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg;
  if (btn) { const b = document.createElement('button'); b.className = 'btn small'; b.style.marginLeft = '12px'; b.textContent = btn.label; b.onclick = btn.onClick; t.appendChild(b); ms = Math.max(ms, 6000); }
  document.body.appendChild(t); setTimeout(() => t.remove(), ms);
}
function modal(html, onMount) {
  const bg = document.createElement('div'); bg.className = 'modal-bg';
  bg.innerHTML = `<div class="clay modal">${html}</div>`; document.body.appendChild(bg);
  const close = () => bg.remove();
  bg.addEventListener('mousedown', e => { if (e.target === bg) close(); });
  $$('[data-close]', bg).forEach(b => b.onclick = close);
  if (onMount) onMount(bg.firstElementChild, close);
  return close;
}
async function api(path, opt = {}) {
  let res;
  try { res = await fetch(path, Object.assign({}, opt, { headers: Object.assign({ 'X-Token': API }, opt.headers || {}) })); }
  catch (e) { throw new Error('프로그램과 연결이 끊겼습니다. 이 창을 닫고 성적확인.exe를 다시 실행해 주세요. (작업한 내용은 저장되어 있습니다)'); }
  if (!res.ok) throw new Error(await res.text());
  return res;
}
async function download(name, blobOrText, type = 'text/plain') {
  const blob = blobOrText instanceof Blob ? blobOrText : new Blob([blobOrText], { type });
  if (API) {
    try { const r = await (await api('/api/file?name=' + encodeURIComponent(name), { method: 'POST', body: blob })).json(); toast(`내보내기 폴더에 저장: ${r.name}`, 6000, { label: '폴더 열기', onClick: () => api('/api/open', { method: 'POST' }) }); return; }
    catch (e) { toast('파일 저장 실패: ' + e.message, 5000); return; }
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
}
function today() { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }

function openURL(u) { if (API) api('/api/openurl?u=' + encodeURIComponent(u)).catch(() => { }); else window.open(u, '_blank', 'noopener'); }
async function checkUpdate(manual) {
  if (!API) return;
  try {
    const u = await (await api('/api/update/check' + (manual ? '?force=1' : ''))).json(); UPDATE = u;
    if (u.newer) { if (DB) renderApp(); if (manual) showUpdate(); }
    else if (manual) toast(u.error ? u.error : `최신 버전(v${APP_VERSION})을 쓰고 있어요`);
  } catch (e) { if (manual) toast('업데이트를 확인하지 못했습니다'); }
}
function showUpdate() {
  const u = UPDATE; if (!u) return;
  modal(`<h2>새 버전 ${esc(u.latest)}</h2><p class="note">지금 버전: v${APP_VERSION}</p>${u.notes ? `<div class="clay panel" style="box-shadow:none;background:#EEF1F9;white-space:pre-wrap;font-size:14px;max-height:300px;overflow:auto">${esc(u.notes)}</div>` : ''}
    <p class="note">업데이트해도 성적 자료(성적확인_자료 폴더)는 그대로 남습니다. 업데이트가 끝나면 프로그램이 다시 열립니다.</p>
    <div class="row" style="justify-content:flex-end"><button class="btn" id="upPage">GitHub 페이지</button><button class="btn" data-close>나중에</button><button class="btn primary" id="upGo" ${u.url ? '' : 'disabled'}>지금 업데이트</button></div>`, (m, close) => {
    $('#upPage', m).onclick = () => openURL(u.page);
    $('#upGo', m).onclick = async () => {
      $('#upGo', m).disabled = true; $('#upGo', m).textContent = '내려받는 중…';
      try { await persist(); await api('/api/update/apply', { method: 'POST' }); $('#upGo', m).textContent = '다시 여는 중…'; setTimeout(() => { try { window.close(); } catch (e) { } document.body.innerHTML = '<div class="clay lock"><h2 class="h">업데이트 완료</h2><p class="note">새 창이 열렸습니다. 이 창은 닫아도 됩니다.</p></div>'; }, 2500); }
      catch (e) { toast(e.message, 6000); $('#upGo', m).disabled = false; $('#upGo', m).textContent = '지금 업데이트'; }
    };
  });
}

/* ---------- 저장 (실행 파일: 자료 폴더 / 브라우저: localStorage) ---------- */
async function writeEnv(env) {
  const s = JSON.stringify(env);
  if (API) await api('/api/save', { method: 'POST', body: s, headers: { 'Content-Type': 'application/json' } });
  else localStorage.setItem(LS, s);
}
async function loadEnv() {
  if (API) { const r = await api('/api/load'); const t = await r.text(); return t ? JSON.parse(t) : null; }
  try { return JSON.parse(localStorage.getItem(LS)); } catch (e) { return null; }
}
async function persist() {
  if (!DB) return;
  const env = KEY ? { enc: true, salt: SALT, iter: TEACHER_ITER, ...(await CRYPTO.enc(KEY, DB)) } : { enc: false, data: DB };
  try { await writeEnv(env); const s = $('#savestate'); if (s) s.textContent = '저장됨 ' + new Date().toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' }); }
  catch (e) { toast('저장 실패: ' + e.message + ' — 백업 파일을 내려받아 두세요.', 6000); }
}
let saveTimer; function save() { clearTimeout(saveTimer); const s = $('#savestate'); if (s) s.textContent = '저장 중…'; saveTimer = setTimeout(persist, 300); }
function migrate() {
  const d = defaultConfig();
  DB.settings = Object.assign({ school: '', teacher: '', model: 'claude-sonnet-5-5', apiKey: '', seteukBytes: 1500, aiMode: '' }, DB.settings || {});
  if (!DB.settings.aiMode) DB.settings.aiMode = DB.settings.apiKey ? 'api' : 'free';
  SCHOOL_LEVEL = DB.settings.level === 'middle' ? 'middle' : 'high';
  mobSet();
  DB.students = DB.students || {};
  DB.terms.forEach(t => {
    const c = t.config;
    c.round = Object.assign({}, d.round, { rk2: 0 }, c.round || {}); fixRankBasis(c); c.student = Object.assign({ show: {}, seconds: 60 }, d.student, c.student || {});
    c.student.show = c.student.show || {};
    c.cutoffs = c.cutoffs || d.cutoffs; c.cutoffsExam = c.cutoffsExam || {}; c.exams.forEach(x => { if (!c.cutoffsExam[x.key]) c.cutoffsExam[x.key] = Object.assign({}, c.cutoffs); }); c.minLevel = Object.assign({ on: false, pct: 40 }, c.minLevel || {}); c.achScale = +c.achScale === 3 ? 3 : 5; c.rankCuts = RANK_CUTS_FIXED.slice(); if (c.subjectNeis === '과목(학점)' || c.subjectNeis === c.subject) c.subjectNeis = ''; c.seteukContext = c.seteukContext || '';
    t.scores = t.scores || {}; t.status = t.status || {}; t.absent = t.absent || {}; t.refs = t.refs || {}; t.roster = t.roster || []; t.seteuk = t.seteuk || {};
  });
  if (!DB.terms.find(t => t.id === DB.currentTermId)) DB.currentTermId = DB.terms[0].id;
  Object.values(DB.students).forEach(s => { s.memos = s.memos || []; delete s.code; });
  DB.terms.forEach(t => t.config.areas.forEach(a => { if (a.method == null) a.method = ''; }));
}
const T = () => DB.terms.find(t => t.id === DB.currentTermId);
const termsSorted = () => [...DB.terms].sort((a, b) => a.year - b.year || a.sem - b.sem);
const sname = (sid) => (DB.students[sid] || {}).name || '?';

/* ---------- 시작 · 잠금 ---------- */
async function boot() {
  if (!window.crypto || !crypto.subtle) { document.body.innerHTML = '<div class="clay lock"><h2 class="h">지원되지 않는 브라우저</h2><p>최신 Chrome 또는 Edge에서 열어 주세요.</p></div>'; return; }
  if (API) { setInterval(() => { fetch('/api/ping', { headers: { 'X-Token': API } }).catch(() => { }); }, 4000); window.addEventListener('pagehide', () => { try { navigator.sendBeacon('/api/bye?t=' + encodeURIComponent(API)); } catch (e) { } }); setTimeout(() => checkUpdate(false), 1500); }
  let env;
  try { env = await loadEnv(); } catch (e) { app().innerHTML = `<div class="clay lock"><h2 class="h">자료를 읽지 못했습니다</h2><p class="note">${esc(e.message)}</p></div>`; return; }
  if (!env) { DB = newDB(); migrate(); await persist(); renderApp(); return; }
  if (env.enc) showLock(env, () => { renderApp(); setTimeout(mobCleanup, 3000); });
  else { DB = env.data; migrate(); renderApp(); setTimeout(mobCleanup, 3000); }
}
function showLock(env, after, title = '교사 비밀번호') {
  document.getElementById('kiosk-root').innerHTML = '';
  app().innerHTML = `<div class="clay lock"><h2 class="h">${esc(title)}</h2><div class="note">성적 자료가 암호화되어 있습니다. 교사 비밀번호를 입력하세요.</div>
  <form id="lf"><input type="password" id="lpw" autocomplete="current-password" placeholder="비밀번호"><div class="row between"><button class="btn primary" type="submit">열기</button><span id="lmsg" class="bad"></span></div></form>
  <details style="margin-top:18px"><summary class="note">비밀번호를 잊었어요</summary><div class="note">비밀번호 없이는 저장된 자료를 열 수 없습니다. 백업 파일이 있다면 초기화 후 [설정 → 데이터]에서 불러오세요.</div><button class="btn danger small" id="lreset">모든 자료 지우고 새로 시작</button></details></div>`;
  $('#lpw').focus();
  $('#lf').onsubmit = async (e) => {
    e.preventDefault(); $('#lmsg').textContent = '확인 중…';
    try {
      const k = await CRYPTO.derive($('#lpw').value, CRYPTO.unb64(env.salt), env.iter);
      const data = await CRYPTO.dec(k, env);
      DB = data; KEY = k; SALT = env.salt; migrate(); after();
    } catch (err) { $('#lmsg').textContent = '비밀번호가 올바르지 않습니다.'; }
  };
  $('#lreset').onclick = async () => { if (confirm('저장된 모든 성적·메모가 지워집니다. 정말 지울까요?') && prompt('확인을 위해 "삭제"라고 입력하세요') === '삭제') { DB = newDB(); KEY = null; SALT = null; migrate(); await persist(); location.reload(); } };
}
async function lockNow() { await persist(); DB = null; KEY = null; app().innerHTML = ''; showLock(await loadEnv(), () => renderApp()); }

/* ---------- 틀: 사이드바 ---------- */
const ICON = {
  view: '<circle cx="11" cy="11" r="7"></circle><path d="m20 20-4-4"></path>',
  counsel: '<rect x="3" y="3" width="8" height="10" rx="2"></rect><rect x="13" y="3" width="8" height="6" rx="2"></rect><rect x="13" y="11" width="8" height="10" rx="2"></rect><rect x="3" y="15" width="8" height="6" rx="2"></rect>',
  input: '<rect x="3" y="3" width="18" height="18" rx="4"></rect><path d="M3 9h18M9 3v18"></path>',
  output: '<path d="M6 9V3h12v6"></path><rect x="3" y="9" width="18" height="8" rx="2"></rect><path d="M7 14h10v7H7z"></path>',
  memo: '<path d="M4 20h4L19 9l-4-4L4 16z"></path>',
  check: '<path d="M22 10 12 5 2 10l10 5 10-5z"></path><path d="M6 12v5c3 2 9 2 12 0v-5"></path>',
  subject: '<path d="M4 5a2 2 0 0 1 2-2h12v16H6a2 2 0 0 0-2 2z"></path><path d="M4 21V5M8 7h6M8 11h6"></path>',
  settings: '<circle cx="12" cy="12" r="3"></circle><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2"></path>'
};
const TABS = [['view', '전체 성적 조회'], ['counsel', '학생별 조회'], ['input', '성적 입력'], ['output', '출력'], ['memo', '메모·세특'], ['check', '학생 확인'], ['subject', '과목 설정'], ['settings', '설정']];
const svg = (p, s = 20) => `<svg aria-hidden="true" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${p}</svg>`;
function renderApp() {
  const t = T(); const withList = UI.tab === 'memo' && t.roster.length;
  // 학생 목록 스크롤 위치 기억 (같은 과목·같은 반이면 그대로 둠)
  const pl = document.querySelector('#lc .items'), keepKey = t.id + '|' + UI.cls, keepTop = pl && UI._lcKey === keepKey ? pl.scrollTop : null;
  app().innerHTML = `<div class="shell"><aside class="clay side">
    <div class="logo"><div class="mark puff">${svg('<path d="M4 19V9M10 19V5M16 19v-7M22 19H2"></path>', 22).replace('currentColor', '#fff')}</div><div><div class="t h">성적 확인</div><div class="s">${esc(DB.settings.school || '성적 관리 프로그램')}</div></div></div>
    <div class="termrow"><select id="termSel" title="과목 고르기 · 과목 추가">${termsSorted().reverse().map(x => `<option value="${x.id}" ${x.id === t.id ? 'selected' : ''}>${esc(termLabel(x))}</option>`).join('')}<option value="__add">＋ 과목 추가…</option></select></div>
    ${TABS.map(([k, n]) => `<button class="nav ${UI.tab === k ? 'on' : ''}" data-tab="${k}">${svg(ICON[k])}${n}</button>`).join('')}
    <div class="grow"></div>
    ${UPDATE && UPDATE.newer ? `<button class="banner upd" id="updB">새 버전 ${esc(UPDATE.latest)}이 있어요.<br><b>눌러서 업데이트</b></button>` : ''}
    ${KEY ? '' : '<div class="banner">교사 비밀번호가 없어요.<br>[설정 → 보안]에서 정하면<br>자료가 암호화됩니다.</div>'}
    <div class="foot2"><div class="row" style="gap:6px;justify-content:center">
      <button class="ibtn" id="ghB" title="GitHub (내려받기·문의)" aria-label="GitHub 열기">${svg('<path d="M9 19c-4.3 1.4-4.3-2.5-6-3m12 5v-3.5c0-1 .1-1.4-.5-2 2.8-.3 5.5-1.4 5.5-6a4.6 4.6 0 0 0-1.3-3.2 4.2 4.2 0 0 0-.1-3.2s-1.1-.3-3.5 1.3a12.3 12.3 0 0 0-6.2 0C6.5 2.8 5.4 3.1 5.4 3.1a4.2 4.2 0 0 0-.1 3.2A4.6 4.6 0 0 0 4 9.5c0 4.6 2.7 5.7 5.5 6-.6.6-.6 1.2-.5 2V21"></path>', 17)}</button>
      <button class="ibtn" id="helpB" title="사용 설명서" aria-label="사용 설명서">${svg('<circle cx="12" cy="12" r="9"></circle><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6V14"></path><path d="M12 17.5h.01"></path>', 17)}</button>
      ${API ? `<button class="ibtn" id="updC" title="업데이트 확인" aria-label="업데이트 확인">${svg('<path d="M21 12a9 9 0 1 1-2.6-6.4"></path><path d="M21 3v6h-6"></path>', 17)}</button>` : ''}
      ${KEY ? `<button class="ibtn" id="lockBtn" title="잠그기" aria-label="잠그기">${svg('<rect x="4" y="11" width="16" height="10" rx="2"></rect><path d="M8 11V7a4 4 0 0 1 8 0v4"></path>', 17)}</button>` : ''}
    </div><div class="ver">v${APP_VERSION} · 만든 사람 ${APP_AUTHOR}</div><div class="ver" id="savestate"></div></div>
  </aside>${withList ? '<section class="clay listcol" id="lc"></section>' : ''}<div class="content" id="main"></div></div>`;
  $('#termSel').onchange = (e) => { if (e.target.value === '__add') { e.target.value = t.id; addSubject(); return; } const prevSid = UI.sid; DB.currentTermId = e.target.value; UI.cls = null; UI.sid = T().roster.some(x => x.sid === prevSid) ? prevSid : null; save(); renderApp(); };
  $$('.nav').forEach(b => b.onclick = () => { UI.tab = b.dataset.tab; renderApp(); });
  if (KEY) $('#lockBtn').onclick = lockNow;
  $('#ghB').onclick = () => openURL(`https://github.com/${APP_REPO}`);
  if ($('#updC')) $('#updC').onclick = () => checkUpdate(true);
  $('#helpB').onclick = () => openURL('https://hanidayo.github.io/schoolgrades/manual/');
  if ($('#updB')) $('#updB').onclick = () => showUpdate();
  if (withList) {
    renderListCol();
    const nl = document.querySelector('#lc .items'); UI._lcKey = t.id + '|' + UI.cls;
    if (nl) { if (keepTop != null) nl.scrollTop = keepTop; const on = nl.querySelector('.it.on'); if (on) { const a = on.offsetTop - nl.offsetTop, h = on.offsetHeight; if (a < nl.scrollTop || a + h > nl.scrollTop + nl.clientHeight) nl.scrollTop = a - nl.clientHeight / 2 + h / 2; } }
  }
  ({ view: renderView, counsel: renderCounsel, input: renderInput, output: renderOutput, memo: renderMemo, check: renderCheck, subject: renderSubject, settings: renderSettings })[UI.tab]();
}
function ensureSel() {
  const t = T(), list = rosterSorted(t); if (!list.length) return null;
  if (!UI.sid || !t.roster.find(e => e.sid === UI.sid)) UI.sid = list[0].sid;
  const cur = t.roster.find(e => e.sid === UI.sid); UI.cls = cur.cls; return cur;
}
function renderListCol() {
  const t = T(), R = computeTerm(t), list = rosterSorted(t), cls = classesOf(t); ensureSel();
  const inCls = list.filter(e => e.cls === UI.cls);
  $('#lc').innerHTML = `<div class="search"><input id="q" placeholder="학번·이름 검색  ( / )" autocomplete="off"><div class="sugg" id="sugg" hidden></div></div>
    <div class="seg dent">${cls.map(c => `<button data-c="${c}" class="${c === UI.cls ? 'on' : ''}">${c}반</button>`).join('')}</div>
    <div class="items">${inCls.map(e => { const r = R[e.sid]; const right = UI.tab === 'memo' ? `<span class="tag">메모 ${DB.students[e.sid].memos.filter(m => m.termId === t.id).length}</span>${refsOf(t, e.sid).length ? ` <span class="tag">자료 ${refsOf(t, e.sid).length}</span>` : ''}${t.seteuk[e.sid] ? ' <span class="tag A">초안</span>' : ''}` : (r.abs ? `<span class="tag ${r.abs}">${r.abs}</span>` : (r.any ? '<span class="tag">진행</span>' : '')); return `<button class="it ${e.sid === UI.sid ? 'on' : ''}" data-sid="${e.sid}"><span><span class="hb">${r.hb}</span><b>${esc(sname(e.sid))}</b></span><span>${right}</span></button>`; }).join('')}</div>`;
  $$('#lc .seg button').forEach(b => b.onclick = () => { UI.cls = +b.dataset.c; UI.sid = list.find(x => x.cls === UI.cls).sid; renderApp(); });
  $$('#lc .it').forEach(el => el.onclick = () => { UI.sid = el.dataset.sid; renderApp(); });
  bindSearch($('#q'), $('#sugg'));
  const on = $('#lc .it.on'); if (on) on.scrollIntoView({ block: 'nearest' });
}
function bindSearch(q, sg) {
  const t = T(), list = rosterSorted(t); let hits = [], idx = 0;
  const hb = (e) => hakbun(t.config, e);
  const go = (sid) => { UI.sid = sid; renderApp(); };
  const paint = () => { sg.hidden = !hits.length; sg.innerHTML = hits.map((e, i) => `<div class="${i === idx ? 'on' : ''}" data-sid="${e.sid}">${hb(e)} ${esc(sname(e.sid))}</div>`).join(''); $$('div', sg).forEach(d => d.onmousedown = () => go(d.dataset.sid)); };
  q.oninput = () => { const s = q.value.trim(); idx = 0; hits = !s ? [] : list.filter(e => hb(e).includes(s) || sname(e.sid).includes(s)).slice(0, 12); paint(); };
  q.onkeydown = (e) => {
    if (e.key === 'ArrowDown') { idx = Math.min(idx + 1, hits.length - 1); paint(); e.preventDefault(); }
    else if (e.key === 'ArrowUp') { idx = Math.max(idx - 1, 0); paint(); e.preventDefault(); }
    else if (e.key === 'Enter' && hits[idx]) go(hits[idx].sid);
    else if (e.key === 'Escape') { q.value = ''; hits = []; paint(); q.blur(); }
  };
  q.onblur = () => setTimeout(() => sg.hidden = true, 150);
}
function moveStudent(d) {
  const t = T(); ensureSel(); const inCls = rosterSorted(t).filter(e => e.cls === UI.cls);
  const i = inCls.findIndex(e => e.sid === UI.sid); const j = i + d;
  if (j < 0 || j >= inCls.length) { toast(d > 0 ? `${UI.cls}반 마지막 학생입니다` : `${UI.cls}반 첫 학생입니다`, 1200); return; }
  UI.sid = inCls[j].sid; renderApp();
}
document.addEventListener('keydown', (e) => {
  if (!DB || !['counsel', 'memo'].includes(UI.tab) || document.querySelector('.modal-bg') || document.querySelector('.pop-bg') || document.querySelector('.show')) return;
  const a = document.activeElement; if (a && /INPUT|TEXTAREA|SELECT/.test(a.tagName)) return;
  if (e.key === 'ArrowRight' || e.key === 'ArrowDown' || e.key === 'PageDown') { e.preventDefault(); moveStudent(1); }
  else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp' || e.key === 'PageUp') { e.preventDefault(); moveStudent(-1); }
  else if (e.key === '/') { e.preventDefault(); const q = $('#q'); q && q.focus(); }
});
function navRow(e, extra = '') {
  const t = T(); const inCls = rosterSorted(t).filter(x => x.cls === e.cls); const i = inCls.findIndex(x => x.sid === e.sid);
  return `<div class="navrow"><button class="puff arrow" id="prevB" aria-label="이전 학생">${svg('<path d="m15 18-6-6 6-6"></path>')}</button>
    <span class="dent pos">${e.cls}반 · ${i + 1} / ${inCls.length}</span><button class="puff arrow" id="nextB" aria-label="다음 학생">${svg('<path d="m9 18 6-6-6-6"></path>')}</button>
    <span class="note"><span class="kbd">←</span> <span class="kbd">→</span> 로 이동</span><div class="spacer"></div>${extra}</div>`;
}
function bindNav() { const p = $('#prevB'), n = $('#nextB'); if (p) p.onclick = () => moveStudent(-1); if (n) n.onclick = () => moveStudent(1); }

/* ======================= 전체 성적 조회 ======================= */
function rankBasisList(cfg) { return [['total', '학기말 환산'], ...cfg.exams.map(x => ['ex:' + x.key, x.name])]; }
function rankFor(t, R, basis) {
  const all = Object.values(R);
  const get = basis === 'total' ? (r => r.complete ? r.rankVal : null) : (r => { const x = r.exams.find(e => 'ex:' + e.key === basis); return x && !x.absent ? x.raw : null; });
  return rankBy(all, get, t.config.rankCuts);
}
function renderView() {
  const t = T(), cfg = t.config, m = $('#main');
  if (!t.roster.length) { m.innerHTML = emptyHelp(); bindEmpty(); return; }
  const R = computeTerm(t), cls = classesOf(t);
  const bases = rankBasisList(cfg); if (!bases.some(b => b[0] === UI.vBasis)) UI.vBasis = 'total';
  const bName = bases.find(b => b[0] === UI.vBasis)[1];
  const RK = rankFor(t, R, UI.vBasis), AC = achFor(t, R, UI.vBasis);
  const cols = [['hb', '학번'], ['name', '이름'], ...cfg.areas.map(a => ['a:' + a.id, `${a.name}<br><small class="muted">${fmt(a.max)}</small>`]), ['perf', `수행 합계<br><small class="muted">${fmt(cfg.areas.reduce((x, a) => x + (+a.max || 0), 0))}</small>`],
    ...cfg.exams.map(x => ['ex:' + x.key, `${x.name}<br><small class="muted">${fmt(x.max)}</small>`]), ['total', '학기말<br>환산'], ['abs', `성취도<br><small class="muted">${esc(bName)}</small>`], ['rank', `석차<br><small class="muted">${esc(bName)}</small>`], ['rel', `석차등급<br><small class="muted">${esc(bName)}</small>`]].filter(([c]) => !(isMiddle() && (c === 'rank' || c === 'rel')));
  const val = (r, k) => {
    if (k === 'hb') return +r.hb; if (k === 'name') return sname(r.sid); if (k === 'perf') return r.areas.some(a => a.score != null) ? r.perfSum : null;
    if (k === 'total') return r.complete ? r.total : null;
    if (k === 'abs') { const g = AC.map[r.sid]; return g ? 'ABCDE'.indexOf(g) : null; }
    if (k === 'rank' || k === 'rel') { const x = RK.map[r.sid]; return x ? x.rank : null; }
    if (k.startsWith('a:')) { const a = r.areas.find(x => x.id === k.slice(2)); return a ? a.score : null; }
    if (k.startsWith('ex:')) { const x = r.exams.find(e => e.key === k.slice(3)); return x ? x.raw : null; }
  };
  let list = Object.values(R).filter(r => (UI.vCls === 'all' || r.cls === +UI.vCls));
  const k = UI.vSort, dir = UI.vDir, desc = ['perf', 'total'].includes(k) || k.startsWith('a:') || k.startsWith('ex:');
  list.sort((p, q) => { const a = val(p, k), b = val(q, k); if (a == null && b == null) return +p.hb - +q.hb; if (a == null) return 1; if (b == null) return -1;
    const c = typeof a === 'string' ? a.localeCompare(b, 'ko') : a - b; return (desc ? -c : c) * dir || +p.hb - +q.hb; });
  // 화면에 보이는 순서가 커지는 쪽(오름차순)인지: 점수류는 큰 값이 위(내림)가 기본, 석차는 1등이 위(오름)가 기본
  const isAsc = desc ? dir < 0 : dir > 0;
  const cell = (r, k) => {
    if (k === 'hb') return r.hb;
    if (k === 'name') return `<button data-go="${r.sid}">${esc(sname(r.sid))}</button>${r.status ? `<span class="stag ${r.excluded ? 'ex' : ''}" title="${r.excluded ? '산출 제외' : ''}">${esc(r.status)}</span>` : ''}`;
    if (k === 'abs') { const g = AC.map[r.sid]; if (g) return `<span class="tag ${g}">${g}</span>`; if (r.excluded) return '<span class="tag">제외</span>'; const xa = isExam && r.exams.find(e => 'ex:' + e.key === UI.vBasis); if (xa && xa.absent) return '<span class="tag">결시</span>'; return r.any ? '<span class="tag">미확정</span>' : ''; }
    if (k === 'total') return r.complete ? fmt(r.totalR, cfg.round.decimals) : (r.any ? `<span class="muted">${fmt(r.total, 1)}</span>` : '');
    if (k === 'rank') { const x = RK.map[r.sid]; return x ? `${x.rank}<small class="muted">/${x.N}</small>` : ''; }
    if (k === 'rel') { const x = RK.map[r.sid]; return x ? `<span class="gtag g${x.rel}">${x.rel}</span>` : ''; }
    if (k.startsWith('ex:')) { const x = r.exams.find(e => e.key === k.slice(3)); const sc = (t.scores[r.sid] || {})['ex.' + x.key]; return (x.raw != null ? fmt(x.raw) : (sc ? `<span class="warn">${esc(sc)}</span>` : '')) + (x.absent ? ` <span class="stag" title="결시">${esc(x.absent)}</span>` : ''); }
    const v = val(r, k); return v == null ? '' : fmt(v);
  };
  const allR = Object.values(R).filter(r => !r.excluded), clsR = UI.vCls === 'all' ? null : allR.filter(r => r.cls === +UI.vCls);
  const avg = (k, arr) => { const xs = arr.map(r => k.startsWith('ex:') && (r.exams.find(e => e.key === k.slice(3)) || {}).absent ? null : val(r, k)).filter(x => typeof x === 'number'); return xs.length ? fmt(xs.reduce((a, b) => a + b, 0) / xs.length, 1) : ''; };
  const arrow = (c) => k !== c ? '' : `<span class="sarr ${isAsc ? 'asc' : 'desc'}" title="${isAsc ? '오름차순' : '내림차순'}">${isAsc ? '▲' : '▼'}</span>`;
  const unit = UI.vBasis === 'total' ? '점(환산)' : '점';
  const isExam = UI.vBasis !== 'total';
  const enrolled = Object.values(R).filter(r => !r.excluded).length;
  const den = isExam && DB.settings.denMode === 'all' ? enrolled : AC.N;
  const missing = isExam ? enrolled - AC.N : 0;
  const pc = (n) => den ? `${fmt(n / den * 100, 1)}%` : '–';
  const cc = AC.cut; const bMax = isExam ? (cfg.exams.find(x => 'ex:' + x.key === UI.vBasis) || { max: 100 }).max : 100; const pctOf = (v) => r6(v / bMax * 100);
  const LT = AC.letters, lastL = LT[LT.length - 1], prevL = LT[LT.length - 2];
  const achCards = LT.map(g => `<div class="ac ac-${g}${AC.N ? '' : ' empty'}"><div class="ah2"><b>${g}</b><small>${g === lastL ? `${fmt(cc[prevL])} 미만` : `${fmt(cc[g])} 이상`}</small></div><div class="ap h">${pc(AC.counts[g])}</div><div class="an2">${AC.counts[g]}명</div></div>`).join('')
    + (AC.minOn ? `<div class="ac ac-min${AC.N ? '' : ' empty'}"><div class="ah2"><b>미도달</b><small>${fmt(AC.minPct)}% 미만</small></div><div class="ap h">${pc(AC.under)}</div><div class="an2">${AC.under}명</div></div>` : '');
  const denSeg = isExam ? `<div class="seg dent small-seg" title="성취도 비율의 분모">${[['taken', '응시자 기준'], ['all', '수강자 전체 기준']].map(([v, n]) => `<button data-den="${v}" class="${(DB.settings.denMode || 'taken') === v ? 'on' : ''}">${n}</button>`).join('')}</div>` : '';
  const cutsHtml = `<section class="clay panel cutbox"><div class="row between"><div class="row"><h3 style="margin:0">${isMiddle() ? '성취도 기준' : '등급 기준'}</h3>
      <div class="seg dent">${bases.map(([v, n]) => `<button data-basis="${v}" class="${UI.vBasis === v ? 'on' : ''}">${esc(n)}</button>`).join('')}</div>${denSeg}
</div>
      <span class="note" style="white-space:nowrap">대상 ${RK.N}명${isExam ? ` / 수강자 ${enrolled}명${missing > 0 ? ` (결시·미입력 ${missing}명)` : ''}` : ''}${enrolled < t.roster.length ? ` · 학적변동 제외 ${t.roster.length - enrolled}명` : ''}${RK.avg != null ? ` · 평균 ${fmt(RK.avg, 1)}` : ''}${isExam ? ' · 참고용' : ''}</span></div>
      <div class="cutgrid" style="grid-template-columns:${isMiddle() ? '' : 'minmax(0,5fr) '}minmax(0,${LT.length + (AC.minOn ? 1 : 0)}fr)">${isMiddle() ? '' : `<div><div class="sub-h">석차등급 컷${RK.N ? '' : `<span class="warn" style="margin-left:10px;font-weight:700">${esc(bName)} 점수가 입력된 학생이 없습니다.</span>`}</div><div class="achs" style="grid-template-columns:repeat(5,minmax(0,1fr))">${RK.cuts.map(c => `<div class="ac g${c.g}${RK.N ? '' : ' empty'}"><div class="ah2"><b>${c.g}등급</b></div><div class="ap h">${c.min == null ? '–' : fmt(c.min, 2)}</div><div class="an2">${c.n}명</div></div>`).join('')}</div></div>`}
      <div><div class="sub-h">성취도 비율 <small>${isExam ? (DB.settings.denMode === 'all' ? '수강자 전체 대비' : '응시자 대비') + ' · ' : ''}${isMiddle() ? '중학교 고정 기준 (90·80·70·60)' : `[과목 설정]에서 ${esc(bName)} 분할점수 변경`}</small></div><div class="achs" style="grid-template-columns:repeat(${LT.length + (AC.minOn ? 1 : 0)},minmax(0,1fr))">${achCards}</div></div></div></section>`;
  m.innerHTML = pageHead('전체 성적 조회', `<div class="search" style="width:220px"><input id="vq" placeholder="학번·이름 찾기" value="${esc(UI.vQ)}" autocomplete="off"></div>
      <div class="seg dent">${[['all', '전체'], ...cls.map(c => [String(c), c + '반'])].map(([v, n]) => `<button data-vc="${v}" class="${String(UI.vCls) === v ? 'on' : ''}">${n}</button>`).join('')}</div>`, `${list.length}명 · 제목을 누르면 정렬, 다시 누르면 반대로 · 위 [등급 기준]에서 학기말·시험별 등급을 고를 수 있음 · 이름을 누르면 학생별 조회`)
    + cutsHtml
    + `<div class="clay stwrap"><table class="stbl"><thead><tr>${cols.map(([c, n]) => `<th data-sort="${c}" class="${k === c ? 'on' : ''}"><span class="thl">${n}</span>${arrow(c)}</th>`).join('')}</tr></thead>
      <tbody>${list.map(r => `<tr class="${r.excluded ? 'exrow' : ''}" data-q="${esc(r.hb + ' ' + sname(r.sid))}">${cols.map(([c]) => `<td class="${c === 'name' ? 'nm' : ''}">${cell(r, c)}</td>`).join('')}</tr>`).join('')}</tbody>
      <tfoot>${(clsR ? [[`${UI.vCls}반 평균`, clsR], ['전체 평균', allR]] : [['전체 평균', allR]]).map(([lb, arr]) => `<tr>${cols.map(([c], i) => `<td>${i === 0 ? '' : i === 1 ? lb : ['hb', 'name', 'abs', 'rank', 'rel'].includes(c) ? '' : avg(c, arr)}</td>`).join('')}</tr>`).join('')}</tfoot></table></div>`;
  $$('[data-sort]').forEach(th => th.onclick = (ev) => {
    const c = th.dataset.sort;
    if (UI.vSort === c) UI.vDir = -UI.vDir; else { UI.vSort = c; UI.vDir = 1; } renderView();
  });
  $$('[data-basis]').forEach(b => b.onclick = () => { UI.vBasis = b.dataset.basis; renderView(); });
  $$('[data-den]').forEach(b => b.onclick = () => { DB.settings.denMode = b.dataset.den; save(); renderView(); });
  $$('[data-vc]').forEach(b => b.onclick = () => { UI.vCls = b.dataset.vc; renderView(); });
  $$('[data-go]').forEach(b => b.onclick = () => { UI.sid = b.dataset.go; UI.tab = 'counsel'; renderApp(); });
  const q = $('#vq');
  // 한글 입력(조합) 중에 화면을 다시 그리면 자모가 깨지므로, 입력칸은 그대로 두고 표의 줄만 숨긴다
  const applyQ = () => { const v = UI.vQ || ''; $$('.stbl tbody tr').forEach(tr => { tr.style.display = !v || tr.dataset.q.includes(v) ? '' : 'none'; }); };
  q.oninput = () => { UI.vQ = q.value.trim(); applyQ(); }; applyQ();
}
/* ======================= 학생별 조회 (상담 대시보드) ======================= */
function counselExtra(t, R, sid, live) {
  const st = DB.students[sid]; const memos = [...st.memos].sort((a, b) => b.date.localeCompare(a.date));
  return `<section class="clay card"><h2 class="h">학기별 변화</h2>${chartTerms(sid)}</section>
    <section class="clay card"><h2 class="h">전체 분포 속 위치 <small>환산 합계</small></h2>${chartHist(R, sid)}</section>
    <section class="clay card" style="grid-column:1/-1"><h2 class="h">관찰 메모 <small>${memos.length}개</small></h2>${live ? '<div class="row" style="margin-bottom:8px"><input id="qmemo" style="flex:1" placeholder="빠른 메모 입력 후 Enter"><button class="btn" id="qmemoB">추가</button><button class="btn" id="toMemo">메모·세특 →</button></div>' : ''}
      ${memos.map(mm => `<div class="memo"><span class="d">${esc(mm.date)}</span><span class="c">${esc(mm.cat)}</span><span class="t">${esc(mm.text)}</span></div>`).join('') || '<div class="note">메모가 없습니다.</div>'}</section>`;
}
function renderCounsel() {
  const t = T(), m = $('#main'); const e = ensureSel();
  if (!e) { m.innerHTML = emptyHelp(); bindEmpty(); return; }
  const R = computeTerm(t), st = DB.students[e.sid];
  const cls = classesOf(t);
  m.innerHTML = navRow(e, `<div class="search" style="width:240px"><input id="q" placeholder="학번·이름 검색" autocomplete="off"><div class="sugg" id="sugg" hidden></div></div>
      <select id="cSel">${cls.map(c => `<option value="${c}" ${c === e.cls ? 'selected' : ''}>${c}반</option>`).join('')}</select>
      <button class="btn" id="counselB">상담 자료 인쇄</button><button class="btn" id="backB">전체 성적 조회</button>`)
    + renderDash(studentView(t, R[e.sid], st.name, { teacher: true, R }), { extra: counselExtra(t, R, e.sid, true), headBtn: `<button class="btn small" id="otherB">다른 과목 보기${(n => n ? ` <b>${n}</b>` : '')(DB.terms.filter(o => o !== t && o.roster.some(x => x.sid === e.sid)).length)}</button>` });
  bindNav(); bindSearch($('#q'), $('#sugg'));
  $('#cSel').onchange = (ev) => { const c = +ev.target.value; UI.sid = rosterSorted(t).find(x => x.cls === c).sid; renderApp(); };
  $('#counselB').onclick = () => printCounsel(e.sid);
  $('#otherB').onclick = () => otherSubjects(e.sid);
  $('#backB').onclick = () => { UI.tab = 'view'; renderApp(); };
  $('#toMemo').onclick = () => { UI.tab = 'memo'; renderApp(); };
  const addQ = () => { const tx = $('#qmemo').value.trim(); if (!tx) return; st.memos.push({ id: uid('m'), date: today(), termId: t.id, cat: '수업', text: tx }); save(); renderApp(); };
  $('#qmemoB').onclick = addQ; $('#qmemo').onkeydown = (ev) => { if (ev.key === 'Enter' && !ev.isComposing) addQ(); };
}
function emptyHelp() {
  return `<section class="clay panel" style="max-width:760px"><h3>시작하기</h3>
  <ol class="note" style="font-size:14px"><li>[과목 설정]에서 대상 학생 명렬을 넣고, 수행평가 영역·척도·반영 비율·분할점수를 확인합니다. (처음에는 예시 설정이 들어 있으니 과목에 맞게 고치세요)</li>
  <li>[성적 입력 → 불러오기]에서 수행평가 점수 엑셀을 불러오면 명단과 점수가 함께 들어옵니다.</li>
  <li>중간·기말 점수는 나이스 자료를 붙여넣거나 불러옵니다.</li>
  <li>[설정 → 보안]에서 교사 비밀번호를 정하면 자료가 암호화되고 학생 확인 모드를 쓸 수 있습니다.</li></ol>
  <div class="row"><button class="btn primary" id="eImp">엑셀 불러오기</button><button class="btn" id="eSet">과목 설정 열기</button></div></section>`;
}
function bindEmpty() { $('#eImp').onclick = () => openImporter(); $('#eSet').onclick = () => { UI.tab = 'subject'; renderApp(); }; }

/* ---------- 교사용 추가 그래프 ---------- */
function chartTerms(sid) {
  const ts = termsSorted().filter(t => t.roster.some(e => e.sid === sid));
  if (ts.length < 2) return `<div class="note">지금은 이번 학기 기록만 있습니다. [과목 추가]로 다음 학기·학년도 과목을 만들고 같은 학생을 등록하면 학기별 변화가 이어서 그려집니다.</div>`;
  const rows = ts.map(t => { const R = computeTerm(t); const r = R[sid]; const all = Object.values(R).filter(x => x.examsOk && x.perfOk && !x.excluded); return { label: `${t.year}-${t.sem}`, me: r && r.examsOk && r.perfOk ? r.total : null, avg: all.length ? all.reduce((a, b) => a + b.total, 0) / all.length : null, perf: r && r.perfOk ? r.perfSum / r.perfMax * 100 : null }; });
  return lineSVG(rows.map(x => x.label), [
    { name: '학기 평균', color: '#A9B0C8', dash: '7 7', values: rows.map(x => x.avg), r: 3.5 },
    { name: '수행 %', color: '#5CC9A7', values: rows.map(x => x.perf), r: 4 },
    { name: '환산 합계', color: '#6C8CFF', values: rows.map(x => x.me), label: true, tc: '#3550C8', w: 4.5 }
  ], { w: 640, h: 250 });
}
function chartHist(R, sid) {
  const vals = Object.values(R).filter(r => r.complete && !r.excluded).map(r => r.total); const me = R[sid];
  if (!vals.length) return '<div class="note">모든 점수가 입력된 학생이 생기면 분포가 그려집니다.</div>';
  const bins = Array(10).fill(0); vals.forEach(v => bins[Math.min(9, Math.floor(v / 10))]++);
  const W = 640, H = 250, L = 20, B = 34, Tp = 22, mx = Math.max(...bins); const bw = (W - L - 10) / 10;
  let s = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="환산 합계 분포" xmlns="http://www.w3.org/2000/svg">`;
  bins.forEach((c, i) => { const h = Math.max(c ? 6 : 0, c / mx * (H - B - Tp)); const my = me && me.complete && Math.min(9, Math.floor(me.total / 10)) === i; s += `<rect x="${L + i * bw + 5}" y="${H - B - h}" width="${bw - 10}" height="${h}" rx="10" fill="${my ? '#6C8CFF' : '#CDD3E6'}"/><text x="${L + i * bw + bw / 2}" y="${H - B + 20}" font-size="12.5" text-anchor="middle" fill="#5E6584">${i * 10}~</text>${c ? `<text x="${L + i * bw + bw / 2}" y="${H - B - h - 6}" font-size="13" font-weight="700" text-anchor="middle" fill="#3F4666">${c}</text>` : ''}`; });
  return s + `</svg><div class="note">${me && me.complete ? `이 학생 ${fmt(me.totalR, 1)}점 (파란 막대) · ` : ''}대상 ${vals.length}명</div>`;
}

/* ======================= 성적 입력 ======================= */
function gridCols(cfg) {
  const cols = []; // {key, label, group, mark}
  cfg.areas.forEach(a => {
    if (a.type === 'direct') cols.push({ key: a.id + '.score', label: '점수', group: a.name, max: a.max });
    else a.items.forEach(it => cols.push({ key: itemKey(a, it), label: it.name, group: a.name, mark: a.type === 'deduct', marks: Object.keys(it.marks || {}), max: it.max }));
  });
  cfg.exams.forEach(ex => cols.push({ key: examKey(ex), label: ex.name, group: '정기고사', max: ex.max }));
  return cols;
}
function pageHead(title, right = '', sub = '') { return `<div class="pagehead"><div><h1 class="h">${title}</h1>${sub ? `<div class="sub">${sub}</div>` : ''}</div><div class="spacer"></div>${right}</div>`; }
function subSeg(key, items) { return `<div class="seg dent" data-seg="${key}">${items.map(([k, n]) => `<button data-v="${k}" class="${UI[key] === k ? 'on' : ''}">${n}</button>`).join('')}</div>`; }
function bindSeg() { $$('[data-seg] button').forEach(b => b.onclick = () => { UI[b.closest('[data-seg]').dataset.seg] = b.dataset.v; renderApp(); }); }
function renderInput() {
  if (UI.inSub === 'import') return renderImportHub();
  if (UI.inSub === 'status') return renderStatus();
  const t = T(), cfg = t.config, cls = classesOf(t);
  if (UI.gridCls !== 'all' && !cls.includes(+UI.gridCls)) UI.gridCls = 'all';
  const rows = rosterSorted(t).filter(e => UI.gridCls === 'all' || e.cls === +UI.gridCls);
  const cols = gridCols(cfg);
  const groups = []; cols.forEach(c => { const g = groups[groups.length - 1]; if (g && g.name === c.group) g.n++; else groups.push({ name: c.group, n: 1 }); });
  const marks = [...new Set(cfg.areas.filter(a => a.type === 'deduct').flatMap(a => a.items.flatMap(it => Object.keys(it.marks || {}))))];
  $('#main').innerHTML = pageHead('성적 입력', subSeg('inSub', [['grid', '성적표'], ['status', '결시·학적변동'], ['import', '불러오기 · 나이스 자료']])) + `<div class="row between"><div class="row">
      <select id="gcls"><option value="all">전체 반</option>${cls.map(c => `<option value="${c}" ${String(c) === String(UI.gridCls) ? 'selected' : ''}>${c}반</option>`).join('')}</select>
      <button class="btn" id="addB">학생 추가</button>${isMiddle() ? '' : `<label class="btn" style="font-weight:600"><input type="checkbox" id="minOn" ${cfg.minLevel && cfg.minLevel.on ? 'checked' : ''}> 최성보(최소 성취수준 보장) 과목</label>`}</div>
      <div class="note">엑셀에서 여러 칸을 복사해 붙여넣으면 아래·오른쪽으로 채워집니다 · Enter = 아래 칸 · 기호는 목록에서 선택 · 이름 클릭 = 학생 정보 수정 · 만점을 넘는 값은 빨간색</div></div>
    ${rows.length ? `<div class="clay gridwrap"><table class="grid" id="grid"><thead><tr><th rowspan="2">학번</th><th rowspan="2">이름</th>
      ${groups.map(g => `<th colspan="${g.n + (cfg.areas.find(a => a.name === g.name) ? 1 : 0)}" class="grp">${esc(g.name)}</th>`).join('')}
      <th rowspan="2">수행<br>합계</th><th rowspan="2">환산<br>합계</th><th rowspan="2">성취도</th>${isMiddle() ? '' : '<th rowspan="2">석차<br>등급</th>'}</tr>
      <tr>${groups.map(g => { const a = cfg.areas.find(x => x.name === g.name); return cols.filter(c => c.group === g.name).map(c => `<th>${esc(c.label)}${c.max ? `<br><small class="muted">${fmt(c.max)}</small>` : ''}</th>`).join('') + (a ? `<th>점수<br><small class="muted">${fmt(a.max)}</small></th>` : ''); }).join('')}</tr></thead>
      <tbody>${rows.map(e => `<tr data-sid="${e.sid}"><td class="ro">${hakbun(cfg, e)}</td><td class="nm" data-edit="${e.sid}">${esc(sname(e.sid))}</td>
        ${groups.map(g => { const a = cfg.areas.find(x => x.name === g.name); return cols.filter(c => c.group === g.name).map(c => { const v = (t.scores[e.sid] || {})[c.key] ?? ''; return c.mark ? `<td><select data-k="${c.key}">${['', ...c.marks].map(mk => `<option value="${esc(mk)}" ${String(v) === mk ? 'selected' : ''}>${esc(mk || '·')}</option>`).join('')}${v !== '' && !c.marks.includes(String(v)) ? `<option selected>${esc(v)}</option>` : ''}</select></td>` : `<td><input data-k="${c.key}" value="${esc(v)}" inputmode="decimal" data-max="${c.max ?? ''}"></td>`; }).join('') + (a ? `<td class="ro" data-c="a:${a.id}"></td>` : ''); }).join('')}
        <td class="ro" data-c="perf"></td><td class="ro total" data-c="total"></td><td class="ro" data-c="abs"></td>${isMiddle() ? '' : '<td class="ro" data-c="rel"></td>'}</tr>`).join('')}</tbody></table></div>
      ` : '<div class="clay panel note">학생이 없습니다. [불러오기]에서 엑셀을 불러오거나 학생을 추가하세요.</div>'}`;
  bindSeg();
  $('#gcls').onchange = (e) => { UI.gridCls = e.target.value; renderInput(); };
  $('#addB').onclick = () => editStudent(null);
  if ($('#minOn')) $('#minOn').onchange = (e) => { cfg.minLevel = Object.assign({ on: false, pct: 40 }, cfg.minLevel || {}); cfg.minLevel.on = e.target.checked; save(); toast(e.target.checked ? `최소성취수준(${cfg.minLevel.pct}% 미만) 미도달 비율을 전체 성적 조회에 표시합니다` : '최소성취수준 표시를 껐습니다'); };
  const grid = $('#grid'); if (!grid) return;
  updateComputed();
  const cells = (tr) => $$('input,select', tr);
  const check = (el) => { const mx = +el.dataset.max, v = num(el.value); el.style.color = (el.tagName === 'INPUT' && el.value.trim() !== '' && (v == null ? !/인정|결시|결석|미응시/.test(el.value) : (mx && (v < 0 || v > mx)))) ? 'var(--bad)' : ''; };
  $$('input', grid).forEach(check);
  grid.addEventListener('change', (ev) => { const el = ev.target; if (!el.dataset.k) return; setScore(el.closest('tr').dataset.sid, el.dataset.k, el.value); check(el); updateComputed(); });
  grid.addEventListener('keydown', (ev) => {
    const el = ev.target; if (!el.dataset || !el.dataset.k) return;
    const tr = el.closest('tr'); const ci = cells(tr).indexOf(el);
    const go = (dr) => { const trs = $$('tbody tr', grid); const ri = trs.indexOf(tr) + dr; if (trs[ri]) { const x = cells(trs[ri])[ci]; x.focus(); if (x.select) x.select(); } };
    if (ev.key === 'Enter' || (ev.key === 'ArrowDown' && el.tagName === 'INPUT')) { ev.preventDefault(); if (el.tagName === 'INPUT') { setScore(tr.dataset.sid, el.dataset.k, el.value); check(el); updateComputed(); } go(1); }
    else if (ev.key === 'ArrowUp' && el.tagName === 'INPUT') { ev.preventDefault(); go(-1); }
  });
  grid.addEventListener('paste', (ev) => {
    const el = ev.target; if (!el.dataset || !el.dataset.k) return;
    const txt = (ev.clipboardData || window.clipboardData).getData('text');
    ev.preventDefault();
    const mat = txt.replace(/\r/g, '').replace(/\n+$/, '').split('\n').map(l => l.split('\t'));
    const trs = $$('tbody tr', grid); const r0 = trs.indexOf(el.closest('tr')); const c0 = cells(el.closest('tr')).indexOf(el);
    let n = 0;
    mat.forEach((line, i) => { const tr = trs[r0 + i]; if (!tr) return; const cs = cells(tr); line.forEach((val, j) => { const x = cs[c0 + j]; if (!x) return; let v = val.trim();
      if (x.tagName === 'SELECT') { v = normMark(v); if (v && !$$('option', x).some(o => o.value === v)) { const o = document.createElement('option'); o.value = o.textContent = v; x.appendChild(o); } }
      x.value = v; setScore(tr.dataset.sid, x.dataset.k, v); if (x.tagName === 'INPUT') check(x); n++; }); });
    updateComputed(); if (n > 1) toast(`${n}칸을 붙여넣었습니다`);
  });
  $$('td[data-edit]', grid).forEach(td => td.onclick = () => editStudent(td.dataset.edit));
}
function dropify(el, onFile) {
  el.classList.add('drop');
  el.addEventListener('dragover', (e) => { e.preventDefault(); el.classList.add('over'); });
  el.addEventListener('dragleave', (e) => { if (!el.contains(e.relatedTarget)) el.classList.remove('over'); });
  el.addEventListener('drop', (e) => { e.preventDefault(); el.classList.remove('over'); const fs = [...(e.dataTransfer.files || [])]; if (fs.length) onFile(fs); });
}
// 창 밖으로 떨어뜨린 파일이 열려 버리지 않도록
window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', (e) => e.preventDefault());
function renderImportHub() {
  const t = T(), cfg = t.config;
  $('#main').innerHTML = pageHead('성적 입력', subSeg('inSub', [['grid', '성적표'], ['status', '결시·학적변동'], ['import', '불러오기 · 나이스 자료']])) + `<div style="display:flex;flex-direction:column;gap:16px">
    <section class="clay lrow" id="d1"><div class="lt"><span class="lh">수행평가 엑셀</span><p class="note">반·번호·이름과 항목 점수를 열 제목으로 찾아 넣습니다. 명단에 없는 학생은 새로 추가됩니다. 파일을 여기에 끌어다 놓아도 됩니다.</p></div><label class="btn primary">파일 고르기<input type="file" id="i1" accept=".xlsx,.csv,.txt,.tsv" hidden></label><button class="btn" id="i1p">표 붙여넣기</button></section>
    <section class="clay lrow" id="d2"><div class="lt"><span class="lh">나이스 정기고사 점수</span><p class="note">나이스 <b>[정기시험조회/통계 → 정기시험조회 → 교과목별일람표조회-전체학급]</b>에서 내려받은 엑셀을 그대로 넣으세요. 고사(중간·기말)와 만점을 자동으로 읽습니다. 끌어다 놓기 가능.</p></div><label class="btn primary">일람표 파일 고르기<input type="file" id="i2" accept=".xlsx,.csv" hidden></label></section>
    <section class="clay lrow" id="d4"><div class="lt"><span class="lh">나이스 수행평가 점수</span><p class="note">나이스에 등록된 수행평가 <b>영역 점수</b>를 넣습니다. 나이스에서 내려받은 <b>수행평가 일괄등록 양식</b>(과목·반·번호·성명·영역 열)이나 반×번호 일람표 엑셀을 그대로 넣으세요. 영역 제목이 [과목 설정]의 나이스 영역명과 같으면 자동으로 연결됩니다. 세부 항목 점수가 없는 학생은 이 영역 점수로 계산합니다. 끌어다 놓기 가능.</p></div><label class="btn primary">파일 고르기<input type="file" id="i6" accept=".xlsx,.csv" hidden></label></section>
    <section class="clay lrow" id="d5"><div class="lt"><span class="lh">모바일 수정 내용</span><p class="note">모바일 화면에서 고친 점수 파일(.sge)입니다. 항목별로 확인한 뒤 반영합니다. 끌어다 놓기 가능.</p></div><label class="btn">파일 고르기<input type="file" id="i7" accept=".sge" hidden></label></section>
    <section class="clay lrow" id="d3"><div class="lt"><span class="lh">학생 명단</span><p class="note">반·번호·이름만 있는 명단 파일이나 표를 불러옵니다. 한 명씩 넣으려면 [학생 추가].</p></div><label class="btn">파일 고르기<input type="file" id="i4" accept=".xlsx,.csv,.txt,.tsv" hidden></label><button class="btn" id="i4p">표 붙여넣기</button><button class="btn" id="i5">학생 추가</button></section></div>`;
  bindSeg();
  const any = (fs) => importFile(fs[0]);
  $('#i1').onchange = (e) => any(e.target.files); $('#i4').onchange = (e) => any(e.target.files);
  $('#i2').onchange = (e) => pickNeisExam(e.target.files[0]);
  $('#i6').onchange = (e) => any(e.target.files); dropify($('#d4'), any);
  $('#i1p').onclick = () => openImporter(true); $('#i4p').onclick = () => openImporter(true); $('#i5').onclick = () => editStudent(null);
  $('#i7').onchange = (e) => e.target.files[0] && importEdits(e.target.files[0]); dropify($('#d5'), (fs) => importEdits(fs[0]));
  dropify($('#d1'), any); dropify($('#d3'), any); dropify($('#d2'), (fs) => pickNeisExam(fs[0]));
}
async function importFile(file) {
  if (/\.sge$/i.test(file.name)) { importEdits(file); return; }
  try { const sh = await XIO.readAny(file); const ni = parseNeisExam(sh); if (ni) { neisExamDialog(ni); return; } openImporter(false, sh); }
  catch (err) { toast(err.message, 5000); }
}
function setScore(sid, k, val) {
  const t = T(); const s = (t.scores[sid] = t.scores[sid] || {});
  val = String(val).trim(); if (val === '') delete s[k]; else s[k] = isNaN(+val) ? normMark(val) : +val; save();
}
function updateComputed() {
  const t = T(), R = computeTerm(t);
  $$('#grid tbody tr').forEach(tr => {
    const r = R[tr.dataset.sid]; if (!r) return;
    r.areas.forEach(a => { const td = $(`td[data-c="a:${a.id}"]`, tr); if (td) td.innerHTML = a.score == null ? '' : `<b>${fmt(a.score)}</b>${a.band ? ` <small class="muted">${a.band}</small>` : ''}${a.fromScore ? ' <small class="muted" title="세부 항목 없이 영역 점수로 입력됨">영역</small>' : ''}`; });
    $('td[data-c="perf"]', tr).textContent = r.areas.some(a => a.score != null) ? fmt(r.perfSum) : '';
    $('td[data-c="total"]', tr).textContent = r.any ? fmt(r.complete ? r.totalR : r.total, r.complete ? t.config.round.decimals : 2) : '';
    $('td[data-c="abs"]', tr).innerHTML = r.abs ? `<span class="tag ${r.abs}">${r.abs}</span>` : '';
    const relTd = $('td[data-c="rel"]', tr); if (relTd) relTd.textContent = r.rel ? r.rel : '';
    tr.classList.toggle('inc', !r.complete);
  });
}
function ensureStudent(t, cls, no, name) {
  let e = t.roster.find(x => x.cls === cls && x.no === no);
  if (e) return { e, created: false };
  let sid = findStudentSid(t, cls, no, name);
  if (!sid) { sid = uid('s'); DB.students[sid] = { sid, name, memos: [] }; }
  e = { sid, cls, no }; t.roster.push(e); return { e, created: true };
}
function editStudent(sid) {
  const t = T(); const e = sid ? t.roster.find(x => x.sid === sid) : null;
  modal(`<h2>${e ? '학생 정보 수정' : '학생 추가'}</h2><div class="form-grid"><label>반<input type="number" id="es-c" value="${e ? e.cls : (UI.gridCls !== 'all' ? UI.gridCls : '')}"></label><label>번호<input type="number" id="es-n" value="${e ? e.no : ''}"></label><label>이름<input id="es-nm" value="${e ? esc(sname(sid)) : ''}"></label></div>
   <div class="row between" style="margin-top:14px"><div>${e ? '<button class="btn danger" id="es-del">이 학기 명단에서 삭제</button>' : ''}</div><div class="row"><button class="btn" data-close>취소</button><button class="btn primary" id="es-ok">저장</button></div></div>`, (m, close) => {
    $('#es-ok', m).onclick = () => {
      const c = +$('#es-c', m).value, n = +$('#es-n', m).value, nm = $('#es-nm', m).value.trim();
      if (!c || !n || !nm) { toast('반·번호·이름을 모두 입력하세요'); return; }
      const dup = t.roster.find(x => x.cls === c && x.no === n && (!e || x.sid !== e.sid)); if (dup) { toast('같은 반·번호 학생이 이미 있습니다'); return; }
      if (e) { e.cls = c; e.no = n; DB.students[e.sid].name = nm; } else ensureStudent(t, c, n, nm);
      save(); close(); renderApp();
    };
    if (e) {
      $('#es-del', m).onclick = () => { if (!confirm(`${sname(sid)} 학생을 이 학기 명단과 점수에서 삭제할까요? (메모는 남습니다)`)) return; t.roster = t.roster.filter(x => x.sid !== sid); delete t.scores[sid]; save(); close(); renderApp(); };
    }
  });
}

/* ---------- 나이스 정기시험 교과목별 일람표 (열 = 반, 행 = 번호) ---------- */
function parseNeisExam(sheets) {
  for (const sh of sheets) {
    const rows = sh.rows; const hr = rows.findIndex(r => r && normH(r[0]) === '반번호'); if (hr < 0) continue;
    const head = rows[hr]; const cols = []; head.forEach((v, c) => { if (c > 0 && num(v) != null) cols.push([c, num(v)]); });
    const info = { exam: '', max: null, subject: '', cells: [], text: '' };
    rows.slice(0, hr).forEach(r => (r || []).forEach(v => { const t = String(v ?? ''); info.text += ' ' + t; let m;
      if ((m = /고사\s*:\s*(\S+)/.exec(t))) info.exam = m[1]; if ((m = /만점\s*:\s*([\d.]+)/.exec(t))) info.max = +m[1]; if ((m = /교과목\s*:\s*(\S+)/.exec(t))) info.subject = m[1]; }));
    for (let i = hr + 1; i < rows.length; i++) {
      const r = rows[i] || []; const no = num(r[0]); if (no == null) break;
      cols.forEach(([c, cls]) => { const v = r[c]; if (v == null || String(v).trim() === '') return; info.cells.push({ cls, no, v: typeof v === 'number' ? v : String(v).trim() }); });
    }
    info.classes = cols.map(x => x[1]);
    return info;
  }
  return null;
}
function neisExamDialog(info) {
  const t = T(), cfg = t.config;
  const txt = normH(info.text);
  const areaGuess = cfg.areas.find(a => (a.neisName && txt.includes(normH(a.neisName))) || txt.includes(normH(a.name)));
  const exGuess = info.exam ? cfg.exams.find(x => normH(info.exam).includes(normH(x.name).replace('고사', '')) || normH(x.name).includes(normH(info.exam))) : null;
  const guess = exGuess ? 'ex.' + exGuess.key : areaGuess ? areaGuess.id + '.score' : 'ex.' + cfg.exams[0].key;
  const guessMax = guess.startsWith('ex.') ? (cfg.exams.find(x => 'ex.' + x.key === guess) || {}).max : (cfg.areas.find(a => a.id + '.score' === guess) || {}).max;
  const targets = [...cfg.exams.map(x => ['ex.' + x.key, `정기고사 · ${x.name} (만점 ${fmt(x.max)})`]), ...cfg.areas.map(a => [a.id + '.score', `수행평가 · ${a.name} 영역 점수 (만점 ${fmt(a.max)})`])];
  const inRoster = info.cells.filter(c => t.roster.some(e => e.cls === c.cls && e.no === c.no));
  const notRosterCls = [...new Set(info.cells.filter(c => !t.roster.some(e => e.cls === c.cls)).map(c => c.cls))];
  const status = inRoster.filter(c => typeof c.v !== 'number');
  modal(`<h2>나이스 점수 불러오기</h2>
    <div class="form-grid" style="grid-template-columns:repeat(3,minmax(0,1fr))"><label>파일의 평가<input value="${esc(info.exam || (areaGuess ? areaGuess.neisName || areaGuess.name : '알 수 없음'))}" disabled></label><label>교과목<input value="${esc(info.subject || '-')}" disabled></label>
    <label>넣을 칸<select id="ne-ex">${targets.map(([k, n]) => `<option value="${k}" ${k === guess ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></label></div>
    <div class="clay panel" style="margin-top:14px;box-shadow:none;background:var(--bg)">
      <p style="margin:0 0 6px">명단과 맞는 학생 <b>${inRoster.length}</b>명 (점수 ${inRoster.length - status.length}명${status.length ? `, 상태 표시 ${status.length}명` : ''})</p>
      ${notRosterCls.length ? `<p class="note" style="margin:0 0 6px">명단에 없는 반은 건너뜁니다: ${notRosterCls.join(', ')}반</p>` : ''}
      ${info.max && guessMax != null && info.max !== +guessMax ? `<p class="warn" style="margin:0 0 6px">파일 만점(${fmt(info.max)})과 설정 만점이 다릅니다. [과목 설정]에서 확인하세요.</p>` : ''}
      ${status.length ? `<p class="note" style="margin:0">${status.map(c => `${c.cls}반 ${c.no}번 ${esc(c.v)}`).join(' · ')}<br>전출·자퇴는 건너뛰고, 인정결 등은 그대로 적어 두며 합계는 '미확정'으로 남습니다(인정점은 나이스 처리 후 다시 불러오세요).</p>` : ''}
    </div>
    <div class="row" style="justify-content:flex-end;margin-top:14px"><button class="btn" data-close>취소</button><button class="btn primary" id="ne-go">불러오기</button></div>`, (m, close) => {
    $('#ne-go', m).onclick = () => {
      const k = $('#ne-ex', m).value; let n = 0, skip = 0;
      inRoster.forEach(c => {
        const e = t.roster.find(x => x.cls === c.cls && x.no === c.no); const sc = (t.scores[e.sid] = t.scores[e.sid] || {});
        if (typeof c.v === 'number') { sc[k] = c.v; n++; } else if (/전출|자퇴|전학/.test(c.v)) skip++; else { sc[k] = c.v; n++; }
      });
      save(); close(); toast(`${n}명 점수를 넣었습니다${skip ? ` (전출·자퇴 ${skip}명 제외)` : ''}`); renderApp();
    };
  });
}
async function pickNeisExam(file) {
  try { const sh = await XIO.readAny(file); const info = parseNeisExam(sh); if (!info) { toast('나이스 교과목별 일람표 형식이 아닙니다 (“반번호” 칸을 찾지 못함)', 4000); return; } neisExamDialog(info); }
  catch (err) { toast(err.message, 5000); }
}

/* ---------- 불러오기 ---------- */
const normH = (s) => String(s ?? '').replace(/\s+/g, '').trim();
function findBlocks(rows) {
  const isHead = (r) => { const h = (r || []).map(normH); return (h.includes('번호') && (h.includes('이름') || h.includes('성명'))) || (h.includes('학번') && (h.includes('이름') || h.includes('성명'))); };
  const heads = []; rows.forEach((r, i) => { if (isHead(r)) heads.push(i); });
  if (!heads.length) return [{ head: 0, rows: rows.slice(1).map((r, k) => ({ r, i: k + 1 })) }];
  return heads.map((h, k) => ({ head: h, rows: rows.slice(h + 1, heads[k + 1] ?? rows.length).map((r, j) => ({ r, i: h + 1 + j })) }));
}
function targetOptions(cfg) {
  const o = [['', '— 무시 —'], ['hb', '학번'], ['cls', '반'], ['no', '번호'], ['name', '이름']];
  cfg.areas.forEach(a => { if (a.type === 'direct') o.push([a.id + '.score', `${a.name} 점수`]); else { a.items.forEach(it => o.push([itemKey(a, it), `${a.name} · ${it.name}`])); o.push([a.id + '.score', `${a.name} 영역 점수 (나이스 등)`]); } });
  cfg.exams.forEach(ex => o.push([examKey(ex), ex.name]));
  return o;
}
function guessTarget(cfg, h) {
  const n = normH(h); if (!n) return '';
  if (n === '학번') return 'hb'; if (n === '반') return 'cls'; if (n === '번호') return 'no'; if (n === '이름' || n === '성명') return 'name';
  for (const a of cfg.areas) {
    if (n === normH(a.neisName) || (a.type === 'direct' && n === normH(a.name))) return a.id + '.score';
    for (const it of (a.items || [])) if (n === normH(it.name)) return itemKey(a, it);
  }
  for (const ex of cfg.exams) { const en = normH(ex.name); if (n === en || n.includes(en) || n.includes(en.replace('고사', '')) || en.includes(n) && n.length >= 2) return examKey(ex); }
  return '';
}
function openImporter(pasteMode, preSheets) {
  const t = T(), cfg = t.config;
  modal(`<h2>성적·명단 불러오기</h2>
    ${pasteMode || preSheets ? '' : '<label class="dropzone" id="imdz"><b>여기에 파일을 끌어다 놓거나 눌러서 고르세요</b><br><span class="note">xlsx · csv 파일 · 예전 .xls는 엑셀에서 [다른 이름으로 저장 → Excel 통합 문서(.xlsx)]로 바꿔 주세요</span><input type="file" id="imf" accept=".xlsx,.csv,.txt,.tsv" hidden></label>'}
    ${pasteMode ? '<textarea id="imt" rows="7" placeholder="엑셀이나 나이스 화면에서 제목 줄(반·번호·이름·점수…)까지 함께 복사해서 붙여넣으세요"></textarea><button class="btn" id="imtB" style="margin-top:6px">읽기</button>' : ''}
    <div id="imBody"></div>
    <div class="row between" style="margin-top:14px"><span class="note" id="imInfo"></span><div class="row"><button class="btn" data-close>닫기</button><button class="btn primary" id="imGo" disabled>가져오기</button></div></div>`, (m, close) => {
    let sheets = null;
    const load = (sh) => { sheets = sh.map(s => ({ ...s, blocks: findBlocks(s.rows) })); drawMap(); };
    const fromFile = async (f) => { try { const sh = await XIO.readAny(f); const ni = parseNeisExam(sh); if (ni) { close(); neisExamDialog(ni); return; } load(sh); } catch (err) { $('#imBody', m).innerHTML = `<p class="bad">${esc(err.message)}</p>`; } };
    if (preSheets) load(preSheets);
    else if (!pasteMode) { dropify($('#imdz', m), (fs) => fromFile(fs[0])); $('#imf', m).onchange = (e) => fromFile(e.target.files[0]); }
    if (pasteMode) $('#imtB', m).onclick = () => { const sh = [{ name: '붙여넣기', rows: XIO.parseDelimited($('#imt', m).value) }]; const ni = parseNeisExam(sh); if (ni) { close(); neisExamDialog(ni); return; } load(sh); };
    function drawMap() {
      const opts = targetOptions(cfg);
      // 점수 열(제목으로 자동 연결된 열)에 값이 3개 이상 있는 시트만 기본 선택
      sheets.forEach(s => {
        const h = s.rows[s.blocks[0].head] || []; const sc = [];
        h.forEach((x, i) => { const g = guessTarget(cfg, x); if (g && !['hb', 'cls', 'no', 'name'].includes(g)) sc.push(i); });
        let n = 0; s.blocks.forEach(b => b.rows.forEach(({ r }) => sc.forEach(i => { if (r0(r[i])) n++; })));
        s.use = n >= 3 || sheets.length === 1;
      });
      const first = sheets.find(s => s.use) || sheets[0];
      const head = first.rows[first.blocks[0].head] || []; const width = Math.max(head.length, ...first.blocks[0].rows.slice(0, 10).map(x => x.r.length));
      const map = []; for (let i = 0; i < width; i++) map[i] = guessTarget(cfg, head[i]);
      const preview = first.blocks[0].rows.filter(x => x.r.some(v => v !== undefined && v !== '')).slice(0, 8);
      $('#imBody', m).innerHTML = `${sheets.length > 1 ? `<h3 style="font-size:14px;margin:12px 0 6px">가져올 시트</h3><div class="pill-row">${sheets.map((s, i) => `<label><input type="checkbox" data-sh="${i}" ${s.use ? 'checked' : ''}>${esc(s.name)} <small class="muted">${s.blocks.length}개 표</small></label>`).join('')}</div><div class="note">점수가 비어 있는 시트(다른 선생님 반 등)는 자동으로 해제했습니다.</div>` : ''}
        <h3 style="font-size:14px;margin:12px 0 6px">열 연결 <small class="muted">— 제목을 보고 자동으로 맞췄습니다. 계산 열(합계·척도·영역 점수)은 무시해도 프로그램이 다시 계산합니다.</small></h3>
        <div class="imp-tbl"><table><tr>${map.map((v, i) => `<th>${XIO.numToCol(i)}<br><select data-col="${i}">${opts.map(([k, n]) => `<option value="${k}" ${k === v ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></th>`).join('')}</tr>
        <tr>${map.map((v, i) => `<td><b>${esc(String(head[i] ?? '').replace(/\n/g, ' '))}</b></td>`).join('')}</tr>
        ${preview.map(({ r }) => `<tr>${map.map((v, i) => `<td>${esc(r[i] ?? '')}</td>`).join('')}</tr>`).join('')}</table></div>
        <div style="margin-top:10px" class="note"><label><input type="checkbox" id="opKeep" checked> 빈 칸은 기존 값을 그대로 둠</label><br>
        <label><input type="checkbox" id="opFix" checked> 한 표(블록) 안에서 반이 다른 행은 그 표의 반으로 보정 (예: 6반 표 안의 “2”반 오타)</label><br>
        <label><input type="checkbox" id="opAdd" checked> 명단에 없는 학생은 새로 추가</label></div>`;
      $('#imGo', m).disabled = false;
      $('#imGo', m).onclick = () => {
        const mp = {}; $$('select[data-col]', m).forEach(s => { if (s.value) mp[s.dataset.col] = s.value; });
        const tv = Object.values(mp);
        if (!(tv.includes('hb') || (tv.includes('cls') && tv.includes('no')))) { toast('학번 또는 반·번호 열을 연결하세요'); return; }
        const use = sheets.length > 1 ? $$('input[data-sh]', m).filter(x => x.checked).map(x => sheets[+x.dataset.sh]) : sheets;
        const rep = runImport(use, mp, { keep: $('#opKeep', m).checked, fix: $('#opFix', m).checked, add: $('#opAdd', m).checked });
        save(); close();
        modal(`<h2>불러오기 결과</h2><p>새 학생 <b>${rep.added}</b>명 · 점수 반영 <b>${rep.updated}</b>명 · 값 <b>${rep.cells}</b>칸</p>
          ${rep.warn.length ? `<h3 style="font-size:14px">확인이 필요한 행 (${rep.warn.length})</h3><div class="note" style="max-height:260px;overflow:auto">${rep.warn.map(esc).join('<br>')}</div>` : '<p class="ok">문제없이 불러왔습니다.</p>'}
          <div class="row" style="justify-content:flex-end;margin-top:12px"><button class="btn primary" data-close>확인</button></div>`);
        renderApp();
      };
    }
  });
}
function runImport(sheets, mp, op) {
  const t = T(), cfg = t.config; const rep = { added: 0, updated: 0, cells: 0, warn: [] };
  const colOf = (k) => Object.keys(mp).filter(c => mp[c] === k).map(Number)[0];
  const cHb = colOf('hb'), cCls = colOf('cls'), cNo = colOf('no'), cNm = colOf('name');
  const scoreCols = Object.keys(mp).filter(c => !['hb', 'cls', 'no', 'name'].includes(mp[c])).map(Number);
  for (const s of sheets) for (const b of s.blocks) {
    const parsed = b.rows.map(({ r, i }) => {
      let cls, no;
      if (cHb != null && /^\d{5}$/.test(String(r[cHb] ?? '').trim())) { const h = String(r[cHb]).trim(); cls = +h.slice(1, 3); no = +h.slice(3); }
      if (cls == null && cCls != null) cls = num(r[cCls]); if (no == null && cNo != null) no = num(r[cNo]);
      return { r, i, cls, no, name: cNm != null ? String(r[cNm] ?? '').trim() : '' };
    }).filter(x => x.no != null && (x.name || scoreCols.some(c => r0(x.r[c]))));
    const cnt = {}; parsed.forEach(x => { if (x.cls != null) cnt[x.cls] = (cnt[x.cls] || 0) + 1; });
    const major = +Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a])[0];
    for (const x of parsed) {
      if (op.fix && x.cls !== major && cnt[x.cls] <= 2 && parsed.length > 5) { rep.warn.push(`${s.name} ${x.i + 1}행 ${x.name}: 반 “${x.cls}” → ${major}반으로 보정`); x.cls = major; }
      if (!x.cls) { rep.warn.push(`${s.name} ${x.i + 1}행: 반을 알 수 없어 건너뜀`); continue; }
      let e = t.roster.find(y => y.cls === x.cls && y.no === x.no);
      if (e && x.name && sname(e.sid) !== x.name) { rep.warn.push(`${s.name} ${x.i + 1}행: ${x.cls}반 ${x.no}번이 명단에는 “${sname(e.sid)}”, 파일에는 “${x.name}” → 건너뜀 (학생 정보 확인 필요)`); continue; }
      if (!e) { if (!op.add || !x.name) continue; e = ensureStudent(t, x.cls, x.no, x.name).e; rep.added++; }
      let touched = false; const sc = (t.scores[e.sid] = t.scores[e.sid] || {});
      for (const c of scoreCols) {
        const v = x.r[c]; const k = mp[c];
        if (v == null || String(v).trim() === '') { if (!op.keep) delete sc[k]; continue; }
        sc[k] = typeof v === 'number' ? v : (isNaN(+v) ? normMark(v) : +v); rep.cells++; touched = true;
      }
      if (touched) rep.updated++;
    }
  }
  return rep;
}
function r0(v) { return v != null && String(v).trim() !== ''; }

/* ======================= 출력·내보내기 ======================= */
function clsChecks(id, cls) { return `<div class="pill-row" id="${id}">${cls.map(c => `<label><input type="checkbox" value="${c}" checked>${c}반</label>`).join('')}</div>`; }
const checkedCls = (id) => $$(`#${id} input:checked`).map(x => +x.value);
function renderOutput() {
  const t = T(), cfg = t.config, cls = classesOf(t);
  const seg = subSeg('outSub', [['neis', '나이스 일괄등록'], ['slip', '확인표 인쇄'], ['xlsx', '전체 성적표']]);
  let body = '';
  if (UI.outSub === 'neis') body = `<section class="clay panel"><h3>나이스 수행평가 일괄 등록 파일<small>올려주신 양식(과목·반·번호·성명 + 영역별 만점/점수)과 같은 모양으로 반마다 한 파일</small></h3>
    <div class="row" style="margin-bottom:10px"><span>나이스 과목 표기</span> <b class="dent" style="padding:4px 12px;border-radius:999px">${esc(neisLabel(cfg) || '정하지 않음')}</b> <button class="btn small" id="neisLbl">바꾸기</button><span class="note">나이스 화면의 과목 표기와 글자 하나까지 같아야 올라갑니다 (예: 미적분Ⅰ(4)).</span></div>
    ${clsChecks('nc', cls)}<div class="pill-row" style="margin-top:10px" id="na">${cfg.areas.map(a => `<label><input type="checkbox" value="${a.id}" checked>${esc(a.neisName || a.name)} (${fmt(a.max)})</label>`).join('')}</div>
    <div class="row" style="margin-top:14px"><button class="btn primary" id="neisB">반별 파일 만들기</button><label class="btn">나이스 양식 파일에 채우기<input type="file" id="neisTpl" accept=".xlsx" multiple hidden></label></div>
    <div class="note" style="margin-top:8px">나이스 [수행평가 파일일괄등록]에서 내려받은 양식을 고르면 그 파일에 과목·반·번호·성명·점수를 채운 파일을 만듭니다. 양식에 학생 줄이 있으면 반·번호로 찾아 점수만 채우고, 제목만 있으면 위에서 고른 반의 학생 줄을 넣습니다. 모든 칸은 텍스트 형식입니다.</div><div id="neisWarn"></div></section>`;
  else if (UI.outSub === 'slip') body = `<section class="clay panel"><h3>개별 성적 확인표 인쇄<small>A4 한 장에 여러 명 · 점선을 따라 자르세요</small></h3>
    <div class="pill-row" style="margin-bottom:10px"><label><input type="radio" name="pk" value="perf" checked> 수행평가만</label><label><input type="radio" name="pk" value="all"> 수행 + 정기고사 + 예상 성취도</label></div>
    ${clsChecks('pc', cls)}
    <div class="row" style="margin-top:12px">한 장에 <select id="pp">${[[2, '2명 (1×2)'], [3, '3명 (1×3)'], [4, '4명 (2×2)'], [6, '6명 (2×3)'], [8, '8명 (2×4)'], [10, '10명 (2×5)']].map(([v, n]) => `<option value="${v}" ${v === 8 ? 'selected' : ''}>${n}</option>`).join('')}</select>
      <label><input type="checkbox" id="pSign" checked> 학생 확인 서명란</label>${isMiddle() ? '' : '<label><input type="checkbox" id="pRel"> 예상 석차등급도 표시</label>'}<label><input type="checkbox" id="pDetail"> 수행평가 세부 항목도 표시</label></div>
    <div class="row" style="margin-top:14px"><button class="btn primary" id="printB">미리보기·인쇄</button></div></section>`;
  else body = `<section class="clay panel"><h3>전체 성적표 엑셀 (교사용)<small>반별 시트로 만듭니다</small></h3>
    ${clsChecks('fc', cls)}
    <div class="pill-row" id="fcol" style="margin-top:12px">${fullCols(cfg).map(c => `<label><input type="checkbox" value="${c.k}" ${c.def ? 'checked' : ''}>${esc(c.n)}</label>`).join('')}</div>
    <div class="row" style="margin-top:12px"><label><input type="checkbox" id="fOne"> 모든 반을 한 시트에</label></div>
    <div class="row" style="margin-top:14px"><button class="btn primary" id="fullX">엑셀 파일 만들기</button></div></section>`;
  $('#main').innerHTML = pageHead('출력', seg) + body;
  bindSeg();
  const on = (id, f) => { const el = $(id); if (el) el.onclick = f; };
  on('#neisLbl', () => askNeisLabel(t).then(ok => ok && renderApp()));
  on('#neisB', () => exportNeis(checkedCls('nc'), $$('#na input:checked').map(x => x.value)));
  if ($('#neisTpl')) $('#neisTpl').onchange = (e) => fillNeisTemplates([...e.target.files], $$('#na input:checked').map(x => x.value));
  on('#printB', () => printSlips({ kind: $('input[name=pk]:checked').value, cls: checkedCls('pc'), per: +$('#pp').value, sign: $('#pSign').checked, rel: !!($('#pRel') && $('#pRel').checked), detail: $('#pDetail').checked }));
  on('#fullX', () => exportFull(checkedCls('fc'), $$('#fcol input:checked').map(x => x.value), $('#fOne').checked));
  if ($('#neisTpl')) dropify($('#neisTpl').closest('label'), (fs) => fillNeisTemplates(fs, $$('#na input:checked').map(x => x.value)));
}
function neisSheet(t, list, areaIds) {
  const cfg = t.config, R = computeTerm(t), areas = cfg.areas.filter(a => areaIds.includes(a.id));
  const rows = [['과목', '반', '번호', '성명', ...areas.map(a => a.neisName || a.name)], [null, null, null, null, ...areas.map(a => `만점(${fmt(a.max)})`)], [null, null, null, null, ...areas.map(() => '점수')]];
  const miss = [];
  const lbl = neisLabel(cfg);
  list.forEach(e => { const r = R[e.sid]; rows.push([lbl, String(e.cls), String(e.no), sname(e.sid), ...areas.map(a => { const x = r.areas.find(y => y.id === a.id); if (x.score == null || x.incomplete) miss.push(`${r.hb} ${sname(e.sid)} – ${a.name}${x.incomplete ? ' (일부 미입력)' : ''}`); return x.score == null ? '' : String(x.score); })]); });
  const head = (v) => ({ v, s: 'h' });
  for (let i = 0; i < 3; i++) rows[i] = rows[i].map(v => head(v ?? ''));
  return { sheet: { name: 'empty0', rows, textAll: true, merges: ['A1:A3', 'B1:B3', 'C1:C3', 'D1:D3'], cols: [12, 7, 7, 10, ...areas.map(() => 21)] }, miss };
}
async function exportNeis(cs, areaIds) {
  const t = T(); if (!cs.length || !areaIds.length) { toast('반과 영역을 하나 이상 고르세요'); return; }
  if (!neisLabelOk(t.config) && !(await askNeisLabel(t))) return;
  let miss = [];
  cs.forEach((c, i) => { const { sheet, miss: m } = neisSheet(t, rosterSorted(t).filter(e => e.cls === c), areaIds); miss = miss.concat(m); setTimeout(() => download(`수행평가_일괄_등록_${t.config.subject}_${c}반.xlsx`, XIO.writeXlsx([sheet])), i * (API ? 50 : 400)); });
  $('#neisWarn').innerHTML = miss.length ? `<p class="warn">확인이 필요한 점수 ${miss.length}건 (빈칸 또는 일부 항목 미입력) — 나이스 입력 전에 확인하세요.</p><div class="note" style="max-height:160px;overflow:auto">${miss.map(esc).join('<br>')}</div>` : '<p class="ok">모든 학생 점수가 채워졌습니다.</p>';
}
async function fillNeisTemplates(files, areaIds) {
  const t = T(), cfg = t.config, R = computeTerm(t);
  if (!neisLabelOk(cfg) && !(await askNeisLabel(t))) return;
  const lbl = neisLabel(cfg), cs = checkedCls('nc'); const areas = cfg.areas.filter(a => areaIds.includes(a.id)); const out = [];
  for (const f of files) {
    try {
      const sh = (await XIO.readAny(f))[0]; const rows = sh.rows.map(r => [...r]);
      const hi = rows.findIndex(r => (r || []).map(normH).includes('번호')); if (hi < 0) throw new Error('“번호” 제목을 찾지 못했습니다');
      const h = rows[hi].map(normH); const cC = h.indexOf('반'), cN = h.indexOf('번호'), cNm = Math.max(h.indexOf('성명'), h.indexOf('이름'));
      const acol = {}; areas.forEach(a => { const i = h.findIndex(x => x && (x === normH(a.neisName) || x === normH(a.name) || x.includes(normH(a.name)))); if (i >= 0) acol[a.id] = i; });
      let filled = 0, unk = [];
      const cS = h.indexOf('과목');
      const headerRows0 = hi + 1 + (rows[hi + 1] && num((rows[hi + 1] || [])[cN]) == null ? 2 : 0);
      const hasStudents = rows.slice(headerRows0).some(r => r && num(r[cN]) != null);
      if (!hasStudents) { // 제목만 있는 나이스 양식: 고른 반의 학생 줄을 넣는다
        rows.length = headerRows0;
        rosterSorted(t).filter(e => cs.includes(e.cls)).forEach(e => { const r = []; if (cS >= 0) r[cS] = lbl; r[cC] = String(e.cls); r[cN] = String(e.no); if (cNm >= 0) r[cNm] = sname(e.sid); rows.push(r); });
      }
      for (let i = hi + 1; i < rows.length; i++) {
        const r = rows[i]; if (!r || num(r[cN]) == null) continue;
        const e = t.roster.find(x => x.cls === num(r[cC]) && x.no === num(r[cN]));
        if (!e) { unk.push(`${r[cC]}반 ${r[cN]}번 ${r[cNm] ?? ''}`); continue; }
        if (cS >= 0 && i >= headerRows0) r[cS] = lbl;
        for (let k = 0; k < r.length; k++) if (r[k] === undefined) r[k] = '';
        areas.forEach(a => { if (acol[a.id] == null) return; const s = R[e.sid].areas.find(y => y.id === a.id).score; r[acol[a.id]] = s == null ? '' : String(s); if (s != null) filled++; });
      }
      const headerRows = hi + 1 + (rows[hi + 1] && num((rows[hi + 1] || [])[cN]) == null ? 2 : 0);
      const merges = []; if (headerRows === 3 && hi === 0) [0, 1, 2, 3].forEach(c => merges.push(`${XIO.numToCol(c)}1:${XIO.numToCol(c)}3`));
      const sheet = { name: sh.name || 'empty0', rows: rows.map((r, i) => (r || []).map(v => i < headerRows ? { v: v ?? '', s: 'h' } : (v == null ? '' : String(v)))), textAll: true, merges, cols: [12, 7, 7, 10, ...Array(Math.max(0, rows[hi].length - 4)).fill(21)] };
      download(f.name.replace(/\.xlsx$/i, '') + '_점수입력.xlsx', XIO.writeXlsx([sheet]));
      out.push(`${f.name}: ${filled}칸 채움${!hasStudents ? ` · ${cs.map(c => c + '반').join(', ')} 학생 줄을 넣음${cs.length > 1 ? ' (나이스 양식이 반별이면 반을 하나만 골라 다시 만드세요)' : ''}` : ''}${Object.keys(acol).length < areas.length ? ` · 제목을 못 찾은 영역: ${areas.filter(a => acol[a.id] == null).map(a => a.neisName).join(', ')}` : ''}${unk.length ? ` · 명단에 없는 학생 ${unk.length}명 (${unk.slice(0, 5).join(', ')})` : ''}`);
    } catch (err) { out.push(`${f.name}: 실패 – ${err.message}`); }
  }
  $('#neisWarn').innerHTML = `<div class="note">${out.map(esc).join('<br>')}</div>`;
}
function fullCols(cfg) {
  return [{ k: 'detail', n: '수행 세부 항목', def: false }, ...cfg.areas.map(a => ({ k: 'a:' + a.id, n: `${a.name} 점수`, def: true })), { k: 'perf', n: '수행 합계', def: true },
    ...cfg.exams.map(x => ({ k: 'ex:' + x.key, n: x.name, def: true })), { k: 'conv', n: '반영 환산 점수', def: false }, { k: 'total', n: '학기말 환산', def: true }, { k: 'abs', n: '예상 성취도', def: true }, { k: 'rank', n: '석차', def: true }, { k: 'rel', n: '석차등급', def: true }].filter(c => !(isMiddle() && (c.k === 'rank' || c.k === 'rel')));
}
function exportFull(cs, keys, one) {
  const t = T(), cfg = t.config, R = computeTerm(t), detail = gridCols(cfg).filter(c => !c.key.startsWith('ex.'));
  if (!cs.length) { toast('반을 하나 이상 고르세요'); return; }
  const head = ['학번', '이름']; const fns = [];
  const add = (h, f, w = 10) => { head.push(h); fns.push([f, w]); };
  if (keys.includes('detail')) detail.forEach(c => add(`${c.group} ${c.label}`, (r, sc) => sc[c.key] ?? '', 12));
  cfg.areas.forEach(a => { if (keys.includes('a:' + a.id)) add(`${a.name}(${fmt(a.max)})`, r => r.areas.find(x => x.id === a.id).score ?? '', 12); });
  if (keys.includes('perf')) add(`수행 합계(${fmt(r6(cfg.areas.reduce((x, a) => x + (+a.max || 0), 0)))})`, r => r.areas.some(a => a.score != null) ? r.perfSum : '');
  cfg.exams.forEach(x => { if (keys.includes('ex:' + x.key)) add(x.name, (r, sc) => { const e = r.exams.find(y => y.key === x.key); return e.raw ?? (sc['ex.' + x.key] || ''); }); });
  if (keys.includes('conv')) { add(`수행 환산(${fmt(cfg.perfRatio)}%)`, r => r.perfConv); cfg.exams.forEach(x => add(`${x.name} 환산(${fmt(x.ratio)}%)`, r => r.exams.find(y => y.key === x.key).conv ?? '')); }
  if (keys.includes('total')) add('학기말 환산', r => r.complete ? r.totalR : '');
  if (keys.includes('abs')) add('예상 성취도', r => r.abs || '', 9);
  if (keys.includes('rank')) add('석차', r => r.rank ? `${r.rank}/${r.N}` : '', 8);
  if (keys.includes('rel')) add('석차등급', r => r.rel || '', 8);
  const rowsOf = (list) => [head, ...list.map(e => { const r = R[e.sid], sc = t.scores[e.sid] || {}; return [r.hb, sname(e.sid), ...fns.map(([f]) => f(r, sc))]; })];
  const widths = [8, 9, ...fns.map(([, w]) => w)];
  const sheets = one ? [{ name: '전체', rows: rowsOf(rosterSorted(t).filter(e => cs.includes(e.cls))), headerRows: 1, cols: widths }]
    : cs.map(c => ({ name: `${c}반`, rows: rowsOf(rosterSorted(t).filter(e => e.cls === c)), headerRows: 1, cols: widths }));
  download(`${t.year}-${t.sem}_${cfg.subject}_성적표.xlsx`, XIO.writeXlsx(sheets));
}

/* ---------- 인쇄 ---------- */
function doPrint(html, cls = '') {
  const pr = document.getElementById('print-root'); pr.className = cls; pr.innerHTML = html;
  const clear = () => { pr.innerHTML = ''; window.removeEventListener('afterprint', clear); };
  window.addEventListener('afterprint', clear);
  setTimeout(() => window.print(), 60);
}
function slipHTML(t, r, name, o) {
  const cfg = t.config;
  const areaRows = r.areas.map((a, i) => {
    const ac = cfg.areas[i]; let det = '';
    if (o.detail) {
      det = a.items.map(it => `${esc(it.name)} ${it.value == null ? '–' : esc(it.mark ? it.value : fmt(it.value))}`).join(' · ');
      if (a.type === 'scale' && a.sum != null) det += ` → 합계 ${fmt(a.sum)} (척도 ${a.band})`;
    }
    return `<tr><td class="l" style="white-space:nowrap">${esc(a.name)}</td>${o.detail ? `<td class="l">${det}</td>` : ''}<td><b>${a.score == null ? '–' : fmt(a.score)}</b> / ${fmt(a.max)}</td></tr>`;
  }).join('');
  let h = `<div class="slip"><div class="sh"><span class="st">${t.year}학년도 ${t.sem}학기 ${esc(cfg.subject)} ${o.kind === 'perf' ? '수행평가' : '성적'} 확인표</span><span class="sw">${r.hb} ${esc(name)}</span></div>
    <table><tr><th>영역</th>${o.detail ? '<th>세부</th>' : ''}<th style="width:22%">점수</th></tr>${areaRows}
    <tr><th class="l" colspan="${o.detail ? 2 : 1}">수행평가 합계 (반영 ${fmt(cfg.perfRatio)}%)</th><th>${fmt(r.perfSum)} / ${fmt(r.perfMax)}</th></tr></table>`;
  if (o.kind === 'all') {
    h += `<table><tr>${r.exams.map(x => `<th>${esc(x.name)} (${fmt(x.ratio)}%)</th>`).join('')}<th>수행 환산</th></tr>
      <tr>${r.exams.map(x => `<td>${x.raw == null ? '–' : `${fmt(x.raw)}점 → ${fmt(x.conv)}`}</td>`).join('')}<td>${fmt(r.perfConv)}</td></tr></table>
      <div class="tot"><span>학기말 환산 합계 <b>${r.complete ? fmt(r.totalR, cfg.round.decimals) : '미확정'}</b></span><span>예상 성취도 <b>${r.abs || '–'}</b>${o.rel ? ` · 예상 석차등급 <b>${r.rel || '–'}</b>` : ''}</span></div>`;
  }
  h += `<div class="ft"><span>${o.kind === 'all' ? `성취도 기준 ${cutText(cutoffsFor(cfg, 'total'), achLetters(cfg))} · 예상값이며 최종 성적과 다를 수 있음<br>` : ''}${esc(cfg.student.notice || '')}</span>${o.sign ? '<span class="sign">확인 서명</span>' : ''}</div></div>`;
  return h;
}
function printSlips(o) {
  const t = T(), R = computeTerm(t); const list = rosterSorted(t).filter(e => o.cls.includes(e.cls));
  if (!list.length) { toast('인쇄할 학생이 없습니다'); return; }
  const lay = { 2: [1, 2], 3: [1, 3], 4: [2, 2], 6: [2, 3], 8: [2, 4], 10: [2, 5] }[o.per];
  const dens = o.per >= 10 || (o.per >= 8 && o.kind === 'all') ? 'xdense' : o.per >= 6 ? 'dense' : '';
  let html = '';
  for (let i = 0; i < list.length; i += o.per) {
    html += `<div class="sheet" style="grid-template-columns:repeat(${lay[0]},1fr);grid-template-rows:repeat(${lay[1]},1fr)">` + list.slice(i, i + o.per).map(e => slipHTML(t, R[e.sid], sname(e.sid), o)).join('') + '</div>';
  }
  doPrint(html, dens);
}
function printCounsel(sid) {
  const t = T(), R = computeTerm(t), st = DB.students[sid];
  doPrint(`<div class="counsel">${renderDash(studentView(t, R[sid], st.name, { teacher: true, R }), { extra: counselExtra(t, R, sid) })}</div>`);
}

/* ======================= 학생 확인: 보여주기 모드 ======================= */
function startShow(sid) {
  const t = T(); const e0 = ensureSel(); if (!e0) { toast('학생이 없습니다'); return; }
  if (sid) UI.sid = sid;
  try { document.documentElement.requestFullscreen && document.documentElement.requestFullscreen().catch(() => { }); } catch (err) { }
  const kr = document.getElementById('kiosk-root'); let blind = false;
  const paint = () => {
    const R = computeTerm(t), e = t.roster.find(x => x.sid === UI.sid); UI.cls = e.cls;
    const inCls = rosterSorted(t).filter(x => x.cls === e.cls); const i = inCls.findIndex(x => x.sid === e.sid);
    kr.innerHTML = `<div class="show"><div class="show-bar">
      <select id="shC">${classesOf(t).map(c => `<option value="${c}" ${c === e.cls ? 'selected' : ''}>${c}반</option>`).join('')}</select>
      <button class="puff arrow" id="shP" aria-label="이전 학생">${svg('<path d="m15 18-6-6 6-6"></path>')}</button>
      <select id="shS">${inCls.map(x => `<option value="${x.sid}" ${x.sid === e.sid ? 'selected' : ''}>${x.no}번 ${esc(sname(x.sid))}</option>`).join('')}</select>
      <button class="puff arrow" id="shN" aria-label="다음 학생">${svg('<path d="m9 18 6-6-6-6"></path>')}</button>
      <span class="dent pos" style="border-radius:999px;padding:8px 14px;font-weight:700;font-size:13.5px">${i + 1} / ${inCls.length}</span>
      <span class="note"><span class="kbd">←</span> <span class="kbd">→</span> 학생 이동 · <span class="kbd">Space</span> 가리기 · <span class="kbd">Esc</span> 끝내기</span>
      <div class="spacer"></div><button class="btn" id="shB">${blind ? '보이기' : '가리기'}</button><button class="btn peach" id="shX">보여주기 끝내기</button></div>
      ${renderDash(studentView(t, R[e.sid], sname(e.sid), { R }), { cls: 'student fit' + (blind ? ' blind' : ''), fit: true })}
      ${blind ? '<div class="show-hide">다음 학생이 오면 Space 또는 [보이기]를 누르세요</div>' : ''}</div>`;
    $('#shC').onchange = (ev) => { UI.sid = rosterSorted(t).find(x => x.cls === +ev.target.value).sid; paint(); };
    $('#shS').onchange = (ev) => { UI.sid = ev.target.value; paint(); };
    $('#shP').onclick = () => go(-1); $('#shN').onclick = () => go(1);
    $('#shB').onclick = () => { blind = !blind; paint(); }; $('#shX').onclick = stop;
    fitDash(kr.querySelector('.show'));
  };
  const go = (d) => { const e = t.roster.find(x => x.sid === UI.sid); const inCls = rosterSorted(t).filter(x => x.cls === e.cls); const j = inCls.findIndex(x => x.sid === e.sid) + d; if (j < 0 || j >= inCls.length) { toast(d > 0 ? '반의 마지막 학생입니다' : '반의 첫 학생입니다', 1200); return; } UI.sid = inCls[j].sid; paint(); };
  const onKey = (ev) => {
    if (document.querySelector('.pop-bg')) return;
    const a = document.activeElement; if (a && a.tagName === 'SELECT' && /Arrow/.test(ev.key)) a.blur();
    if (ev.key === 'ArrowRight' || ev.key === 'ArrowDown' || ev.key === 'PageDown') { ev.preventDefault(); go(1); }
    else if (ev.key === 'ArrowLeft' || ev.key === 'ArrowUp' || ev.key === 'PageUp') { ev.preventDefault(); go(-1); }
    else if (ev.key === ' ') { ev.preventDefault(); blind = !blind; paint(); }
    else if (ev.key === 'Escape') { ev.preventDefault(); stop(); }
  };
  const stop = () => { document.removeEventListener('keydown', onKey, true); kr.innerHTML = ''; try { document.fullscreenElement && document.exitFullscreen(); } catch (err) { } renderApp(); };
  document.addEventListener('keydown', onKey, true);
  paint();
}

/* ======================= 학생 확인 (표시 항목 선택) ======================= */
function renderCheck() {
  const t = T(), cfg = t.config, sh = showOf(cfg);
  const groups = [[['perf', '수행평가 점수'], ['perfDetail', '세부 영역 확인 단추']], ...cfg.exams.map(x => [['ex.' + x.key, x.name]]),
    [['total', '학기말 환산 합계']], [['abs', '예상 성취도']], ...(isMiddle() ? [] : [[['rel', '예상 석차등급']]]), [['chart', '성적 그래프'], ['chartAvg', '학급·전체 평균 함께']]];
  const val = (k) => k.startsWith('ex.') ? sh.exams && sh[k] !== false : !!sh[k];
  const optHtml = `<div class="showopt">${groups.map(g => `<div class="grp"><label><input type="checkbox" data-show="${g[0][0]}" ${val(g[0][0]) ? 'checked' : ''}>${esc(g[0][1])}</label>${g[1] && val(g[0][0]) ? `<label class="child"><input type="checkbox" data-show="${g[1][0]}" ${val(g[1][0]) ? 'checked' : ''}>${esc(g[1][1])}</label>` : ''}</div>`).join('')}</div>`;
  const e = ensureSel();
  $('#main').innerHTML = pageHead('학생 확인', '<div class="row"><button class="btn big" id="mobK">모바일로 보내기</button><button class="btn peach big" id="startK">확인 모드 시작</button></div>', '고른 항목만 담은 화면을 전체 화면으로 띄워 학생에게 보여 줍니다. ← → 로 다음 학생, Space로 화면 가리기.')
    + `<section class="clay panel"><h3>보여 줄 항목</h3>${optHtml}
      <div class="form-grid" style="grid-template-columns:1fr;margin-top:16px"><label>안내 문구 (화면 맨 아래)<input id="notice" value="${esc(cfg.student.notice || '')}"></label></div></section>
    <section class="clay panel"><div class="row between"><h3 style="margin:0">미리보기 <small>확인 모드에서 이렇게 보여요</small></h3>${e ? `<div class="row"><select id="pvSel">${rosterSorted(t).map(x => `<option value="${x.sid}" ${x.sid === e.sid ? 'selected' : ''}>${hakbun(cfg, x)} ${esc(sname(x.sid))}</option>`).join('')}</select><button class="btn" id="startHere">이 학생부터 시작</button></div>` : ''}</div>
      <div class="preview-box" id="pv" style="margin-top:14px"></div></section>
    <section class="clay panel" id="mobP"><div class="row between"><h3 style="margin:0">모바일 <small>보낸 자료와 돌아온 수정 내용</small></h3><label class="btn">모바일 수정 내용 불러오기<input type="file" id="sgeIn" accept=".sge" hidden></label></div>
      <p class="note">모바일 기기에서 [수정 내용 파일로 보내기]로 만든 파일(.sge)을 이 칸에 끌어다 놓으면, 반영할 항목을 하나씩 확인한 뒤 성적에 넣습니다.</p>
      <h4 class="cl-h">보낸 자료</h4>${mobSendsHTML()}<h4 class="cl-h">반영한 수정</h4>${editLogHTML()}</section>`;
  const paint = () => { const ee = T().roster.find(x => x.sid === UI.sid); if (!ee) { $('#pv').innerHTML = '<div class="note">학생이 없습니다.</div>'; return; } const R = computeTerm(t); $('#pv').innerHTML = renderDash(studentView(t, R[ee.sid], sname(ee.sid), { R }), { cls: 'student' }); };
  paint();
  $$('[data-show]').forEach(c => c.onchange = () => {
    const k = c.dataset.show; cfg.student.show[k] = c.checked;
    if (k.startsWith('ex.')) cfg.student.show.exams = cfg.exams.some(x => cfg.student.show['ex.' + x.key] !== false);
    save(); if (k === 'perf' || k === 'chart') renderCheck(); else paint();
  });
  $('#notice').onchange = (ev) => { cfg.student.notice = ev.target.value; save(); paint(); };
  if ($('#pvSel')) $('#pvSel').onchange = (ev) => { UI.sid = ev.target.value; paint(); };
  $('#startK').onclick = () => startShow();
  $('#mobK').onclick = () => openMobileSend(); bindMobSends($('#mobP'));
  $('#sgeIn').onchange = (ev) => ev.target.files[0] && importEdits(ev.target.files[0]); dropify($('#mobP'), (fs) => importEdits(fs[0]));
  if ($('#startHere')) $('#startHere').onclick = () => startShow($('#pvSel').value);
}

/* ======================= 메모 · 세특 ======================= */
const MEMO_CATS = ['수업', '질문·탐구', '발표·협력', '과제·보고서', '성장·변화', '기타'];
function renderMemo() {
  const t = T(), R = computeTerm(t), list = rosterSorted(t), cls = classesOf(t);
  if (!list.length) { $('#main').innerHTML = emptyHelp(); bindEmpty(); return; }
  ensureSel(); const inCls = list.filter(e => e.cls === UI.cls);
  const sid = UI.sid, st = DB.students[sid], r = R[sid];
  const draft = (t.seteuk[sid] || '');
  const memos = [...st.memos].sort((a, b) => b.date.localeCompare(a.date));
  const maxB = DB.settings.seteukBytes || 1500;
  $('#main').innerHTML = pageHead('메모·세특', `<button class="btn small" id="refBulk">과세특 참고자료 일괄 등록</button><button class="btn small" id="bulkP">${UI.cls}반 AI 요청문 복사</button>${aiReady() ? `<button class="btn small" id="bulkA">${UI.cls}반 AI 일괄 생성</button>` : ''}`) + `
    <section class="clay panel"><h3>${r.hb} ${esc(st.name)} — 관찰 메모</h3>
      <div class="row"><input type="date" id="md" value="${today()}"><select id="mc">${MEMO_CATS.map(c => `<option>${c}</option>`).join('')}</select></div>
      <textarea id="mt" rows="3" style="margin-top:6px" placeholder="관찰한 사실을 짧게 적으세요. 예) 모둠 토의에서 자신의 풀이 과정을 근거를 들어 설명함"></textarea>
      <div class="row" style="justify-content:flex-end"><button class="btn primary" id="madd">메모 추가 (Ctrl+Enter)</button></div>
      <div id="mlist">${memos.map(m => `<div class="memo" data-id="${m.id}"><span class="d">${esc(m.date)}${m.termId !== t.id ? '<br><small>다른 학기</small>' : ''}</span><span class="c">${esc(m.cat)}</span><span class="t">${esc(m.text)}</span><button class="btn small" data-ed="${m.id}">수정</button><button class="btn small danger" data-del="${m.id}">삭제</button></div>`).join('') || '<div class="note">메모가 없습니다.</div>'}</div></section>
    <section class="clay panel"><h3>${r.hb} ${esc(st.name)} — 과세특 참고자료 <small>과제·보고서 등을 요약한 자료 · 이 학기</small></h3>
      <div id="rlist">${refsOf(t, sid).map(x => `<div class="memo ref" data-id="${x.id}"><span class="c">${esc(x.title || '자료')}</span><span class="t">${esc(x.text)}</span><button class="btn small" data-red="${x.id}">수정</button><button class="btn small danger" data-rdel="${x.id}">삭제</button></div>`).join('') || '<div class="note">참고자료가 없습니다. 위의 [과세특 참고자료 일괄 등록]으로 표나 파일에서 한꺼번에 넣을 수 있습니다.</div>'}</div>
      <div class="row" style="margin-top:8px"><input id="rt" style="width:160px" placeholder="제목 (예: 탐구 보고서)"><input id="rx" style="flex:1" placeholder="요약 내용을 적고 Enter"><button class="btn" id="radd">추가</button></div></section>
    <section class="clay panel"><h3>과목 세부능력 및 특기사항 초안 <small>${esc(t.config.subject)} · 최대 ${maxB}바이트 (한글 1자 = 3바이트)</small></h3>
      <div class="row" style="margin-bottom:8px"><button class="btn" id="sBasic">메모와 참고자료로 기본 초안 만들기</button><button class="btn" id="sCopy">AI 요청문 복사 (Claude에 붙여넣기)</button>${aiReady() ? `<button class="btn primary" id="sApi">AI로 바로 작성 <small>(${DB.settings.aiMode === 'sub' ? '구독' : 'API'})</small></button>` : '<button class="btn primary" id="sFree">요청문 복사 후 Claude 열기</button>'}<span id="sMsg" class="note"></span></div>
      <textarea id="sDraft" rows="9" placeholder="초안이 여기에 들어갑니다. 직접 고쳐 쓰면 자동 저장됩니다.">${esc(draft)}</textarea>
      <div class="row between"><span class="cnt" id="sCnt"></span><span class="note">요청문에는 학생 이름을 넣지 않고, 점수 대신 수준만 참고용으로 넣습니다.</span></div>
      <div class="note warn" style="margin-top:8px">개인정보 유출 주의: 메모에 학생을 알아볼 수 있는 정보(이름·학번·연락처·건강·가정 형편 등)를 적지 마세요. AI 요청문에는 메모와 참고자료가 그대로 들어갑니다.</div></section>`;
  const add = () => { const tx = $('#mt').value.trim(); if (!tx) return; st.memos.push({ id: uid('m'), date: $('#md').value || today(), termId: t.id, cat: $('#mc').value, text: tx }); save(); renderApp(); setTimeout(() => $('#mt').focus(), 0); };
  $('#madd').onclick = add; $('#mt').onkeydown = (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) add(); };
  $$('[data-del]').forEach(b => b.onclick = () => { if (!confirm('메모를 삭제할까요?')) return; st.memos = st.memos.filter(m => m.id !== b.dataset.del); save(); renderApp(); });
  $$('[data-ed]').forEach(b => b.onclick = () => { const m = st.memos.find(x => x.id === b.dataset.ed); const v = prompt('메모 수정', m.text); if (v != null) { m.text = v.trim(); save(); renderApp(); } });
  const radd = () => { const tx = $('#rx').value.trim(); if (!tx) return; (t.refs[sid] = t.refs[sid] || []).push({ id: uid('r'), title: $('#rt').value.trim(), text: tx }); save(); renderApp(); setTimeout(() => $('#rx') && $('#rx').focus(), 0); };
  $('#radd').onclick = radd; $('#rx').onkeydown = (e) => { if (e.key === 'Enter' && !e.isComposing) radd(); };
  $$('[data-rdel]').forEach(b => b.onclick = () => { if (!confirm('참고자료를 삭제할까요?')) return; t.refs[sid] = refsOf(t, sid).filter(x => x.id !== b.dataset.rdel); save(); renderApp(); });
  $$('[data-red]').forEach(b => b.onclick = () => { const x = refsOf(t, sid).find(y => y.id === b.dataset.red); const v = prompt(`참고자료 수정 — ${x.title || '자료'}`, x.text); if (v != null && v.trim()) { x.text = v.trim(); save(); renderApp(); } });
  $('#refBulk').onclick = () => openRefBulk();
  const ta = $('#sDraft');
  const cnt = () => { const by = neisBytes(ta.value); $('#sCnt').textContent = `${ta.value.length}자 · ${by} / ${maxB}바이트`; $('#sCnt').classList.toggle('over', by > maxB); };
  ta.oninput = () => { t.seteuk[sid] = ta.value; save(); cnt(); }; cnt();
  $('#sBasic').onclick = () => { if (ta.value && !confirm('지금 초안을 기본 초안으로 바꿀까요?')) return; ta.value = basicDraft(t, R, sid); ta.oninput(); };
  $('#sCopy').onclick = async () => { await navigator.clipboard.writeText(seteukPrompt(t, R, sid)); toast('요청문을 복사했습니다. Claude 대화창에 붙여넣으세요.'); };
  if ($('#sFree')) $('#sFree').onclick = async () => { await navigator.clipboard.writeText(seteukPrompt(t, R, sid)); toast('요청문을 복사했습니다. 열리는 Claude 창에 붙여넣으세요 (Ctrl+V).', 4000); openURL('https://claude.ai/new'); };
  if ($('#sApi')) $('#sApi').onclick = async () => { $('#sMsg').textContent = '작성 중…'; try { ta.value = await callClaude(seteukPrompt(t, R, sid)); ta.oninput(); $('#sMsg').textContent = '완료 — 사실과 다른 내용이 없는지 꼭 확인하세요.'; } catch (err) { $('#sMsg').textContent = '실패: ' + err.message; if (/로그인/.test(err.message) && API) { const b = document.createElement('button'); b.className = 'btn small primary'; b.textContent = '로그인 창 열기'; b.style.marginLeft = '8px'; b.onclick = reLogin; $('#sMsg').appendChild(b); } } };
  $('#bulkP').onclick = async () => { const p = bulkPrompt(t, R, inCls); await navigator.clipboard.writeText(p); toast(`${UI.cls}반 요청문을 복사했습니다 (번호로 구분)`); };
  if ($('#bulkA')) $('#bulkA').onclick = async () => {
    if (!confirm(`${UI.cls}반에서 메모나 참고자료가 있고 초안이 없는 학생의 세특을 차례로 만듭니다. 계속할까요?`)) return;
    const todo = inCls.filter(e => !t.seteuk[e.sid] && hasSeteukSrc(t, e.sid)); let k = 0;
    for (const e of todo) { $('#sMsg').textContent = `생성 중 ${++k}/${todo.length}`; try { t.seteuk[e.sid] = await callClaude(seteukPrompt(t, R, e.sid)); save(); } catch (err) { $('#sMsg').textContent = '중단: ' + err.message; return; } }
    renderApp(); toast('일괄 생성 완료');
  };
}
/* ---------- 과세특 참고자료 ---------- */
function refsOf(t, sid) { return ((t.refs || {})[sid]) || []; }
function hasSeteukSrc(t, sid) { return DB.students[sid].memos.some(m => m.termId === t.id) || refsOf(t, sid).length > 0; }
// 표·파일에서 학생별 참고자료를 한꺼번에 등록: 반·번호(또는 학번)·이름 열 + 자료 열(열 제목이 자료 제목)
function openRefBulk() {
  const t = T();
  modal(`<h2>과세특 참고자료 일괄 등록</h2>
    <p class="note">과제·보고서 등을 학생별로 요약한 표를 불러옵니다. <b>반·번호</b>(또는 <b>학번</b>)와 <b>이름</b> 열, 그리고 요약 내용 열이 있으면 됩니다. 내용 열의 제목(예: 탐구 보고서)이 자료 제목이 되고, 열이 여러 개면 학생마다 여러 자료로 들어갑니다.</p>
    <label class="dropzone" id="rbdz"><b>파일을 끌어다 놓거나 눌러서 고르세요</b><br><span class="note">xlsx · csv</span><input type="file" id="rbf" accept=".xlsx,.csv,.txt,.tsv" hidden></label>
    <textarea id="rbt" rows="5" style="margin-top:8px" placeholder="또는 엑셀에서 제목 줄까지 복사해서 붙여넣으세요"></textarea><button class="btn" id="rbtB" style="margin-top:6px">읽기</button>
    <div id="rbBody"></div>
    <div class="note warn" style="margin-top:8px">개인정보 유출 주의: 내용에 학생을 알아볼 수 있는 정보(이름·연락처·건강·가정 형편 등)가 없는지 확인하세요. AI 요청문에 그대로 들어갑니다.</div>
    <div class="row between" style="margin-top:12px"><button class="btn small danger" id="rbDel">등록된 자료 일괄 삭제…</button><div class="row"><button class="btn" data-close>닫기</button><button class="btn primary" id="rbGo" disabled>등록</button></div></div>`, (m, close) => {
    $('#rbDel', m).onclick = () => { close(); openRefDelete(); };
    let plan = null, rep = true;
    const load = (sheets) => {
      const rows = []; let cols = null;
      for (const sh of sheets) for (const b of findBlocks(sh.rows)) {
        const h = (sh.rows[b.head] || []).map(x => String(x ?? '').trim()); const n = h.map(normH);
        const ix = (...ks) => n.findIndex(x => ks.includes(x));
        const c = { hb: ix('학번'), cls: ix('반'), no: ix('번호'), name: ix('이름', '성명') };
        if (c.no < 0 && c.hb < 0) continue;
        const skip = new Set([c.hb, c.cls, c.no, c.name, ix('순', '연번', '번', 'no'), ix('성별')]);
        const data = h.map((x, i) => i).filter(i => !skip.has(i) && h[i] && !/^(합계|총점|점수|등급|성취도)$/.test(n[i]));
        if (!cols) cols = data.map(i => h[i]);
        b.rows.forEach(({ r }) => {
          let cls, no;
          const hb = c.hb >= 0 ? String(r[c.hb] ?? '').trim() : '';
          if (/^\d{5}$/.test(hb)) { cls = +hb.slice(1, 3); no = +hb.slice(3); }
          if (cls == null && c.cls >= 0) cls = num(r[c.cls]); if (no == null && c.no >= 0) no = num(r[c.no]);
          const name = c.name >= 0 ? String(r[c.name] ?? '').trim() : '';
          const items = data.map(i => ({ title: h[i], text: String(r[i] ?? '').trim() })).filter(x => x.text);
          if (no == null || !items.length) return;
          rows.push({ cls, no, name, items });
        });
      }
      if (!rows.length) { $('#rbBody', m).innerHTML = '<p class="bad">반·번호(또는 학번) 열과 내용 열이 있는 제목 줄을 찾지 못했습니다. 제목 줄까지 함께 복사해 주세요.</p>'; $('#rbGo', m).disabled = true; return; }
      const ok = [], warn = [];
      for (const x of rows) {
        let e = null;
        if (x.cls != null) e = t.roster.find(y => y.cls === x.cls && y.no === x.no);
        else if (x.name) { const c = t.roster.filter(y => sname(y.sid) === x.name && y.no === x.no); if (c.length === 1) e = c[0]; }
        const who = `${x.cls != null ? x.cls + '반 ' : ''}${x.no}번 ${x.name}`;
        if (!e) { warn.push(`${who}: 이 과목 명단에 없음 → 건너뜀`); continue; }
        if (x.name && sname(e.sid) !== x.name) { warn.push(`${who}: 명단에는 “${sname(e.sid)}” → 건너뜀`); continue; }
        ok.push({ e, items: x.items });
      }
      plan = ok;
      // 가져올 열 고르기 (수정 내역·비고 같은 열은 처음에 꺼 둠)
      const skipT = /수정|비고|참고\s*사항|메모|확인|체크|점검/;
      const sel = {}; (cols || []).forEach(c => { sel[c] = !skipT.test(c); });
      const draw = () => {
        const use = ok.map(x => ({ e: x.e, items: x.items.filter(i => sel[i.title]) })).filter(x => x.items.length);
        plan = use; const nItems = use.reduce((a, x) => a + x.items.length, 0); const ex = use[0];
        $('#rbBody', m).innerHTML = `<h3 style="font-size:14px;margin:12px 0 6px">가져올 열 <small class="muted">— 엑셀 첫 줄의 열 제목이 자료 제목이 됩니다</small></h3>
          <div class="pill-row">${(cols || []).map((c, i) => `<label><input type="checkbox" data-col="${i}" ${sel[c] ? 'checked' : ''}> ${esc(c)}</label>`).join('')}</div>
          <div class="note" style="margin-top:6px">학생 ${use.length}명 · 자료 ${nItems}개를 등록합니다.</div>
          ${ex ? `<h3 style="font-size:14px;margin:14px 0 6px">미리 보기 <small class="muted">— ${esc(hakbun(t.config, ex.e))} ${esc(sname(ex.e.sid))} 학생에게 들어갈 자료</small></h3>
          <div class="refprev">${ex.items.map(i => `<div class="memo ref"><span class="c">${esc(i.title)}</span><span class="t">${esc(i.text.length > 160 ? i.text.slice(0, 160) + '…' : i.text)}</span></div>`).join('')}</div>` : '<p class="bad">가져올 열을 하나 이상 고르세요.</p>'}
          <label style="display:flex;gap:6px;align-items:center;margin-top:10px"><input type="checkbox" id="rbRep" ${rep ? 'checked' : ''}> 같은 제목의 자료가 이미 있으면 새 내용으로 바꾸기</label>
          ${warn.length ? `<details style="margin-top:8px"><summary class="bad">건너뛴 줄 ${warn.length}개</summary><div class="note">${warn.map(esc).join('<br>')}</div></details>` : ''}`;
        $$('[data-col]', m).forEach(cb => cb.onchange = () => { sel[cols[+cb.dataset.col]] = cb.checked; draw(); });
        $('#rbRep', m).onchange = (e) => { rep = e.target.checked; };
        $('#rbGo', m).disabled = !use.length;
      };
      draw(); return;
      $('#rbGo', m).disabled = !ok.length;
    };
    const fromFile = async (f) => { try { load(await XIO.readAny(f)); } catch (err) { $('#rbBody', m).innerHTML = `<p class="bad">${esc(err.message)}</p>`; } };
    dropify($('#rbdz', m), (fs) => fromFile(fs[0])); $('#rbf', m).onchange = (e) => fromFile(e.target.files[0]);
    $('#rbtB', m).onclick = () => load([{ name: '붙여넣기', rows: XIO.parseDelimited($('#rbt', m).value) }]);
    $('#rbGo', m).onclick = () => {
      const rp = rep; let add = 0, upd = 0;
      for (const { e, items } of plan) {
        const L = (t.refs[e.sid] = t.refs[e.sid] || []);
        for (const it of items) {
          const old = rp && L.find(x => x.title === it.title);
          if (old) { if (old.text !== it.text) { old.text = it.text; upd++; } }
          else if (!L.some(x => x.title === it.title && x.text === it.text)) { L.push({ id: uid('r'), title: it.title, text: it.text }); add++; }
        }
      }
      save(); close(); renderApp(); toast(`참고자료 ${add}개 추가${upd ? `, ${upd}개 바꿈` : ''}`);
    };
  });
}
// 이 과목에 등록된 참고자료를 제목별로 한꺼번에 지우기
function openRefDelete() {
  const t = T(), cnt = {};
  Object.values(t.refs || {}).forEach(L => L.forEach(x => { const k = x.title || '(제목 없음)'; cnt[k] = (cnt[k] || 0) + 1; }));
  const titles = Object.keys(cnt);
  if (!titles.length) { toast('이 과목에 등록된 참고자료가 없습니다'); return; }
  modal(`<h2>과세특 참고자료 일괄 삭제</h2>
    <p class="note">${esc(termLabel(t))}의 모든 학생에게서, 고른 제목의 참고자료를 지웁니다. 관찰 메모와 세특 초안은 그대로 둡니다.</p>
    <div style="display:flex;flex-direction:column;gap:8px;margin:12px 0">${titles.map((k, i) => `<label style="display:flex;gap:8px;align-items:center"><input type="checkbox" data-t="${i}"> <b>${esc(k)}</b> <span class="muted">${cnt[k]}개</span></label>`).join('')}</div>
    <div class="row between"><button class="btn small" id="rdAll">모두 고르기</button><div class="row"><button class="btn" data-close>닫기</button><button class="btn danger" id="rdGo" disabled>삭제</button></div></div>`, (m, close) => {
    const picked = () => $$('[data-t]', m).filter(c => c.checked).map(c => titles[+c.dataset.t]);
    const upd = () => { const p = picked(), n = p.reduce((a, k) => a + cnt[k], 0); $('#rdGo', m).disabled = !p.length; $('#rdGo', m).textContent = p.length ? `${n}개 삭제` : '삭제'; };
    $$('[data-t]', m).forEach(c => c.onchange = upd);
    $('#rdAll', m).onclick = () => { $$('[data-t]', m).forEach(c => c.checked = true); upd(); };
    $('#rdGo', m).onclick = () => {
      const p = new Set(picked()), n = [...p].reduce((a, k) => a + cnt[k], 0);
      if (!confirm(`참고자료 ${n}개(${[...p].join(', ')})를 삭제할까요? 되돌릴 수 없습니다.`)) return;
      Object.keys(t.refs).forEach(sid => { t.refs[sid] = t.refs[sid].filter(x => !p.has(x.title || '(제목 없음)')); if (!t.refs[sid].length) delete t.refs[sid]; });
      save(); close(); renderApp(); toast(`참고자료 ${n}개를 삭제했습니다`);
    };
  });
}
function levelWord(a, ac) {
  if (a.score == null) return '미평가';
  const p = a.score / a.max;
  if (ac.type === 'deduct') { const bad = a.items.filter(i => i.value && i.value !== '○').map(i => `${i.name} ${i.value === 'X' ? '미제출' : i.value === '●' ? '지연 제출' : i.value}`); return bad.length ? `참여함(${bad.join(', ')})` : '성실히 수행함'; }
  return p >= 0.95 ? '매우 우수' : p >= 0.85 ? '우수' : p >= 0.75 ? '보통' : '노력 필요';
}
function seteukPrompt(t, R, sid) {
  const cfg = t.config, r = R[sid], st = DB.students[sid], maxB = DB.settings.seteukBytes || 1500;
  const memos = st.memos.filter(m => m.termId === t.id).sort((a, b) => a.date.localeCompare(b.date)), refs = refsOf(t, sid);
  return `고등학교 ${cfg.grade}학년 「${cfg.subject}」 과목의 교과 세부능력 및 특기사항(세특) 초안을 써 주세요.

[수업·평가 활동]
${cfg.areas.map(a => `- ${a.name}: ${a.desc || ''}`).join('\n')}${cfg.seteukContext ? '\n- 수업 전반: ' + cfg.seteukContext : ''}

[교사 관찰 메모] (아래 메모와 참고자료에 근거해서만 쓸 것)
${memos.length ? memos.map(m => `- (${m.cat}) ${m.text}`).join('\n') : (refs.length ? '- (메모 없음)' : '- (메모 없음: 활동 참여 사실 위주로 짧게)')}
${refs.length ? `\n[과제·활동 참고자료] (학생이 한 과제·보고서 등을 요약한 자료)\n${refs.map(x => `- ${x.title ? x.title + ': ' : ''}${x.text.replace(/\s*\n\s*/g, ' ')}`).join('\n')}\n` : ''}
[참고용 수행 수준] (글에 점수·등급·척도·순위를 직접 쓰지 말 것)
${r.areas.map((a, i) => `- ${a.name}: ${levelWord(a, cfg.areas[i])}`).join('\n')}${r.abs ? `\n- 학기 전반 성취 수준: ${{ A: '매우 높음', B: '높음', C: '보통', D: '다소 낮음', E: '낮음' }[r.abs]}` : ''}

[작성 조건]
- 학교생활기록부 기재요령 준수: 점수·석차·등급, 교외 대회·수상·인증, 논문, 특정 기관·상호명, 사교육 관련 내용 쓰지 않기.
- 주어(학생 이름) 없이 '~함', '~임', '~보임' 같은 명사형 종결 문체, 한 문단.
- 메모·참고자료에 없는 활동·도서·탐구 주제를 지어내지 말고, 관찰된 사실 → 드러난 역량 순서로 구체적으로 쓰기.
- 분량: NEIS 기준 ${maxB}바이트(한글 약 ${Math.floor(maxB / 3)}자) 이내, 가능하면 ${Math.floor(maxB / 3 * 0.8)}자 안팎.
- 결과는 세특 문장만 출력.`;
}
function bulkPrompt(t, R, list) {
  const parts = list.filter(e => hasSeteukSrc(t, e.sid)).map(e => `### 학생 ${e.no}번\n` + seteukPrompt(t, R, e.sid).split('[교사 관찰 메모]')[1].split('[작성 조건]')[0].trim());
  return `아래 여러 학생 각각에 대해 고등학교 「${t.config.subject}」 세특 초안을 써 주세요. 학생마다 "### n번" 제목 아래에 결과만 쓰세요.\n\n[수업·평가 활동]\n${t.config.areas.map(a => `- ${a.name}: ${a.desc || ''}`).join('\n')}\n\n` + parts.join('\n\n') + `\n\n[작성 조건]\n` + seteukPrompt(t, R, list[0].sid).split('[작성 조건]')[1].replace('- 결과는 세특 문장만 출력.', '');
}
function basicDraft(t, R, sid) {
  const cfg = t.config, r = R[sid], st = DB.students[sid];
  const memos = st.memos.filter(m => m.termId === t.id).sort((a, b) => a.date.localeCompare(b.date));
  const end = (s) => { s = s.trim().replace(/[.。]$/, ''); if (/(함|임|음|됨|봄|짐|핌|냄|김|줌|움)$/.test(s)) return s + '.'; return s + '함.'; };
  const lines = cfg.areas.map((a, i) => { const lv = levelWord(r.areas[i], a); const base = a.name; return lv === '미평가' ? '' : `${base} 활동에 ${lv.startsWith('참여') || lv.startsWith('성실') ? '참여하여 과제를 수행함.' : ({ '매우 우수': '참여하여 개념을 정확하게 적용하는 모습을 보임.', '우수': '참여하여 개념을 바르게 이해하고 적용함.', '보통': '참여하여 기본 개념을 익힘.', '노력 필요': '참여하며 기본 개념을 다지려고 노력함.' })[lv]}`; }).filter(Boolean);
  const refLines = refsOf(t, sid).flatMap(x => x.text.split(/\n+|(?<=[.。])\s+/).map(z => z.trim()).filter(z => z.length > 1));
  return [...lines, ...memos.map(m => end(m.text)), ...refLines.map(end)].join(' ');
}
function aiReady() { const m = DB.settings.aiMode; return (m === 'api' && !!DB.settings.apiKey) || (m === 'sub' && !!API); }
async function callClaude(prompt) {
  if (DB.settings.aiMode === 'sub') { if (!API) throw new Error('구독 방식은 실행 파일에서만 됩니다'); const r = await fetch('/api/claude', { method: 'POST', headers: { 'X-Token': API }, body: prompt }); const tx = await r.text(); if (!r.ok) throw new Error(tx); return tx.trim(); }
  const res = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST', headers: { 'content-type': 'application/json', 'x-api-key': DB.settings.apiKey, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' }, body: JSON.stringify({ model: DB.settings.model || 'claude-sonnet-5-5', max_tokens: 2000, messages: [{ role: 'user', content: prompt }] }) });
  const j = await res.json(); if (!res.ok) throw new Error((j.error && j.error.message) || res.status);
  return j.content.filter(c => c.type === 'text').map(c => c.text).join('').trim();
}

/* ======================= 설정 ======================= */
const PRIVACY_NOTE = `<div class="banner warnbox"><b>개인정보 유출 주의</b><br>AI로 보내는 내용은 학교 밖(외부 서버)으로 전송됩니다. 메모에 학생 이름, 학번, 주민등록번호, 연락처, 주소, 건강·가정 형편 등 학생을 알아볼 수 있는 정보를 적지 마세요. 프로그램은 요청문에서 이름을 빼고 점수 대신 수준만 넣지만, 메모에 적은 내용은 그대로 전송됩니다. 학교의 개인정보 보호 지침을 먼저 확인하세요.</div>`;
function aiPanel(cfg) {
  const mode = DB.settings.aiMode || 'free';
  const seg = `<div class="seg dent" id="aiSeg">${[['free', '무료'], ['sub', '구독 (Claude Pro·Max)'], ['api', 'API 키']].map(([k, n]) => `<button data-ai="${k}" class="${mode === k ? 'on' : ''}">${n}</button>`).join('')}</div>`;
  let body = '';
  if (mode === 'free') body = `<p class="note">비용 없이 씁니다. [메모·세특]에서 <b>메모로 기본 초안 만들기</b>로 프로그램이 바로 초안을 만들거나, <b>AI 요청문 복사</b> 후 claude.ai 같은 AI 채팅 창(무료 계정 가능)에 붙여넣어 결과를 받아 옵니다.</p>`;
  else if (mode === 'sub') body = `<p class="note">Claude Pro·Max 구독이 있으면 이 컴퓨터에 설치한 <b>Claude Code</b>로 바로 작성합니다. 추가 요금 없이 구독 사용량 안에서 처리됩니다. ${API ? '' : '<b class="bad">이 기능은 실행 파일(성적확인.exe)에서만 됩니다.</b>'}</p>
      <div class="row"><button class="btn" id="subHow">준비 방법</button>${API ? '<button class="btn" id="subChk">연결 확인</button><span class="note" id="subMsg"></span>' : ''}</div>`;
  else body = `<div class="form-grid"><label>Anthropic API 키<input type="password" data-b="S.apiKey" data-t="str" value="${esc(DB.settings.apiKey)}" placeholder="sk-ant-…" autocomplete="off"></label><label>모델${inp('S.model')}</label></div>
      <p class="note">API 키는 <a href="#" id="apiLink">Anthropic 콘솔</a>에서 만들고, 쓴 만큼 요금이 나갑니다. 키는 이 컴퓨터의 자료 파일에만 저장됩니다(비밀번호를 정하면 암호화).</p>`;
  return `${PRIVACY_NOTE}<div style="margin:14px 0 10px">${seg}</div>${body}
    <div class="form-grid" style="margin-top:12px"><label>세특 최대 바이트${inp('S.seteukBytes', 'number')}</label></div>
    <label class="note" style="display:block;margin-top:8px">수업 전반 설명 (세특 요청문에 함께 들어감)<textarea data-b="T.config.seteukContext" data-t="str" rows="2">${esc(cfg.seteukContext || '')}</textarea></label>`;
}
async function reLogin() { try { await api('/api/claude/console?do=login'); toast('새 창에서 브라우저 로그인을 마친 뒤, [연결 확인]이나 [AI로 바로 작성]을 다시 누르세요', 6000); } catch (e) { toast(e.message, 6000); } }
function subHowTo() {
  modal(`<h2>구독(Claude Pro·Max)으로 쓰는 준비</h2>
    <ol style="line-height:1.9;padding-left:20px;margin:0">
      <li><b>Claude 구독 확인</b> — claude.ai에서 Pro 또는 Max 요금제를 쓰고 있어야 합니다. 무료 계정은 이 방식을 쓸 수 없습니다.</li>
      <li><b>Claude Code 설치</b> — ${API ? '<button class="btn small primary" id="ccInst">설치 창 열기</button> 를 누르면 PowerShell이 열려 바로 설치합니다. 직접 하려면 ' : ''}시작 메뉴에서 <b>PowerShell</b>을 열고 아래 명령을 붙여넣어 실행합니다.<br><code class="cmd">irm https://claude.ai/install.ps1 | iex</code><br><span class="note">설치 방법은 바뀔 수 있으니 <a href="#" data-url="https://code.claude.com/docs/en/setup">Claude Code 설치 안내</a>를 함께 확인하세요.</span></li>
      <li><b>로그인</b> — ${API ? '<button class="btn small primary" id="ccLogin">로그인 창 열기</button> 를 누르거나, ' : ''}<b>새로 연</b> PowerShell에 <code class="cmd">claude auth login</code>을 입력합니다. 브라우저가 열리면 구독 중인 계정으로 로그인·승인하고 창을 닫습니다.<br><span class="note">설치 직후 <b>이미 열려 있던</b> PowerShell에서는 'claude'를 찾지 못한다는 오류가 납니다. 창을 닫고 새로 열거나 [로그인 창 열기]를 쓰세요.</span></li>
      <li><b>연결 확인</b> — 이 프로그램을 다시 실행하고 [설정 → 세특 AI → 구독]에서 <b>연결 확인</b>을 누릅니다. '연결됨 · 로그인 확인'이 보이면 준비 끝입니다.<br><span class="note">로그인은 시간이 지나면 끝날 수 있습니다. '로그인이 끝났습니다'가 나오면 [로그인 창 열기]로 다시 로그인하세요.</span></li>
      <li><b>사용</b> — [메모·세특]에서 <b>AI로 바로 작성</b>을 누르면 Claude Code가 초안을 만들어 넣습니다. 한 명에 30초~1분쯤 걸립니다.</li></ol>
    <p class="note" style="margin-top:12px">학교 컴퓨터에서는 설치가 막혀 있을 수 있습니다. 그때는 [무료] 방식(요청문 복사 → claude.ai에 붙여넣기)을 쓰세요. 구독 사용량 한도 안에서만 작성됩니다.</p>
    ${PRIVACY_NOTE}
    <div class="row" style="justify-content:flex-end;margin-top:12px"><button class="btn primary" data-close>확인</button></div>`, (m) => {
    copyBtns(m);
    const run = async (what) => { try { await api('/api/claude/console?do=' + what); toast(what === 'install' ? 'PowerShell 창에서 설치가 진행됩니다' : '새 창에서 로그인을 진행하세요', 4000); } catch (e) { toast(e.message, 6000); } };
    if ($('#ccInst', m)) $('#ccInst', m).onclick = () => run('install');
    if ($('#ccLogin', m)) $('#ccLogin', m).onclick = () => run('login');
  });
}
function getPath(o, p) { return p.split('.').reduce((a, k) => a == null ? a : a[k], o); }
function setPath(o, p, v) { const ks = p.split('.'); const last = ks.pop(); const tgt = ks.reduce((a, k) => a[k], o); tgt[last] = v; }
function inp(path, type = 'text', attrs = '') { const root = path.startsWith('S.') ? DB.settings : T(); const v = getPath(root, path.slice(2)); return type === 'check' ? `<input type="checkbox" data-b="${path}" data-t="bool" ${v ? 'checked' : ''} ${attrs}>` : `<input type="${type}" data-b="${path}" data-t="${type === 'number' ? 'num' : 'str'}" value="${esc(v ?? '')}" ${attrs}>`; }
const ordBtns = (path, i, n) => `<span class="ord"><button type="button" data-mv="${path}|${i}|-1" ${i === 0 ? 'disabled' : ''} aria-label="위로">▲</button><button type="button" data-mv="${path}|${i}|1" ${i === n - 1 ? 'disabled' : ''} aria-label="아래로">▼</button></span>`;
function renderSettings() {
  const t = T(), cfg = t.config;
  $('#main').innerHTML = pageHead('설정', '', '과목별 영역·반영 비율·분할점수·대상 학생은 [과목 설정]에서 고칩니다.') + `
  <div class="clay panel"><h3>학교급</h3><div class="row"><div class="seg dent" id="lvSeg">${[['high', '고등학교'], ['middle', '중학교']].map(([v, n]) => `<button data-lv="${v}" class="${(DB.settings.level || 'high') === v ? 'on' : ''}">${n}</button>`).join('')}</div>
    <span class="note">${isMiddle() ? '중학교: 성취도는 A~E 고정 기준(90·80·70·60%)으로 매기고, 분할점수·석차·석차등급은 쓰지 않습니다.' : '고등학교: 과목마다 성취도 단계(5단계·3단계)·분할점수·최성보를 정하고 석차등급(5등급)을 계산합니다.'}</span></div></div>
  <div class="clay panel" id="aiPanel"><h3>세특 AI</h3>${aiPanel(cfg)}</div>
  <div class="clay panel" id="mobSet"><h3>모바일 (휴대폰·태블릿로 보내기)</h3>${mobSettingsHTML()}</div>
  <div class="clay panel" id="secPanel"><h3>보안 — 교사 비밀번호 ${KEY ? '<small class="ok">설정됨 · 자료 암호화 중</small>' : '<small class="bad">없음</small>'}</h3>
    <div class="row"><input type="password" id="pw1" placeholder="새 비밀번호 (8자 이상)" autocomplete="new-password"><span id="pwStr" class="pwstr"></span><input type="password" id="pw2" placeholder="한 번 더" autocomplete="new-password"><button class="btn primary" id="pwSet">${KEY ? '비밀번호 바꾸기' : '비밀번호 정하기'}</button>${KEY ? '<button class="btn danger" id="pwOff">암호화 해제</button>' : ''}</div>
    <div class="note">${KEY ? '성적·메모가 비밀번호로 암호화되어 저장되고, 프로그램을 열 때마다 비밀번호를 묻습니다.' : API ? '비밀번호가 없어도 성적 파일은 <b>이 컴퓨터의 Windows 계정으로 잠가</b> 저장합니다. 파일만 복사해 다른 컴퓨터나 다른 계정에서 열면 읽을 수 없습니다. 같은 계정으로 로그인한 사람까지 막으려면 비밀번호를 정하세요.' : '비밀번호를 정하면 이 브라우저에 저장되는 성적·메모가 암호화됩니다.'} 비밀번호를 잊으면 복구할 수 없으니 백업 파일을 꼭 받아 두세요.</div></div>
  <div class="clay panel"><h3>데이터</h3><div class="row"><button class="btn" id="bkOut">백업 파일 내려받기</button><label class="btn">백업 불러오기<input type="file" id="bkIn" accept=".json" hidden></label><button class="btn danger" id="wipe">모든 자료 지우기</button></div>
    <div class="note">${API ? '자료는 프로그램 옆 <b>성적확인_자료</b> 폴더에 저장됩니다(인터넷으로 전송되지 않음). 매일 자동 백업이 <b>백업</b> 폴더에 최근 30일치 남습니다. [모든 자료 지우기] 뒤에도 그 폴더의 자동 백업은 남으니, 완전히 지우려면 백업 폴더도 지우세요.' : '자료는 이 브라우저 안에만 저장됩니다(인터넷으로 전송되지 않음). 브라우저 기록 삭제 시 함께 지워질 수 있으니 주기적으로 백업하세요.'} ${KEY ? '백업 파일도 같은 비밀번호로 암호화됩니다.' : ''}</div></div>`;
  bindSettings();
}
function basisOpts(v) { return [['rounded2', '합계 소수 둘째 자리 (셋째 자리에서 반올림)'], ['rounded1', '합계 소수 첫째 자리'], ['rounded0', '합계 반올림 정수'], ['raw', '반올림 없이']].map(([k, n]) => `<option value="${k}" ${v === k ? 'selected' : ''}>${n}</option>`).join(''); }
function areaEditor(a, i) {
  const P = `T.config.areas.${i}`;
  let body = '';
  if (a.type === 'scale' || a.type === 'sum') {
    body += `<table class="mini"><tr><th>순서</th><th>항목</th><th>만점</th><th></th></tr>${a.items.map((it, j) => `<tr><td>${ordBtns(`areas.${i}.items`, j, a.items.length)}</td><td>${inp(`${P}.items.${j}.name`)}</td><td>${inp(`${P}.items.${j}.max`, 'number')}</td><td><button class="btn small danger" data-itdel="${i}.${j}">삭제</button></td></tr>`).join('')}</table><button class="btn small" data-itadd="${i}">항목 추가</button>`;
    if (a.type === 'scale') body += `<h4 style="margin:10px 0 4px;font-size:13px">척도 (합계 → 점수)</h4><table class="mini"><tr><th>척도</th><th>조건</th><th>기준 합계</th><th>부여 점수</th><th></th></tr>${a.bands.map((b, j) => `<tr><td>${inp(`${P}.bands.${j}.label`)}</td><td><select data-b="${P}.bands.${j}.op" data-t="str" data-r>${[['>', '초과 (>)'], ['>=', '이상 (≥)'], ['else', '그 외 전부']].map(([k, n]) => `<option value="${k}" ${b.op === k ? 'selected' : ''}>${n}</option>`).join('')}</select></td><td>${b.op === 'else' ? '' : inp(`${P}.bands.${j}.v`, 'number')}</td><td>${inp(`${P}.bands.${j}.points`, 'number')}</td><td><button class="btn small danger" data-bddel="${i}.${j}">삭제</button></td></tr>`).join('')}</table><button class="btn small" data-bdadd="${i}">척도 추가</button>`;
    else body += `<label style="display:block;margin-top:6px">${inp(`${P}.scaleTo`, 'check')} 항목 합계를 영역 만점으로 환산</label>`;
  } else if (a.type === 'deduct') {
    body += `<div class="form-grid" style="margin-bottom:6px"><label>기본 점수${inp(`${P}.base`, 'number')}</label><label>최저 점수${inp(`${P}.min`, 'number')}</label></div>
      <table class="mini"><tr><th>순서</th><th>항목</th><th>기호:점수</th><th></th></tr>${a.items.map((it, j) => `<tr><td>${ordBtns(`areas.${i}.items`, j, a.items.length)}</td><td>${inp(`${P}.items.${j}.name`)}</td><td><input data-marks="${i}.${j}" value="${esc(marksToStr(it.marks))}" style="width:200px"></td><td><button class="btn small danger" data-itdel="${i}.${j}">삭제</button></td></tr>`).join('')}</table><button class="btn small" data-itadd="${i}">항목 추가</button>`;
  }
  return `<div class="dent area-box"><div class="form-grid"><label>영역 이름 (엑셀 표기)${inp(`${P}.name`)}</label><label>나이스 영역명 (일괄등록 제목)${inp(`${P}.neisName`)}</label><label>만점${inp(`${P}.max`, 'number', 'data-r')}</label>
    <label>계산 방식<select data-b="${P}.type" data-t="str" data-r>${[['scale', '척도형'], ['deduct', '감점형 (기호)'], ['sum', '합산형'], ['direct', '직접 입력형']].map(([k, n]) => `<option value="${k}" ${a.type === k ? 'selected' : ''}>${n}</option>`).join('')}</select></label></div>
    <div class="form-grid" style="grid-template-columns:1fr 1fr;margin:10px 0"><label>활동 설명 (세특 요청문에 사용)<textarea data-b="${P}.desc" data-t="str" rows="2">${esc(a.desc || '')}</textarea></label>
    <label>산출 방식 설명 (적으면 [세부 영역] 팝업에 함께 표시)<textarea data-b="${P}.method" data-t="str" rows="2" placeholder="예) 단원평가 3회 합계를 척도로 바꿔 점수를 줍니다. 척도표는 자동으로 함께 표시됩니다.">${esc(a.method || '')}</textarea></label></div>${body}
    <div class="row between" style="margin-top:8px"><span class="note">영역 순서 ${ordBtns('areas', i, T().config.areas.length)}</span><button class="btn small danger" data-ardel="${i}">영역 삭제</button></div></div>`;
}
function bindConfig() {
  const t = T(), cfg = t.config, m = $('#main');
  m.addEventListener('change', (e) => {
    const el = e.target; const p = el.dataset.b;
    if (p) {
      const root = p.startsWith('S.') ? DB.settings : t; let v = el.dataset.t === 'bool' ? el.checked : el.dataset.t === 'num' ? (el.value === '' ? null : +el.value) : el.value;
      setPath(root, p.slice(2), v);
      if (p.endsWith('.type')) { const a = getPath(t, p.slice(2, -5)); if ((v === 'scale' || v === 'sum') && !(a.items && a.items[0] && a.items[0].max != null)) { a.items = [{ key: uid('i'), name: '항목1', max: 10, order: 1 }]; } if (v === 'scale' && !a.bands) a.bands = [{ label: 'A', op: '>', v: 0, points: a.max }, { label: 'B', op: 'else', v: null, points: 0 }]; if (v === 'deduct') { a.base = a.base ?? a.max; a.min = a.min ?? 0; if (!a.items || !a.items[0] || !a.items[0].marks) a.items = [{ key: uid('i'), name: '항목1', marks: { '○': 0, '●': -1, 'X': -2 } }]; } }
      save(); if (el.hasAttribute('data-r') || p.includes('.type') || p.startsWith('T.year') || p.startsWith('T.sem') || p.endsWith('subject')) { renderApp(); }
      return;
    }
    if (el.dataset.marks) { const [i, j] = el.dataset.marks.split('.').map(Number); cfg.areas[i].items[j].marks = parseMarks(el.value); save(); }
  });
  m.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
    const two = (s) => s.split('.').map(Number);
    if (d.mv) { const [path, i, dir] = d.mv.split('|'); const arr = getPath(cfg, path); const a = +i, b2 = a + +dir; if (b2 < 0 || b2 >= arr.length) return; [arr[a], arr[b2]] = [arr[b2], arr[a]]; save(); renderApp(); return; }
    if (d.sel) { DB.currentTermId = d.sel; save(); renderApp(); }
    else if (d.tdel) { const x = DB.terms.find(y => y.id === d.tdel); if (confirm(`${termLabel(x)} 과목과 그 점수를 모두 삭제할까요?`) && prompt('확인을 위해 "삭제"라고 입력하세요') === '삭제') { DB.terms = DB.terms.filter(y => y.id !== d.tdel); if (DB.currentTermId === d.tdel) DB.currentTermId = termsSorted().pop().id; save(); renderApp(); } }
    else if (d.exdel) { if (confirm('이 정기고사를 삭제할까요? 입력된 점수도 계산에서 빠집니다.')) { cfg.exams.splice(+d.exdel, 1); save(); renderApp(); } }
    else if (d.ardel) { if (confirm('이 영역을 삭제할까요?')) { cfg.areas.splice(+d.ardel, 1); save(); renderApp(); } }
    else if (d.itadd) { const a = cfg.areas[+d.itadd]; a.items.push(a.type === 'deduct' ? { key: uid('i'), name: '새 항목', marks: { '○': 0, '●': -1, 'X': -2 } } : { key: uid('i'), name: '새 항목', max: 10, order: a.items.length + 1 }); save(); renderApp(); }
    else if (d.itdel) { const [i, j] = two(d.itdel); cfg.areas[i].items.splice(j, 1); save(); renderApp(); }
    else if (d.bdadd) { const a = cfg.areas[+d.bdadd]; a.bands.splice(a.bands.length - 1, 0, { label: '?', op: '>', v: 0, points: 0 }); save(); renderApp(); }
    else if (d.bddel) { const [i, j] = two(d.bddel); cfg.areas[i].bands.splice(j, 1); save(); renderApp(); }
  });
  if ($('#exAdd')) $('#exAdd').onclick = () => { const k = uid('e'); cfg.exams.push({ key: k, name: '새 시험', max: 100, ratio: 0 }); cfg.cutoffsExam[k] = Object.assign({}, cfg.cutoffs); save(); renderApp(); };
  if ($('#arAdd')) $('#arAdd').onclick = () => { cfg.areas.push({ id: uid('a'), name: '새 영역', neisName: '새 영역', max: 10, type: 'direct', order: 80, desc: '', items: [] }); save(); renderApp(); };
}
function bindSettings() {
  const t = T(), cfg = t.config;
  bindConfig();
  $$('[data-lv]').forEach(b => b.onclick = () => { DB.settings.level = b.dataset.lv; SCHOOL_LEVEL = b.dataset.lv; save(); renderApp(); toast(b.dataset.lv === 'middle' ? '중학교로 바꿨습니다 — 분할점수·석차등급을 빼고 계산합니다' : '고등학교로 바꿨습니다'); });
  const bindAi = () => {
    $$('[data-ai]').forEach(b => b.onclick = () => { DB.settings.aiMode = b.dataset.ai; save(); $('#aiPanel').innerHTML = '<h3>세특 AI</h3>' + aiPanel(cfg); bindAi(); });
    if ($('#subHow')) $('#subHow').onclick = subHowTo;
    if ($('#apiLink')) $('#apiLink').onclick = (e) => { e.preventDefault(); openURL('https://console.anthropic.com/settings/keys'); };
    if ($('#subChk')) $('#subChk').onclick = async () => { $('#subMsg').textContent = '확인 중… (Claude에게 짧게 물어보는 중, 최대 1분)'; try { const r = await (await api('/api/claude/check')).json(); $('#subMsg').innerHTML = r.ok ? `<span class="ok">연결됨 · 로그인 확인 · ${esc(r.version)}</span>` : `<span class="bad">${esc(r.error)}</span>${r.version ? '' : ' — [준비 방법]을 확인하세요'}${/로그인/.test(r.error) ? ' <button class="btn small primary" id="reLogin">로그인 창 열기</button>' : ''}`; if ($('#reLogin')) $('#reLogin').onclick = reLogin; } catch (e) { $('#subMsg').textContent = '확인 실패'; } };
  };
  bindAi();
  bindMobSettings($('#mobSet'));
  $('#pw1').oninput = (ev) => { const v = ev.target.value, el = $('#pwStr'); if (!v) { el.textContent = ''; el.className = 'pwstr'; return; } const sc = pwScore(v); el.textContent = ['아주 약함', '약함', '보통', '강함', '아주 강함'][sc]; el.className = 'pwstr s' + sc; };
  $('#pwSet').onclick = async () => {
    const a = $('#pw1').value, b = $('#pw2').value;
    if (a.length < 8) { toast('8자 이상으로 정하세요'); return; } if (pwScore(a) < 2 && !confirm('추측하기 쉬운 비밀번호입니다. 그래도 쓸까요?')) return; if (a !== b) { toast('두 비밀번호가 다릅니다'); return; }
    SALT = CRYPTO.b64(CRYPTO.rand(16)); KEY = await CRYPTO.derive(a, CRYPTO.unb64(SALT), TEACHER_ITER); await persist(); toast('비밀번호를 정했습니다. 자료가 암호화되었습니다.'); renderApp();
  };
  if ($('#pwOff')) $('#pwOff').onclick = async () => { if (!confirm('암호화를 해제하면 이 컴퓨터에 성적이 암호 없이 저장됩니다. 계속할까요?')) return; KEY = null; SALT = null; await persist(); renderApp(); };
  $('#bkOut').onclick = async () => { const env = KEY ? { enc: true, salt: SALT, iter: TEACHER_ITER, ...(await CRYPTO.enc(KEY, DB)) } : { enc: false, data: DB }; download(`성적확인_백업_${today()}.json`, JSON.stringify(env), 'application/json'); };
  $('#bkIn').onchange = async (e) => {
    try {
      const env = JSON.parse(await e.target.files[0].text()); let data;
      if (env.enc) { const pw = prompt('백업 파일의 비밀번호'); if (pw == null) return; const k = await CRYPTO.derive(pw, CRYPTO.unb64(env.salt), env.iter); data = await CRYPTO.dec(k, env); } else data = env.data;
      if (!data || !data.terms) throw new Error('형식이 다릅니다');
      if (!confirm('지금 자료를 백업 파일 내용으로 바꿀까요?')) return;
      DB = data; migrate(); await persist(); toast('백업을 불러왔습니다'); renderApp();
    } catch (err) { toast('불러오기 실패: ' + (err.message || '비밀번호 확인')); }
  };
  $('#wipe').onclick = async () => {
    if (!(confirm('모든 과목·학생·성적·메모를 지웁니다. (세특 AI·클라우드 연결 설정은 남습니다) 백업을 받아 두셨나요?') && prompt('확인을 위해 "삭제"라고 입력하세요') === '삭제')) return;
    clearTimeout(saveTimer);
    if (!API) { localStorage.removeItem(LS); location.reload(); return; }
    const keep = Object.assign({}, DB.settings), ms = keep.mob;
    if (ms && ms.sends) { for (const x of ms.sends) if (!x.deleted && x.p !== 'f' && Date.now() < x.exp) { try { await api(`/api/cloud/delete?p=${x.p}&id=${encodeURIComponent(x.fid)}`, { method: 'POST' }); } catch (e) { } } ms.sends = []; }
    DB = newDB(); DB.settings = Object.assign(DB.settings || {}, keep); migrate();
    await persist(); UI.sid = null; UI.cls = null; UI.tab = 'view'; toast('모든 자료를 지웠습니다'); renderApp();
  };
}

window.addEventListener("DOMContentLoaded", boot);

function pwScore(v) {
  let sc = 0; const kinds = [/[a-z]/, /[A-Z]/, /[0-9]/, /[^A-Za-z0-9]/].filter(r => r.test(v)).length;
  if (v.length >= 8) sc++; if (v.length >= 12) sc++; if (kinds >= 3) sc++; if (v.length >= 16 || (v.length >= 10 && kinds === 4)) sc++;
  if (/^(.)\1+$/.test(v) || /(0123|1234|2345|3456|4567|5678|6789|abcd|qwer|asdf|pass|password|비밀번호)/i.test(v) || kinds === 1) sc = Math.min(sc, 1);
  return Math.max(0, Math.min(4, sc));
}

/* 명령·주소 옆 복사 단추 */
function copyBtns(root) {
  $$('code', root).forEach(c => {
    if (c.nextElementSibling && c.nextElementSibling.classList.contains('cpy')) return;
    const b = document.createElement('button'); b.className = 'cpy'; b.type = 'button'; b.title = '복사'; b.setAttribute('aria-label', '복사');
    b.innerHTML = svg('<rect x="9" y="9" width="12" height="12" rx="2"></rect><path d="M5 15V5a2 2 0 0 1 2-2h10"></path>', 15);
    b.onclick = async () => { const tx = c.textContent; try { await navigator.clipboard.writeText(tx); } catch (e) { const ta = document.createElement('textarea'); ta.value = tx; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); } b.classList.add('done'); toast('복사했습니다: ' + tx, 1800); setTimeout(() => b.classList.remove('done'), 1500); };
    c.after(b);
  });
}
/* 외부 주소는 기본 브라우저로 */
document.addEventListener('click', (e) => { const a = e.target.closest('a[data-url]'); if (!a) return; e.preventDefault(); openURL(a.dataset.url); });

/* 나이스 과목 표기: 나이스 화면 그대로 "과목명(학점)" — 예) 미적분Ⅰ(4) */
function neisLabel(cfg) {
  let v = (cfg.subjectNeis || '').trim();
  if (!v || v === '과목(학점)') v = cfg.credit ? `${cfg.subject}(${cfg.credit})` : '';
  return v.replace(/([가-힣])\s*(III|II|I)(?=\s*\(|$)/, (m, a, r) => a + ({ I: 'Ⅰ', II: 'Ⅱ', III: 'Ⅲ' })[r]);
}
const neisLabelOk = (cfg) => /\S\(\d+(\.\d+)?\)$/.test(neisLabel(cfg));
function askNeisLabel(t) {
  const cfg = t.config, cur = neisLabel(cfg);
  return new Promise(res => {
    modal(`<h2>나이스 과목 표기</h2>
      <p class="note">나이스는 엑셀의 과목 칸이 나이스 화면의 과목 표기와 똑같아야 받아 줍니다. 나이스 화면에 보이는 그대로 적어 주세요.<br>예) 화면에 <b>미적분Ⅰ(4)</b>로 나오면 과목명 <b>미적분Ⅰ</b>, 학점 <b>4</b></p>
      <div class="form-grid"><label>과목명<input id="nlS" value="${esc((cur.match(/^(.*)\(\d+(\.\d+)?\)$/) || [])[1] || cfg.subject)}"></label><label>학점<input id="nlC" type="number" min="1" value="${esc(cfg.credit || ((cur.match(/\((\d+)\)$/) || [])[1]) || '')}"></label></div>
      <p>엑셀에 들어갈 값: <b id="nlP"></b></p>
      <p class="note">로마 숫자는 Ⅰ·Ⅱ(특수문자)로 씁니다. 영문 I를 넣어도 자동으로 Ⅰ로 바꿉니다.</p>
      <div class="row" style="justify-content:flex-end;margin-top:12px"><button class="btn" id="nlN">취소</button><button class="btn primary" id="nlY">저장</button></div>`, (m, close) => {
      const val = () => { const c = { subject: $('#nlS', m).value.trim(), credit: +$('#nlC', m).value || '', subjectNeis: '' }; return { c, l: neisLabel(c) }; };
      const paint = () => { $('#nlP', m).textContent = val().l || '—'; }; paint();
      $('#nlS', m).oninput = paint; $('#nlC', m).oninput = paint;
      $('#nlN', m).onclick = () => { close(); res(false); };
      $('#nlY', m).onclick = () => { const { c, l } = val(); if (!c.subject || !c.credit) { toast('과목명과 학점을 넣으세요'); return; } cfg.credit = c.credit; cfg.subjectNeis = l; save(); close(); toast('나이스 과목 표기: ' + l); res(true); };
    });
  });
}

/* ======================= 결시 · 학적변동 ======================= */
function renderStatus() {
  const t = T(), cfg = t.config, cls = classesOf(t);
  if (UI.gridCls !== 'all' && !cls.includes(+UI.gridCls)) UI.gridCls = 'all';
  const rows = rosterSorted(t).filter(e => UI.gridCls === 'all' || e.cls === +UI.gridCls);
  const nEx = t.roster.filter(e => isExcluded(t.status[e.sid])).length;
  const nAb = t.roster.filter(e => Object.values(t.absent[e.sid] || {}).some(Boolean)).length;
  const sel = (attr, opts, v) => `<select ${attr}><option value="">${''}</option>${opts.map(o => `<option ${o === v ? 'selected' : ''}>${o}</option>`).join('')}</select>`;
  $('#main').innerHTML = pageHead('성적 입력', subSeg('inSub', [['grid', '성적표'], ['status', '결시·학적변동'], ['import', '불러오기 · 나이스 자료']])) + `
    <div class="row between"><div class="row"><select id="gcls"><option value="all">전체 반</option>${cls.map(c => `<option value="${c}" ${String(c) === String(UI.gridCls) ? 'selected' : ''}>${c}반</option>`).join('')}</select>
      <span class="note">학적변동 ${t.roster.filter(e => (t.status[e.sid] || {}).type).length}명 (산출 제외 ${nEx}명) · 결시 ${nAb}명</span></div></div>
    <div class="clay panel"><div class="note" style="margin-bottom:10px">
      • <b>학적변동</b>이 ${STATUS_EXCLUDE.join('·')}이면 그 학생은 석차·등급·성취도 비율·평균 <b>산출에서 빠집니다</b>(점수는 그대로 남음). 입학·재입학·편입학·전입학·복학은 표시만 하고 산출에 넣습니다.<br>
      • <b>결시</b>를 고른 시험은 그 시험의 응시자 통계(시험별 석차·성취도 비율)에서 빠집니다. 학기말 환산에는 [성적표]에 넣은 점수(학교 규정에 따른 인정점)가 쓰이고, 점수가 비어 있으면 미확정으로 남습니다.</div>
    ${rows.length ? `<div class="gridwrap"><table class="grid stgrid"><thead><tr><th>학번</th><th>이름</th><th>학적변동</th><th>비고</th>${cfg.exams.map(x => `<th>${esc(x.name)} 결시</th>`).join('')}</tr></thead><tbody>
    ${rows.map(e => { const st = t.status[e.sid] || {}, ab = t.absent[e.sid] || {}; return `<tr class="${isExcluded(st) ? 'exrow' : ''}"><td>${hakbun(cfg, e)}</td><td>${esc(sname(e.sid))}</td>
      <td>${sel(`data-st="${e.sid}"`, STATUS_TYPES, st.type || '')}</td><td><input data-stn="${e.sid}" value="${esc(st.note || '')}" title="예) 11/3 전출"></td>
      ${cfg.exams.map(x => `<td>${sel(`data-ab="${e.sid}|${x.key}"`, ABSENT_TYPES, ab[x.key] || '')}</td>`).join('')}</tr>`; }).join('')}</tbody></table></div>` : '<p class="note">학생이 없습니다.</p>'}</div>`;
  bindSeg();
  $('#gcls').onchange = (ev) => { UI.gridCls = ev.target.value; renderApp(); };
  $$('[data-st]').forEach(el => el.onchange = () => { const sid = el.dataset.st, v = el.value; const st = t.status[sid] || {}; if (v) t.status[sid] = Object.assign(st, { type: v }); else if (st.note) t.status[sid] = { note: st.note }; else delete t.status[sid]; save(); renderApp(); if (STATUS_EXCLUDE.includes(v)) toast(`${sname(sid)} — ${v}: 산출에서 뺐습니다`); });
  $$('[data-stn]').forEach(el => el.onchange = () => { const sid = el.dataset.stn; const st = t.status[sid] || {}; st.note = el.value.trim(); if (!st.type && !st.note) delete t.status[sid]; else t.status[sid] = st; save(); });
  $$('[data-ab]').forEach(el => el.onchange = () => { const [sid, k] = el.dataset.ab.split('|'); const ab = (t.absent[sid] = t.absent[sid] || {}); if (el.value) ab[k] = el.value; else delete ab[k]; if (!Object.keys(ab).length) delete t.absent[sid]; save(); });
}
