/**
 * GenAI-FOBO — ocena ekspercka (etap I)
 * Google Apps Script: zapis odpowiedzi do arkusza + obliczanie I-CVI.
 *
 * Wdrożenie: w Arkuszu Google → Rozszerzenia → Apps Script → wklej ten plik →
 * Wdróż → Nowe wdrożenie → Aplikacja internetowa
 *   Wykonaj jako: Ja;  Kto ma dostęp: Każdy
 * Skopiuj URL kończący się na /exec do CONFIG.ENDPOINT w index.html.
 */

const SHEETS = { items: 'Pozycje', judges: 'Sedziowie', raw: 'Surowe', summary: 'I-CVI' };

const ITEM_HEADERS = ['timestamp', 'uid', 'judge', 'item_id', 'subscale', 'exploratory', 'position', 'item_text',
  'relevance', 'clarity', 'purity', 'applicability', 'belongs', 'comment', 'time_s'];

const JUDGE_HEADERS = ['timestamp', 'uid', 'judge', 'specialization', 'spec_other', 'degree', 'research_years', 'english',
  'started_at', 'finished_at', 'duration_min', 'cov_E', 'missing_E', 'cov_C', 'missing_C', 'cov_I', 'missing_I',
  'general_comments', 'user_agent', 'version'];

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const d = JSON.parse(e.postData.contents);
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const ts = new Date();

    sheet_(ss, SHEETS.raw, ['timestamp', 'uid', 'judge', 'json'])
      .appendRow([ts, d.uid, safe_(d.judge), JSON.stringify(d)]);

    const rows = (d.ratings || []).map(r => [ts, d.uid, safe_(d.judge), r.item_id, r.subscale, r.exploratory,
      r.position, r.item_text, r.relevance, r.clarity, r.purity, r.applicability, r.belongs, safe_(r.comment), r.time_s]);
    const sh = sheet_(ss, SHEETS.items, ITEM_HEADERS);
    if (rows.length) sh.getRange(sh.getLastRow() + 1, 1, rows.length, ITEM_HEADERS.length).setValues(rows);

    const cov = {};
    (d.coverage || []).forEach(c => { cov[c.subscale] = c; });
    const m = d.meta || {};
    const dur = (d.started_at && d.finished_at)
      ? Math.round((new Date(d.finished_at) - new Date(d.started_at)) / 600) / 100 : '';
    sheet_(ss, SHEETS.judges, JUDGE_HEADERS).appendRow([ts, d.uid, safe_(d.judge), m.specialization, safe_(m.spec_other),
      m.degree, m.research_years, m.english, d.started_at, d.finished_at, dur,
      (cov.E || {}).rating, safe_((cov.E || {}).missing), (cov.C || {}).rating, safe_((cov.C || {}).missing),
      (cov.I || {}).rating, safe_((cov.I || {}).missing), safe_(d.general), d.user_agent, d.version]);

    return json_({ status: 'ok' });
  } catch (err) {
    return json_({ status: 'error', message: String(err) });
  } finally {
    lock.releaseLock();
  }
}

function doGet() {
  return json_({ status: 'ok', info: 'GenAI-FOBO expert rating endpoint' });
}

function onOpen() {
  SpreadsheetApp.getUi().createMenu('FOBO')
    .addItem('Przelicz I-CVI', 'computeSummary')
    .addToUi();
}

/**
 * Buduje arkusz „I-CVI”: I-CVI, kappa* (Polit, Beck i Owen, 2007), jasność,
 * czystość treści, zastosowanie, przynależność; na końcu S-CVI/Ave i S-CVI/UA.
 * Dla każdego sędziego (uid) brana jest tylko jego ostatnia wysyłka.
 */
function computeSummary() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const src = ss.getSheetByName(SHEETS.items);
  if (!src || src.getLastRow() < 2) { SpreadsheetApp.getUi().alert('Brak danych w arkuszu „Pozycje”.'); return; }

  const data = src.getDataRange().getValues();
  const h = data.shift();
  const col = name => h.indexOf(name);
  const cTs = col('timestamp'), cUid = col('uid'), cId = col('item_id'), cSub = col('subscale'), cEx = col('exploratory'),
        cRel = col('relevance'), cCla = col('clarity'), cPur = col('purity'), cApp = col('applicability'), cBel = col('belongs');

  const latest = {};
  data.forEach(r => { const t = new Date(r[cTs]).getTime(); if (!latest[r[cUid]] || t > latest[r[cUid]]) latest[r[cUid]] = t; });
  const rows = data.filter(r => new Date(r[cTs]).getTime() === latest[r[cUid]]);

  const by = {};
  rows.forEach(r => {
    const id = r[cId];
    (by[id] = by[id] || { id: id, sub: r[cSub], ex: r[cEx] === true || r[cEx] === 'TRUE', rel: [], cla: [], pur: [], app: [], bel: [] });
    const b = by[id];
    if (r[cRel] !== '') b.rel.push(Number(r[cRel]));
    if (r[cCla] !== '') b.cla.push(Number(r[cCla]));
    if (r[cPur] !== '') b.pur.push(r[cPur]);
    if (r[cApp] !== '') b.app.push(r[cApp]);
    if (r[cBel] !== '') b.bel.push(r[cBel]);
  });

  const order = { E: 0, C: 1, I: 2 };
  const items = Object.keys(by).map(k => by[k]).sort((a, b) =>
    (order[a.sub] - order[b.sub]) || (parseInt(a.id.slice(1), 10) - parseInt(b.id.slice(1), 10)));

  const share = (arr, v) => arr.length ? arr.filter(x => x === v).length / arr.length : '';
  const out = [['item_id', 'subscale', 'n', 'n_relevant_3_4', 'I-CVI', 'pc', 'kappa*', 'ocena_kappa',
    'M_jasnosc', 'odsetek_jasnosc_3_4', 'odsetek_future_loss', 'odsetek_current_state', 'odsetek_coping', 'odsetek_other',
    'odsetek_stosowalnosc_tak', 'odsetek_stosowalnosc_nie', 'odsetek_nalezy_tak (eksploracyjne)']];

  const perSub = { E: [], C: [], I: [] };
  items.forEach(b => {
    const n = b.rel.length, a = b.rel.filter(x => x >= 3).length;
    const icvi = n ? a / n : '';
    const pc = n ? binom_(n, a) * Math.pow(0.5, n) : '';
    const k = n && pc < 1 ? (icvi - pc) / (1 - pc) : '';
    const mCla = b.cla.length ? b.cla.reduce((s, x) => s + x, 0) / b.cla.length : '';
    const cla34 = b.cla.length ? b.cla.filter(x => x >= 3).length / b.cla.length : '';
    if (icvi !== '') perSub[b.sub].push(icvi);
    out.push([b.id, b.sub, n, a, icvi, pc, k, kappaLabel_(k), mCla, cla34,
      share(b.pur, 'future_loss'), share(b.pur, 'current_state'), share(b.pur, 'coping'), share(b.pur, 'other'),
      share(b.app, 'yes'), share(b.app, 'no'), b.ex ? share(b.bel, 'yes') : '']);
  });

  out.push(new Array(out[0].length).fill(''));
  out.push(['Podskala', 'S-CVI/Ave', 'S-CVI/UA', 'liczba pozycji'].concat(new Array(out[0].length - 4).fill('')));
  const all = [];
  ['E', 'C', 'I'].forEach(s => {
    const v = perSub[s]; all.push.apply(all, v);
    out.push([s, mean_(v), v.length ? v.filter(x => x === 1).length / v.length : '', v.length].concat(new Array(out[0].length - 4).fill('')));
  });
  out.push(['Cała skala', mean_(all), all.length ? all.filter(x => x === 1).length / all.length : '', all.length]
    .concat(new Array(out[0].length - 4).fill('')));

  let sh = ss.getSheetByName(SHEETS.summary);
  if (sh) sh.clear(); else sh = ss.insertSheet(SHEETS.summary);
  sh.getRange(1, 1, out.length, out[0].length).setValues(out);
  sh.getRange(1, 1, 1, out[0].length).setFontWeight('bold');
  sh.getRange(2, 5, items.length, 3).setNumberFormat('0.00');
  sh.getRange(2, 9, items.length, 9).setNumberFormat('0.00');
  sh.setFrozenRows(1);
  const firstSumRow = items.length + 4;
  sh.getRange(firstSumRow - 1, 1, 1, 4).setFontWeight('bold');
  sh.getRange(firstSumRow, 2, 4, 2).setNumberFormat('0.00');
}

/* ---------- pomocnicze ---------- */
function sheet_(ss, name, headers) {
  let sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

// Zapobiega interpretowaniu tekstu sędziów jako formuły arkusza.
function safe_(v) {
  if (v === null || v === undefined) return '';
  const s = String(v);
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}

function binom_(n, k) {
  let r = 1;
  for (let i = 1; i <= k; i++) r = r * (n - k + i) / i;
  return r;
}

function mean_(v) { return v.length ? v.reduce((s, x) => s + x, 0) / v.length : ''; }

// Progi wg Polit, Beck i Owen (2007), za Cicchetti i Sparrow (1981).
function kappaLabel_(k) {
  if (k === '') return '';
  if (k > 0.74) return 'doskonała';
  if (k >= 0.60) return 'dobra';
  if (k >= 0.40) return 'dostateczna';
  return 'słaba';
}
