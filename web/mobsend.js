/* ===== 모바일로 보내기 / 모바일 수정 내용 반영 ===== */
const MOB_PAGE_DEFAULT = 'https://hanidayo.github.io/schoolgrades/m/';
const PROV = { g: '구글 드라이브', o: '원드라이브', f: '파일로만' };
const b64url = (u8) => CRYPTO.b64(u8).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64url = (s) => CRYPTO.unb64(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
function mobSet() { return (DB.settings.mob = Object.assign({ provider: API ? 'g' : 'f', days: 2, page: MOB_PAGE_DEFAULT, g: { clientId: '', secret: '', apiKey: '' }, o: { clientId: '' }, sends: [] }, DB.settings.mob || {})); }
const dt = (ms) => new Date(ms).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', weekday: 'short', hour: '2-digit', minute: '2-digit' });
let CLOUD = null;
async function cloudStatus() { if (!API) return null; try { CLOUD = await (await api('/api/cloud/status')).json(); } catch (e) { CLOUD = null; } return CLOUD; }

/* --- 기한 지난 파일 정리 (프로그램 시작할 때) --- */
async function mobCleanup() {
  if (!DB || !API) return; const ms = mobSet(); let ch = false;
  for (const s of ms.sends) {
    if (!s.deleted && s.p !== 'f' && Date.now() > s.exp) { try { await api(`/api/cloud/delete?p=${s.p}&id=${encodeURIComponent(s.fid)}`, { method: 'POST' }); s.deleted = Date.now(); ch = true; } catch (e) { } }
  }
  const keep = ms.sends.filter(s => Date.now() < s.exp + 30 * 86400000); if (keep.length !== ms.sends.length) { ms.sends = keep; ch = true; }
  if (ch) save();
}

/* --- 보낼 묶음 만들기: 고른 반만 이름 포함, 다른 반은 등급 계산용 점수만(이름·반·번호 없음) --- */
function mobilePackage(classes, exp) {
  const t = T(), sel = new Set(classes);
  const roster = [], scores = {}, idmap = {}; let k = 0;
  for (const e of rosterSorted(t)) {
    const sc = t.scores[e.sid] || {};
    if (sel.has(e.cls)) { roster.push({ sid: e.sid, cls: e.cls, no: e.no, name: sname(e.sid) }); scores[e.sid] = clone(sc); }
    else { const x = 'x' + (++k); roster.push({ sid: x, cls: 0, no: k, name: '' }); scores[x] = clone(sc); idmap[e.sid] = x; }
  }
  const remap = (obj) => { const o = {}; Object.entries(obj || {}).forEach(([sid, v]) => { const n = sel.has((t.roster.find(e => e.sid === sid) || {}).cls) ? sid : idmap[sid]; if (n) o[n] = clone(v); }); return o; };
  const cfg = t.config;
  return { level: DB.settings.level || 'high', title: `${t.year}학년도 ${t.sem}학기 ${cfg.subject} · ${classes.map(c => c + '반').join(', ')}`, created: Date.now(), exp, term: { id: t.id, year: t.year, sem: t.sem, config: clone(cfg), roster, scores, status: remap(t.status), absent: remap(t.absent) } };
}

function openMobileSend() {
  const t = T(), ms = mobSet(), cls = classesOf(t);
  if (!cls.length) { toast('학생 명단이 없습니다'); return; }
  const provs = API ? ['g', 'o', 'f'] : ['f'];
  modal(`<h2>모바일로 보내기</h2>
    <p class="note">성적을 암호화한 뒤 보냅니다. 열쇠는 QR(또는 비밀번호)에만 있어서, 클라우드에 올라간 파일만으로는 열 수 없습니다.</p>
    <h3>반</h3>${clsChecks('msC', cls)}
    <h3>보관 기한 <small>지나면 클라우드 파일과 모바일 저장분이 지워집니다</small></h3>
    <div class="seg dent" id="msD">${[1, 2, 3, 7].map(d => `<button data-v="${d}" class="${ms.days === d ? 'on' : ''}">${d}일</button>`).join('')}</div>
    <h3>보내는 방법</h3><div class="seg dent" id="msP">${provs.map(p => `<button data-v="${p}" class="${ms.provider === p ? 'on' : ''}">${PROV[p]}</button>`).join('')}</div>
    <div id="msInfo" class="note" style="margin-top:8px"></div>
    <div id="msPw" style="display:none;margin-top:10px" class="row"><input type="password" id="msPw1" placeholder="파일 비밀번호 (6자 이상)"><span class="note">모바일 기기에서 파일을 열 때 입력합니다</span></div>
    <p class="note">보여 주는 항목은 [학생 확인]에서 고른 그대로입니다. 메모·세특은 보내지 않습니다.</p>
    <div class="row" style="justify-content:flex-end;margin-top:14px"><button class="btn" data-close>취소</button><button class="btn primary" id="msGo">만들기</button></div>`, (m, close) => {
    let p = provs.includes(ms.provider) ? ms.provider : 'f', days = ms.days;
    const info = () => {
      const st = CLOUD && CLOUD[p];
      $('#msInfo', m).innerHTML = p === 'f' ? '암호화된 파일(.sgm)을 내보내기 폴더에 저장합니다. USB·메신저 등으로 모바일 기기로 옮긴 뒤 모바일 페이지에서 [파일로 열기].'
        : st && st.connected ? `<span class="ok">● 연결됨</span> ${esc(st.user || '')} — 올린 뒤 QR을 보여 드립니다.${p === 'o' ? ' 원드라이브 QR은 1시간 안에 찍어야 합니다(지나면 [QR 다시 보기]).' : ''}`
          : `<span class="bad">● 연결 안 됨</span> — [설정 → 모바일]에서 먼저 연결해 주세요.`;
      $('#msPw', m).style.display = p === 'f' ? '' : 'none';
    };
    cloudStatus().then(info); info();
    $$('#msD button', m).forEach(b => b.onclick = () => { days = +b.dataset.v; $$('#msD button', m).forEach(x => x.classList.toggle('on', x === b)); });
    $$('#msP button', m).forEach(b => b.onclick = () => { p = b.dataset.v; $$('#msP button', m).forEach(x => x.classList.toggle('on', x === b)); info(); });
    $('#msGo', m).onclick = async () => {
      const classes = $$('#msC input:checked', m).map(x => +x.value); if (!classes.length) { toast('학급을 하나 이상 고르세요'); return; }
      if (p !== 'f' && !(CLOUD && CLOUD[p] && CLOUD[p].connected)) { toast('클라우드를 먼저 연결해 주세요'); return; }
      if (p === 'g' && !ms.g.apiKey) { toast('[설정 → 모바일]에 구글 API 키를 넣어 주세요'); return; }
      const pw = $('#msPw1', m).value; if (p === 'f' && pw.length < 6) { toast('파일 비밀번호를 6자 이상 정하세요'); return; }
      if (!(await mobWarn())) return;
      const btn = $('#msGo', m); btn.disabled = true; btn.textContent = '만드는 중…';
      try {
        ms.provider = p; ms.days = days;
        const exp = Date.now() + days * 86400000, raw = CRYPTO.rand(32), id = uid('m');
        const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
        const box = { sg: 1, kind: 'mobile', id, exp, ...(await CRYPTO.enc(key, mobilePackage(classes, exp))) };
        const rec = { id, p, exp, created: Date.now(), classes, k: b64url(raw) };
        if (p === 'f') {
          const s = CRYPTO.rand(16), wk = await CRYPTO.derive(pw, s, 310000), iv = CRYPTO.rand(12);
          box.wrap = { s: CRYPTO.b64(s), i: CRYPTO.b64(iv), c: CRYPTO.b64(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, wk, raw)), iter: 310000 };
          await download(`성적_모바일_${today()}.sgm`, JSON.stringify(box), 'application/octet-stream');
        } else {
          const r = await (await api('/api/cloud/upload', { method: 'POST', body: JSON.stringify({ p, name: `sg_${id}.sgm`, data: JSON.stringify(box) }) })).json();
          rec.fid = r.id; rec.url = r.url || '';
        }
        ms.sends.unshift(rec); save(); close();
        if (p !== 'f') showMobileQR(rec); else renderApp();
      } catch (e) { toast(e.message, 7000); btn.disabled = false; btn.textContent = '만들기'; }
    };
  });
}
function mobLink(rec) {
  const ms = mobSet(), base = (ms.page || MOB_PAGE_DEFAULT).replace(/#.*$/, '');
  if (rec.p === 'g') return `${base}#p=g&f=${encodeURIComponent(rec.fid)}&a=${encodeURIComponent(ms.g.apiKey)}&k=${rec.k}`;
  return `${base}#p=o&u=${b64url(new TextEncoder().encode(rec.url))}&k=${rec.k}`;
}
async function showMobileQR(rec) {
  if (rec.deleted || Date.now() > rec.exp) { toast('기한이 지났거나 지운 자료입니다'); return; }
  if (rec.p === 'o') { try { rec.url = (await (await api(`/api/cloud/link?p=o&id=${encodeURIComponent(rec.fid)}`)).json()).url; save(); } catch (e) { toast(e.message, 6000); return; } }
  const link = mobLink(rec);
  let svg; try { svg = QR.svg(link, { ecl: link.length > 900 ? 'L' : 'M', border: 4 }); } catch (e) { toast('QR을 만들지 못했습니다: ' + e.message); return; }
  modal(`<h2>휴대폰·태블릿 카메라로 찍으세요</h2>
    <div class="qrbox">${svg}</div>
    <p class="note" style="text-align:center">${esc(rec.classes.map(c => c + '반').join(', '))} · ${PROV[rec.p]} · <b>${dt(rec.exp)}까지</b>${rec.p === 'o' ? '<br>원드라이브 주소는 지금부터 1시간 동안 유효합니다.' : ''}<br>이 QR에는 성적을 여는 열쇠가 들어 있습니다. 학생이 볼 수 있는 곳에 띄워 두지 마세요.</p>
    <div class="row" style="justify-content:flex-end"><button class="btn primary" data-close>닫기</button></div>`);
}
function mobSendsHTML() {
  const ms = mobSet(); if (!ms.sends.length) return '<p class="note">아직 보낸 자료가 없습니다.</p>';
  return `<table class="mini" style="width:100%"><tr><th>만든 때</th><th>반</th><th>방법</th><th>기한</th><th></th></tr>${ms.sends.map((s, i) => {
    const live = !s.deleted && Date.now() < s.exp;
    return `<tr><td>${dt(s.created)}</td><td>${esc(s.classes.map(c => c + '반').join(', '))}</td><td>${PROV[s.p]}</td><td>${live ? dt(s.exp) : `<span class="muted">${s.deleted ? '지움' : '기한 지남'}</span>`}</td><td style="text-align:right">${live && s.p !== 'f' ? `<button class="btn small" data-qr="${i}">QR 다시 보기</button> <button class="btn small danger" data-mdel="${i}">지금 지우기</button>` : ''}</td></tr>`;
  }).join('')}</table>`;
}
function bindMobSends(root) {
  const ms = mobSet();
  $$('[data-qr]', root).forEach(b => b.onclick = () => showMobileQR(ms.sends[+b.dataset.qr]));
  $$('[data-mdel]', root).forEach(b => b.onclick = async () => {
    const s = ms.sends[+b.dataset.mdel]; if (!confirm('클라우드에 올린 파일을 지금 지울까요? 이미 받은 모바일 기기의 자료는 기한까지 남아 있습니다.')) return;
    try { await api(`/api/cloud/delete?p=${s.p}&id=${encodeURIComponent(s.fid)}`, { method: 'POST' }); s.deleted = Date.now(); save(); renderApp(); toast('지웠습니다'); } catch (e) { toast(e.message, 6000); }
  });
}

/* --- 모바일 기기에서 돌아온 수정 내용 (.sge) --- */
async function importEdits(file) {
  let box; try { box = JSON.parse(await file.text()); } catch (e) { toast('파일을 읽지 못했습니다'); return; }
  if (!box || box.sg !== 1 || box.kind !== 'edits') { toast('모바일 수정 내용 파일이 아닙니다'); return; }
  const rec = mobSet().sends.find(s => s.id === box.id);
  if (!rec) { toast('이 프로그램에서 보낸 자료의 수정 내용이 아닙니다 (또는 30일이 지나 열쇠를 지웠습니다)', 6000); return; }
  let data; try { data = await CRYPTO.dec(await crypto.subtle.importKey('raw', unb64url(rec.k), 'AES-GCM', false, ['decrypt']), box); } catch (e) { toast('수정 내용을 풀지 못했습니다'); return; }
  const t = T(); if (!t.roster.length) return;
  const cur = (sid, k) => { const v = (t.scores[sid] || {})[k]; return v == null ? '' : v; };
  const same = (a, b) => String(a) === String(b);
  const rows = data.edits.map(x => {
    const ok = t.roster.some(e => e.sid === x.sid), c = ok ? cur(x.sid, x.key) : '';
    const st = !ok ? 'none' : same(c, x.nv) ? 'done' : same(c, x.ov) ? 'ok' : 'conflict';
    return { ...x, c, st };
  });
  const show = (v) => v === '' || v == null ? '<span class="muted">빈칸</span>' : esc(String(v));
  modal(`<h2>모바일 수정 내용 반영</h2>
    <p class="note">${esc(rec.classes.map(c => c + '반').join(', '))} · 보낸 때 ${dt(rec.created)} · 수정 ${rows.length}건. 반영할 것만 고르세요.</p>
    <div style="max-height:52vh;overflow:auto"><table class="mini" style="width:100%"><tr><th></th><th>학생</th><th>항목</th><th>보낼 때</th><th>모바일</th><th>지금 PC</th><th>메모</th></tr>
    ${rows.map((r, i) => `<tr class="${r.st === 'conflict' ? 'conf' : ''}"><td>${r.st === 'ok' || r.st === 'conflict' ? `<input type="checkbox" data-ap="${i}" ${r.st === 'ok' ? 'checked' : ''}>` : ''}</td><td>${esc(r.hb)} ${esc(r.name)}</td><td>${esc(r.label)}</td><td>${show(r.ov)}</td><td><b>${show(r.nv)}</b></td><td>${show(r.c)}${r.st === 'conflict' ? '<br><small class="bad">PC에서도 바뀜</small>' : r.st === 'done' ? '<br><small class="ok">이미 반영됨</small>' : r.st === 'none' ? '<br><small class="bad">학생 없음</small>' : ''}</td><td><small>${esc(r.memo || '')}</small></td></tr>`).join('')}</table></div>
    <div class="row" style="justify-content:flex-end;margin-top:14px"><button class="btn" data-close>취소</button><button class="btn primary" id="apGo">고른 항목 반영</button></div>`, (m, close) => {
    $('#apGo', m).onclick = () => {
      const pick = $$('[data-ap]:checked', m).map(x => rows[+x.dataset.ap]); if (!pick.length) { toast('고른 항목이 없습니다'); return; }
      if (pick.some(r => r.st === 'conflict') && !confirm('PC에서도 바뀐 점수를 모바일 값으로 덮어씁니다. 계속할까요?')) return;
      t.editLog = t.editLog || [];
      for (const r of pick) { setScore(r.sid, r.key, r.nv === '' ? '' : r.nv); t.editLog.unshift({ at: Date.now(), from: '모바일', sid: r.sid, hb: r.hb, name: r.name, label: r.label, ov: r.c, nv: r.nv, memo: r.memo || '' }); }
      t.editLog = t.editLog.slice(0, 500); save(); close(); toast(`${pick.length}건을 반영했습니다`); renderApp();
    };
  });
}
function editLogHTML() {
  const L = (T().editLog || []).slice(0, 30); if (!L.length) return '<p class="note">반영한 수정이 없습니다.</p>';
  const v = (x) => x === '' || x == null ? '빈칸' : String(x);
  return `<table class="mini" style="width:100%"><tr><th>반영한 때</th><th>학생</th><th>항목</th><th>바뀐 점수</th><th>메모</th></tr>${L.map(x => `<tr><td>${dt(x.at)}</td><td>${esc(x.hb)} ${esc(x.name)}</td><td>${esc(x.label)}</td><td>${esc(v(x.ov))} → <b>${esc(v(x.nv))}</b></td><td><small>${esc(x.memo)}</small></td></tr>`).join('')}</table>`;
}

/* --- 설정: 모바일 --- */
function mobSettingsHTML() {
  const ms = mobSet(), st = CLOUD || {};
  const stat = (p) => !API ? '<span class="muted">프로그램(exe)에서만 연결할 수 있습니다</span>' : st[p] && st[p].connected ? `<span class="ok">● 연결됨</span> ${esc(st[p].user || '')}` : st[p] && st[p].state === 'wait' ? '<span class="warn-s">● 브라우저에서 로그인 중…</span>' : st[p] && String(st[p].state || '').startsWith('error') ? `<span class="bad">● ${esc(st[p].state.slice(7))}</span>` : '<span class="muted">● 연결 안 됨</span>';
  const btns = (p) => API ? (st[p] && st[p].connected ? `<button class="btn small" data-cdis="${p}">연결 끊기</button>` : `<button class="btn small primary" data-ccon="${p}">연결</button>`) : '';
  return `<div class="form-grid">
    <label>기본 보내는 방법<select data-b="S.mob.provider" data-t="str">${Object.entries(PROV).map(([k, n]) => `<option value="${k}" ${ms.provider === k ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
    <label>기본 보관 기한<select data-b="S.mob.days" data-t="num">${[1, 2, 3, 7].map(d => `<option value="${d}" ${ms.days === d ? 'selected' : ''}>${d}일</option>`).join('')}</select></label>
    <label>모바일 페이지 주소<input data-b="S.mob.page" data-t="str" value="${esc(ms.page)}"></label></div>
    <h4 class="cl-h">구글 드라이브 ${stat('g')} ${btns('g')}</h4>
    <div class="form-grid"><label>클라이언트 ID<input data-b="S.mob.g.clientId" data-t="str" value="${esc(ms.g.clientId)}"></label><label>클라이언트 보안 비밀번호<input type="password" data-b="S.mob.g.secret" data-t="str" value="${esc(ms.g.secret)}"></label><label>API 키 (모바일 내려받기용)<input type="password" data-b="S.mob.g.apiKey" data-t="str" value="${esc(ms.g.apiKey)}"></label></div>
    <h4 class="cl-h">원드라이브 ${stat('o')} ${btns('o')}</h4>
    <div class="form-grid"><label>애플리케이션(클라이언트) ID<input data-b="S.mob.o.clientId" data-t="str" value="${esc(ms.o.clientId)}"></label></div>
    <div class="row" style="margin-top:10px"><button class="btn small" id="cGuide">등록 방법 보기</button><span class="note">처음 한 번만 하면 됩니다. 개인 계정을 권합니다. 학교(기관) 계정은 외부 공유나 앱 연결이 막혀 있을 수 있어요.</span></div>
    <div class="note" style="margin-top:6px">클라우드에는 암호화된 파일만 올라가고, 기한이 지나면 프로그램을 켤 때 자동으로 지웁니다. 교육청·학교의 개인정보 및 클라우드 이용 지침을 먼저 확인하세요.</div>`;
}
function bindMobSettings(root) {
  const ms = mobSet();
  if (API && !CLOUD) cloudStatus().then(() => { if (UI.tab === 'settings') renderApp(); });
  $$('[data-ccon]', root).forEach(b => b.onclick = async () => {
    const p = b.dataset.ccon, c = ms[p];
    try { await api('/api/cloud/connect', { method: 'POST', body: JSON.stringify({ P: p, ClientID: c.clientId, Secret: c.secret || '' }) }); }
    catch (e) { toast(e.message, 6000); return; }
    toast('브라우저에서 로그인하고 권한을 허용하세요', 5000);
    for (let i = 0; i < 150; i++) { await new Promise(r => setTimeout(r, 2000)); await cloudStatus(); const s = CLOUD && CLOUD[p]; if (!s || s.state !== 'wait') break; }
    if (UI.tab === 'settings') renderApp();
    const s = CLOUD && CLOUD[p]; if (s && s.connected) toast(`${PROV[p]} 연결됨 ${s.user || ''}`);
  });
  $$('[data-cdis]', root).forEach(b => b.onclick = async () => { if (!confirm('연결을 끊을까요? 이미 올린 파일은 기한이 지나도 자동으로 지워지지 않으니 클라우드에서 직접 지워 주세요.')) return; await api('/api/cloud/disconnect?p=' + b.dataset.cdis, { method: 'POST' }); await cloudStatus(); renderApp(); });
  $('#cGuide', root).onclick = cloudGuide;
}
function cloudGuide() {
  modal(`<h2>클라우드 연결 등록 방법</h2>
  <h3>구글 드라이브</h3><ol class="guide">
    <li><a href="#" data-url="https://console.cloud.google.com/"><b>console.cloud.google.com</b></a> 접속 → 위쪽 프로젝트 선택 → <b>새 프로젝트</b> (이름 예: 성적확인)</li>
    <li>위쪽 검색창에서 <b>Google Drive API</b> 검색 → <b>사용</b></li>
    <li>왼쪽 메뉴(☰) → <b>Google 인증 플랫폼</b> → <b>시작하기</b>: 앱 이름, 사용자 지원 이메일 → 대상 <b>외부</b> → 연락처 이메일 → 동의 → <b>만들기</b></li>
    <li><b>대상</b> → 테스트 사용자 <b>Add users</b> → 본인 Gmail 주소 추가 → 저장</li>
    <li><b>클라이언트</b> → <b>클라이언트 만들기</b> → 애플리케이션 유형 <b>데스크톱 앱</b> → 만들기 → 나오는 <b>클라이언트 ID</b>와 <b>클라이언트 보안 비밀번호</b>를 이 화면에 붙여 넣기 (보안 비밀번호는 이때만 보이니 바로 복사)</li>
    <li>왼쪽 메뉴(☰) → <b>API 및 서비스 → 사용자 인증 정보</b> → <b>+ 사용자 인증 정보 만들기 → API 키</b> → 만들어진 키의 <b>수정</b>에서<br>· 애플리케이션 제한: <b>웹사이트</b> → 항목 추가 <code>https://hanidayo.github.io/*</code><br>· API 제한: <b>키 제한</b> → <b>Google Drive API</b>만 체크 → 저장 → 키를 이 화면에 붙여 넣기</li>
    <li><b>[연결]</b> → 브라우저에서 본인 계정으로 로그인 → 'Google에서 확인하지 않은 앱' 안내가 나오면 <b>계속</b> (또는 고급 → 이동) → 허용</li></ol>
  <p class="note"><b>'테스트 중' 상태에서는 7일마다 [연결]을 다시 눌러야 합니다.</b> 이를 없애려면 <b>브랜딩</b>에서 아래를 채우고 저장한 뒤 <b>대상 → 앱 게시</b>를 누르세요. 홈페이지·개인정보처리방침 주소가 없으면 [앱 게시]가 회색으로 막힙니다.<br>
  · 앱 홈페이지: <code>https://hanidayo.github.io/schoolgrades/</code><br>· 개인정보처리방침: <code>https://hanidayo.github.io/schoolgrades/privacy.html</code><br>· 승인된 도메인: <code>hanidayo.github.io</code><br>
  게시 후에도 로그인할 때 '확인하지 않은 앱' 안내는 계속 나올 수 있지만, 본인만 쓰는 데는 문제가 없습니다.</p>
  <h3>원드라이브</h3><ol class="guide">
    <li><a href="#" data-url="https://entra.microsoft.com/"><b>entra.microsoft.com</b></a> (또는 <a href="#" data-url="https://portal.azure.com/">portal.azure.com</a>) → <b>앱 등록 → 새 등록</b></li>
    <li>지원되는 계정 유형: <b>모든 조직 디렉터리의 계정 및 개인 Microsoft 계정</b></li>
    <li>리디렉션 URI: 플랫폼 <b>퍼블릭 클라이언트/네이티브(모바일 및 데스크톱)</b>, 값 <code>http://localhost</code> → 등록</li>
    <li><b>API 사용 권한 → 권한 추가 → Microsoft Graph → 위임된 권한</b>에서 <b>Files.ReadWrite</b>, <b>offline_access</b> 추가 (User.Read는 기본으로 있음)</li>
    <li><b>개요</b>의 <b>애플리케이션(클라이언트) ID</b>를 이 화면에 붙여 넣고 <b>[연결]</b></li>
    <li>개인 Microsoft 계정만으로 앱 등록이 막혀 있으면 무료 Azure 계정을 만들면 됩니다. 학교 Microsoft 365 계정은 관리자 승인이 필요할 수 있어요.</li></ol>
  <div class="row" style="justify-content:flex-end"><button class="btn primary" data-close>닫기</button></div>`, (m) => copyBtns(m));
}
