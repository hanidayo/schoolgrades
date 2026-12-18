/* ===== 데이터 모델 · 계산 ===== */
const uid = (p = 'x') => p + Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-3);
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const clone = (o) => JSON.parse(JSON.stringify(o));
const r6 = (x) => Math.round(x * 1e6) / 1e6;
const basisDec = (b) => b === 'rounded2' ? 2 : b === 'rounded1' ? 1 : 0;
// 석차는 합계를 소수 셋째 자리에서 반올림한 소수 둘째 자리로 낸다 (예전 기본값 '반올림 정수'를 한 번 고쳐 줌)
function fixRankBasis(cfg) { cfg.round = cfg.round || {}; if (!cfg.round.rk2) { if (!cfg.round.rankBasis || cfg.round.rankBasis === 'rounded0') cfg.round.rankBasis = 'rounded2'; cfg.round.rk2 = 1; } }
function roundN(x, d) { if (x == null) return null; const f = Math.pow(10, d); return Math.round(r6(x) * f + 1e-9) / f; }
function fmt(x, d = 2) { if (x == null || isNaN(x)) return '-'; const v = roundN(x, d); return Number.isInteger(v) ? String(v) : v.toFixed(d).replace(/0+$/, '').replace(/\.$/, ''); }
function num(v) { if (v == null || v === '') return null; if (typeof v === 'number') return v; const s = String(v).trim(); if (s === '') return null; const n = +s; return isNaN(n) ? null : n; }
const MARK_ALIASES = { 'o': '○', 'O': '○', '0': '○', '○': '○', 'ㅇ': '○', '◯': '○', '●': '●', '•': '●', 'x': 'X', 'X': 'X', '×': 'X', '✕': 'X', 'ㅌ': 'X', '△': '△' };
function normMark(v) { if (v == null) return ''; const s = String(v).trim(); return MARK_ALIASES[s] || s; }
function parseMarks(str) { const o = {}; String(str || '').split(/[,\n]/).forEach(p => { const m = p.split(':'); if (m.length >= 2 && m[0].trim()) o[normMark(m[0])] = +m[1] || 0; }); return o; }
function marksToStr(o) { return Object.entries(o || {}).map(([k, v]) => `${k}:${v}`).join(', '); }

function defaultConfig() {
  return {
    subject: '과목', subjectNeis: '', credit: '', grade: 2,
    areas: [
      {
        id: 'a1', name: '수행평가 1', neisName: '수행평가 1', max: 20, type: 'scale', method: '', desc: '',
        items: [{ key: 'u1', name: '1차', max: 10 }, { key: 'u2', name: '2차', max: 10 }],
        bands: [{ label: 'A', op: '>=', v: 18, points: 20 }, { label: 'B', op: '>=', v: 14, points: 18 }, { label: 'C', op: '>=', v: 10, points: 16 }, { label: 'D', op: 'else', v: null, points: 14 }]
      },
      {
        id: 'a2', name: '수행평가 2', neisName: '수행평가 2', max: 20, type: 'deduct', base: 20, min: 0, method: '', desc: '',
        items: [{ key: 'rep', name: '보고서', marks: { '○': 0, '●': -1, 'X': -2 } }, { key: 'pre', name: '발표', marks: { '○': 0, '●': -1, 'X': -2 } }]
      }
    ],
    exams: [{ key: 'mid', name: '중간고사', max: 100, ratio: 30 }, { key: 'fin', name: '기말고사', max: 100, ratio: 30 }],
    perfRatio: 40,
    cutoffs: { A: 90, B: 80, C: 70, D: 60 }, cutoffsExam: {}, minLevel: { on: false, pct: 40 },
    rankCuts: [10, 34, 66, 90],
    round: { decimals: 1, gradeBasis: 'rounded0', rankBasis: 'rounded2', rk2: 1 },
    student: { show: {}, notice: '점수에 이의가 있으면 확인 기간 안에 담당 교사에게 알려 주세요.' }
  };
}
function nowTerm() { const d = new Date(), m = d.getMonth() + 1, y = d.getFullYear(); return m <= 2 ? [y - 1, 2] : m >= 8 ? [y, 2] : [y, 1]; }
function newTerm(year, sem, cfg) {
  return { id: uid('t'), year, sem, config: cfg || defaultConfig(), roster: [], scores: {}, status: {}, absent: {}, refs: {}, created: Date.now() };
}
function newDB() {
  const [y, sm] = nowTerm(); const t = newTerm(y, sm);
  return { version: 1, settings: { school: '', teacher: '', model: 'claude-sonnet-5-5', apiKey: '', seteukBytes: 1500, aiMode: 'free' }, students: {}, terms: [t], currentTermId: t.id };
}
function termLabel(t) { return `${t.year}-${t.sem}학기 ${t.config.subject}`; }
function hakbun(cfg, e) { return String(cfg.grade) + String(e.cls).padStart(2, '0') + String(e.no).padStart(2, '0'); }
function itemKey(area, it) { return area.id + '.' + it.key; }
function examKey(ex) { return 'ex.' + ex.key; }

/* --- 영역 점수 --- */
function calcArea(area, sc) {
  const out = calcAreaItems(area, sc);
  if (out.score == null && area.type !== 'direct') { const ov = num(sc[area.id + '.score']); if (ov != null) { out.score = ov; out.incomplete = false; out.fromScore = true; } }
  return out;
}
function calcAreaItems(area, sc) {
  const out = { id: area.id, name: area.name, max: +area.max, type: area.type, items: [], score: null, incomplete: false, band: null, sum: null };
  if (area.type === 'scale' || area.type === 'sum') {
    let sum = 0, filled = 0, imax = 0;
    area.items.forEach(it => { const v = num(sc[itemKey(area, it)]); imax += +it.max || 0; out.items.push({ name: it.name, value: v, max: +it.max }); if (v != null) { sum += v; filled++; } });
    if (!filled) return out;
    out.sum = r6(sum); out.incomplete = filled < area.items.length;
    if (area.type === 'scale') {
      const b = area.bands.find(b => b.op === 'else' || (b.op === '>=' ? out.sum >= +b.v : out.sum > +b.v)) || area.bands[area.bands.length - 1];
      out.band = b.label; out.score = +b.points;
    } else out.score = area.scaleTo && imax ? r6(sum / imax * area.max) : out.sum;
  } else if (area.type === 'deduct') {
    let d = 0, filled = 0;
    area.items.forEach(it => { const m = normMark(sc[itemKey(area, it)]); out.items.push({ name: it.name, value: m || null, mark: true }); if (m) { filled++; d += (it.marks && it.marks[m]) || 0; } });
    if (!filled) return out;
    out.incomplete = filled < area.items.length;
    out.score = Math.max(+area.min || 0, r6(+area.base + d));
  } else { // direct
    const v = num(sc[area.id + '.score']); out.items.push({ name: '점수', value: v, max: +area.max });
    if (v != null) out.score = v;
  }
  return out;
}

/* --- 학교급 · 성취도 단계 --- */
let SCHOOL_LEVEL = 'high'; // 'high' | 'middle' (앱 설정에서 정함)
const isMiddle = () => SCHOOL_LEVEL === 'middle';
const CUT5 = { A: 90, B: 80, C: 70, D: 60 }, CUT3 = { A: 80, B: 60 };
function achScale(cfg) { return isMiddle() ? 5 : (+cfg.achScale === 3 ? 3 : 5); }
function achLetters(cfg) { return achScale(cfg) === 3 ? ['A', 'B', 'C'] : ['A', 'B', 'C', 'D', 'E']; }
function cutText(c, letters) { return letters.slice(0, -1).map(L => `${L} ${fmt(c[L])}`).join(' · ') + ' 이상'; }

/* --- 학적변동 · 결시 (나이스 항목과 같음) --- */
const STATUS_TYPES = ['입학', '재입학', '편입학', '전입학', '복학', '전출', '휴학', '면제', '유예', '제적', '자퇴', '퇴학', '명예졸업'];
const STATUS_EXCLUDE = ['전출', '휴학', '면제', '유예', '제적', '자퇴', '퇴학', '명예졸업']; // 산출에서 빼는 학적변동
const ABSENT_TYPES = ['인정결', '질병결', '미인정결', '기타결'];
const isExcluded = (st) => !!(st && STATUS_EXCLUDE.includes(st.type));

/* --- 학기 전체 계산 --- */
function computeTerm(term) {
  const cfg = term.config; const res = {}; fixRankBasis(cfg);
  const perfMax = cfg.areas.reduce((a, x) => a + (+x.max || 0), 0);
  for (const e of term.roster) {
    const sc = term.scores[e.sid] || {};
    const areas = cfg.areas.map(a => calcArea(a, sc));
    const perfOk = areas.every(a => a.score != null);
    const perfSum = areas.reduce((s, a) => s + (a.score || 0), 0);
    const perfConv = perfMax ? perfSum / perfMax * cfg.perfRatio : 0;
    const ab = (term.absent || {})[e.sid] || {}, st = (term.status || {})[e.sid] || null;
    const exams = cfg.exams.map(ex => { const raw = num(sc[examKey(ex)]); return { key: ex.key, name: ex.name, max: +ex.max, ratio: +ex.ratio, raw, conv: raw == null ? null : r6(raw / ex.max * ex.ratio), absent: ab[ex.key] || '' }; });
    const examsOk = exams.every(x => x.raw != null);
    const any = areas.some(a => a.score != null) || exams.some(x => x.raw != null);
    const total = r6(perfConv + exams.reduce((s, x) => s + (x.conv || 0), 0));
    const complete = perfOk && examsOk && !areas.some(a => a.incomplete);
    const basis = (b) => b === 'raw' ? total : roundN(total, basisDec(b));
    const r = { sid: e.sid, cls: e.cls, no: e.no, hb: hakbun(cfg, e), status: st ? st.type : '', excluded: isExcluded(st), areas, perfSum: r6(perfSum), perfMax, perfConv: r6(perfConv), perfOk, exams, examsOk, any, total, totalR: roundN(total, cfg.round.decimals), complete };
    if (complete && !r.excluded) {
      const g = basis(cfg.round.gradeBasis);
      r.abs = gradeOf(g, cutoffsFor(cfg, 'total'), achLetters(cfg));
      r.rankVal = basis(cfg.round.rankBasis);
    }
    res[e.sid] = r;
  }
  // 석차등급 (중간석차 백분율)
  const pool = Object.values(res).filter(r => r.complete && !r.excluded);
  const N = pool.length;
  for (const r of (isMiddle() ? [] : pool)) {
    const greater = pool.filter(o => o.rankVal > r.rankVal + 1e-9).length;
    const ties = pool.filter(o => Math.abs(o.rankVal - r.rankVal) < 1e-9).length;
    r.rank = greater + 1; r.ties = ties; r.N = N;
    const mid = r.rank + (ties - 1) / 2; r.pct = mid / N * 100;
    const cuts = cfg.rankCuts; let g = cuts.length + 1;
    for (let i = 0; i < cuts.length; i++) if (r.pct <= +cuts[i] + 1e-9) { g = i + 1; break; }
    r.rel = g;
  }
  return res;
}
/* 아무 점수로나 석차등급 매기기 (중간석차 백분율) */
function rankBy(list, get, cuts) {
  const pool = list.filter(r => !r.excluded).map(r => ({ r, v: get(r) })).filter(x => x.v != null && !isNaN(x.v)); const N = pool.length; const out = {};
  pool.forEach(x => {
    const greater = pool.filter(o => o.v > x.v + 1e-9).length, ties = pool.filter(o => Math.abs(o.v - x.v) < 1e-9).length;
    const rank = greater + 1, pct = (rank + (ties - 1) / 2) / N * 100; let g = cuts.length + 1;
    for (let i = 0; i < cuts.length; i++) if (pct <= +cuts[i] + 1e-9) { g = i + 1; break; }
    out[x.r.sid] = { v: x.v, rank, ties, N, pct, rel: g };
  });
  const gradeCuts = []; for (let g = 1; g <= cuts.length + 1; g++) { const xs = Object.values(out).filter(o => o.rel === g).map(o => o.v); gradeCuts.push({ g, n: xs.length, min: xs.length ? Math.min(...xs) : null, max: xs.length ? Math.max(...xs) : null }); }
  const avg = N ? pool.reduce((a, x) => a + x.v, 0) / N : null;
  return { map: out, N, cuts: gradeCuts, avg };
}
/* 성취도(A~E) 분포 — 기준: 'total' 또는 'ex:<key>' */
function gradeOf(v, c, letters = ['A', 'B', 'C', 'D', 'E']) { for (const L of letters.slice(0, -1)) if (v >= +c[L] - 1e-9) return L; return letters[letters.length - 1]; }
function cutoffsFor(cfg, basis) {
  if (isMiddle()) return CUT5;
  const def = achScale(cfg) === 3 ? CUT3 : CUT5;
  const ex = basis === 'total' ? null : (cfg.exams || []).find(x => x.key === basis.slice(3));
  const c = basis === 'total' ? cfg.cutoffs : ((cfg.cutoffsExam && cfg.cutoffsExam[basis.slice(3)]) || {});
  const k = ex ? (+ex.max || 100) / 100 : 1; // 빈칸이면 단계 기본값(성취율 %)을 그 시험 만점에 맞춰 씀
  const o = {}; Object.keys(def).forEach(L => { o[L] = c && c[L] != null && c[L] !== '' ? +c[L] : r6(def[L] * k); }); return o;
}
function achFor(term, R, basis) {
  const cfg = term.config, c = cutoffsFor(cfg, basis), letters = achLetters(cfg); const map = {}, counts = {}; letters.forEach(L => counts[L] = 0); let N = 0, under = 0;
  const ml = cfg.minLevel || { on: false, pct: 40 };
  Object.values(R).forEach(r => {
    if (r.excluded) return;
    let v, max;
    if (basis === 'total') { if (!r.complete) return; v = cfg.round.gradeBasis === 'raw' ? r.total : roundN(r.total, basisDec(cfg.round.gradeBasis)); max = 100; }
    else { const x = r.exams.find(e => 'ex:' + e.key === basis); if (!x || x.raw == null || x.absent) return; v = x.raw; max = x.max; }
    const g = gradeOf(v, c, letters); map[r.sid] = g; counts[g]++; N++;
    if (ml.on && !isMiddle() && v / max * 100 < +ml.pct - 1e-9) under++;
  });
  return { map, counts, N, under, cut: c, letters, minOn: !!ml.on && !isMiddle(), minPct: +ml.pct };
}
function rosterSorted(term) { return [...term.roster].sort((a, b) => a.cls - b.cls || a.no - b.no); }
function classesOf(term) { return [...new Set(term.roster.map(e => e.cls))].sort((a, b) => a - b); }

/* --- 평가 항목 타임라인 (그래프용) --- */
function timelineDefs(cfg) {
  const defs = [];
  cfg.areas.forEach(a => {
    if (a.type === 'scale' || a.type === 'sum') a.items.forEach((it, i) => defs.push({ label: it.name, order: +it.order || (i + 1), get: (r) => { const ar = r.areas.find(x => x.id === a.id); const v = ar && ar.items[i] && ar.items[i].value; return v == null ? null : v / (+it.max || 1) * 100; } }));
    else defs.push({ label: a.name, order: +a.order || 50, get: (r) => { const ar = r.areas.find(x => x.id === a.id); return ar && ar.score != null ? ar.score / a.max * 100 : null; } });
  });
  cfg.exams.forEach((ex, i) => defs.push({ label: ex.name, order: +ex.order || (60 + i), get: (r) => { const x = r.exams.find(e => e.key === ex.key); return x && x.raw != null ? x.raw / ex.max * 100 : null; } }));
  return defs.sort((a, b) => a.order - b.order);
}

/* --- 학생 확인 화면 표시 항목 --- */
const SHOW_DEFAULT = { perf: true, perfDetail: true, exams: true, total: true, abs: true, rel: true, chart: true, chartAvg: true };
function showOf(cfg) { const s = Object.assign({}, SHOW_DEFAULT, (cfg.student && cfg.student.show) || {}); return s; }
function bandCond(b) { return b.op === 'else' ? '그 외' : `${fmt(+b.v)} ${b.op === '>=' ? '이상' : '초과'}`; }

/* --- 학생 대시보드 데이터 (교사 화면·학생 확인 모드·배포 파일·인쇄 공통) --- */
function studentView(term, r, name, opt = {}) {
  const cfg = term.config; const teacher = !!opt.teacher;
  const sh = teacher ? Object.assign({}, SHOW_DEFAULT, { chartAvg: true }) : Object.assign(showOf(cfg), opt.show || {});
  const v = { title: `${term.year}학년도 ${term.sem}학기 ${cfg.subject}`, hb: r.hb, name, status: r.status, excluded: r.excluded, cls: r.cls, no: r.no, notice: cfg.student.notice, teacher };
  if (sh.perf) {
    v.areas = r.areas.map((a, i) => {
      const ac = cfg.areas[i];
      const o = { name: a.name, max: a.max, type: a.type, score: a.score, incomplete: a.incomplete };
      if (sh.perfDetail) {
        o.detail = { band: a.band, sum: a.sum, sumMax: (ac.items || []).reduce((s, it) => s + (+it.max || 0), 0), items: a.items.map(x => ({ name: x.name, value: x.value, max: x.max, mark: !!x.mark })) };
        const txt = String(ac.method || '').trim();
        if (txt) {
          o.method = { text: txt };
          if (a.type === 'scale') o.method.bands = ac.bands.map(b => ({ label: b.label, cond: bandCond(b), points: +b.points, hit: b.label === a.band }));
          if (a.type === 'deduct') o.method.rules = ac.items.map(it => ({ name: it.name, marks: Object.entries(it.marks || {}).map(([k, p]) => `${k} ${p > 0 ? '+' + p : p}`).join(' · ') }));
        }
      }
      return o;
    });
    v.perfSum = r.perfSum; v.perfMax = r.perfMax; v.perfRatio = cfg.perfRatio; v.perfConv = r.perfConv;
  }
  if (sh.exams) v.exams = r.exams.filter(x => teacher || sh['ex.' + x.key] !== false).map(x => ({ name: x.name, raw: x.raw, max: x.max, ratio: x.ratio, conv: x.conv, absent: x.absent }));
  if (sh.total) { v.total = r.total; v.totalR = r.totalR; v.complete = r.complete; v.decimals = cfg.round.decimals; v.showTotal = !!sh.total; }
  if (sh.abs && r.abs) { v.abs = r.abs; v.cutText = cutText(cutoffsFor(cfg, 'total'), achLetters(cfg)); }
  if (sh.rel && r.rel && !isMiddle()) v.rel = r.rel;
  if (teacher && r.rank && !isMiddle()) { v.rank = r.rank; v.N = r.N; v.ties = r.ties; v.pct = r.pct; }
  if (sh.chart && opt.R) {
    const all = Object.values(opt.R).filter(x => !x.excluded), cl = all.filter(x => x.cls === r.cls);
    const avg = (arr) => { const xs = arr.filter(x => x != null); return xs.length ? r6(xs.reduce((p, q) => p + q, 0) / xs.length) : null; };
    const groups = r.exams.map((x, i) => { const g = (o) => { const e = o.exams[i]; return e && e.raw != null && (o === r || !e.absent) ? e.raw / e.max * 100 : null; }; return { label: x.name, me: g(r), cls: avg(cl.map(g)), all: avg(all.map(g)) }; });
    const tot = (o) => o.complete ? o.total : null;
    groups.push({ label: '학기말 환산', me: tot(r), cls: avg(cl.map(tot)), all: avg(all.map(tot)) });
    v.chart = { groups, avg: !!sh.chartAvg, clsName: `${r.cls}반 평균` };
  }
  return v;
}

/* --- NEIS 글자 바이트 수 (한글 3, 영문·숫자 1, 줄바꿈 2) --- */
function neisBytes(s) { let b = 0; for (const ch of String(s || '')) { if (ch === '\n') b += 2; else if (ch === '\r') continue; else b += ch.charCodeAt(0) < 128 ? 1 : 3; } return b; }

/* --- 암호화 --- */
const CRYPTO = (() => {
  const te = new TextEncoder(), td = new TextDecoder();
  const b64 = (u8) => { let s = ''; u8 = new Uint8Array(u8); for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
  const unb64 = (s) => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const rand = (n) => crypto.getRandomValues(new Uint8Array(n));
  async function derive(pw, salt, iter) {
    const base = await crypto.subtle.importKey('raw', te.encode(pw), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: iter, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  async function enc(key, obj) { const iv = rand(12); const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, te.encode(JSON.stringify(obj))); return { i: b64(iv), c: b64(ct) }; }
  async function dec(key, o) { const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(o.i) }, key, unb64(o.c)); return JSON.parse(td.decode(pt)); }
  async function sha(s) { const h = await crypto.subtle.digest('SHA-256', te.encode(s)); return Array.from(new Uint8Array(h)).map(b => b.toString(16).padStart(2, '0')).join(''); }
  const CODE_CH = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  function code(n = 6) { const r = rand(n); let s = ''; for (const x of r) s += CODE_CH[x % 32]; return s; }
  return { b64, unb64, rand, derive, enc, dec, sha, code };
})();
const STUDENT_ITER = 150000, TEACHER_ITER = 310000;
