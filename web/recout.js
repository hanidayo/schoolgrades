/* ======================= 메모 · 참고자료 · 세특 출력 ======================= */
// 학급별: 학급마다 따로(인쇄는 학급마다 새 쪽, 파일은 학급마다 한 파일·엑셀은 학급마다 한 시트) / 전체: 하나로
function splitSeg(name) { return `<div class="pill-row" id="${name}"><span class="muted" style="margin-right:4px">나누기</span><label><input type="radio" name="${name}" value="cls" checked> 학급별</label><label><input type="radio" name="${name}" value="all"> 전체</label></div>`; }
const splitVal = (name) => (document.querySelector(`input[name=${name}]:checked`) || {}).value || 'cls';

function recBody(t, cls) {
  return `<section class="clay panel"><h3>메모 · 과세특 참고자료 · 세특 초안 출력<small>프린터로 인쇄하거나 PDF · 엑셀 · 한글 파일로 저장</small></h3>
    <div class="pill-row" id="rinc"><span class="muted" style="margin-right:4px">넣을 내용</span><label><input type="checkbox" value="memo" checked> 관찰 메모</label><label><input type="checkbox" value="refs" checked> 과세특 참고자료</label><label><input type="checkbox" value="draft" checked> 세특 초안</label></div>
    <div style="margin-top:10px">${clsChecks('rc', cls)}</div>
    <div style="margin-top:10px">${splitSeg('rsplit')}</div>
    <div class="pill-row" style="margin-top:10px"><label><input type="checkbox" id="rEmpty"> 내용이 없는 학생도 넣기</label><label><input type="checkbox" id="rPage"> 인쇄·PDF에서 학생마다 새 쪽</label></div>
    <div class="row" style="margin-top:14px;flex-wrap:wrap"><button class="btn primary" id="rPrint">인쇄</button><button class="btn" id="rPdf">PDF 파일</button><button class="btn" id="rXlsx">엑셀 (xlsx)</button><button class="btn" id="rHwp">한글 (hwpx)</button></div>
    <div class="note" style="margin-top:8px">학급별: 인쇄는 학급마다 새 쪽에서 시작하고, PDF·한글은 학급마다 한 파일, 엑셀은 학급마다 한 시트로 만듭니다. 전체: 고른 학급을 모두 하나로 묶습니다.<br>한글 파일은 <b>.hwpx</b>(한글 2014 이상)로 만듭니다. .hwp가 필요하면 한글에서 [다른 이름으로 저장 → 한글 문서(*.hwp)]를 고르세요.</div>
    <div class="note warn" style="margin-top:8px">개인정보 주의: 출력물에는 학생 이름과 메모·세특이 그대로 들어갑니다. 파일을 보관·전송할 때 주의하세요.</div></section>`;
}
function bindRecOut(t) {
  const opt = () => ({ inc: $$('#rinc input:checked').map(x => x.value), cls: checkedCls('rc'), split: splitVal('rsplit'), empty: $('#rEmpty').checked, page: $('#rPage').checked });
  const run = (f) => () => { const o = opt(); if (!o.inc.length) { toast('넣을 내용을 하나 이상 고르세요'); return; } if (!o.cls.length) { toast('학급을 하나 이상 고르세요'); return; } const g = recGroups(t, o); if (!g.length) { toast('출력할 내용이 있는 학생이 없습니다'); return; } f(t, g, o); };
  $('#rPrint').onclick = run(recPrint); $('#rPdf').onclick = run(recPdf); $('#rXlsx').onclick = run(recXlsx); $('#rHwp').onclick = run(recHwpx);
}
// 출력할 자료: [{key, title, rows:[{hb,name,memos,refs,draft}]}]
function recGroups(t, o) {
  const one = (e) => {
    const st = DB.students[e.sid];
    const memos = o.inc.includes('memo') ? st.memos.filter(m => m.termId === t.id).sort((a, b) => a.date.localeCompare(b.date)) : [];
    const refs = o.inc.includes('refs') ? refsOf(t, e.sid) : [];
    const draft = o.inc.includes('draft') ? (t.seteuk[e.sid] || '').trim() : '';
    return { e, hb: hakbun(t.config, e), name: sname(e.sid), memos, refs, draft, has: memos.length || refs.length || draft };
  };
  const list = rosterSorted(t).filter(e => o.cls.includes(e.cls)).map(one).filter(x => o.empty || x.has);
  const base = `${t.year}학년도 ${t.sem}학기 ${t.config.subject}`;
  if (o.split === 'all') return list.length ? [{ key: '전체', title: base, rows: list }] : [];
  return o.cls.map(c => ({ key: `${c}반`, title: `${base} ${c}반`, rows: list.filter(x => x.e.cls === c) })).filter(g => g.rows.length);
}
const recHead = (o) => [o.inc.includes('memo') && '관찰 메모', o.inc.includes('refs') && '과세특 참고자료', o.inc.includes('draft') && '세특 초안'].filter(Boolean).join(' · ');
const recFile = (t, g, o, ext) => `${t.year}-${t.sem}_${t.config.subject}_${g.key}_${recHead(o).replace(/ · /g, '·').replace(/ /g, '')}.${ext}`;

/* ---------- 인쇄 · PDF (같은 HTML) ---------- */
const REC_CSS = `.recp{font-family:"Malgun Gothic","맑은 고딕","Noto Sans KR",sans-serif;color:#111;font-size:10pt;line-height:1.5}
.recp .rg{break-after:page;page-break-after:always}.recp .rg:last-child{break-after:auto;page-break-after:auto}
.recp h1{font-size:14pt;margin:0 0 1mm}.recp .rsub{font-size:9pt;color:#555;margin:0 0 4mm;border-bottom:0.5mm solid #222;padding-bottom:2mm}
.recp .rs{break-inside:avoid;page-break-inside:avoid;margin:0 0 5mm}.recp.pp .rs{break-after:page;page-break-after:always}.recp.pp .rs:last-child{break-after:auto}
.recp h2{font-size:11.5pt;margin:0 0 1.5mm}
.recp table{width:100%;border-collapse:collapse}.recp th,.recp td{border:0.25mm solid #999;padding:1.5mm 2.5mm;vertical-align:top;text-align:left}
.recp th{width:24mm;background:#eee;font-weight:700;white-space:nowrap;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.recp td div+div{margin-top:1mm}.recp .d{color:#555;font-size:8.5pt;margin-right:1.5mm}.recp .k{font-weight:700;margin-right:1.5mm}.recp .by{color:#666;font-size:8.5pt;font-weight:400;display:block;margin-top:.5mm}
.recp .none{color:#999}`;
function recRowsHTML(r, o) {
  const tr = [];
  if (o.inc.includes('memo')) tr.push(`<tr><th>관찰 메모</th><td>${r.memos.map(m => `<div><span class="d">${esc(m.date)} [${esc(m.cat)}]</span>${esc(m.text)}</div>`).join('') || '<span class="none">없음</span>'}</td></tr>`);
  if (o.inc.includes('refs')) tr.push(`<tr><th>참고자료</th><td>${r.refs.map(x => `<div>${x.title ? `<span class="k">[${esc(x.title)}]</span>` : ''}${esc(x.text)}</div>`).join('') || '<span class="none">없음</span>'}</td></tr>`);
  if (o.inc.includes('draft')) tr.push(`<tr><th>세특 초안${r.draft ? `<span class="by">${neisBytes(r.draft)}바이트</span>` : ''}</th><td>${r.draft ? esc(r.draft) : '<span class="none">없음</span>'}</td></tr>`);
  return `<div class="rs"><h2>${esc(r.hb)} ${esc(r.name)}</h2><table>${tr.join('')}</table></div>`;
}
function recGroupHTML(g, o) { return `<div class="rg"><h1>${esc(g.title)}</h1><div class="rsub">${esc(recHead(o))} · ${g.rows.length}명 · ${today()} 출력</div>${g.rows.map(r => recRowsHTML(r, o)).join('')}</div>`; }
function recPrint(t, gs, o) { doPrint(`<style>${REC_CSS}</style><div class="recp${o.page ? ' pp' : ''}">${gs.map(g => recGroupHTML(g, o)).join('')}</div>`); }
function recDoc(g, o) { return `<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8"><title>${esc(g.title)}</title><style>@page{size:A4;margin:14mm 13mm}html,body{margin:0;background:#fff}${REC_CSS}</style></head><body><div class="recp${o.page ? ' pp' : ''}">${recGroupHTML(g, o)}</div></body></html>`; }
async function recPdf(t, gs, o) {
  if (!API) { toast('인쇄 창에서 대상(프린터)을 [PDF로 저장]으로 고르세요', 6000); recPrint(t, gs, o); return; }
  let done = 0;
  for (const g of gs) {
    toast(`PDF 만드는 중… ${done + 1}/${gs.length}`, 60000);
    try { await api('/api/pdf?name=' + encodeURIComponent(recFile(t, g, o, 'pdf')), { method: 'POST', body: new Blob([recDoc(g, o)], { type: 'text/html' }) }); done++; }
    catch (e) { toast('PDF를 만들지 못했습니다: ' + e.message + ' — [인쇄]에서 [PDF로 저장]을 고르세요', 8000); return; }
  }
  toast(`PDF ${done}개를 내보내기 폴더에 저장했습니다`, 6000, { label: '폴더 열기', onClick: () => api('/api/open', { method: 'POST' }) });
}

/* ---------- 엑셀 ---------- */
function recXlsx(t, gs, o) {
  const head = ['학번', '이름'], cols = [9, 9];
  if (o.inc.includes('memo')) { head.push('관찰 메모'); cols.push(50); }
  if (o.inc.includes('refs')) { head.push('과세특 참고자료'); cols.push(60); }
  if (o.inc.includes('draft')) { head.push('세특 초안', '바이트'); cols.push(70, 8); }
  const rowOf = (r) => {
    const a = [{ v: r.hb, s: 't' }, { v: r.name, s: 't' }];
    if (o.inc.includes('memo')) a.push({ v: r.memos.map(m => `${m.date} [${m.cat}] ${m.text}`).join('\n'), s: 'w' });
    if (o.inc.includes('refs')) a.push({ v: r.refs.map(x => (x.title ? `[${x.title}] ` : '') + x.text).join('\n\n'), s: 'w' });
    if (o.inc.includes('draft')) a.push({ v: r.draft, s: 'w' }, { v: r.draft ? neisBytes(r.draft) : '', s: r.draft ? 'n' : 't' });
    return a;
  };
  const sheets = gs.map(g => ({ name: g.key, rows: [head, ...g.rows.map(rowOf)], headerRows: 1, cols }));
  const name = o.split === 'all' ? recFile(t, gs[0], o, 'xlsx') : `${t.year}-${t.sem}_${t.config.subject}_학급별_${recHead(o).replace(/ · /g, '·').replace(/ /g, '')}.xlsx`;
  download(name, XIO.writeXlsx(sheets));
}

/* ---------- 한글 (HWPX) ---------- */
// 바탕 문서(hwpxbase.js)의 서식 번호: 제목 문단 94/글자 88, 학생 이름 95/89, 표(테두리 87, 머리칸 88·89, 가운데 줄 90·91, 마지막 줄 92·93)
const hx = (s) => String(s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
async function hwpxBuild(title, bodyXml, plain) {
  const bin = Uint8Array.from(atob(HWPX_BASE), c => c.charCodeAt(0));
  const z = await XIO.unzip(bin.buffer);
  const names = z.names(), out = [];
  for (const n of names) {
    let s = await z.text(n);
    if (n === 'Contents/section0.xml') { const i = s.indexOf('</hp:p>') + 7; s = s.slice(0, i) + bodyXml + '</hs:sec>'; }
    if (n === 'Contents/content.hpf') s = s.replace(/<opf:title>[^<]*<\/opf:title>/, `<opf:title>${hx(title)}</opf:title>`).replace(/(<opf:meta name="subject" content="text">)[^<]*(<\/opf:meta>)/, `$1${hx(title)}$2`);
    if (n === 'Preview/PrvText.txt') s = plain.slice(0, 1000);
    out.push({ name: n, data: s });
  }
  out.sort((a, b) => (a.name === 'mimetype' ? -1 : b.name === 'mimetype' ? 1 : 0));
  return new Blob([XIO.zip(out)], { type: 'application/hwp+zip' });
}
function hwpxBody(g, o) {
  let pid = 6000, tid = 9100; const P = () => ++pid;
  const para = (pp, cp, text, brk) => `<hp:p id="${P()}" paraPrIDRef="${pp}" styleIDRef="0" pageBreak="${brk ? 1 : 0}" columnBreak="0" merged="0"><hp:run charPrIDRef="${cp}"><hp:t>${hx(text)}</hp:t></hp:run></hp:p>`;
  const W = [8504, 42520];
  const lineCount = (lines, w) => lines.reduce((a, l) => a + Math.max(1, Math.ceil([...l].length / (w === W[1] ? 46 : 9))), 0);
  const cell = (ci, ri, bf, pp, cp, lines, h) => `<hp:tc name="" header="0" hasMargin="1" protect="0" editable="0" dirty="0" borderFillIDRef="${bf}"><hp:subList id="" textDirection="HORIZONTAL" lineWrap="BREAK" vertAlign="${ri ? 'TOP' : 'CENTER'}" linkListIDRef="0" linkListNextIDRef="0" textWidth="0" textHeight="0" hasTextRef="0" hasNumRef="0">${(lines.length ? lines : ['']).map(l => `<hp:p id="${P()}" paraPrIDRef="${pp}" styleIDRef="0" pageBreak="0" columnBreak="0" merged="0"><hp:run charPrIDRef="${cp}">${l ? `<hp:t>${hx(l)}</hp:t>` : '<hp:t/>'}</hp:run></hp:p>`).join('')}</hp:subList><hp:cellAddr colAddr="${ci}" rowAddr="${ri}"/><hp:cellSpan colSpan="1" rowSpan="1"/><hp:cellSz width="${W[ci]}" height="${h}"/><hp:cellMargin left="454" right="454" top="227" bottom="227"/></hp:tc>`;
  const table = (rows) => {
    const all = [['구분', ['내용']], ...rows]; let H = 0;
    const trs = all.map(([k, lines], ri) => {
      const last = ri === all.length - 1, h = ri ? Math.max(1701, lineCount(lines, W[1]) * 1380 + 600) : 1757; H += h;
      const bf = ri === 0 ? [88, 89] : last ? [92, 93] : [90, 91];
      return `<hp:tr>${cell(0, ri, bf[0], ri ? 98 : 97, 91, [k], h)}${cell(1, ri, bf[1], ri ? 99 : 97, ri ? 92 : 91, lines, h)}</hp:tr>`;
    }).join('');
    const id = ++tid;
    return `<hp:p id="${P()}" paraPrIDRef="100" styleIDRef="0" pageBreak="0" columnBreak="0" merged="0"><hp:run charPrIDRef="93"><hp:tbl id="${id}" zOrder="${id}" numberingType="TABLE" textWrap="TOP_AND_BOTTOM" textFlow="BOTH_SIDES" lock="0" dropcapstyle="None" pageBreak="CELL" repeatHeader="0" rowCnt="${all.length}" colCnt="2" cellSpacing="0" borderFillIDRef="87" noAdjust="0"><hp:sz width="${W[0] + W[1]}" widthRelTo="ABSOLUTE" height="${H}" heightRelTo="ABSOLUTE" protect="0"/><hp:pos treatAsChar="1" affectLSpacing="0" flowWithText="1" allowOverlap="0" holdAnchorAndSO="0" vertRelTo="PARA" horzRelTo="PARA" vertAlign="TOP" horzAlign="LEFT" vertOffset="0" horzOffset="0"/><hp:outMargin left="0" right="0" top="0" bottom="0"/><hp:inMargin left="454" right="454" top="227" bottom="227"/>${trs}</hp:tbl><hp:t/></hp:run></hp:p>`;
  };
  let x = para(94, 88, g.title) + para(96, 90, `${recHead(o)} · ${g.rows.length}명 · ${today()} 출력`);
  let plain = g.title + '\n';
  g.rows.forEach((r, i) => {
    const rows = [];
    if (o.inc.includes('memo')) rows.push(['관찰 메모', r.memos.length ? r.memos.map(m => `${m.date} [${m.cat}] ${m.text}`) : ['없음']]);
    if (o.inc.includes('refs')) rows.push(['참고자료', r.refs.length ? r.refs.map(z => (z.title ? `[${z.title}] ` : '') + z.text.replace(/\s*\n\s*/g, ' ')) : ['없음']]);
    if (o.inc.includes('draft')) rows.push([r.draft ? `세특 초안 (${neisBytes(r.draft)}B)` : '세특 초안', [r.draft || '없음']]);
    x += para(95, 89, `${r.hb} ${r.name}`, o.page && i > 0) + table(rows) + para(96, 90, '');
    plain += `${r.hb} ${r.name}\n`;
  });
  return { x, plain };
}
async function recHwpx(t, gs, o) {
  try {
    for (let i = 0; i < gs.length; i++) {
      const { x, plain } = hwpxBody(gs[i], o);
      const blob = await hwpxBuild(gs[i].title, x, plain);
      await download(recFile(t, gs[i], o, 'hwpx'), blob);
      if (!API && i < gs.length - 1) await new Promise(r => setTimeout(r, 400));
    }
  } catch (e) { toast('한글 파일을 만들지 못했습니다: ' + e.message, 6000); }
}

/* ---------- 세특 AI 일괄 생성 (진행 창 + 어느 화면에서나 보이는 진행 표시) ---------- */
let BULK = null; // {stop, done, fail, k, total, now, log:[]}
function bulkChip() {
  let c = document.getElementById('bulkChip');
  if (!BULK) { if (c) c.remove(); return; }
  if (!c) { c = document.createElement('div'); c.id = 'bulkChip'; c.className = 'bulkchip'; document.body.appendChild(c); }
  const fin = BULK.finished;
  c.innerHTML = `<div class="bt"><b>${fin ? '세특 AI 생성 끝' : '세특 AI 생성 중'}</b> <span>${BULK.k} / ${BULK.total}</span></div>
    <div class="bar" style="height:8px;margin:6px 0"><div style="height:100%;width:${BULK.k / BULK.total * 100}%;background:#5B74F0"></div></div>
    <div class="bn">${esc(fin ? BULK.msg : (BULK.stop ? '지금 학생까지 만들고 멈춥니다…' : BULK.now || ''))}</div>
    <div class="row" style="justify-content:flex-end;gap:6px;margin-top:6px"><button class="btn small" data-bk="view">자세히</button>${fin ? '<button class="btn small" data-bk="close">닫기</button>' : `<button class="btn small danger" data-bk="stop" ${BULK.stop ? 'disabled' : ''}>멈추기</button>`}</div>`;
  c.querySelector('[data-bk=view]').onclick = bulkModal;
  const st = c.querySelector('[data-bk=stop]'); if (st) st.onclick = () => { BULK.stop = true; bulkUpd(); };
  const cl = c.querySelector('[data-bk=close]'); if (cl) cl.onclick = () => { BULK = null; bulkChip(); };
}
function bulkModal() {
  if (!BULK || document.getElementById('bgLog')) return;
  modal(`<h2>세특 AI 일괄 생성</h2>
    <div class="row between"><b id="bgNow"></b><span id="bgCnt" class="muted"></span></div>
    <div class="bar" style="margin:10px 0;height:14px"><div id="bgBar" style="height:100%;width:0%;background:#5B74F0;transition:width .4s"></div></div>
    <div class="note">이 창을 닫거나 다른 화면으로 가도 뒤에서 계속 만듭니다. 만든 초안은 하나씩 바로 저장됩니다. 진행 상황은 오른쪽 아래에서도 볼 수 있습니다. 프로그램 창은 닫지 마세요.</div>
    <div id="bgLog" style="max-height:240px;overflow:auto;margin-top:10px;font-size:13.5px;line-height:1.7"></div>
    <div class="row" style="justify-content:flex-end;margin-top:12px"><button class="btn danger" id="bgStop">멈추기</button><button class="btn" data-close>닫기</button></div>`, (m) => {
    $('#bgStop', m).onclick = () => { if (BULK) { BULK.stop = true; bulkUpd(); } };
  });
  bulkUpd();
}
function bulkUpd() {
  if (!BULK) return;
  const el = (id) => document.getElementById(id);
  if (el('bgNow')) el('bgNow').textContent = BULK.finished ? BULK.msg : (BULK.stop ? '지금 학생까지 만들고 멈춥니다…' : BULK.now || '준비 중…');
  if (el('bgCnt')) el('bgCnt').textContent = `${BULK.k} / ${BULK.total}`;
  if (el('bgBar')) el('bgBar').style.width = (BULK.k / BULK.total * 100) + '%';
  if (el('bgStop')) el('bgStop').disabled = BULK.stop || BULK.finished;
  if (el('bgLog')) { el('bgLog').innerHTML = BULK.log.join(''); el('bgLog').scrollTop = 1e9; }
  bulkChip();
}
function runBulkSeteuk(t, list) {
  if (BULK && !BULK.finished) { toast('이미 세특을 만들고 있습니다. 오른쪽 아래에서 진행 상황을 보세요'); bulkModal(); return; }
  const todo = list.filter(e => !t.seteuk[e.sid] && hasSeteukSrc(t, e.sid));
  if (!todo.length) { toast('메모나 참고자료가 있고 초안이 없는 학생이 없습니다'); return; }
  if (!confirm(`${todo.length}명의 세특 초안을 AI로 차례로 만듭니다. 한 명에 30초~1분쯤 걸립니다.\n다른 화면으로 가도 계속 만들고, 오른쪽 아래 [멈추기]로 언제든 멈출 수 있습니다. 계속할까요?`)) return;
  BULK = { stop: false, done: 0, fail: 0, k: 0, total: todo.length, now: '', log: [], finished: false };
  const R = computeTerm(t);
  bulkModal();
  (async () => {
    for (const e of todo) {
      if (BULK.stop) break;
      const who = `${hakbun(t.config, e)} ${sname(e.sid)}`;
      BULK.now = `만드는 중: ${who}`; bulkUpd();
      try {
        const out = await callClaude(seteukPrompt(t, R, e.sid));
        if (!t.seteuk[e.sid]) t.seteuk[e.sid] = out; save(); BULK.done++; BULK.log.push(`<div><span class="ok">✓</span> ${esc(who)}</div>`);
        if (UI.tab === 'memo' && !document.querySelector('.modal-bg') && document.activeElement && !/TEXTAREA|INPUT/.test(document.activeElement.tagName)) renderApp();
      } catch (err) { BULK.fail++; BULK.log.push(`<div class="bad">✕ ${esc(who)} — ${esc(err.message)}</div>`); if (/로그인|설치/.test(err.message)) { BULK.stop = true; } }
      BULK.k++; bulkUpd();
    }
    const left = BULK.total - BULK.done - BULK.fail;
    BULK.finished = true; BULK.msg = `${BULK.done}명 작성${BULK.fail ? `, ${BULK.fail}명 실패` : ''}${left ? ` · ${left}명은 멈춰서 하지 않음` : ''}`;
    bulkUpd(); toast('세특 AI 생성 끝: ' + BULK.msg, 6000);
    if (UI.tab === 'memo' && !document.querySelector('.modal-bg')) renderApp();
  })();
}
