/**
 * Citation Drill – Google Sheets Apps Script
 * Paste into Extensions → Apps Script of a new Google Sheet, save, reload the sheet,
 * then use the "Citation Drill" menu.
 */

// Source of the questions (JSON). After the branch is merged into main you can switch to:
// 'https://raw.githubusercontent.com/vizline/swpspoznan/main/citationDrill/drill.json'
const DATA_URL = 'https://raw.githubusercontent.com/vizline/swpspoznan/citation-drill/citationDrill/drill.json';

const DRILL_SHEET = 'Drill';
const KEY_SHEET = 'Answer key';
const HEADERS = ['#', 'Research question', 'Your citation (APA 7)', 'DOI / link', 'Check', 'Notes'];

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('Citation Drill')
    .addItem('Import questions', 'importDrill')
    .addItem('Check my answers', 'checkAnswers')
    .addSeparator()
    .addItem('Show answer key', 'showKey')
    .addItem('Hide answer key', 'hideKey')
    .addToUi();
}

function fetchItems_() {
  const res = UrlFetchApp.fetch(DATA_URL, { muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) {
    throw new Error('Could not load ' + DATA_URL + ' (HTTP ' + res.getResponseCode() + ')');
  }
  return JSON.parse(res.getContentText('UTF-8')).items;
}

function importDrill() {
  const ss = SpreadsheetApp.getActive();
  const ui = SpreadsheetApp.getUi();
  if (ss.getSheetByName(DRILL_SHEET)) {
    const ok = ui.alert('The "' + DRILL_SHEET + '" sheet already exists. Overwrite it (answers will be lost)?',
      ui.ButtonSet.YES_NO);
    if (ok !== ui.Button.YES) return;
  }
  const items = fetchItems_();

  // Drill sheet
  const drill = ss.getSheetByName(DRILL_SHEET) || ss.insertSheet(DRILL_SHEET, 0);
  drill.clear();
  drill.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS])
    .setFontWeight('bold').setBackground('#e8eaed');
  const rows = items.map(it => [it.id, it.question, '', '', '', '']);
  drill.getRange(2, 1, rows.length, HEADERS.length).setValues(rows);
  drill.setFrozenRows(1);
  drill.setColumnWidth(1, 40);
  drill.setColumnWidth(2, 480);
  drill.setColumnWidth(3, 380);
  drill.setColumnWidth(4, 220);
  drill.setColumnWidth(5, 70);
  drill.setColumnWidth(6, 220);
  drill.getRange(2, 1, rows.length, HEADERS.length).setVerticalAlignment('top').setWrap(true);
  drill.getRange(2, 5, rows.length, 1).setHorizontalAlignment('center');

  // Colour the Check column
  const checkRange = drill.getRange(2, 5, rows.length, 1);
  drill.setConditionalFormatRules([
    SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo('✓').setBackground('#d9ead3')
      .setRanges([checkRange]).build(),
    SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo('✗').setBackground('#f4cccc')
      .setRanges([checkRange]).build()
  ]);

  // Answer key sheet (hidden)
  const key = ss.getSheetByName(KEY_SHEET) || ss.insertSheet(KEY_SHEET);
  key.clear();
  key.getRange(1, 1, 1, 5).setValues([['#', 'Source', 'Venue', 'Contested / later debated', 'Question']])
    .setFontWeight('bold').setBackground('#e8eaed');
  key.getRange(2, 1, items.length, 5).setValues(
    items.map(it => [it.id, it.source, it.venue, it.contested ? 'yes' : '', it.question]));
  key.setFrozenRows(1);
  key.setColumnWidth(2, 360);
  key.setColumnWidth(3, 320);
  key.hideSheet();

  // Remove the default empty sheet if present
  const blank = ss.getSheetByName('Sheet1') || ss.getSheetByName('Arkusz1');
  if (blank && blank.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(blank);

  ss.setActiveSheet(drill);
  ss.toast(items.length + ' questions imported.', 'Citation Drill');
}

// Normalise text: lower case, no diacritics
function norm_(s) {
  return String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
}

/**
 * Marks ✓ when the citation typed in column C contains the first author's surname
 * and the year from the answer key; ✗ otherwise; empty when no answer was given.
 */
function checkAnswers() {
  const ss = SpreadsheetApp.getActive();
  const drill = ss.getSheetByName(DRILL_SHEET);
  const key = ss.getSheetByName(KEY_SHEET);
  if (!drill || !key) throw new Error('Run "Import questions" first.');

  const keyMap = {};
  key.getRange(2, 1, key.getLastRow() - 1, 2).getValues().forEach(r => { keyMap[r[0]] = r[1]; });

  const n = drill.getLastRow() - 1;
  const data = drill.getRange(2, 1, n, 3).getValues();
  let correct = 0, answered = 0;
  const marks = data.map(r => {
    const answer = norm_(r[2]).trim();
    if (!answer) return [''];
    answered++;
    const src = String(keyMap[r[0]] || '');
    const surname = norm_(src.split(/[ ,&]/)[0]);
    const yearMatch = src.match(/\((\d{4})\)/);
    const year = yearMatch ? yearMatch[1] : '';
    const ok = answer.indexOf(surname) !== -1 && (!year || answer.indexOf(year) !== -1);
    if (ok) correct++;
    return [ok ? '✓' : '✗'];
  });
  drill.getRange(2, 5, n, 1).setValues(marks);
  ss.toast(correct + ' of ' + answered + ' answered questions match the key.', 'Citation Drill', 8);
}

function showKey() {
  const key = SpreadsheetApp.getActive().getSheetByName(KEY_SHEET);
  if (key) { key.showSheet(); SpreadsheetApp.getActive().setActiveSheet(key); }
}

function hideKey() {
  const key = SpreadsheetApp.getActive().getSheetByName(KEY_SHEET);
  if (key) key.hideSheet();
}
