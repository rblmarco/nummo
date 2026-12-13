# Usare nummo con il tuo Google Sheet

Questa guida è per chi vuole usare nummo per le **proprie** spese. L'app è la stessa per tutti, ma i dati no: ognuno ha un suo Google Sheet e un suo piccolo "ponte" (Bilanci API) che collega l'app al foglio. Nessuno vede i dati degli altri.

Ti servono un account Google e una ventina di minuti al computer. Non serve saper programmare: si tratta di copiare e incollare.

```
App nummo (telefono)  →  il tuo Bilanci API (Apps Script)  →  il tuo Google Sheet
```

## 1. Crea il foglio

1. Vai su [sheets.new](https://sheets.new) e dai un nome al foglio, per esempio `Le mie spese`.
2. Guarda l'indirizzo nella barra del browser:
   `https://docs.google.com/spreadsheets/d/`**`1AbC...xyz`**`/edit`
   La parte tra `/d/` e `/edit` è l'**ID del foglio**. Copiala in una nota: ti serve tra poco.

## 2. Crea il ponte (Bilanci API)

1. Vai su [script.google.com](https://script.google.com) → **Nuovo progetto**. In alto, al posto di "Progetto senza titolo", scrivi `Bilanci API`.
2. Apri [backend/Code.gs](backend/Code.gs) in questo repository e copia **tutto** il testo (pulsante "Copy raw file" in alto a destra).
3. Torna su Apps Script: nel file `Codice.gs` cancella quello che c'è, incolla e premi l'icona del dischetto per salvare.

### Genera la tua chiave segreta

4. Nel menu a tendina in alto, accanto a **Esegui**, scegli `generaChiave` e premi **Esegui**.
5. Google chiede l'autorizzazione: **Rivedi autorizzazioni** → scegli il tuo account.
   Se compare "Google non ha verificato questa app", è normale: lo script l'hai creato tu. Premi **Avanzate** → **Vai a Bilanci API (non sicura)** → **Consenti**.
6. In basso si apre il **Registro di esecuzione** con una lunga sequenza di lettere e numeri: è la tua **chiave segreta**. Copiala nella nota.

### Inserisci ID e chiave

7. Nella barra a sinistra apri **Impostazioni progetto** (l'ingranaggio) e scendi fino a **Proprietà script** → **Aggiungi proprietà script**. Aggiungi queste tre:

   | Proprietà | Valore |
   | --- | --- |
   | `SHEET_ID` | l'ID del foglio (punto 1) |
   | `SHEET_NAME` | `Dati nummo` |
   | `API_KEY` | la chiave segreta (punto 6) |

   Premi **Salva proprietà script**.

### Prepara il foglio

8. Torna all'editor (icona `< >` a sinistra), scegli `setupFogli` nel menu a tendina e premi **Esegui**.
9. Apri il tuo Google Sheet: ci sono quattro schede nuove, **Categorie**, **Conti**, **Tag** e **Dati nummo (prova)**.
10. Rinomina la scheda **Dati nummo (prova)** in **`Dati nummo`** (doppio clic sul nome della scheda). Deve essere identico al valore di `SHEET_NAME`, altrimenti l'app dà "Non trovo il foglio".

### Pubblica il ponte

11. Su Apps Script, in alto a destra: **Esegui il deployment** → **Nuovo deployment**.
12. Clic sull'ingranaggio accanto a "Seleziona tipo" → **App web**, poi:
    - Esegui come: **me**;
    - Chi ha accesso: **Chiunque**.
13. Premi **Esegui il deployment** e copia l'**URL dell'app web**, quello che finisce con `/exec`.

"Chiunque" significa solo che l'app può raggiungere il ponte: senza la tua chiave segreta il ponte non risponde.

**Prova:** apri nel browser questo indirizzo, sostituendo URL e chiave:

```
<URL che finisce con /exec>?action=ping&key=<CHIAVE>
```

Deve comparire una riga con `"ok":true` e `"foglio":"Dati nummo"`.

## 3. Personalizza categorie, conti e tag

Il foglio parte con un set di categorie già pronto (Cibo, Casa, Auto e moto…). Puoi adattarlo direttamente dalle schede del foglio. L'app legge le modifiche quando la riapri.

- **Categorie**: una riga per ogni sottocategoria.
  - Per nascondere una categoria o sottocategoria che non usi, metti `NO` nella colonna **Attiva**. Evita di cancellare le righe.
  - Puoi rinominare, aggiungere righe e cambiare l'ordine (colonna **Ordine** = posizione nella schermata Inserisci).
  - **Icona** è il nome di un'icona di [Material Symbols](https://fonts.google.com/icons) (per esempio `pets`), **Colore** un codice come `#7FD3F2`.
  - Categorie che probabilmente non ti servono: **Immobili** tra le uscite e **Affitto** tra le entrate (sono per chi ha una casa in affitto).
- **Conti**: all'inizio c'è solo `Liquidità`. Se vuoi usare la funzione **Sposta** (per esempio verso un conto risparmi o investimenti), aggiungi almeno un altro conto con Attivo = `SÌ`. Per i conti di investimento metti Tipo = `Investimento`.
- **Tag**: i tag sono parole con `#` che puoi aggiungere alle spese. C'è già `#straordinaria`. Aggiungine altri, uno per riga, con Attivo = `SÌ`.

## 4. Installa l'app sul telefono

1. Sul telefono apri **https://rblmarco.github.io/nummo/**.
2. Si apre da solo il pannello **Collegamento**:
   - **Indirizzo di Bilanci API**: l'URL che finisce con `/exec`;
   - **Chiave segreta**: la tua chiave;
   - **Indirizzo della dashboard**: lascialo vuoto.
3. Premi **Prova** (deve comparire "Collegato") e poi **Salva**.
4. Aggiungi l'app alla schermata Home:
   - **Android (Chrome)**: menu ⋮ → **Installa app** oppure **Aggiungi a schermata Home**;
   - **iPhone (Safari)**: pulsante Condividi → **Aggiungi alla schermata Home**.

URL e chiave restano salvati solo su quel telefono. Su un altro dispositivo, o se cancelli i dati del browser, vanno inseriti di nuovo: tienili da parte.

## Aggiornamenti

- **L'app** si aggiorna da sola: basta chiuderla e riaprirla. La versione in uso è in Impostazioni → Versione app.
- **Il ponte** non si aggiorna da solo. Se ti dicono che `backend/Code.gs` è cambiato:
  1. ricopia il file in `Codice.gs` su Apps Script e salva;
  2. **Esegui il deployment** → **Gestisci deployment** → matita → Versione: **Nuova versione** → **Esegui il deployment**.

  L'URL non cambia, quindi sul telefono non devi toccare niente.

## Se qualcosa non va

| Messaggio | Cosa fare |
| --- | --- |
| Chiave non valida | La chiave nell'app è diversa da `API_KEY`: ricopiala senza spazi. |
| Non trovo il foglio "…" | Il nome della scheda e `SHEET_NAME` non coincidono (punto 10). |
| SHEET_ID non impostato | Manca la proprietà `SHEET_ID`, oppure c'è un errore nel nome. |
| L'app non si collega | Controlla che l'URL finisca con `/exec` e che il deployment abbia accesso **Chiunque**. |

## Cose da non fare

- **Non dare a nessuno il tuo URL `/exec` insieme alla chiave**: con entrambi si leggono e si scrivono i tuoi movimenti.
- **Non usare l'URL e la chiave di un altro**: scriveresti nel suo foglio.
