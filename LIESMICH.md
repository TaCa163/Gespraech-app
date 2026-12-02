# Gesprächsprotokoll – Web-App

Aufnehmen → auf dem Gerät transkribieren → korrigieren → als .txt exportieren.
Audio und Text bleiben im Browser des Handys (IndexedDB). Es gibt keinen Server und keine Cloud.

## Installieren
Die App braucht **HTTPS**, sonst gibt der Browser das Mikrofon nicht frei.
1. Den Ordner bei einem statischen Hoster hochladen, z. B. GitHub Pages oder Netlify Drop (Ordner per Drag & Drop).
2. Die URL auf dem Handy öffnen und über „Zum Home-Bildschirm“ wie eine App ablegen.
3. Die erste Transkription im WLAN starten. Dabei werden das Whisper-Modell (80 bzw. 250 MB) von huggingface.co
   und die Bibliothek von cdn.jsdelivr.net geladen. Danach liegt beides im Zwischenspeicher des Browsers.

## Grenzen
- Keine Unterscheidung der Sprecher:innen. Bei Gruppen entsteht ein Fließtext mit Zeitstempeln.
- Whisper kann bei Stille oder Störgeräuschen Text „halluzinieren“. Das Transkript immer gegenhören.
- Auf dem Handy dauert die Transkription etwa die 0,5- bis 3-fache Aufnahmelänge. Die App dafür im Vordergrund lassen.
- iOS kann Website-Daten löschen, wenn die App wochenlang nicht genutzt wird. Wichtiges deshalb exportieren.
- Die Einwilligungsabfrage ist nur eine Gedächtnisstütze und ersetzt keine schriftliche Einwilligung.

## Aufbau
`app.js` Oberfläche · `db.js` lokaler Speicher · `transcriber.js` austauschbare Engines (`local` fertig, `cloud` als Platzhalter) · `worker.js` Whisper per transformers.js 4.3.2
