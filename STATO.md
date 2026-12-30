# Stato del progetto nummo

Ultimo aggiornamento: 30/12/2026

**Fase attuale**: app principale completa e provata sul telefono con il vero Bilanci API (Movimenti, installazione, uso offline, aggiornamento). Passaggio da 1Money concluso (12/12/2026).

## Da dove riprendere

1. **Su un altro PC**: `git pull` (o clona il repo). Indirizzo e chiave di Bilanci API non sono nel repo: tienili a portata (URL `/exec` del deployment e `API_KEY` dalle proprietà dello script).
2. **App pubblicata** su GitHub Pages e collegata a Bilanci API (foglio `Dati nummo`, che legge anche la dashboard). Su un nuovo dispositivo: aprire l'app e compilare il pannello Collegamento.
3. **Modificare `pages.yml`** richiede un token GitHub con il permesso Workflows (fine-grained) o `workflow` (classic).
4. **Prova in parallelo chiusa** (12/12/2026): il foglio di riferimento è `Dati nummo`.
5. **Cambio**: di fatto già avvenuto l'11/12/2026 (la dashboard legge il foglio di nummo, che ha tutto lo storico). Il 12/12/2026 il foglio è stato rinominato da `Dati nummo (prova)` a `Dati nummo` (proprietà `SHEET_NAME` di Bilanci API e `FOGLIO_DATI` della dashboard). `Dati 1Money` resta come archivio.

## Fatto

- [x] Specifica funzionale (`docs/overview_funzionale.md`)
- [x] Design v3 "vetro" approvato, con mockup (`docs/design_v3.md`, `docs/design/`)
- [x] Schema categorie e tag (`docs/categorie.md`)
- [x] Repo creato, `CLAUDE.md` e documentazione resi anonimi
- [x] Decisioni sui conti: un solo conto di spesa (Liquidità), niente trasferimenti tra conti
- [x] Letto il codice della dashboard: formato delle righe, colonne lette, trattamento dei trasferimenti

## Da fare

### 1. Preparazione
- [x] Attivare GitHub Pages (Settings → Pages → Source: **GitHub Actions**; il workflow `.github/workflows/pages.yml` pubblica `frontend/` a ogni push su `main`)

### 2. Backend – Bilanci API (`backend/`)
- [x] `Code.gs`: `doGet` (ping, bootstrap, mese), `doPost` (add / update / delete con ID), chiave, lock
- [x] `setupFogli()`: crea i fogli Categorie, Conti, Tag e il foglio di prova
- [x] `assegnaID()`: ID alle righe storiche (da usare il giorno del cambio)
- [x] Installazione: progetto Apps Script, proprietà, `setupFogli()`, tag e conti a mano, deployment
- [x] Dashboard: in `getDati()` saltare le righe con data successiva a oggi (fatto e pubblicato l'11/12/2026, quando la dashboard è passata a leggere `Dati nummo (prova)`)
- [x] Proprietà `SHEET_NAME` per scegliere il foglio di destinazione (prova o definitivo)
- [x] Pubblicazione del progetto Apps Script e prova delle chiamate

### 3. Frontend – web app (`frontend/`)
- [x] Impostazioni: indirizzo e chiave, test del collegamento (provato solo con un Bilanci API finto)
- [x] Lettura dati: categorie, conti, tag, movimenti recenti, copia in IndexedDB (provato solo con un Bilanci API finto)
- [x] Prova di Impostazioni e bootstrap con il vero Bilanci API (19 categorie, 69 sottocategorie, 4 conti, 5 tag)
- [x] Inserisci: anello del mese e categorie in cornice, mesi precedenti, Spesa / Entrata (provato solo con un Bilanci API finto)
- [x] Pannello Nuova spesa: selettori sottocategoria e conto, importo, nota, tag, tastierino con operazioni, data anche futura (provato solo con un Bilanci API finto)
- [x] Salvataggio locale e coda offline (IndexedDB), invio in background, contatore "In attesa" (provato solo con un Bilanci API finto)
- [x] Prova di Inserisci e del salvataggio sul telefono con il vero Bilanci API
- [x] Movimenti: lista per giorno, In programma, avviso in attesa con Invia ora, modifica (anche della categoria), duplica, elimina, ricerca e filtri mese / categoria / conto (provato solo con un Bilanci API finto)
- [x] Coda offline anche per `update` e `delete`: una sola voce per ID; un movimento mai inviato modificato resta un `add`, eliminato sparisce dalla coda (provato solo con un Bilanci API finto)
- [x] Prova di Movimenti sul telefono con il vero Bilanci API
- [x] Periodo come in 1Money, uno solo per Inserisci e Movimenti: intervallo, tutto il periodo, giorno, settimana, oggi, anno, mese; frecce, memoria dell'ultimo periodo, lettura `periodo` in Bilanci API (provato solo con un Bilanci API finto)
- [x] Aggiornare Bilanci API (nuova versione del deployment) e provare i periodi sul telefono
- [x] PWA: manifest e icone (anello sfumato con la n, sorgente `frontend/icons/icona.svg`)
- [x] PWA: service worker `frontend/sw.js` (uso offline, aggiornamento alla riapertura) e versione dell'app in Impostazioni (provato in Chrome headless su localhost)
- [x] Prova sul telefono: installazione con "Aggiungi a schermata Home", apertura in modalità aereo, aggiornamento dopo un push

### 4. Messa in uso
- [x] `assegnaID()` sul foglio di prova (lo storico è già copiato lì): così in Movimenti si possono modificare anche le spese vecchie
- [x] Movimenti: filtro per sottocategoria, oltre a quello per categoria (fatto anche nella dashboard) (provato solo con un Bilanci API finto)
- [x] Prova sul telefono del filtro per sottocategoria
- [x] Prova in parallelo a 1Money: chiusa il 12/12/2026. Il foglio di riferimento è `Dati nummo`; se l'utente aggiorna ancora 1Money lo fa per conto suo
- [x] Cambio: la dashboard legge il foglio di nummo dall'11/12/2026; il 12/12/2026 il foglio è rinominato `Dati nummo`. Non serve un ultimo import da 1Money
- [x] Rinomina del foglio (12/12/2026): scheda `Dati nummo`, `SHEET_NAME` = `Dati nummo` in Bilanci API, dashboard con `FOGLIO_DATI` = `Dati nummo`. Provato dall'utente: nummo funziona
- [ ] **Tag `#solobeni`** (da valutare più avanti): in `Dati 1Money` arriveranno righe dei veicoli dal 2011 al 2019 con `#solobeni`, aggiunte solo per la tab Beni della dashboard. Nella dashboard sono escluse da tutte le altre tab e dal saldo di Movimenti. nummo oggi non le distingue: decidere se escluderle da anello e totali (e come mostrarle in Movimenti)

### 5. Dopo l'app principale
- [x] **Sposta, fase 1** (fatta il 12/12/2026, vedi registro): terza voce Spesa / Entrata / Sposta per spostare soldi tra Liquidità e i conti di investimento, nei due sensi. Scrive una riga come 1Money: TIPOLOGIA `Trasferimento`, DAL CONTO, AL CONTO, importo, data, nota; niente categoria. La dashboard ignora i trasferimenti, quindi il risparmio non cambia. Serve: pannello semplificato (da conto, a conto, importo, data, nota) con anteprima prima del codice; Bilanci API che scrive e legge anche `Trasferimento`; spostamenti visibili in Movimenti

- [x] **Sposta, fase 2** (12/12/2026, vedi registro): storico dei trasferimenti di 1Money rimappato nel foglio sui conti del foglio Conti; Bilanci API legge tutti i trasferimenti. Import su `Dati nummo` e Nuova versione del deployment fatti dall'utente il 12/12/2026: funziona
- [x] **Sposta**: Bilanci API aggiornato dall'utente con il nuovo `backend/Code.gs` (Nuova versione del deployment, 12/12/2026)
- [x] **Sposta**: provato dall'utente sul telefono il 12/12/2026, funziona tutto

### 6. Migliorie richieste il 12/12/2026
- [x] **Movimenti, filtro categorie**: nella tendina "Tutte le categorie" aggiungere le voci **"Tutte le spese"** e **"Tutte le entrate"**. Le categorie sotto restano come oggi (scelta dell'utente)
- [x] **Movimenti, ordine nello stesso giorno**: la spesa inserita per ultima va in cima al giorno. Causa: dopo l'invio l'app metteva il movimento confermato (e quelli in coda) in fondo alla copia locale, finché la sincronizzazione successiva non ricaricava l'ordine del foglio. Ora si usa sempre l'ordine del foglio (righe nuove in cima): movimenti nuovi in testa, modifiche al loro posto. Niente modifiche a Bilanci API
- [x] **Icona nella barra delle schede e delle applicazioni del computer** (fatto il 12/12/2026 per la dashboard, variante B "disco tondo" scelta dall'utente su un'anteprima: `bilanci-512.png`, `bilanci-192.png`, `bilanci-favicon-32.png` ritagliati a cerchio con sfondo trasparente; `bilanci-apple-touch-icon.png` resta quadrata perché iOS riempie di nero la trasparenza. Icone di nummo lasciate com'erano: per l'utente nummo è a posto): oggi si vede un quadrato scuro attorno all'anello, perché `favicon-32.png`, `icon-192.png` e `icon-512.png` hanno lo sfondo pieno (`#0D0F13` con le sfumature, vedi `icons/icona.svg`). L'utente vuole solo l'icona tonda colorata, senza quadrato, come quella di FatSecret: favicon e icone `any` con sfondo trasparente; l'icona `maskable` per Android resta con lo sfondo pieno. Lo screenshot dell'utente mostra "Bilanci": le icone `bilanci-*.png` della dashboard hanno lo stesso sfondo, quindi da sistemare anche quelle (verificare con l'utente). Anteprima prima del codice

### 7. Scelta della sottocategoria (richiesta il 22/12/2026)
- [x] Sottocategorie e categorie a bolle al posto dei selettori a scorrimento, senza preselezione (provato solo con un Bilanci API finto)
- [x] Prova di qualche giorno sul telefono: l'utente tiene le bolle (30/12/2026)

## Punti aperti

- **`#solobeni`**: come trattare in nummo le righe con questo tag (vedi Da fare, punto 4). Rimandato dall'utente.

## Decisioni prese

| Data | Decisione |
| --- | --- |
| 21/11/2026 | Web app su GitHub Pages + backend Apps Script separato dalla dashboard |
| 22/11/2026 | Design v3 "vetro" scuro e piatto; pannello unico Nuova spesa con selettori a scorrimento |
| 22/11/2026 | Spese con data futura: diventano effettive da sole il giorno indicato |
| 23/11/2026 | Nome: nummo; repo pubblico, tutti i dati di esempio anonimi |
| 24/11/2026 | Frontend nella cartella `frontend/`, pubblicato su GitHub Pages con un workflow di GitHub Actions (senza build) |
| 24/11/2026 | Durante la prova in parallelo nummo scrive in "Dati nummo (prova)", per evitare doppioni con l'import di 1Money |
| 24/11/2026 | Niente trasferimenti tra conti; un solo conto di spesa, sempre preselezionato; selettore del conto nascosto se c'è un solo conto |
| 25/11/2026 | Inserisci: in modalità Entrata le categorie di entrata occupano la cornice dall'alto e l'anello mostra le entrate; titolo, pulsante e suggerimento diventano "Entrate" / "Salva entrata". Categorie oltre la 14ª in righe da 5 sotto la cornice |
| 25/11/2026 | Capsula di sincronizzazione: Sincronizzato, N in attesa (ambra), Offline, Non collegato, Invio…; un tocco invia la coda e aggiorna dal foglio |
| 25/11/2026 | Mesi: freccia avanti fino al mese in corso; date future escluse da anello e importi; i mesi fuori dal bootstrap (circa 3 mesi) si scaricano con l'azione `mese` e servono la rete |
| 25/11/2026 | Data proposta nel pannello: oggi nel mese in corso, l'ultimo giorno del mese quando si guarda un mese passato; data futura evidenziata in accento |
| 25/11/2026 | Sottocategoria sempre obbligatoria (si propone la prima); tag salvati in coda alla nota, nell'ordine del foglio Tag |
| 25/11/2026 | Tastierino: massimo 2 decimali, risultato del calcolo mostrato sotto l'importo; importo zero o negativo non si salva. Selettori: trascinamento (una voce ogni circa 80 px) o tocco sulle voci laterali; con 2 voci si vede solo quella a destra |
| 25/11/2026 | Confermati: pannello Collegamento dal basso (indirizzo, chiave, dashboard); errori in ambra per ora; "Conto preselezionato" in sola lettura dal foglio Conti |
| 25/11/2026 | Il conto di spesa si chiama definitivamente "Liquidità" |
| 25/11/2026 | Movimenti: titolo = nota senza tag (tag come etichette), altrimenti sottocategoria o categoria; conto nascosto se è l'unico conto di spesa; In programma (tutte le date future) solo sul mese in corso |
| 25/11/2026 | Movimenti: tocco = modifica nello stesso pannello con in più il selettore Categoria ("Salva modifiche"); Duplica apre il pannello compilato con la data di oggi; Elimina chiede un secondo tocco su "Conferma" |
| 25/11/2026 | Categorie, sottocategorie e conti non più attivi: righe in grigio in Movimenti, restano scelti in modifica finché non li cambi, contano nei totali di Inserisci con un segmento grigio; movimenti vecchi senza sottocategoria mostrano "Nessuna". Filtri: ultimi 24 mesi, tutte le categorie, conti di spesa più quelli del mese; la ricerca vale sul mese scelto. Righe senza ID (storiche, prima di `assegnaID()`) visibili ma non modificabili |
| 25/11/2026 | La pagina non scorre mai: ogni schermata ha una parte fissa (Inserisci: titolo, mese, Spesa / Entrata; Movimenti: titolo, ricerca, filtri; Impostazioni: titolo) e sotto un'area che scorre solo se il contenuto non ci sta |
| 25/11/2026 | La parte in alto di ogni schermata (`.testata`) galleggia come la barra in basso: vetro sfocato che sfuma verso il basso, il contenuto le scorre sotto invece di essere tagliato di netto; copre anche la barra di stato |
| 25/11/2026 | Periodo come in 1Money al posto del solo mese: un solo periodo per Inserisci (etichetta tra le frecce) e Movimenti (primo filtro), stesso pannello con 7 voci; alla riapertura resta l'ultimo scelto ("Oggi" è sempre il giorno corrente). Settimana da lunedì a domenica; frecce per mese, anno, settimana e giorno, spente per intervallo e tutto il periodo, avanti fino al periodo che contiene oggi. Dal pannello mese, anno e settimana partono da quelli in corso |
| 25/11/2026 | Periodi più vecchi di circa 3 mesi: si scaricano con `mese` o `periodo` e restano sul dispositivo (tranne "Tutto il periodo"); Movimenti mostra 300 righe alla volta con "Mostra altri movimenti"; In programma compare quando il periodo arriva fino a oggi; nuova spesa con data = oggi se il periodo lo contiene, altrimenti il suo ultimo giorno |
| 25/11/2026 | Tasto Indietro di Android: chiude prima il pannello aperto (Nuova spesa, modifica, Periodo, Intervallo, filtri, Collegamento) e solo dopo cambia schermata. Un tocco al centro dell'anello passa da Spesa a Entrata e viceversa |
| 25/11/2026 | Inserisci: griglia a 4 colonne al posto della cornice 5×4 (4 categorie, 1 + anello + 1, 1 + anello + 1, 4, 2 al centro), anello più piccolo (~196 px) e totale a 21 px, icone a 44 px, stessi caratteri per nomi e importi: le scritte non si toccano più. Scelta la variante A tra sette provate (anche carta centrale, semicerchio, riepilogo in alto, categorie in cerchio, carte con barra, mini anelli) |
| 25/11/2026 | Quando il Mac non è collegato, Claude fa commit e push direttamente su `main` di GitHub; poi sul Mac basta un Pull con Fork |
| 26/11/2026 | Service worker: per i file dell'app prima la rete (convalida della cache, copia salvata se la rete manca o non risponde entro 4 s), per i font di Google prima la copia salvata; Bilanci API non passa dal service worker. Riga "Versione app" in Impostazioni per verificare l'aggiornamento |
| 26/11/2026 | Con il Mac collegato commit e push li fa l'utente con Fork; senza Mac Claude fa commit e push direttamente su `main` |
| 25/11/2026 | Investimenti: si registreranno in nummo come trasferimenti (voce "Sposta"), come in 1Money; sostituisce "niente trasferimenti tra conti" del 24/11. Si fa dopo la fine dell'app principale |
| 30/11/2026 | Movimenti: filtro Sottocategoria come chip a parte, visibile solo dopo aver scelto una categoria e azzerato al cambio di categoria; propone le sottocategorie attive, "Nessuna" (movimenti senza sottocategoria) e quelle non più attive presenti nel periodo. Approvato dall'utente con un'anteprima interattiva |
| 12/12/2026 | Foglio dei movimenti rinominato `Dati nummo` (era `Dati nummo (prova)`): è il foglio definitivo, letto da nummo e dalla dashboard; `Dati 1Money` resta come archivio |
| 12/12/2026 | Sposta: conti del foglio Conti (Liquidità → Investimento breve termine, Investimento lungo termine, Previdenza fondi aperti); il PAC si registra come una cifra unica verso il lungo termine; in Inserisci i conti con quanto spostato nel periodo (netto) e l'anello "Spostati da Liquidità", senza Liquidità (niente saldo di partenza; il disinvestimento resta un'entrata con guadagno o perdita); in Movimenti icona blu, senza segno, fuori dai totali; filtro "Tutti gli spostamenti" più il gruppo Spostamenti per conto. Storico di 1Money in una fase 2 |
| 12/12/2026 | Sposta, fase 2: abbinamento dei conti di 1Money. Directa SWDA/EIMI/EGOV, oro e argento → Investimento lungo termine; Directa XEON → Investimento breve termine; Allianz Insieme (fondo aperto) → Previdenza fondi aperti; tutti da Liquidità. Giroconti tra conti di liquidità (conti deposito ING e Revolut, ricariche Revolut, rientro dal conto deposito) tolti: non si tracciano. PAC del mese e PIC lungo termine in una riga unica (ID della prima riga del gruppo). Bilanci API legge tutti i trasferimenti, non solo `FONTE` = `app` |
| 22/12/2026 | In prova: sottocategoria scelta da bolle in stile Apple Watch (variante A tra tre), neutre con la sola scelta colorata e più grande; mai preselezionata, senza scelta non si salva. Sostituisce i selettori a scorrimento di sottocategoria e categoria e "si propone la prima" del 25/11 |
| 23/12/2026 | Tag in Nuova spesa e modifica: righe equilibrate a tutta larghezza sempre sul minor numero di righe possibile, stringendo i margini interni dei tag prima di aggiungerne una (due righe con i tag di oggi), nell'ordine del foglio; tag scelto con il colore della categoria al posto di tinta accento e spunta. Scartata la versione a tre righe con tag più larghi |
| 30/12/2026 | Bolle per sottocategoria e categoria confermate dopo la prova: restano come sono, neutre con la sola scelta colorata |

## Registro

- **30/12/2026** – Bolle confermate dall'utente dopo la prova sul telefono: restano come sono, anche quelle delle categorie (grigie). Solo documentazione, nessuna modifica al codice.
- **23/12/2026** – Tag sempre sul minor numero di righe: il conto si fa alla misura minima dei tag (`.misura`), così i 10 tag di oggi stanno in due righe; corretta la misura, che riusava le larghezze precedenti. `VERSIONE_APP` 23/12/2026 · 2. Provato in Chrome headless con un Bilanci API finto a 412, 384 (larghezza del telefono dell'utente), 375 e 360 px e con 14 tag (tre righe); da provare sul telefono.
- **23/12/2026** – Tag distribuiti in righe equilibrate (`distribuisciTag()`, `.tag-riga`) e tag scelto con il colore della categoria (`--tag-fondo`, `--tag-bordo` impostati in `renderTestaCat()`); `VERSIONE_APP` 23/12/2026 · 1. Nessuna modifica a Bilanci API. Provato in Chrome headless con un Bilanci API finto a 412, 384 e 360 px, compreso il cambio di categoria; da provare sul telefono.
- **22/12/2026** – Bolle senza animazione: dopo la prima prova sul telefono l'utente l'ha trovata macchinosa e lenta. Tolte le transizioni e lo scossone quando manca la sottocategoria (resta il messaggio); `VERSIONE_APP` 22/12/2026 · 2. Provato in Chrome headless con un Bilanci API finto.
- **22/12/2026** – Nuova spesa, modifica e duplica: bolle per sottocategoria e categoria (`posizioniBolle()`, `htmlBolle()`, `toccaBolla()`, `ICONE_SUB` in `frontend/app.js`), controllo della sottocategoria mancante in `azioneSalvaMovimento()`, stile `.pannello.mov`; `VERSIONE_APP` 22/12/2026 · 1. Nessuna modifica a Bilanci API. Provato in Chrome headless con un Bilanci API finto a 412×891 (barre di 24 e 48 px), 412×780 e 360×740: tutte le categorie senza scorrimento né bolle sovrapposte, salvataggio, modifica, movimenti senza sottocategoria o con voci non più attive, Entrate, Sposta. Non provato sul telefono.
- **13/12/2026** – Aggiunta `INSTALLA.md`: guida in italiano semplice per far usare nummo ad altri, ognuno con il proprio Google Sheet e il proprio Bilanci API (stesso indirizzo GitHub Pages, URL e chiave propri). Include la rinomina della scheda `Dati nummo (prova)` creata da `setupFogli`, la personalizzazione di Categorie, Conti e Tag e gli aggiornamenti del backend. Link in `README.md`. Nessuna modifica al codice.
- **12/12/2026** – Sposta, fase 2 provata dall'utente: CSV rimappato importato su `Dati nummo`, Bilanci API aggiornato (Nuova versione del deployment); in nummo si vedono gli spostamenti storici. Funziona.
- **12/12/2026** – Sposta, fase 2: i 70 trasferimenti dello storico di 1Money diventano 23 righe (20 verso Investimento lungo termine, 1 verso breve termine, 2 verso Previdenza fondi aperti); tolti 12 giroconti di liquidità, unite 35 righe di PAC e PIC. CSV rimappato consegnato all'utente, da importare su `Dati nummo` (svuotando prima il foglio). `backend/Code.gs`: tolto il filtro `FONTE` = `app` sui trasferimenti, aggiornato il commento su `SHEET_NAME`: **da incollare nel progetto Apps Script di Bilanci API con Nuova versione del deployment**. Non provato con il vero Bilanci API.
- **12/12/2026** – Sposta provato dall'utente sul telefono: funziona tutto. Chiusa la prova in parallelo a 1Money.
- **12/12/2026** – Tocco al centro dell'anello in giro sulle tre voci: Spesa → Entrata → Sposta → Spesa (prima da Entrata tornava a Spesa); `TIPO_DOPO` in `frontend/app.js`, `VERSIONE_APP` 12/12/2026 · 3. Provato in Chrome headless.
- **12/12/2026** – Rinomina fatta dall'utente: nummo dava "Non trovo il foglio \"Dati nummo (prova)\"" finché non è stata aggiornata la proprietà `SHEET_NAME` (vale subito, senza nuovo deployment); ora funziona.
- **12/12/2026** – Deciso di rinominare il foglio dei movimenti da `Dati nummo (prova)` a `Dati nummo`: il cambio da 1Money è già avvenuto (la dashboard legge il foglio di nummo). Bilanci API non cambia codice, basta la proprietà `SHEET_NAME`; la dashboard ha un nuovo `Code.gs` con `FOGLIO_DATI` = `Dati nummo`. Aggiornati `README-BE.md`, `README-FE.md`, `CLAUDE.md`.
- **12/12/2026** – Sposta, fase 1: terza voce dell'interruttore in Inserisci (`renderSposta()`), pannello Sposta con selettori Da / A (`apriSposta()`), righe e filtri in Movimenti (`htmlRigaSposta()`, `stato.filtri.contoA`), spostamenti fuori dai totali (`segnato()`, `totaleGruppo()`); `VERSIONE_APP` 12/12/2026 · 2. Bilanci API (`backend/Code.gs`) legge e scrive le righe `Trasferimento` (per ora legge solo quelle con `FONTE` = `app`): **da incollare nel progetto Apps Script con Nuova versione del deployment**. Aggiornati `docs/overview_funzionale.md` e `docs/design_v3.md`. Provato in Chrome headless a 412×892 con un Bilanci API finto: conti e anello con il netto del periodo, salvataggio (riga con `tipo` Trasferimento, `conto`, `contoA`), riga in Movimenti fuori dal totale del giorno, filtri, modifica. Non provato con il vero Bilanci API né sul telefono.
- **12/12/2026** – Icona della dashboard Bilanci senza quadrato scuro: disco tondo con anello e barre, sfondo trasparente (`frontend/icons/bilanci-512.png`, `bilanci-192.png`, `bilanci-favicon-32.png`, stessi nomi). La dashboard la prende da sola dall'indirizzo di GitHub Pages, senza modifiche a `Code.gs`.
- **12/12/2026** – Movimenti: voci "Tutte le spese" e "Tutte le entrate" nel filtro categorie (`stato.filtri.tipo`) e ultimo movimento inserito in cima al giorno (`applicaCoda()` e `confermaInLocale()` in `frontend/app.js`); `VERSIONE_APP` 12/12/2026 · 1; aggiornato `docs/overview_funzionale.md`. Provato in Chrome headless a 412×892 con un Bilanci API finto: nuova spesa in cima al giorno sia confermata sia in attesa (prima finiva in fondo), filtri spese / entrate / categoria corretti.
- **12/12/2026** – Aggiunte al Da fare (punto 6) tre migliorie chieste dall'utente: voci "Tutte le spese" e "Tutte le entrate" nel filtro categorie di Movimenti, ultima spesa inserita in cima al giorno, icona senza quadrato scuro nella barra delle schede del computer. Spuntato il filtro sulle date future nella dashboard (fatto l'11/12/2026).
- **01/12/2026** – Nella dashboard Bilanci nuovo tag `#solobeni` (pubblicato): le righe con il tag contano solo nella tab Beni, sono escluse dalle altre tab e in Movimenti si vedono con la scritta "solo beni", fuori dal saldo. L'utente aggiungerà a `Dati 1Money` 48 righe dei veicoli dal 2011 al 2019 con questo tag. Aggiunto a Da fare e Punti aperti come gestirlo in nummo, da decidere più avanti.
- **30/11/2026** – `assegnaID()` lanciato dall'utente su `Dati nummo (prova)`: le spese storiche ora si modificano in Movimenti. Il messaggio "N ID assegnati" non compare nel registro perché la funzione lo restituisce senza scriverlo con `Logger.log`. Il conto resta nascosto sulle spese con Liquidità (unico conto di spesa) e visibile su quelle vecchie di 1Money: confermato così.
- **30/11/2026** – Filtro per sottocategoria approvato con l'anteprima interattiva e provato dall'utente sul telefono: funziona. Pubblicato anche nella dashboard.
- **30/11/2026** – Filtro per sottocategoria in Movimenti (`apriFiltroSub()`, `stato.filtri.sub`) in `frontend/app.js`; `VERSIONE_APP` 30/11/2026 · 1; aggiornati `docs/overview_funzionale.md` e `docs/design_v3.md`. Provato in Chrome headless a 412×892 con un Bilanci API finto (sottocategoria attiva, Nessuna, non più attiva, cambio e azzeramento della categoria, filtro senza risultati). Lo stesso filtro è stato fatto nella tab Movimenti della dashboard.
- **29/11/2026** – Provati dall'utente sul telefono con il vero Bilanci API: Movimenti (modifica, duplica, elimina, anche offline) e PWA (installazione, apertura in modalità aereo, aggiornamento dopo un push). Funzionano. Iniziata la prova in parallelo a 1Money. Aggiunti a Messa in uso `assegnaID()` sul foglio di prova e il filtro per sottocategoria in Movimenti. Le cose da fare per la dashboard Bilanci stanno nel progetto Claude, non qui.
- **26/11/2026** – Icona della dashboard Bilanci, coerente con quella di nummo (anello con tre barre): `frontend/icons/bilanci-512.png`, `bilanci-192.png`, `bilanci-apple-touch-icon.png`, `bilanci-favicon-32.png`. Sta nel repo solo perché GitHub Pages la renda pubblica: la dashboard la usa con `setFaviconUrl` nel suo `doGet`. Non è usata dall'app nummo. Spiegazione in `README-FE.md` (sezione Icona della dashboard Bilanci) e richiamo in `CLAUDE.md`.
- **26/11/2026** – Service worker `frontend/sw.js` e registrazione in `frontend/app.js`, con `VERSIONE_APP` mostrata in Impostazioni; aggiornati `README-FE.md`, `CLAUDE.md`, `docs/overview_funzionale.md`. Provato in Chrome headless su un server locale: pagina controllata dal service worker, file in cache, dati da Bilanci API invariati, apertura offline (anche da zero) con dati e coda, coda inviata al ritorno della rete, versione nuova subito dopo una modifica sul server e disponibile anche offline, cambio di versione del service worker con pulizia della cache vecchia; più tutte le prove precedenti.
- **25/11/2026** – Layout A di Inserisci in `frontend/app.js` (`posizioneCornice`) e `frontend/app.css`; aggiornati `docs/overview_funzionale.md`, `docs/design_v3.md` e `CLAUDE.md`. Provato in Chrome headless simulando il Galaxy A54 con importi da un anno intero (niente scorrimento da 891 a 720 px), più tutte le prove precedenti (92 controlli). Commit fatto da Claude direttamente su GitHub, con il Mac non collegato.
- **25/11/2026** – Tasto Indietro: aprire un pannello aggiunge un passo alla cronologia (`history.pushState`), chiuderlo in qualunque modo lo toglie; un pannello che ne sostituisce un altro non aggiunge passi. Centro dell'anello cliccabile (`scambia-tipo`). Provato in Chrome headless (16 controlli, anche chiusura e apertura immediata), più tutte le prove precedenti.
- **25/11/2026** – Bilanci API aggiornato (mancava la Nuova versione del deployment): i periodi funzionano sul telefono. Allineati i documenti di specifica alle decisioni di oggi: `docs/overview_funzionale.md` (periodo, schermate senza scorrimento, Nuova spesa, Movimenti, Impostazioni, coda, Liquidità definitivo, Sposta dopo l'app principale, nessun punto aperto), `docs/design_v3.md` (area utile, testata, riga e pannello Periodo, capsula di sincronizzazione, righe scorrevoli, pannello compatto), `CLAUDE.md` (azioni di lettura, periodo, layout); stesse modifiche nelle copie del progetto Claude.
- **25/11/2026** – Periodi provati dall'utente: il pannello funziona, ma Anno risponde ancora "Aggiorna Bilanci API" (il deployment in uso non ha l'azione `periodo`). Corretto anche un difetto dell'app: un periodo non scaricato non veniva più richiesto fino alla riapertura; ora c'è il pulsante Riprova e si riprova a ogni cambio di periodo e a ogni sincronizzazione.
- **25/11/2026** – Periodo come in 1Money: `stato.periodo` salvato in `localStorage` (`nummo.periodo`), pannello Periodo, frecce, `movimentiDelPeriodo()` e `caricaPeriodo()` al posto di quelli per mese; Movimenti senza il filtro mese. Bilanci API: nuova azione `periodo` (`da`, `a`), descritta in `README-BE.md`. Provato in Chrome headless con un Bilanci API finto (25 controlli sui periodi, più tutte le prove precedenti) e la funzione `movimentiPeriodo_` con Node.
- **25/11/2026** – Testata galleggiante in tutte le schermate: `.testata` in posizione assoluta sopra `.scorre`, che occupa tutta la schermata e parte da sotto la testata grazie a `--testata-h` (misurata con un `ResizeObserver`). Provato in Chrome headless simulando il Galaxy A54, più le prove precedenti.
- **25/11/2026** – Corretto il pannello in modifica sul telefono: con tre selettori il contenuto non ci stava e il selettore Categoria veniva schiacciato sotto la Sottocategoria. Ora le parti del pannello non si schiacciano mai; se non c'entrano il pannello si compatta in due livelli (`compatto`, `compattissimo`) e solo come ultima risorsa scorre. Provato simulando il Galaxy A54 con uno e due conti, Chrome a 780 e 700 px.
- **25/11/2026** – Correzione del layout sul telefono: con l'app installata la pagina va da bordo a bordo e l'altezza dello schermo comprende barra di stato e barra di navigazione, quindi le misure basate sull'altezza dello schermo (`@media max-height`) mettevano la cornice troppo in basso. Ora Inserisci si adatta all'area utile (cornice che si stringe, container query sull'area che scorre), i bordi di sistema sono in `--sa-t` / `--sa-b`, il pannello si compatta da solo solo se non ci sta (`adattaPannello()`). Provato in Chrome headless simulando il Galaxy A54 (891 px con barre di 26 e 48 px, o 24 px con i gesti), Chrome a 780 px e 720 px: niente scorrimento e niente sotto la barra.
- **25/11/2026** – Struttura delle schermate: `html` e `body` non scorrono, ogni schermata è una colonna con parti `.fisso` e un'area `.scorre` che lascia libero lo spazio della barra in basso. Provato in Chrome headless a 892, 780 e 700 px: Inserisci non scorre fino a circa 720 px (sotto scorre solo la cornice), con più di 14 categorie scorre solo la cornice, in Movimenti ricerca e filtri restano fermi.
- **25/11/2026** – Schermata Movimenti in `frontend/app.js` e `frontend/app.css`: lista per giorno con totali, In programma, avviso in attesa, scorrimento con Duplica ed Elimina, pannello in modifica con selettore Categoria, filtri e ricerca; coda offline estesa a `update` e `delete` (`accoda()`, versioni per le voci cambiate durante l'invio). Provata in Chrome headless con un Bilanci API finto (25 controlli), più le prove di Inserisci e delle altezze.
- **25/11/2026** – Inserisci si adatta all'altezza utile dello schermo (sul telefono le barre del browser la riducono): la cornice prende lo spazio che resta, sotto 820 px si stringono margini, icone e tastierino del pannello e sparisce il suggerimento. Provato in Chrome headless da 892 a 680 px di altezza: niente scorrimento.
- **25/11/2026** – Inserisci, Nuova spesa e coda offline provati dall'utente con il vero Bilanci API: funzionano.
- **25/11/2026** – Inserisci (anello, cornice 5×4, mese, Spesa / Entrata, capsula di sincronizzazione), pannello Nuova spesa e coda offline in `frontend/app.js` e `frontend/app.css`; `Api.invia` (POST con ops) in `frontend/api.js`. IndexedDB alla versione 2 con lo store `coda`. Provati in Chrome headless a 412×892 con un Bilanci API finto: salvataggio, calcoli, tag, data futura, offline con ricarica e invio al ritorno della rete, mesi vecchi, trascinamento dei selettori.
- **25/11/2026** – Icona dell'app scelta (anello sfumato con i colori delle categorie e la n al centro): `frontend/icons/`, `frontend/manifest.webmanifest`, collegamenti in `index.html`.
- **25/11/2026** – App pubblicata su GitHub Pages con il nuovo workflow; Impostazioni e bootstrap provati con il vero Bilanci API.
- **25/11/2026** – Workflow `pages.yml` fallito ("No artifacts named github-pages"): diviso in due job, prepara e pubblica, e aggiornate le azioni (`checkout@v5`, `upload-pages-artifact@v4`).
- **25/11/2026** – Aggiunta la sezione "Da dove riprendere".
- **25/11/2026** – README nella radice: `README.md` (presentazione), `README-BE.md` (era `backend/README.md`), `README-FE.md` (era `frontend/README.md`).
- **25/11/2026** – Scritto `frontend/README.md`: attivazione di GitHub Pages, primo avvio, prova in locale, workflow `pages.yml`.
- **24/11/2026** – Backend installato e pubblicato seguendo `backend/README.md` (fatto a mano).
- **24/11/2026** – Spostato il frontend in `frontend/` e aggiunto il workflow di pubblicazione su GitHub Pages.
- **24/11/2026** – Frontend: `index.html`, `app.css`, `api.js`, `app.js`. Impostazioni con pannello Collegamento (prova e salva), lettura con bootstrap salvata in IndexedDB, elenchi di categorie, conti e tag. Inserisci e Movimenti sono segnaposto.
- **24/11/2026** – Confermato il foglio di prova. Scritto il backend Bilanci API (`backend/Code.gs`) con istruzioni di installazione.
- **24/11/2026** – Letto il codice della dashboard: formato delle righe confermato, colonne nuove ignorate dalla dashboard, trasferimenti ignorati, serve un filtro per le date future. Proposto il foglio di prova.
- **24/11/2026** – Creato questo file. Registrate le decisioni sui conti e il punto aperto sugli investimenti.
- **23/11/2026** – Creato il repo con `CLAUDE.md`, specifiche, design e mockup anonimi.
