// "Cartolina": disegna la sorpresa del giorno su un canvas (niente librerie, funziona anche su iPhone).
// POSTCARD.make(day, data, { her, sign }) -> Promise<Blob> (JPEG verticale 1080px)
window.POSTCARD = (() => {
  const W = 1080, PAD = 70, CW = W - PAD * 2; // larghezza del foglio
  const INK = "#3a1017", WINE = "#7c1622", RED = "#b3222a", CREAM = "#fbf3e3";
  const SERIF = "'Playfair Display', Georgia, serif";
  const BODY = "'EB Garamond', Georgia, serif";
  const HAND = "Caveat, 'Segoe Script', cursive";

  const loadImg = (src) => new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = ko; i.src = src; });

  // Foto da un altro dominio: la scarico come blob così il canvas non si "sporca" (CORS).
  async function photo(url) {
    const blob = await fetch(url, { mode: "cors" }).then((r) => { if (!r.ok) throw 0; return r.blob(); });
    const u = URL.createObjectURL(blob);
    try { return await loadImg(u); } finally { setTimeout(() => URL.revokeObjectURL(u), 5000); }
  }
  // Copertina di un video: un fotogramma dopo mezzo secondo (se il telefono lo permette).
  function videoFrame(url) {
    return new Promise((ok, ko) => {
      const v = document.createElement("video");
      v.crossOrigin = "anonymous"; v.muted = true; v.playsInline = true; v.preload = "auto"; v.src = url;
      const t = setTimeout(() => ko(new Error("timeout")), 6000);
      v.addEventListener("loadeddata", () => { v.currentTime = Math.min(0.5, (v.duration || 1) / 2); }, { once: true });
      v.addEventListener("seeked", () => {
        clearTimeout(t);
        const c = document.createElement("canvas");
        c.width = v.videoWidth; c.height = v.videoHeight;
        try { c.getContext("2d").drawImage(v, 0, 0); ok(c); } catch (e) { ko(e); }
      }, { once: true });
      v.addEventListener("error", () => { clearTimeout(t); ko(new Error("video")); }, { once: true });
    });
  }

  function lines(ctx, text, max) {
    const out = [];
    for (const para of String(text).split(/\n/)) {
      let cur = "";
      for (const w of para.split(/\s+/)) {
        const t = cur ? cur + " " + w : w;
        if (ctx.measureText(t).width > max && cur) { out.push(cur); cur = w; } else cur = t;
      }
      out.push(cur);
    }
    return out;
  }
  function spaced(ctx, text, x, y, sp) { // testo con spaziatura tra le lettere, centrato su x
    const chars = [...text];
    const w = chars.reduce((a, ch) => a + ctx.measureText(ch).width + sp, -sp);
    let cx = x - w / 2;
    ctx.textAlign = "left";
    for (const ch of chars) { ctx.fillText(ch, cx, y); cx += ctx.measureText(ch).width + sp; }
    ctx.textAlign = "center";
    return w;
  }
  function rr(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, y, w, h, r) : ctx.rect(x, y, w, h); }
  function cover(ctx, img, x, y, w, h) {
    const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
    const s = Math.max(w / iw, h / ih), sw = w / s, sh = h / s;
    ctx.drawImage(img, (iw - sw) / 2, (ih - sh) / 2, sw, sh, x, y, w, h);
  }

  async function make(day, d, opt = {}) {
    await Promise.all([
      `italic 700 60px ${SERIF}`, `700 30px ${SERIF}`, `400 40px ${BODY}`, `600 60px ${HAND}`,
    ].map((f) => document.fonts?.load(f).catch(() => {})));

    const media = (d && d.media) || [];
    // carico in anticipo foto, copertine e fiocco
    const pics = [];
    for (const f of media) {
      if (!f.url || (f.type !== "image" && f.type !== "video")) continue;
      if (pics.length >= 3) break;
      let img = null;
      try { img = f.type === "image" ? await photo(f.url) : await videoFrame(f.url); } catch { img = null; }
      pics.push({ img, type: f.type, caption: f.caption || "" });
    }
    const li = media.find((f) => f.type === "link");
    let linkImg = null;
    if (d && d.link_url && li && li.image) { try { linkImg = await photo(li.image); } catch { linkImg = null; } }
    let bow = null;
    if (window.DECOR) {
      const svg = DECOR.bow().replace("<svg ", '<svg xmlns="http://www.w3.org/2000/svg" width="240" height="160" ');
      try { bow = await loadImg("data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg)); } catch { bow = null; }
    }

    // prima misuro, poi disegno (stessa funzione, con draw=false/true)
    const c = document.createElement("canvas");
    const ctx = c.getContext("2d");
    const voucher = media.find((f) => f.type === "voucher");
    const audios = media.filter((f) => f.type === "audio").length;
    const title = (d && d.title) || (day === 24 ? "Buon Natale!" : day > 24 ? "" : "La sorpresa di oggi");

    // una polaroid centrata in cx, col bordo alto a y; foto pw x ph
    function pola(p, cx, y, pw, ph, rot, font, side = 26) {
      const capH = font >= 50 ? 130 : 110, fh = ph + side + capH - 26 + 26;
      ctx.save(); ctx.translate(cx, y + fh / 2); ctx.rotate(rot);
      ctx.shadowColor = "rgba(0,0,0,.28)"; ctx.shadowBlur = 26; ctx.shadowOffsetY = 12;
      ctx.fillStyle = "#fffdf8"; ctx.fillRect(-pw / 2 - side, -fh / 2, pw + side * 2, fh); ctx.shadowColor = "transparent";
      const top = -fh / 2 + side;
      if (p.img) cover(ctx, p.img, -pw / 2, top, pw, ph);
      else { ctx.fillStyle = "#e9dfcf"; ctx.fillRect(-pw / 2, top, pw, ph); ctx.fillStyle = WINE; ctx.font = `400 44px ${BODY}`; ctx.fillText(p.type === "video" ? "🎬" : "📷", 0, top + ph / 2); }
      if (p.type === "video" && p.img) { // simbolo play sulla copertina
        const cy = top + ph / 2;
        ctx.fillStyle = "rgba(0,0,0,.45)"; ctx.beginPath(); ctx.arc(0, cy, 60, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.moveTo(-18, cy - 30); ctx.lineTo(32, cy); ctx.lineTo(-18, cy + 30); ctx.fill();
      }
      const tw = Math.min(180, pw * 0.4);
      ctx.fillStyle = "rgba(225,205,160,.75)"; ctx.fillRect(-tw / 2, -fh / 2 - 22, tw, 48); // scotch
      ctx.fillStyle = "#4a2a22"; ctx.font = `600 ${font}px ${HAND}`;
      let cap = (p.caption || "♡").slice(0, 40);
      while (ctx.measureText(cap).width > pw + side && cap.length > 3) cap = cap.slice(0, -2);
      if (cap !== (p.caption || "♡").slice(0, 40)) cap += "…";
      ctx.fillText(cap, 0, fh / 2 - (font >= 50 ? 38 : 34));
      ctx.restore();
    }

    function layout(draw) {
      let y = PAD + 90;
      ctx.textAlign = "center"; ctx.textBaseline = "alphabetic";
      // data
      ctx.font = `700 30px ${SERIF}`; ctx.fillStyle = WINE;
      if (draw) {
        const w = spaced(ctx, (opt.label || `${day} dicembre`).toUpperCase(), W / 2, y, 9);
        ctx.fillRect(W / 2 - w / 2 - 110, y - 10, 80, 2); ctx.fillRect(W / 2 + w / 2 + 30, y - 10, 80, 2);
      }
      y += 95;
      // titolo
      ctx.font = `italic 700 72px ${SERIF}`;
      for (const l of lines(ctx, title, CW - 120)) { if (draw) { ctx.fillStyle = WINE; ctx.fillText(l, W / 2, y); } y += 84; }
      // fiocco
      if (bow) { if (draw) ctx.drawImage(bow, W / 2 - 120, y - 40, 240, 160); y += 140; } else y += 20;

      // buono: cornice rossa, biglietto panna, sigillo di ceralacca
      if (voucher) {
        const bw = CW - 160, th = 320, cy = y + th / 2 + 30;
        if (draw) {
          ctx.save(); ctx.translate(W / 2, cy); ctx.rotate(-0.028);
          ctx.shadowColor = "rgba(50,5,10,.4)"; ctx.shadowBlur = 30; ctx.shadowOffsetY = 12;
          const mg = ctx.createRadialGradient(-bw / 3, -th / 3, 20, 0, 0, bw);
          mg.addColorStop(0, "#a61c24"); mg.addColorStop(1, "#5e0a10");
          ctx.fillStyle = mg; rr(ctx, -bw / 2 - 30, -th / 2 - 30, bw + 60, th + 60, 18); ctx.fill(); ctx.shadowColor = "transparent";
          ctx.setLineDash([10, 8]); ctx.strokeStyle = "rgba(255,214,196,.4)"; ctx.lineWidth = 3;
          rr(ctx, -bw / 2 - 18, -th / 2 - 18, bw + 36, th + 36, 12); ctx.stroke(); ctx.setLineDash([]);
          ctx.restore();
          ctx.save(); ctx.translate(W / 2, cy); ctx.rotate(0.014);
          ctx.shadowColor = "rgba(50,5,10,.35)"; ctx.shadowBlur = 12; ctx.shadowOffsetY = 6;
          ctx.fillStyle = CREAM; rr(ctx, -bw / 2, -th / 2, bw, th, 10); ctx.fill(); ctx.shadowColor = "transparent";
          ctx.fillStyle = "#7d1219"; for (const sx of [-bw / 2, bw / 2]) { ctx.beginPath(); ctx.arc(sx, 0, 24, 0, Math.PI * 2); ctx.fill(); }
          ctx.setLineDash([8, 8]); ctx.strokeStyle = "rgba(142,27,34,.35)"; ctx.lineWidth = 3;
          ctx.strokeRect(-bw / 2 + 40, -th / 2 + 18, bw - 80, th - 36); ctx.setLineDash([]);
          const label = typeof voucher.label === "string" ? voucher.label.trim() : "Un regalo per te";
          ctx.fillStyle = "#7c1622"; ctx.font = `700 26px ${SERIF}`;
          if (label) spaced(ctx, label.toUpperCase(), 0, -th / 2 + 72, 6);
          ctx.font = `600 66px ${HAND}`;
          const vl = lines(ctx, voucher.caption || "una sorpresa", bw - 140).slice(0, 3);
          const top = -th / 2 + (label ? 142 : 112) + (3 - vl.length) * 22;
          vl.forEach((l, i) => ctx.fillText(l, 0, top + i * 66));
          ctx.font = `400 40px ${BODY}`; ctx.fillStyle = "#a3222b"; ctx.fillText("♡", 0, th / 2 - 30);
          ctx.restore();
          // sigillo
          const sx = W / 2 + bw / 2 + 4, sy = cy + th / 2 + 10;
          ctx.save(); ctx.shadowColor = "rgba(40,0,6,.45)"; ctx.shadowBlur = 14; ctx.shadowOffsetY = 6;
          const sg = ctx.createRadialGradient(sx - 18, sy - 20, 6, sx, sy, 70);
          sg.addColorStop(0, "#cf3a42"); sg.addColorStop(.6, "#8e141c"); sg.addColorStop(1, "#5e0a10");
          ctx.fillStyle = sg; ctx.beginPath(); ctx.ellipse(sx, sy, 64, 60, -0.3, 0, Math.PI * 2); ctx.fill(); ctx.restore();
          ctx.strokeStyle = "rgba(0,0,0,.25)"; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(sx, sy, 44, 0, Math.PI * 2); ctx.stroke();
          ctx.fillStyle = "#6e0a12"; ctx.font = `400 50px ${BODY}`; ctx.fillText("♥", sx, sy + 17);
        }
        y += th + 120;
      }

      // polaroid: con un numero dispari la prima da sola, poi a coppie (proporzioni vere, sparse)
      const ratio = (p) => (p.img ? (p.img.naturalWidth || p.img.width) / (p.img.naturalHeight || p.img.height) : 1.2);
      let i = 0;
      if (pics.length % 2) {
        const p = pics[i++], pw = 760, ph = Math.round(Math.min(Math.max(pw / ratio(p), 430), 980));
        if (draw) pola(p, W / 2, y, pw, ph, -0.035, 50);
        y += ph + 156 + 50;
      }
      for (let k = 0; i < pics.length; i += 2, k++) {
        const p1 = pics[i], p2 = pics[i + 1], r1 = ratio(p1), r2 = ratio(p2);
        const drop = 60;
        if (r1 > 1.15 && r2 > 1.15) { // tutte e due orizzontali: una sopra l'altra, sfalsate
          const pw = 660, h1 = Math.round(pw / r1), h2 = Math.round(pw / r2);
          if (draw) {
            pola(p1, PAD + 40 + pw / 2 + 26, y, pw, h1, -0.04, 44);
            pola(p2, W - PAD - 40 - pw / 2 - 26, y + h1 + 136 + 4, pw, h2, 0.035, 44);
          }
          y += h1 + h2 + 272 + 4 + 60;
        } else { // affiancate, stessa altezza, la seconda più in basso e un po' sopra la prima
          const rr1 = Math.min(Math.max(r1, 0.5), 1.9), rr2 = Math.min(Math.max(r2, 0.5), 1.9);
          const inner = CW - 60 - 4 * 18 + 40, ph = Math.round(Math.min(inner / (rr1 + rr2), 720));
          const w1 = Math.round(ph * rr1), w2 = Math.round(ph * rr2), tot = w1 + w2 + 4 * 18 - 40;
          const x0 = W / 2 - tot / 2;
          const y1 = y + (k % 2 ? drop : 0), y2 = y + (k % 2 ? 0 : drop);
          if (draw) {
            pola(p1, x0 + 18 + w1 / 2, y1, w1, ph, k % 2 ? 0.05 : -0.06, 40, 18);
            pola(p2, x0 + w1 + 36 - 40 + 18 + w2 / 2, y2, w2, ph, k % 2 ? -0.04 : 0.05, 40, 18);
          }
          y += ph + 110 + drop + 60;
        }
      }

      // messaggio
      if (d && d.message) {
        ctx.font = `400 ${mf}px ${BODY}`; ctx.fillStyle = INK;
        y += 20;
        const lh = Math.round(mf * 1.38);
        for (const l of lines(ctx, d.message, CW - 140)) { if (draw) ctx.fillText(l, W / 2, y); y += lh; }
      }
      // audio e link
      const extra = [];
      if (audios) extra.push(audios === 1 ? "🎧 con un vocale" : `🎧 con ${audios} audio`);

      if (extra.length) {
        y += 20; ctx.font = `italic 400 34px ${BODY}`; ctx.fillStyle = "#8a6a6f";
        if (draw) ctx.fillText(extra.join("   ·   "), W / 2, y);
        y += 40;
      }
      // link (playlist, video…) come cartoncino con copertina
      if (d && d.link_url) {
        const lw = 760, ih = linkImg ? Math.round(lw * (/spotify/.test(d.link_url) ? 0.62 : 0.5625)) : 0, lh = ih + 130;
        y += 30;
        if (draw) {
          const lx = W / 2 - lw / 2;
          ctx.save(); ctx.shadowColor = "rgba(90,30,20,.25)"; ctx.shadowBlur = 24; ctx.shadowOffsetY = 10;
          ctx.fillStyle = "#fffaf0"; rr(ctx, lx, y, lw, lh, 26); ctx.fill(); ctx.restore();
          ctx.save(); rr(ctx, lx, y, lw, lh, 26); ctx.clip();
          if (linkImg) cover(ctx, linkImg, lx, y, lw, ih);
          ctx.restore();
          ctx.textAlign = "left";
          ctx.fillStyle = "#a6464b"; ctx.font = `700 22px ${SERIF}`;
          ctx.fillText(((li && li.provider) || "Link").toUpperCase(), lx + 34, y + ih + 50);
          ctx.fillStyle = "#5a1019"; ctx.font = `700 36px ${SERIF}`;
          let t = d.link_label || (li && li.title) || "Apri il link";
          while (ctx.measureText(t).width > lw - 170 && t.length > 4) t = t.slice(0, -2);
          if (t !== (d.link_label || (li && li.title) || "Apri il link")) t += "…";
          ctx.fillText(t, lx + 34, y + ih + 96);
          ctx.textAlign = "center";
          ctx.fillStyle = "#8e1b22"; ctx.beginPath(); ctx.arc(lx + lw - 70, y + ih + 65, 36, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = "#fff6ea"; ctx.beginPath(); const cx = lx + lw - 70, cy = y + ih + 65;
          ctx.moveTo(cx - 10, cy - 16); ctx.lineTo(cx + 16, cy); ctx.lineTo(cx - 10, cy + 16); ctx.fill();
        }
        y += lh + 20;
      }
      // frase finale scritta da lui
      const outro = media.find((f) => f.type === "outro" && f.caption && f.caption.trim());
      if (outro) {
        y += 50; ctx.font = `italic 400 38px ${BODY}`; ctx.fillStyle = WINE;
        for (const l of lines(ctx, outro.caption.trim(), CW - 160)) { if (draw) ctx.fillText(l, W / 2, y); y += 50; }
      }
      // firma
      y += 50;
      // firma: solo se scritta nell'admin per questo giorno
      const sign = media.find((f) => f.type === "sign" && f.caption && f.caption.trim());
      if (sign) {
        ctx.font = `600 56px ${HAND}`; ctx.fillStyle = WINE;
        for (const l of lines(ctx, sign.caption.trim(), CW - 160)) { if (draw) ctx.fillText(l, W / 2, y); y += 62; }
        y -= 22;
      }
      y += 30;
      ctx.font = `700 22px ${SERIF}`; ctx.fillStyle = "rgba(124,22,34,.6)";
      if (draw) spaced(ctx, "CALENDARIO DELL'AVVENTO 2026", W / 2, y, 5);
      return y + PAD + 40;
    }

    c.width = W; c.height = 10;
    // messaggi lunghissimi: rimpicciolisco il testo finché la cartolina resta sotto
    // l'altezza massima che i telefoni (iPhone) riescono a disegnare
    const MAXH = 14000;
    let mf = 42, need = layout(false);
    while (need > MAXH && mf > 16) { mf -= 2; need = layout(false); }
    const H = Math.min(MAXH, Math.max(1350, Math.ceil(need)));
    c.width = W; c.height = H;

    // sfondo verde con neve
    const g = ctx.createRadialGradient(W / 2, 0, 100, W / 2, H / 2, H);
    g.addColorStop(0, "#24503a"); g.addColorStop(1, "#0e2218");
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = "rgba(255,255,255,.55)";
    for (let i = 0; i < 90; i++) { const r = ((i * 37) % 5) + 1.5; ctx.beginPath(); ctx.arc((i * 211) % W, (i * 389) % H, r, 0, Math.PI * 2); ctx.fill(); }
    // foglio con bordi strappati
    const top = PAD - 20, bottom = H - PAD + 20;
    ctx.save(); ctx.shadowColor = "rgba(0,0,0,.45)"; ctx.shadowBlur = 40; ctx.shadowOffsetY = 14;
    ctx.beginPath(); ctx.moveTo(PAD - 10, top + 10);
    for (let x = PAD - 10, i = 0; x <= W - PAD + 10; x += 18, i++) ctx.lineTo(x, top + ((i * 7) % 3) * 6);
    ctx.lineTo(W - PAD + 10, bottom);
    for (let x = W - PAD + 10, i = 0; x >= PAD - 10; x -= 18, i++) ctx.lineTo(x, bottom - ((i * 5) % 3) * 6);
    ctx.closePath();
    const pg = ctx.createLinearGradient(0, 0, W, H); pg.addColorStop(0, "#fdf6e8"); pg.addColorStop(1, "#ecdcbc");
    ctx.fillStyle = pg; ctx.fill(); ctx.restore();
    layout(true);

    return new Promise((ok, ko) => c.toBlob((b) => (b ? ok(b) : ko(new Error("canvas"))), "image/jpeg", 0.9));
  }

  return { make };
})();
