/* ===== 그래프 (SVG) ===== */
function barSVG(groups, series, opt = {}) {
  const W = opt.w || 900, H = opt.h || 300, L = 44, Rr = 16, Tp = 30, B = 62, yMax = 100;
  const n = groups.length; if (!n) return '<div class="note">표시할 자료가 없습니다.</div>';
  const GP = opt.gap ?? 10, gw = (W - L - Rr) / n, inner = gw * 0.72, bw = Math.min(64, inner / series.length - GP);
  const y = (v) => Tp + (1 - v / yMax) * (H - Tp - B);
  let s = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(opt.label || '성적 막대 그래프')}" xmlns="http://www.w3.org/2000/svg">`;
  for (let g = 0; g <= 4; g++) { const v = yMax * g / 4; s += `<line x1="${L}" x2="${W - Rr}" y1="${y(v)}" y2="${y(v)}" stroke="#D9DDEC" stroke-width="1.2"/><text x="${L - 8}" y="${y(v) + 4}" font-size="12" text-anchor="end" fill="#6A7090">${v}</text>`; }
  groups.forEach((g, i) => {
    const cx = L + gw * i + gw / 2; const total = series.length * bw + (series.length - 1) * GP; let x0 = cx - total / 2;
    series.forEach((se) => {
      const v = g[se.key];
      if (v != null) { const top = y(v), h = y(0) - top; s += `<rect x="${x0}" y="${top}" width="${bw}" height="${Math.max(h, 2)}" rx="${Math.min(12, bw / 2)}" fill="${se.color}"/><text x="${x0 + bw / 2}" y="${top - 8}" font-size="${se.bold ? (opt.gap != null ? 13 : 15) : (opt.gap != null ? 11 : 12.5)}" font-weight="${se.bold ? 800 : 600}" text-anchor="middle" fill="${se.tc || '#4A5170'}">${fmt(v, 1)}</text>`; }
      else s += `<text x="${x0 + bw / 2}" y="${y(0) - 8}" font-size="12" text-anchor="middle" fill="#8A90A8">–</text>`;
      x0 += bw + GP;
    });
    s += `<text x="${cx}" y="${H - B + 24}" font-size="14.5" font-weight="700" text-anchor="middle" fill="#2C3150">${esc(g.label)}</text>`;
  });
  let lx = L; series.forEach(se => { s += `<rect x="${lx}" y="${H - 20}" width="16" height="16" rx="5" fill="${se.color}"/><text x="${lx + 22}" y="${H - 7}" font-size="13" fill="#3F4666">${esc(se.name)}</text>`; lx += 40 + se.name.length * 13; });
  return s + '</svg>';
}
function lineSVG(labels, series, opt = {}) {
  const W = opt.w || 900, H = opt.h || 250, L = 40, Rr = 44, Tp = 28, B = 48, yMax = opt.yMax || 100;
  const n = labels.length; if (!n) return '<div class="note">표시할 자료가 없습니다.</div>';
  const x = (i) => n === 1 ? (L + W - Rr) / 2 : L + i * (W - L - Rr) / (n - 1);
  const y = (v) => Tp + (1 - v / yMax) * (H - Tp - B);
  let s = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(opt.label || '학기별 변화 그래프')}" xmlns="http://www.w3.org/2000/svg">`;
  for (let g = 0; g <= 4; g++) { const v = yMax * g / 4; s += `<line x1="${L}" x2="${W - Rr}" y1="${y(v)}" y2="${y(v)}" stroke="#D9DDEC" stroke-width="1.2"/><text x="${L - 8}" y="${y(v) + 4}" font-size="12" text-anchor="end" fill="#6A7090">${fmt(v, 0)}</text>`; }
  labels.forEach((lb, i) => { s += `<text x="${x(i)}" y="${H - B + 20}" font-size="13" text-anchor="middle" fill="#3F4666">${esc(lb)}</text>`; });
  series.forEach(se => {
    const pts = se.values.map((v, i) => v == null ? null : [x(i), y(v)]);
    let d = '', pen = false; pts.forEach(p => { if (!p) { pen = false; return; } d += (pen ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1); pen = true; });
    s += `<path d="${d}" fill="none" stroke="${se.color}" stroke-width="${se.w || 3}" stroke-linecap="round" stroke-linejoin="round" ${se.dash ? `stroke-dasharray="${se.dash}"` : ''}/>`;
    pts.forEach((p, i) => { if (p) { s += `<circle cx="${p[0]}" cy="${p[1]}" r="${se.r || 5}" fill="${se.color}" stroke="#F6F7FC" stroke-width="2"/>`; if (se.label) s += `<text x="${p[0]}" y="${p[1] - 11}" font-size="13" font-weight="700" text-anchor="middle" fill="${se.tc || se.color}">${fmt(se.values[i], 1)}</text>`; } });
  });
  let lx = L; series.forEach(se => { s += `<line x1="${lx}" x2="${lx + 20}" y1="${H - 10}" y2="${H - 10}" stroke="${se.color}" stroke-width="4" stroke-linecap="round" ${se.dash ? `stroke-dasharray="${se.dash}"` : ''}/><text x="${lx + 26}" y="${H - 5}" font-size="13" fill="#3F4666">${esc(se.name)}</text>`; lx += 44 + se.name.length * 13; });
  return s + '</svg>';
}

/* ===== 학생 대시보드 (교사 화면·보여주기 모드·인쇄 공통) ===== */
function renderDash(v, opt = {}) {
  const dash = '<span class="muted">미입력</span>';
  const card = (cls, inner) => `<section class="clay card ${cls}">${inner}</section>`;
  let out = '';
  const badges = [];
  if (v.abs) badges.push(`<div class="blob abs-${v.abs}"><small>예상 성취도</small><b>${v.abs}</b></div>`);
  if (v.rel) badges.push(`<div class="blob rel"><small>예상 석차등급</small><b>${v.rel}<span>등급</span></b></div>`);
  if (v.showTotal && v.total != null) badges.push(`<div class="dent ring"><small>학기말 환산 합계</small><b>${v.complete ? fmt(v.totalR, v.decimals) : '미확정'}</b>${v.rank ? `<small>석차 ${v.rank}${v.ties > 1 ? `(동점 ${v.ties})` : ''} / ${v.N}</small>` : ''}</div>`);
  out += card('c-head', `<div class="who"><div class="ttl">${esc(v.title)}${opt.headBtn || ''}</div><div class="hb">${esc(v.hb)}${v.status ? ` <span class="stag ${v.excluded ? 'ex' : ''}">${esc(v.status)}${v.excluded ? ' · 산출 제외' : ''}</span>` : ''}</div><div class="nm h">${esc(v.name)}</div></div><div class="badges">${badges.join('')}</div>`);
  if (v.areas) {
    const pops = [];
    const areas = v.areas.map(a => {
      if (a.detail) {
        const d = a.detail;
        const rows = d.items.map(it => `<tr><td>${esc(it.name)}</td><td class="num">${it.value == null ? dash : it.mark ? `<b class="mk">${esc(it.value)}</b>` : `<b>${fmt(it.value)}</b>`}</td><td class="num muted">${it.max ? fmt(it.max) : ''}</td></tr>`).join('')
          + (a.type === 'scale' && d.sum != null ? `<tr class="sub"><td>합계 → 척도</td><td class="num">${fmt(d.sum)} → ${esc(d.band)}</td><td class="num muted">${fmt(d.sumMax)}</td></tr>` : '')
          + `<tr class="sub"><td>영역 점수</td><td class="num">${a.score == null ? '–' : fmt(a.score)}</td><td class="num muted">${fmt(a.max)}</td></tr>`;
        let body = `<table class="ptbl"><thead><tr><th>세부 영역</th><th>점수</th><th>만점</th></tr></thead><tbody>${rows}</tbody></table>`;
        if (a.method) {
          body += `<h3>산출 방식</h3><p style="white-space:pre-wrap;margin:0 0 10px;line-height:1.6">${esc(a.method.text)}</p>`;
          if (a.method.bands) body += `<table class="ptbl"><thead><tr><th>척도</th><th>합계 조건</th><th>점수</th></tr></thead><tbody>${a.method.bands.map(b => `<tr class="${b.hit ? 'hit' : ''}"><td><b>${esc(b.label)}</b></td><td style="text-align:right">${esc(b.cond)}</td><td class="num">${fmt(b.points)}점</td></tr>`).join('')}</tbody></table>`;
          if (a.method.rules) body += `<table class="ptbl"><thead><tr><th>항목</th><th>기호별 점수</th></tr></thead><tbody>${a.method.rules.map(r => `<tr><td><b>${esc(r.name)}</b></td><td style="text-align:right">${esc(r.marks)}</td></tr>`).join('')}</tbody></table>`;
        }
        pops.push(`<section class="psec"><h3 class="h">${esc(a.name)} <small>${a.score == null ? '–' : fmt(a.score)} / ${fmt(a.max)}</small></h3>${body}</section>`);
      }
      return `<div class="arow"><span class="an"><span class="nmx">${esc(a.name)}</span></span><span class="sc"><b class="pt h">${a.score == null ? '–' : fmt(a.score)}</b><span class="mx"> / ${fmt(a.max)}</span></span></div>${a.incomplete ? '<div class="warn-s">일부 항목이 아직 입력되지 않았습니다.</div>' : ''}`;
    }).join('');
    const popBtn = pops.length ? `<button type="button" class="btn small" data-pop>세부 영역</button><template data-wide="1"><h2 class="h">수행평가 세부 영역</h2>${pops.join('')}</template>` : '';
    out += card('c-perf', `<h2 class="h ph">수행평가 ${popBtn}</h2><div class="alist">${areas}<div class="arow" style="background:#DCE3FF"><span class="an">수행평가 합계</span><span class="muted sm rf">반영 ${fmt(v.perfRatio)}% → ${fmt(v.perfConv)}</span><span class="sc"><b class="pt h">${fmt(v.perfSum)}</b><span class="mx"> / ${fmt(v.perfMax)}</span></span></div></div>`);
  }
  if (v.exams && v.exams.length) {
    out += card('c-exam', `<h2 class="h">정기고사</h2>${v.exams.map((x, i) => `<div class="bar-row"><div class="br-h"><b>${esc(x.name)}${x.absent ? ` <span class="stag">결시 · ${esc(x.absent)}</span>` : ''}</b><span class="sc">${x.raw == null ? dash : `<b class="h big">${fmt(x.raw)}</b><span class="mx"> / ${fmt(x.max)}</span>`}</span></div><div class="dent bar"><div style="width:${x.raw == null ? 0 : Math.max(2, x.raw / x.max * 100)}%;background:${['#8FA6FF', '#7DD8B8', '#FFC86B', '#D6C8FF'][i % 4]}"></div></div><div class="muted sm">반영 ${fmt(x.ratio)}% → 환산 ${x.conv == null ? '–' : fmt(x.conv)}</div></div>`).join('')}`);
  }
  if (v.chart) {
    const ser = [{ key: 'me', name: v.name || '학생', color: '#6C8CFF', tc: '#2F45B0', bold: true }];
    if (v.chart.avg) ser.push({ key: 'cls', name: v.chart.clsName, color: '#B9C2DE' }, { key: 'all', name: '전체 평균', color: '#DCD2FF' });
    out += card('c-chart', `<h2 class="h">성적 그래프 <small>정기고사는 원점수, 학기말은 환산 합계 (100점 기준)</small></h2>${opt.fit ? (FIT_CHART = [v.chart.groups, ser], '<div class="chartbox">' + fitChartSVG() + '</div>') : barSVG(v.chart.groups, ser)}`);
  }
  if (opt.extra) out += opt.extra;
  const notes = [];
  if (v.abs && v.cutText) notes.push(`성취도 기준: ${v.cutText}`);
  if (v.abs || v.rel) notes.push((v.rel ? '예상 성취도·석차등급은' : '예상 성취도는') + ' 현재까지 입력된 점수로 계산한 예상값이며, 최종 성적과 다를 수 있습니다.');
  if (v.notice && !v.teacher) notes.push(v.notice);
  if (notes.length) out += `<div class="dnote">${notes.map(esc).join('<br>')}</div>`;
  return `<div class="dash ${opt.cls || ''}">${out}</div>`;
}

/* ===== 산출 방식 팝업 ===== */
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-pop]'); if (!b) return;
  const tpl = b.nextElementSibling; if (!tpl || tpl.tagName !== 'TEMPLATE') return;
  const bg = document.createElement('div'); bg.className = 'pop-bg';
  bg.innerHTML = '<div class="clay pop"></div>';
  const box = bg.firstChild; box.appendChild(tpl.content.cloneNode(true));
  if (tpl.dataset.wide) box.classList.add('wide');
  const fd = b.closest('.dash.fit'); if (fd) { const z = Math.min(1.6, Math.max(1, parseFloat(fd.style.zoom) || 1)); if (z > 1) { box.style.zoom = z; box.style.maxHeight = `calc(90vh / ${z})`; box.style.maxWidth = `min(${tpl.dataset.wide ? 780 : 560}px, calc(94vw / ${z}))`; } }
  const close = document.createElement('button'); close.className = 'btn primary'; close.textContent = '닫기'; close.style.marginTop = '16px'; box.appendChild(close);
  const done = () => { bg.remove(); document.removeEventListener('keydown', onKey, true); };
  const onKey = (ev) => { if (ev.key === 'Escape') { ev.stopPropagation(); done(); } };
  close.onclick = done; bg.addEventListener('mousedown', ev => { if (ev.target === bg) done(); });
  document.addEventListener('keydown', onKey, true);
  document.body.appendChild(bg); close.focus({ preventScroll: true }); box.scrollTop = 0;
});

/* 학생 확인 화면: 화면(태블릿·모니터)에 꽉 차게 키우기 */
let FIT_CHART = null;
const isLand = () => window.innerWidth >= window.innerHeight * 1.05;
// 그래프는 아래 줄에 꽉 차게: 가로 화면은 납작하게, 세로 화면은 조금 높게
function fitChartSVG() { return FIT_CHART ? barSVG(FIT_CHART[0], FIT_CHART[1], isLand() ? { w: 1000, h: 250, gap: 6 } : { w: 760, h: 280, gap: 6 }) : ''; }
function fitDash(root, o = {}) {
  root = root || document.querySelector('.show'); if (!root) return;
  const d = root.querySelector('.dash.student'); if (!d) return;
  d.style.zoom = 1;
  if (window.innerWidth < 600) { d.classList.remove('land'); d.classList.remove('fit'); d.style.width = ''; d.style.maxWidth = ''; return; } // 휴대폰은 세로로 쌓아 보기
  d.classList.add('fit');
  const land = isLand();
  const cb = d.querySelector('.chartbox'); if (cb && FIT_CHART) cb.innerHTML = fitChartSVG();
  const cs = getComputedStyle(root);
  const availW = root.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
  d.style.marginLeft = 'auto'; d.style.marginRight = 'auto'; d.style.maxWidth = 'none';
  d.classList.remove('land'); d.classList.remove('stack');
  // 배치는 하나: 수행·정기는 한 줄에 나란히, 그래프는 아래 줄에 꽉 차게. 폭만 바꿔 가며 가장 크게 보이는 것을 고른다
  const cands = land ? [1000, 900, 800, 720] : [680, 640, 580, 520];
  let best = null;
  for (const W of (o.widthOnly ? cands.slice(0, 1) : cands)) {
    d.style.width = W + 'px';
    const top = d.getBoundingClientRect().top - root.getBoundingClientRect().top + root.scrollTop;
    const availH = root.clientHeight - top - Math.max(12, parseFloat(cs.paddingBottom) / 2);
    const H = d.scrollHeight || 1;
    const z = o.widthOnly ? availW / W : Math.min(availW / W, availH / H);
    if (!best || z > best.z + 0.02) best = { W, z };
  }
  d.style.width = best.W + 'px';
  const z = Math.max(0.6, Math.min(2.4, best.z));
  d.style.zoom = z;
}
if (!window.__fitHook) { window.__fitHook = true; ['resize', 'orientationchange'].forEach(ev => window.addEventListener(ev, () => { const r = document.querySelector('.show'); if (r && r.querySelector('.dash.student')) setTimeout(() => fitDash(r, { widthOnly: !!r.querySelector('.editbox') }), 120); })); }
