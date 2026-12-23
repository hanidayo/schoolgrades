/* ======================= 성적 향상자 찾기 ======================= */
// 비교 A(이전)와 B(이후)를 고르면, 두 곳 모두에 있는 학생의 변화를 계산해 많이 오른 순서로 보여 준다.
// 항목: 시험(원점수를 100점으로 환산) · 수행평가 합계(100점 환산) · 학기말 환산
// 기준: 점수(100점 환산) / 석차 백분율(상위 %) / 석차등급
function gItems(t) {
  return [...t.config.exams.map(x => ['ex:' + x.key, x.name]), ['perf', '수행평가 합계'], ['total', '학기말 환산']];
}
function gTermsSorted() { return [...DB.terms].sort((a, b) => a.year - b.year || a.sem - b.sem || a.config.subject.localeCompare(b.config.subject)); }
function gDefaults() {
  const t = T(), ex = t.config.exams;
  if (ex.length >= 2) return { a: { term: t.id, item: 'ex:' + ex[0].key }, b: { term: t.id, item: 'ex:' + ex[ex.length - 1].key } };
  const ts = gTermsSorted(), i = ts.findIndex(x => x.id === t.id), prev = ts.slice(0, i).reverse().find(o => o.roster.some(e => t.roster.some(f => f.sid === e.sid)));
  return { a: { term: (prev || t).id, item: 'total' }, b: { term: t.id, item: 'total' } };
}
// 한 비교 대상의 학생별 값: { sid: { v(100점), raw, max, rank, N, pct, rel, cls, no, hb } }
function gValues(sel) {
  const t = DB.terms.find(x => x.id === sel.term); if (!t) return {};
  const R = computeTerm(t), out = {};
  let rk = null;
  if (sel.item === 'total' || sel.item.startsWith('ex:')) rk = rankFor(t, R, sel.item).map;
  else rk = rankBy(Object.values(R), r => (r.perfOk ? r.perfSum : null), t.config.rankCuts).map;
  Object.values(R).forEach(r => {
    if (r.excluded) return;
    let v = null, raw = null, max = 100;
    if (sel.item === 'total') { if (!r.complete) return; raw = roundN(r.total, 2); v = raw; }
    else if (sel.item === 'perf') { if (!r.perfOk || !r.perfMax) return; raw = r.perfSum; max = r.perfMax; v = r.perfSum / r.perfMax * 100; }
    else { const x = r.exams.find(e => 'ex:' + e.key === sel.item); if (!x || x.raw == null || x.absent) return; raw = x.raw; max = x.max; v = x.raw / x.max * 100; }
    const k = rk[r.sid] || {};
    out[r.sid] = { v: r6(v), raw, max, rank: k.rank, N: k.N, pct: k.pct, rel: k.rel, cls: r.cls, no: r.no, hb: r.hb };
  });
  return out;
}
const gName = (sel) => { const t = DB.terms.find(x => x.id === sel.term); if (!t) return '?'; const it = gItems(t).find(i => i[0] === sel.item); return `${termLabel(t)} ${it ? it[1] : ''}`; };

function renderGrowth() {
  const m = $('#main'); const t = T();
  if (!t || !t.roster.length) { m.innerHTML = emptyHelp(); bindEmpty(); return; }
  if (!UI.g || !DB.terms.some(x => x.id === UI.g.a.term) || !DB.terms.some(x => x.id === UI.g.b.term)) UI.g = Object.assign({ basis: 'score', min: '', cls: 'all', only: true }, gDefaults());
  const G = UI.g, ts = gTermsSorted();
  [G.a, G.b].forEach(s => { const tt = DB.terms.find(x => x.id === s.term); if (!gItems(tt).some(i => i[0] === s.item)) s.item = 'total'; });
  if (isMiddle() && G.basis !== 'score') G.basis = 'score';
  const pick = (k) => { const s = G[k], tt = DB.terms.find(x => x.id === s.term);
    return `<div class="gpick"><b>${k === 'a' ? '비교 A (이전)' : '비교 B (이후)'}</b>
      <select data-gt="${k}">${ts.map(o => `<option value="${o.id}" ${o.id === s.term ? 'selected' : ''}>${esc(termLabel(o))}</option>`).join('')}</select>
      <select data-gi="${k}">${gItems(tt).map(([v, n]) => `<option value="${v}" ${v === s.item ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></div>`; };
  // 바로 고르기
  const cur = t, ex = cur.config.exams, prevT = (() => { const i = ts.findIndex(x => x.id === cur.id); return ts.slice(0, i).reverse().find(o => o.roster.some(e => cur.roster.some(f => f.sid === e.sid))); })();
  const prevY = ts.filter(o => o.year === cur.year - 1 && o.sem === cur.sem && o.roster.some(e => cur.roster.some(f => f.sid === e.sid)))[0];
  const presets = [];
  if (ex.length >= 2) presets.push(['중간 → 기말', { term: cur.id, item: 'ex:' + ex[0].key }, { term: cur.id, item: 'ex:' + ex[ex.length - 1].key }]);
  if (prevT) presets.push(['지난 학기 → 이번 학기', { term: prevT.id, item: 'total' }, { term: cur.id, item: 'total' }]);
  if (prevY) presets.push(['작년 → 올해 (같은 학기)', { term: prevY.id, item: 'total' }, { term: cur.id, item: 'total' }]);

  const A = gValues(G.a), B = gValues(G.b);
  const bt = DB.terms.find(x => x.id === G.b.term), bcls = classesOf(bt);
  if (G.cls !== 'all' && !bcls.includes(+G.cls)) G.cls = 'all';
  const diffOf = (a, b) => G.basis === 'score' ? r6(b.v - a.v) : G.basis === 'pct' ? (a.pct != null && b.pct != null ? r6(a.pct - b.pct) : null) : (a.rel != null && b.rel != null ? a.rel - b.rel : null);
  let rows = Object.keys(B).filter(sid => A[sid]).map(sid => ({ sid, a: A[sid], b: B[sid], d: diffOf(A[sid], B[sid]) })).filter(x => x.d != null);
  const both = rows.length;
  if (G.cls !== 'all') rows = rows.filter(x => x.b.cls === +G.cls);
  const minV = G.min === '' ? null : +G.min;
  if (G.only) rows = rows.filter(x => x.d > 1e-9);
  if (minV != null && !isNaN(minV)) rows = rows.filter(x => x.d >= minV - 1e-9);
  rows.sort((p, q) => q.d - p.d || +p.b.hb - +q.b.hb);
  const unit = G.basis === 'score' ? '점' : G.basis === 'pct' ? '%p' : '등급';
  const show = (x) => G.basis === 'score' ? `${fmt(x.raw)}<small class="muted">/${fmt(x.max)}</small>${x.max !== 100 ? ` <small class="muted">(${fmt(roundN(x.v, 1))})</small>` : ''}`
    : G.basis === 'pct' ? (x.pct != null ? `상위 ${fmt(roundN(x.pct, 1))}%<small class="muted"> · ${x.rank}/${x.N}</small>` : '–') : (x.rel != null ? `${x.rel}등급` : '–');
  const dTxt = (d) => `${d > 0 ? '+' : ''}${fmt(roundN(d, G.basis === 'rel' ? 0 : 1))}${unit}`;
  const sameScale = G.a.item === G.b.item || (G.a.item.startsWith('ex:') && G.b.item.startsWith('ex:'));
  m.innerHTML = pageHead('성적 향상자', `<button class="btn small" id="gX" ${rows.length ? '' : 'disabled'}>엑셀로 저장</button>`, '두 시점의 성적을 비교해 많이 오른 학생을 찾습니다 · 두 곳 모두에 있는 학생만 비교 · 결시·학적변동(제외) 학생은 빠짐') + `
    <section class="clay panel">
      ${presets.length ? `<div class="row" style="margin-bottom:12px;align-items:center;gap:8px;flex-wrap:wrap"><span class="muted" style="margin-right:4px;line-height:1">바로 고르기</span>${presets.map((p, i) => `<button class="btn small" data-gp="${i}">${esc(p[0])}</button>`).join('')}</div>` : ''}
      <div class="gpicks">${pick('a')}<div class="garrow">→</div>${pick('b')}</div>
      <div class="row" style="margin-top:12px;flex-wrap:wrap;gap:14px">
        <div class="seg dent">${[['score', '점수 (100점 환산)'], ...(isMiddle() ? [] : [['pct', '석차 백분율'], ['rel', '석차등급']])].map(([v, n]) => `<button data-gb="${v}" class="${G.basis === v ? 'on' : ''}">${n}</button>`).join('')}</div>
        <label class="row" style="gap:6px">향상 폭 <input id="gMin" type="number" step="any" style="width:80px" value="${esc(G.min)}" placeholder="0"> ${unit} 이상</label>
        <label><input type="checkbox" id="gOnly" ${G.only ? 'checked' : ''}> 오른 학생만</label>
      </div>
      <div class="note" style="margin-top:8px">${G.basis === 'score' ? `점수는 만점이 달라도 비교할 수 있게 100점 만점으로 바꿔서 뺍니다.${sameScale ? '' : ' <b>서로 다른 항목(예: 시험 ↔ 학기말 환산)이나 다른 과목을 비교할 때는 석차 백분율이 더 공정합니다.</b>'}` : G.basis === 'pct' ? '석차 백분율은 각 시점에서 몇 % 안에 들었는지입니다. 변화 = 이전 백분율 − 이후 백분율 (클수록 많이 오름). 과목·학기가 달라도 비교하기 좋습니다.' : '석차등급 변화 = 이전 등급 − 이후 등급 (예: 4등급 → 2등급이면 +2).'}</div>
    </section>
    <section class="clay panel">
      <div class="row between" style="flex-wrap:wrap;gap:8px"><h3 style="margin:0">${esc(gName(G.a))} → ${esc(gName(G.b))}<small>${rows.length}명 · 두 곳 모두 있는 학생 ${both}명</small></h3>
        <div class="seg dent">${[['all', '전체'], ...bcls.map(c => [String(c), c + '반'])].map(([v, n]) => `<button data-gc="${v}" class="${String(G.cls) === v ? 'on' : ''}">${n}</button>`).join('')}</div></div>
      ${rows.length ? `<div style="margin-top:10px;overflow:auto"><table class="stbl gtbl"><thead><tr><th>순위</th><th>학번</th><th>이름</th><th>A (이전)</th><th>B (이후)</th><th>변화</th></tr></thead><tbody>
        ${rows.map((x, i) => `<tr><td>${i + 1}</td><td>${esc(x.b.hb)}</td><td class="nm"><button data-gs="${x.sid}">${esc(sname(x.sid))}</button></td><td>${show(x.a)}</td><td>${show(x.b)}</td><td><b class="${x.d > 0 ? 'ok' : x.d < 0 ? 'bad' : ''}">${dTxt(x.d)}</b></td></tr>`).join('')}
        </tbody></table></div>` : `<p class="note" style="margin-top:12px">${both ? '조건에 맞는 학생이 없습니다. 향상 폭을 낮추거나 [오른 학생만]을 꺼 보세요.' : '두 곳 모두에 성적이 있는 학생이 없습니다. 같은 학생이 두 과목·학기에 모두 들어 있는지(과목 설정 → 대상 학생에서 연결) 확인하세요.'}</p>`}
    </section>`;
  const re = () => renderGrowth();
  $$('[data-gt]').forEach(s => s.onchange = () => { const k = s.dataset.gt; G[k].term = s.value; const tt = DB.terms.find(x => x.id === s.value); if (!gItems(tt).some(i => i[0] === G[k].item)) G[k].item = 'total'; re(); });
  $$('[data-gi]').forEach(s => s.onchange = () => { G[s.dataset.gi].item = s.value; re(); });
  $$('[data-gp]').forEach(b => b.onclick = () => { const p = presets[+b.dataset.gp]; G.a = { ...p[1] }; G.b = { ...p[2] }; if (p[1].term !== p[2].term && G.basis === 'score' && !isMiddle()) G.basis = 'pct'; re(); });
  $$('[data-gb]').forEach(b => b.onclick = () => { G.basis = b.dataset.gb; G.min = ''; re(); });
  $$('[data-gc]').forEach(b => b.onclick = () => { G.cls = b.dataset.gc; re(); });
  $('#gMin').onchange = (e) => { G.min = e.target.value.trim(); re(); };
  $('#gOnly').onchange = (e) => { G.only = e.target.checked; re(); };
  $$('[data-gs]').forEach(b => b.onclick = () => { if (DB.currentTermId !== G.b.term) { DB.currentTermId = G.b.term; save(); } UI.sid = b.dataset.gs; UI.tab = 'counsel'; renderApp(); });
  $('#gX').onclick = () => {
    const sv = (x) => G.basis === 'score' ? x.raw : G.basis === 'pct' ? (x.pct != null ? roundN(x.pct, 1) : '') : (x.rel != null ? x.rel : '');
    const hd = G.basis === 'score' ? '점수' : G.basis === 'pct' ? '석차 백분율(상위 %)' : '석차등급';
    const head = ['순위', '학번', '이름', `A ${hd}`, `B ${hd}`, `변화(${unit})`];
    const data = rows.map((x, i) => [{ v: i + 1, s: 'n' }, { v: x.b.hb, s: 't' }, { v: sname(x.sid), s: 't' }, { v: sv(x.a), s: 'n' }, { v: sv(x.b), s: 'n' }, { v: roundN(x.d, 2), s: 'n' }]);
    download(`성적향상_${gName(G.a)}_to_${gName(G.b)}${G.cls !== 'all' ? '_' + G.cls + '반' : ''}.xlsx`.replace(/\s+/g, '_'), XIO.writeXlsx([{ name: '성적 향상', rows: [[`A: ${gName(G.a)}  →  B: ${gName(G.b)}  ·  기준: ${hd}`], head, ...data], headerRows: 2, cols: [6, 9, 10, 18, 18, 12] }]));
  };
}
