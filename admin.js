(() => {
  const C = window.CONFIG;
  const $ = (id) => document.getElementById(id);
  const sb = window.supabase.createClient(C.SUPABASE_URL, C.SUPABASE_KEY);
  const MAX = 50 * 1024 * 1024;

  const store = {
    get(k) { try { return localStorage.getItem(k); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch {} },
  };
  if (window.DECOR) DECOR.mount();
  let cal = null;       // il calendario di questo admin: { slug, her_name, signature, intro, code }
  let days = new Map(); // giorno -> riga
  const her = () => (cal && cal.her_name) || "lei";
  let current = null;   // riga in modifica

  // Data di oggi a Roma, "AAAA-MM-GG"
  const romeToday = () => new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Rome", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(new Date());
  const visibleUpTo = () => {
    const t = romeToday();
    if (t < "2026-12-01") return 0;
    if (t > "2026-12-24") return 24;
    const d = Number(t.slice(8));
    return (days.get(d)?.open_at || "") > romeTime() ? d - 1 : d; // casella di oggi con un orario non ancora arrivato
  };
  const romeTime = () => new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Rome", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).format(new Date());

  // Caselle nuove, dal 25 dicembre: day = AAAAMMGG (es. 20270214). Le 24 dell'avvento restano 1..24.
  const FIRST_EXTRA = 20261225;
  const MONTHS = ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"];
  const isExtra = (d) => d >= FIRST_EXTRA;
  const dateNum = (date) => Number(date.replaceAll("-", ""));
  const dayDate = (d) => {
    const n = isExtra(d) ? String(d) : `202612${String(d).padStart(2, "0")}`;
    return `${n.slice(0, 4)}-${n.slice(4, 6)}-${n.slice(6)}`;
  };
  const dayLabel = (d) => (isExtra(d) ? `${d % 100} ${MONTHS[(Math.floor(d / 100) % 100) - 1]}` : `${d} dicembre`);
  const dayYear = (d) => (isExtra(d) ? Math.floor(d / 10000) : 2026);
  const fullLabel = (d) => dayLabel(d) + (dayYear(d) > 2026 ? " " + dayYear(d) : "");
  // "il 14 febbraio" / "l'8 marzo", "del" / "dell'", "Il" / "L'"
  const elide = (d) => isExtra(d) && [8, 11].includes(d % 100);
  const theDay = (d) => (elide(d) ? "l'" : "il ") + dayLabel(d);
  const ofDay = (d) => (elide(d) ? "dell'" : "del ") + dayLabel(d);
  const extraDays = () => [...days.keys()].filter(isExtra).sort((a, b) => a - b);
  const allDays = () => [...Array.from({ length: 24 }, (_, i) => i + 1), ...extraDays()];
  // lei la può già aprire?
  const isVisible = (d) => {
    if (!isExtra(d)) return d <= visibleUpTo();
    const r = days.get(d), t = dateNum(romeToday());
    return !!r && !r.draft && !!isFilled(r) && (d < t || (d === t && (r.open_at || "") <= romeTime()));
  };

  // ---------- login ----------
  async function boot() {
    const { data } = await sb.auth.getSession();
    if (data.session) showPanel();
    else if ($("signup").hidden) $("login").hidden = false;
  }

  $("login-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    $("login-error").textContent = "";
    const { error } = await sb.auth.signInWithPassword({
      email: $("email").value.trim(), password: $("password").value,
    });
    if (error) return ($("login-error").textContent = "Email o password non corretti.");
    $("login").hidden = true;
    showPanel();
  });

  // ---------- nuovo calendario con invito ----------
  const base = new URL("./", location.href).href;
  const slugify = (t) => t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 30);
  let slugTouched = false;
  const showSlug = () => ($("u-slug-hint").textContent = $("u-slug").value
    ? `Il suo link sarà ${base}?c=${$("u-slug").value}` : "Solo minuscole, numeri e trattini.");

  $("to-signup").addEventListener("click", () => { $("login").hidden = true; $("signup").hidden = false; });
  $("to-login").addEventListener("click", () => { $("signup").hidden = true; $("login").hidden = false; });
  if (new URLSearchParams(location.search).has("nuovo")) { $("login").hidden = true; $("signup").hidden = false; }
  $("u-her").addEventListener("input", () => { if (!slugTouched) { $("u-slug").value = slugify($("u-her").value); showSlug(); } });
  $("u-slug").addEventListener("input", () => { slugTouched = true; $("u-slug").value = slugify($("u-slug").value); showSlug(); });

  $("signup-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const err = $("signup-error");
    err.textContent = "";
    const btn = $("u-save");
    btn.disabled = true;
    const email = $("u-email").value.trim(), password = $("u-password").value;
    try {
      const res = await fetch(`${C.SUPABASE_URL}/functions/v1/signup`, {
        method: "POST",
        headers: { "Content-Type": "application/json", apikey: C.SUPABASE_KEY, Authorization: `Bearer ${C.SUPABASE_KEY}` },
        body: JSON.stringify({
          invite: $("u-invite").value, her_name: $("u-her").value, signature: $("u-sign").value,
          slug: $("u-slug").value, code: $("u-code").value, email, password,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Qualcosa è andato storto, riprova.");
      const { error } = await sb.auth.signInWithPassword({ email, password });
      if (error) throw new Error("Calendario creato, ma il login non è riuscito: prova a entrare.");
      $("signup").hidden = true;
      await showPanel();
      toast("Calendario creato 🎉 Ora riempi le caselle!");
    } catch (ex) {
      err.textContent = ex.message;
    } finally {
      btn.disabled = false;
    }
  });

  $("logout").addEventListener("click", async () => {
    await sb.auth.signOut();
    location.reload();
  });

  async function showPanel() {
    $("signup").hidden = true;
    $("panel").hidden = false;
    const { data, error } = await sb.from("calendars").select("*").maybeSingle();
    if (error || !data) return toast("Questo account non ha un calendario: sei admin?");
    cal = data;
    fillSettings();
    const t = romeToday();
    if (t >= "2026-12-01") $("preview-date").value = t;
    await loadDays();
  }

  // ---------- elenco giorni ----------
  async function loadDays() {
    const { data, error } = await sb.from("days").select("*").eq("calendar", cal.slug).order("day");
    if (error) return toast("Non riesco a leggere i giorni: sei admin?");
    days = new Map(data.map((r) => [r.day, r]));
    renderDays();
  }

  const isFilled = (r) => r && (r.title || r.message || r.link_url || (r.media && r.media.length) || (isExtra(r.day) && r.challenge));

  // Piccole icone a linee per il tipo di contenuto
  const SVG = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
  const KIND = {
    text: ["Messaggio", SVG("M5 4h14v16H5zM8 8h8M8 12h8M8 16h5")],
    image: ["Foto", SVG("M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15 9h.01")],
    video: ["Video", SVG("M3 6h13v12H3zM16 10l5-3v10l-5-3")],
    audio: ["Audio", SVG("M12 3a3 3 0 0 1 3 3v6a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM5 11a7 7 0 0 0 14 0M12 18v3")],
    link: ["Link", SVG("M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1")],
    voucher: ["Buono", SVG("M3 7h18v3a2 2 0 0 0 0 4v3H3v-3a2 2 0 0 0 0-4zM14 7v10")],
    challenge: ["Sfida", SVG("M5 7h3.2a2.3 2.3 0 1 1 4.6 0H16v3.2a2.3 2.3 0 1 1 0 4.6V18h-3.2a2.3 2.3 0 1 0-4.6 0H5v-3.2a2.3 2.3 0 1 0 0-4.6z")],
  };
  const ILL = ["star", "sprig", "gift", "tree", "mug", "candycane", "snowflake", "ornaments", "lantern", "reindeer", "house", "pinecone",
    "stars", "candle", "village", "mountains", "holly", "mug", "tree", "gift", "snowflake", "star", "candle", "ornaments"];

  function kindsOf(r) {
    if (!r) return [];
    const k = [];
    if (r.message) k.push("text");
    for (const t of ["image", "video", "audio", "voucher"]) if ((r.media || []).some((m) => m.type === t)) k.push(t);
    if (r.link_url) k.push("link");
    if (r.challenge) k.push("challenge");
    return k;
  }
  const kindIcons = (r) => kindsOf(r).map((k) => `<i title="${KIND[k][0]}">${KIND[k][1]}</i>`).join("");
  const firstEmpty = () => { for (let d = 1; d <= 24; d++) if (!isFilled(days.get(d))) return d; return 0; };

  const shortLabel = (d) => `${d % 100} ${dayLabel(d).split(" ")[1].slice(0, 3)}`;
  // riga di un giorno nella scheda Notifiche
  function notifyRow(d) {
    const r = days.get(d);
    const nr = document.createElement("button");
    nr.type = "button";
    nr.className = "lrow nrow";
    nr.innerHTML = `<span class="ln${isExtra(d) ? " ln-x" : ""}">${isExtra(d) ? shortLabel(d) : d}</span><span class="lt"><small>ore ${notifyTimes(r).m}</small><span class="m"></span><small>${notifyTimes(r).e ? "ore " + notifyTimes(r).e : "sera"}</small><span class="e"></span></span>`;
    for (const [cls, val] of [[".m", r?.notify_morning], [".e", r?.notify_evening]]) {
      const n = nr.querySelector(cls);
      n.textContent = val === "-" ? "Spenta" : val || "Messaggio predefinito";
      if (!val || val === "-") n.classList.add("def");
    }
    nr.addEventListener("click", () => openEditor(d));
    return nr;
  }

  // Caselle nuove, dal 25 dicembre: la più lontana per prima, come le vedrà lei
  function renderExtra() {
    const box = $("extra-days");
    box.textContent = "";
    const list = extraDays().reverse();
    $("extra-none").hidden = list.length > 0;
    for (const d of list) {
      const r = days.get(d), filled = !!isFilled(r), seen = isVisible(d);
      const [cls, state] = r.draft ? ["draft", "✎ Bozza"] : !filled ? ["empty", "○ Vuota"] : seen ? ["ready", "✓ La vede"] : ["ready", "✓ Pronta"];
      const b = document.createElement("button");
      b.type = "button";
      b.className = `lrow xrow ${cls}${seen ? " visible" : ""}`;
      b.innerHTML = `<span class="ln ln-x">${d % 100}<small></small></span><span class="lt"></span><span class="kinds">${kindIcons(r)}</span><span class="pill">${state}</span>`;
      b.querySelector("small").textContent = dayLabel(d).split(" ")[1].slice(0, 3) + (dayYear(d) > 2026 ? " " + dayYear(d) : "");
      b.querySelector(".lt").textContent = filled ? r.title || "(senza titolo)" : "Tocca per riempire";
      b.addEventListener("click", () => openEditor(d));
      box.append(b);
      $("notify-list").append(notifyRow(d));
    }
  }

  function renderDays() {
    const box = $("days"), list = $("days-list"), nl = $("notify-list");
    box.textContent = ""; list.textContent = ""; nl.textContent = "";
    const v = visibleUpTo();
    $("today-line").textContent = v === 0
      ? `${her()} non vede ancora nessuna casella: si parte il 1° dicembre.`
      : `Oggi ${her()} può aprire le caselle fino al ${v} dicembre (bordo dorato).`
        + (v < 24 && days.get(v + 1)?.open_at && romeToday() === dayDate(v + 1) ? ` Quella del ${v + 1} si apre alle ${days.get(v + 1).open_at}.` : "");
    let ready = 0;
    for (let d = 1; d <= 24; d++) {
      const r = days.get(d);
      const filled = !!isFilled(r);
      if (filled) ready++;
      const files = (r?.media || []).filter((m) => m.path).length;

      // casella nella griglia
      const b = document.createElement("button");
      b.type = "button";
      b.className = "day " + (filled ? "ready" : "empty") + (d <= v ? " visible" : "");
      b.innerHTML = `
        <span class="n">${d}</span>
        <span class="pill">${filled ? "✓ Pronta" : "○ Vuota"}</span>
        <span class="t"></span>
        ${filled ? `<span class="meta">${files ? `<span class="files">${SVG("M7 3h7l4 4v14H7zM14 3v4h4")} ${files} file</span>` : ""}<span class="kinds">${kindIcons(r)}</span></span>` : `<span class="plus" aria-hidden="true">+</span>`}
        <span class="ill">${window.DECOR ? DECOR.icon(ILL[d - 1]) : ""}</span>`;
      b.querySelector(".t").textContent = filled ? (r.title || "(senza titolo)") : "Tocca per riempire";
      b.setAttribute("aria-label", `${d} dicembre, ${filled ? "pronta" : "vuota"}`);
      b.addEventListener("click", () => openEditor(d));
      box.appendChild(b);

      // riga nella lista
      const row = document.createElement("button");
      row.type = "button";
      row.className = "lrow " + (filled ? "ready" : "empty");
      row.innerHTML = `<span class="ln">${d}</span><span class="lt"></span><span class="kinds">${kindIcons(r)}</span><span class="pill">${filled ? "✓ Pronta" : "○ Vuota"}</span>`;
      row.querySelector(".lt").textContent = filled ? (r.title || "(senza titolo)") : "—";
      row.addEventListener("click", () => openEditor(d));
      list.appendChild(row);

      nl.appendChild(notifyRow(d));
    }
    renderExtra();
    const pct = Math.round((ready / 24) * 100);
    $("st-ready").textContent = ready;
    $("st-todo").textContent = 24 - ready;
    $("pr-pct").textContent = pct + "%";
    $("pr-bar").style.width = pct + "%";
    $("pr-line").textContent = `${ready} ${ready === 1 ? "sorpresa" : "sorprese"} su 24 ${ready === 1 ? "pronta" : "pronte"}`;
    $("continue").textContent = ready === 24 ? "Tutto pronto 🎉 Rivedi le caselle" : "Continua a creare le sorprese →";
  }

  // ---------- schede e viste ----------
  function showTab(name) {
    document.querySelectorAll(".tab").forEach((t) => t.classList.toggle("active", t.dataset.tab === name));
    document.querySelectorAll("#panel .pane").forEach((p) => (p.hidden = p.dataset.pane !== name));
    $("view-switch").hidden = name !== "caselle";
  }
  document.querySelectorAll(".tab").forEach((t) => t.addEventListener("click", () => showTab(t.dataset.tab)));
  function setView(v) {
    document.querySelectorAll("#view-switch [data-view]").forEach((b) => b.classList.toggle("active", b.dataset.view === v));
    $("days").hidden = v !== "grid";
    $("days-list").hidden = v !== "list";
    store.set("admin-vista", v);
  }
  document.querySelectorAll("#view-switch [data-view]").forEach((b) => b.addEventListener("click", () => setView(b.dataset.view)));
  const go = (tab, field) => { showTab(tab); $(field).focus(); $(field).scrollIntoView({ behavior: "smooth", block: "center" }); };
  $("go-name").addEventListener("click", () => go("grafica", "s-her"));
  $("go-code").addEventListener("click", () => go("impostazioni", "s-code"));
  $("continue").addEventListener("click", () => {
    const d = firstEmpty();
    if (d) openEditor(d);
    else { showTab("caselle"); $("days").scrollIntoView({ behavior: "smooth" }); }
  });
  $("preview-quick").addEventListener("click", () => $("preview-btn").click());
  setView(store.get("admin-vista") === "list" ? "list" : "grid");

  // ---------- editor ----------
  const dlg = $("editor");
  const DEF_LABEL = "Un regalo per te";
  const OFF = "-"; // notifica spenta per quel giorno
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  // confronto stabile (jsonb riordina le chiavi)
  const stable = (o) => JSON.stringify(o, (k, v) => (v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort()) : v));
  const snapshot = () => stable({ ...current, updated_at: null, created_at: null });
  let original = null, saved = "", autoT = null, pane = "msg", thumbs = new Map();
  const CH_UI = ["title", "label", "placeholder", "button", "error", "wait"]; // testi della sfida, tutti suoi

  function setAuto(text, cls = "") { const a = $("ed-auto"); a.textContent = text; a.className = "ed-auto " + cls; }

  // Orari degli avvisi (stessa regola della funzione "notify"): il primo all'orario scelto, oppure all'apertura
  // se è dopo le 8, oppure alle 8. Il promemoria almeno un'ora dopo; dalle 23 in poi niente promemoria.
  function notifyTimes(r) {
    const open = r?.open_at || "", at = r?.notify_at || "";
    const mins = (t) => (t ? Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5)) + 60 : 0);
    const first = at || (open > "08:00" ? open : "");
    const e = Math.max(20 * 60, mins(open), mins(first));
    return { m: first.replace(/^0/, "") || "8:00", first, e: e >= 23 * 60 ? "" : `${Math.floor(e / 60)}:${String(e % 60).padStart(2, "0")}` };
  }

  // Orario di apertura e tutto quello che ne dipende nell'editor
  function openStatus() {
    const { day, open_at } = current;
    $("open-fields").hidden = !$("f-open-on").checked;
    $("open-line").textContent = open_at ? `${her()} la apre ${theDay(day)} dalle ${open_at}. Prima vede solo l'orario.`
      : $("f-open-on").checked ? "Scegli l'orario: finché è vuoto si apre a mezzanotte."
      : `Adesso si apre a mezzanotte, appena inizia ${theDay(day)}.`;
    $("f-open-text").placeholder = `Si apre alle ${open_at || "…"}`;
    const t = notifyTimes(current);
    $("nt-m").textContent = `Notifica delle ${t.m}`;
    $("nt-e").textContent = t.e ? `Promemoria delle ${t.e}` : "Promemoria: non parte, è troppo tardi";
    const early = open_at > (t.first || "08:00");
    $("f-notify-m").placeholder = t.first
      ? `La casella ${ofDay(day)} ${early ? "si apre alle " + open_at : "è pronta da aprire"} 🎁`
      : isExtra(day) ? `La casella ${ofDay(day)} è pronta da aprire 🎁`
      : `Buongiorno${cal.her_name ? " " + cal.her_name : ""}! La casella ${ofDay(day)} è pronta da aprire 🎁`;
    $("nt-at-line").textContent = !current.notify_at ? `Se non scegli, arriva alle ${t.m}${t.first ? ", quando si apre la casella" : ""}.`
      : early ? `Le arriva prima che la casella si apra (${open_at}).` : "";
  }
  function openBadge() {
    const { day } = current, at = days.get(day)?.open_at;
    const badge = $("ed-badge");
    if (isExtra(day)) return extraBadge(badge);
    if (isVisible(day)) {
      badge.textContent = `⚠️ ${her()} può già aprire questa casella: le modifiche le vede subito.`;
      badge.className = "badge-line warn";
    } else {
      badge.textContent = `Crea la sorpresa del ${day} dicembre di ${her()}. Puoi cambiarla quando vuoi.` + (at ? ` Si apre alle ${at}.` : "");
      badge.className = "badge-line";
    }
  }

  // Casella nuova: in bozza lei non la vede e non parte nessun avviso
  function extraBadge(badge) {
    const { day } = current, r = days.get(day) || current;
    const past = day <= dateNum(romeToday());
    badge.className = "badge-line";
    if (r.draft) badge.textContent = `In bozza: ${her()} non la vede e non riceve avvisi. Quando è pronta, accendi "Pronta".`;
    else if (!isFilled(r)) badge.textContent = `È ancora vuota: finché non ci metti qualcosa ${her()} non la vede.`;
    else if (isVisible(day)) {
      badge.textContent = `⚠️ ${her()} può già aprire questa casella: le modifiche le vede subito.`;
      badge.className = "badge-line warn";
    } else badge.textContent = `Pronta: ${her()} la vede ${theDay(day)}${r.open_at ? " alle " + r.open_at : ""}. Prima non sa che c'è.`;
    // la data si cambia finché lei non l'ha vista
    $("f-date").disabled = isVisible(day);
    $("f-date").value = dayDate(day);
    $("ready-line").textContent = r.draft ? "Adesso è una bozza: la vedi solo tu."
      : past ? `${her()} la trova nel calendario.` : `Compare ${theDay(day)}, con l'avviso sul telefono.`;
  }

  function setNotify(k, val) {
    const off = val === OFF;
    $("f-on-" + k).checked = !off;
    $("f-notify-" + k).value = off ? "" : val || "";
    $("f-notify-" + k).disabled = off;
  }

  function fillForm(r) {
    $("f-title").value = r.title || "";
    $("f-message").value = r.message || "";
    $("f-link").value = r.link_url || "";
    $("f-link-label").value = r.link_label || "";
    const v = (r.media || []).find((m) => m.type === "voucher");
    $("f-voucher").value = v?.caption || "";
    $("f-voucher-label").value = v && typeof v.label === "string" ? v.label : DEF_LABEL;
    $("f-outro").value = (r.media || []).find((m) => m.type === "outro")?.caption || "";
    $("f-sign").value = (r.media || []).find((m) => m.type === "sign")?.caption || "";
    const sc = (r.media || []).find((m) => m.type === "scratch");
    $("f-scratch").checked = !!sc;
    $("f-scratch-text").value = sc?.caption || "";
    $("scratch-text-row").hidden = !sc;
    $("f-download").checked = r.allow_download !== false;
    $("f-challenge").checked = !!r.challenge;
    $("f-challenge-text").value = r.challenge_text || "";
    $("f-challenge-code").value = r.challenge_code || "";
    $("challenge-fields").hidden = !r.challenge;
    for (const k of CH_UI) $("f-ch-" + k).value = (r.challenge_ui && r.challenge_ui[k]) || "";
    $("extra-opt").hidden = !isExtra(r.day);
    $("f-ready").checked = !r.draft;
    $("f-open-on").checked = !!r.open_at;
    $("f-open").value = r.open_at || "";
    $("f-open-text").value = r.open_text || "";
    $("f-notify-at").value = r.notify_at || "";
    setNotify("m", r.notify_morning);
    setNotify("e", r.notify_evening);
    $("f-count").textContent = `${$("f-message").value.length} / 20000`;
  }

  // la casella accanto a quella aperta: le 24 e poi le nuove
  function beside(dir) { const l = allDays(); return l[l.indexOf(current.day) + dir]; }

  function openEditor(day) {
    clearTimeout(autoT);
    current = structuredClone(days.get(day) || {
      day, title: "", message: "", link_url: "", link_label: "", media: [],
    });
    current.media = current.media || [];
    original = structuredClone(current);
    $("ed-title").textContent = `${fullLabel(day)}${day === 24 ? " · il gran giorno" : ""}`;
    $("clear-label").textContent = isExtra(day) ? "Elimina casella" : "Svuota giorno";
    openBadge();
    fillForm(current);
    $("f-notify-e").placeholder = `La sorpresa ${ofDay(day)} ti sta ancora aspettando 👀`;
    $("ed-prev").disabled = !beside(-1);
    $("ed-next").disabled = !beside(1);
    $("upload-status").textContent = "";
    $("save-error").textContent = "";
    readForm();
    saved = snapshot();
    setAuto("Salvataggio automatico ✓");
    thumbs = new Map();
    showPane("msg", false);
    renderMedia(true);
    if (!dlg.open) dlg.showModal();
    dlg.scrollTop = 0;
    // giorni salvati prima dell'anteprima dei link: la aggiungo appena apri la casella
    if (/^https?:\/\//i.test(current.link_url || "") && !current.media.some((m) => m.type === "link" && m.href === current.link_url && m.image)) {
      const d0 = day;
      (async () => {
        await refreshLink();
        if (current.day !== d0) return;
        try { await saveRow(); renderPreview(false); } catch {}
      })();
    }
  }

  function readForm() {
    current.title = $("f-title").value.trim();
    current.message = $("f-message").value.trim();
    current.link_url = $("f-link").value.trim();
    current.link_label = $("f-link-label").value.trim();
    current.allow_download = $("f-download").checked;
    if (isExtra(current.day)) current.draft = !$("f-ready").checked;
    current.open_at = $("f-open-on").checked ? $("f-open").value.slice(0, 5) : "";
    current.open_text = $("f-open-text").value.trim();
    current.notify_at = $("f-notify-at").value.slice(0, 5);
    openStatus();
    current.challenge = $("f-challenge").checked;
    current.challenge_text = $("f-challenge-text").value.trim();
    current.challenge_code = $("f-challenge-code").value.trim();
    const keep = current.challenge_ui || {};
    current.challenge_ui = {};
    for (const k of CH_UI) { const v = $("f-ch-" + k).value.trim(); if (v) current.challenge_ui[k] = v; }
    // miniatura sfocata della prima foto (la crea ensureBlur): resta finché non cambia la foto
    if (keep.blur) { current.challenge_ui.blur = keep.blur; current.challenge_ui.blur_src = keep.blur_src; }
    $("challenge-fields").hidden = !current.challenge;
    $("ch-code-texts").hidden = !current.challenge_code;
    $("ch-wait-row").hidden = !!current.challenge_code;
    $("pv-note").hidden = !(pane === "challenge" && current.challenge);
    chStatus();
    current.notify_morning = $("f-on-m").checked ? $("f-notify-m").value.trim() : OFF;
    current.notify_evening = $("f-on-e").checked ? $("f-notify-e").value.trim() : OFF;
    const v = $("f-voucher").value.trim();
    current.media = current.media.filter((m) => m.type !== "voucher");
    if (v) current.media.push({ type: "voucher", caption: v, label: $("f-voucher-label").value.trim(), name: "buono" });
    const outro = $("f-outro").value.trim();
    current.media = current.media.filter((m) => m.type !== "outro");
    if (outro) current.media.push({ type: "outro", caption: outro, name: "frase" });
    const sign = $("f-sign").value.trim();
    current.media = current.media.filter((m) => m.type !== "sign");
    if (sign) current.media.push({ type: "sign", caption: sign, name: "firma" });
    // foto da grattare: un segnaposto nei media (niente colonna nuova); caption = scritta sulla lastra
    current.media = current.media.filter((m) => m.type !== "scratch");
    if ($("f-scratch").checked) current.media.push({ type: "scratch", caption: $("f-scratch-text").value.trim(), name: "gratta" });
    $("scratch-text-row").hidden = !$("f-scratch").checked;
  }

  // Anteprima del link (copertina e titolo di una playlist, un video…): la chiede al server quando il link cambia.
  async function linkInfo(url) {
    try {
      const { data } = await sb.auth.getSession();
      const ac = new AbortController(); setTimeout(() => ac.abort(), 9000);
      const r = await fetch(`${C.SUPABASE_URL}/functions/v1/linkinfo`, {
        method: "POST", signal: ac.signal,
        headers: { "Content-Type": "application/json", apikey: C.SUPABASE_KEY, Authorization: `Bearer ${data.session?.access_token || ""}` },
        body: JSON.stringify({ url }),
      });
      return r.ok ? await r.json() : null;
    } catch { return null; }
  }
  async function refreshLink() {
    const url = current.link_url;
    const old = current.media.find((m) => m.type === "link");
    if (!/^https?:\/\//i.test(url || "")) { current.media = current.media.filter((m) => m.type !== "link"); return; }
    if (old && old.href === url && (old.image || old.checked > Date.now() - 60000)) return;
    const info = await linkInfo(url);
    if (current.link_url !== url) return;
    current.media = current.media.filter((m) => m.type !== "link");
    current.media.push({ type: "link", name: "anteprima", href: url, title: info?.title || "", image: info?.image || "", provider: info?.provider || "", checked: Date.now() });
  }

  async function saveRow() {
    readForm();
    await refreshLink();
    const row = { ...current, calendar: cal.slug, updated_at: new Date().toISOString() };
    delete row.created_at;
    // lo sblocco della sfida lo cambiano solo i tasti Sblocca/Richiudi (o lei col codice), mai il salvataggio automatico
    delete row.challenge_unlocked_at;
    const { data, error } = await sb.from("days").upsert(row, { onConflict: "calendar,day" }).select().single();
    if (error) throw error;
    days.set(data.day, data);
    current = structuredClone(data);
    saved = snapshot();
    renderDays();
    openBadge();
  }

  // salvataggio automatico: 1,2 secondi dopo l'ultima modifica
  function onChange() {
    readForm();
    if (current.challenge && !blurBusy) ensureBlur();
    renderPreview(false);
    updateDots();
    $("f-count").textContent = `${$("f-message").value.length} / 20000`;
    clearTimeout(autoT);
    if (snapshot() === saved) return setAuto("Salvataggio automatico ✓");
    setAuto("Modifiche non salvate…", "wait");
    autoT = setTimeout(autoSave, 1200);
  }
  async function autoSave() {
    clearTimeout(autoT);
    readForm();
    if (snapshot() === saved) return true;
    setAuto("Salvo…", "wait");
    try {
      await saveRow();
      renderPreview(false);
      setAuto("Salvato automaticamente ✓");
      $("save-error").textContent = "";
      return true;
    } catch (err) {
      setAuto("Non salvato", "err");
      $("save-error").textContent = "Salvataggio non riuscito: " + err.message;
      return false;
    }
  }
  $("day-form").addEventListener("input", (e) => { if (e.target.id !== "file") onChange(); });
  $("day-form").addEventListener("change", (e) => { if (e.target.id !== "file") onChange(); });
  for (const k of ["m", "e"]) {
    $("f-on-" + k).addEventListener("change", (e) => {
      const f = $("f-notify-" + k);
      f.disabled = !e.target.checked;
      if (e.target.checked) f.focus();
    });
  }
  $("label-chips").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-v]");
    if (!b) return;
    $("f-voucher-label").value = b.dataset.v;
    onChange();
    renderPreview(true);
  });

  // ---------- sorpresa con sfida ----------
  function chStatus() {
    if (!current) return;
    const open = !!current.challenge_unlocked_at;
    const st = $("ch-status");
    st.classList.toggle("open", open);
    if (open) {
      const t = new Date(current.challenge_unlocked_at).toLocaleString("it-IT", { timeZone: "Europe/Rome", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
      $("ch-state").textContent = `🔓 Sbloccata (${t}): ${her()} vede la sorpresa.`;
    } else {
      const later = !isVisible(current.day) ? ` La casella si apre ${theDay(current.day)}${current.open_at ? " alle " + current.open_at : ""}.` : "";
      $("ch-state").textContent = `🔒 Chiusa: ${her()} vede solo la sfida.${later}`;
    }
    $("ch-unlock").hidden = open;
    $("ch-relock").hidden = !open;
  }
  async function setUnlocked(on) {
    if (!(await autoSave())) return;
    const { data, error } = await sb.from("days").update({ challenge_unlocked_at: on ? new Date().toISOString() : null })
      .eq("calendar", cal.slug).eq("day", current.day).select().single();
    if (error) return ($("save-error").textContent = "Non riesco: " + error.message);
    days.set(data.day, data);
    current.challenge_unlocked_at = data.challenge_unlocked_at;
    original.challenge_unlocked_at = data.challenge_unlocked_at;
    saved = snapshot();
    chStatus();
    renderDays();
    toast(on ? `Sbloccata! ${her()} ora vede la sorpresa 🎉` : "Richiusa: torna a vedere solo la sfida");
  }
  $("ch-unlock").addEventListener("click", () => setUnlocked(true));
  $("ch-relock").addEventListener("click", () => setUnlocked(false));

  async function closeEditor() {
    if (await autoSave()) dlg.close();
  }

  $("day-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = $("save");
    btn.disabled = true;
    try {
      clearTimeout(autoT);
      await saveRow();
      dlg.close();
      toast(isExtra(current.day) ? "Casella salvata 💛" : `${current.day} dicembre salvato 💛`);
    } catch (err) {
      $("save-error").textContent = "Salvataggio non riuscito: " + err.message;
    } finally {
      btn.disabled = false;
    }
  });

  $("ed-close").addEventListener("click", closeEditor);
  dlg.addEventListener("cancel", (e) => { e.preventDefault(); closeEditor(); });
  $("ed-prev").addEventListener("click", async () => { const d = beside(-1); if (d && (await autoSave())) openEditor(d); });
  $("ed-next").addEventListener("click", async () => { const d = beside(1); if (d && (await autoSave())) openEditor(d); });

  // Annulla: rimette i testi com'erano all'apertura (i file caricati o tolti restano come sono)
  $("ed-cancel").addEventListener("click", async () => {
    clearTimeout(autoT);
    fillForm(original);
    readForm();
    if (snapshot() !== saved) {
      try { await saveRow(); } catch (err) { $("save-error").textContent = "Non riesco ad annullare: " + err.message; return; }
      toast("Modifiche annullate");
    }
    dlg.close();
  });

  $("clear-day").addEventListener("click", async () => {
    const extra = isExtra(current.day);
    if (!confirm(extra ? `Eliminare la casella ${ofDay(current.day)}? Testo e file verranno cancellati.` : `Svuotare il ${current.day} dicembre? Testo e file verranno cancellati.`)) return;
    clearTimeout(autoT);
    const paths = current.media.map((m) => m.path).filter(Boolean);
    if (paths.length) await sb.storage.from("surprises").remove(paths);
    const { error } = await sb.from("days").delete().eq("calendar", cal.slug).eq("day", current.day);
    if (error) return ($("save-error").textContent = error.message);
    days.delete(current.day);
    renderDays();
    dlg.close();
    toast(extra ? "Casella eliminata" : "Giorno svuotato");
  });

  // ---------- caselle nuove, dal 25 dicembre ----------
  const minDate = () => (romeToday() > "2026-12-25" ? romeToday() : "2026-12-25");
  $("new-box").addEventListener("click", () => {
    $("new-form").hidden = false;
    $("new-date").min = minDate();
    // la prima data libera
    const d = new Date(minDate() + "T12:00:00Z");
    while (days.has(dateNum(d.toISOString().slice(0, 10)))) d.setUTCDate(d.getUTCDate() + 1);
    $("new-date").value = d.toISOString().slice(0, 10);
    $("new-error").textContent = "";
    $("new-date").focus();
  });
  $("new-cancel").addEventListener("click", () => ($("new-form").hidden = true));
  $("new-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const date = $("new-date").value;
    if (!date || date < minDate()) return ($("new-error").textContent = "Scegli una data da oggi in poi (dal 25 dicembre).");
    const day = dateNum(date);
    if (days.has(day)) { $("new-form").hidden = true; toast(`La casella ${ofDay(day)} c'è già: eccola`); return openEditor(day); }
    $("new-go").disabled = true;
    // nasce in bozza: lei non vede niente finché non accendi "Pronta"
    const { data, error } = await sb.from("days").insert({ calendar: cal.slug, day, draft: true }).select().single();
    $("new-go").disabled = false;
    if (error) return ($("new-error").textContent = "Non riesco a crearla: " + error.message);
    days.set(day, data);
    $("new-form").hidden = true;
    renderDays();
    openEditor(day);
  });
  // la data non fa parte del salvataggio automatico: è la chiave della casella, la sposto a parte
  for (const ev of ["input", "change"]) $("f-date").addEventListener(ev, (e) => e.stopPropagation());
  $("f-date").addEventListener("change", async () => {
    const from = current.day, date = $("f-date").value, to = date ? dateNum(date) : 0;
    const back = (msg) => { $("f-date").value = dayDate(from); $("save-error").textContent = msg; };
    if (to === from) return;
    if (!date || date < minDate()) return back("Scegli una data da oggi in poi.");
    if (days.has(to)) return back(`C'è già una casella ${ofDay(to)}.`);
    if (!(await autoSave())) return;
    const { data, error } = await sb.from("days").update({ day: to }).eq("calendar", cal.slug).eq("day", from).select().single();
    if (error) return back("Data non cambiata: " + error.message);
    days.delete(from);
    days.set(to, data);
    renderDays();
    openEditor(to);
    toast(`Spostata: ${fullLabel(to)}`);
  });

  // Audio che parte da solo quando lei apre la casella (stessa regola del calendario)
  function autoAudio(media = current.media) {
    const a = media.filter((m) => m.type === "audio");
    return a.some((m) => typeof m.autoplay === "boolean") ? a.find((m) => m.autoplay) : a[0];
  }
  function setAutoAudio(target) {
    for (const m of current.media) if (m.type === "audio") m.autoplay = m === target;
  }

  // ---------- schede del contenuto ----------
  const ATTACH = {
    image: ["image/*", "Aggiungi foto", "Le foto diventano polaroid. Sotto ognuna puoi scrivere una didascalia.", "Ancora nessuna foto."],
    video: ["video/*", "Aggiungi un video", "Lei preme play per guardarlo. Meglio video corti (max 50 MB).", "Ancora nessun video."],
    audio: ["audio/*,.mp3,.m4a,.aac,.wav,.ogg,.opus", "Carica un file audio (mp3, m4a…)", "Puoi registrare un vocale qui sotto oppure caricare un file mp3: una canzone, un vocale salvato da WhatsApp, un audio scaricato. Sotto ogni audio puoi scrivere un titolo. Con l'interruttore scegli se parte da solo quando lei apre la casella; se lo spegni, lei lo ascolta premendo ▶. Senza audio suonano dei campanellini.", "Ancora nessun audio."],
  };
  function showPane(name, play = true) {
    pane = name;
    dlg.querySelectorAll(".ed-tab").forEach((t) => {
      t.classList.toggle("on", t.dataset.pane === name);
      t.setAttribute("aria-selected", t.dataset.pane === name);
    });
    dlg.querySelectorAll(".ed-pane").forEach((p) => (p.hidden = !p.dataset.pane.split(" ").includes(name)));
    const a = ATTACH[name];
    if (a) {
      $("file").accept = a[0];
      $("upload-text").textContent = a[1];
      $("attach-hint").textContent = a[2];
      $("rec-box").hidden = name !== "audio";
      $("scratch-box").hidden = name !== "image";
      drawMedia();
    }
    $("pv-note").hidden = !(name === "challenge" && current && current.challenge);
    updateDots();
    if (play && name === "voucher") renderPreview(true);
    if (play) renderPreview(false); // scheda Sfida: l'anteprima mostra la casella chiusa
  }
  document.querySelectorAll(".ed-tab").forEach((t) => t.addEventListener("click", () => showPane(t.dataset.pane)));

  function updateDots() {
    const has = {
      msg: !!($("f-title").value.trim() || $("f-message").value.trim()),
      link: !!$("f-link").value.trim(),
      voucher: !!$("f-voucher").value.trim(),
      challenge: $("f-challenge").checked,
    };
    for (const t of ["image", "video", "audio"]) has[t] = current.media.some((m) => m.type === t);
    document.querySelectorAll(".ed-tab").forEach((t) => t.classList.toggle("has", !!has[t.dataset.pane]));
  }

  // ---------- anteprima dal vivo ----------
  // È la pagina vera di lei (index.html) dentro un riquadro a misura di telefono:
  // le passo il giorno così com'è nell'editor e lei lo disegna con lo stesso codice.
  const PV_W = 390, PV_H = 780;
  let pvFrame = null, pvBox = null, pvReady = false, pvPlay = false, pvT = null;

  function pvData() {
    const d = current;
    return {
      day: d.day, title: d.title || "", message: d.message || "",
      link_url: d.link_url || "", link_label: d.link_label || "", allow_download: d.allow_download !== false,
      media: (d.media || []).map((m) => ({
        type: m.type, name: m.name, caption: m.caption ?? "", url: m.path ? thumbs.get(m.path) ?? null : null,
        ...(typeof m.label === "string" ? { label: m.label } : {}),
        ...(typeof m.autoplay === "boolean" ? { autoplay: m.autoplay } : {}),
        ...(m.type === "link" ? { title: m.title ?? "", image: m.image ?? "", provider: m.provider ?? "", href: m.href ?? "" } : {}),
      })),
    };
  }

  function fitPreview() {
    if (!pvBox) return;
    const w = pvBox.clientWidth || PV_W;
    const k = w / PV_W;
    pvFrame.style.transform = `scale(${k})`;
    pvBox.style.height = Math.round(PV_H * k) + "px";
  }

  function mountPreview() {
    const pv = $("pv");
    pv.textContent = "";
    pvBox = el("div", "pv-phone");
    pvFrame = document.createElement("iframe");
    pvFrame.title = "Anteprima: quello che vede lei";
    pvFrame.src = `index.html?embed=1${cal.slug === "olly" ? "" : "&c=" + encodeURIComponent(cal.slug)}`;
    pvBox.append(pvFrame);
    pv.append(pvBox);
    if (window.ResizeObserver) new ResizeObserver(fitPreview).observe(pvBox);
    fitPreview();
  }

  window.addEventListener("message", (e) => {
    if (e.origin !== location.origin || !pvFrame || e.source !== pvFrame.contentWindow) return;
    if (e.data && e.data.type === "avvento-anteprima-pronta") { pvReady = true; sendPreview(); }
  });

  function sendPreview() {
    if (!pvReady || !current) return;
    pvFrame.contentWindow.postMessage({
      type: "avvento-anteprima", day: pvData(), play: pvPlay,
      ...(pane === "challenge" && current.challenge ? { challenge: { text: current.challenge_text || "", code: current.challenge_code || "", ui: current.challenge_ui || {} } } : {}),
      names: { her: cal.her_name || "", sign: cal.signature || "" },
    }, location.origin);
    pvPlay = false;
  }

  function renderPreview(play) {
    if (play) pvPlay = true;
    if (!pvFrame) mountPreview();
    fitPreview();
    clearTimeout(pvT);
    pvT = setTimeout(sendPreview, 150);
  }

  // ---------- file ----------
  function kindOf(file) {
    if (file.type.startsWith("image/")) return "image";
    if (file.type.startsWith("video/")) return "video";
    if (file.type.startsWith("audio/")) return "audio";
    const ext = file.name.split(".").pop().toLowerCase();
    if (["heic", "jpg", "jpeg", "png", "gif", "webp"].includes(ext)) return "image";
    if (["mp4", "mov", "m4v", "webm"].includes(ext)) return "video";
    if (["mp3", "m4a", "aac", "wav", "ogg", "opus"].includes(ext)) return "audio";
    return null;
  }

  $("file").addEventListener("change", async (e) => {
    const files = [...e.target.files];
    e.target.value = "";
    for (const [i, file] of files.entries()) await uploadFile(file, `${i + 1} di ${files.length}`);
  });

  // Carica un file nel giorno aperto e lo salva subito. true se è andato bene.
  async function uploadFile(file, label = "") {
    const status = $("upload-status");
    {
      const type = kindOf(file);
      if (!type) { status.textContent = `"${file.name}" non è foto, video o audio.`; return false; }
      if (file.size > MAX) { status.textContent = `"${file.name}" pesa più di 50 MB: comprimilo e riprova.`; return false; }
      status.textContent = `Caricamento ${label ? label + ": " : ""}${file.name}…`;
      const safe = file.name.normalize("NFD").replace(/[^\w.-]+/g, "_").slice(-60);
      const path = `${cal.slug}/giorno-${current.day}/${Date.now()}-${safe}`;
      const { error } = await sb.storage.from("surprises").upload(path, file, { contentType: file.type || undefined });
      if (error) { status.textContent = `Errore con "${file.name}": ${error.message}`; return false; }
      const item = { path, type, name: file.name };
      if (type === "audio") {
        const first = !current.media.some((m) => m.type === "audio");
        if (!first) setAutoAudio(autoAudio()); // rende esplicita la scelta attuale
        item.autoplay = first;
      }
      current.media.push(item);
      try { await saveRow(); } catch (err) { status.textContent = "File caricato ma non salvato: " + err.message; return false; }
      renderMedia(); updateDots();
      status.textContent = `Caricato: ${file.name} ✓`;
      return true;
    }
  }

  // ---------- registra un vocale ----------
  const REC_MAX = 120; // secondi
  let rec = null, recStream = null, recBlob = null, recTimer = null, recUrl = null;
  const recType = () => ["audio/mp4", "audio/webm;codecs=opus", "audio/webm", "audio/ogg"]
    .find((t) => window.MediaRecorder && MediaRecorder.isTypeSupported(t)) || "";

  function recUI(mode, text = "") {
    $("rec-start").hidden = mode !== "idle";
    $("rec-live").hidden = mode !== "live";
    $("rec-done").hidden = mode !== "done";
    $("rec-msg").textContent = text;
  }
  function recReset() {
    clearInterval(recTimer);
    try { if (rec && rec.state !== "inactive") rec.stop(); } catch {}
    recStream?.getTracks().forEach((t) => t.stop());
    rec = recStream = recBlob = null;
    if (recUrl) URL.revokeObjectURL(recUrl);
    recUrl = null;
    $("rec-play").removeAttribute("src");
    recUI("idle");
  }

  $("rec-start").addEventListener("click", async () => {
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      return recUI("idle", "Questo browser non registra: usa \"Carica un audio\" con un vocale fatto dal telefono.");
    }
    recUI("idle", "Il telefono ti chiederà di usare il microfono: tocca Consenti.");
    try {
      recStream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch {
      return recUI("idle", "Senza il permesso del microfono non posso registrare. Puoi riattivarlo nelle impostazioni del browser.");
    }
    const type = recType();
    rec = new MediaRecorder(recStream, type ? { mimeType: type, audioBitsPerSecond: 64000 } : undefined);
    const chunks = [];
    rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    rec.onstop = () => {
      clearInterval(recTimer);
      recStream?.getTracks().forEach((t) => t.stop());
      recBlob = new Blob(chunks, { type: rec.mimeType || type || "audio/webm" });
      recUrl = URL.createObjectURL(recBlob);
      $("rec-play").src = recUrl;
      recUI("done", "Riascoltalo: se ti piace tocca \"Usa questo\".");
    };
    const start = Date.now();
    rec.start(1000);
    recUI("live");
    const tick = () => {
      const sec = Math.floor((Date.now() - start) / 1000);
      $("rec-time").textContent = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")} / 2:00`;
      if (sec >= REC_MAX && rec.state === "recording") rec.stop();
    };
    tick();
    recTimer = setInterval(tick, 250);
  });

  $("rec-stop").addEventListener("click", () => { if (rec && rec.state === "recording") rec.stop(); });
  $("rec-redo").addEventListener("click", () => { recReset(); $("rec-start").click(); });
  $("rec-use").addEventListener("click", async () => {
    if (!recBlob) return;
    const btn = $("rec-use");
    btn.disabled = true;
    const ext = /mp4|aac/.test(recBlob.type) ? "m4a" : /ogg/.test(recBlob.type) ? "ogg" : "webm";
    const file = new File([recBlob], `vocale-${current.day}.${ext}`, { type: recBlob.type.split(";")[0] });
    const ok = await uploadFile(file);
    btn.disabled = false;
    if (ok) { recReset(); $("upload-status").textContent = `Vocale salvato ✓ ${autoAudio() && autoAudio().name === file.name ? "Parte da solo quando apre la casella." : "Lei lo ascolta premendo ▶ (puoi farlo partire da solo con l'interruttore)."}`; }
  });
  dlg.addEventListener("close", recReset);
  dlg.addEventListener("close", () => { if (pvReady) pvFrame.contentWindow.postMessage({ type: "avvento-anteprima-stop" }, location.origin); });
  // tornando al calendario: rimetti la scheda Caselle visibile e ricarica l'elenco dal server
  dlg.addEventListener("close", () => {
    if (!document.querySelector("#panel .pane:not([hidden])")) showTab("caselle");
    renderDays();
    loadDays().catch(() => {});
  });

  // Sorpresa con sfida: dalla prima foto creo una miniatura minuscola (16 px) da mostrarle sfocata
  // sopra il campo del codice. Da 16 px non si ricostruisce la foto: la vera arriva solo dopo lo sblocco.
  let blurBusy = "";
  async function ensureBlur() {
    if (!current) return;
    const ui = current.challenge_ui || (current.challenge_ui = {});
    const img = current.challenge ? current.media.find((m) => m.type === "image" && m.path) : null;
    if (!img) {
      if (ui.blur) { delete ui.blur; delete ui.blur_src; onChange(); }
      return;
    }
    if (ui.blur && ui.blur_src === img.path) return;
    if (blurBusy === img.path) return;
    blurBusy = img.path;
    const day = current.day;
    try {
      // scarico il file con il client (niente problemi di CORS sul disegno nel canvas)
      const { data: blob, error } = await sb.storage.from("surprises").download(img.path);
      if (error || !blob) throw error || new Error("download");
      let src, w, h;
      if (window.createImageBitmap) {
        src = await createImageBitmap(blob); w = src.width; h = src.height;
      } else {
        src = new Image(); src.src = URL.createObjectURL(blob); await src.decode(); w = src.naturalWidth; h = src.naturalHeight;
      }
      const k = 16 / Math.max(w, h);
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(w * k));
      c.height = Math.max(1, Math.round(h * k));
      c.getContext("2d").drawImage(src, 0, 0, c.width, c.height);
      const data = c.toDataURL("image/jpeg", 0.6);
      if (!current || current.day !== day) return;
      current.challenge_ui = { ...(current.challenge_ui || {}), blur: data, blur_src: img.path };
      onChange();
    } catch (e) { console.warn("miniatura sfocata non creata", e); /* resta il velo semplice */ } finally { blurBusy = ""; }
  }

  async function renderMedia(play = false) {
    const day = current.day;
    const need = current.media.filter((m) => ["image", "video", "audio"].includes(m.type) && m.path && !thumbs.has(m.path)).map((m) => m.path);
    drawMedia();
    renderPreview(play);
    if (!need.length) return ensureBlur();
    const { data } = await sb.storage.from("surprises").createSignedUrls(need, 3600);
    if (current.day !== day) return;
    for (const s of data || []) if (s.signedUrl) thumbs.set(s.path, s.signedUrl);
    drawMedia();
    renderPreview(false);
    ensureBlur();
  }

  function drawMedia() {
    const list = $("media-list");
    list.textContent = "";
    const show = ATTACH[pane] ? pane : null;
    let n = 0;
    current.media.forEach((m) => {
      if (m.type === "voucher" || m.type !== show) return;
      n++;
      const li = document.createElement("li");
      const th = document.createElement("span");
      th.className = "thumb";
      if (m.type === "image" && thumbs.get(m.path)) th.style.backgroundImage = `url("${thumbs.get(m.path)}")`;
      else th.textContent = m.type === "video" ? "🎬" : m.type === "audio" ? "🎧" : "🖼️";
      const name = document.createElement("span");
      name.className = "name"; name.textContent = m.name;
      if (m.type === "image") {
        name.textContent = "";
        const cap = document.createElement("input");
        cap.className = "caption"; cap.maxLength = 80;
        cap.placeholder = "Didascalia (facoltativa)";
        cap.value = m.caption || "";
        cap.addEventListener("input", () => { m.caption = cap.value.trim(); });
        const fn = document.createElement("small");
        fn.textContent = m.name;
        name.append(cap, fn);
      }
      if (m.type === "audio") {
        name.textContent = "";
        const cap = document.createElement("input");
        cap.className = "caption"; cap.maxLength = 80;
        cap.placeholder = "Titolo (facoltativo), es. La nostra canzone";
        cap.value = m.caption || "";
        cap.addEventListener("input", () => { m.caption = cap.value.trim(); });
        cap.addEventListener("change", async () => {
          renderPreview(false);
          try { await saveRow(); setAuto("Salvato automaticamente ✓"); } catch (err) { $("save-error").textContent = "Non salvato: " + err.message; }
        });
        const fn = document.createElement("small");
        fn.textContent = m.name;
        name.append(cap, fn);
        const sw = el("label", "auto-sw");
        const inp = document.createElement("input");
        inp.type = "checkbox"; inp.checked = autoAudio() === m;
        inp.addEventListener("change", async () => {
          setAutoAudio(inp.checked ? m : null);
          drawMedia(); renderPreview(false);
          try { await saveRow(); setAuto("Salvato automaticamente ✓"); } catch (err) { $("save-error").textContent = "Non salvato: " + err.message; }
        });
        const knob = el("span", "switch");
        knob.append(inp, el("span"));
        sw.append(knob, el("small", "", "Parte da solo"));
        name.append(sw);
      }
      const del = document.createElement("button");
      del.type = "button"; del.textContent = "Togli";
      del.addEventListener("click", async () => {
        del.disabled = true;
        await sb.storage.from("surprises").remove([m.path]);
        current.media = current.media.filter((x) => x !== m);
        try { await saveRow(); } catch {}
        renderMedia();
        updateDots();
      });
      li.append(th, name, del);
      list.append(li);
    });
    $("attach-none").hidden = n > 0 || !show;
    if (show) $("attach-none").textContent = ATTACH[show][3];
  }

  // ---------- anteprima ----------
  $("preview-btn").addEventListener("click", () => {
    const d = $("preview-date").value;
    if (d) window.open(`index.html?preview=${d}${cal.slug === "olly" ? "" : "&c=" + cal.slug}`, "_blank");
  });

  // ---------- impostazioni del calendario ----------
  const herLink = () => new URL(cal.slug === "olly" ? "./" : `./?c=${cal.slug}`, location.href).href;

  function fillSettings() {
    $("panel-title").textContent = `Le sorprese di ${her()}`;
    document.title = `Admin · ${her()}`;
    $("s-her").value = cal.her_name;
    $("s-sign").value = cal.signature;
    $("s-intro").value = cal.intro;
    $("s-after-title").value = cal.after_ui?.title || "";
    $("s-after-intro").value = cal.after_ui?.intro || "";
    $("s-code").value = cal.code || "";
    $("s-code").placeholder = cal.slug === "olly" ? "(quella già impostata in Supabase)" : "Es. il nome del vostro posto";
    $("s-link").value = herLink();
    $("s-notify-line").textContent = `Ogni giorno alle 8 (o all'orario che scegli in ogni casella) e, se non ha ancora aperto la casella, alle 20. ${her()} le attiva con il bottone 🔔 nel calendario.`;
    document.querySelectorAll(".her-name").forEach((n) => (n.textContent = her()));
    peek();
    if (!cal.her_name) showTab("grafica");
    else if (!cal.code && cal.slug !== "olly") showTab("impostazioni");
  }
  function peek() {
    $("peek-her").textContent = $("s-her").value.trim() || "lei";
    $("peek-intro").textContent = $("s-intro").value.trim();
    $("peek-sign").textContent = $("s-sign").value.trim();
  }
  ["s-her", "s-intro", "s-sign"].forEach((id) => $(id).addEventListener("input", peek));

  $("settings-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    $("s-error").textContent = "";
    const code = $("s-code").value.trim();
    if (!$("s-her").value.trim()) { showTab("grafica"); return ($("s-error").textContent = "Scrivi il nome di lei."); }
    if (!code && cal.slug !== "olly") { showTab("impostazioni"); return ($("s-error").textContent = "Scegli una parola segreta, sennò lei non può entrare."); }
    const patch = {
      her_name: $("s-her").value.trim(), signature: $("s-sign").value.trim(),
      intro: $("s-intro").value.trim(), code: code || null,
      after_ui: { title: $("s-after-title").value.trim(), intro: $("s-after-intro").value.trim() },
    };
    const saves = document.querySelectorAll(".s-save");
    saves.forEach((b) => (b.disabled = true));
    const { data, error } = await sb.from("calendars").update(patch).eq("slug", cal.slug).select().single();
    saves.forEach((b) => (b.disabled = false));
    if (error) return ($("s-error").textContent = "Non salvato: " + error.message);
    cal = data;
    fillSettings();
    renderDays();
    toast("Calendario salvato 💛");
  });

  $("s-test").addEventListener("click", async () => {
    const btn = $("s-test");
    btn.disabled = true;
    try {
      const { data } = await sb.auth.getSession();
      const res = await fetch(`${C.SUPABASE_URL}/functions/v1/notify`, {
        method: "POST",
        headers: { "Content-Type": "application/json", apikey: C.SUPABASE_KEY, Authorization: `Bearer ${data.session.access_token}` },
        body: JSON.stringify({ test: true }),
      });
      const r = await res.json();
      if (!res.ok) throw new Error();
      $("s-notify-line").textContent = r.devices
        ? `Notifiche: attive su ${r.devices} ${r.devices === 1 ? "telefono" : "telefoni"}. Prova mandata a ${r.sent}.`
        : `Notifiche: ${her()} non le ha ancora attivate (bottone 🔔 nel calendario).`;
    } catch {
      $("s-notify-line").textContent = "Notifiche: non riesco a mandare la prova, riprova tra poco.";
    } finally { btn.disabled = false; }
  });

  const copyLink = async () => {
    try { await navigator.clipboard.writeText(herLink()); toast("Link copiato 🔗"); }
    catch { go("impostazioni", "s-link"); $("s-link").select(); }
  };
  $("s-copy").addEventListener("click", copyLink);
  $("s-copy2").addEventListener("click", copyLink);

  let toastTimer;
  function toast(text) {
    const t = $("toast");
    t.textContent = text; t.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove("show"), 2400);
  }

  boot();
})();
