/* ===== 과목 설정: 과목 추가 · 대상 학생 · 반영 비율 · 영역 · 분할점수 · 석차등급(참고) ===== */
const RANK_CUTS_FIXED = [10, 34, 66, 90];

/* --- 학생 연결: 같은 학년도는 학번+이름, 이전 학년도는 이름(한 명일 때만) --- */
function findStudentSid(t, cls, no, name) {
  const used = new Set(t.roster.map(x => x.sid));
  const hb = hakbun(t.config, { cls, no });
  for (const o of DB.terms) {
    if (o === t || o.year !== t.year) continue;
    const e = o.roster.find(x => hakbun(o.config, x) === hb && sname(x.sid) === name);
    if (e && !used.has(e.sid)) return e.sid;
  }
  const thisYear = new Set(); DB.terms.filter(o => o.year === t.year).forEach(o => o.roster.forEach(x => thisYear.add(x.sid)));
  const years = [...new Set(DB.terms.filter(o => o.year < t.year).map(o => o.year))].sort((a, b) => b - a);
  for (const y of years) {
    const c = new Set();
    DB.terms.filter(o => o.year === y).forEach(o => o.roster.forEach(x => { if (sname(x.sid) === name && !used.has(x.sid) && !thisYear.has(x.sid)) c.add(x.sid); }));
    if (c.size === 1) return [...c][0];
    if (c.size > 1) return null; // 동명이인: 직접 연결
  }
  return null;
}
function prevInfo(sid, year) {
  const ts = DB.terms.filter(o => o.year < year && o.roster.some(x => x.sid === sid)).sort((a, b) => b.year - a.year || b.sem - a.sem);
  if (!ts.length) return null; const o = ts[0], e = o.roster.find(x => x.sid === sid);
  return { term: o, hb: hakbun(o.config, e) };
}
function replaceSid(from, to, years) {
  DB.terms.forEach(o => {
    if (years && !years(o.year)) return;
    o.roster.forEach(x => { if (x.sid === from) x.sid = to; });
    if (o.scores[from]) { o.scores[to] = Object.assign({}, o.scores[to] || {}, o.scores[from]); delete o.scores[from]; }
    if (o.refs && o.refs[from]) { o.refs[to] = [...(o.refs[to] || []), ...o.refs[from]]; delete o.refs[from]; }
    if (o.seteuk && o.seteuk[from]) { if (!o.seteuk[to]) o.seteuk[to] = o.seteuk[from]; delete o.seteuk[from]; }
    (o.editLog || []).forEach(l => { if (l.sid === from) l.sid = to; });
  });
}
function linkStudent(fromSid, toSid) {
  const a = DB.students[fromSid], b = DB.students[toSid];
  replaceSid(fromSid, toSid);
  b.memos = [...(b.memos || []), ...((a && a.memos) || [])];
  if (!DB.terms.some(o => o.roster.some(x => x.sid === fromSid))) delete DB.students[fromSid];
}
function unlinkStudent(sid, year) {
  const nsid = uid('s'); DB.students[nsid] = { sid: nsid, name: sname(sid), memos: [] };
  replaceSid(sid, nsid, (y) => y >= year); return nsid;
}

/* --- 과목 추가 --- */
function addSubject() {
  const t = T(), [y, s] = nowTerm();
  modal(`<h2>과목 추가</h2>
    <div class="form-grid"><label>학년도<input type="number" id="ny" value="${y}"></label><label>학기<select id="ns"><option value="1" ${s === 1 ? 'selected' : ''}>1학기</option><option value="2" ${s === 2 ? 'selected' : ''}>2학기</option></select></label>
    <label>과목명 (나이스 표기 그대로)<input id="nsub" placeholder="예) 미적분Ⅰ"></label><label>학점<input type="number" id="ncr" min="1" placeholder="예) 4"></label><label>학년 (학번 첫 자리)<input type="number" id="ng" value="${t.config.grade || 2}"></label></div>
    <label style="display:block;margin-top:12px">평가 설정 가져오기 <select id="ncfg"><option value="">기본 예시로 시작</option>${termsSorted().reverse().map(x => `<option value="${x.id}" ${x.id === t.id ? 'selected' : ''}>${esc(termLabel(x))}의 영역·반영 비율·분할점수</option>`).join('')}</select></label>
    <div class="note" style="margin-top:6px">만들면 바로 <b>대상 학생 등록</b>으로 넘어갑니다.</div>
    <div class="row" style="justify-content:flex-end;margin-top:14px"><button class="btn" data-close>취소</button><button class="btn primary" id="nok">추가하고 학생 등록</button></div>`, (m, close) => {
    $('#nsub', m).focus();
    $('#nok', m).onclick = () => {
      const year = +$('#ny', m).value, sem = +$('#ns', m).value, sub = $('#nsub', m).value.trim(), g = +$('#ng', m).value;
      if (!year || !sub) { toast('학년도와 과목명을 입력하세요'); return; }
      if (DB.terms.some(x => x.year === year && x.sem === sem && x.config.subject === sub)) { toast('같은 학기에 같은 과목이 이미 있습니다'); return; }
      const src = DB.terms.find(x => x.id === $('#ncfg', m).value);
      const c = src ? clone(src.config) : defaultConfig(); c.subject = sub; c.credit = +$('#ncr', m).value || ''; c.subjectNeis = ''; c.grade = g || c.grade; c.seteukContext = src ? c.seteukContext : '';
      const nt = newTerm(year, sem, c); nt.seteuk = {}; nt.refs = {}; DB.terms.push(nt); DB.currentTermId = nt.id;
      UI.tab = 'subject'; UI.subSec = 'roster'; UI.sid = null; UI.cls = null; save(); close(); renderApp();
      toast('대상 학생을 등록하세요', 3000);
    };
  });
}

/* --- 명단 붙여넣기 해석: "20501 김민준" 또는 "5 1 김민준" (엑셀 복사 가능) --- */
function parseRosterText(txt, cfg) {
  const out = [], bad = [];
  txt.split(/\r?\n/).forEach(line => {
    const p = line.split(/[\t,]+|\s+/).map(s => s.trim()).filter(Boolean); if (!p.length) return;
    const nums = p.filter(x => /^\d+$/.test(x)), name = p.filter(x => !/^\d+$/.test(x) && !/^(반|번호|학번|이름|성명)$/.test(x)).join(' ');
    if (!name) { if (nums.length) bad.push(line.trim()); return; }
    let cls, no;
    if (nums.length >= 2) { cls = +nums[nums.length - 2]; no = +nums[nums.length - 1]; if (String(nums[nums.length - 2]).length >= 4) { const h = nums[nums.length - 2]; cls = +h.slice(-4, -2); no = +h.slice(-2); } }
    else if (nums.length === 1 && nums[0].length >= 4) { const h = nums[0]; cls = +h.slice(-4, -2); no = +h.slice(-2); }
    if (!cls || !no) { bad.push(line.trim()); return; }
    out.push({ cls, no, name });
  });
  return { list: out, bad };
}

/* --- 화면 --- */
function renderSubject() {
  const t = T(), cfg = t.config; UI.subSec = UI.subSec || 'basic';
  const sec = UI.subSec;
  let body = '';
  if (sec === 'basic') body = subjBasic(t);
  else if (sec === 'roster') body = subjRoster(t);
  else if (sec === 'perf') body = subjPerf(t);
  else body = subjGrade(t);
  $('#main').innerHTML = pageHead('과목 설정', subSeg('subSec', [['basic', '기본 정보'], ['roster', `대상 학생 <small>${t.roster.length}명</small>`], ['perf', '반영 비율·수행평가 영역'], ['grade', isMiddle() ? '성취도' : '성취도·분할점수·석차등급']]), esc(termLabel(t))) + body;
  bindSeg(); bindConfig();
  if (sec === 'basic') bindSubjBasic(t);
  if (sec === 'roster') bindSubjRoster(t);
  $$('[data-sc]').forEach(b => b.onclick = () => {
    const v = +b.dataset.sc, cfg = t.config; if (achScale(cfg) === v) return;
    if (!confirm(`성취도를 ${v}단계로 바꿀까요? 분할점수가 ${v}단계 기본값(${v === 3 ? 'A 80 · B 60' : 'A 90 · B 80 · C 70 · D 60'})으로 돌아갑니다.`)) return;
    const def = v === 3 ? CUT3 : CUT5; cfg.achScale = v; cfg.cutoffs = Object.assign({}, def); cfg.exams.forEach(x => { cfg.cutoffsExam[x.key] = Object.assign({}, def); }); save(); renderApp();
  });
}
function subjBasic(t) {
  return `<div class="clay panel"><h3>기본 정보</h3><div class="form-grid">
    <label>학년도${inp('T.year', 'number')}</label><label>학기${inp('T.sem', 'number')}</label><label>과목명${inp('T.config.subject')}</label><label>학점${inp('T.config.credit', 'number')}</label><label>나이스 과목 표기 (비우면 과목명(학점))${inp('T.config.subjectNeis', 'text', `placeholder="${esc(neisLabel(t.config) || '예) 미적분Ⅰ(4)')}"`)}</label><label>학년 (학번 첫 자리)${inp('T.config.grade', 'number')}</label><label>학교 이름 (화면 표시)${inp('S.school')}</label></div></div>
  <div class="clay panel"><h3>과목 목록</h3>
    <table class="mini"><tr><th>과목</th><th>학생</th><th></th></tr>${termsSorted().reverse().map(x => `<tr><td>${x.id === t.id ? '<b>' : ''}${esc(termLabel(x))}${x.id === t.id ? '</b> (지금 보는 과목)' : ''}</td><td>${x.roster.length}명</td><td>${x.id !== t.id ? `<button class="btn small" data-sel="${x.id}">열기</button>` : ''} ${DB.terms.length > 1 ? `<button class="btn small danger" data-tdel="${x.id}">삭제</button>` : ''}</td></tr>`).join('')}</table>
    <div class="row" style="margin-top:10px"><button class="btn primary" id="sAdd">과목 추가</button><span class="note">같은 학년도의 다른 과목은 학번·이름이 같으면, 다음 학년도는 이름이 같으면(동명이인이 없을 때) 같은 학생으로 자동 연결됩니다.</span></div></div>`;
}
function bindSubjBasic() { $('#sAdd').onclick = addSubject; }
function subjRoster(t) {
  const list = rosterSorted(t), cls = classesOf(t);
  const hasPrev = DB.terms.some(o => o.year < t.year);
  const prevCnt = hasPrev ? list.filter(e => prevInfo(e.sid, t.year)).length : 0;
  return `<div class="clay panel"><h3>명렬 입력 <small>한 줄에 한 명</small></h3>
    <div class="roster-in"><textarea id="rTxt" rows="8" placeholder="20501 김민준\n20502 이서연\n…\n\n또는  5  1  김민준  (반 번호 이름)\n엑셀·나이스 명렬표에서 복사해 붙여 넣어도 됩니다."></textarea>
    <div class="note">학번(${esc(String(t.config.grade))}반번호) 또는 반·번호와 이름이 있으면 됩니다. 이미 있는 반·번호는 건너뜁니다.<div class="row" style="margin-top:10px"><button class="btn primary" id="rAdd">명단에 추가</button><label class="btn">명단 파일 불러오기<input type="file" id="rFile" accept=".xlsx,.csv,.txt,.tsv" hidden></label><button class="btn" id="rOne">한 명 추가</button></div><div id="rMsg" style="margin-top:8px"></div></div></div></div>
  <div class="clay panel"><div class="row between"><h3 style="margin:0">대상 학생 <small>${cls.map(c => `${c}반 ${list.filter(e => e.cls === c).length}명`).join(' · ') || '없음'}</small></h3>
    ${hasPrev ? `<span class="note">이전 학년도 기록과 연결 ${prevCnt}/${list.length}명</span>` : ''}</div>
    ${list.length ? `<div class="rtable"><table class="mini"><tr><th>학번</th><th>이름</th>${hasPrev ? '<th>이전 학년도</th>' : ''}<th></th></tr>${list.map(e => {
      const pv = hasPrev ? prevInfo(e.sid, t.year) : null;
      return `<tr><td>${hakbun(t.config, e)}</td><td>${esc(sname(e.sid))}</td>${hasPrev ? `<td>${pv ? `<span class="ok">${pv.term.year} · ${pv.hb}</span> <button class="btn small" data-unlink="${e.sid}">끊기</button>` : `<span class="muted">연결 없음</span> <button class="btn small" data-link="${e.sid}">연결</button>`}</td>` : ''}<td><button class="btn small" data-sedit="${e.sid}">수정</button></td></tr>`;
    }).join('')}</table></div>` : '<p class="note">아직 학생이 없습니다. 위에 명렬을 붙여 넣으세요.</p>'}</div>`;
}
function bindSubjRoster(t) {
  $('#rAdd').onclick = () => {
    const { list, bad } = parseRosterText($('#rTxt').value, t.config);
    if (!list.length) { $('#rMsg').innerHTML = '<span class="bad">읽을 수 있는 줄이 없습니다.</span>'; return; }
    let add = 0, skip = [], linked = 0;
    for (const x of list) {
      const ex = t.roster.find(e => e.cls === x.cls && e.no === x.no);
      if (ex) { if (sname(ex.sid) !== x.name) skip.push(`${x.cls}반 ${x.no}번 ${x.name} (이미 ${sname(ex.sid)})`); continue; }
      const { e } = ensureStudent(t, x.cls, x.no, x.name); add++; if (DB.terms.some(o => o !== t && o.roster.some(y => y.sid === e.sid))) linked++;
    }
    save(); renderApp();
    toast(`${add}명을 추가했습니다${linked ? ` (다른 과목·이전 기록과 연결 ${linked}명)` : ''}`, 4000);
    if (skip.length || bad.length) modal(`<h2>확인이 필요한 줄</h2>${skip.length ? `<h3>반·번호가 이미 있어 건너뜀</h3><p class="note">${skip.map(esc).join('<br>')}</p>` : ''}${bad.length ? `<h3>읽지 못한 줄</h3><p class="note">${bad.map(esc).join('<br>')}</p>` : ''}<div class="row" style="justify-content:flex-end"><button class="btn primary" data-close>확인</button></div>`);
  };
  $('#rFile').onchange = (e) => e.target.files[0] && importFile(e.target.files[0]);
  $('#rOne').onclick = () => editStudent(null);
  $$('[data-sedit]').forEach(b => b.onclick = () => editStudent(b.dataset.sedit));
  $$('[data-unlink]').forEach(b => b.onclick = () => { if (!confirm(`${sname(b.dataset.unlink)} 학생의 이전 학년도 기록 연결을 끊을까요?`)) return; unlinkStudent(b.dataset.unlink, t.year); save(); renderApp(); });
  $$('[data-link]').forEach(b => b.onclick = () => linkDialog(t, b.dataset.link));
  dropify($('.roster-in'), (fs) => importFile(fs[0]));
}
function linkDialog(t, sid) {
  const nm = sname(sid), e = t.roster.find(x => x.sid === sid);
  const thisYear = new Set(); DB.terms.filter(o => o.year >= t.year).forEach(o => o.roster.forEach(x => thisYear.add(x.sid)));
  const cands = new Map();
  DB.terms.filter(o => o.year < t.year).sort((a, b) => b.year - a.year || b.sem - a.sem).forEach(o => o.roster.forEach(x => { if (!thisYear.has(x.sid) && !cands.has(x.sid)) cands.set(x.sid, { sid: x.sid, name: sname(x.sid), hb: hakbun(o.config, x), year: o.year, sub: o.config.subject }); }));
  const arr = [...cands.values()].sort((a, b) => (b.name === nm) - (a.name === nm) || b.year - a.year || a.hb.localeCompare(b.hb));
  modal(`<h2>이전 학년도 기록 연결</h2><p class="note"><b>${hakbun(t.config, e)} ${esc(nm)}</b> 학생과 같은 학생을 고르세요. 연결하면 이전 성적·메모가 학생별 조회에 이어서 나옵니다.</p>
    <input id="lq" placeholder="이름·학번 검색" style="width:100%;margin-bottom:8px" value="">
    <div style="max-height:46vh;overflow:auto"><table class="mini" style="width:100%" id="lt">${arr.map(c => `<tr data-n="${esc(c.name)} ${c.hb}"><td>${c.year}</td><td>${c.hb}</td><td>${c.name === nm ? '<b>' : ''}${esc(c.name)}${c.name === nm ? '</b>' : ''}</td><td>${esc(c.sub)}</td><td><button class="btn small primary" data-to="${c.sid}">이 학생</button></td></tr>`).join('') || '<tr><td>이전 학년도에 연결할 학생이 없습니다.</td></tr>'}</table></div>
    <div class="row" style="justify-content:flex-end;margin-top:12px"><button class="btn" data-close>닫기</button></div>`, (m, close) => {
    $('#lq', m).oninput = (ev) => { const q = ev.target.value.trim(); $$('#lt tr', m).forEach(r => r.style.display = !q || (r.dataset.n || '').includes(q) ? '' : 'none'); };
    $$('[data-to]', m).forEach(b => b.onclick = () => { const c = cands.get(b.dataset.to); if (c.name !== nm && !confirm(`이름이 다릅니다 (${c.name}). 그래도 같은 학생으로 연결할까요?`)) return; linkStudent(sid, c.sid); if (UI.sid === sid) UI.sid = c.sid; save(); close(); renderApp(); toast('연결했습니다'); });
  });
}
function subjPerf(t) {
  const cfg = t.config;
  const ratioSum = (+cfg.perfRatio || 0) + cfg.exams.reduce((a, x) => a + (+x.ratio || 0), 0);
  const perfMax = cfg.areas.reduce((a, x) => a + (+x.max || 0), 0);
  return `<div class="clay panel"><h3>학기말 반영 비율 <small class="${ratioSum === 100 ? 'ok' : 'bad'}">합계 ${fmt(ratioSum)}%${ratioSum === 100 ? '' : ' — 100%가 되어야 합니다'}</small></h3>
    <table class="mini"><tr><th>순서</th><th>구분</th><th>만점</th><th>반영 %</th><th></th></tr>
    <tr><td></td><td><b>수행평가 전체</b></td><td>${fmt(perfMax)} <small class="muted">(영역 합)</small></td><td>${inp('T.config.perfRatio', 'number', 'data-r')}</td><td></td></tr>
    ${cfg.exams.map((ex, i) => `<tr><td>${ordBtns('exams', i, cfg.exams.length)}</td><td>${inp(`T.config.exams.${i}.name`)}</td><td>${inp(`T.config.exams.${i}.max`, 'number')}</td><td>${inp(`T.config.exams.${i}.ratio`, 'number', 'data-r')}</td><td><button class="btn small danger" data-exdel="${i}">삭제</button></td></tr>`).join('')}</table>
    <button class="btn small" id="exAdd" style="margin-top:6px">정기고사 추가</button>
    <div class="note">환산 = 수행평가 합계 ÷ ${fmt(perfMax)} × ${fmt(cfg.perfRatio)} + Σ(시험 점수 ÷ 만점 × 반영 %)</div></div>
  <div class="clay panel"><h3>수행평가 영역</h3>${cfg.areas.map((a, i) => areaEditor(a, i)).join('')}<button class="btn" id="arAdd">영역 추가</button>
    <div class="note" style="margin-top:6px">• 척도형: 항목 합계를 위에서부터 조건에 맞는 첫 척도로 바꿔 점수를 줍니다 (엑셀 IF 수식과 같음).<br>• 감점형: 기본 점수에서 기호별 점수를 더합니다. 기호는 “○:0, ●:-1, X:-2”처럼 적습니다.<br>• 합산형: 항목 점수를 더합니다(만점 환산 선택). • 직접 입력형: 영역 점수를 바로 입력합니다.</div></div>`;
}
function subjGrade(t) {
  const cfg = t.config; const prev = [0, ...RANK_CUTS_FIXED];
  if (isMiddle()) return `<div class="clay panel"><h3>성취도 (중학교)</h3>
    <table class="mini rankref"><tr><th>성취율</th><th>90% 이상</th><th>80~90%</th><th>70~80%</th><th>60~70%</th><th>60% 미만</th></tr><tr><td>성취도</td><td>A</td><td>B</td><td>C</td><td>D</td><td>E</td></tr></table>
    <div class="note">중학교는 고정 기준으로 성취도를 매기고 분할점수·석차등급을 쓰지 않습니다. 바꾸려면 [설정 → 학교급]을 고등학교로 고르세요.</div></div>`
    + s_round(cfg);
  const L = achLetters(cfg), cut = L.slice(0, -1);
  return `<div class="clay panel"><h3>성취도 단계</h3>
    <div class="row"><div class="seg dent" id="scSeg">${[[5, '5단계 (A~E)'], [3, '3단계 (A~C)']].map(([v, n]) => `<button data-sc="${v}" class="${achScale(cfg) === v ? 'on' : ''}">${n}</button>`).join('')}</div>
      <label style="font-weight:700">${inp('T.config.minLevel.on', 'check', 'data-r')} 최성보 (최소 성취수준 보장) — 성취율 ${inp('T.config.minLevel.pct', 'number', 'style="width:64px"')}% 미만을 미도달로 표시</label></div>
    <table class="mini rankref" style="margin-top:12px"><tr><th>성취율</th>${achScale(cfg) === 3 ? '<th>80% 이상</th><th>60~80%</th><th>60% 미만</th>' : '<th>90% 이상</th><th>80~90%</th><th>70~80%</th><th>60~70%</th><th>60% 미만</th>'}${cfg.minLevel.on ? `<th>그중 ${fmt(cfg.minLevel.pct)}% 미만</th>` : ''}</tr>
      <tr><td>성취도</td>${L.map(x => `<td><b>${x}</b></td>`).join('')}${cfg.minLevel.on ? '<td><b class="bad">미도달</b></td>' : ''}</tr></table>
    <div class="note">기본 기준표입니다(서울시교육청 학점이수 인정기준 자료). 학교 분할점수가 다르면 아래에서 고치세요. 단계를 바꾸면 분할점수가 그 단계의 기본값으로 돌아갑니다.</div></div>
  <div class="clay panel"><h3>성취도 분할점수<small>중간·기말은 교육청 성취도 비율 보고용, 학기말 환산은 실제 성취도</small></h3>
    <table class="mini"><tr><th>기준</th>${cut.map(x => `<th>${x} 이상</th>`).join('')}</tr>
    <tr><td><b>학기말 환산</b></td>${cut.map(g => `<td>${inp(`T.config.cutoffs.${g}`, 'number', `step="0.1" placeholder="${(achScale(cfg) === 3 ? CUT3 : CUT5)[g]} (기본)"`)}</td>`).join('')}</tr>
    ${cfg.exams.map(x => `<tr><td><b>${esc(x.name)}</b></td>${cut.map(g => `<td>${inp(`T.config.cutoffsExam.${x.key}.${g}`, 'number', `step="0.1" placeholder="${fmt(r6((achScale(cfg) === 3 ? CUT3 : CUT5)[g] * (+x.max || 100) / 100))} (기본)"`)}</td>`).join('')}</tr>`).join('')}</table>
    <div class="note">칸에 적은 분할점수로 성취도를 매깁니다. 칸을 <b>비우면</b> 위 성취도 단계의 기본 기준(성취율 ${cut.map(g => (achScale(cfg) === 3 ? CUT3 : CUT5)[g] + '%').join('·')})을 씁니다. ${L[L.length - 2]} 미만은 ${L[L.length - 1]}. 시험별 분할점수는 그 시험의 원점수 기준입니다.</div></div>
  <div class="clay panel"><h3>석차등급 비율 <small>5등급 · 고정 (참고용)</small></h3>
    <table class="mini rankref"><tr><th>등급</th>${[1, 2, 3, 4, 5].map(g => `<th>${g}등급</th>`).join('')}</tr>
    <tr><td>비율</td>${[1, 2, 3, 4, 5].map(g => `<td>${(g < 5 ? RANK_CUTS_FIXED[g - 1] : 100) - prev[g - 1]}%</td>`).join('')}</tr>
    <tr><td>누적</td>${[1, 2, 3, 4, 5].map(g => `<td>${g < 5 ? `~${RANK_CUTS_FIXED[g - 1]}%` : '~100%'}</td>`).join('')}</tr></table>
    <div class="note">동점자는 중간석차(석차 + (동점자 수 − 1) ÷ 2)의 백분율로 등급을 매깁니다. 대상은 이 과목 명단 중 모든 점수가 입력된 학생입니다(학적변동 제외 학생 빼고).</div></div>
` + s_round(cfg);
}
function s_round(cfg) {
  return `  <div class="clay panel"><h3>반올림</h3><div class="form-grid">
    <label>환산 합계 표시 자릿수<select data-b="T.config.round.decimals" data-t="num">${[0, 1, 2].map(d => `<option value="${d}" ${cfg.round.decimals === d ? 'selected' : ''}>소수 ${d}자리</option>`).join('')}</select></label>
    <label>성취도 판정 기준<select data-b="T.config.round.gradeBasis" data-t="str">${basisOpts(cfg.round.gradeBasis)}</select></label>
    <label>석차 기준<select data-b="T.config.round.rankBasis" data-t="str">${basisOpts(cfg.round.rankBasis)}</select></label></div>
    <div class="note">학교 학업성적관리규정에 맞춰 고르세요.</div></div>`;
}

/* --- 학생별 조회: 다른 과목 보기 --- */
function otherSubjects(sid) {
  const ts = DB.terms.filter(o => o.roster.some(x => x.sid === sid)).sort((a, b) => b.year - a.year || b.sem - a.sem || a.config.subject.localeCompare(b.config.subject));
  const cur = T();
  const rows = ts.map(o => {
    const R = computeTerm(o), r = R[sid], e = o.roster.find(x => x.sid === sid);
    const dash = '<span class="muted">–</span>';
    const perf = r && r.areas.some(a => a.score != null) ? `${fmt(r.perfSum)}<small class="muted">/${fmt(r.perfMax)}</small>` : dash;
    const ex = r ? r.exams.map(x => `<span class="xs">${esc(x.name)}</span> ${x.raw != null ? fmt(x.raw) : '–'}`).join('<br>') : dash;
    return `<tr class="${o.id === cur.id ? 'cur' : ''}"><td><b>${o.year}-${o.sem}학기</b> ${esc(o.config.subject)}</td><td>${hakbun(o.config, e)}</td><td>${perf}</td><td style="text-align:left">${ex || dash}</td><td>${r && r.complete ? fmt(r.totalR, o.config.round.decimals) : r && r.any ? '<span class="muted">미확정</span>' : dash}</td><td>${r && r.abs ? `<b>${r.abs}</b>` : dash}</td><td>${r && r.rel ? `<b>${r.rel}</b>등급` : dash}</td></tr>`;
  }).join('');
  modal(`<h2>${esc(sname(sid))} — 과목별 성적</h2>
    <div style="max-height:60vh;overflow:auto"><table class="mini othersub" style="width:100%"><tr><th>학년도-학기 과목</th><th>학번</th><th>수행</th><th>정기고사</th><th>학기말 환산</th><th>성취도</th><th>석차등급</th></tr>${rows}</table></div>
    <p class="note">같은 학년도는 학번·이름이 같은 학생, 이전 학년도는 [과목 설정 → 대상 학생]에서 연결된 기록입니다. 굵은 줄이 지금 보는 과목입니다.</p>
    <div class="row" style="justify-content:flex-end"><button class="btn primary" data-close>닫기</button></div>`);
}

/* --- 모바일로 보내기 전 보안 확인 --- */
function mobWarn() {
  return new Promise(res => {
    modal(`<h2>보내기 전에 확인하세요</h2>
      <div class="banner warnbox"><b>학생 개인정보(성적)를 학교 밖으로 옮기는 일입니다.</b><ul style="margin:8px 0 0;padding-left:20px;line-height:1.8">
      <li>학교·교육청의 개인정보 보호 지침과 클라우드(외부 저장소) 이용 규정을 먼저 확인하세요.</li>
      <li>QR에는 성적을 여는 열쇠가 들어 있습니다. 학생이나 다른 사람이 볼 수 있는 화면에 띄우거나 사진·캡처로 남기지 마세요.</li>
      <li>받는 기기는 선생님 본인의 기기만 쓰고, PIN을 다른 사람에게 알려 주지 마세요.</li>
      <li>기기를 잃어버렸다면 PC에서 [지금 지우기]로 클라우드 파일을 지우세요.</li>
      <li>필요한 반만 보내고, 다 쓰면 모바일 기기의 [이 기기에서 지우기]로 지우세요.</li></ul></div>
      <label style="display:flex;gap:8px;align-items:center;margin-top:14px;font-weight:700"><input type="checkbox" id="wOk"> 위 내용을 확인했습니다. 그래도 보내시겠습니까?</label>
      <div class="row" style="justify-content:flex-end;margin-top:14px"><button class="btn" id="wNo">취소</button><button class="btn primary" id="wGo" disabled>보내기</button></div>`, (m, close) => {
      $('#wOk', m).onchange = (e) => { $('#wGo', m).disabled = !e.target.checked; };
      $('#wNo', m).onclick = () => { close(); res(false); };
      $('#wGo', m).onclick = () => { close(); res(true); };
    });
  });
}
