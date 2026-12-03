import * as db from './db.js';
import { engines, decodeTo16k } from './transcriber.js';

const $ = s => document.querySelector(s);
const fmt = s => { s = Math.max(0, Math.floor(s)); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60;
  return (h ? h + ':' : '') + String(m).padStart(2, '0') + ':' + String(x).padStart(2, '0'); };
const esc = t => t.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// ---------- Einstellungen ----------
const settings = Object.assign({ engine: 'local', model: 'Xenova/whisper-base', language: 'german' },
  (() => { try { return JSON.parse(localStorage.getItem('gp-settings')) || {}; } catch { return {}; } })());
const saveSettings = () => { try { localStorage.setItem('gp-settings', JSON.stringify(settings)); } catch {} };
$('#btnSettings').onclick = async () => {
  $('#sEngine').value = settings.engine; $('#sModel').value = settings.model; $('#sLang').value = settings.language;
  if (navigator.storage?.estimate) { const e = await navigator.storage.estimate();
    $('#sStorage').textContent = `Belegter Speicher: ${(e.usage / 1e6).toFixed(0)} MB von ca. ${(e.quota / 1e6).toFixed(0)} MB.`; }
  $('#dlgSettings').showModal();
};
$('#dlgSettings').addEventListener('close', () => {
  settings.engine = $('#sEngine').value; settings.model = $('#sModel').value; settings.language = $('#sLang').value; saveSettings();
});

// ---------- Aufnahme ----------
let rec, stream, chunks, t0, tick, consent, analyser, raf;
const pickMime = () => ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus', 'audio/webm'].find(m => window.MediaRecorder?.isTypeSupported?.(m)) || '';

$('#btnRec').onclick = () => rec?.state === 'recording' ? stop() : askConsent();

function askConsent() {
  const f = $('#dlgConsent form'); f.reset();
  $('#dlgConsent').returnValue = '';
  $('#dlgConsent').showModal();
}
$('#dlgConsent').addEventListener('close', () => {
  if ($('#dlgConsent').returnValue !== 'ok') return;
  consent = { informed: $('#cInformed').checked, agreed: $('#cAgreed').checked, confirmedAt: new Date().toISOString(),
    title: $('#cTitle').value.trim(), people: $('#cPeople').value.trim() };
  start();
});

async function start() {
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: true, autoGainControl: true } });
  } catch (e) { alert('Kein Mikrofonzugriff: ' + e.message + '\nDie App muss über HTTPS geöffnet sein und das Mikrofon erlauben.'); return; }
  const mimeType = pickMime();
  rec = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
  chunks = [];
  rec.ondataavailable = e => e.data.size && chunks.push(e.data);
  rec.onstop = save;
  rec.start(1000);
  t0 = Date.now();
  tick = setInterval(() => $('#timer').textContent = fmt((Date.now() - t0) / 1000), 250);
  meter();
  wakeLock();
  $('#btnRec').textContent = '■ Aufnahme beenden'; $('#btnRec').classList.add('on');
}
function stop() { rec.stop(); }

async function save() {
  clearInterval(tick); cancelAnimationFrame(raf); $('#level span').style.width = 0;
  stream.getTracks().forEach(t => t.stop()); releaseWake();
  $('#btnRec').textContent = '● Aufnahme starten'; $('#btnRec').classList.remove('on'); $('#timer').textContent = '00:00';
  const blob = new Blob(chunks, { type: rec.mimeType || chunks[0]?.type || 'audio/webm' });
  const created = new Date(t0);
  const id = String(t0);
  await db.put({ id, created: created.toISOString(), duration: (Date.now() - t0) / 1000, audio: blob,
    title: consent.title || 'Gespräch ' + created.toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' }),
    consent, segments: null });
  render();
}

function meter() {
  const ctx = new (window.AudioContext || window.webkitAudioContext)();
  analyser = ctx.createAnalyser(); analyser.fftSize = 512;
  ctx.createMediaStreamSource(stream).connect(analyser);
  const d = new Uint8Array(analyser.fftSize);
  const loop = () => { analyser.getByteTimeDomainData(d); let m = 0; for (const v of d) m = Math.max(m, Math.abs(v - 128));
    $('#level span').style.width = Math.min(100, m / 1.28) + '%';
    if (rec?.state === 'recording') raf = requestAnimationFrame(loop); else ctx.close(); };
  loop();
}
let wl; async function wakeLock() { try { wl = await navigator.wakeLock?.request('screen'); } catch {} }
function releaseWake() { wl?.release?.(); wl = null; }

// ---------- Liste ----------
async function render() {
  const items = (await db.all()).sort((a, b) => b.id.localeCompare(a.id));
  $('#empty').hidden = items.length > 0;
  $('#list').innerHTML = items.map(r => `<li data-id="${r.id}"><div class="t">${esc(r.title)}${r.segments ? '<span class="badge">Transkript</span>' : ''}</div>
    <div class="m">${new Date(r.created).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' })} · ${fmt(r.duration)}</div></li>`).join('');
}
$('#list').onclick = e => { const li = e.target.closest('li'); if (li) openDetail(li.dataset.id); };

// ---------- Detail ----------
let cur, audioURL;
async function openDetail(id) {
  cur = await db.get(id);
  $('#dTitle').value = cur.title;
  const c = cur.consent || {};
  $('#dMeta').textContent = `${new Date(cur.created).toLocaleString('de-DE')} · ${fmt(cur.duration)}`
    + (c.people ? ` · Teilnehmende: ${c.people}` : '')
    + (c.agreed ? ` · Einwilligung bestätigt ${new Date(c.confirmedAt).toLocaleTimeString('de-DE')}` : '');
  if (audioURL) URL.revokeObjectURL(audioURL);
  audioURL = URL.createObjectURL(cur.audio); $('#dAudio').src = audioURL;
  $('#dTranscribe').textContent = cur.segments ? 'Neu transkribieren' : 'Transkribieren';
  $('#dProgress').hidden = true;
  showSegments();
  $('#dlgDetail').showModal();
}
function showSegments() {
  $('#dSegments').innerHTML = (cur.segments || []).map((s, i) =>
    `<div class="seg"><button class="ts" data-t="${s.start}">${fmt(s.start)}</button><div class="tx" contenteditable data-i="${i}">${esc(s.text)}</div></div>`).join('');
}
$('#dSegments').addEventListener('click', e => { const t = e.target.closest('.ts'); if (t) { $('#dAudio').currentTime = +t.dataset.t; $('#dAudio').play(); } });
$('#dSegments').addEventListener('blur', async e => {
  if (!e.target.classList.contains('tx')) return;
  cur.segments[+e.target.dataset.i].text = e.target.innerText.trim(); await db.put(cur);
}, true);
$('#dTitle').onchange = async () => { cur.title = $('#dTitle').value.trim() || cur.title; await db.put(cur); render(); };
$('#dClose').onclick = () => { $('#dAudio').pause(); $('#dlgDetail').close(); render(); };
$('#dDelete').onclick = async () => { if (!confirm('Aufnahme und Transkript endgültig löschen?')) return;
  await db.del(cur.id); $('#dlgDetail').close(); render(); };

$('#dTranscribe').onclick = async () => {
  if (cur.segments && !confirm('Vorhandenes Transkript (inkl. Korrekturen) überschreiben?')) return;
  const btn = $('#dTranscribe'), pr = $('#dProgress'), bar = pr.querySelector('progress'), lbl = pr.querySelector('span');
  btn.disabled = true; pr.hidden = false; bar.removeAttribute('value'); lbl.textContent = 'Audio wird vorbereitet …';
  try {
    const audio = await decodeTo16k(cur.audio);
    const segs = await engines[settings.engine](audio, settings, p => {
      lbl.textContent = p.text; if (p.phase === 'download') bar.value = p.ratio; else bar.removeAttribute('value'); });
    cur.segments = segs; cur.transcribedWith = settings.model; await db.put(cur);
    showSegments(); pr.hidden = true; btn.textContent = 'Neu transkribieren';
  } catch (e) { lbl.textContent = 'Fehler: ' + e.message; }
  btn.disabled = false;
};

// ---------- Export & Teilen ----------
function transcriptText() {
  const c = cur.consent || {};
  const head = [cur.title, new Date(cur.created).toLocaleString('de-DE') + ' · Dauer ' + fmt(cur.duration),
    c.people && 'Teilnehmende: ' + c.people,
    c.agreed && 'Einwilligung aller Anwesenden bestätigt: ' + new Date(c.confirmedAt).toLocaleString('de-DE'),
    cur.transcribedWith && 'Automatisch transkribiert mit ' + cur.transcribedWith + ' (ungeprüft, kann Fehler enthalten)'].filter(Boolean);
  const body = (cur.segments || []).map(s => `[${fmt(s.start)}] ${s.text}`).join('\n');
  return head.join('\n') + '\n\n' + (body || '(noch kein Transkript)') + '\n';
}
const fileName = () => cur.title.replace(/[^\wäöüÄÖÜß -]/g, '_') + '.txt';
function download() {
  const blob = new Blob([transcriptText()], { type: 'text/plain;charset=utf-8' });
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: fileName() });
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
async function share(asFile) {
  if (!cur.segments && !confirm('Es gibt noch kein Transkript. Trotzdem teilen?')) return;
  const text = transcriptText();
  let data = { title: cur.title, text };
  if (asFile) {
    const file = new File([text], fileName(), { type: 'text/plain' });
    data = { title: cur.title, files: [file] };
    if (!navigator.canShare?.(data)) { download(); return; }   // Datei-Teilen nicht unterstützt
  } else if (!navigator.share) { download(); return; }
  try { await navigator.share(data); }
  catch (e) { if (e.name !== 'AbortError') { alert('Teilen fehlgeschlagen (' + e.message + '). Die Datei wird stattdessen heruntergeladen.'); download(); } }
}
$('#dShareText').onclick = () => share(false);
$('#dShareFile').onclick = () => share(true);
$('#dExport').onclick = download;

// ---------- Start ----------
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
navigator.storage?.persist?.();
render();
