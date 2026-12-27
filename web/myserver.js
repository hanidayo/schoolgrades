/* ======================= 내 모바일 앱 (나만 쓰기 · M6 서버) =======================
   - 저장할 때마다(15초 모아서) 모든 학기 성적을 이 PC에서 암호화해 내 서버에 올린다. 서버는 열쇠를 모른다.
   - 1분마다 휴대폰에서 고친 점수를 받아와 반영한다. PC에서도 바뀐 점수(충돌)는 물어본다.
   - 휴대폰 연결은 QR 한 번(서버 열쇠 + 자료 열쇠). 기한 없이 보관. */
function mySet() { const d = { on: false, url: 'https://grades.hanidayo.kr', token: '', k: '', applied: [], lastUp: 0, lastPull: 0, lastErr: '', lastHash: '' }; const m = (DB.settings.my = DB.settings.my || {}); for (const k in d) if (m[k] === undefined) m[k] = d[k]; return m; }
const myOn = () => { const m = DB && DB.settings && DB.settings.my; return !!(m && m.on && m.token && m.url); };
const myUrl = (p) => mySet().url.trim().replace(/\/+$/, '') + p;
async function myFetch(p, opt = {}) {
  const r = await fetch(myUrl(p), { ...opt, cache: 'no-store', headers: { 'X-SG-Token': mySet().token.trim(), ...(opt.headers || {}) } });
  if (!r.ok && r.status !== 304) { let m = ''; try { m = (await r.json()).error; } catch (e) { } throw new Error(m || `서버 응답 ${r.status}`); }
  return r;
}
async function myKey() { const m = mySet(); if (!m.k) { m.k = b64url(CRYPTO.rand(32)); save(); } return crypto.subtle.importKey('raw', unb64url(m.k), 'AES-GCM', false, ['encrypt', 'decrypt']); }
function myPackage() {
  const m = mySet();
  return {
    level: DB.settings.level || 'high', created: Date.now(), applied: (m.applied || []).slice(-800), cur: DB.currentTermId,
    terms: DB.terms.filter(t => t.roster.length).map(t => ({ id: t.id, year: t.year, sem: t.sem, config: clone(t.config),
      roster: rosterSorted(t).map(e => ({ sid: e.sid, cls: e.cls, no: e.no, name: sname(e.sid) })), scores: clone(t.scores), status: clone(t.status || {}), absent: clone(t.absent || {}) }))
  };
}
let myUpTimer = null, myBusy = false;
function myQueue() { if (!myOn()) return; clearTimeout(myUpTimer); myUpTimer = setTimeout(() => myUpload(), 15000); }
async function myUpload(force) {
  if (!myOn() || myBusy) return; myBusy = true; const m = mySet();
  try {
    const pkg = myPackage(); const body = JSON.stringify({ ...pkg, created: 0 });
    const h = await CRYPTO.sha(body);
    if (!force && h === m.lastHash) return;
    const box = { sg: 1, kind: 'mine', id: uid('p'), ...(await CRYPTO.enc(await myKey(), pkg)) };
    await myFetch('/api/pkg', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(box) });
    m.lastHash = h; m.lastUp = Date.now(); m.lastErr = '';
  } catch (e) { m.lastErr = '올리기 실패: ' + e.message; }
  finally { myBusy = false; myPaint(); }
}
// 휴대폰에서 고친 점수 받아오기
async function myPull(manual) {
  if (!myOn()) return; const m = mySet();
  let list;
  try { list = await (await myFetch('/api/edits')).json(); m.lastPull = Date.now(); m.lastErr = ''; }
  catch (e) { m.lastErr = '받기 실패: ' + e.message; myPaint(); if (manual) toast(m.lastErr, 5000); return; }
  if (!list.length) { myPaint(); if (manual) toast('휴대폰에서 고친 내용이 없습니다'); return; }
  const key = await myKey(); const all = [], bad = [];
  for (const it of list) { try { const d = await CRYPTO.dec(key, it.box); (d.edits || []).forEach(x => all.push(x)); } catch (e) { bad.push(it.id); } }
  const seen = new Set(m.applied || []); const done = [], conflicts = []; let n = 0;
  const same = (a, b) => String(a ?? '') === String(b ?? '');
  const put = (t, x, v) => { const s = (t.scores[x.sid] = t.scores[x.sid] || {}); if (v === '' || v == null) delete s[x.key]; else s[x.key] = isNaN(+v) ? normMark(String(v)) : +v;
    t.editLog = t.editLog || []; t.editLog.unshift({ at: Date.now(), from: '내 모바일', sid: x.sid, hb: x.hb, name: x.name, label: x.label, ov: x.cur ?? '', nv: v, memo: x.memo || '' }); t.editLog = t.editLog.slice(0, 500); };
  for (const x of all) {
    if (seen.has(x.id)) continue;
    const t = DB.terms.find(o => o.id === x.termId); done.push(x.id);
    if (!t || !t.roster.some(e => e.sid === x.sid)) continue;
    const cur = (t.scores[x.sid] || {})[x.key]; x.cur = cur ?? '';
    if (same(cur, x.nv)) continue;
    if (same(cur, x.ov)) { put(t, x, x.nv); n++; } else conflicts.push({ t, x });
  }
  m.applied = [...(m.applied || []), ...done].slice(-800);
  try { await myFetch('/api/edits?ids=' + encodeURIComponent([...list.map(i => i.id)].join(',')), { method: 'DELETE' }); } catch (e) { }
  save();
  const after = () => { myUpload(true); const a = document.activeElement; if (!a || !/INPUT|TEXTAREA|SELECT/.test(a.tagName)) renderApp(); };
  if (n) toast(`휴대폰에서 고친 점수 ${n}건을 반영했습니다`, 5000);
  if (conflicts.length) {
    const show = (v) => v === '' || v == null ? '<span class="muted">빈칸</span>' : esc(String(v));
    modal(`<h2>휴대폰 수정 — PC에서도 바뀐 점수</h2>
      <p class="note">휴대폰에서 고치는 사이 PC에서도 바뀐 점수입니다. 휴대폰 값으로 바꿀 것만 고르세요. 고르지 않으면 PC 값을 그대로 둡니다.</p>
      <div style="max-height:50vh;overflow:auto"><table class="mini" style="width:100%"><tr><th></th><th>과목</th><th>학생</th><th>항목</th><th>휴대폰이 본 값</th><th>휴대폰</th><th>지금 PC</th></tr>
      ${conflicts.map((c, i) => `<tr><td><input type="checkbox" data-mc="${i}"></td><td>${esc(termLabel(c.t))}</td><td>${esc(c.x.hb)} ${esc(c.x.name)}</td><td>${esc(c.x.label)}</td><td>${show(c.x.ov)}</td><td><b>${show(c.x.nv)}</b></td><td>${show(c.x.cur)}</td></tr>`).join('')}</table></div>
      <div class="row" style="justify-content:flex-end;margin-top:12px"><button class="btn" data-close>PC 값 그대로</button><button class="btn primary" id="mcGo">고른 것만 휴대폰 값으로</button></div>`, (mm, close) => {
      $('#mcGo', mm).onclick = () => { const pick = $$('[data-mc]:checked', mm).map(b => conflicts[+b.dataset.mc]); pick.forEach(c => put(c.t, c.x, c.x.nv)); save(); close(); if (pick.length) toast(`${pick.length}건을 휴대폰 값으로 바꿨습니다`); after(); };
      $$('[data-close]', mm).forEach(b => b.addEventListener('click', after));
    });
  } else after();
}
function myStatusText() {
  const m = mySet(); if (!m.on) return '꺼짐';
  if (m.lastErr) return `<span class="bad">${esc(m.lastErr)}</span>`;
  return `<span class="ok">켜짐</span>${m.lastUp ? ` · 마지막 올림 ${dt(m.lastUp)}` : ' · 아직 올린 적 없음'}${m.lastPull ? ` · 마지막 받기 ${dt(m.lastPull)}` : ''}`;
}
function myPaint() { const s = document.getElementById('myStat'); if (s) s.innerHTML = myStatusText(); }
function mySettingsHTML() {
  const m = mySet();
  return `<p class="note" style="margin:0 0 10px">다른 선생님용 [모바일 보내기]와 따로, <b>나만 쓰는 모바일 앱</b>입니다. 저장할 때마다 모든 학기 성적을 이 PC에서 암호화해 내 서버(M6)에 올리고, 휴대폰에서 고친 점수는 1분마다 받아옵니다. 기한이 지나도 지우지 않습니다.</p>
    <label style="display:flex;gap:8px;align-items:center;font-weight:700"><input type="checkbox" id="myOnC" ${m.on ? 'checked' : ''}> 내 모바일 앱 쓰기</label>
    <div style="margin-top:10px;display:grid;grid-template-columns:1fr 1fr;gap:12px"><label>서버 주소<input id="myUrlI" value="${esc(m.url)}" placeholder="https://grades.hanidayo.kr"></label>
      <label>서버 열쇠<input id="myTokI" type="password" value="${esc(m.token)}" placeholder="서버 설치 끝에 나온 열쇠" autocomplete="off"></label></div>
    <div class="row" style="margin-top:10px;flex-wrap:wrap"><button class="btn" id="myTest">연결 확인</button><button class="btn primary" id="myQR">휴대폰 연결 QR</button><button class="btn" id="myUp">지금 올리기</button><button class="btn" id="myGet">휴대폰 수정 받기</button><button class="btn small danger" id="myRekey">자료 열쇠 바꾸기…</button></div>
    <div class="note" id="myStat" style="margin-top:8px">${myStatusText()}</div>
    <div class="note warn" style="margin-top:8px">서버에는 암호문만 저장되고 여는 열쇠는 이 PC와 연결한 휴대폰에만 있습니다. <b>QR은 모든 성적을 여는 열쇠</b>이니 다른 사람에게 보여 주지 마세요. 휴대폰을 잃어버리면 [자료 열쇠 바꾸기]를 누르세요.</div>`;
}
function bindMySettings(root) {
  if (!root) return; const m = mySet();
  const keep = () => { m.url = $('#myUrlI', root).value.trim(); m.token = $('#myTokI', root).value.trim(); save(); };
  $('#myUrlI', root).onchange = keep; $('#myTokI', root).onchange = keep;
  $('#myOnC', root).onchange = (e) => { keep(); m.on = e.target.checked; save(); myPaint(); if (m.on) { myUpload(true); myPull(); } };
  $('#myTest', root).onclick = async () => { keep(); const s = $('#myStat', root); s.textContent = '확인 중…';
    try { const r = await (await myFetch('/api/ping')).json(); s.innerHTML = `<span class="ok">연결됨</span> · 서버 자료 ${r.pkgAt ? dt(r.pkgAt) + ' 올림' : '아직 없음'} · 받을 수정 ${r.edits}건`; }
    catch (e) { s.innerHTML = `<span class="bad">연결 실패: ${esc(e.message)}</span> — 주소와 서버 열쇠를 확인하세요`; } };
  $('#myQR', root).onclick = async () => {
    keep(); if (!m.token || !m.url) { toast('서버 주소와 서버 열쇠를 먼저 넣으세요'); return; }
    await myKey();
    const link = `${m.url.replace(/\/+$/, '')}/#t=${encodeURIComponent(m.token)}&k=${m.k}`;
    let svg; try { svg = QR.svg(link, { ecl: 'M', border: 4 }); } catch (e) { toast('QR을 만들지 못했습니다: ' + e.message); return; }
    modal(`<h2>휴대폰 카메라로 찍으세요</h2><div class="qrbox">${svg}</div>
      <p class="note" style="text-align:center">처음 한 번만 찍으면 됩니다. 휴대폰에서 잠금 PIN을 정한 뒤, 사파리 <b>공유 → 홈 화면에 추가</b>로 앱처럼 쓰세요.<br><b class="bad">이 QR은 모든 성적을 여는 열쇠입니다. 다른 사람에게 보여 주지 마세요.</b></p>
      <div class="row" style="justify-content:flex-end"><button class="btn primary" data-close>닫기</button></div>`);
    if (!m.on) { m.on = true; $('#myOnC', root).checked = true; save(); }
    myUpload(true);
  };
  $('#myUp', root).onclick = async () => { keep(); if (!m.on) { toast('[내 모바일 앱 쓰기]를 먼저 켜세요'); return; } await myUpload(true); toast(m.lastErr || '올렸습니다', 4000); };
  $('#myGet', root).onclick = () => { keep(); if (!m.on) { toast('[내 모바일 앱 쓰기]를 먼저 켜세요'); return; } myPull(true); };
  $('#myRekey', root).onclick = () => {
    if (!confirm('자료 열쇠를 새로 만듭니다. 지금까지 연결한 휴대폰은 더 이상 열 수 없고, 새 QR로 다시 연결해야 합니다.\n휴대폰에서 아직 받아오지 않은 수정은 사라집니다. 계속할까요?')) return;
    m.k = b64url(CRYPTO.rand(32)); m.applied = []; m.lastHash = ''; save(); myUpload(true); toast('열쇠를 바꿨습니다. [휴대폰 연결 QR]로 다시 연결하세요', 6000);
  };
}
// 숨은 설정: 왼쪽 아래 버전 글자를 5번 누르면 [설정]에 '내 모바일 앱'이 나타난다 (다른 선생님 화면에는 안 보임)
document.addEventListener('click', (e) => {
  const v = e.target.closest && e.target.closest('#verTap'); if (!v || typeof DB === 'undefined' || !DB) return;
  const now = Date.now(); window.__vt = (window.__vt || []).filter(t => now - t < 3000); window.__vt.push(now);
  if (window.__vt.length >= 5) { window.__vt = []; const m = mySet(); m.unlocked = !m.unlocked; save(); toast(m.unlocked ? '[설정]에 내 모바일 앱이 나타났습니다' : '내 모바일 앱 설정을 숨겼습니다'); if (UI.tab === 'settings') renderApp(); }
});
// 저장할 때마다 올리기 예약 · 1분마다 휴대폰 수정 받기
(() => {
  const _save = save;
  save = function () { _save(); myQueue(); };
  setInterval(() => { if (typeof DB !== 'undefined' && DB && document.visibilityState === 'visible') myPull(); }, 60000);
  window.addEventListener('focus', () => { if (typeof DB !== 'undefined' && DB) { const m = DB.settings && DB.settings.my; if (m && Date.now() - (m.lastPull || 0) > 20000) myPull(); } });
  setTimeout(() => { if (typeof DB !== 'undefined' && DB && myOn()) { myUpload(); myPull(); } }, 4000);
})();
