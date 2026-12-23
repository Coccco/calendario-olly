(() => {
  const C = window.CONFIG;
  const $ = (id) => document.getElementById(id);
  // Ogni coppia ha il suo calendario: ?c=nome. Senza parametro è quello di Olly.
  const SLUG = (new URLSearchParams(location.search).get("c") || (C.DEFAULT_SLUG ?? "olly")).trim().toLowerCase();
  if (!SLUG) {
    // Sito senza calendario predefinito: serve il link personale.
    document.querySelector("#intro .intro-title").innerHTML = "Ti serve<br><em>il tuo link</em>";
    document.querySelector("#intro .kicker").textContent = "Calendario dell'avvento";
    for (const id of ["gift", "gift-hint", "code-form"]) document.getElementById(id).hidden = true;
    return;
  }
  const IS_DEFAULT = SLUG === "olly";
  const CODE_KEY = IS_DEFAULT ? "avvento-codice" : `avvento-codice-${SLUG}`;
  const SEEN_KEY = IS_DEFAULT ? "avvento-visti" : `avvento-visti-${SLUG}`;
  // Nomi: quelli di config.js per Olly, poi arrivano dal server per ogni calendario.
  const names = IS_DEFAULT
    ? { her: C.NOME_LEI, sign: C.FIRMA, intro: C.INTRO }
    : { her: "", sign: "", intro: C.INTRO };

  // Ordine "mescolato" delle caselle e forme del mosaico
  const ORDER = [24, 3, 11, 7, 21, 15, 1, 12, 18, 5, 4, 9, 20, 2, 14, 17, 6, 13, 8, 10, 22, 19, 16, 23];
  const SHAPE = { 24: "big", 11: "w2", 12: "w2", 10: "w2", 16: "w2", 6: "w2", 17: "w2", 4: "w2", 20: "w2", 9: "w2", 19: "w2", 5: "h2", 13: "h2", 21: "h2" };
  const GREEN = [11, 18, 4, 2, 13, 14], RED = [7, 15, 12, 20, 17, 10, 23], TARTAN = [8, 19];
  const ICON = { 11: "tree", 15: "mug", 12: "village", 21: "ornaments", 5: "holly", 20: "sprig", 6: "candycane", 10: "house", 16: "mountains", 1: "star", 13: "lantern", 18: "snowflake", 17: "pinecone", 14: "reindeer", 9: "stars", 3: "gift", 22: "candle" };

  const EMPTY = [
    ["💌", "La sorpresa di oggi si sta ancora incartando da sola… torna più tardi, ne vale la pena."],
    ["🤫", () => `Oggi la sorpresa è segreta anche per il calendario. Chiedi a ${names.sign || "lui"}, forse è in tasca sua.`],
    ["🫶", "Oggi niente pacchetto qui dentro: vale un abbraccio, da riscuotere appena vi vedete."],
    ["⭐", "Questa casella oggi custodisce solo una cosa: un bacio. Da ritirare di persona."],
    ["☕", "Il regalo di oggi è in viaggio. Nel frattempo, sappi che stai benissimo anche oggi."],
  ];

  const params = new URLSearchParams(location.search);
  const previewDate = params.get("preview");
  // Anteprima dentro l'admin: la pagina vera, con i dati del giorno mandati dall'editor.
  const EMBED = params.has("embed") && window.parent !== window;

  // ---------- caselle nuove, dal 25 dicembre ----------
  // Le 24 di dicembre 2026 hanno day = 1..24; una casella nuova ha day = AAAAMMGG (es. 20270214).
  const FIRST_EXTRA = 20261225;
  const MONTHS = ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"];
  const dateNum = (date) => Number(date.replaceAll("-", ""));
  const isExtra = (day) => day >= FIRST_EXTRA;
  const dayNum = (day) => (isExtra(day) ? day % 100 : day);
  const dayMonth = (day) => (isExtra(day) ? MONTHS[(Math.floor(day / 100) % 100) - 1] : "dicembre");
  const dayYear = (day) => (isExtra(day) ? Math.floor(day / 10000) : 2026);
  const dayLabel = (day) => `${dayNum(day)} ${dayMonth(day)}${dayYear(day) > 2026 ? " " + dayYear(day) : ""}`;
  // "14 feb", "14 feb ’27"
  const shortMonth = (day) => dayMonth(day).slice(0, 3) + (dayYear(day) > 2026 ? ` ’${dayYear(day) % 100}` : "");
  const extraDays = () => [...state.days.keys()].filter(isExtra).sort((a, b) => a - b);
  const canOpen = (day) => (isExtra(day) ? state.days.has(day) : day >= 1 && day <= state.unlocked);
  // le caselle che può aprire, in ordine: prima dicembre, poi le nuove
  const openable = () => [...Array.from({ length: Math.min(state.unlocked, 24) }, (_, i) => i + 1), ...extraDays()];
  const isAfter = () => !!state && dateNum(state.today) >= FIRST_EXTRA;
  const romeToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Rome", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

  let lastOpened = 0;
  let state = null; // { today, unlocked, days: Map }
  let fetchedAt = 0;
  let creds = {};   // { code } oppure { preview_date, token }

  const store = {
    get(k) { try { return localStorage.getItem(k); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch {} },
    del(k) { try { localStorage.removeItem(k); } catch {} },
  };

  // ---------- testi e neve ----------
  DECOR.mount();
  function applyNames() {
    $("tag-name").textContent = names.her;
    $("her-name").textContent = names.her;
    $("intro-text").textContent = names.intro;
    $("signature").textContent = names.sign;
    document.title = names.her ? `Per ${names.her} 🎁` : "Calendario dell'avvento 🎁";
    const t = document.querySelector('meta[name="apple-mobile-web-app-title"]');
    if (t) t.content = names.her ? `Per ${names.her}` : "Avvento";
  }
  applyNames();
  if (dateNum(romeToday()) >= FIRST_EXTRA) document.querySelector("#intro .kicker").hidden = true; // "Dicembre è arrivato"
  if (!IS_DEFAULT && C.DEFAULT_SLUG === undefined) {
    // App sulla schermata Home: deve riaprire questo calendario, non quello di Olly.
    const base = new URL("./", location.href).href;
    const link = document.querySelector('link[rel="manifest"]');
    if (link) {
      const m = {
        name: "Calendario dell'avvento", short_name: "Avvento", id: `./?c=${SLUG}`,
        start_url: `${base}?c=${SLUG}`, scope: base, display: "standalone",
        background_color: "#10261b", theme_color: "#10261b",
        icons: [
          { src: base + "icon-192.png", sizes: "192x192", type: "image/png" },
          { src: base + "icon-512.png", sizes: "512x512", type: "image/png", purpose: "any maskable" },
        ],
      };
      link.href = "data:application/manifest+json," + encodeURIComponent(JSON.stringify(m));
    }
  }
  if (!IS_DEFAULT) {
    fetch(`${C.SUPABASE_URL}/functions/v1/calendar`, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: C.SUPABASE_KEY, Authorization: `Bearer ${C.SUPABASE_KEY}` },
      body: JSON.stringify({ calendar: SLUG, info: true }),
    }).then((r) => (r.ok ? r.json() : null)).then((d) => {
      if (d && d.her_name && !names.her) { names.her = d.her_name; applyNames(); }
    }).catch(() => {});
  }

  const snow = document.querySelector(".snow");
  for (let i = 0; i < 26; i++) {
    const f = document.createElement("i");
    f.style.left = Math.random() * 100 + "%";
    f.style.setProperty("--s", 2 + Math.random() * 4 + "px");
    f.style.setProperty("--d", 9 + Math.random() * 12 + "s");
    f.style.setProperty("--delay", -Math.random() * 20 + "s");
    f.style.setProperty("--drift", (Math.random() * 80 - 40) + "px");
    snow.appendChild(f);
  }

  // ---------- server ----------
  async function fetchCalendar(body, token) {
    const res = await fetch(`${C.SUPABASE_URL}/functions/v1/calendar`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: C.SUPABASE_KEY,
        Authorization: `Bearer ${token || C.SUPABASE_KEY}`,
      },
      body: JSON.stringify({ ...body, calendar: SLUG }),
    });
    if (res.status === 404) throw new Error("calendario");
    if (res.status === 401) throw new Error("codice");
    if (!res.ok) throw new Error("server");
    const data = await res.json();
    fetchedAt = Date.now();
    if (data.calendar) {
      names.her = data.calendar.her_name || names.her;
      names.sign = data.calendar.signature || names.sign;
      names.intro = data.calendar.intro || names.intro;
      applyNames();
    }
    // Casella di oggi con un orario di apertura: all'ora giusta si apre da sola.
    clearTimeout(soonT);
    soonAt = data.soon ? fetchedAt + data.soon.opens_in * 1000 : 0;
    if (soonAt) soonT = setTimeout(openSoon, data.soon.opens_in * 1000 + 1500);
    return { ...data, days: new Map(data.days.map((d) => [d.day, d])) };
  }

  let soonT = 0, soonAt = 0;
  function openSoon() { if (soonAt && Date.now() >= soonAt) reload().catch(() => { soonT = setTimeout(openSoon, 15e3); }); }
  // telefono rimasto in tasca: i timer si fermano, quindi ricontrollo quando torna sulla pagina
  document.addEventListener("visibilitychange", () => { if (!document.hidden) openSoon(); });

  async function reload() {
    const { token, ...body } = creds;
    state = await fetchCalendar(body, token);
    render();
  }

  // ---------- intro ----------
  const gift = $("gift");
  gift.addEventListener("click", async () => {
    if (gift.classList.contains("open")) return;
    gift.classList.add("open");
    $("gift-hint").hidden = true;
    burst(gift.getBoundingClientRect(), 26);
    await wait(750);

    const saved = store.get(CODE_KEY);
    if (saved) {
      try {
        creds = { code: saved };
        await reload();
        return showCalendar();
      } catch (e) {
        if (e.message === "codice") store.del(CODE_KEY);
        else return showCodeForm("Il calendario non risponde. Riprova tra un attimo.");
      }
    }
    showCodeForm();
  });

  function showCodeForm(msg = "") {
    $("code-form").hidden = false;
    $("code-error").textContent = msg;
    $("code").focus();
  }

  $("code-form").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const btn = ev.submitter || ev.target.querySelector("button");
    const code = $("code").value;
    btn.disabled = true;
    $("code-error").textContent = "";
    try {
      creds = { code };
      await reload();
      store.set(CODE_KEY, code);
      showCalendar();
    } catch (e) {
      $("code-error").textContent = e.message === "codice"
        ? "Mmm, non è questa. Riprova 💭"
        : e.message === "calendario" ? "Questo calendario non esiste: controlla il link."
        : "Il calendario non risponde. Riprova tra un attimo.";
      const f = $("code-form");
      f.classList.remove("shake"); void f.offsetWidth; f.classList.add("shake");
    } finally {
      btn.disabled = false;
    }
  });

  function showCalendar() {
    setupNotify();
    mountCountdown();
    $("intro").hidden = true;
    $("calendar").hidden = false;
    document.body.classList.add("in-calendar");
    document.querySelector('meta[name="theme-color"]').content = "#2a0b12";
    window.scrollTo(0, 0);
    openFromLink();
  }

  // Link diretto a una casella: .../#giorno-3 (1-24) oppure #giorno-20270214.
  // È stampato nei QR del libretto: questo formato non va mai cambiato.
  function openFromLink() {
    const m = /^#giorno-(\d{1,8})$/.exec(location.hash);
    if (!m || !state) return;
    const day = Number(m[1]);
    history.replaceState(null, "", location.pathname + location.search); // una volta sola: chiudendo resta il calendario
    if (!canOpen(day)) return;
    const tile = document.querySelector(`.tile[data-day="${day}"]`);
    tile?.scrollIntoView({ block: "center" });
    onTile(day, tile);
  }
  window.addEventListener("hashchange", () => { if (!$("calendar").hidden && !$("surprise").open) openFromLink(); });

  // ---------- notifiche ----------
  const api = (body) => fetch(`${C.SUPABASE_URL}/functions/v1/calendar`, {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: C.SUPABASE_KEY, Authorization: `Bearer ${C.SUPABASE_KEY}` },
    body: JSON.stringify({ ...body, calendar: SLUG }),
  });
  const NOTIFY_KEY = `avvento-notifiche-${SLUG}`;
  const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  const b64 = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));

  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js?v=1").catch(() => {});

  async function subscribe() {
    const reg = await navigator.serviceWorker.ready;
    const sub = (await reg.pushManager.getSubscription())
      || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(C.VAPID_PUBLIC) });
    const res = await api({ action: "subscribe", code: creds.code, subscription: sub.toJSON(), page_url: location.href.split("#")[0] });
    if (!res.ok) throw new Error("server");
    store.set(NOTIFY_KEY, "1");
  }

  function setupNotify() {
    if (previewDate || !creds.code || !C.VAPID_PUBLIC || $("notify")) return;
    const box = el("div", "notify");
    box.id = "notify";
    const btn = el("button", "notify-btn", isAfter() ? "🔔 Avvisami quando c'è una nuova casella" : "🔔 Avvisami ogni mattina alle 8");
    btn.type = "button";
    const note = el("p", "notify-note");
    box.append(btn, note);
    $("grid").after(box); // in fondo, sotto le caselle

    const supported = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
    const done = () => { btn.hidden = true; note.textContent = isAfter() ? "🔔 Notifiche attive: ti avviso quando c'è una nuova casella." : "🔔 Notifiche attive: ti avviso alle 8 quando c'è una nuova casella."; };

    if (!supported) {
      if (isIOS && !standalone) {
        btn.hidden = true;
        note.innerHTML = (isAfter() ? "Vuoi un avviso per le caselle nuove?" : "Vuoi un avviso ogni mattina?") + " Tocca <b>Condividi</b> e poi <b>Aggiungi alla schermata Home</b>, poi apri il calendario dall'icona.";
      } else box.hidden = true;
      return;
    }
    if (Notification.permission === "denied") { box.hidden = true; return; }
    if (Notification.permission === "granted") {
      // Già consentite: rinnova l'iscrizione in silenzio (es. dopo un cambio di telefono).
      subscribe().then(done).catch(() => {});
      if (store.get(NOTIFY_KEY)) done();
    }
    btn.addEventListener("click", async () => {
      btn.disabled = true;
      try {
        const perm = await Notification.requestPermission();
        if (perm !== "granted") { box.hidden = true; return; }
        await subscribe();
        done();
        toast(isAfter() ? "Fatto! Ti avviso alla prossima casella 🔔" : "Fatto! Domattina alle 8 ti avviso 🔔");
      } catch {
        note.textContent = "Non sono riuscito ad attivarle, riprova più tardi.";
      } finally { btn.disabled = false; }
    });
  }

  // ---------- calendario ----------
  function seenSet() {
    try { return new Set(JSON.parse(store.get(SEEN_KEY) || "[]")); } catch { return new Set(); }
  }
  function markSeen(day) {
    if (previewDate) return;
    const s = seenSet(); s.add(day);
    store.set(SEEN_KEY, JSON.stringify([...s]));
    // Per il promemoria delle 20: oggi l'ha già aperta.
    if (creds.code) api({ action: "opened", day, code: creds.code }).catch(() => {});
  }

  function render() {
    const { unlocked, today } = state;
    const seen = previewDate ? new Set() : seenSet();
    const todayNum = today.startsWith("2026-12-") ? Number(today.slice(8)) : 0;
    const grid = $("grid");
    grid.textContent = "";

    ORDER.forEach((day, i) => {
      const t = document.createElement("button");
      t.type = "button";
      t.dataset.day = day;
      const color = TARTAN.includes(day) ? "c-tartan" : GREEN.includes(day) ? "c-green" : RED.includes(day) ? "c-red" : "c-cream";
      t.className = `tile ${SHAPE[day] || "sq"} ${color}`;
      t.style.setProperty("--i", i);
      if (ICON[day] && day !== 24) {
        t.classList.add("has-ico");
        t.insertAdjacentHTML("beforeend", DECOR.icon(ICON[day]));
      }
      const num = el("span", "num", day);
      if (SHAPE[day] || !ICON[day]) num.append(el("small", "mon", "dic"));
      t.append(el("span", "frame"), num);
      if (day === 24) {
        const bow = el("span", "ribbon-bow");
        bow.innerHTML = DECOR.bow();
        const holly = el("span", "holly");
        holly.innerHTML = DECOR.icon("holly");
        t.prepend(bow, holly);
        t.append(el("span", "label", "Natale"));
      }
      if (day > unlocked) {
        t.classList.add("locked");
        t.append(el("span", "lock"));
        t.setAttribute("aria-label", `${day} dicembre, ancora chiusa`);
        if (state.soon && state.soon.day === day) {
          t.querySelector(".label")?.remove();
          t.append(el("span", "label", `Ore ${state.soon.opens_at}`));
          t.setAttribute("aria-label", `${day} dicembre, si apre alle ${state.soon.opens_at}`);
        }
      } else {
        t.classList.add(seen.has(day) ? "seen" : "new");
        if (!seen.has(day)) t.append(el("span", "dot"));
        else if (day !== 24) {
          // casella già aperta: diventa un cartellino appeso
          const tag = el("span", "htag" + (day === lastOpened ? " swing" : ""));
          tag.append(el("b", "", day), el("i", "", "♡"));
          t.append(tag);
        }
        if (day === todayNum) {
          t.classList.add("today");
          if (day !== 24) t.append(el("span", "label", "Oggi"));
        }
        t.setAttribute("aria-label", `${day} dicembre, da aprire`);
      }
      t.addEventListener("click", () => onTile(day, t));
      grid.appendChild(t);
    });

    renderStatus(today, unlocked, seen);
    renderAfter(seen);
    // Prima del 1° dicembre: caselle sfocate con un lucchetto sopra.
    grid.classList.toggle("waiting", unlocked === 0);
    let lock = $("wait-lock");
    if (unlocked === 0 && !lock) {
      lock = el("div", "wait-lock"); lock.id = "wait-lock";
      const card = el("div", "wait-card");
      card.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4.5" y="10.5" width="15" height="10" rx="2.5"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/><circle cx="12" cy="15.2" r="1.3"/></svg>';
      card.append(el("strong", "", "Si apre il 1° dicembre"), el("span", "", "24 piccole sorprese ti aspettano ✨"));
      lock.append(card);
      grid.before(lock);
    } else if (unlocked > 0 && lock) lock.remove();
    requestAnimationFrame(() => grid.classList.add("no-pop"));
  }

  // Dal 25 dicembre: in alto le caselle nuove (la più recente per prima), sotto le 24 di dicembre.
  // Fino al 24 qui non succede niente: la pagina resta quella dell'avvento.
  const X_ICON = ["gift", "star", "mug", "stars", "house", "mountains", "sprig"];
  const X_COLOR = ["c-red", "c-green", "c-cream", "c-tartan", "c-cream", "c-green", "c-red"];
  // quante colonne (su 4) occupa ogni casella dopo la prima, senza lasciare buchi
  function extraSpans(n) {
    const out = [];
    for (let row = 0; out.length < n; row++) {
      const left = n - out.length;
      if (left === 1) out.push(4);
      else if (left === 2 || left === 4) out.push(2, 2);
      else out.push(...(row % 2 ? [1, 1, 2] : [2, 1, 1]));
    }
    return out;
  }
  function renderAfter(seen) {
    if (!isAfter()) return;
    const head = document.querySelector(".cal-head"), grid = $("grid");
    const texts = state.after || {};
    const put = (n, text) => { n.textContent = text; n.hidden = !text; };
    put(head.querySelector(".subtitle"), (texts.title || "").trim());
    put($("intro-text"), (texts.intro || "").trim());

    const all = extraDays();
    if (state.soon && isExtra(state.soon.day)) all.push(state.soon.day);
    all.reverse();
    let box = $("extra-grid");
    if (!box) {
      box = el("section", "grid extra");
      box.id = "extra-grid";
      box.setAttribute("aria-label", "Caselle nuove");
      const h = el("h2", "month-head", "Dicembre 2026");
      // il contatore delle 24 scende insieme a loro
      grid.before(box, h, document.querySelector(".cal-head .status"));
    }
    box.hidden = !all.length;
    box.textContent = "";
    const spans = extraSpans(all.length - 1);
    const todayN = dateNum(state.today);
    all.forEach((day, i) => {
      const soon = state.soon && state.soon.day === day;
      const t = el("button", "tile");
      t.type = "button";
      t.dataset.day = day;
      t.style.setProperty("--i", i);
      const k = all.length - 1 - i; // contata dalla più vecchia: aggiungendone altre, colore e disegno restano gli stessi
      if (i === 0) {
        t.classList.add("big", "hero");
        const bow = el("span", "ribbon-bow");
        bow.innerHTML = DECOR.bow();
        t.append(bow);
      } else {
        const span = spans[i - 1];
        t.classList.add(span === 1 ? "sq" : "w2", X_COLOR[k % X_COLOR.length]);
        if (span === 4) t.classList.add("w4");
        if (span > 1) t.classList.add("has-ico"); // nelle piccole il mese con l'anno riempie già la casella
        if (span > 1) t.insertAdjacentHTML("beforeend", DECOR.icon(X_ICON[k % X_ICON.length]));
      }
      const num = el("span", "num", dayNum(day));
      num.append(el("small", "mon", shortMonth(day)));
      t.append(el("span", "frame"), num);
      if (soon) {
        t.classList.add("locked");
        t.append(el("span", "lock"), el("span", "label", `Ore ${state.soon.opens_at}`));
        t.setAttribute("aria-label", `${dayLabel(day)}, si apre alle ${state.soon.opens_at}`);
      } else {
        t.classList.add(seen.has(day) ? "seen" : "new");
        if (!seen.has(day)) t.append(el("span", "dot"));
        else if (i > 0) {
          const tag = el("span", "htag" + (day === lastOpened ? " swing" : ""));
          tag.append(el("b", "", dayNum(day)), el("small", "", shortMonth(day)));
          t.append(tag);
        }
        if (day === todayN) { t.classList.add("today"); t.append(el("span", "label", "Oggi")); }
        t.setAttribute("aria-label", `${dayLabel(day)}, ${seen.has(day) ? "già aperta" : "da aprire"}`);
      }
      t.addEventListener("click", () => onTile(day, t));
      box.append(t);
    });
    requestAnimationFrame(() => box.classList.add("no-pop"));
  }

  // ---------- countdown natalizio ----------
  // A dicembre Roma è sempre UTC+1 (niente ora legale): bastano due date fisse.
  // Prima conta fino alla prima casella, poi fino a Natale. È solo un orologio:
  // cosa si apre lo decide sempre il server.
  const FIRST_DAY = Date.parse("2026-12-01T00:00:00+01:00");
  const XMAS = Date.parse("2026-12-25T00:00:00+01:00");
  const CD_END = Date.parse("2027-01-07T00:00:00+01:00"); // dopo l'Epifania "Buon Natale!" sparisce
  const CD_UNITS = [["giorno", "giorni", 864e5], ["ora", "ore", 36e5], ["minuto", "minuti", 6e4], ["secondo", "secondi", 1e3]];
  const LIGHTS = ["#e8473c", "#ffd98a", "#7fcf8f", "#f6eddc", "#ff8fa3"];
  let cd = null;

  function countdownNow() {
    // In anteprima admin il tempo è fermo a mezzogiorno del giorno scelto.
    return previewDate ? Date.parse(previewDate + "T12:00:00+01:00") : Date.now();
  }

  function lightsSvg() {
    // Un filo di lucine appeso a due festoni.
    let out = '<svg class="cd-lights" viewBox="0 0 320 30" aria-hidden="true"><path class="cd-wire" d="M2 4 Q81 26 160 6 Q239 26 318 4"/>';
    const q = (a, c, b, t) => (1 - t) * (1 - t) * a + 2 * (1 - t) * t * c + t * t * b;
    let k = 0;
    for (const [x0, x1] of [[2, 160], [160, 318]]) {
      for (const t of [0.14, 0.32, 0.5, 0.68, 0.86]) {
        const x = q(x0, (x0 + x1) / 2, x1, t), y = q(x0 === 2 ? 4 : 6, 26, x0 === 2 ? 6 : 4, t);
        const c = LIGHTS[k % LIGHTS.length];
        out += `<g class="cd-bulb" style="--c:${c};--d:${(k * 0.37) % 2.2}s" transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${((t - 0.5) * -40).toFixed(0)})"><rect x="-2" y="-1" width="4" height="3.5" rx="1"/><ellipse cy="7" rx="3.4" ry="5"/></g>`;
        k++;
      }
    }
    return out + "</svg>";
  }

  function mountCountdown() {
    if (cd) return;
    const box = el("section", "countdown");
    box.setAttribute("aria-label", "Conto alla rovescia");
    box.innerHTML = lightsSvg();
    const title = el("p", "cd-title");
    const row = el("div", "cd-row");
    const cells = CD_UNITS.map(() => {
      const u = el("div", "cd-unit");
      const n = el("b", "cd-n", "00"), l = el("small", "cd-l");
      u.append(n, l);
      row.append(u);
      return { n, l, v: null };
    });
    const note = el("p", "cd-note");
    box.append(title, row, note);
    document.querySelector(".cal-head").append(box);
    cd = { box, title, row, note, cells, target: 0, timer: 0 };
    tickCountdown();
    if (!previewDate) cd.timer = setInterval(tickCountdown, 1000);
  }

  function tickCountdown() {
    const now = countdownNow();
    const target = now < FIRST_DAY ? FIRST_DAY : XMAS;
    if (now >= CD_END) { cd.box.hidden = true; clearInterval(cd.timer); return; }
    if (now >= XMAS) {
      cd.box.classList.add("done");
      cd.title.textContent = "Buon Natale! 🎄";
      cd.note.textContent = "Il conto alla rovescia è finito: adesso si festeggia ✨";
      cd.row.hidden = true;
      clearInterval(cd.timer);
      return;
    }
    if (target !== cd.target) {
      // Passata la mezzanotte del 1° dicembre: si aprono le caselle da sole.
      if (cd.target === FIRST_DAY && state && state.unlocked === 0 && !previewDate) {
        setTimeout(() => reload().catch(() => {}), 1500 + Math.random() * 2000);
      }
      cd.target = target;
      cd.title.textContent = target === FIRST_DAY ? "La prima casella si apre tra" : "A Natale mancano";
    }
    let left = Math.max(0, target - now);
    const days = Math.floor(left / 864e5);
    cd.note.textContent = target === FIRST_DAY ? "Mezzanotte e si comincia 🎁"
      : days === 0 ? "È la vigilia! Ancora un pochino ✨"
      : days < 7 ? "Ci siamo quasi… 🎅" : "Una casella al giorno, fino a lì ❄️";
    CD_UNITS.forEach(([one, many, ms], i) => {
      const v = Math.floor(left / ms);
      left -= v * ms;
      const c = cd.cells[i];
      if (v === c.v) return;
      c.v = v;
      c.n.textContent = String(v).padStart(2, "0");
      c.l.textContent = v === 1 ? one : many;
      c.n.classList.remove("tick");
      void c.n.offsetWidth;
      c.n.classList.add("tick");
    });
  }

  // Contatore: anello che si riempie + 24 pallini (pieni = aperte, bordati = da aprire, spenti = ancora chiuse)
  function renderStatus(today, unlocked, seen) {
    const box = $("status").closest(".status");
    if (!(unlocked > 0)) {
      box.classList.remove("tally");
      $("status").textContent = statusText(today, unlocked, seen);
      return;
    }
    const n = [...seen].filter((d) => d <= unlocked).length;
    box.classList.add("tally");
    const r = 21, c = 2 * Math.PI * r;
    const dots = Array.from({ length: 24 }, (_, i) => `<i class="${seen.has(i + 1) && i + 1 <= unlocked ? "on" : i + 1 <= unlocked ? "ready" : ""}"></i>`).join("");
    $("status").innerHTML =
      `<span class="t-ring"><svg viewBox="0 0 50 50" aria-hidden="true"><circle cx="25" cy="25" r="${r}" class="t-bg"/><circle cx="25" cy="25" r="${r}" class="t-fg" stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - n / 24)}"/></svg><b>${n}</b></span>` +
      `<span class="t-txt"><span class="t-lbl">sorprese aperte</span><span class="t-dots">${dots}</span></span>`;
    box.setAttribute("aria-label", `${n} di 24 sorprese aperte`);
  }
  function statusText(today, unlocked, seen) {
    if (unlocked > 0) {
      const n = [...seen].filter((d) => d <= unlocked).length;
      return `${n} di 24 sorprese aperte`;
    }
    if (unlocked === 0) {
      const days = Math.round((Date.parse("2026-12-01") - Date.parse(today)) / 864e5);
      return days === 1 ? "Domani si apre la prima casella ✨" : `Mancano ${days} giorni alla prima casella ✨`;
    }
    if (unlocked >= 24) return today === "2026-12-24" ? "È la vigilia! Oggi si apre il regalo grande 🎄" : "Tutte le caselle sono aperte 🎄";
    return `Oggi è il ${unlocked} dicembre · ${unlocked === 1 ? "la prima casella è aperta" : unlocked + " caselle aperte"}`;
  }

  let opening = false;
  // ---------- suono all'apertura ----------
  // Il primo audio del giorno (es. un vocale) parte da solo quando lei apre la casella;
  // se non c'è, suonano dei campanellini leggeri. I browser lo permettono solo dopo un tocco,
  // quindi "sblocchiamo" l'audio subito, dentro il tocco, e lo facciamo partire dopo l'animazione.
  const SOUND_KEY = "avvento-suono";
  let soundOn = store.get(SOUND_KEY) !== "off";
  const voice = document.createElement("audio");
  voice.controls = true; voice.preload = "auto"; voice.setAttribute("playsinline", "");
  const SILENT = "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=";
  let actx = null, unlocked = false;

  function unlockAudio() {
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      if (actx.state === "suspended") actx.resume();
    } catch {}
    // se il lettore ha già il file del giorno, non sostituirlo col silenzio: basta il play() dentro il tocco
    if (!unlocked && !/^(https?|blob):/.test(voice.src)) {
      voice.src = SILENT;
      const p = voice.play();
      if (p) p.then(() => { unlocked = true; }).catch(() => {});
    }
  }

  function chime() {
    if (!actx || !soundOn) return;
    const t0 = actx.currentTime + 0.05;
    [1318.5, 1568, 1975.5, 2637].forEach((f, i) => {
      const o = actx.createOscillator(), g = actx.createGain();
      o.type = "sine"; o.frequency.value = f;
      const t = t0 + i * 0.11;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.12, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 1.1);
      o.connect(g).connect(actx.destination);
      o.start(t); o.stop(t + 1.2);
    });
  }

  function stopVoice() { try { voice.pause(); } catch {} }
  function detachVoice() { const w = voice.parentElement; if (w && w.classList.contains("aplayer")) w.remove(); else voice.remove(); }

  // ---------- lettore audio con onda (al posto dei controlli del browser) ----------
  const ICO = {
    play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z" fill="currentColor"/></svg>',
    pause: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" fill="currentColor"/></svg>',
    spotify: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="currentColor"/><path d="M6.5 9.2c3.8-1.1 8-.8 11.2 1M7.2 12.4c3.1-.9 6.4-.6 9.1.9M7.9 15.4c2.4-.6 4.9-.4 7 .7" fill="none" stroke="#fbf3e3" stroke-width="1.7" stroke-linecap="round"/></svg>',
    youtube: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="1.5" y="5" width="21" height="14" rx="4" fill="currentColor"/><path d="M10 9v6l5-3z" fill="#fbf3e3"/></svg>',
    maps: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 22s7-6.4 7-12a7 7 0 0 0-14 0c0 5.6 7 12 7 12z" fill="currentColor"/><circle cx="12" cy="10" r="2.6" fill="#fbf3e3"/></svg>',
    link: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
    out: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 5h5v5M19 5l-8 8M17 14v5H5V7h5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  };
  const fmtTime = (t) => (isFinite(t) && t > 0 ? `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}` : "0:00");
  function player(a, seed = "", title = "") {
    a.controls = false;
    const wrap = el("div", "aplayer");
    const btn = el("button", "ap-play"); btn.type = "button"; btn.setAttribute("aria-label", "Ascolta");
    const wave = el("div", "ap-wave");
    const time = el("span", "ap-time", "0:00");
    let h = 7; for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    const N = 38, bars = [];
    let prev = 0.5;
    for (let i = 0; i < N; i++) {
      h = (h * 1103515245 + 12345) >>> 0;
      prev = Math.min(1, Math.max(0.18, prev * 0.45 + ((h >>> 8) % 1000) / 1000 * 0.75));
      const b = el("i"); b.style.height = Math.round(prev * 100) + "%"; bars.push(b); wave.append(b);
    }
    wrap.append(btn, wave, time, a);
    if (a._ac) a._ac.abort();
    const ac = new AbortController(); a._ac = ac;
    const upd = () => {
      const p = a.duration && isFinite(a.duration) ? a.currentTime / a.duration : 0;
      bars.forEach((b, i) => b.classList.toggle("on", i / N < p));
      time.textContent = a.duration && isFinite(a.duration) ? `${fmtTime(a.currentTime)} / ${fmtTime(a.duration)}` : fmtTime(a.currentTime);
      btn.innerHTML = a.paused ? ICO.play : ICO.pause;
      wrap.classList.toggle("playing", !a.paused);
    };
    for (const e of ["timeupdate", "loadedmetadata", "durationchange", "play", "pause", "ended"]) a.addEventListener(e, upd, { signal: ac.signal });
    btn.addEventListener("click", () => {
      unlockAudio();
      if (a.paused) { document.querySelectorAll("#s-body audio").forEach((x) => x !== a && x.pause()); a.play().catch(() => {}); } else a.pause();
    });
    wave.addEventListener("click", (e) => {
      if (!a.duration || !isFinite(a.duration)) return;
      const r = wave.getBoundingClientRect();
      a.currentTime = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * a.duration;
    });
    upd();
    title = (title || "").trim();
    if (!title) return wrap;
    const box = el("div", "aplayer-box");
    box.append(el("p", "ap-title", "♪ " + title), wrap);
    return box;
  }

  // timbro postale (cerchio con cuore e linee ondulate)
  const POSTMARK = '<svg viewBox="0 0 130 70" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="2"><circle cx="35" cy="35" r="29"/><circle cx="35" cy="35" r="23" stroke-width="1.2"/><path d="M35 47c-9-6-11-11-11-14.5 0-3 2.3-5.2 5-5.2 2.6 0 4.6 1.6 6 3.6 1.4-2 3.4-3.6 6-3.6 2.7 0 5 2.2 5 5.2 0 3.5-2 8.5-11 14.5z"/><path d="M70 22c8-5 14 5 22 0s14 5 22 0 10 2 14 0M70 32c8-5 14 5 22 0s14 5 22 0 10 2 14 0M70 42c8-5 14 5 22 0s14 5 22 0 10 2 14 0M70 52c8-5 14 5 22 0s14 5 22 0"/></g></svg>';

  // ---------- link con anteprima (copertina e titolo presi dall'admin) ----------
  // copertina disegnata quando il link non ha un'immagine (vinile per la musica, icona per il resto)
  function decoCover(kind, music) {
    const cov = el("span", "lc-cover deco " + kind);
    cov.innerHTML = music
      ? '<svg viewBox="0 0 200 120" aria-hidden="true"><circle cx="100" cy="60" r="46" fill="#1d0c0c"/><circle cx="100" cy="60" r="40" fill="none" stroke="#3a2222" stroke-width="1"/><circle cx="100" cy="60" r="32" fill="none" stroke="#3a2222" stroke-width="1"/><circle cx="100" cy="60" r="24" fill="none" stroke="#3a2222" stroke-width="1"/><circle cx="100" cy="60" r="15" fill="#b3222a"/><circle cx="100" cy="60" r="3" fill="#f6ead2"/><path d="M60 30a46 46 0 0 1 20-14" stroke="#fff" stroke-opacity=".25" stroke-width="3" fill="none" stroke-linecap="round"/><g fill="#f1d9a4"><path d="M156 30v26a7 6 0 1 1-3-5V36l-12 3v22a7 6 0 1 1-3-5V33z"/><path d="M38 72v18a5 4.5 0 1 1-2.5-3.6V72z"/></g></svg>'
      : kind === "youtube"
        ? '<svg viewBox="0 0 200 120" aria-hidden="true"><rect x="62" y="30" width="76" height="56" rx="14" fill="#f6ead2"/><path d="M92 46v24l20-12z" fill="#b3222a"/></svg>'
        : kind === "link"
        ? '<svg viewBox="0 0 200 120" aria-hidden="true"><g fill="none" stroke="#f6ead2" stroke-width="9" stroke-linecap="round"><path d="M92 70a16 16 0 0 0 22.6 0l12-12a16 16 0 0 0-22.6-22.6l-4 4"/><path d="M108 50a16 16 0 0 0-22.6 0l-12 12a16 16 0 0 0 22.6 22.6l4-4"/></g></svg>'
        : '<svg viewBox="0 0 200 120" aria-hidden="true"><path d="M100 98s26-24 26-45a26 26 0 0 0-52 0c0 21 26 45 26 45z" fill="#f6ead2"/><circle cx="100" cy="53" r="10" fill="#b3222a"/></svg>';
    return cov;
  }

  function linkCard(d, info) {
    const url = d.link_url;
    let host = "", path = "";
    try { const u = new URL(url); host = u.hostname.replace(/^www\./, ""); path = u.pathname; } catch {}
    const kind = /spotify\./.test(host) ? "spotify" : /youtu\.?be/.test(host) ? "youtube"
      : /maps/.test(host + path) ? "maps" : "link";
    const media = kind === "spotify" || kind === "youtube" || /vimeo|soundcloud/.test(host);
    const a = el("a", "lcard " + (info && info.image ? "big " : "") + kind);
    const music = kind === "spotify" || /playlist|canzon|music|song|brano|album|🎶|🎵/i.test((d.link_label || "") + " " + ((info && info.title) || "") + " " + url);
    a.href = url; a.target = "_blank"; a.rel = "noopener";
    const prov = { spotify: "Spotify", youtube: "YouTube", maps: "Mappa" }[kind] || (info && info.provider) || host;
    const title = d.link_label || (info && info.title) || "Apri il link ✨";
    const sub = d.link_label && info && info.title && info.title !== d.link_label && info.title !== "Spotify" ? info.title : "";
    if (info && info.image) {
      const cov = el("span", "lc-cover");
      const img = document.createElement("img");
      img.src = info.image; img.alt = ""; img.loading = "lazy"; img.referrerPolicy = "no-referrer";
      img.onerror = () => { cov.remove(); a.classList.remove("big"); };
      cov.append(img);
      a.append(cov);
    }
    const row = el("span", "lc-row");
    const icon = el("span", "lc-icon"); icon.innerHTML = ICO[kind] || ICO.link;
    const text = el("span", "lc-text");
    text.append(el("small", "", prov));
    text.append(el("strong", "", title));
    if (sub) text.append(el("span", "lc-sub", sub));
    const go = el("span", "lc-go"); go.innerHTML = media ? ICO.play : ICO.out;
    row.append(icon, text, go);
    a.append(row);
    return a;
  }

  // Mette il lettore audio del giorno nella sorpresa e, se il suono è attivo, lo fa partire.
  function playDaySound(audioFile, box, silent = false) {
    stopVoice();
    if (silent) {
      detachVoice();
    } else if (audioFile && audioFile.url) {
      voice.src = audioFile.url;
      box.prepend(player(voice, audioFile.name || audioFile.url, audioFile.caption));
      if (soundOn && !EMBED) voice.play().catch(() => {});
    } else {
      detachVoice(); // niente campanellini all'apertura
    }
  }

  function renderSoundBtn() {
    const b = $("s-sound");
    b.textContent = soundOn ? "🔊" : "🔇";
    b.setAttribute("aria-label", soundOn ? "Togli il suono" : "Metti il suono");
  }
  $("s-save").addEventListener("click", () => saveCard(currentDay));
  $("s-sound").addEventListener("click", () => {
    soundOn = !soundOn;
    store.set(SOUND_KEY, soundOn ? "on" : "off");
    renderSoundBtn();
    if (!soundOn) stopVoice();
    else { unlockAudio(); if (voice.isConnected && voice.src.startsWith("http")) voice.play().catch(() => {}); }
  });
  renderSoundBtn();

  async function onTile(day, tile) {
    if (opening) return;
    if (canOpen(day)) unlockAudio();
    if (!canOpen(day) && (Date.now() - fetchedAt > 60e3 || (soonAt && Date.now() >= soonAt))) {
      try { await reload(); } catch {}
      if (canOpen(day)) return onTile(day, document.querySelector(`.tile[data-day="${day}"]`) || tile);
    }
    if (!canOpen(day)) {
      const early = state.soon && state.soon.day === day; // è il suo giorno, ma non ancora l'ora
      if (early) {
        opening = true;
        try { await playStuck(tile, day); } catch {}
        opening = false;
      }
      tile.classList.remove("shake"); void tile.offsetWidth; tile.classList.add("shake");
      if (early && state.soon) {
        toast((state.soon.text || "").trim() || `Si apre alle ${state.soon.opens_at}`);
        return;
      }
      if (isExtra(day)) return;
      const left = day - (state.soon ? state.soon.day : state.unlocked);
      toast(left === 1 && (state.unlocked > 0 || state.soon)
        ? `Questa si apre domani. Resisti ancora un po' 🤫`
        : `Si apre il ${day} dicembre. Niente sbirciatine 🤫`);
      return;
    }
    // i link ai file scadono: se è passato tanto tempo, ricarica prima.
    // Sorpresa con sfida: ricarico sempre, magari nel frattempo l'ha sbloccata lui.
    if (Date.now() - fetchedAt > 2 * 3600e3 || (isLockedDay(day) && !EMBED && Date.now() - fetchedAt > 5e3)) {
      try { await reload(); } catch {}
    }
    opening = true;
    try { if (tile) await playOpening(tile, day); } catch {}
    opening = false;
    openSurprise(day);
    if (isLockedDay(day)) return;
    markSeen(day);
    if (!tile) return;
    tile.classList.remove("new"); tile.classList.add("seen");
    tile.querySelector(".dot")?.remove();
  }

  // Animazione: il fiocco si scioglie, la casella si solleva, luce calda, si apre la lettera
  async function playOpening(tile, day) {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const r = tile.getBoundingClientRect();
    const color = ["c-cream", "c-red", "c-green"].find((c) => tile.classList.contains(c)) || "c-cream";
    const ov = el("div", "opener");
    const glow = el("div", "op-glow");
    const card = el("div", `op-card ${color}`);
    card.append(el("span", "op-num", dayNum(day)));
    const bow = el("span", "op-bow");
    bow.innerHTML = DECOR.bow();
    card.append(bow);
    Object.assign(card.style, { left: r.left + "px", top: r.top + "px", width: r.width + "px", height: r.height + "px" });

    const env = el("div", "op-env");
    const letter = el("div", "op-letter");
    letter.append(el("span", "", dayLabel(day)), el("b", "", "Per " + names.her));
    const flap = el("div", "op-flap");
    const seal = el("i", "op-seal");
    env.append(el("div", "op-back"), letter, el("div", "op-front"), flap, seal);
    ov.append(glow, card, env);
    document.body.append(ov);
    tile.style.visibility = "hidden";

    const ease = "cubic-bezier(.3,.9,.3,1)";
    ov.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300, fill: "forwards" });
    // 1. il fiocco si scioglie
    await bow.animate([
      { transform: "translate(-50%,-55%) scale(1) rotate(0)", opacity: 1 },
      { transform: "translate(-50%,-75%) scale(1.25) rotate(-8deg)", opacity: 1, offset: .4 },
      { transform: "translate(-50%,-160%) scale(.6) rotate(25deg)", opacity: 0 },
    ], { duration: 650, easing: "ease-in", fill: "forwards" }).finished;
    // 2. la casella si solleva al centro
    const size = Math.min(220, innerWidth * .55);
    const dx = innerWidth / 2 - (r.left + r.width / 2), dy = innerHeight / 2 - (r.top + r.height / 2);
    const sc = size / Math.max(r.width, r.height);
    glow.animate([{ transform: "translate(-50%,-50%) scale(.2)", opacity: 0 }, { transform: "translate(-50%,-50%) scale(1)", opacity: 1 }], { duration: 900, easing: "ease-out", fill: "forwards" });
    await card.animate([
      { transform: "translate(0,0) scale(1)", boxShadow: "0 6px 14px rgba(0,0,0,.4)" },
      { transform: `translate(${dx}px,${dy}px) scale(${sc}) rotate(-2deg)`, boxShadow: "0 30px 60px rgba(0,0,0,.55)" },
    ], { duration: 650, easing: ease, fill: "forwards" }).finished;
    // 3. diventa una lettera
    card.animate([{ opacity: 1 }, { opacity: 0, transform: `translate(${dx}px,${dy}px) scale(${sc * .8}) rotate(-2deg)` }], { duration: 300, fill: "forwards" });
    await env.animate([{ opacity: 0, transform: "translate(-50%,-40%) scale(.85)" }, { opacity: 1, transform: "translate(-50%,-50%) scale(1)" }], { duration: 380, easing: ease, fill: "forwards" }).finished;
    // 4. si apre la busta e la lettera esce
    seal.animate([{ opacity: 1, transform: "scale(1)" }, { opacity: 0, transform: "scale(1.4)" }], { duration: 250, fill: "forwards" });
    await flap.animate([{ transform: "rotateX(0)" }, { transform: "rotateX(180deg)" }], { duration: 450, easing: "ease-in-out", fill: "forwards" }).finished;
    flap.style.zIndex = 0;
    burst(env.getBoundingClientRect(), 22);
    await letter.animate([{ transform: "translateY(0)" }, { transform: "translateY(-62%)" }], { duration: 550, easing: ease, fill: "forwards" }).finished;
    await wait(150);
    ov.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 350, fill: "forwards" }).finished.then(() => ov.remove());
    tile.style.visibility = "";
  }

  // Troppo presto: il pacco viene avanti, il fiocco tira due volte ma non si scioglie,
  // scatta il lucchetto e il pacco torna al suo posto.
  async function playStuck(tile, day) {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const r = tile.getBoundingClientRect();
    const color = ["c-cream", "c-red", "c-green"].find((c) => tile.classList.contains(c)) || "c-cream";
    const ov = el("div", "opener stuck");
    const card = el("div", `op-card ${color}`);
    card.append(el("i", "op-rib"), el("span", "op-num", dayNum(day)));
    const bow = el("span", "op-bow");
    bow.innerHTML = DECOR.bow();
    const lock = el("span", "op-lock");
    lock.innerHTML = PADLOCK;
    card.append(bow, lock);
    Object.assign(card.style, { left: r.left + "px", top: r.top + "px", width: r.width + "px", height: r.height + "px" });
    ov.append(card);
    document.body.append(ov);
    tile.style.visibility = "hidden";
    try {
      const sc = Math.min(230, innerWidth * .58) / Math.max(r.width, r.height);
      const at = `translate(${innerWidth / 2 - (r.left + r.width / 2)}px,${innerHeight / 2 - (r.top + r.height / 2)}px) scale(${sc})`;
      const home = "translate(0,0) scale(1)";
      ov.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 250, fill: "forwards" });
      await card.animate([{ transform: home }, { transform: at }], { duration: 480, easing: "cubic-bezier(.3,.9,.3,1)", fill: "forwards" }).finished;
      // il fiocco tira, tira… e torna stretto
      const b = (y, s, a) => `translate(-50%,${y}%) scale(${s}) rotate(${a}deg)`;
      card.animate([{ transform: at }, { transform: `${at} rotate(-1.5deg)` }, { transform: at }, { transform: `${at} rotate(2deg)` }, { transform: at }], { duration: 1000, easing: "ease-in-out" });
      await bow.animate([
        { transform: b(-55, 1, 0) },
        { transform: b(-72, 1.1, -7), offset: .25 },
        { transform: b(-55, 1, 0), offset: .42 },
        { transform: b(-82, 1.16, 8), offset: .72 },
        { transform: b(-50, .94, 0), offset: .88 },
        { transform: b(-55, 1, 0) },
      ], { duration: 1000, easing: "ease-in-out" }).finished;
      // scatta il lucchetto
      if (navigator.vibrate) navigator.vibrate(30);
      lock.querySelector(".lk-shackle").animate([{ transform: "translateY(-4px)" }, { transform: "translateY(-4px)", offset: .55 }, { transform: "translateY(0)" }], { duration: 420, easing: "ease-in" });
      await lock.animate([{ opacity: 0, transform: "translate(-50%,-50%) scale(.6)" }, { opacity: 1, transform: "translate(-50%,-50%) scale(1.08)", offset: .6 }, { opacity: 1, transform: "translate(-50%,-50%) scale(1)" }], { duration: 420, easing: "ease-out", fill: "forwards" }).finished;
      await wait(550);
      ov.animate([{ opacity: 1 }, { opacity: 1, offset: .5 }, { opacity: 0 }], { duration: 420, fill: "forwards" });
      await card.animate([{ transform: at }, { transform: home }], { duration: 400, easing: "ease-in-out", fill: "forwards" }).finished;
    } finally {
      tile.style.visibility = "";
      ov.remove();
    }
  }

  // Due foto affiancate: larghezze in proporzione alla forma, così hanno la stessa altezza.
  // Se sono tutte e due orizzontali le metto una sopra l'altra, sfalsate.
  function arrangeDuo(duo) {
    const imgs = [...duo.querySelectorAll("img")];
    const ready = (im) => (im.complete && im.naturalWidth ? Promise.resolve() : new Promise((ok) => { im.addEventListener("load", ok, { once: true }); im.addEventListener("error", ok, { once: true }); }));
    Promise.all(imgs.map(ready)).then(() => {
      const r = imgs.map((im) => (im.naturalWidth && im.naturalHeight ? im.naturalWidth / im.naturalHeight : 0.8));
      if (r[0] > 1.15 && r[1] > 1.15) { duo.classList.add("stack"); return; }
      imgs.forEach((im, i) => im.closest(".polaroid").style.setProperty("--r", Math.min(Math.max(r[i], 0.5), 1.9).toFixed(3)));
    });
  }

  // ---------- lastra dorata da grattare sopra le foto ----------
  // Tutto disegnato in canvas (niente immagini da scaricare). Si gratta col dito o col mouse;
  // quando è grattato circa il 58% la lastra sparisce con un po' di brillantini.
  const SEAL_GOLD = `<svg viewBox="0 0 100 100" aria-hidden="true"><defs>
    <radialGradient id="sgG" cx=".36" cy=".3" r=".8"><stop offset="0" stop-color="#fff3c4"/><stop offset=".35" stop-color="#e4bd5c"/><stop offset=".75" stop-color="#a87a22"/><stop offset="1" stop-color="#6e4b10"/></radialGradient>
    <radialGradient id="sgI" cx=".62" cy=".66" r=".75"><stop offset="0" stop-color="#d8ad4a"/><stop offset="1" stop-color="#8d6418"/></radialGradient></defs>
    <path d="M50 4 C64 3 70 10 80 14 C92 20 96 32 96 44 C98 58 94 70 86 80 C76 92 64 96 50 96 C36 97 24 92 15 82 C6 72 3 60 4 48 C4 34 10 22 20 14 C29 7 38 5 50 4Z" fill="url(#sgG)" filter="drop-shadow(0 3px 3px rgba(0,0,0,.4))"/>
    <circle cx="50" cy="50" r="31" fill="url(#sgI)" stroke="#6e4b10" stroke-opacity=".5" stroke-width="1.6"/>
    <circle cx="50" cy="50" r="31" fill="none" stroke="#fff1bf" stroke-opacity=".5" stroke-width="1" transform="translate(-.8 -.8)"/>
    <g stroke="#6e4b10" stroke-width="2.6" stroke-linecap="round" fill="none">
      <path d="M50 28v44M31 39l38 22M31 61l38-22"/>
      <path d="M44 31l6 5 6-5M44 69l6-5 6 5M33 46l7-1-2-7M67 54l-7 1 2 7M33 54l7 1-2 7M67 46l-7-1 2-7"/></g>
    <g stroke="#fff0b8" stroke-opacity=".55" stroke-width="1" stroke-linecap="round" fill="none" transform="translate(-.7 -.7)"><path d="M50 28v44M31 39l38 22M31 61l38-22"/></g>
    <path d="M22 26 Q32 14 48 12" fill="none" stroke="#fff" stroke-opacity=".45" stroke-width="3" stroke-linecap="round"/>
  </svg>`;
  const HAND = `<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M19 26V9.5a3 3 0 0 1 6 0V22m0-3.5a3 3 0 0 1 6 0V23m0-2.5a3 3 0 0 1 6 0V25m0-1.5a3 3 0 0 1 6 0V32c0 7-4.5 12-11.5 12h-3.2c-4.2 0-6.8-1.6-9-4.6L8.6 32.6a3 3 0 0 1 4.6-3.8L19 34" fill="#fffaf0" fill-opacity=".85" stroke="#7a1420" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/><path d="M14 8.5a7 7 0 0 1 16 0" fill="none" stroke="#7a1420" stroke-width="2" stroke-linecap="round" opacity=".6"/></svg>`;
  let goldTile = null;
  function goldPattern(ctx) {
    if (!goldTile) {
      // grana della lamina: puntini chiari e scuri su un riquadro che si ripete
      goldTile = document.createElement("canvas");
      goldTile.width = goldTile.height = 180;
      const g = goldTile.getContext("2d");
      for (let i = 0; i < 2600; i++) {
        const x = Math.random() * 180, y = Math.random() * 180, r = Math.random() * 1.6 + .3;
        g.fillStyle = Math.random() < .55 ? `rgba(255,246,205,${(Math.random() * .5 + .15).toFixed(2)})` : `rgba(96,60,8,${(Math.random() * .35 + .1).toFixed(2)})`;
        g.fillRect(x, y, r, r);
      }
      for (let i = 0; i < 260; i++) { // pieghe della lamina
        const x = Math.random() * 180, y = Math.random() * 180, a = Math.random() * Math.PI, l = Math.random() * 9 + 3;
        g.strokeStyle = Math.random() < .5 ? "rgba(255,244,200,.35)" : "rgba(110,72,12,.28)";
        g.lineWidth = .7;
        g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
      }
    }
    return ctx.createPattern(goldTile, "repeat");
  }
  function drawFlake(ctx, x, y, r) {
    ctx.save(); ctx.translate(x, y);
    for (let k = 0; k < 6; k++) {
      ctx.rotate(Math.PI / 3);
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -r);
      ctx.moveTo(0, -r * .55); ctx.lineTo(-r * .22, -r * .75); ctx.moveTo(0, -r * .55); ctx.lineTo(r * .22, -r * .75);
      ctx.moveTo(0, -r * .3); ctx.lineTo(-r * .16, -r * .44); ctx.moveTo(0, -r * .3); ctx.lineTo(r * .16, -r * .44);
      ctx.stroke();
    }
    ctx.restore();
  }
  function drawSpark(ctx, x, y, r) {
    ctx.beginPath();
    ctx.moveTo(x, y - r); ctx.quadraticCurveTo(x, y, x + r * .9, y); ctx.quadraticCurveTo(x, y, x, y + r);
    ctx.quadraticCurveTo(x, y, x - r * .9, y); ctx.quadraticCurveTo(x, y, x, y - r); ctx.fill();
  }
  function drawTree(ctx, x, y, h) {
    ctx.beginPath(); ctx.moveTo(x, y - h);
    for (let k = 1; k <= 4; k++) { const w = h * .12 * k + h * .05, yy = y - h + (h * .85) * k / 4; ctx.lineTo(x + w, yy); ctx.lineTo(x + w * .45, yy); }
    ctx.lineTo(x + h * .05, y - h * .12); ctx.lineTo(x + h * .05, y); ctx.lineTo(x - h * .05, y); ctx.lineTo(x - h * .05, y - h * .12);
    for (let k = 4; k >= 1; k--) { const w = h * .12 * k + h * .05, yy = y - h + (h * .85) * k / 4; ctx.lineTo(x - w * .45, yy); ctx.lineTo(x - w, yy); }
    ctx.closePath(); ctx.stroke();
  }
  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }
  function wrapLines(ctx, text, max) {
    const out = [];
    for (const para of text.split(/\n/)) {
      let line = "";
      for (const w of para.split(/\s+/)) {
        const t = line ? line + " " + w : w;
        if (ctx.measureText(t).width > max && line) { out.push(line); line = w; } else line = t;
      }
      out.push(line);
    }
    return out;
  }
  function paintPlate(ctx, w, h, text) {
    ctx.clearRect(0, 0, w, h);
    ctx.save();
    roundRect(ctx, 0, 0, w, h, 16); ctx.clip();
    // oro: sfumatura diagonale + grana + riflesso
    const lg = ctx.createLinearGradient(0, 0, w, h);
    [["#8c6519", 0], ["#d8b153", .18], ["#f6e09a", .34], ["#b9892c", .5], ["#e9c56c", .66], ["#fbe8a8", .78], ["#a47622", 1]].forEach(([c, o]) => lg.addColorStop(o, c));
    ctx.fillStyle = lg; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = goldPattern(ctx); ctx.fillRect(0, 0, w, h);
    const sh = ctx.createRadialGradient(w * .3, h * .25, 0, w * .3, h * .25, Math.max(w, h) * .7);
    sh.addColorStop(0, "rgba(255,250,220,.45)"); sh.addColorStop(1, "rgba(255,250,220,0)");
    ctx.fillStyle = sh; ctx.fillRect(0, 0, w, h);
    // decorazioni color crema: fiocchi, stelline, alberelli
    ctx.strokeStyle = "rgba(255,245,210,.85)"; ctx.fillStyle = "rgba(255,248,220,.9)"; ctx.lineWidth = 1.6; ctx.lineCap = "round";
    drawFlake(ctx, w * .14, h * .2, 16); drawFlake(ctx, w * .86, h * .74, 18); drawFlake(ctx, w * .82, h * .14, 9);
    [[.3, .12, 5], [.7, .3, 6], [.12, .5, 4], [.9, .45, 5], [.55, .9, 4], [.22, .8, 3.5], [.62, .14, 3]].forEach(([x, y, r]) => drawSpark(ctx, w * x, h * y, r));
    ctx.lineWidth = 1.3;
    const th = Math.min(54, h * .2);
    drawTree(ctx, w * .1, h - 12, th); drawTree(ctx, w * .18, h - 10, th * .78); drawTree(ctx, w * .25, h - 12, th * .55);
    // pennellata più chiara al centro con l'invito
    const cx = w / 2, cy = h / 2, bw = Math.min(w * .78, 330), bh = Math.min(h * .46, 170);
    ctx.save();
    ctx.translate(cx, cy); ctx.rotate(-.06);
    // forma di una pennellata: bordi sopra e sotto mossi, estremità sfrangiate
    ctx.beginPath();
    const hw = bw / 2, hh = bh / 2, S = 14;
    for (let i = 0; i <= S; i++) { const x = -hw * .86 + (hw * 1.72) * i / S; ctx[i ? "lineTo" : "moveTo"](x, -hh + Math.sin(i * 1.9) * hh * .07); }
    for (let k = 0; k < 11; k++) { const y = -hh + (2 * hh) * (k + .5) / 11; ctx.lineTo(hw * (.84 + (k % 2 ? 0 : .08 + Math.abs(Math.sin(k * 2.1)) * .12)), y); }
    for (let i = S; i >= 0; i--) { const x = -hw * .86 + (hw * 1.72) * i / S; ctx.lineTo(x, hh - Math.cos(i * 2.3) * hh * .07); }
    for (let k = 10; k >= 0; k--) { const y = -hh + (2 * hh) * (k + .5) / 11; ctx.lineTo(-hw * (.84 + (k % 2 ? 0 : .07 + Math.abs(Math.cos(k * 1.7)) * .13)), y); }
    ctx.closePath();
    const pg = ctx.createLinearGradient(-bw / 2, 0, bw / 2, 0);
    pg.addColorStop(0, "#efdcac"); pg.addColorStop(.5, "#f8ecc9"); pg.addColorStop(1, "#ead39d");
    ctx.fillStyle = pg; ctx.shadowColor = "rgba(90,60,10,.45)"; ctx.shadowBlur = 6; ctx.fill();
    ctx.restore();
    // testo dell'invito
    const fs = Math.max(16, Math.min(24, w / 15));
    ctx.font = `italic 600 ${fs}px "Playfair Display", Georgia, serif`;
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    const lines = wrapLines(ctx, text, bw * .78).slice(0, 4);
    const lh = fs * 1.25, top = cy + 14 - (lines.length - 1) * lh / 2;
    ctx.save(); ctx.translate(cx, 0); ctx.rotate(-.04);
    lines.forEach((l, i) => { ctx.fillStyle = i === lines.length - 1 && lines.length > 1 ? "#9c1c27" : "#5c2a12"; ctx.fillText(l, 0, top + i * lh); });
    ctx.restore();
    // neve sul bordo in alto e cornice di ghiaccio
    for (let i = 0; i < 70; i++) {
      const x = Math.random() * w, y = Math.random() ** 2.4 * 16, r = Math.random() * 3 + 1;
      ctx.fillStyle = `rgba(255,255,255,${(Math.random() * .5 + .5).toFixed(2)})`;
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    }
    for (let i = 0; i < 40; i++) {
      const x = w - Math.random() ** 2 * w * .3, y = h - Math.random() ** 2.4 * 12, r = Math.random() * 2.6 + .8;
      ctx.fillStyle = "rgba(255,255,255,.85)"; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
    roundRect(ctx, 3, 3, w - 6, h - 6, 14);
    ctx.strokeStyle = "rgba(255,255,255,.55)"; ctx.lineWidth = 3; ctx.stroke();
    roundRect(ctx, 1, 1, w - 2, h - 2, 16);
    ctx.strokeStyle = "rgba(120,80,15,.55)"; ctx.lineWidth = 1.5; ctx.stroke();
  }
  function scratchCover(box, text, onReveal) {
    const cv = document.createElement("canvas");
    cv.className = "scratch-cv";
    cv.setAttribute("role", "img");
    cv.setAttribute("aria-label", text);
    const seal = el("span", "scratch-seal"); seal.innerHTML = SEAL_GOLD;
    const hand = el("span", "scratch-hand"); hand.innerHTML = HAND;
    box.append(cv, seal, hand);
    const ctx = cv.getContext("2d", { willReadFrequently: true });
    const strokes = []; // tratti grattati, in px CSS (servono per ridisegnare se la lastra cambia misura)
    let W = 0, H = 0, dpr = 1, done = false, down = null, lastCheck = 0;
    const brush = () => Math.max(30, Math.min(46, W / 9));
    function scrape(pts) {
      ctx.save();
      ctx.globalCompositeOperation = "destination-out";
      ctx.lineCap = ctx.lineJoin = "round";
      ctx.lineWidth = brush();
      ctx.beginPath();
      pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      if (pts.length === 1) ctx.lineTo(pts[0][0] + .1, pts[0][1]);
      ctx.stroke();
      // bordi un po' sfrangiati, come una grattata vera
      const p = pts[pts.length - 1], b = brush();
      for (let k = 0; k < 3; k++) { ctx.beginPath(); ctx.arc(p[0] + (Math.random() - .5) * b, p[1] + (Math.random() - .5) * b, Math.random() * b * .22 + 2, 0, Math.PI * 2); ctx.fill(); }
      ctx.restore();
    }
    function layout() {
      const w = box.clientWidth, h = box.clientHeight;
      if (!w || !h || (w === W && h === H)) return;
      W = w; H = h; dpr = Math.min(window.devicePixelRatio || 1, 2);
      cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      paintPlate(ctx, W, H, text);
      for (const s of strokes) scrape(s);
    }
    function progress() {
      // percentuale grattata: controllo un punto ogni ~8px
      const data = ctx.getImageData(0, 0, cv.width, cv.height).data;
      const step = Math.max(1, Math.round(8 * dpr));
      let n = 0, clear = 0;
      for (let y = step >> 1; y < cv.height; y += step) for (let x = step >> 1; x < cv.width; x += step) { n++; if (data[(y * cv.width + x) * 4 + 3] < 120) clear++; }
      return n ? clear / n : 0;
    }
    function reveal() {
      if (done) return; done = true;
      ro.disconnect();
      box.classList.add("revealing");
      const colors = ["#f6d77a", "#fff3c4", "#e0b54a", "#ffffff", "#c99a2e"];
      for (let i = 0; i < 34; i++) {
        const g = el("i", "glint");
        const a = Math.random() * Math.PI * 2, d = 60 + Math.random() * 140;
        g.style.cssText = `left:${(30 + Math.random() * 40).toFixed(1)}%;top:${(30 + Math.random() * 40).toFixed(1)}%;--dx:${(Math.cos(a) * d).toFixed(0)}px;--dy:${(Math.sin(a) * d - 30).toFixed(0)}px;--s:${(Math.random() * .8 + .5).toFixed(2)};background:${colors[i % colors.length]};animation-delay:${(Math.random() * .2).toFixed(2)}s`;
        box.append(g);
      }
      onReveal();
      setTimeout(() => {
        const h = box.scrollHeight;
        box.style.maxHeight = box.clientHeight + "px";
        box.classList.remove("locked");
        void box.offsetWidth;
        box.style.maxHeight = h + "px";
        cv.remove(); seal.remove(); hand.remove();
        setTimeout(() => { box.querySelectorAll(".glint").forEach((g) => g.remove()); box.className = "scratch open"; box.style.maxHeight = ""; }, 900);
      }, 750);
    }
    const pos = (e) => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * W / r.width, (e.clientY - r.top) * H / r.height]; };
    cv.addEventListener("pointerdown", (e) => {
      if (done) return;
      e.preventDefault();
      try { cv.setPointerCapture(e.pointerId); } catch {}
      down = [pos(e)]; strokes.push(down); scrape(down);
      box.classList.add("touched");
    });
    cv.addEventListener("pointermove", (e) => {
      if (!down || done) return;
      const p = pos(e), q = down[down.length - 1];
      if (Math.hypot(p[0] - q[0], p[1] - q[1]) < 2) return;
      down.push(p); scrape(down.slice(-2));
      const now = performance.now();
      if (now - lastCheck > 220) { lastCheck = now; if (progress() >= .58) reveal(); }
    });
    const up = () => { if (!down) return; down = null; if (!done && progress() >= .58) reveal(); };
    cv.addEventListener("pointerup", up);
    cv.addEventListener("pointercancel", up);
    const ro = new ResizeObserver(layout);
    ro.observe(box);
    // il font dell'invito potrebbe arrivare dopo: ridisegno quando è pronto
    if (document.fonts && document.fonts.load) document.fonts.load('italic 600 20px "Playfair Display"').then(() => { if (!done && W) { W = 0; layout(); } }).catch(() => {});
    requestAnimationFrame(layout);
  }

  // ---------- sorpresa con sfida ----------
  // Finché non è sbloccata il server manda solo il testo della sfida: il contenuto vero non arriva.
  // Si sblocca con il codice che le dà lui, oppure lui la sblocca dall'admin.
  // lucchetto sottile a linee (colore del testo): l'archetto si alza quando lei indovina il codice
  const PADLOCK = '<svg viewBox="0 0 24 28" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">' +
    '<path class="lk-shackle" d="M7.5 12.5V8.5a4.5 4.5 0 0 1 9 0v4"/>' +
    '<rect x="4" y="12.5" width="16" height="12.5" rx="3"/><path d="M12 17.2v2.6"/><circle cx="12" cy="17" r=".9" fill="currentColor" stroke="none"/></svg>';
  let embedChallenge = null; // anteprima nell'admin: { code, full }
  function isLockedDay(day) { const d = state && state.days.get(day); return !!(d && d.locked); }

  function challengeView(day, ch) {
    const ui = ch.ui || {};
    const t = (k) => (typeof ui[k] === "string" ? ui[k].trim() : "");
    const box = el("div", "challenge");
    const text = (ch.text || "").trim();
    if (text) {
      const note = el("div", "note ch-note");
      note.append(el("span", "note-bg"), el("p", "message", text));
      box.append(note);
    }
    // la foto della sorpresa, sfocata, con il lucchetto sopra: è una miniatura di 16 px creata dall'admin
    // (la foto vera arriva solo dopo lo sblocco). Senza foto, un velo con una finta sorpresa sfocata.
    const cover = el("div", "ch-cover");
    const blur = typeof ui.blur === "string" && /^data:image\/(jpeg|png|webp);base64,/.test(ui.blur) ? ui.blur : "";
    if (blur) {
      cover.classList.add("has-photo");
      const ph = el("div", "ch-photo"); ph.style.backgroundImage = `url("${blur}")`;
      cover.append(ph);
    } else {
      const fake = el("div", "ch-fake");
      fake.innerHTML = '<span class="f-pol"><i></i></span><span class="f-note"><i></i><i></i><i></i><i></i></span>';
      cover.append(fake);
    }
    cover.append(el("div", "ch-veil"));
    const ico = el("span", "ch-lock"); ico.innerHTML = PADLOCK;
    cover.append(ico);
    box.append(cover);
    if (ch.has_code) {
      const f = document.createElement("form");
      f.className = "ch-form";
      f.innerHTML = '<label class="ch-label"></label>' +
        '<div class="ch-row"><input type="text" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="80" required><button type="submit"></button></div>' +
        '<p class="ch-err" role="alert"></p>';
      const label = f.querySelector(".ch-label");
      if (t("label")) label.textContent = t("label"); else label.remove();
      const input = f.querySelector("input"), btn = f.querySelector("button"), err = f.querySelector(".ch-err");
      input.placeholder = t("placeholder");
      if (t("label")) input.setAttribute("aria-label", t("label"));
      const btnText = t("button") || "Sblocca";
      btn.textContent = btnText;
      f.addEventListener("submit", async (e) => {
        e.preventDefault();
        const answer = input.value.trim();
        if (!answer) return;
        btn.disabled = true; err.textContent = ""; btn.textContent = "…";
        let res = null;
        try { res = await tryUnlock(day, answer); } catch { res = { ok: false, reason: "rete" }; }
        btn.disabled = false; btn.textContent = btnText;
        if (res.ok) return onUnlocked(day, res.day, ico);
        err.textContent = res.reason === "rete" ? "Il calendario non risponde. Riprova tra un attimo." : t("error");
        input.classList.add("wrong");
        ico.classList.remove("nope"); cover.classList.remove("rattle"); void ico.offsetWidth; ico.classList.add("nope"); cover.classList.add("rattle");
        if (navigator.vibrate) navigator.vibrate(40);
        input.select();
        if (err.textContent) err.scrollIntoView({ block: "nearest", behavior: "smooth" });
      });
      input.addEventListener("input", () => input.classList.remove("wrong"));
      box.append(f);
    } else {
      if (t("wait")) box.append(el("p", "ch-wait", t("wait")));
    }
    return box;
  }

  async function tryUnlock(day, answer) {
    if (EMBED) {
      const ok = embedChallenge && answer.trim().toLowerCase().replace(/\s+/g, " ") === embedChallenge.code;
      return ok ? { ok: true, day: embedChallenge.full } : { ok: false, reason: "codice" };
    }
    const { token, ...body } = creds;
    const res = await fetch(`${C.SUPABASE_URL}/functions/v1/calendar`, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: C.SUPABASE_KEY, Authorization: `Bearer ${token || C.SUPABASE_KEY}` },
      body: JSON.stringify({ ...body, calendar: SLUG, action: "unlock", day, answer }),
    });
    if (!res.ok) throw new Error("server");
    return res.json();
  }

  function onUnlocked(day, full, ico) {
    state.days.set(day, full);
    const dlg = $("surprise");
    ico.classList.add("open");
    const ch = ico.closest(".challenge");
    ch?.classList.add("solved");
    const cover = ch?.querySelector(".ch-cover");
    cover?.scrollIntoView({ block: "center", behavior: "smooth" });
    setTimeout(() => cover?.classList.add("lifted"), 900);
    setTimeout(() => burst(ico.getBoundingClientRect(), 22, dlg), 300);
    setTimeout(() => {
      unlockAudio();
      openSurprise(day, { play: true });
      if (!EMBED) markSeen(day);
    }, 2300);
  }

  let currentDay = 0;
  let soundBox = null, soundFile = null, soundSilent = false;
  function openSurprise(day, opt = {}) {
    const again = EMBED && $("surprise").open && currentDay === day;
    currentDay = day;
    soundBox = null; soundFile = null; soundSilent = false;
    const d = state.days.get(day);
    const body = $("s-body");
    body.textContent = "";
    $("s-date").textContent = dayLabel(day);
    const title = $("s-title");

    const media = (d && d.media) || [];
    const voucher = media.find((f) => f.type === "voucher");
    const locked = !!(d && d.locked);
    const hasContent = !locked && d && (d.title || d.message || d.link_url || media.length);
    if (locked) {
      // tutti i testi li scrive lui nell'admin: se un campo è vuoto, non compare niente
      title.textContent = ((d.challenge && d.challenge.ui && d.challenge.ui.title) || "").trim();
      body.append(challengeView(day, d.challenge || {}));
    } else if (!hasContent) {
      const [emoji, t] = EMPTY[day % EMPTY.length];
      const text = typeof t === "function" ? t() : t;
      title.textContent = "Un attimo di pazienza";
      const box = el("div", "empty");
      box.append(el("div", "big-emoji", emoji), el("p", "", text));
      body.append(box);
    } else {
      title.textContent = d.title || (day === 24 ? "Buon Natale!" : isExtra(day) ? "" : "La sorpresa di oggi");
      if (voucher) body.append(voucherCard(voucher, day, !again || opt.play));
      const photos = media.filter((f) => f.url && f.type === "image");
      // Foto: con un numero dispari la prima sta da sola, le altre a coppie (polaroid sparse, proporzioni vere).
      const pol = (f, i) => {
        const fig = el("figure", "polaroid");
        fig.style.setProperty("--tilt", (i % 2 ? 2 : -2.2) + "deg");
        fig.append(el("span", "tape"));
        const img = document.createElement("img");
        img.alt = f.caption || ""; img.src = f.url; img.decoding = "async";
        fig.append(img, el("figcaption", "", f.caption ? f.caption + " ♡" : "♡"));
        return fig;
      };
      // timbro postale e francobollo con l'albero, accanto alla prima foto
      const stampOn = (box) => {
        const pm = el("span", "postmark"); pm.innerHTML = POSTMARK;
        const st = el("span", "stamp");
        if (window.DECOR && DECOR.stamp) st.innerHTML = DECOR.stamp();
        box.append(pm, st);
      };
      // foto da grattare: la lastra dorata copre tutto il gruppo di foto (una sola grattata)
      const scratch = photos.length ? media.find((f) => f.type === "scratch") : null;
      const scratchKey = `avvento-gratta-${SLUG}-${day}`;
      let photoBox = body;
      if (scratch && (EMBED || !store.get(scratchKey))) {
        photoBox = el("div", "scratch locked");
        body.append(photoBox);
      }
      let pi = 0;
      if (photos.length % 2) {
        // la prima foto da sola: polaroid inclinata con il cartoncino rosso dietro
        const lead = el("div", "pol-lead");
        lead.append(el("span", "pol-card"), pol(photos[pi++], 0));
        stampOn(lead);
        photoBox.append(lead);
      }
      for (let k = 0; pi < photos.length; pi += 2, k++) {
        const duo = el("div", "pol-duo" + (k % 2 ? " flip" : ""));
        const a = pol(photos[pi], pi), b = pol(photos[pi + 1], pi + 1);
        a.style.setProperty("--tilt", (k % 2 ? 3 : -3.5) + "deg");
        b.style.setProperty("--tilt", (k % 2 ? -2.5 : 3) + "deg");
        duo.append(a, b);
        if (pi === 0) stampOn(duo);
        photoBox.append(duo);
        arrangeDuo(duo);
      }
      if (photoBox !== body) scratchCover(photoBox, (scratch.caption || "").trim() || `Gratta qui per scoprire ${photos.length > 1 ? "le foto" : "la foto"} ♡`, () => { if (!EMBED) store.set(scratchKey, "1"); });
      if (d.message) {
        // il messaggio su un bigliettino di carta strappata, chiuso con spago e ceralacca
        const note = el("div", "note");
        if (d.message.length > 600) note.classList.add("long");
        if (d.message.length > 5000) note.classList.add("xlong");
        note.append(el("span", "note-bg"), el("p", "message", d.message));
        if (window.DECOR && DECOR.sealTie) {
          const tie = el("div", "note-tie"); tie.innerHTML = DECOR.sealTie();
          note.append(tie);
        }
        body.append(note);
      }
      // Audio che parte da solo: quello scelto nell'admin (autoplay); per i giorni vecchi senza scelta, il primo.
      const audios = media.filter((f) => f.url && f.type === "audio");
      const chosen = audios.some((f) => typeof f.autoplay === "boolean");
      const firstAudio = chosen ? audios.find((f) => f.autoplay) : audios[0];
      if (audios.length && !firstAudio) soundSilent = true; // ha degli audio ma nessuno parte da solo: niente campanellini
      const others = media.filter((f) => f.url && (f.type === "video" || f.type === "audio") && f !== firstAudio);
      const m = el("div", "media");
      if (firstAudio) { soundBox = m; soundFile = firstAudio; }
      if (others.length || firstAudio) {
        for (const f of others) {
          const node = document.createElement(f.type);
          node.controls = true; node.preload = "metadata";
          // #t=0.1: il browser (anche iPhone) carica e mostra il primo fotogramma come copertina, così il video non resta vuoto prima del play
          node.src = f.type === "video" ? f.url + "#t=0.1" : f.url;
          if (f.type === "video") { node.playsInline = true; m.append(node); }
          else m.append(player(node, f.name || f.url, f.caption));
        }
        body.append(m);
      }
      if (/^https?:\/\//i.test(d.link_url || "")) {
        body.append(linkCard(d, media.find((f) => f.type === "link")));
      }
    }
    // frase in fondo: solo se l'ha scritta lui nell'admin
    const outro = hasContent && media.find((f) => f.type === "outro" && f.caption && f.caption.trim());
    if (outro) body.append(el("p", "see-you", outro.caption.trim()));
    // firma: solo se l'ha scritta lui nell'admin per questo giorno
    const sign = hasContent && media.find((f) => f.type === "sign" && f.caption && f.caption.trim());
    if (sign) body.append(el("p", "sign-off", sign.caption.trim()));
    $("s-save").hidden = !(hasContent && d.allow_download !== false);

    // frecce: solo tra i giorni che può già aprire
    $("s-count").textContent = isExtra(day) ? `${dayNum(day)} ${shortMonth(day)}` : `${day} / 24`;
    const list = openable(), at = list.indexOf(day);
    $("s-prev").disabled = at <= 0;
    $("s-next").disabled = at < 0 || at >= list.length - 1;

    const dlg = $("surprise");
    const sheetEl = dlg.querySelector(".sheet");
    if (!again) { sheetEl.classList.remove("enter"); void sheetEl.offsetWidth; sheetEl.classList.add("enter"); }
    sheetEl.classList.toggle("xmas", day === 24 && !!hasContent);
    lastOpened = day;
    if (!dlg.open) { dlg.showModal(); startSnow(); }
    playDaySound(soundFile, soundBox, soundSilent);
    if (again) return;
    dlg.scrollTop = 0;
    dlg.querySelector(".sheet").scrollTop = 0;
  }

  // ---------- salva la cartolina (immagine) e i file originali ----------
  const slugName = (t) => (t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  async function saveCard(day) {
    const d = state.days.get(day);
    const dlg = $("surprise");
    dlg.querySelector(".save-ov")?.remove();
    const ov = el("div", "save-ov");
    const box = el("div", "save-box");
    const close = el("button", "save-x", "×"); close.type = "button"; close.setAttribute("aria-label", "Chiudi");
    close.addEventListener("click", () => ov.remove());
    const status = el("p", "save-status", "Preparo la cartolina…");
    box.append(close, el("h3", "", "La tua cartolina ✨"), status);
    ov.append(box);
    dlg.append(ov);
    const base = [slugName(names.her) || "cartolina", slugName(dayLabel(day))].join("-");
    let blob;
    try {
      blob = await window.POSTCARD.make(day, d, { her: names.her, sign: names.sign, label: dayLabel(day) });
    } catch {
      status.textContent = "Non sono riuscito a preparare la cartolina. Riprova tra poco.";
      return;
    }
    const url = URL.createObjectURL(blob);
    const file = new File([blob], base + ".jpg", { type: "image/jpeg" });
    const img = document.createElement("img");
    img.className = "save-img"; img.src = url; img.alt = `Cartolina: ${dayLabel(day)}`;
    status.replaceWith(img);
    const btn = el("button", "save-go", "");
    btn.type = "button";
    const canShare = navigator.canShare && navigator.canShare({ files: [file] });
    if (canShare && (isIOS || matchMedia("(pointer: coarse)").matches)) {
      btn.textContent = isIOS ? "Salva nelle Foto" : "Salva o condividi";
      btn.addEventListener("click", () => navigator.share({ files: [file] }).catch(() => {}));
    } else {
      btn.textContent = "⬇ Scarica la cartolina";
      btn.addEventListener("click", () => { const a = document.createElement("a"); a.href = url; a.download = file.name; document.body.append(a); a.click(); a.remove(); });
    }
    box.append(btn);
    if (isIOS) box.append(el("p", "save-hint", "Se non va, tieni premuto sull'immagine e scegli «Salva nelle Foto»."));
    const files = ((d && d.media) || []).filter((f) => f.url && ["image", "video", "audio"].includes(f.type));
    if (files.length) {
      const ul = el("div", "save-files");
      ul.append(el("p", "", "Anche i file originali:"));
      files.forEach((f, i) => {
        const ext = (f.name.split(".").pop() || "").toLowerCase().slice(0, 5);
        const name = `${base}-${i + 1}${ext ? "." + ext : ""}`;
        const n = files.slice(0, i + 1).filter((x) => x.type === f.type).length;
        const a = el("a", "", (f.type === "image" ? "📷 Foto" : f.type === "video" ? "🎬 Video" : "🎧 Audio") + ` ${n}`);
        a.href = f.url + (f.url.includes("?") ? "&" : "?") + "download=" + encodeURIComponent(name);
        a.download = name; a.rel = "noopener";
        ul.append(a);
      });
      box.append(ul);
    }
  }

  // Buono: busta che si apre e biglietto con intestazione modificabile (vuota = nessuna intestazione)
  function voucherCard(f, day, play = true) {
    const wrap = el("div", "voucher" + (play ? " play" : ""));
    const ticket = el("div", "ticket");
    const paper = el("div", "t-paper");
    const main = el("div", "t-main");
    const label = typeof f.label === "string" ? f.label : "Un regalo per te";
    if (label.trim()) main.append(el("span", "v-small", label.trim()));
    main.append(el("strong", "", f.caption || "una sorpresa"), el("i", "", "♡"));
    paper.append(main);
    ticket.append(paper);
    const seal = el("span", "v-seal");
    seal.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.5C5 15.6 3 12.3 3 9.3 3 6.6 5.1 4.6 7.6 4.6c1.9 0 3.4 1 4.4 2.6 1-1.6 2.5-2.6 4.4-2.6C18.9 4.6 21 6.6 21 9.3c0 3-2 6.3-9 11.2z" fill="#7a0d15"/></svg>';
    wrap.append(el("span", "v-mat"), ticket, seal);
    return wrap;
  }

  function goTo(day) {
    if (EMBED) return;
    if (!day || !canOpen(day)) return;
    unlockAudio();
    const sheet = $("surprise").querySelector(".sheet");
    const dir = day > currentDay ? 1 : -1;
    sheet.animate([{ opacity: 1, transform: "translateX(0)" }, { opacity: 0, transform: `translateX(${-30 * dir}px)` }], { duration: 160, fill: "forwards" })
      .finished.then(() => {
        openSurprise(day);
        if (!isLockedDay(day)) markSeen(day);
        sheet.animate([{ opacity: 0, transform: `translateX(${30 * dir}px)` }, { opacity: 1, transform: "translateX(0)" }], { duration: 220, easing: "ease-out", fill: "forwards" });
      });
  }


  // la casella accanto (dir = -1 o 1) tra quelle che può aprire
  const beside = (dir) => { const l = openable(), i = l.indexOf(currentDay); return i < 0 ? 0 : l[i + dir]; };

  const dlg = $("surprise");
  dlg.querySelector(".close").addEventListener("click", () => { if (!EMBED) dlg.close(); });
  dlg.addEventListener("cancel", (e) => { if (EMBED) e.preventDefault(); });
  $("s-prev").addEventListener("click", () => goTo(beside(-1)));
  $("s-next").addEventListener("click", () => goTo(beside(1)));
  dlg.addEventListener("click", (e) => { if (e.target === dlg && !EMBED) dlg.close(); });
  // scorri col dito a destra/sinistra per cambiare giorno
  let touch = null;
  dlg.addEventListener("touchstart", (e) => { const t = e.touches[0]; touch = { x: t.clientX, y: t.clientY }; }, { passive: true });
  dlg.addEventListener("touchend", (e) => {
    if (!touch) return;
    const t = e.changedTouches[0], dx = t.clientX - touch.x, dy = t.clientY - touch.y;
    touch = null;
    if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.8 && !e.target.closest("video, audio, input")) goTo(beside(dx < 0 ? 1 : -1));
  }, { passive: true });
  dlg.addEventListener("close", () => {
    dlg.querySelectorAll("video, audio").forEach((m) => m.pause());
    stopVoice();
    stopSnow();
    if (state) render();
  });

  // Neve che cade sopra la sorpresa appena si apre
  const snowLayer = el("canvas", "snowfall");
  snowLayer.setAttribute("aria-hidden", "true");
  if ("showPopover" in snowLayer) snowLayer.setAttribute("popover", "manual");
  document.body.append(snowLayer);
  let snowRaf = 0;
  function startSnow() {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    stopSnow();
    if (snowLayer.showPopover) { try { snowLayer.showPopover(); } catch {} }
    else $("surprise").append(snowLayer);
    const ctx = snowLayer.getContext("2d");
    const dpr = Math.min(devicePixelRatio || 1, 2);
    const W = innerWidth, H = innerHeight;
    snowLayer.width = W * dpr; snowLayer.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const n = W < 500 ? 55 : 90;
    const flakes = Array.from({ length: n }, (_, i) => ({
      x: Math.random() * W,
      y: i < n * .5 ? Math.random() * H * .8 - H * .1 : -Math.random() * H, // metà già in volo, metà in arrivo
      r: 1.2 + Math.random() * 3.2,
      v: 50 + Math.random() * 70,
      w: Math.random() * Math.PI * 2,
      s: .6 + Math.random() * 1.2,
    }));
    const t0 = performance.now();
    let last = t0;
    const frame = (now) => {
      const dt = Math.min((now - last) / 1000, .05); last = now;
      const fade = Math.min((now - t0) / 600, 1);
      ctx.clearRect(0, 0, W, H);
      for (const f of flakes) {
        f.y += f.v * dt;
        f.w += f.s * dt;
        f.x += Math.sin(f.w) * 18 * dt;
        if (f.y > H + 6) { f.y = -6; f.x = Math.random() * W; }
        ctx.globalAlpha = fade * (.45 + f.r / 8);
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fillStyle = "#fbfdff";
        ctx.fill();
        ctx.lineWidth = .8;
        ctx.strokeStyle = "rgba(110,135,160,.35)"; // bordino per vederla anche sul foglio crema
        ctx.stroke();
      }
      snowRaf = requestAnimationFrame(frame);
    };
    snowRaf = requestAnimationFrame(frame);
  }
  function stopSnow() {
    cancelAnimationFrame(snowRaf);
    if (snowLayer.hidePopover) { try { snowLayer.hidePopover(); } catch {} }
    else snowLayer.remove();
  }

  // Se la pagina resta aperta (es. passa la mezzanotte), aggiorna al rientro
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && state && Date.now() - fetchedAt > 10 * 60e3) {
      reload().catch(() => {});
    }
  });

  // ---------- piccoli aiuti ----------
  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function wait(ms) { return new Promise((r) => setTimeout(r, ms)); }

  let toastTimer;
  function toast(text) {
    const t = $("toast");
    t.textContent = text;
    t.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove("show"), 2600);
  }

  function burst(rect, n, parent = document.body) {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const colors = ["#e3b860", "#f6eee2", "#d9463a", "#ffd98a"];
    for (let i = 0; i < n; i++) {
      const s = el("span", "sparkle");
      const a = Math.random() * Math.PI * 2, r = 60 + Math.random() * 110;
      s.style.left = rect.left + rect.width / 2 + "px";
      s.style.top = rect.top + rect.height / 2 + "px";
      s.style.background = colors[i % colors.length];
      s.style.setProperty("--x", Math.cos(a) * r + "px");
      s.style.setProperty("--y", Math.sin(a) * r + "px");
      s.style.setProperty("--r", Math.random() * 540 + "deg");
      parent.append(s);
      setTimeout(() => s.remove(), 1100);
    }
  }

  // ---------- anteprima admin ----------
  async function startPreview() {
    $("intro").hidden = true;
    $("preview-bar").hidden = false;
    const input = $("preview-date");
    input.value = previewDate;
    await loadScript("https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.js");
    const sb = window.supabase.createClient(C.SUPABASE_URL, C.SUPABASE_KEY);
    const { data } = await sb.auth.getSession();
    if (!data.session) {
      document.body.innerHTML = '<p style="padding:24px">Per l\'anteprima fai prima il login nella pagina admin.</p>';
      return;
    }
    creds = { preview_date: previewDate, token: data.session.access_token };
    try {
      await reload();
      showCalendar();
    } catch {
      document.body.innerHTML = '<p style="padding:24px">Anteprima non permessa: rifai il login nella pagina admin.</p>';
    }
    input.addEventListener("change", () => {
      if (input.value) location.search = `?preview=${input.value}${IS_DEFAULT ? "" : "&c=" + SLUG}`;
    });
  }

  function loadScript(src) {
    return new Promise((ok, ko) => {
      const s = document.createElement("script");
      s.src = src; s.onload = ok; s.onerror = ko;
      document.head.append(s);
    });
  }

  // ---------- anteprima dentro l'editor dell'admin ----------
  function startEmbed() {
    document.documentElement.classList.add("embed");
    $("intro").hidden = true;
    $("calendar").hidden = false;
    document.body.classList.add("in-calendar");
    window.addEventListener("message", (e) => {
      if (e.origin !== location.origin || e.source !== window.parent) return;
      const m = e.data;
      if (m && m.type === "avvento-anteprima-stop") { $("surprise").querySelectorAll("video, audio").forEach((x) => x.pause()); return stopVoice(); }
      if (!m || m.type !== "avvento-anteprima" || !m.day) return;
      let d = m.day;
      embedChallenge = null;
      if (m.challenge) {
        embedChallenge = { code: (m.challenge.code || "").trim().toLowerCase().replace(/\s+/g, " "), full: d };
        d = { day: d.day, locked: true, challenge: { text: m.challenge.text || "", has_code: !!embedChallenge.code, ui: m.challenge.ui || {} } };
      }
      if (m.names) { names.her = m.names.her || names.her; names.sign = m.names.sign || names.sign; }
      const n = String(d.day);
      state = { today: isExtra(d.day) ? `${n.slice(0, 4)}-${n.slice(4, 6)}-${n.slice(6)}` : `2026-12-${n.padStart(2, "0")}`, unlocked: Math.min(d.day, 24), days: new Map([[d.day, d]]) };
      if (!$("surprise").open || currentDay !== d.day) { try { render(); } catch {} }
      openSurprise(d.day, { play: !!m.play });
    });
    window.parent.postMessage({ type: "avvento-anteprima-pronta" }, location.origin);
  }

  if (EMBED) startEmbed();
  else if (previewDate) startPreview();
})();
