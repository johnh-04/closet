# Il mio armadio

Armadio virtuale: fotografi i tuoi capi, li ritrovi su asta, ripiani e cassetti, componi gli outfit a mano o con uno stylist.

- **Riconoscimento dalle foto** di categoria, marca, taglia, materiali e colore (API di Anthropic).
- **Outfit** creati a mano, completati in automatico o proposti dallo stylist per occasione, stile e temperatura.
- **Nessun server**: capi e foto restano nel browser (IndexedDB). Backup ed esportazione in Impostazioni.

## Uso

Sito statico, senza build: `python3 -m http.server` e apri `http://localhost:8000`.

Per le funzioni AI inserisci la tua chiave API di Anthropic in **Impostazioni**. Viene salvata solo nel tuo browser e inviata solo ad `api.anthropic.com`. Non metterla mai nel codice o nel repository. Senza chiave l'app funziona con compilazione manuale e abbinamento automatico.

## File

- `index.html`: interfaccia e logica
- `standalone.js`: archivio locale, chiamate all'API, backup
