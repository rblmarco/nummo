/**
 * nummo – logica dell'interfaccia.
 * Fatto: Impostazioni (collegamento a Bilanci API), lettura con bootstrap, Inserisci (anello del mese
 * e categorie in cornice), pannello Nuova spesa, salvataggio locale con coda offline e invio.
 * Movimenti è ancora un segnaposto.
 */
(function () {
  'use strict';

  /** Versione dell'app mostrata in Impostazioni: si aggiorna a ogni consegna, serve a vedere se il telefono ha l'ultima */
  const VERSIONE_APP = '23/12/2026 · 2';

  /* ---------- Service worker: uso offline e aggiornamento automatico (sw.js) ---------- */
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').catch(function (err) { console.warn('Service worker non registrato:', err); });
    });
  }

  /* ---------- Configurazione del dispositivo (localStorage) ---------- */

  const LS = { URL: 'nummo.url', KEY: 'nummo.key', DASHBOARD: 'nummo.dashboard', ESITO: 'nummo.esito' };

  function leggiConfig() {
    return {
      url: localStorage.getItem(LS.URL) || '',
      key: localStorage.getItem(LS.KEY) || '',
      dashboard: localStorage.getItem(LS.DASHBOARD) || ''
    };
  }
  function salvaConfig(c) {
    localStorage.setItem(LS.URL, c.url);
    localStorage.setItem(LS.KEY, c.key);
    if (c.dashboard) localStorage.setItem(LS.DASHBOARD, c.dashboard); else localStorage.removeItem(LS.DASHBOARD);
  }
  function configurato(c) { return !!(c.url && c.key); }

  /* ---------- Memoria locale (IndexedDB) ---------- */
  // Store "kv": copia dei dati dal foglio (bootstrap, mesi più vecchi).
  // Store "coda": movimenti salvati sul dispositivo e non ancora confermati da Bilanci API
  //   { id, op: 'add', mov: { data, tipo, conto, categoria, sottocategoria, importo, nota }, creato, tentativi, errore }

  const Db = (function () {
    let dbp = null;
    const memoria = { kv: {}, coda: {} };
    function apri() {
      if (!dbp) {
        dbp = new Promise(function (ok, ko) {
          if (!('indexedDB' in window)) return ko(new Error('IndexedDB non disponibile'));
          const req = indexedDB.open('nummo', 2);
          req.onupgradeneeded = function () {
            const db = req.result;
            if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
            if (!db.objectStoreNames.contains('coda')) db.createObjectStore('coda', { keyPath: 'id' });
          };
          req.onsuccess = function () { ok(req.result); };
          req.onerror = function () { ko(req.error); };
        }).catch(function (err) { console.warn('IndexedDB non disponibile, uso la memoria:', err); return null; });
      }
      return dbp;
    }
    function tx(store, modo, fn) {
      return apri().then(function (db) {
        if (!db) return fn(null);
        return new Promise(function (ok, ko) {
          const t = db.transaction(store, modo);
          const r = fn(t.objectStore(store));
          t.oncomplete = function () { ok(r && r.result); };
          t.onerror = function () { ko(t.error); };
          t.onabort = function () { ko(t.error); };
        });
      });
    }
    return {
      get: function (k) {
        return tx('kv', 'readonly', function (s) { return s ? s.get(k) : { result: memoria.kv[k] }; });
      },
      set: function (k, v) {
        return tx('kv', 'readwrite', function (s) { if (s) s.put(v, k); else memoria.kv[k] = v; });
      },
      coda: function () {
        return tx('coda', 'readonly', function (s) {
          return s ? s.getAll() : { result: Object.keys(memoria.coda).map(function (k) { return memoria.coda[k]; }) };
        }).then(function (r) { return (r || []).sort(function (a, b) { return a.creato - b.creato; }); });
      },
      metti: function (voce) {
        return tx('coda', 'readwrite', function (s) { if (s) s.put(voce); else memoria.coda[voce.id] = voce; });
      },
      togli: function (id) {
        return tx('coda', 'readwrite', function (s) { if (s) s.delete(id); else delete memoria.coda[id]; });
      }
    };
  })();

  /* ---------- Periodo (come in 1Money: uno solo per Inserisci e Movimenti) ---------- */
  // tipo: 'mese', 'anno', 'settimana' (lunedì–domenica), 'giorno', 'oggi', 'tutto', 'intervallo'.
  // L'ultimo periodo scelto resta salvato sul dispositivo; "Oggi" vale sempre per il giorno in cui si apre l'app.

  const LS_PERIODO = 'nummo.periodo';
  const TUTTO = { da: '0000-01-01', a: '9999-12-31' };

  function periodoDi(tipo, rif) {
    const d = dataDa(rif || isoOggi());
    const y = d.getFullYear(), m = d.getMonth();
    if (tipo === 'mese') return { tipo: tipo, da: isoDa(new Date(y, m, 1)), a: isoDa(new Date(y, m + 1, 0)) };
    if (tipo === 'anno') return { tipo: tipo, da: y + '-01-01', a: y + '-12-31' };
    if (tipo === 'settimana') {
      const lun = new Date(y, m, d.getDate() - ((d.getDay() + 6) % 7));
      return { tipo: tipo, da: isoDa(lun), a: isoDa(new Date(lun.getFullYear(), lun.getMonth(), lun.getDate() + 6)) };
    }
    if (tipo === 'giorno' || tipo === 'oggi') return { tipo: tipo, da: isoDa(d), a: isoDa(d) };
    if (tipo === 'tutto') return { tipo: tipo, da: TUTTO.da, a: TUTTO.a };
    return null;
  }

  function leggiPeriodo() {
    let p = null;
    try { p = JSON.parse(localStorage.getItem(LS_PERIODO) || 'null'); } catch (e) { p = null; }
    if (!p || !p.tipo) return periodoDi('mese');
    if (p.tipo === 'oggi' || p.tipo === 'tutto') return periodoDi(p.tipo);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(p.da) || !/^\d{4}-\d{2}-\d{2}$/.test(p.a)) return periodoDi('mese');
    return { tipo: p.tipo, da: p.da, a: p.a };
  }

  /** Dimentica i periodi che non si erano potuti scaricare, così alla prossima richiesta si riprova */
  function dimenticaErroriPeriodi() {
    Object.keys(stato.periodi).forEach(function (k) {
      if (stato.periodi[k] && stato.periodi[k].errore) delete stato.periodi[k];
    });
  }

  function impostaPeriodo(p) {
    dimenticaErroriPeriodi();
    stato.periodo = p;
    limiteRighe = BLOCCO_RIGHE;
    localStorage.setItem(LS_PERIODO, JSON.stringify(p));
    const lista = document.getElementById('mov-lista');
    if (lista) lista.scrollTop = 0;
    render();
  }

  /** Sposta il periodo avanti o indietro di una unità (mese, anno, settimana, giorno). */
  function spostaPeriodo(p, n) {
    const d = dataDa(p.da);
    if (p.tipo === 'mese') return periodoDi('mese', isoDa(new Date(d.getFullYear(), d.getMonth() + n, 1)));
    if (p.tipo === 'anno') return periodoDi('anno', (d.getFullYear() + n) + '-01-01');
    if (p.tipo === 'settimana') return periodoDi('settimana', isoDa(new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7 * n)));
    if (p.tipo === 'giorno' || p.tipo === 'oggi') {
      const g = periodoDi('giorno', isoDa(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)));
      return g.da === isoOggi() ? periodoDi('oggi') : g;
    }
    return p;
  }
  function periodoSpostabile(p) { return p.tipo !== 'tutto' && p.tipo !== 'intervallo'; }
  /** Avanti si ferma al periodo che contiene oggi */
  function puoAvanzare(p) { return periodoSpostabile(p) && p.a < isoOggi(); }
  function contieneOggi(p) { const o = isoOggi(); return p.da <= o && p.a >= o; }

  /** "Novembre 2026", "Anno 2026", "23 – 29 nov", "Mer 25 nov", "Oggi, 25 nov", "Tutto il periodo", "1 set – 25 nov 2026" */
  function etichettaPeriodo(p) {
    const breve = function (iso, conAnno) {
      const d = dataDa(iso);
      return d.getDate() + ' ' + MESI[d.getMonth()] + (conAnno ? ' ' + d.getFullYear() : '');
    };
    if (p.tipo === 'mese') return nomeMese(p.da.slice(0, 7));
    if (p.tipo === 'anno') return 'Anno ' + p.da.slice(0, 4);
    if (p.tipo === 'tutto') return 'Tutto il periodo';
    if (p.tipo === 'oggi') return 'Oggi, ' + breve(p.da);
    if (p.tipo === 'giorno') return etichettaData(p.da);
    const annoOggi = isoOggi().slice(0, 4);
    const altroAnno = p.da.slice(0, 4) !== annoOggi || p.a.slice(0, 4) !== annoOggi;
    if (p.tipo === 'settimana') {
      const stessoMese = p.da.slice(0, 7) === p.a.slice(0, 7);
      return (stessoMese ? dataDa(p.da).getDate() : breve(p.da)) + ' – ' + breve(p.a, altroAnno);
    }
    if (p.da === p.a) return breve(p.da, altroAnno);
    return breve(p.da, p.da.slice(0, 4) !== p.a.slice(0, 4)) + ' – ' + breve(p.a, true);
  }

  /* ---------- Stato ---------- */

  const stato = {
    config: leggiConfig(),
    dati: null,            // ultimo bootstrap: { foglio, oggi, categorie, conti, tag, movimenti }
    ultimaSync: null,      // timestamp dell'ultimo bootstrap riuscito
    esito: JSON.parse(localStorage.getItem(LS.ESITO) || 'null'), // { ok, msg, quando }
    occupato: false,       // bootstrap in corso
    inviando: false,       // invio della coda in corso
    coda: [],              // copia in memoria dello store "coda"
    periodi: {},           // movimenti dei periodi fuori dal bootstrap: { chiave: [..] | 'carico' | { errore } }
    periodo: leggiPeriodo(), // periodo mostrato in Inserisci e Movimenti: { tipo, da, a } (date AAAA-MM-GG)
    tipo: 'Spesa',         // interruttore Spesa / Entrata
    filtri: { tipo: null, contoA: null, cat: null, sub: null, conto: null, testo: '' }, // filtri di Movimenti (tipo: 'Spesa' / 'Entrata' / 'Trasferimento' = tutte le spese / entrate / tutti gli spostamenti; contoA: spostamenti verso quel conto; sub: sottocategoria, '' = senza sottocategoria)
    tab: 'impostazioni'
  };

  function registraEsito(ok, msg) {
    stato.esito = { ok: ok, msg: msg, quando: Date.now() };
    localStorage.setItem(LS.ESITO, JSON.stringify(stato.esito));
  }

  /* ---------- Utilità ---------- */

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function $(sel) { return document.querySelector(sel); }

  const MESI = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic'];

  function isoOggi() { return isoDa(new Date()); }

  /** "oggi 11:42", "ieri 09:10", "21 nov 10:00" */
  function quando(ts) {
    if (!ts) return 'mai';
    const d = new Date(ts);
    const ora = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
    const oggi = new Date(); oggi.setHours(0, 0, 0, 0);
    const giorno = new Date(d); giorno.setHours(0, 0, 0, 0);
    const diff = Math.round((oggi - giorno) / 86400000);
    if (diff === 0) return 'oggi ' + ora;
    if (diff === 1) return 'ieri ' + ora;
    return d.getDate() + ' ' + MESI[d.getMonth()] + ' ' + ora;
  }

  /** Colore "#RRGGBB" → rgba con opacità */
  function tinta(hex, a) {
    const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '').trim());
    if (!m) return 'rgba(255,255,255,' + a + ')';
    const n = parseInt(m[1], 16);
    return 'rgba(' + (n >> 16) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
  }

  const MESI_LUNGHI = ['Gennaio', 'Febbraio', 'Marzo', 'Aprile', 'Maggio', 'Giugno', 'Luglio', 'Agosto', 'Settembre', 'Ottobre', 'Novembre', 'Dicembre'];
  const GIORNI = ['Dom', 'Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab'];

  function isoDa(d) {
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function dataDa(iso) { const p = iso.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function ymOggi() { return isoOggi().slice(0, 7); }
  function ymSposta(ym, n) { const p = ym.split('-'); return isoDa(new Date(+p[0], +p[1] - 1 + n, 1)).slice(0, 7); }
  function nomeMese(ym) { const p = ym.split('-'); return MESI_LUNGHI[+p[1] - 1] + ' ' + p[0]; }

  /** Etichetta della capsula data: "Oggi, 25 nov", "Ieri, 24 nov", "Domani, 26 nov", "Gio 4 dic", "4 dic 2025" */
  function etichettaData(iso) {
    const d = dataDa(iso);
    const oggi = dataDa(isoOggi());
    const diff = Math.round((d - oggi) / 86400000);
    const breve = d.getDate() + ' ' + MESI[d.getMonth()];
    if (diff === 0) return 'Oggi, ' + breve;
    if (diff === -1) return 'Ieri, ' + breve;
    if (diff === 1) return 'Domani, ' + breve;
    if (d.getFullYear() !== oggi.getFullYear()) return breve + ' ' + d.getFullYear();
    return GIORNI[d.getDay()] + ' ' + breve;
  }

  /** 2100 → "2.100", 210.4 → "210,40", 120 → "120" */
  function numero(n) {
    const r = Math.round(n * 100) / 100;
    const intero = Math.trunc(Math.abs(r));
    const dec = Math.round((Math.abs(r) - intero) * 100);
    const txt = String(intero).replace(/\B(?=(\d{3})+(?!\d))/g, '.') + (dec ? ',' + String(dec).padStart(2, '0') : '');
    return (r < 0 ? '−' : '') + txt;
  }
  function euro(n) { return numero(n) + ' €'; }

  function nuovoId() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
      const r = Math.random() * 16 | 0;
      return (c === 'x' ? r : (r & 3 | 8)).toString(16);
    });
  }

  let timerAvviso = null;
  function avviso(msg, errore) {
    const el = $('#avviso');
    el.className = 'avviso vetro-leggero' + (errore ? ' errore' : '');
    el.innerHTML = '<span class="ms f" aria-hidden="true">' + (errore ? 'error' : 'check_circle') + '</span>' + esc(msg);
    el.hidden = false;
    clearTimeout(timerAvviso);
    timerAvviso = setTimeout(function () { el.hidden = true; }, errore ? 5000 : 2500);
  }

  /* ---------- Dati derivati dal bootstrap ---------- */

  /** Categorie raggruppate per macro, nell'ordine del foglio: [{ tipo, nome, icona, colore, ordine, sub: [] }] */
  function macroCategorie(tipo) {
    if (!stato.dati) return [];
    const mappa = new Map();
    stato.dati.categorie.forEach(function (c) {
      if (tipo && c.tipo !== tipo) return;
      const k = c.tipo + '|' + c.categoria;
      if (!mappa.has(k)) mappa.set(k, { tipo: c.tipo, nome: c.categoria, icona: c.icona, colore: c.colore, ordine: c.ordine, sub: [] });
      if (c.sottocategoria) mappa.get(k).sub.push(c.sottocategoria);
    });
    return Array.from(mappa.values()).sort(function (a, b) { return a.ordine - b.ordine; });
  }

  function contiSpesa() {
    if (!stato.dati) return [];
    return stato.dati.conti.filter(function (c) { return c.tipo === 'Spesa'; })
      .sort(function (a, b) { return a.ordine - b.ordine; });
  }

  /** Conti di arrivo degli spostamenti: tutti i conti attivi che non sono di spesa, nell'ordine del foglio */
  function contiInvestimento() {
    if (!stato.dati) return [];
    return stato.dati.conti.filter(function (c) { return c.tipo !== 'Spesa'; })
      .sort(function (a, b) { return a.ordine - b.ordine; });
  }

  /** Tutti i conti attivi: prima quelli di spesa, poi gli altri, nell'ordine del foglio */
  function contiTutti() { return contiSpesa().concat(contiInvestimento()); }

  /**
   * Icona e colore di un conto (il foglio Conti non ha queste colonne): dal nome, poi dal tipo.
   * Liquidità e conti di spesa: portafoglio rosa come nel pannello Nuova spesa.
   */
  function stileConto(nome) {
    const c = ((stato.dati && stato.dati.conti) || []).find(function (x) { return x.nome === nome; });
    const n = String(nome || '').toLowerCase();
    if (c && c.tipo === 'Spesa') return { icona: 'account_balance_wallet', colore: COLORE_CONTO };
    if (/breve/.test(n)) return { icona: 'savings', colore: '#7FD3F2' };
    if (/lungo/.test(n)) return { icona: 'trending_up', colore: '#94A6FF' };
    if (/previd|pension/.test(n) || (c && c.tipo === 'Pensione')) return { icona: 'beach_access', colore: '#FFB86F' };
    if (!c) return { icona: 'account_balance', colore: '#8E8E93' };
    return { icona: 'account_balance', colore: '#82B2FF' };
  }

  function contoPredefinito() {
    const cs = contiSpesa();
    return cs.find(function (c) { return c.predefinito; }) || cs[0] || null;
  }

  /** Giorni coperti dal bootstrap (GIORNI_RECENTI in backend/Code.gs) */
  const GIORNI_RECENTI = 92;

  /**
   * Applica la coda a una lista di movimenti: le voci in coda sostituiscono (add / update) o tolgono (delete)
   * il movimento con lo stesso ID. In coda c'è al massimo una voce per ID.
   */
  /**
   * L'ordine delle liste è quello del foglio, dal movimento inserito per ultimo (le righe nuove vanno in cima),
   * così a parità di data Movimenti mostra in alto l'ultimo inserito. Le voci in coda seguono la stessa regola:
   * una modifica resta al posto del movimento, un movimento nuovo va in testa.
   */
  function applicaCoda(base, filtroCoda) {
    const del = new Set(stato.coda.filter(function (v) { return v.op === 'delete'; }).map(function (v) { return v.id; }));
    const voci = stato.coda.filter(function (v) { return v.op !== 'delete' && (!filtroCoda || filtroCoda(v)); });
    const perId = new Map(voci.map(function (v) { return [v.id, v]; }));
    const comeMov = function (v) { return Object.assign({ id: v.id, inAttesa: true, fonte: v.fonte || 'app' }, v.mov); };
    const usati = new Set();
    const out = [];
    base.forEach(function (m) {
      if (m.id && del.has(m.id)) return;
      const v = m.id && perId.get(m.id);
      if (v) { out.push(comeMov(v)); usati.add(v.id); }
      else if (!(m.id && stato.coda.some(function (x) { return x.id === m.id; }))) out.push(m);
    });
    // nuovi: la coda è in ordine di creazione, l'ultimo creato finisce primo
    voci.forEach(function (v) { if (!usati.has(v.id)) out.unshift(comeMov(v)); });
    return out;
  }

  /** Movimenti del bootstrap più le modifiche ancora in coda (che contano già, anche se non inviate) */
  function movimentiTutti() {
    return applicaCoda((stato.dati && stato.dati.movimenti) || []);
  }

  /** Movimenti divisi in effettivi (fino a oggi) e in programma (data futura sul dispositivo) */
  function movimentiDivisi() {
    const oggi = isoOggi();
    const tutti = movimentiTutti();
    return {
      effettivi: tutti.filter(function (m) { return m.data <= oggi; }),
      inProgramma: tutti.filter(function (m) { return m.data > oggi; })
    };
  }

  /** Primo giorno coperto dal bootstrap */
  function inizioBootstrap() {
    const base = dataDa((stato.dati && stato.dati.oggi) || isoOggi());
    return isoDa(new Date(base.getFullYear(), base.getMonth(), base.getDate() - GIORNI_RECENTI));
  }

  function chiavePeriodo(p) { return p.tipo === 'mese' ? 'm:' + p.da.slice(0, 7) : 'p:' + p.da + '|' + p.a; }

  /**
   * Movimenti effettivi del periodo (esclusi quelli con data futura), compresi quelli in coda.
   * Restituisce un array, oppure 'carico' / { errore } per i periodi da chiedere a Bilanci API.
   */
  function movimentiDelPeriodo(p) {
    const oggi = isoOggi();
    const dentro = function (x) { return x.data >= p.da && x.data <= p.a; };
    let lista;
    if (stato.dati && p.da >= inizioBootstrap()) {
      lista = movimentiTutti();
    } else {
      const m = stato.periodi[chiavePeriodo(p)];
      if (!Array.isArray(m)) return m || 'carico';
      lista = applicaCoda(m, function (v) { return dentro(v.mov); });
    }
    return lista.filter(function (x) { return dentro(x) && x.data <= oggi; });
  }

  /** Scarica da Bilanci API i movimenti di un periodo più vecchio del bootstrap (con copia sul dispositivo). */
  async function caricaPeriodo(p) {
    const k = chiavePeriodo(p);
    if (stato.periodi[k] === 'carico' || Array.isArray(stato.periodi[k])) return;
    stato.periodi[k] = 'carico';
    try {
      const c = await Db.get('periodo:' + k);
      if (c) { stato.periodi[k] = c; render(); }
    } catch (e) { /* niente copia locale */ }
    try {
      const r = p.tipo === 'mese' ? await Api.mese(stato.config, p.da.slice(0, 7)) : await Api.periodo(stato.config, p.da, p.a);
      stato.periodi[k] = r.movimenti || [];
      // "Tutto il periodo" può essere grande: non lo si copia sul dispositivo
      if (p.tipo !== 'tutto') Db.set('periodo:' + k, stato.periodi[k]).catch(function () {});
    } catch (err) {
      if (!Array.isArray(stato.periodi[k])) stato.periodi[k] = { errore: err.message };
    }
    render();
  }

  /** Messaggio per un periodo che non si è potuto scaricare */
  function messaggioPeriodo(err) {
    if (/Azione sconosciuta/.test(err)) return 'Aggiorna Bilanci API (nuova versione del deployment)';
    return navigator.onLine === false ? 'Serve la rete per i periodi più vecchi' : err;
  }

  function statoPeriodo(p) {
    const movs = movimentiDelPeriodo(p);
    if (movs === 'carico' && stato.periodi[chiavePeriodo(p)] === undefined) caricaPeriodo(p);
    return movs;
  }

  /* ---------- Sincronizzazione ---------- */

  async function caricaCache() {
    try {
      const c = await Db.get('bootstrap');
      if (c && c.dati) { stato.dati = c.dati; stato.ultimaSync = c.quando; }
    } catch (err) { console.warn('Cache non leggibile:', err); }
    try { stato.coda = await Db.coda(); }
    catch (err) { console.warn('Coda non leggibile:', err); }
  }

  /**
   * Invia a Bilanci API i movimenti in coda. Ogni voce resta in coda finché Bilanci API non la conferma:
   * un add con ID già presente nel foglio non crea doppioni, quindi ritentare è sempre sicuro.
   * Restituisce il numero di voci ancora in attesa.
   */
  async function invia() {
    if (!configurato(stato.config) || stato.inviando || !stato.coda.length) return stato.coda.length;
    if (navigator.onLine === false) return stato.coda.length;
    stato.inviando = true;
    render();
    const voci = stato.coda.map(function (v) { return Object.assign({}, v); });
    inVolo = new Set(voci.map(function (v) { return v.id; }));
    let cambiate = false;
    try {
      const r = await Api.invia(stato.config, voci.map(function (v) { return { op: v.op, id: v.id, mov: v.mov }; }));
      const esiti = new Map((r.risultati || []).map(function (x) { return [x.id, x]; }));
      for (const v of voci) {
        const e = esiti.get(v.id);
        const ora = stato.coda.find(function (x) { return x.id === v.id; });
        if (e && e.ok) {
          confermaInLocale(v);
          if (ora && ora.ver === v.ver) await Db.togli(v.id);
          else if (ora) { cambiate = true; if (v.op === 'add' && ora.op === 'add') { ora.op = 'update'; await Db.metti(ora); } }
        } else if (ora && ora.ver === v.ver) {
          ora.tentativi = (ora.tentativi || 0) + 1;
          ora.errore = e ? (e.errore || 'Errore') : 'Nessuna risposta per questo movimento';
          await Db.metti(ora);
        }
      }
      registraEsito(true, 'Collegato');
    } catch (err) {
      // Rete o Bilanci API non raggiungibile: la coda resta com'è e si ritenta più tardi
      stato.coda.forEach(function (v) { v.tentativi = (v.tentativi || 0) + 1; v.errore = err.message; });
      await Promise.all(stato.coda.map(function (v) { return Db.metti(v).catch(function () {}); }));
      if (navigator.onLine !== false) registraEsito(false, err.message);
    } finally {
      try { stato.coda = await Db.coda(); } catch (e) { /* resta la copia in memoria */ }
      stato.inviando = false;
      inVolo = new Set();
      render();
    }
    // Voci cambiate mentre erano in viaggio: si rimandano subito
    if (cambiate) return invia();
    return stato.coda.length;
  }

  /** Un'operazione confermata passa dalla coda alla copia locale dei dati, finché il prossimo bootstrap non la riporta. */
  function confermaInLocale(v) {
    const m = Object.assign({ id: v.id, fonte: v.fonte || 'app' }, v.mov);
    const togli = function (lista) { return lista.filter(function (x) { return x.id !== v.id; }); };
    // una modifica resta al suo posto, un movimento nuovo va in testa (come nel foglio)
    const metti = function (lista) {
      const i = lista.findIndex(function (x) { return x.id === v.id; });
      if (i >= 0) { const c = lista.slice(); c[i] = m; return c; }
      return [m].concat(lista);
    };
    const nuova = function (lista) { return v.op === 'delete' ? togli(lista) : metti(lista); };
    if (stato.dati) {
      stato.dati.movimenti = nuova(stato.dati.movimenti || []);
      Db.set('bootstrap', { dati: stato.dati, quando: stato.ultimaSync }).catch(function () {});
    }
    Object.keys(stato.periodi).forEach(function (k) {
      if (!Array.isArray(stato.periodi[k])) return;
      const p = k.slice(0, 2) === 'm:' ? { da: k.slice(2) + '-01', a: k.slice(2) + '-31' } : { da: k.slice(2).split('|')[0], a: k.slice(2).split('|')[1] };
      stato.periodi[k] = v.op !== 'delete' && m.data >= p.da && m.data <= p.a ? metti(stato.periodi[k]) : togli(stato.periodi[k]);
    });
  }

  let inVolo = new Set(); // ID inviati e in attesa di risposta

  /**
   * Mette in coda un'operazione e prova a inviarla. In coda resta una sola voce per ID:
   * modificare un movimento non ancora inviato aggiorna la sua voce "add", eliminarlo la toglie.
   */
  async function accoda(op, id, mov, fonte) {
    const prima = stato.coda.find(function (v) { return v.id === id; });
    const voce = { id: id, op: op, mov: mov, fonte: fonte || null, creato: prima ? prima.creato : Date.now(), tentativi: 0, errore: null, ver: nuovoId() };
    if (prima && prima.op === 'add' && !inVolo.has(id)) {
      if (op === 'delete') {
        await Db.togli(id);
        stato.coda = stato.coda.filter(function (v) { return v.id !== id; });
        render();
        return null;
      }
      voce.op = 'add';
    }
    await Db.metti(voce);
    stato.coda = stato.coda.filter(function (v) { return v.id !== id; }).concat([voce]);
    render();
    invia();
    return voce;
  }

  /** Salva un movimento nuovo: prima sul dispositivo, poi prova a inviarlo. */
  function salvaMovimento(mov) { return accoda('add', nuovoId(), mov); }

  /** Invia la coda e poi scarica categorie, conti, tag e movimenti recenti. Restituisce true se riuscito. */
  async function aggiorna(silenzioso) {
    if (!configurato(stato.config) || stato.occupato) return false;
    dimenticaErroriPeriodi();
    await invia();
    stato.occupato = true;
    render();
    try {
      const r = await Api.bootstrap(stato.config);
      const dati = {
        foglio: r.foglio, oggi: r.oggi,
        categorie: r.categorie || [], conti: r.conti || [], tag: r.tag || [], movimenti: r.movimenti || []
      };
      stato.dati = dati;
      stato.ultimaSync = Date.now();
      stato.periodi = {};
      await Db.set('bootstrap', { dati: dati, quando: stato.ultimaSync });
      registraEsito(true, 'Collegato');
      if (!silenzioso) avviso(stato.coda.length ? 'Dati aggiornati · ' + stato.coda.length + ' in attesa di invio' : 'Dati aggiornati dal foglio');
      return true;
    } catch (err) {
      registraEsito(false, err.message);
      if (!silenzioso || navigator.onLine !== false) avviso(err.message, true);
      return false;
    } finally {
      stato.occupato = false;
      render();
    }
  }

  /* ---------- Navigazione ---------- */

  function vaiA(tab) {
    if (!['inserisci', 'movimenti', 'impostazioni'].includes(tab)) tab = 'inserisci';
    stato.tab = tab;
    document.querySelectorAll('.schermo').forEach(function (s) { s.hidden = s.id !== 's-' + tab; });
    document.querySelectorAll('.barra a').forEach(function (a) {
      const attiva = a.dataset.tab === tab;
      a.classList.toggle('attiva', attiva);
      if (attiva) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    render();
  }

  /* ---------- Render ---------- */

  function render() {
    if (stato.tab === 'impostazioni') renderImpostazioni();
    if (stato.tab === 'inserisci') renderInserisci();
    if (stato.tab === 'movimenti') renderMovimenti();
    osservaTestata();
  }

  /*
   * La parte in alto (.testata) galleggia sopra l'area che scorre, come la barra in basso:
   * l'area che scorre parte da sotto la testata grazie a --testata-h, aggiornata quando la testata cambia altezza.
   */
  const osservatore = 'ResizeObserver' in window ? new ResizeObserver(function (voci) {
    voci.forEach(function (v) {
      const schermo = v.target.closest('.schermo');
      if (schermo) schermo.style.setProperty('--testata-h', v.target.offsetHeight + 'px');
    });
  }) : null;
  function osservaTestata() {
    const t = document.querySelector('.schermo:not([hidden]) .testata');
    if (!t) return;
    t.closest('.schermo').style.setProperty('--testata-h', t.offsetHeight + 'px');
    if (osservatore && t !== testataOsservata) {
      if (testataOsservata) osservatore.unobserve(testataOsservata);
      testataOsservata = t;
      osservatore.observe(t);
    }
  }
  let testataOsservata = null;

  function riga(o) {
    const tag = o.azione ? 'button' : (o.href ? 'a' : 'div');
    const attr = o.azione ? ' type="button" data-azione="' + o.azione + '"' : (o.href ? ' href="' + esc(o.href) + '" target="_blank" rel="noopener"' : '');
    return '<' + tag + ' class="riga' + (o.link ? ' link' : '') + '"' + attr + '>' +
      '<span class="riga-icona" style="background:' + o.colore + '"><span class="ms f" aria-hidden="true">' + o.icona + '</span></span>' +
      '<span class="riga-nome">' + esc(o.nome) + '</span>' +
      (o.valore != null ? '<span class="riga-valore">' + esc(o.valore) + '</span>' : '') +
      (o.fine ? '<span class="ms' + (o.fineClasse && o.fineClasse !== 'nav' ? ' f ' + o.fineClasse : '') + ' riga-fine" aria-hidden="true">' + o.fine + '</span>' : '') +
      '</' + tag + '>';
  }

  function renderImpostazioni() {
    const c = stato.config;
    const pronto = configurato(c);
    const d = stato.dati;

    // Collegamento
    let statoApi, fineApi, classeApi;
    if (!pronto) { statoApi = 'Da impostare'; fineApi = 'chevron_right'; classeApi = 'nav'; }
    else if (stato.occupato) { statoApi = 'Verifico…'; fineApi = null; }
    else if (stato.esito && stato.esito.ok) { statoApi = 'Collegato'; fineApi = 'check_circle'; classeApi = 'ok'; }
    else if (stato.esito) { statoApi = navigator.onLine === false ? 'Offline' : 'Errore'; fineApi = 'error'; classeApi = 'errore'; }
    else { statoApi = 'Non verificato'; fineApi = 'chevron_right'; classeApi = 'nav'; }

    let notaColl = 'La chiave resta solo su questo dispositivo.';
    if (d && d.foglio) notaColl += ' Foglio: ' + d.foglio + '.';
    if (pronto && stato.esito && !stato.esito.ok) notaColl = stato.esito.msg;

    // Dati dal foglio
    const macro = macroCategorie();
    const nSub = macro.reduce(function (n, m) { return n + m.sub.length; }, 0);
    const valCat = d ? macro.length + ' · ' + nSub + ' sotto' : '–';
    const valConti = d ? d.conti.length + ' · ' + d.tag.length : '–';
    const conto = contoPredefinito();

    const html =
      '<div class="testata"><h1 class="titolo">Impostazioni</h1></div><div class="scorre">' +

      '<span class="gruppo-titolo">Collegamento</span>' +
      '<div class="gruppo vetro">' +
        riga({ azione: 'collegamento', icona: 'link', colore: '#0D9488', nome: 'Bilanci API', valore: statoApi, fine: fineApi, fineClasse: classeApi }) +
        riga({ azione: 'collegamento', icona: 'key', colore: '#6366F1', nome: 'Chiave segreta', valore: c.key ? 'Salvata' : 'Mancante', fine: 'chevron_right', fineClasse: 'nav' }) +
      '</div>' +
      '<span class="gruppo-nota">' + esc(notaColl) + '</span>' +

      '<span class="gruppo-titolo">Sincronizzazione</span>' +
      '<div class="gruppo vetro">' +
        riga({ icona: 'sync', colore: '#0EA5E9', nome: 'Ultima sincronizzazione', valore: quando(stato.ultimaSync) }) +
        riga({ icona: 'schedule', colore: '#F59E0B', nome: 'In attesa', valore: stato.inviando ? 'Invio…' : String(stato.coda.length), fine: stato.coda.length && !stato.inviando ? 'error' : null, fineClasse: 'errore' }) +
        '<div class="riga-pulsante"><button type="button" class="pulsante tinto-accento" data-azione="sincronizza"' + (pronto && !stato.occupato && !stato.inviando ? '' : ' disabled') + '>' +
          (stato.occupato || stato.inviando ? '<span class="ms gira" aria-hidden="true">progress_activity</span>Sincronizzo…' : 'Sincronizza ora') +
        '</button></div>' +
      '</div>' +

      '<span class="gruppo-titolo">Dati dal foglio</span>' +
      '<div class="gruppo vetro">' +
        riga({ azione: d ? 'categorie' : null, icona: 'category', colore: '#A855F7', nome: 'Categorie', valore: valCat, fine: d ? 'chevron_right' : null, fineClasse: 'nav' }) +
        riga({ azione: d ? 'conti' : null, icona: 'account_balance_wallet', colore: '#EC4899', nome: 'Conti e tag', valore: valConti, fine: d ? 'chevron_right' : null, fineClasse: 'nav' }) +
        riga({ azione: pronto && !stato.occupato ? 'aggiorna' : null, icona: 'refresh', colore: '#10B981', nome: 'Aggiorna dal foglio', valore: stato.occupato ? 'Aggiorno…' : '' }) +
      '</div>' +

      '<span class="gruppo-titolo">Preferenze</span>' +
      '<div class="gruppo vetro">' +
        riga({ icona: 'tune', colore: '#64748B', nome: 'Conto preselezionato', valore: conto ? conto.nome : '–' }) +
        riga({ icona: 'info', colore: '#475569', nome: 'Versione app', valore: VERSIONE_APP }) +
        (c.dashboard
          ? riga({ href: c.dashboard, link: true, icona: 'insights', colore: '#2563EB', nome: 'Apri la dashboard', fine: 'open_in_new', fineClasse: 'nav' })
          : riga({ azione: 'collegamento', link: true, icona: 'insights', colore: '#2563EB', nome: 'Apri la dashboard', valore: 'Da impostare', fine: 'chevron_right', fineClasse: 'nav' })) +
      '</div></div>';

    $('#s-impostazioni').innerHTML = html;
  }

  /** Riga del periodo, uguale in Inserisci e Movimenti: frecce e etichetta che apre il pannello Periodo */
  function rigaPeriodo(per) {
    return '<button type="button" class="tondo-40 vetro-leggero" data-azione="periodo-sposta" data-passo="-1" aria-label="Periodo precedente"' + (periodoSpostabile(per) ? '' : ' disabled') + '><span class="ms" aria-hidden="true">chevron_left</span></button>' +
      '<button type="button" class="mese-nome capsula-periodo" data-azione="periodo">' + esc(etichettaPeriodo(per)) + '<span class="ms" aria-hidden="true">expand_more</span></button>' +
      '<button type="button" class="tondo-40 vetro-leggero" data-azione="periodo-sposta" data-passo="1" aria-label="Periodo successivo"' + (puoAvanzare(per) ? '' : ' disabled') + '><span class="ms" aria-hidden="true">chevron_right</span></button>';
  }

  /** Capsula in alto a destra: stato della sincronizzazione. Un tocco invia la coda e aggiorna. */
  function capsulaSync() {
    const n = stato.coda.length;
    let icona, testo, classe = '';
    if (stato.inviando || stato.occupato) { icona = '<span class="ms gira" aria-hidden="true">progress_activity</span>'; testo = stato.inviando ? 'Invio…' : 'Aggiorno…'; }
    else if (n) { icona = '<span class="ms f" aria-hidden="true">schedule</span>'; testo = n + ' in attesa'; classe = ' attesa'; }
    else if (navigator.onLine === false) { icona = '<span class="ms" aria-hidden="true">cloud_off</span>'; testo = 'Offline'; classe = ' spento'; }
    else if (stato.esito && !stato.esito.ok) { icona = '<span class="ms f" aria-hidden="true">error</span>'; testo = 'Non collegato'; classe = ' attesa'; }
    else { icona = '<span class="ms f" aria-hidden="true">cloud_done</span>'; testo = 'Sincronizzato'; }
    return '<button type="button" class="capsula-sync vetro-leggero' + classe + '" data-azione="sincronizza">' + icona + esc(testo) + '</button>';
  }

  /**
   * Posizioni della cornice a 4 colonne attorno all'anello (colonne 2–3, righe 2–3):
   * riga 1 (4), lato sinistro (righe 2–3), lato destro (righe 2–3), riga 4 (4), riga 5 (2 al centro);
   * oltre la 14ª, righe da 4 sotto.
   */
  function posizioneCornice(i) {
    const giro = [[1, 1], [1, 2], [1, 3], [1, 4], [2, 1], [3, 1], [2, 4], [3, 4], [4, 1], [4, 2], [4, 3], [4, 4], [5, 2], [5, 3]];
    if (i < giro.length) return giro[i];
    const k = i - giro.length;
    return [6 + Math.floor(k / 4), 1 + (k % 4)];
  }

  /** Anello SVG: segmenti per categoria, dal più grande, con un piccolo stacco. */
  function anello(segmenti, totale) {
    const D = 224, S = 13, r = (D - S) / 2, circ = 2 * Math.PI * r;
    const stacco = segmenti.length > 1 ? 4 : 0;
    let off = 0;
    const archi = totale > 0 ? segmenti.map(function (g) {
      const len = circ * g.valore / totale;
      const vis = Math.max(len - stacco, 1.5);
      const el = '<circle cx="' + D / 2 + '" cy="' + D / 2 + '" r="' + r + '" fill="none" stroke="' + esc(g.colore) + '" stroke-width="' + S +
        '" stroke-dasharray="' + vis.toFixed(2) + ' ' + (circ - vis).toFixed(2) + '" stroke-dashoffset="' + (-off - stacco / 2).toFixed(2) + '"/>';
      off += len;
      return el;
    }).join('') : '';
    return '<svg class="anello-svg" viewBox="0 0 ' + D + ' ' + D + '" aria-hidden="true">' +
      '<g transform="rotate(-90 ' + D / 2 + ' ' + D / 2 + ')">' +
      '<circle cx="' + D / 2 + '" cy="' + D / 2 + '" r="' + r + '" fill="none" stroke="rgba(255,255,255,.06)" stroke-width="' + S + '"/>' +
      archi + '</g></svg>';
  }

  function renderInserisci() {
    const d = stato.dati;
    const titolo = stato.tipo === 'Sposta' ? 'Sposta' : stato.tipo === 'Entrata' ? 'Entrate' : 'Spese';
    const testa = '<div class="testa"><h1 class="titolo">' + titolo + '</h1>' + (configurato(stato.config) ? capsulaSync() : '') + '</div>';
    if (!configurato(stato.config) || !d) {
      const corpo = !configurato(stato.config)
        ? 'Per iniziare collega l\'app a Bilanci API in <strong>Impostazioni</strong>.'
        : (stato.occupato ? 'Scarico i dati dal foglio…' : 'Nessun dato ancora: apri <strong>Impostazioni</strong> e premi Sincronizza ora.');
      $('#s-inserisci').innerHTML = '<div class="testata">' + testa + '</div><div class="scorre"><div class="segnaposto vetro">' + corpo + '</div></div>';
      return;
    }

    const per = stato.periodo;
    const movs = statoPeriodo(per);
    const pronti = Array.isArray(movs);
    if (stato.tipo === 'Sposta') { renderSposta(testa, per, movs); return; }

    // Totali del mese per tipo e per categoria
    const tot = { Spesa: 0, Entrata: 0 };
    const perCat = {};
    if (pronti) movs.forEach(function (m) {
      tot[m.tipo] = (tot[m.tipo] || 0) + m.importo;
      if (m.tipo === stato.tipo) perCat[m.categoria] = (perCat[m.categoria] || 0) + m.importo;
    });

    const macro = macroCategorie(stato.tipo);
    const coloreDi = {};
    macro.forEach(function (c) { coloreDi[c.nome] = c.colore; });
    const segmenti = Object.keys(perCat).filter(function (k) { return perCat[k] > 0; })
      .map(function (k) { return { nome: k, valore: perCat[k], colore: coloreDi[k] || 'rgba(235,235,245,.45)' }; })
      .sort(function (a, b) { return b.valore - a.valore; });

    const celle = macro.map(function (c, i) {
      const pos = posizioneCornice(i);
      const v = perCat[c.nome] || 0;
      const col = c.colore || '#FFFFFF';
      return '<button type="button" class="cella" data-azione="nuovo" data-cat="' + esc(c.nome) + '" style="grid-row:' + pos[0] + ';grid-column:' + pos[1] + '">' +
        '<span class="cella-icona" style="background:' + tinta(col, .132) + ';border-color:' + tinta(col, .14) + '"><span class="ms f" aria-hidden="true" style="color:' + esc(col) + '">' + esc(c.icona || 'category') + '</span></span>' +
        '<span class="cella-nome">' + esc(c.nome) + '</span>' +
        '<span class="cella-importo" style="color:' + (v ? esc(col) : 'var(--t3)') + '">' + (pronti ? euro(v) : '…') + '</span>' +
        '</button>';
    }).join('');

    const altro = stato.tipo === 'Entrata' ? 'Spese' : 'Entrate';
    let centro;
    if (pronti) {
      centro = '<span class="anello-etichetta">' + titolo + '</span>' +
        '<span class="anello-totale">' + euro(tot[stato.tipo]) + '</span>' +
        '<span class="anello-altro">' + altro + ' ' + euro(tot[stato.tipo === 'Entrata' ? 'Spesa' : 'Entrata']) + '</span>';
    } else if (movs && movs.errore) {
      centro = '<span class="anello-etichetta">Periodo non disponibile</span><span class="anello-altro">' + esc(messaggioPeriodo(movs.errore)) + '</span>' +
        '<button type="button" class="riprova" data-azione="riprova-periodo">Riprova</button>';
    } else {
      centro = '<span class="anello-etichetta">Carico il periodo…</span>';
    }

    $('#s-inserisci').innerHTML = '<div class="testata">' + testa +
      '<div class="mese">' +
        rigaPeriodo(per) +
      '</div>' +
      htmlSegmentato() + '</div>' +
      '<div class="scorre"><div class="cornice">' + celle +
        '<div class="anello">' + anello(segmenti, tot[stato.tipo]) + '<div class="anello-centro" role="button" tabindex="0" data-azione="scambia-tipo" aria-label="Passa a ' + TIPO_DOPO[stato.tipo] + '">' + centro + '</div></div>' +
      '</div>' +
      '<p class="suggerimento">Tocca una categoria per registrare ' + (stato.tipo === 'Entrata' ? 'un\'entrata' : 'una spesa') + '</p></div>';
  }

  /* ---------- Movimenti ---------- */

  const GIORNI_LUNGHI = ['Domenica', 'Lunedì', 'Martedì', 'Mercoledì', 'Giovedì', 'Venerdì', 'Sabato'];

  /** Intestazione del giorno: "Oggi, 21 novembre", "Ieri, 20 novembre", "Martedì 11 novembre" */
  function titoloGiorno(iso) {
    const d = dataDa(iso);
    const diff = Math.round((dataDa(isoOggi()) - d) / 86400000);
    const giorno = d.getDate() + ' ' + MESI_LUNGHI[d.getMonth()].toLowerCase();
    if (diff === 0) return 'Oggi, ' + giorno;
    if (diff === 1) return 'Ieri, ' + giorno;
    return GIORNI_LUNGHI[d.getDay()] + ' ' + giorno;
  }

  /** Importo con segno e due decimali: "−15,00 €", "+1.000,00 €" */
  function euroSegno(n) {
    const a = Math.abs(n);
    const intero = Math.trunc(a);
    const dec = String(Math.round((a - intero) * 100)).padStart(2, '0');
    return (n < 0 ? '−' : '+') + String(intero).replace(/\B(?=(\d{3})+(?!\d))/g, '.') + ',' + dec + ' €';
  }
  /** Importo con il segno per i totali: gli spostamenti non contano (restano soldi tuoi) */
  function segnato(m) { return m.tipo === 'Trasferimento' ? 0 : m.tipo === 'Entrata' ? m.importo : -m.importo; }

  /** Applica ricerca e filtri di tipo (tutte le spese / entrate), categoria, sottocategoria e conto */
  function filtra(lista) {
    const f = stato.filtri;
    const q = f.testo.trim().toLowerCase();
    return lista.filter(function (m) {
      if (f.tipo && m.tipo !== f.tipo) return false;
      if (f.contoA && (m.tipo !== 'Trasferimento' || m.contoA !== f.contoA)) return false;
      if (f.cat && m.categoria !== f.cat) return false;
      if (f.cat && f.sub !== null && (m.sottocategoria || '') !== f.sub) return false;
      if (f.conto && m.conto !== f.conto) return false;
      if (q && String(m.nota || '').toLowerCase().indexOf(q) < 0) return false;
      return true;
    });
  }

  function htmlRigaMov(m, futura) {
    if (m.tipo === 'Trasferimento') return htmlRigaSposta(m, futura);
    const info = {};
    ['Spesa', 'Entrata'].forEach(function (t) { macroCategorie(t).forEach(function (c) { info[t + '|' + c.nome] = c; }); });
    const c = info[m.tipo + '|' + m.categoria];
    const col = c ? (c.colore || '#FFFFFF') : '#8E8E93';
    const icona = c ? (c.icona || 'category') : 'category';
    const n = separaNota(m.nota);
    const titolo = n.testo || m.sottocategoria || m.categoria;
    const percorso = m.categoria + (m.sottocategoria ? ' › ' + m.sottocategoria : '');
    const unico = contiSpesa().length === 1 && contiSpesa()[0].nome === m.conto;
    const sotto = percorso + (m.conto && !unico ? ' · ' + m.conto : '');
    let stato_;
    if (futura) stato_ = '<span class="mov-stato futuro"><span class="ms" aria-hidden="true">event</span>' + esc(etichettaData(m.data).replace(/^(Oggi|Ieri|Domani), /, '').toLowerCase()) + '</span>';
    else if (m.inAttesa) stato_ = '<span class="mov-stato attesa"><span class="ms" aria-hidden="true">schedule</span>in attesa</span>';
    else stato_ = '<span class="mov-stato"><span class="ms" aria-hidden="true">cloud_done</span></span>';
    const modificabile = !!m.id;
    return '<div class="mov-scorre' + (modificabile ? '' : ' senza-id') + '" data-id="' + esc(m.id || '') + '">' +
      (modificabile ? '<div class="mov-azioni">' +
        '<button type="button" class="mov-az duplica" data-azione="duplica" data-id="' + esc(m.id) + '"><span class="ms" aria-hidden="true">content_copy</span>Duplica</button>' +
        '<button type="button" class="mov-az elimina" data-azione="elimina" data-id="' + esc(m.id) + '"><span class="ms" aria-hidden="true">delete</span><span class="mov-az-testo">Elimina</span></button>' +
      '</div>' : '') +
      '<button type="button" class="mov-riga' + (futura ? ' futura' : '') + (c ? '' : ' inattiva') + '" data-azione="modifica" data-id="' + esc(m.id || '') + '">' +
        '<span class="mov-icona" style="background:' + tinta(col, futura ? .084 : .108) + ';border-color:' + tinta(col, .14) + '"><span class="ms f" aria-hidden="true" style="color:' + esc(col) + '">' + esc(icona) + '</span></span>' +
        '<span class="mov-testo"><span class="mov-titolo"><span class="mov-titolo-t">' + esc(titolo) + '</span>' +
          n.tag.map(function (t) { return '<span class="mov-tag">' + esc(t) + '</span>'; }).join('') + '</span>' +
          '<span class="mov-sotto">' + esc(sotto) + '</span></span>' +
        '<span class="mov-destra"><span class="mov-importo' + (m.tipo === 'Entrata' ? ' entrata' : '') + '">' + euroSegno(segnato(m)) + '</span>' + stato_ + '</span>' +
      '</button></div>';
  }

  /** Stato a destra della riga: data futura, in attesa o inviato */
  function htmlStatoMov(m, futura) {
    if (futura) return '<span class="mov-stato futuro"><span class="ms" aria-hidden="true">event</span>' + esc(etichettaData(m.data).replace(/^(Oggi|Ieri|Domani), /, '').toLowerCase()) + '</span>';
    if (m.inAttesa) return '<span class="mov-stato attesa"><span class="ms" aria-hidden="true">schedule</span>in attesa</span>';
    return '<span class="mov-stato"><span class="ms" aria-hidden="true">cloud_done</span></span>';
  }

  /** Riga di uno spostamento: icona blu, "Da → A", importo grigio senza segno (fuori dai totali) */
  function htmlRigaSposta(m, futura) {
    const titolo = String(m.nota || '').trim() || m.contoA;
    const modificabile = !!m.id;
    return '<div class="mov-scorre' + (modificabile ? '' : ' senza-id') + '" data-id="' + esc(m.id || '') + '">' +
      (modificabile ? '<div class="mov-azioni">' +
        '<button type="button" class="mov-az duplica" data-azione="duplica" data-id="' + esc(m.id) + '"><span class="ms" aria-hidden="true">content_copy</span>Duplica</button>' +
        '<button type="button" class="mov-az elimina" data-azione="elimina" data-id="' + esc(m.id) + '"><span class="ms" aria-hidden="true">delete</span><span class="mov-az-testo">Elimina</span></button>' +
      '</div>' : '') +
      '<button type="button" class="mov-riga' + (futura ? ' futura' : '') + '" data-azione="modifica" data-id="' + esc(m.id || '') + '">' +
        '<span class="mov-icona" style="background:' + tinta(COLORE_SPOSTA, futura ? .084 : .108) + ';border-color:' + tinta(COLORE_SPOSTA, .14) + '"><span class="ms f" aria-hidden="true" style="color:' + COLORE_SPOSTA + '">swap_horiz</span></span>' +
        '<span class="mov-testo"><span class="mov-titolo"><span class="mov-titolo-t">' + esc(titolo) + '</span></span>' +
          '<span class="mov-sotto">' + esc(m.conto + ' → ' + m.contoA) + '</span></span>' +
        '<span class="mov-destra"><span class="mov-importo sposta">' + euroSegno(m.importo).slice(1) + '</span>' + htmlStatoMov(m, futura) + '</span>' +
      '</button></div>';
  }

  function htmlGruppo(titolo, totale, righe, classe, iconaTitolo) {
    return '<div class="giorno-testa"><span>' + (iconaTitolo ? '<span class="ms" aria-hidden="true">' + iconaTitolo + '</span>' : '') + esc(titolo) + '</span><span>' + (totale === null ? '' : euroSegno(totale)) + '</span></div>' +
      '<div class="mov-gruppo ' + classe + '">' + righe + '</div>';
  }

  /** Totale di un gruppo di righe; null se ci sono solo spostamenti (nessun totale da mostrare) */
  function totaleGruppo(lista) {
    if (lista.every(function (m) { return m.tipo === 'Trasferimento'; })) return null;
    return lista.reduce(function (t, m) { return t + segnato(m); }, 0);
  }

  const BLOCCO_RIGHE = 300;
  let limiteRighe = BLOCCO_RIGHE;

  function renderListaMovimenti() {
    const el = document.getElementById('mov-lista');
    if (!el) return;
    const per = stato.periodo;
    const movs = statoPeriodo(per);
    let html = '';

    // Avviso dei movimenti in attesa
    const n = stato.coda.length;
    if (n) {
      const errore = stato.coda.find(function (v) { return v.errore && v.tentativi; });
      html += '<div class="mov-avviso">' +
        '<span class="ms" aria-hidden="true">cloud_upload</span>' +
        '<span class="mov-avviso-testo">' + n + (n === 1 ? ' movimento in attesa di invio' : ' movimenti in attesa di invio') +
          (errore && navigator.onLine !== false ? '<span class="mov-avviso-errore">' + esc(errore.errore) + '</span>' : '') + '</span>' +
        '<button type="button" class="mov-invia" data-azione="invia"' + (stato.inviando ? ' disabled' : '') + '>' + (stato.inviando ? 'Invio…' : 'Invia ora') + '</button>' +
      '</div>';
    }

    // In programma: tutte le date future, quando il periodo mostrato arriva fino a oggi
    if (per.a >= isoOggi()) {
      const fut = filtra(movimentiDivisi().inProgramma).sort(function (a, b) { return a.data < b.data ? -1 : a.data > b.data ? 1 : 0; });
      if (fut.length) {
        const tot = totaleGruppo(fut);
        html += htmlGruppo('In programma', tot, fut.map(function (m) { return htmlRigaMov(m, true); }).join(''), 'programma', 'event_upcoming') +
          '<span class="mov-nota">Non entrano nei totali fino al giorno indicato.</span>';
      }
    }

    if (movs === 'carico') html += '<div class="segnaposto vetro">Carico i movimenti del periodo…</div>';
    else if (movs && movs.errore) html += '<div class="segnaposto vetro">Periodo non disponibile: ' + esc(messaggioPeriodo(movs.errore)) + '.' +
      '<div class="riga-pulsante" style="padding:12px 0 0"><button type="button" class="pulsante tinto-accento" data-azione="riprova-periodo">Riprova</button></div></div>';
    else {
      const lista = filtra(movs).sort(function (a, b) { return a.data < b.data ? 1 : a.data > b.data ? -1 : 0; });
      const giorni = [];
      lista.forEach(function (m) {
        const g = giorni[giorni.length - 1];
        if (g && g.data === m.data) g.m.push(m); else giorni.push({ data: m.data, m: [m] });
      });
      // Periodi lunghi (anno, tutto il periodo): si disegnano le righe a blocchi
      let righe = 0, tagliato = false;
      giorni.some(function (g) {
        if (righe >= limiteRighe) { tagliato = true; return true; }
        const tot = totaleGruppo(g.m);
        html += htmlGruppo(titoloGiorno(g.data), tot, g.m.map(function (m) { return htmlRigaMov(m, false); }).join(''), 'vetro');
        righe += g.m.length;
        return false;
      });
      if (tagliato) html += '<div class="riga-pulsante"><button type="button" class="pulsante vetro-leggero" data-azione="mostra-altri">Mostra altri movimenti (' + (lista.length - righe) + ')</button></div>';
      if (!giorni.length) {
        const filtrato = stato.filtri.tipo || stato.filtri.contoA || stato.filtri.cat || stato.filtri.sub !== null || stato.filtri.conto || stato.filtri.testo.trim();
        html += '<div class="segnaposto vetro">' + (filtrato ? 'Nessun movimento con questi filtri.' : 'Nessun movimento in questo periodo.') + '</div>';
      } else {
        html += '<p class="suggerimento">Tocca per modificare · scorri per duplicare o eliminare</p>';
      }
    }
    el.innerHTML = html;
  }

  function chipFiltro(azione, testo, attivo) {
    return '<button type="button" class="chip-filtro' + (attivo ? ' attivo' : ' vetro-leggero') + '" data-azione="' + azione + '">' +
      '<span>' + esc(testo) + '</span><span class="ms" aria-hidden="true">expand_more</span></button>';
  }

  function renderMovimenti() {
    const d = stato.dati;
    if (!d) {
      $('#s-movimenti').innerHTML = '<div class="testata"><h1 class="titolo">Movimenti</h1></div><div class="scorre"><div class="segnaposto vetro">' +
        (configurato(stato.config) ? 'Nessun movimento scaricato: apri <strong>Impostazioni</strong> e premi Sincronizza ora.' : 'Per iniziare collega l\'app a Bilanci API in <strong>Impostazioni</strong>.') + '</div></div>';
      return;
    }
    const f = stato.filtri;
    const cerca = document.getElementById('mov-cerca');
    // Se la ricerca è già sullo schermo non la si ridisegna (si perderebbe il fuoco)
    if (!cerca) {
      $('#s-movimenti').innerHTML = '<div class="testata"><h1 class="titolo mov-titolo-pagina">Movimenti</h1>' +
        '<label class="cerca vetro-leggero"><span class="ms" aria-hidden="true">search</span><span class="sr">Cerca</span>' +
          '<input id="mov-cerca" type="search" autocomplete="off" enterkeyhint="search" placeholder="Cerca nelle note" value="' + esc(f.testo) + '"></label>' +
        '<div class="filtri" id="mov-filtri"></div></div>' +
        '<div class="scorre" id="mov-lista"></div>';
    }
    document.getElementById('mov-filtri').innerHTML =
      chipFiltro('periodo', etichettaPeriodo(stato.periodo), true) +
      chipFiltro('filtro-cat', f.tipo ? ({ Spesa: 'Tutte le spese', Entrata: 'Tutte le entrate', Trasferimento: 'Tutti gli spostamenti' })[f.tipo] : (f.contoA || f.cat || 'Categoria'), !!(f.cat || f.tipo || f.contoA)) +
      // la sottocategoria si sceglie solo dopo la categoria
      (f.cat ? chipFiltro('filtro-sub', f.sub === null ? 'Sottocategoria' : (f.sub || 'Nessuna'), f.sub !== null) : '') +
      chipFiltro('filtro-conto', f.conto || 'Conto', !!f.conto);
    renderListaMovimenti();
  }

  /** Movimento visibile in Movimenti con questo ID (bootstrap, mesi scaricati, coda) */
  function trovaMovimento(id) {
    const tutti = movimentiTutti();
    let m = tutti.find(function (x) { return x.id === id; });
    if (!m) Object.keys(stato.periodi).some(function (k) {
      if (Array.isArray(stato.periodi[k])) m = applicaCoda(stato.periodi[k]).find(function (x) { return x.id === id; });
      return !!m;
    });
    return m || null;
  }

  function voceScelta(azione, valore, testo, sotto, scelto) {
    return '<button type="button" class="voce voce-scelta" data-azione="' + azione + '" data-valore="' + esc(valore) + '">' +
      '<span class="voce-testo"><span class="voce-titolo">' + esc(testo) + '</span>' + (sotto ? '<span class="voce-sotto">' + esc(sotto) + '</span>' : '') + '</span>' +
      (scelto ? '<span class="ms" aria-hidden="true" style="color:var(--accento)">check</span>' : '') + '</button>';
  }

  function apriFiltroCat() {
    const f0 = stato.filtri;
    let html = '<div class="lista vetro">' + voceScelta('scegli-cat', '', 'Tutte le categorie', null, !f0.cat && !f0.tipo && !f0.contoA) +
      voceScelta('scegli-cat', '*Spesa', 'Tutte le spese', null, f0.tipo === 'Spesa') +
      voceScelta('scegli-cat', '*Entrata', 'Tutte le entrate', null, f0.tipo === 'Entrata') +
      voceScelta('scegli-cat', '*Trasferimento', 'Tutti gli spostamenti', null, f0.tipo === 'Trasferimento') + '</div>';
    ['Spesa', 'Entrata'].forEach(function (t) {
      const ms = macroCategorie(t);
      if (!ms.length) return;
      html += '<span class="gruppo-titolo">' + (t === 'Spesa' ? 'Spese' : 'Entrate') + '</span><div class="lista vetro">' +
        ms.map(function (c) { return voceScelta('scegli-cat', c.nome, c.nome, null, stato.filtri.cat === c.nome); }).join('') + '</div>';
    });
    // Spostamenti per conto di arrivo ("a:" davanti al nome, per non confonderli con le categorie)
    const ci = contiInvestimento();
    if (ci.length) html += '<span class="gruppo-titolo">Spostamenti</span><div class="lista vetro">' +
      ci.map(function (c) { return voceScelta('scegli-cat', 'a:' + c.nome, c.nome, null, f0.contoA === c.nome); }).join('') + '</div>';
    apriPannello(testaPannello('category', 'Categoria') + '<div>' + html + '</div>');
  }

  /** Sottocategorie della categoria scelta: quelle attive, poi quelle non più attive trovate nei movimenti del periodo */
  function apriFiltroSub() {
    const f = stato.filtri;
    const cat = ['Spesa', 'Entrata'].map(function (t) { return macroCategorie(t); }).reduce(function (a, b) { return a.concat(b); }, [])
      .find(function (c) { return c.nome === f.cat; });
    const attive = cat ? cat.sub.slice() : [];
    const altre = [];
    let senza = false;
    const movs = movimentiDelPeriodo(stato.periodo);
    if (Array.isArray(movs)) movs.forEach(function (m) {
      if (m.categoria !== f.cat) return;
      if (!m.sottocategoria) senza = true;
      else if (attive.indexOf(m.sottocategoria) < 0 && altre.indexOf(m.sottocategoria) < 0) altre.push(m.sottocategoria);
    });
    altre.sort();
    let html = '<div class="lista vetro">' + voceScelta('scegli-sub', '*', 'Tutte le sottocategorie', null, f.sub === null) + '</div>' +
      '<span class="gruppo-titolo">' + esc(f.cat) + '</span><div class="lista vetro">' +
      attive.map(function (s) { return voceScelta('scegli-sub', s, s, null, f.sub === s); }).join('') +
      (senza ? voceScelta('scegli-sub', '', 'Nessuna', 'Movimenti senza sottocategoria', f.sub === '') : '') + '</div>';
    if (altre.length) html += '<span class="gruppo-titolo">Non più attive</span><div class="lista vetro">' +
      altre.map(function (s) { return voceScelta('scegli-sub', s, s, null, f.sub === s); }).join('') + '</div>';
    apriPannello(testaPannello('category', 'Sottocategoria') + '<div>' + html + '</div>');
  }

  function apriFiltroConto() {
    const nomi = [];
    contiSpesa().forEach(function (c) { nomi.push(c.nome); });
    const movs = movimentiDelPeriodo(stato.periodo);
    if (Array.isArray(movs)) movs.forEach(function (m) { if (m.conto && nomi.indexOf(m.conto) < 0) nomi.push(m.conto); });
    apriPannello(testaPannello('account_balance_wallet', 'Conto') + '<div class="lista vetro">' +
      voceScelta('scegli-conto', '', 'Tutti i conti', null, !stato.filtri.conto) +
      nomi.map(function (n) { return voceScelta('scegli-conto', n, n, null, stato.filtri.conto === n); }).join('') + '</div>');
  }

  /* ---------- Pannello Periodo ---------- */

  function tesseraPeriodo(o) {
    const scelta = o.scelta ? ' scelta' : ' vetro-leggero';
    const simbolo = o.numero
      ? '<span class="periodo-numero">' + o.numero + '</span>'
      : '<span class="ms" aria-hidden="true">' + o.icona + '</span>';
    const dentro = simbolo + '<span class="periodo-nome">' + esc(o.nome) + '</span>' + (o.sotto ? '<span class="periodo-sotto">' + esc(o.sotto) + '</span>' : '');
    if (o.input) return '<label class="tessera' + scelta + (o.largo ? ' larga' : '') + '">' + dentro + o.input + '</label>';
    return '<button type="button" class="tessera' + scelta + (o.largo ? ' larga' : '') + '" data-azione="' + o.azione + '"' + (o.tipo ? ' data-tipo="' + o.tipo + '"' : '') + '>' + dentro + '</button>';
  }

  function apriPeriodo() {
    const p = stato.periodo;
    const oggi = isoOggi();
    const sett = periodoDi('settimana'), mese = periodoDi('mese'), anno = periodoDi('anno');
    const dOggi = dataDa(oggi);
    apriPannello(
      '<div class="pannello-testa"><span class="nome periodo-titolo">Periodo</span>' +
        '<button type="button" class="tondo vetro-leggero" data-azione="chiudi" aria-label="Chiudi"><span class="ms" aria-hidden="true">close</span></button></div>' +
      '<div class="tessere">' +
        tesseraPeriodo({ azione: 'periodo-intervallo', icona: 'more_horiz', nome: "Seleziona l'intervallo", sotto: p.tipo === 'intervallo' ? etichettaPeriodo(p) : null, scelta: p.tipo === 'intervallo', largo: true }) +
        tesseraPeriodo({ azione: 'scegli-periodo', tipo: 'tutto', icona: 'all_inclusive', nome: 'Tutto il periodo', scelta: p.tipo === 'tutto' }) +
        tesseraPeriodo({ icona: 'calendar_month', nome: 'Seleziona un giorno', sotto: p.tipo === 'giorno' ? etichettaPeriodo(p) : null, scelta: p.tipo === 'giorno',
          input: '<input type="date" id="periodo-giorno-input" value="' + (p.tipo === 'giorno' ? p.da : oggi) + '" aria-label="Seleziona un giorno">' }) +
        tesseraPeriodo({ azione: 'scegli-periodo', tipo: 'settimana', numero: '7', nome: 'Settimana', sotto: etichettaPeriodo(sett), scelta: p.tipo === 'settimana' }) +
        tesseraPeriodo({ azione: 'scegli-periodo', tipo: 'oggi', numero: '1', nome: 'Oggi', sotto: dOggi.getDate() + ' ' + MESI_LUNGHI[dOggi.getMonth()].toLowerCase(), scelta: p.tipo === 'oggi' }) +
        tesseraPeriodo({ azione: 'scegli-periodo', tipo: 'anno', numero: '365', nome: 'Anno', sotto: etichettaPeriodo(anno), scelta: p.tipo === 'anno' }) +
        tesseraPeriodo({ azione: 'scegli-periodo', tipo: 'mese', numero: '30', nome: 'Mese', sotto: etichettaPeriodo(mese), scelta: p.tipo === 'mese' }) +
      '</div>'
    );
  }

  function apriIntervallo() {
    const p = stato.periodo;
    const da = p.tipo === 'tutto' ? isoDa(new Date(dataDa(isoOggi()).getFullYear(), 0, 1)) : p.da;
    const a = p.tipo === 'tutto' ? isoOggi() : p.a;
    apriPannello(
      testaPannello('date_range', 'Intervallo') +
      '<span class="campo-etichetta">Dal</span>' +
      '<label class="campo vetro"><span class="ms" aria-hidden="true">event</span><span class="sr">Dal</span><input id="int-da" type="date" value="' + da + '"></label>' +
      '<span class="campo-etichetta">Al</span>' +
      '<label class="campo vetro"><span class="ms" aria-hidden="true">event</span><span class="sr">Al</span><input id="int-a" type="date" value="' + a + '"></label>' +
      '<div id="int-esito" class="esito errore" hidden></div>' +
      '<button type="button" class="pulsante pieno" data-azione="applica-intervallo"><span class="ms" aria-hidden="true">check</span>Applica</button>'
    );
  }

  function applicaIntervallo() {
    const da = $('#int-da').value, a = $('#int-a').value;
    const e = $('#int-esito');
    if (!da || !a) { e.hidden = false; e.innerHTML = '<span class="ms f" aria-hidden="true">error</span><span>Scegli le due date</span>'; return; }
    if (da > a) { e.hidden = false; e.innerHTML = '<span class="ms f" aria-hidden="true">error</span><span>La prima data deve venire prima della seconda</span>'; return; }
    chiudiPannello();
    impostaPeriodo({ tipo: 'intervallo', da: da, a: a });
  }

  /* Scorrimento delle righe: verso sinistra mostra Duplica ed Elimina. */
  let scorriRiga = null;
  function chiudiRighe(tranne) {
    document.querySelectorAll('.mov-scorre.aperta').forEach(function (el) {
      if (el === tranne) return;
      el.classList.remove('aperta');
      el.querySelector('.mov-riga').style.transform = '';
      const e = el.querySelector('.elimina');
      if (e) { e.classList.remove('conferma'); e.querySelector('.mov-az-testo').textContent = 'Elimina'; }
    });
  }
  document.addEventListener('pointerdown', function (ev) {
    const w = ev.target.closest('.mov-scorre:not(.senza-id)');
    if (!w || ev.target.closest('.mov-azioni')) return;
    scorriRiga = { w: w, riga: w.querySelector('.mov-riga'), x0: ev.clientX, y0: ev.clientY, dx: 0, id: ev.pointerId, orizz: null, aperta: w.classList.contains('aperta') };
  });
  document.addEventListener('pointermove', function (ev) {
    const t = scorriRiga;
    if (!t || ev.pointerId !== t.id) return;
    const dx = ev.clientX - t.x0, dy = ev.clientY - t.y0;
    if (t.orizz === null && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) t.orizz = Math.abs(dx) > Math.abs(dy);
    if (!t.orizz) return;
    t.w.classList.add('scorrendo');
    t.dx = dx;
    const base = t.aperta ? -LARGHEZZA_AZIONI : 0;
    const x = Math.max(-LARGHEZZA_AZIONI - 20, Math.min(0, base + dx));
    t.riga.style.transition = 'none';
    t.riga.style.transform = 'translateX(' + x + 'px)';
  });
  const LARGHEZZA_AZIONI = 168;
  function fineScorriRiga(ev) {
    const t = scorriRiga;
    if (!t || ev.pointerId !== t.id) return;
    scorriRiga = null;
    t.w.classList.remove('scorrendo');
    if (!t.orizz) return;
    ignoraClick = true;
    setTimeout(function () { ignoraClick = false; }, 0);
    t.riga.style.transition = '';
    const apri = t.aperta ? t.dx < 40 : t.dx < -50;
    chiudiRighe(t.w);
    t.w.classList.toggle('aperta', apri);
    t.riga.style.transform = apri ? 'translateX(' + -LARGHEZZA_AZIONI + 'px)' : '';
  }
  document.addEventListener('pointerup', fineScorriRiga);
  document.addEventListener('pointercancel', fineScorriRiga);

  async function eliminaMovimento(id) {
    const m = trovaMovimento(id);
    if (!m) return;
    await accoda('delete', id, { data: m.data, tipo: m.tipo, conto: m.conto, categoria: m.categoria, sottocategoria: m.sottocategoria, importo: m.importo, nota: m.nota }, m.fonte);
    avviso('Movimento eliminato' + (navigator.onLine === false ? ' · in attesa di invio' : ''));
  }

  /* ---------- Pannello dal basso ---------- */

  let chiudiPannelloCb = null;

  /*
   * Tasto Indietro (Android): aprire un pannello aggiunge un passo alla cronologia, così Indietro chiude il
   * pannello invece di uscire dall'app. Un pannello che ne sostituisce un altro non aggiunge passi.
   */
  let passoPannello = false;   // c'è un passo nella cronologia per il pannello aperto
  let ignoraPop = false;       // il prossimo popstate l'ha chiesto chiudiPannello: va ignorato

  window.addEventListener('popstate', function () {
    if (ignoraPop) {
      ignoraPop = false;
      // Un pannello aperto mentre si toglieva il passo del precedente: il suo passo si aggiunge adesso
      if (!$('#pannello').hidden && !passoPannello) {
        history.pushState({ nummoPannello: true }, '');
        passoPannello = true;
      }
      return;
    }
    if (passoPannello && !$('#pannello').hidden) {
      passoPannello = false;
      chiudiPannello();
    }
  });

  function apriPannello(html, onChiudi) {
    const p = $('#pannello');
    p.classList.remove('mov', 'scegli-cat');
    if (p.hidden && !passoPannello && !ignoraPop) {
      history.pushState({ nummoPannello: true }, '');
      passoPannello = true;
    }
    p.innerHTML = '<div class="maniglia"><span></span></div>' + html;
    p.hidden = false;
    $('#scrim').hidden = false;
    document.body.style.overflow = 'hidden';
    chiudiPannelloCb = onChiudi || null;
    adattaPannello();
  }

  /** Se il pannello non ci sta nello schermo, lo compatta (prima un po', poi di più). */
  function adattaPannello() {
    const p = $('#pannello');
    if (p.hidden) return;
    p.classList.remove('compatto', 'compattissimo');
    p.style.setProperty('--largo', Math.min(1, (p.clientWidth - 32) / 366).toFixed(3)); // bolle: 4 per riga anche su schermi stretti
    distribuisciTag();
    if (p.scrollHeight > p.clientHeight + 1) p.classList.add('compatto');
    if (p.scrollHeight > p.clientHeight + 1) p.classList.add('compattissimo');
  }
  window.addEventListener('resize', adattaPannello);
  if (document.fonts) document.fonts.addEventListener('loadingdone', adattaPannello); // le larghezze dei tag dipendono dal font

  function chiudiPannello() {
    $('#pannello').hidden = true;
    $('#scrim').hidden = true;
    $('#pannello').innerHTML = '';
    document.body.style.overflow = '';
    const cb = chiudiPannelloCb; chiudiPannelloCb = null;
    if (cb) cb();
    // Chiuso con X, sfondo, Salva o una scelta: si toglie il passo aggiunto alla cronologia
    if (passoPannello) {
      passoPannello = false;
      ignoraPop = true;
      history.back();
    }
  }

  function testaPannello(icona, nome) {
    return '<div class="pannello-testa">' +
      '<span class="tondo tinto-accento"><span class="ms f" aria-hidden="true" style="color:var(--accento)">' + icona + '</span></span>' +
      '<span class="nome">' + esc(nome) + '</span>' +
      '<button type="button" class="tondo vetro-leggero" data-azione="chiudi" aria-label="Chiudi"><span class="ms" aria-hidden="true">close</span></button>' +
      '</div>';
  }

  /** Pannello Collegamento: indirizzo, chiave, dashboard; prova e salva. */
  function apriCollegamento() {
    const c = stato.config;
    apriPannello(
      testaPannello('link', 'Collegamento') +
      '<span class="campo-etichetta">Indirizzo di Bilanci API</span>' +
      '<label class="campo vetro"><span class="ms" aria-hidden="true">link</span><span class="sr">Indirizzo di Bilanci API</span>' +
        '<input id="f-url" type="url" inputmode="url" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="https://script.google.com/macros/s/…/exec" value="' + esc(c.url) + '"></label>' +
      '<span class="campo-etichetta">Chiave segreta</span>' +
      '<label class="campo vetro"><span class="ms" aria-hidden="true">key</span><span class="sr">Chiave segreta</span>' +
        '<input id="f-key" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="La chiave di API_KEY" value="' + esc(c.key) + '">' +
        '<button type="button" class="tondo" data-azione="mostra-chiave" aria-label="Mostra la chiave"><span class="ms" aria-hidden="true">visibility</span></button></label>' +
      '<span class="campo-etichetta">Indirizzo della dashboard (facoltativo)</span>' +
      '<label class="campo vetro"><span class="ms" aria-hidden="true">insights</span><span class="sr">Indirizzo della dashboard</span>' +
        '<input id="f-dash" type="url" inputmode="url" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="https://…" value="' + esc(c.dashboard) + '"></label>' +
      '<div id="f-esito" class="esito" hidden></div>' +
      '<div class="affiancati">' +
        '<button type="button" class="pulsante tinto-accento" data-azione="prova">Prova</button>' +
        '<button type="button" class="pulsante pieno" data-azione="salva-collegamento"><span class="ms" aria-hidden="true">check</span>Salva</button>' +
      '</div>'
    );
  }

  function leggiCampi() {
    return {
      url: $('#f-url').value.trim(),
      key: $('#f-key').value.trim(),
      dashboard: $('#f-dash').value.trim()
    };
  }

  function mostraEsito(ok, msg, inCorso) {
    const el = $('#f-esito');
    if (!el) return;
    el.hidden = false;
    el.className = 'esito' + (inCorso ? '' : ok ? ' ok' : ' errore');
    const icona = inCorso ? '<span class="ms gira" aria-hidden="true">progress_activity</span>'
      : '<span class="ms f" aria-hidden="true">' + (ok ? 'check_circle' : 'error') + '</span>';
    el.innerHTML = icona + '<span>' + esc(msg) + '</span>';
  }

  function controllaCampi(cfg) {
    const e = Api.controllaIndirizzo(cfg.url);
    if (e) return e;
    if (!cfg.key) return 'Manca la chiave segreta';
    if (cfg.dashboard && !/^https:\/\//.test(cfg.dashboard)) return "L'indirizzo della dashboard deve iniziare con https://";
    return null;
  }

  async function prova(cfg) {
    mostraEsito(true, 'Provo il collegamento…', true);
    try {
      const r = await Api.ping(cfg);
      mostraEsito(true, 'Collegato. Foglio dei movimenti: ' + r.foglio);
      return true;
    } catch (err) {
      mostraEsito(false, err.message);
      return false;
    }
  }

  async function azioneProva() {
    const cfg = leggiCampi();
    const e = controllaCampi(cfg);
    if (e) return mostraEsito(false, e);
    await prova(cfg);
  }

  async function azioneSalvaCollegamento() {
    const cfg = leggiCampi();
    const e = controllaCampi(cfg);
    if (e) return mostraEsito(false, e);
    const cambiato = cfg.url !== stato.config.url || cfg.key !== stato.config.key;
    salvaConfig(cfg);
    stato.config = cfg;
    if (!cambiato) { chiudiPannello(); render(); return; }
    // Indirizzo o chiave nuovi: si prova subito; anche se fallisce restano salvati
    const ok = await prova(cfg);
    if (ok) {
      chiudiPannello();
      aggiorna(false);
    } else {
      registraEsito(false, $('#f-esito').textContent);
      render();
    }
  }

  function apriCategorie() {
    const gruppi = ['Spesa', 'Entrata'].map(function (tipo) {
      const ms = macroCategorie(tipo);
      if (!ms.length) return '';
      return '<span class="gruppo-titolo">' + (tipo === 'Spesa' ? 'Spese' : 'Entrate') + '</span>' +
        '<div class="lista vetro">' + ms.map(function (m) {
          return '<div class="voce">' +
            '<span class="voce-icona" style="background:' + tinta(m.colore, .16) + '"><span class="ms f" aria-hidden="true" style="color:' + esc(m.colore || '#fff') + '">' + esc(m.icona || 'category') + '</span></span>' +
            '<span class="voce-testo"><span class="voce-titolo">' + esc(m.nome) + '</span>' +
            '<span class="voce-sotto">' + (m.sub.length ? esc(m.sub.join(' · ')) : 'Nessuna sottocategoria') + '</span></span>' +
            '</div>';
        }).join('') + '</div>';
    }).join('');
    apriPannello(testaPannello('category', 'Categorie') +
      '<div>' + gruppi + '<span class="gruppo-nota">Si cambiano nel foglio Categorie; poi Aggiorna dal foglio.</span></div>');
  }

  function apriConti() {
    const d = stato.dati;
    const conti = d.conti.slice().sort(function (a, b) { return a.ordine - b.ordine; });
    const htmlConti = conti.length ? conti.map(function (c) {
      return '<div class="voce"><span class="voce-testo"><span class="voce-titolo">' + esc(c.nome) + '</span>' +
        '<span class="voce-sotto">' + esc(c.tipo) + '</span></span>' +
        (c.predefinito ? '<span class="voce-destra">Predefinito</span>' : '') + '</div>';
    }).join('') : '<div class="voce"><span class="voce-sotto">Nessun conto attivo</span></div>';
    const htmlTag = d.tag.length ? d.tag.map(function (t) {
      return '<div class="voce"><span class="voce-testo"><span class="voce-titolo">' + esc(t.tag) + '</span>' +
        (t.etichetta ? '<span class="voce-sotto">' + esc(t.etichetta) + '</span>' : '') + '</span></div>';
    }).join('') : '<div class="voce"><span class="voce-sotto">Nessun tag attivo</span></div>';
    apriPannello(testaPannello('account_balance_wallet', 'Conti e tag') +
      '<div><span class="gruppo-titolo">Conti</span><div class="lista vetro">' + htmlConti + '</div>' +
      '<span class="gruppo-titolo">Tag</span><div class="lista vetro">' + htmlTag + '</div></div>');
  }

  /* ---------- Pannello Nuova spesa / Nuova entrata ---------- */

  const COLORE_CONTO = '#F0ABFC';
  const COLORE_SPOSTA = '#82B2FF'; // spostamenti tra conti (voce Sposta)
  const OPERATORI = '+−×÷';
  let ns = null; // stato del pannello aperto

  /** Calcolo dell'espressione del tastierino ("12,5+3×2") con precedenza di × e ÷. null se non valida. */
  function calcola(expr) {
    const t = String(expr).match(/(\d+(?:,\d*)?|,\d+|[+−×÷])/g);
    if (!t) return null;
    const out = [];
    let n = null;
    for (let i = 0; i < t.length; i++) {
      const x = t[i];
      if (OPERATORI.indexOf(x) >= 0) { out.push(x); continue; }
      n = parseFloat(x.replace(',', '.'));
      if (isNaN(n)) n = 0;
      const op = out[out.length - 1];
      if (op === '×' || op === '÷') {
        out.pop();
        const a = out.pop();
        if (op === '÷' && n === 0) return null;
        out.push(op === '×' ? a * n : a / n);
      } else out.push(n);
    }
    if (OPERATORI.indexOf(out[out.length - 1]) >= 0) out.pop(); // operatore finale ignorato
    let r = out[0];
    for (let i = 1; i < out.length; i += 2) r = out[i] === '+' ? r + out[i + 1] : r - out[i + 1];
    return typeof r === 'number' && isFinite(r) ? Math.round(r * 100) / 100 : null;
  }

  /** "1234,5+3" → "1.234,5 + 3" */
  function mostraEspressione(expr) {
    return expr.replace(/\d+/g, function (cifre, pos, tutto) {
      return tutto[pos - 1] === ',' ? cifre : cifre.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    }).replace(/([+−×÷])/g, ' $1 ');
  }

  function premiTasto(k) {
    let e = ns.expr;
    const numCorrente = (e.match(/[\d,]*$/) || [''])[0];
    if (k === 'canc') e = e.slice(0, -1);
    else if (OPERATORI.indexOf(k) >= 0) {
      if (!e) return;
      if (OPERATORI.indexOf(e.slice(-1)) >= 0) e = e.slice(0, -1);
      if (e.slice(-1) === ',') e = e.slice(0, -1);
      e += k;
    } else if (k === ',') {
      if (numCorrente.indexOf(',') >= 0) return;
      e += numCorrente ? ',' : '0,';
    } else {
      // al massimo due decimali e 7 cifre intere per numero
      const dec = numCorrente.split(',')[1];
      if (dec != null && dec.length >= 2) return;
      if (dec == null && numCorrente.replace(/^0+/, '').length >= 7) return;
      if (numCorrente === '0') e = e.slice(0, -1);
      e += k;
    }
    ns.expr = e;
    renderImporto();
  }

  /** Voci visibili del selettore: centro più fino a due per lato, lista circolare senza ripetizioni. */
  function vociSelettore(n, i) {
    const m = function (k) { return ((i + k) % n + n) % n; };
    return {
      l2: n >= 5 ? m(-2) : null,
      l1: n >= 3 ? m(-1) : null,
      r1: n >= 2 ? m(1) : null,
      r2: n >= 4 ? m(2) : null
    };
  }

  /** Voci del selettore a scorrimento: conto della spesa, o conti Da / A di Sposta */
  function listaSelettore(chi) {
    if (chi === 'da') return ns.contiDa;
    if (chi === 'a') return ns.contiA;
    return ns.conti.map(function (c) { return c.nome; });
  }

  function htmlSelettore(chi) {
    const lista = listaSelettore(chi);
    const conti = chi === 'da' || chi === 'a';
    const i = chi === 'da' ? ns.daIdx : chi === 'a' ? ns.aIdx : ns.contoIdx;
    const stc = conti ? stileConto(lista[i]) : null;
    const col = conti ? stc.colore : COLORE_CONTO;
    const icona = conti ? stc.icona : 'account_balance_wallet';
    const etichetta = { conto: 'Conto', da: 'Da', a: 'A' }[chi];
    const v = vociSelettore(lista.length, i);
    const lato = function (k, passo, livello) {
      return k == null ? '' : '<button type="button" class="sel-lato l' + livello + ' vetro-leggero" data-azione="scorri" data-sel="' + chi + '" data-passo="' + passo + '" tabindex="-1">' + esc(lista[k]) + '</button>';
    };
    return '<div class="sel" id="sel-' + chi + '" data-sel="' + chi + '" role="group" aria-label="' + etichetta + '">' +
      '<div class="sel-traccia">' +
        '<div class="sel-sx">' + lato(v.l2, -2, 2) + lato(v.l1, -1, 1) + '</div>' +
        '<div class="sel-centro" style="background:' + tinta(col, .156) + ';border-color:' + tinta(col, .14) + '">' +
          '<span class="sel-icona" style="background:' + tinta(col, .2) + '"><span class="ms f" aria-hidden="true" style="color:' + esc(col) + '">' + esc(icona) + '</span></span>' +
          '<span class="sel-testo"><span class="sel-etichetta">' + etichetta + '</span><span class="sel-valore">' + esc(lista[i]) + '</span></span>' +
        '</div>' +
        '<div class="sel-dx">' + lato(v.r1, 1, 1) + lato(v.r2, 2, 2) + '</div>' +
      '</div></div>';
  }

  /** Sottocategorie proposte per la categoria scelta; tiene quella del movimento se non è più attiva */
  function preparaSub(cat, subMov, haSub) {
    const subs = cat.sub.slice();
    if (haSub && subMov != null && subs.indexOf(subMov) < 0) subs.unshift(subMov);
    if (haSub && subMov == null && subs.length) subs.unshift(null);
    ns.subs = subs;
    // Niente preselezione: -1 = ancora da scegliere (con una sola voce la scelta è ovvia)
    ns.subIdx = haSub && subs.indexOf(subMov) >= 0 ? subs.indexOf(subMov) : (subs.length === 1 ? 0 : -1);
  }

  /* ---------- Bolle: scelta di sottocategoria e categoria ---------- */

  /** Icone delle sottocategorie: il foglio Categorie non le ha. Prima "Categoria|Sottocategoria", poi il solo nome. */
  const ICONE_SUB = {
    'Vestiti': 'checkroom', 'Scarpe': 'steps', 'Abbigliamento|Accessori': 'watch',
    'Telefono': 'call', 'Abbonamenti|Intrattenimento': 'live_tv', 'Cloud e app': 'cloud',
    'Carburante': 'local_gas_station', 'Assicurazione': 'verified_user', 'Bollo': 'receipt_long',
    'Manutenzione e revisione': 'build', 'Pedaggi e parcheggi': 'local_parking', 'Accessori': 'extension',
    'Multe': 'gavel', 'Acquisto': 'key',
    'Canoni e commissioni': 'credit_card', 'Imposte di bollo': 'approval', 'Commercialista': 'calculate',
    'Documenti': 'description', 'Investimenti': 'trending_up',
    'Luce': 'bolt', 'Gas': 'local_fire_department', 'Internet': 'wifi', 'Tari': 'delete',
    'Condominio ordinario': 'apartment', 'Condominio straordinario': 'construction', 'Manutenzione': 'handyman',
    'Arredamento': 'chair', 'Articoli per la casa': 'cleaning_services', 'Piante': 'potted_plant',
    'Spesa': 'shopping_basket', 'Pranzo fuori': 'lunch_dining', 'Cena fuori': 'dinner_dining', 'Colazione e merende': 'bakery_dining',
    'Tasse': 'receipt_long', 'Utenze': 'bolt', 'Pratiche affitto': 'contract',
    'Mezzi pubblici': 'directions_bus', 'Treni': 'train', 'Taxi e sharing': 'local_taxi',
    'Regali': 'redeem', 'Fiori': 'local_florist', 'Matrimoni ed eventi': 'celebration', 'Donazioni': 'volunteer_activism',
    'Visite': 'stethoscope', 'Medicine': 'medication', 'Cura personale': 'spa',
    'Abbonamenti': 'card_membership', 'Attività e ingressi': 'confirmation_number', 'Attrezzatura': 'sports_tennis',
    'Dispositivi': 'devices', 'Accessori e cavi': 'cable', 'Riparazioni': 'build',
    'Uscite': 'local_bar', 'Intrattenimento': 'sports_esports', 'Cinema e spettacoli': 'theaters',
    'Viaggi': 'flight', 'Weekend': 'luggage', 'Neve': 'downhill_skiing',
    'Mensilità': 'payments', 'Rimborsi': 'undo', 'Buoni pasto': 'lunch_dining', 'Welfare aziendale': 'volunteer_activism',
    'Canone': 'home', 'Rimborso condominio': 'apartment', 'Remunerazione liquidità': 'savings'
  };
  function iconaSub(cat, sub) {
    return sub == null ? 'block' : ICONE_SUB[cat.nome + '|' + sub] || ICONE_SUB[sub] || cat.icona || 'category';
  }

  /** Quante bolle per riga (nido d'ape, al massimo 4 per riga) */
  function righeBolle(n) {
    const note = { 5: [3, 2], 6: [3, 3], 8: [3, 2, 3], 9: [3, 3, 3], 10: [3, 4, 3] };
    if (n <= 4) return [n];
    if (note[n]) return note[n];
    const righe = [];
    for (let resto = n, k = 4; resto > 0; k = 7 - k) { righe.push(Math.min(k, resto)); resto -= k; }
    return righe;
  }

  /**
   * Posizione e diametro delle bolle, in unità --u (1 px, meno se il pannello si compatta).
   * x parte dal centro della riga, y dall'alto. La scelta è più grande e le vicine si spostano un po'.
   */
  function posizioniBolle(n, sel) {
    const D = 86, PX = 91, PY = 79;
    const righe = righeBolle(n);
    const punti = [];
    righe.forEach(function (k, riga) {
      // righe consecutive con lo stesso numero di bolle: sfalsate di mezzo passo
      const pari = (riga > 0 && righe[riga - 1] === k) || righe[riga + 1] === k;
      let sfalsa = pari ? (riga % 2 ? PX / 4 : -PX / 4) : 0;
      // ultima riga incompleta sotto 4-3-4…: resta sui posti del nido d'ape
      if (!pari && riga >= 2 && (righe[riga - 1] - k) % 2 === 0) sfalsa = -PX / 2;
      for (let i = 0; i < k; i++) punti.push({ x: sfalsa + (i - (k - 1) / 2) * PX, y: D / 2 + riga * PY, d: D });
    });
    const c = sel >= 0 ? { x: punti[sel].x, y: punti[sel].y } : null;
    if (c) punti.forEach(function (p, i) {
      if (i === sel) { p.d = 108; return; }
      const dx = p.x - c.x, dy = p.y - c.y, l = Math.hypot(dx, dy);
      p.d = l < 120 ? 78 : 82;
      if (l < 120) { p.x += dx / l * 5; p.y += dy / l * 5; }
    });
    return { punti: punti, alt: D + (righe.length - 1) * PY };
  }

  /** Voci mostrate nelle bolle: sottocategorie oppure, dopo un tocco sul nome in alto, tutte le categorie */
  function vociBolle() {
    if (ns.scegliCat) return { sel: ns.catIdx, voci: ns.cats.map(function (c) { return { nome: c.nome, icona: c.icona || 'category', colore: c.colore || '#FFFFFF' }; }) };
    const cat = ns.cats[ns.catIdx];
    return { sel: ns.subIdx, voci: ns.subs.map(function (s) { return { nome: s == null ? 'Nessuna' : s, icona: iconaSub(cat, s), colore: cat.colore || '#FFFFFF' }; }) };
  }

  function stileBolla(p, colore, scelta) {
    const u = function (v) { return 'calc(var(--u) * ' + v.toFixed(1) + ')'; };
    return 'left:calc(50% + var(--u) * ' + (p.x - p.d / 2).toFixed(1) + ');top:' + u(p.y - p.d / 2) + ';width:' + u(p.d) + ';height:' + u(p.d) +
      (scelta ? ';background:' + tinta(colore, .24) + ';border-color:' + tinta(colore, .55) : '');
  }

  function htmlBolle() {
    const v = vociBolle();
    const pos = posizioniBolle(v.voci.length, v.sel);
    return '<div class="bolle' + (v.sel >= 0 ? ' con-scelta' : '') + '" role="group" aria-label="' + (ns.scegliCat ? 'Categoria' : 'Sottocategoria') + '" style="height:calc(var(--u) * ' + pos.alt + ')">' +
      v.voci.map(function (x, i) {
        const on = i === v.sel;
        return '<button type="button" class="bolla' + (on ? ' scelta' : '') + '" data-azione="bolla" data-i="' + i + '" aria-pressed="' + on + '" style="' + stileBolla(pos.punti[i], x.colore, on) + '">' +
          '<span class="ms f" aria-hidden="true"' + (on ? ' style="color:' + esc(x.colore) + '"' : '') + '>' + esc(x.icona) + '</span>' +
          '<span class="bolla-nome">' + esc(x.nome) + '</span></button>';
      }).join('') + '</div>';
  }

  /** Aggiorna le bolle già a schermo senza ricrearle (nessuna animazione: sul telefono andava a scatti) */
  function aggiornaBolle() {
    const box = document.querySelector('#ns-bolle .bolle');
    if (!box) return;
    const v = vociBolle();
    const pos = posizioniBolle(v.voci.length, v.sel);
    box.classList.toggle('con-scelta', v.sel >= 0);
    box.querySelectorAll('.bolla').forEach(function (el, i) {
      const on = i === v.sel;
      el.classList.toggle('scelta', on);
      el.setAttribute('aria-pressed', on);
      el.style.cssText = stileBolla(pos.punti[i], v.voci[i].colore, on);
      el.querySelector('.ms').style.color = on ? v.voci[i].colore : '';
    });
  }

  const mancaSub = function () { return ns.subs.length > 0 && ns.subIdx < 0; };

  /** Testa del pannello: categoria, "Da scegliere" / "Modifica" / "Duplica" e pulsante Salva */
  function renderTestaCat() {
    const cat = ns.cats[ns.catIdx];
    const col = cat.colore || '#FFFFFF';
    const ic = document.getElementById('ns-cat-icona');
    ic.style.background = tinta(col, .132); ic.style.borderColor = tinta(col, .14);
    ic.innerHTML = '<span class="ms f" aria-hidden="true" style="color:' + esc(col) + '">' + esc(cat.icona || 'category') + '</span>';
    document.getElementById('ns-cat-nome').textContent = cat.nome;
    const boxTag = document.getElementById('ns-tag');
    if (boxTag) { // tag scelti con il colore della categoria, come le bolle
      boxTag.style.setProperty('--tag-fondo', tinta(col, .34));
      boxTag.style.setProperty('--tag-bordo', tinta(col, .75));
    }
    const manca = mancaSub();
    const sotto = document.getElementById('ns-cat-sotto');
    sotto.textContent = ns.scegliCat ? 'Scegli categoria' : manca ? 'Da scegliere' : ns.modo === 'modifica' ? 'Modifica' : ns.modo === 'duplica' ? 'Duplica' : '';
    sotto.classList.toggle('manca', manca && !ns.scegliCat);
    const b = document.querySelector('.cat-scelta');
    b.setAttribute('aria-expanded', !!ns.scegliCat);
    const salva = document.getElementById('ns-salva');
    salva.classList.toggle('manca', manca);
    salva.innerHTML = manca ? '<span class="ms f" aria-hidden="true">touch_app</span>Scegli la sottocategoria'
      : '<span class="ms" aria-hidden="true">check</span>' + (ns.modo === 'modifica' ? 'Salva modifiche' : 'Salva ' + (ns.tipo === 'Entrata' ? 'entrata' : 'spesa'));
  }

  /** Ridisegna le bolle da capo (cambio di categoria, elenco delle categorie aperto o chiuso) */
  function renderBolle() {
    $('#pannello').classList.toggle('scegli-cat', !!ns.scegliCat);
    document.getElementById('ns-bolle').innerHTML = ns.scegliCat || ns.subs.length ? htmlBolle() : '';
    renderTestaCat();
    adattaPannello();
  }

  function toccaBolla(i) {
    if (ns.scegliCat) {
      ns.scegliCat = false;
      if (i !== ns.catIdx) { ns.catIdx = i; preparaSub(ns.cats[i], null, false); }
      renderBolle();
    } else {
      ns.subIdx = i;
      aggiornaBolle();
      renderTestaCat();
    }
  }

  function scorriSelettore(chi, passo) {
    if (!ns || !passo) return;
    const n = listaSelettore(chi).length;
    if (n < 2) return;
    const giro = function (i) { return ((i + passo) % n + n) % n; };
    if (chi === 'da') ns.daIdx = giro(ns.daIdx);
    else if (chi === 'a') ns.aIdx = giro(ns.aIdx);
    else ns.contoIdx = giro(ns.contoIdx);
    const el = document.getElementById('sel-' + chi);
    if (el) el.outerHTML = htmlSelettore(chi);
  }

  function renderImporto() {
    const el = document.getElementById('ns-importo');
    if (!el) return;
    const e = ns.expr;
    const conOp = /[+−×÷]/.test(e);
    const r = calcola(e);
    const vuoto = !e;
    const testo = vuoto ? '0' : mostraEspressione(e);
    el.innerHTML =
      '<span class="importo-riga"><span class="importo-num' + (vuoto ? ' vuoto' : '') + (testo.length > 9 ? ' lungo' : '') + (testo.length > 14 ? ' lunghissimo' : '') + '">' + esc(testo) + '</span><span class="importo-euro">€</span></span>' +
      (conOp ? '<span class="importo-risultato">= ' + (r == null ? '–' : euro(r)) + '</span>' : '');
  }

  function renderData() {
    const el = document.getElementById('ns-data');
    if (!el) return;
    const futura = ns.data > isoOggi();
    el.classList.toggle('futura', futura);
    el.querySelector('.ms').textContent = futura ? 'event' : 'calendar_today';
    el.querySelector('.data-testo').textContent = etichettaData(ns.data);
    el.setAttribute('aria-label', 'Data: ' + etichettaData(ns.data) + (futura ? ', in programma' : '') + '. Cambia data');
  }

  function htmlTag() {
    const tags = (stato.dati && stato.dati.tag) || [];
    if (!tags.length) return '';
    return '<div class="tag-chip" id="ns-tag">' + tags.map(function (t) {
      const on = ns.tag.has(t.tag);
      return '<button type="button" class="chip ' + (on ? 'scelto' : 'vetro-leggero') + '" data-azione="tag" data-tag="' + esc(t.tag) + '" aria-pressed="' + on + '"' +
        (t.etichetta ? ' title="' + esc(t.etichetta) + '"' : '') + '>' +
        esc(t.tag) + '</button>';
    }).join('') + '</div>';
  }

  /**
   * Tag su meno righe possibile, nell'ordine del foglio e con righe di lunghezza simile.
   * Il numero di righe si calcola con i tag alla misura minima (.misura: margini interni e distanza ridotti);
   * lo spazio che avanza li riallarga fino a riempire la riga.
   */
  function distribuisciTag() {
    const box = document.getElementById('ns-tag');
    if (!box || !box.clientWidth) return;
    const chip = Array.from(box.querySelectorAll('.chip'));
    const largo = box.clientWidth, n = chip.length;
    chip.forEach(function (c) { c.style.flexBasis = ''; }); // via le larghezze della misura precedente
    box.classList.add('misura');
    const gap = parseFloat(getComputedStyle(box).columnGap) || 0;
    const w = chip.map(function (c) { return c.getBoundingClientRect().width; });
    box.classList.remove('misura');
    // migliore[i]: divisione dei primi i tag con meno righe e, a parità, con le righe più simili (somma dei quadrati)
    const migliore = [{ righe: 0, costo: 0, da: 0 }];
    for (let i = 1; i <= n; i++) {
      let somma = -gap;
      for (let j = i - 1; j >= 0; j--) {
        somma += w[j] + gap;
        if (somma > largo && j < i - 1) break;
        const righe = migliore[j].righe + 1, costo = migliore[j].costo + somma * somma, m = migliore[i];
        if (!m || righe < m.righe || (righe === m.righe && costo < m.costo)) migliore[i] = { righe: righe, costo: costo, da: j };
      }
    }
    const gruppi = [];
    for (let i = n; i > 0; i = migliore[i].da) gruppi.unshift(chip.slice(migliore[i].da, i));
    chip.forEach(function (c, i) { c.style.flexBasis = w[i].toFixed(1) + 'px'; });
    box.replaceChildren.apply(box, gruppi.map(function (g) {
      const r = document.createElement('div');
      r.className = 'tag-riga';
      r.append.apply(r, g);
      return r;
    }));
  }

  /** Pannello per una spesa nuova da Inserisci */
  /** Tocco al centro dell'anello: Spesa → Entrata → Sposta → Spesa */
  const TIPO_DOPO = { Spesa: 'Entrata', Entrata: 'Sposta', Sposta: 'Spesa' };

  /** Interruttore Spesa / Entrata / Sposta */
  function htmlSegmentato() {
    return '<div class="segmentato vetro-leggero" role="tablist">' +
      ['Spesa', 'Entrata', 'Sposta'].map(function (t) {
        return '<button type="button" role="tab" data-azione="tipo" data-tipo="' + t + '" aria-selected="' + (stato.tipo === t) + '"' + (stato.tipo === t ? ' class="attivo"' : '') + '>' + t + '</button>';
      }).join('') + '</div>';
  }

  /**
   * Inserisci con "Sposta": in alto i conti di investimento con quanto ci hai spostato nel periodo
   * (al netto di quello che ne è uscito), al centro l'anello con il totale spostato da Liquidità.
   */
  function renderSposta(testa, per, movs) {
    const pronti = Array.isArray(movs);
    const conti = contiInvestimento();
    const netto = {};
    if (pronti) movs.forEach(function (m) {
      if (m.tipo !== 'Trasferimento') return;
      netto[m.contoA] = (netto[m.contoA] || 0) + m.importo;
      netto[m.conto] = (netto[m.conto] || 0) - m.importo;
    });
    const n = conti.length;
    const largo = n <= 4 ? 12 / Math.max(n, 1) : 3; // colonne su 12
    let totale = 0;
    const segmenti = [];
    const celle = conti.map(function (c, i) {
      const v = Math.round((netto[c.nome] || 0) * 100) / 100;
      totale += v;
      const st = stileConto(c.nome);
      if (v > 0) segmenti.push({ nome: c.nome, valore: v, colore: st.colore });
      const riga = n <= 4 ? 1 : (i < 4 ? 1 : 4 + Math.floor((i - 4) / 4));
      const col = n <= 4 ? 1 + i * largo : 1 + (i % 4) * 3;
      return '<button type="button" class="cella" data-azione="nuovo-sposta" data-conto="' + esc(c.nome) + '" style="grid-row:' + riga + ';grid-column:' + col + ' / span ' + largo + '">' +
        '<span class="cella-icona" style="background:' + tinta(st.colore, .132) + ';border-color:' + tinta(st.colore, .14) + '"><span class="ms f" aria-hidden="true" style="color:' + esc(st.colore) + '">' + esc(st.icona) + '</span></span>' +
        '<span class="cella-nome">' + esc(c.nome) + '</span>' +
        '<span class="cella-importo" style="color:' + (v ? esc(st.colore) : 'var(--t3)') + '">' + (pronti ? euro(v) : '…') + '</span>' +
        '</button>';
    }).join('');
    totale = Math.round(totale * 100) / 100;
    let centro;
    if (pronti) {
      centro = '<span class="anello-etichetta">Spostati</span><span class="anello-totale">' + euro(totale) + '</span>' +
        '<span class="anello-altro">da ' + esc((contoPredefinito() || { nome: 'Liquidità' }).nome) + '</span>';
    } else if (movs && movs.errore) {
      centro = '<span class="anello-etichetta">Periodo non disponibile</span><span class="anello-altro">' + esc(messaggioPeriodo(movs.errore)) + '</span>' +
        '<button type="button" class="riprova" data-azione="riprova-periodo">Riprova</button>';
    } else {
      centro = '<span class="anello-etichetta">Carico il periodo…</span>';
    }
    const corpo = n
      ? '<div class="cornice cornice-conti">' + celle +
          '<div class="anello">' + anello(segmenti, segmenti.reduce(function (t, g) { return t + g.valore; }, 0)) +
          '<div class="anello-centro" role="button" tabindex="0" data-azione="scambia-tipo" aria-label="Passa a Spesa">' + centro + '</div></div>' +
        '</div><p class="suggerimento">Tocca un conto per spostare soldi</p>'
      : '<div class="segnaposto vetro">Nel foglio <strong>Conti</strong> non ci sono conti di investimento attivi: aggiungili (Tipo diverso da Spesa) e aggiorna dal foglio.</div>';
    $('#s-inserisci').innerHTML = '<div class="testata">' + testa + '<div class="mese">' + rigaPeriodo(per) + '</div>' + htmlSegmentato() + '</div>' +
      '<div class="scorre">' + corpo + '</div>';
  }

  function apriNuovo(nomeCat) {
    // Data proposta: oggi se il periodo mostrato contiene oggi, altrimenti il suo ultimo giorno
    const per = stato.periodo;
    const data = contieneOggi(per) || per.a > isoOggi() ? isoOggi() : per.a;
    apriMovimento({ modo: 'nuovo', tipo: stato.tipo, categoria: nomeCat, data: data });
  }

  /** "12.5" → "12,5" per il tastierino */
  function exprDa(importo) { return String(Math.round(importo * 100) / 100).replace('.', ','); }

  /** Separa la nota in testo e tag attivi: "Benzina #sh #altro" → { testo: 'Benzina #altro', tag: ['#sh'] } */
  function separaNota(nota) {
    const attivi = new Set(((stato.dati && stato.dati.tag) || []).map(function (t) { return t.tag; }));
    const tag = [], resto = [];
    String(nota || '').split(/\s+/).filter(Boolean).forEach(function (p) { (attivi.has(p) ? tag : resto).push(p); });
    return { testo: resto.join(' '), tag: tag };
  }

  /**
   * Pannello di un movimento.
   * o.modo: 'nuovo' (da Inserisci), 'modifica' o 'duplica' (da Movimenti, con o.mov).
   * Sottocategoria a bolle; un tocco sul nome in alto mostra le bolle di tutte le categorie.
   */
  function apriMovimento(o) {
    const mov = o.mov || null;
    const tipo = mov ? mov.tipo : o.tipo;
    const nomeCat = mov ? mov.categoria : o.categoria;
    const cats = macroCategorie(tipo).map(function (c) { return Object.assign({}, c, { sub: c.sub.slice() }); });
    let catIdx = cats.findIndex(function (c) { return c.nome === nomeCat; });
    if (catIdx < 0) {
      if (!mov) return;
      // Categoria non più attiva: resta scelta finché non la cambi
      cats.unshift({ nome: nomeCat, icona: 'category', colore: '#8E8E93', sub: [], inattiva: true });
      catIdx = 0;
    }
    const conti = contiSpesa().slice();
    if (mov && mov.conto && !conti.some(function (c) { return c.nome === mov.conto; })) conti.unshift({ nome: mov.conto, tipo: 'Spesa' });
    const pred = contoPredefinito();
    const contoIdx = mov ? Math.max(0, conti.findIndex(function (c) { return c.nome === mov.conto; })) : Math.max(0, conti.indexOf(pred));
    const nota = separaNota(mov ? mov.nota : '');
    ns = {
      modo: o.modo, id: o.modo === 'modifica' ? mov.id : null, fonte: o.modo === 'modifica' ? (mov.fonte || null) : null,
      tipo: tipo, cats: cats, catIdx: catIdx, conti: conti, contoIdx: contoIdx,
      expr: mov ? exprDa(mov.importo) : '', tag: new Set(nota.tag),
      data: o.modo === 'duplica' ? isoOggi() : (mov ? mov.data : o.data)
    };
    preparaSub(cats[catIdx], mov ? mov.sottocategoria : null, !!mov);
    const tasti = ['7', '8', '9', '÷', '4', '5', '6', '×', '1', '2', '3', '−', ',', '0', 'canc', '+'];
    const nomiOp = { '÷': 'Diviso', '×': 'Per', '−': 'Meno', '+': 'Più' };
    apriPannello(
      '<div class="pannello-testa">' +
        '<button type="button" class="cat-scelta" data-azione="cambia-cat" aria-expanded="false" title="Cambia categoria">' +
          '<span class="tondo" id="ns-cat-icona"></span>' +
          '<span class="cat-testo"><span class="cat-riga"><span id="ns-cat-nome"></span><span class="ms" aria-hidden="true">expand_more</span></span>' +
          '<span class="nome-modo" id="ns-cat-sotto"></span></span></button>' +
        '<label class="capsula-data vetro-leggero" id="ns-data"><span class="ms" aria-hidden="true">calendar_today</span><span class="data-testo"></span>' +
          '<input type="date" id="ns-data-input" value="' + ns.data + '" required></label>' +
        '<button type="button" class="tondo vetro-leggero" data-azione="chiudi" aria-label="Chiudi"><span class="ms" aria-hidden="true">close</span></button>' +
      '</div>' +
      '<div id="ns-bolle"></div>' +
      (conti.length >= 2 ? htmlSelettore('conto') : '') +
      '<div class="importo" id="ns-importo" aria-live="polite"></div>' +
      '<label class="campo vetro"><span class="ms" aria-hidden="true">edit_note</span><span class="sr">Nota</span>' +
        '<input id="ns-nota" type="text" autocomplete="off" enterkeyhint="done" placeholder="Nota" value="' + esc(nota.testo) + '"></label>' +
      htmlTag() +
      '<div class="tastierino">' + tasti.map(function (k) {
        if (k === 'canc') return '<button type="button" class="tasto vetro-leggero" data-tasto="canc" aria-label="Cancella"><span class="ms" aria-hidden="true">backspace</span></button>';
        const op = OPERATORI.indexOf(k) >= 0;
        return '<button type="button" class="tasto ' + (op ? 'op' : 'vetro-leggero') + '" data-tasto="' + k + '"' + (op ? ' aria-label="' + nomiOp[k] + '"' : '') + '>' + k + '</button>';
      }).join('') + '</div>' +
      '<button type="button" class="pulsante pieno" id="ns-salva" data-azione="salva-movimento"></button>',
      function () { ns = null; }
    );
    $('#pannello').classList.add('mov');
    renderImporto();
    renderData();
    renderBolle();
  }

  /** Pannello Sposta da Inserisci: da Liquidità (conto predefinito) verso il conto toccato */
  function apriNuovoSposta(contoA) {
    const per = stato.periodo;
    const data = contieneOggi(per) || per.a > isoOggi() ? isoOggi() : per.a;
    apriSposta({ modo: 'nuovo', contoA: contoA, data: data });
  }

  /**
   * Pannello di uno spostamento tra conti (riga Trasferimento nel foglio).
   * o.modo: 'nuovo' (con o.contoA), 'modifica' o 'duplica' (con o.mov). Niente categoria né tag.
   */
  function apriSposta(o) {
    const mov = o.mov || null;
    const nomi = contiTutti().map(function (c) { return c.nome; });
    const da = nomi.slice(), a = nomi.slice();
    // conti non più attivi del movimento: restano scelti finché non li cambi
    if (mov && mov.conto && da.indexOf(mov.conto) < 0) da.unshift(mov.conto);
    if (mov && mov.contoA && a.indexOf(mov.contoA) < 0) a.unshift(mov.contoA);
    const pred = contoPredefinito();
    const daNome = mov ? mov.conto : (pred ? pred.nome : da[0]);
    const aNome = mov ? mov.contoA : (o.contoA || (contiInvestimento()[0] || {}).nome);
    ns = {
      sposta: true, modo: o.modo, id: o.modo === 'modifica' ? mov.id : null, fonte: o.modo === 'modifica' ? (mov.fonte || null) : null,
      tipo: 'Trasferimento', contiDa: da, contiA: a,
      daIdx: Math.max(0, da.indexOf(daNome)), aIdx: Math.max(0, a.indexOf(aNome)),
      expr: mov ? exprDa(mov.importo) : '', tag: new Set(),
      data: o.modo === 'duplica' ? isoOggi() : (mov ? mov.data : o.data)
    };
    const tasti = ['7', '8', '9', '÷', '4', '5', '6', '×', '1', '2', '3', '−', ',', '0', 'canc', '+'];
    const nomiOp = { '÷': 'Diviso', '×': 'Per', '−': 'Meno', '+': 'Più' };
    apriPannello(
      '<div class="pannello-testa">' +
        '<span class="tondo" style="background:' + tinta(COLORE_SPOSTA, .132) + ';border:1px solid ' + tinta(COLORE_SPOSTA, .14) + '"><span class="ms f" aria-hidden="true" style="color:' + COLORE_SPOSTA + '">swap_horiz</span></span>' +
        '<span class="nome"><span>Sposta</span>' + (o.modo === 'nuovo' ? '' : '<span class="nome-modo">' + (o.modo === 'modifica' ? 'Modifica' : 'Duplica') + '</span>') + '</span>' +
        '<label class="capsula-data vetro-leggero" id="ns-data"><span class="ms" aria-hidden="true">calendar_today</span><span class="data-testo"></span>' +
          '<input type="date" id="ns-data-input" value="' + ns.data + '" required></label>' +
        '<button type="button" class="tondo vetro-leggero" data-azione="chiudi" aria-label="Chiudi"><span class="ms" aria-hidden="true">close</span></button>' +
      '</div>' +
      '<div class="sposta-conti">' + htmlSelettore('da') +
        '<span class="sposta-freccia ms" aria-hidden="true">south</span>' + htmlSelettore('a') + '</div>' +
      '<div class="importo" id="ns-importo" aria-live="polite"></div>' +
      '<label class="campo vetro"><span class="ms" aria-hidden="true">edit_note</span><span class="sr">Nota</span>' +
        '<input id="ns-nota" type="text" autocomplete="off" enterkeyhint="done" placeholder="Nota" value="' + esc(mov ? mov.nota || '' : '') + '"></label>' +
      '<div class="tastierino">' + tasti.map(function (k) {
        if (k === 'canc') return '<button type="button" class="tasto vetro-leggero" data-tasto="canc" aria-label="Cancella"><span class="ms" aria-hidden="true">backspace</span></button>';
        const op = OPERATORI.indexOf(k) >= 0;
        return '<button type="button" class="tasto ' + (op ? 'op' : 'vetro-leggero') + '" data-tasto="' + k + '"' + (op ? ' aria-label="' + nomiOp[k] + '"' : '') + '>' + k + '</button>';
      }).join('') + '</div>' +
      '<button type="button" class="pulsante pieno" data-azione="salva-movimento"><span class="ms" aria-hidden="true">check</span>' +
        (o.modo === 'modifica' ? 'Salva modifiche' : 'Salva spostamento') + '</button>',
      function () { ns = null; }
    );
    renderImporto();
    renderData();
  }

  async function azioneSalvaMovimento() {
    if (!ns) return;
    if (!ns.sposta && mancaSub()) {
      avviso('Scegli la sottocategoria', true);
      return;
    }
    const importo = calcola(ns.expr);
    if (importo == null || importo <= 0) {
      avviso(importo != null && importo < 0 ? "Il risultato è negativo: controlla l'operazione" : 'Inserisci un importo', true);
      return;
    }
    const testoNota = ($('#ns-nota').value || '').trim().replace(/\s+/g, ' ');
    let mov;
    if (ns.sposta) {
      const da = ns.contiDa[ns.daIdx], a = ns.contiA[ns.aIdx];
      if (!da || !a) { avviso('Nel foglio Conti mancano i conti per lo spostamento', true); return; }
      if (da === a) { avviso('Scegli due conti diversi', true); return; }
      mov = { data: ns.data, tipo: 'Trasferimento', conto: da, contoA: a, categoria: null, sottocategoria: null, importo: importo, nota: testoNota };
    } else {
      if (!ns.conti.length) { avviso('Nessun conto di spesa attivo nel foglio Conti', true); return; }
      const tags = ((stato.dati && stato.dati.tag) || []).map(function (t) { return t.tag; }).filter(function (t) { return ns.tag.has(t); });
      const cat = ns.cats[ns.catIdx];
      mov = {
        data: ns.data,
        tipo: ns.tipo,
        conto: ns.conti[ns.contoIdx].nome,
        categoria: cat.nome,
        sottocategoria: ns.subs.length ? ns.subs[ns.subIdx] : null,
        importo: importo,
        nota: [testoNota].concat(tags).filter(Boolean).join(' ')
      };
    }
    const futura = mov.data > isoOggi();
    const cosa = mov.tipo === 'Trasferimento' ? 'Spostamento' : mov.tipo === 'Entrata' ? 'Entrata' : 'Spesa';
    const modo = ns.modo, id = ns.id, fonte = ns.fonte;
    chiudiPannello();
    try {
      if (modo === 'modifica') await accoda('update', id, mov, fonte);
      else await salvaMovimento(mov);
    } catch (err) {
      avviso('Non salvata: ' + err.message, true);
      return;
    }
    const offline = navigator.onLine === false ? ' · in attesa di invio' : '';
    let msg;
    if (modo === 'modifica') msg = 'Modifiche salvate';
    else if (futura) msg = cosa + ' programmata per ' + etichettaData(mov.data).replace(/^\w+, /, '');
    else msg = cosa + ' salvata · ' + euro(importo);
    avviso(msg + offline);
  }

  /* Trascinamento dei selettori: il dito sposta la fila, al rilascio si avanza di tante voci quante ne ha percorse. */
  let trascina = null;
  let ignoraClick = false;
  document.addEventListener('pointerdown', function (ev) {
    const sel = ev.target.closest('.sel');
    if (!sel || !ns) return;
    trascina = { sel: sel, chi: sel.dataset.sel, x0: ev.clientX, dx: 0, traccia: sel.querySelector('.sel-traccia'), id: ev.pointerId };
  });
  document.addEventListener('pointermove', function (ev) {
    if (!trascina || ev.pointerId !== trascina.id) return;
    trascina.dx = ev.clientX - trascina.x0;
    if (Math.abs(trascina.dx) > 6) {
      trascina.traccia.style.transition = 'none';
      trascina.traccia.style.transform = 'translateX(' + trascina.dx + 'px)';
    }
  });
  function fineTrascina(ev) {
    if (!trascina || ev.pointerId !== trascina.id) return;
    const t = trascina; trascina = null;
    if (Math.abs(t.dx) <= 6) return;
    ignoraClick = true;
    setTimeout(function () { ignoraClick = false; }, 0);
    const passo = Math.max(-4, Math.min(4, -Math.round(t.dx / 80))) || (t.dx < 0 ? 1 : -1);
    scorriSelettore(t.chi, passo);
  }
  document.addEventListener('pointerup', fineTrascina);
  document.addEventListener('pointercancel', function (ev) {
    if (!trascina || ev.pointerId !== trascina.id) return;
    trascina.traccia.style.transform = '';
    trascina = null;
  });

  /* ---------- Eventi ---------- */

  document.addEventListener('click', function (ev) {
    if (ignoraClick) { ev.preventDefault(); return; }
    const tasto = ev.target.closest('[data-tasto]');
    if (tasto && ns) { premiTasto(tasto.dataset.tasto); return; }
    const el = ev.target.closest('[data-azione]');
    if (!el || el.disabled) return;
    const a = el.dataset.azione;
    if (a !== 'elimina' && a !== 'duplica') {
      // Un tocco altrove chiude le righe aperte; sulla riga aperta la chiude soltanto
      const aperta = el.closest('.mov-scorre.aperta');
      if (document.querySelector('.mov-scorre.aperta')) { chiudiRighe(); if (aperta) return; }
    }
    if (a === 'nuovo') apriNuovo(el.dataset.cat);
    else if (a === 'nuovo-sposta') apriNuovoSposta(el.dataset.conto);
    else if (a === 'modifica') {
      const m = el.dataset.id ? trovaMovimento(el.dataset.id) : null;
      if (m) (m.tipo === 'Trasferimento' ? apriSposta : apriMovimento)({ modo: 'modifica', mov: m });
      else avviso('Movimento senza ID: si può modificare solo nel foglio', true);
    }
    else if (a === 'duplica') { const m = trovaMovimento(el.dataset.id); chiudiRighe(); if (m) (m.tipo === 'Trasferimento' ? apriSposta : apriMovimento)({ modo: 'duplica', mov: m }); }
    else if (a === 'elimina') {
      if (!el.classList.contains('conferma')) { el.classList.add('conferma'); el.querySelector('.mov-az-testo').textContent = 'Conferma'; }
      else eliminaMovimento(el.dataset.id);
    }
    else if (a === 'invia') invia();
    else if (a === 'riprova-periodo') { dimenticaErroriPeriodi(); render(); }
    else if (a === 'mostra-altri') { limiteRighe += BLOCCO_RIGHE; renderListaMovimenti(); }
    else if (a === 'periodo') apriPeriodo();
    else if (a === 'periodo-sposta') impostaPeriodo(spostaPeriodo(stato.periodo, +el.dataset.passo));
    else if (a === 'scegli-periodo') { chiudiPannello(); impostaPeriodo(periodoDi(el.dataset.tipo)); }
    else if (a === 'periodo-giorno') apriGiorno();
    else if (a === 'periodo-intervallo') apriIntervallo();
    else if (a === 'applica-intervallo') applicaIntervallo();
    else if (a === 'filtro-cat') apriFiltroCat();
    else if (a === 'filtro-sub') apriFiltroSub();
    else if (a === 'filtro-conto') apriFiltroConto();
    else if (a === 'scegli-cat' || a === 'scegli-sub' || a === 'scegli-conto') {
      if (a === 'scegli-sub') stato.filtri.sub = el.dataset.valore === '*' ? null : el.dataset.valore;
      else {
        const k = a === 'scegli-cat' ? 'cat' : 'conto';
        let v = el.dataset.valore || null;
        if (k === 'cat') {
          // "*Spesa" / "*Entrata" / "*Trasferimento" = tutte le spese / entrate / tutti gli spostamenti;
          // "a:Conto" = spostamenti verso quel conto. Si escludono a vicenda con la categoria.
          const tipo = v && v.charAt(0) === '*' ? v.slice(1) : null;
          const contoA = v && v.slice(0, 2) === 'a:' ? v.slice(2) : null;
          if (tipo || contoA) v = null;
          stato.filtri.tipo = tipo;
          stato.filtri.contoA = contoA;
        }
        if (k === 'cat' && v !== stato.filtri.cat) stato.filtri.sub = null; // cambiando categoria si azzera la sottocategoria
        stato.filtri[k] = v;
      }
      limiteRighe = BLOCCO_RIGHE;
      chiudiPannello();
      render();
      const lista = document.getElementById('mov-lista');
      if (lista) lista.scrollTop = 0;
    }
    else if (a === 'tipo') { stato.tipo = el.dataset.tipo; render(); }
    else if (a === 'scambia-tipo') { stato.tipo = TIPO_DOPO[stato.tipo] || 'Spesa'; render(); }
    else if (a === 'bolla' && ns) toccaBolla(+el.dataset.i);
    else if (a === 'cambia-cat' && ns) { ns.scegliCat = !ns.scegliCat; renderBolle(); }
    else if (a === 'scorri') scorriSelettore(el.dataset.sel, +el.dataset.passo);
    else if (a === 'tag' && ns) {
      const t = el.dataset.tag;
      if (ns.tag.has(t)) ns.tag.delete(t); else ns.tag.add(t);
      const on = ns.tag.has(t);
      el.classList.toggle('scelto', on);
      el.classList.toggle('vetro-leggero', !on);
      el.setAttribute('aria-pressed', on);
    }
    else if (a === 'salva-movimento') azioneSalvaMovimento();
    else if (a === 'collegamento') apriCollegamento();
    else if (a === 'sincronizza' || a === 'aggiorna') aggiorna(false);
    else if (a === 'categorie') apriCategorie();
    else if (a === 'conti') apriConti();
    else if (a === 'chiudi') chiudiPannello();
    else if (a === 'prova') azioneProva();
    else if (a === 'salva-collegamento') azioneSalvaCollegamento();
    else if (a === 'mostra-chiave') {
      const f = $('#f-key');
      f.type = f.type === 'password' ? 'text' : 'password';
      el.querySelector('.ms').textContent = f.type === 'password' ? 'visibility' : 'visibility_off';
    }
  });

  // Data del movimento: il campo data è invisibile sopra la capsula; sul PC si apre il calendario con showPicker
  document.addEventListener('change', function (ev) {
    if (ev.target.id === 'periodo-giorno-input' && ev.target.value) {
      const g = ev.target.value === isoOggi() ? periodoDi('oggi') : periodoDi('giorno', ev.target.value);
      if (ev.target.value !== isoOggi()) g.tipo = 'giorno';
      chiudiPannello();
      impostaPeriodo(g);
      return;
    }
    if (ev.target.id === 'ns-data-input' && ns) {
      if (ev.target.value) ns.data = ev.target.value; else ev.target.value = ns.data;
      renderData();
    }
  });
  document.addEventListener('click', function (ev) {
    const inp = /^(ns-data-input|periodo-giorno-input|int-da|int-a)$/.test(ev.target.id) ? ev.target : null;
    if (inp && inp.showPicker) { try { inp.showPicker(); } catch (e) { /* già aperto */ } }
  });
  document.addEventListener('keydown', function (ev) {
    if (ev.key === 'Enter' && (ev.target.id === 'ns-nota' || ev.target.id === 'mov-cerca')) ev.target.blur();
  });
  document.addEventListener('input', function (ev) {
    if (ev.target.id === 'mov-cerca') { stato.filtri.testo = ev.target.value; renderListaMovimenti(); }
  });

  $('#scrim').addEventListener('click', chiudiPannello);
  document.addEventListener('keydown', function (ev) {
    if (ev.key === 'Escape' && !$('#pannello').hidden) chiudiPannello();
  });

  window.addEventListener('hashchange', function () { vaiA(location.hash.slice(1)); });
  window.addEventListener('online', function () { aggiorna(true); });
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') invia(); });
  window.addEventListener('offline', render);

  /* ---------- Avvio ---------- */

  async function avvio() {
    await caricaCache();
    if (!configurato(stato.config)) {
      // Prima apertura: si va dritti al collegamento
      if (location.hash !== '#impostazioni') history.replaceState(null, '', '#impostazioni');
      vaiA('impostazioni');
      apriCollegamento();
      return;
    }
    vaiA(location.hash.slice(1) || 'inserisci');
    aggiorna(true);
  }

  avvio();
})();
