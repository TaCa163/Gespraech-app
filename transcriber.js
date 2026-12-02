// Austauschbare Transkriptions-Schnittstelle.
// Jede Engine: transcribe(Float32Array 16 kHz mono, opts, onProgress) -> [{start, end, text}]
let worker, pending;
function local(audio, { model, language }, onProgress) {
  worker ??= new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
  return new Promise((resolve, reject) => {
    pending = { resolve, reject };
    worker.onmessage = ({ data }) => {
      if (data.type === 'progress') onProgress?.(data);
      else if (data.type === 'done') pending.resolve(data.segments);
      else if (data.type === 'error') pending.reject(new Error(data.message));
    };
    // z. B. offline oder CDN nicht erreichbar: Worker-Skript lädt nicht
    worker.onerror = e => { e.preventDefault?.(); worker.terminate(); worker = null;
      pending.reject(new Error('Transkriptions-Bibliothek konnte nicht geladen werden. Beim ersten Mal ist eine Internetverbindung nötig.')); };
    worker.postMessage({ audio, model, language }, [audio.buffer]);
  });
}
async function cloud() {
  // Platzhalter: hier später einen Speech-to-Text-Dienst (mit AVV, EU-Server) anbinden.
  throw new Error('Cloud-Transkription ist noch nicht eingerichtet.');
}
export const engines = { local, cloud };

// Beliebiges Audioformat (webm/mp4/ogg) -> 16 kHz Mono Float32Array, wie Whisper es braucht.
export async function decodeTo16k(blob) {
  const buf = await blob.arrayBuffer();
  const ctx = new (window.AudioContext || window.webkitAudioContext)();
  const decoded = await ctx.decodeAudioData(buf);
  ctx.close();
  const len = Math.ceil(decoded.duration * 16000);
  const off = new OfflineAudioContext(1, len, 16000);
  const src = off.createBufferSource(); src.buffer = decoded; src.connect(off.destination); src.start();
  const out = await off.startRendering();
  return out.getChannelData(0);
}
