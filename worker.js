// Läuft im Hintergrund, damit die Oberfläche nicht einfriert.
import { pipeline, env } from 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2/dist/transformers.min.js';
env.allowLocalModels = false;
let asr, loaded;
self.onmessage = async ({ data: { audio, model, language } }) => {
  try {
    if (!asr || loaded !== model) {
      const files = {};
      asr = await pipeline('automatic-speech-recognition', model, {
        dtype: 'q8',
        progress_callback: p => {
          if (p.status === 'progress' && p.total) { files[p.file] = [p.loaded, p.total];
            const v = Object.values(files); const l = v.reduce((a, x) => a + x[0], 0), t = v.reduce((a, x) => a + x[1], 0);
            self.postMessage({ type: 'progress', phase: 'download', ratio: l / t, text: `Modell wird geladen … ${(l / 1e6).toFixed(0)} / ${(t / 1e6).toFixed(0)} MB` }); }
        },
      });
      loaded = model;
    }
    self.postMessage({ type: 'progress', phase: 'run', text: `Transkribiere ${Math.round(audio.length / 16000)} s Audio … (dauert auf dem Handy etwa 0,5–3 × Aufnahmelänge)` });
    const out = await asr(audio, { language, task: 'transcribe', chunk_length_s: 30, stride_length_s: 5, return_timestamps: true });
    const segments = (out.chunks ?? [{ timestamp: [0, audio.length / 16000], text: out.text }])
      .map(c => ({ start: c.timestamp[0] ?? 0, end: c.timestamp[1] ?? c.timestamp[0], text: c.text.trim() }))
      .filter(s => s.text);
    self.postMessage({ type: 'done', segments });
  } catch (e) { const m = e.message || String(e);
    self.postMessage({ type: 'error', message: /fetch|network/i.test(m) ? 'Modell konnte nicht von huggingface.co geladen werden (' + m + '). Verbindung prüfen und erneut versuchen.' : m }); }
};
