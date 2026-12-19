# Filament Mixer

Pagina web statica (HTML + CSS + JavaScript puro, nessuna dipendenza né build) che calcola la miscela di filamenti più vicina a un colore desiderato, per stampanti che miscelano fino a N filamenti.

## Uso
Apri `index.html` nel browser (funziona anche da `file://`).

- **Preset filamenti**: crea, duplica, rinomina, elimina. Il preset `CMYKW` è predefinito, si può modificare o eliminare e ricreare con "Ripristina CMYKW".
- **Filamenti**: colore (selettore o HEX), nome, ordine (= slot), spunta per escluderli dal calcolo.
- **Colore desiderato**: HEX, RGB, HSL, HSV, CMYK, Lab, selettore colore o contagocce (Chrome/Edge).
- **Risultati**: una proposta per ogni combinazione di filamenti, ordinate per ΔE (CIEDE2000).
- **Mixer manuale**: per verificare o ritoccare una miscela.

La configurazione è salvata nel `localStorage` del browser; usa "Esporta/Importa config" per spostarla tra dispositivi.

### Impostazioni
| Impostazione | Predefinito | Significato |
|---|---|---|
| Slot filamento disponibili | 7 | filamenti caricabili nella stampante |
| Filamenti max per miscela | 3 | filamenti combinati in un colore |
| Granularità proporzioni | 1% | passo delle percentuali |
| Quota minima per filamento | 0% | scarta miscele con quote troppo piccole |
| Modello di miscelazione | Sottrattivo | vedi sotto |

### Modelli di miscelazione
- **Sottrattivo**: media geometrica delle riflettanze in RGB lineare (filtri colorati). Predefinito.
- **Kubelka-Munk**: modello per pigmenti, applicato per canale RGB.
- **Ottico**: media lineare della luce (dithering o strati alternati).

Sono approssimazioni: stampa un campione e, se serve, sostituisci i codici HEX dei filamenti con quelli misurati sul pezzo stampato.

## Deploy su AWS Amplify
Carica la cartella così com'è (manual deploy con zip di `index.html`, `css/`, `js/`, oppure collega il repository senza comando di build: la cartella da pubblicare è la radice del repository).
