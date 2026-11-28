/* cinema.js · "Cinema dos Neneins"
   Sessão de fotos em tela cheia ao som de "Amor e Fé" (Hungria).
   Cada foto é pintada por cima da anterior com pinceladas em redemoinho (máscara SVG). */
(function () {
  "use strict";

  var SONG_URL = "https://dedeins2.github.io/assets/music/Hungria%20-%20Amor%20e%20F%C3%A9.mp3";
  var SONG_LEN = 323; // 5:23
  var ORDER = ["escola", "nos", "saopaulo", "vangogh", "hungria", "campos", "monteverde"];
  var MONTHS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
  var NS = "http://www.w3.org/2000/svg";

  var reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var PHOTOS = (window.PHOTOS || []).map(function (p) {
    return Object.assign({}, p, { title: String(p.title || "").trim(), description: String(p.description || "").trim() });
  });
  var ALBUMS = window.ALBUMS || {};

  var $ = function (id) { return document.getElementById(id); };
  var theater = $("theater"), screenEl = $("screen"), captionEl = $("caption"), controls = $("controls");
  var playBtn = $("play"), muteBtn = $("mute"), fsBtn = $("fs");
  var progress = $("progress"), progressFill = $("progress-fill"), marksEl = $("progress-marks");
  var clockEl = $("clock"), endingEl = $("ending"), toastEl = $("toast"), songEl = $("song");

  // ---------- utilidades ----------
  function fmtDate(iso) {
    var p = iso.split("-");
    return (+p[2]) + " de " + MONTHS[+p[1] - 1] + " de " + p[0];
  }
  function shuffle(a) {
    a = a.slice();
    for (var i = a.length - 1; i > 0; i--) { var j = (Math.random() * (i + 1)) | 0; var t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function store(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; } }
  function svg(tag, attrs) {
    var el = document.createElementNS(NS, tag);
    for (var k in attrs) el.setAttribute(k, attrs[k]);
    return el;
  }
  function albumDate(key) {
    var list = PHOTOS.filter(function (p) { return p.album === key; });
    var d = list.length && list[0].date;
    return d && list.every(function (p) { return p.date === d; }) ? d : null;
  }
  var toastTimer;
  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add("is-on");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove("is-on"); }, 3600);
  }

  // ---------- bilheteria: escolha da sala ----------
  var rooms = [{ key: "todas", label: "Todas as salas", n: PHOTOS.length },
    { key: "preferidas", label: "As preferidas", n: PHOTOS.filter(function (p) { return p.favorite; }).length }];
  ORDER.forEach(function (k) {
    rooms.push({ key: k, label: ALBUMS[k] || k, n: PHOTOS.filter(function (p) { return p.album === k; }).length });
  });
  var saved = store("cinema:sala") || "todas";
  if (!rooms.some(function (r) { return r.key === saved; })) saved = "todas";
  var roomsEl = $("rooms");
  rooms.forEach(function (r) {
    var lab = document.createElement("label");
    lab.className = "room";
    lab.innerHTML = '<input type="radio" name="sala" value="' + r.key + '"' + (r.key === saved ? " checked" : "") + '>' +
      '<span class="room__name"></span><span class="room__n">' + r.n + "</span>";
    lab.querySelector(".room__name").textContent = r.label;
    roomsEl.appendChild(lab);
  });
  var shuffleInput = $("shuffle");
  shuffleInput.checked = store("cinema:aleatorio") === "1";
  function updateCount() {
    var key = (roomsEl.querySelector("input:checked") || {}).value || "todas";
    var r = rooms.filter(function (x) { return x.key === key; })[0];
    $("count").textContent = r.n;
    $("count-label").textContent = r.n === 1 ? "foto nesta sessão" : "fotos nesta sessão";
  }
  roomsEl.addEventListener("change", updateCount);
  updateCount();

  // ---------- roteiro da sessão ----------
  function card(key, n, sala) {
    return { type: "card", album: key, sala: sala, title: key === "preferidas" ? "As preferidas" : (ALBUMS[key] || key),
      date: key === "preferidas" ? null : albumDate(key), n: n };
  }
  function buildPlaylist(key, rand) {
    var items = [];
    if (key === "todas") {
      if (rand) {
        items.push({ type: "card", album: "todas", sala: null, title: "Todas as salas, em ordem de coração", date: null, n: PHOTOS.length });
        shuffle(PHOTOS).forEach(function (p) { items.push({ type: "photo", photo: p }); });
      } else {
        ORDER.forEach(function (k, i) {
          var list = PHOTOS.filter(function (p) { return p.album === k; });
          items.push(card(k, list.length, "Sala " + (i + 1)));
          list.forEach(function (p) { items.push({ type: "photo", photo: p }); });
        });
      }
    } else {
      var list = key === "preferidas" ? PHOTOS.filter(function (p) { return p.favorite; }) : PHOTOS.filter(function (p) { return p.album === key; });
      if (rand) list = shuffle(list);
      items.push(card(key, list.length, "Sala especial"));
      list.forEach(function (p) { items.push({ type: "photo", photo: p }); });
    }
    return items;
  }

  // ---------- estado ----------
  var S = {
    items: [], idx: -1, playing: false, elapsed: 0, dur: 4500, photoDur: 4500, cardDur: 3800,
    current: null, busy: null, idleTimer: 0, ended: false, last: 0, raf: 0, uid: 0, photoCount: 0
  };

  // ---------- áudio ----------
  var A = { el: null, ctx: null, analyser: null, gain: null, data: null, muted: false, failed: false,
    level: 0, bassAvg: 0, lastBeat: 0, beatNow: false, simulated: true };

  function makeAudio(cors) {
    var el = new Audio();
    if (cors) el.crossOrigin = "anonymous";
    el.preload = "auto";
    el.src = SONG_URL;
    return el;
  }
  function startAudio() {
    if (A.el) return;
    var AC = window.AudioContext || window.webkitAudioContext;
    A.el = makeAudio(!!AC);
    if (AC) {
      try {
        A.ctx = new AC();
        var src = A.ctx.createMediaElementSource(A.el);
        A.analyser = A.ctx.createAnalyser();
        A.analyser.fftSize = 1024;
        A.analyser.smoothingTimeConstant = 0.72;
        A.gain = A.ctx.createGain();
        src.connect(A.analyser);
        A.analyser.connect(A.gain);
        A.gain.connect(A.ctx.destination);
        A.data = new Uint8Array(A.analyser.frequencyBinCount);
        A.simulated = false;
      } catch (e) { A.analyser = null; A.simulated = true; }
    }
    A.el.addEventListener("error", onAudioError);
    A.el.loop = S.loopSong;
    playAudio();
  }
  function onAudioError() {
    // sem CORS ou sem rede: tenta de novo sem o analisador; o céu pulsa de forma simulada
    if (A.el && A.el.crossOrigin && !A.retried) {
      A.retried = true;
      A.el.removeEventListener("error", onAudioError);
      A.analyser = null; A.simulated = true;
      A.el = makeAudio(false);
      A.el.loop = S.loopSong;
      A.el.muted = A.muted;
      A.el.addEventListener("error", onAudioError);
      if (S.playing) playAudio();
      return;
    }
    A.failed = true;
    songEl.classList.add("is-off");
    toast("A música não carregou. A sessão segue em silêncio.");
  }
  function playAudio() {
    if (!A.el || A.failed) return;
    if (A.ctx && A.ctx.state === "suspended") A.ctx.resume();
    A.el.volume = 1;
    var p = A.el.play();
    if (p && p.catch) p.catch(function (err) {
      if (err && err.name === "NotAllowedError") toast("Toque no play para a música começar.");
    });
  }
  function pauseAudio() { if (A.el) A.el.pause(); }
  function setMuted(m) {
    A.muted = m;
    if (A.gain) A.gain.gain.value = m ? 0 : 1;
    else if (A.el) A.el.muted = m;
    muteBtn.setAttribute("aria-pressed", String(m));
    muteBtn.setAttribute("aria-label", m ? "Ligar a música" : "Silenciar música");
    theater.classList.toggle("is-muted", m);
  }
  function fadeOutAudio(ms, done) {
    if (!A.el) { if (done) done(); return; }
    var el = A.el, start = performance.now(), v0 = el.volume;
    (function f(t) {
      var k = clamp((t - start) / ms, 0, 1);
      if (A.gain) A.gain.gain.value = A.muted ? 0 : (1 - k);
      else try { el.volume = v0 * (1 - k); } catch (e) {}
      if (k < 1) requestAnimationFrame(f);
      else { el.pause(); if (A.gain) A.gain.gain.value = A.muted ? 0 : 1; try { el.volume = 1; } catch (e) {} if (done) done(); }
    })(start);
  }

  // lê a música: energia geral e batidas no grave
  function listen(t) {
    A.beatNow = false;
    var energy = 0.08;
    if (A.analyser && A.el && !A.el.paused) {
      A.analyser.getByteFrequencyData(A.data);
      var bass = 0, all = 0, i;
      for (i = 1; i < 9; i++) bass += A.data[i];
      bass /= 8;
      for (i = 0; i < 160; i++) all += A.data[i];
      all /= 160;
      A.level += (all - A.level) * 0.12;
      A.bassAvg = A.bassAvg ? A.bassAvg * 0.96 + bass * 0.04 : bass;
      if (bass > A.bassAvg * 1.16 && bass > 110 && t - A.lastBeat > 330) { A.beatNow = true; A.lastBeat = t; }
      energy = clamp((A.level - 30) / 110, 0, 1);
      if (A.level < 1 && A.el.currentTime > 3) A.simulated = true; // analisador mudo: simula
      else A.simulated = false;
    }
    if (!A.analyser || A.simulated) {
      // pulso suave ~84 bpm quando não dá para ouvir a música de verdade
      var on = S.playing;
      var beatMs = 714;
      energy = on ? 0.42 + 0.18 * Math.sin(t / 2400) : 0.08;
      if (on && t - A.lastBeat > beatMs) { A.lastBeat = t; A.beatNow = true; }
    }
    var e = S.playing ? energy : energy * 0.3;
    if (window.Sky) {
      Sky.setEnergy(0.12 + e * 0.78);
      if (A.beatNow && S.playing && !reduced) Sky.pulse(0.18 + e * 0.2);
    }
    theater.style.setProperty("--e", e.toFixed(3));
  }

  // ---------- telas: fotos ----------
  var blurCache = {};
  function backdropFor(p, cb) {
    if (blurCache[p.id]) return cb(blurCache[p.id]);
    var img = new Image();
    img.decoding = "async";
    img.onload = function () {
      try {
        var w = 120, h = Math.round(120 * p.h / p.w);
        var c = document.createElement("canvas");
        c.width = w; c.height = h;
        var x = c.getContext("2d");
        if ("filter" in x) x.filter = "blur(5px) saturate(1.15)";
        x.drawImage(img, -8, -8, w + 16, h + 16);
        x.filter = "none";
        // puxa as cores para o azul da noite, para a foto boiar dentro do céu
        x.globalCompositeOperation = "color";
        x.fillStyle = "rgba(24,58,140,.62)";
        x.fillRect(0, 0, w, h);
        x.globalCompositeOperation = "source-over";
        x.fillStyle = "rgba(8,22,52,.34)";
        x.fillRect(0, 0, w, h);
        blurCache[p.id] = c.toDataURL("image/jpeg", 0.8);
      } catch (e) { blurCache[p.id] = p.thumb; }
      cb(blurCache[p.id]);
    };
    img.onerror = function () { cb(p.thumb); };
    img.src = p.thumb;
  }
  function preload(i) {
    for (var k = i + 1; k <= i + 2 && k < S.items.length; k++) {
      var it = S.items[k];
      if (it.type !== "photo" || it.pre) continue;
      it.pre = true;
      var a = new Image(); a.decoding = "async"; a.src = it.photo.src;
      backdropFor(it.photo, function () {});
    }
  }

  function fitMode(p, W, H) {
    var r = (p.w / p.h) / (W / H);
    return r > 0.74 && r < 1.42 ? "cover" : "contain";
  }

  // pinceladas em redemoinho que cobrem a tela inteira
  function strokes(W, H) {
    var out = [], n = 9, M = Math.max(W, H);
    var cx = W * rnd(0.36, 0.64), cy = H * rnd(0.36, 0.6);
    var dir = Math.random() < 0.5 ? 1 : -1;
    for (var i = 0; i < n; i++) {
      var r0 = M * (0.02 + i * 0.075), r1 = r0 + M * 0.1;
      var a0 = rnd(0, Math.PI * 2), sweep = dir * rnd(Math.PI * 1.15, Math.PI * 1.7);
      var d = "", steps = 22;
      for (var s = 0; s <= steps; s++) {
        var k = s / steps, a = a0 + sweep * k, r = r0 + (r1 - r0) * k;
        var x = cx + Math.cos(a) * r * (W > H ? 1.25 : 0.9), y = cy + Math.sin(a) * r * (W > H ? 0.85 : 1.2);
        d += (s ? " L" : "M") + x.toFixed(1) + " " + y.toFixed(1);
      }
      out.push({ d: d, w: M * (0.1 + i * 0.008), delay: i * 80 });
    }
    return out;
  }

  var PAINT = ["#fbeaa0", "#f5c93a", "#9bbcec", "#c7d8f2", "#f7d968", "#6f9be2", "#fff3c2"];

  function buildPhotoSlide(item, animate) {
    var p = item.photo, W = window.innerWidth, H = window.innerHeight;
    var id = "m" + (++S.uid);
    var mode = fitMode(p, W, H);
    var slide = document.createElement("div");
    slide.className = "slide slide--photo slide--" + mode;
    var kb = document.createElement("div");
    kb.className = "slide__kb";
    var root = svg("svg", { viewBox: "0 0 " + W + " " + H, preserveAspectRatio: "none", "aria-hidden": "true", class: "slide__svg" });
    var g = svg("g", {});
    var mask = null, trails = [];
    if (animate) {
      var defs = svg("defs", {});
      mask = svg("mask", { id: id, maskUnits: "userSpaceOnUse", x: 0, y: 0, width: W, height: H });
      mask.appendChild(svg("rect", { width: W, height: H, fill: "#000" }));
      var mg = svg("g", { filter: "url(#bristle)", fill: "none", stroke: "#fff", "stroke-linecap": "round", "stroke-linejoin": "round" });
      var list = strokes(W, H);
      list.forEach(function (s) {
        var path = svg("path", { d: s.d, "stroke-width": s.w.toFixed(0), pathLength: 1, "stroke-dasharray": "1 1", "stroke-dashoffset": 1 });
        path._delay = s.delay;
        mg.appendChild(path);
        // rastro de tinta visível na ponta do pincel
        for (var b = 0; b < 3; b++) {
          var off = (b - 1) * s.w * 0.32;
          trails.push({ d: s.d, off: off, delay: s.delay, color: PAINT[(Math.random() * PAINT.length) | 0], w: rnd(3, 9) });
        }
      });
      mask.appendChild(mg);
      var fill = svg("rect", { width: W, height: H, fill: "#fff", opacity: 0 });
      fill.setAttribute("class", "mask-fill");
      mask.appendChild(fill);
      defs.appendChild(mask);
      root.appendChild(defs);
      g.setAttribute("mask", "url(#" + id + ")");
    }
    if (mode === "contain") {
      var bd = svg("image", { x: -40, y: -40, width: W + 80, height: H + 80, preserveAspectRatio: "xMidYMid slice", class: "bd" });
      bd.setAttribute("href", blurCache[p.id] || p.thumb);
      if (!blurCache[p.id]) backdropFor(p, function (u) { bd.setAttribute("href", u); });
      g.appendChild(bd);
      // sombra suave sob a foto
      var pad = Math.round(Math.min(W, H) * (W < 700 ? 0.02 : 0.045));
      var ph = H - pad * 2, pw = ph * p.w / p.h;
      if (pw > W - pad * 2) { pw = W - pad * 2; ph = pw * p.h / p.w; }
      var sx = (W - pw) / 2, sy = (H - ph) / 2;
      var gid = id + "g";
      var grad = svg("radialGradient", { id: gid });
      grad.appendChild(svg("stop", { offset: "0.55", "stop-color": "#04102a", "stop-opacity": ".75" }));
      grad.appendChild(svg("stop", { offset: "1", "stop-color": "#04102a", "stop-opacity": "0" }));
      var defs2 = root.querySelector("defs") || root.insertBefore(svg("defs", {}), root.firstChild);
      defs2.appendChild(grad);
      g.appendChild(svg("ellipse", { cx: W / 2, cy: H / 2 + pad * 0.6, rx: pw * 0.72, ry: ph * 0.6, fill: "url(#" + gid + ")" }));
      var im = svg("image", { x: sx, y: sy, width: pw, height: ph, preserveAspectRatio: "xMidYMid meet", class: "ph" });
      g.appendChild(im);
    } else {
      var im2 = svg("image", { x: 0, y: 0, width: W, height: H, preserveAspectRatio: "xMidYMid slice", class: "ph" });
      g.appendChild(im2);
    }
    var photoImg = g.querySelector(".ph");
    photoImg.setAttribute("href", p.thumb);
    var full = new Image();
    full.decoding = "async";
    full.onload = function () {
      var swap = function () { photoImg.setAttribute("href", p.src); };
      if (full.decode) full.decode().then(swap, swap); else swap();
    };
    full.src = p.src;
    root.appendChild(g);
    if (animate && trails.length) {
      var tg = svg("g", { fill: "none", "stroke-linecap": "round", class: "trails" });
      trails.forEach(function (t) {
        var tp = svg("path", { d: t.d, stroke: t.color, "stroke-width": t.w.toFixed(1), pathLength: 1,
          "stroke-dasharray": "0.09 3", "stroke-dashoffset": 0.09, transform: "translate(" + (t.off * 0.6).toFixed(1) + " " + t.off.toFixed(1) + ")" });
        tp._delay = t.delay;
        tg.appendChild(tp);
      });
      root.appendChild(tg);
    }
    kb.appendChild(root);
    slide.appendChild(kb);
    var alt = p.description && p.description !== p.title ? p.title + ". " + p.description : p.title;
    slide.setAttribute("role", "img");
    slide.setAttribute("aria-label", alt);
    slide._mode = mode;
    slide._g = g;
    slide._root = root;
    return slide;
  }

  function buildCard(item) {
    var slide = document.createElement("div");
    slide.className = "slide slide--card";
    var html = '<div class="tcard">';
    if (item.sala) html += '<p class="tcard__sala"></p>';
    html += '<h2 class="tcard__title"></h2>';
    var line = [];
    if (item.date) line.push(fmtDate(item.date));
    line.push(item.n + (item.n === 1 ? " foto" : " fotos"));
    html += '<p class="tcard__line"></p>';
    html += '<svg class="tcard__flourish" viewBox="0 0 240 24" aria-hidden="true"><path d="M4 14c30-14 52 10 80 2s40-12 58-4 22 10 40 2 30-10 54-4" fill="none" stroke="#f5c93a" stroke-width="2" stroke-linecap="round" pathLength="1"/></svg>';
    html += "</div>";
    slide.innerHTML = html;
    if (item.sala) slide.querySelector(".tcard__sala").textContent = item.sala;
    slide.querySelector(".tcard__title").textContent = item.title;
    slide.querySelector(".tcard__line").textContent = line.join(", ");
    return slide;
  }

  // ---------- Ken Burns ----------
  function kenBurns(slide, ms) {
    if (reduced) return null;
    var kb = slide.querySelector(".slide__kb");
    if (!kb) return null;
    var cover = slide._mode === "cover";
    var s0 = cover ? 1.04 : 1.0, s1 = cover ? rnd(1.13, 1.18) : 1.045;
    var ax = cover ? rnd(-2.4, 2.4) : 0, ay = cover ? rnd(-2, 2) : 0;
    var anim = kb.animate([
      { transform: "translate3d(" + (-ax) + "%," + (-ay) + "%,0) scale(" + s0 + ")" },
      { transform: "translate3d(" + ax + "%," + ay + "%,0) scale(" + s1 + ")" }
    ], { duration: ms, easing: "cubic-bezier(.33,.0,.4,1)", fill: "forwards" });
    if (!S.playing) anim.pause();
    return anim;
  }

  // ---------- transições ----------
  function finishBusy() {
    if (!S.busy) return;
    S.busy.anims.forEach(function (a) { try { a.finish(); } catch (e) {} });
    S.busy.done();
  }

  function show(i, opts) {
    opts = opts || {};
    if (i < 0 || i >= S.items.length) return;
    finishBusy();
    var item = S.items[i];
    var prev = S.current;
    var animate = !reduced && !opts.instant && !!prev;
    var slide = item.type === "card" ? buildCard(item) : buildPhotoSlide(item, animate && prev && item.type === "photo");
    S.idx = i;
    S.elapsed = 0;
    S.dur = item.type === "card" ? S.cardDur : S.photoDur;
    screenEl.appendChild(slide);
    var anims = [];
    var TR = 1700;

    if (item.type === "photo" && animate && slide._root.querySelector("mask")) {
      // a pintura: pinceladas revelam a próxima foto
      slide._root.querySelectorAll("mask path").forEach(function (p) {
        anims.push(p.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }],
          { duration: 1150, delay: p._delay, easing: "cubic-bezier(.55,.06,.28,1)", fill: "forwards" }));
      });
      var mf = slide._root.querySelector(".mask-fill");
      anims.push(mf.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 500, delay: TR - 520, easing: "ease-in", fill: "forwards" }));
      slide._root.querySelectorAll(".trails path").forEach(function (p) {
        anims.push(p.animate([{ strokeDashoffset: 0.09 }, { strokeDashoffset: -1 }],
          { duration: 1150, delay: p._delay, easing: "cubic-bezier(.55,.06,.28,1)", fill: "forwards" }));
      });
      var tr = slide._root.querySelector(".trails");
      if (tr) anims.push(tr.animate([{ opacity: 0.95 }, { opacity: 0.95, offset: 0.7 }, { opacity: 0 }], { duration: TR, fill: "forwards" }));
      if (prev) anims.push(prev.animate([{ opacity: 1, filter: "brightness(1)" }, { opacity: 1, filter: "brightness(.72)" }], { duration: TR, easing: "ease-in", fill: "forwards" }));
    } else if (animate) {
      // cartões e fallback: dissolve com leve aproximação
      anims.push(slide.animate([{ opacity: 0, transform: "scale(1.03)" }, { opacity: 1, transform: "scale(1)" }],
        { duration: 1100, easing: "cubic-bezier(.16,1,.3,1)", fill: "forwards" }));
      if (prev) anims.push(prev.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 800, easing: "ease-in", fill: "forwards" }));
      if (item.type === "card") {
        var fl = slide.querySelector(".tcard__flourish path");
        if (fl) anims.push(fl.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: 1400, delay: 400, easing: "cubic-bezier(.65,0,.35,1)", fill: "both" }));
      }
    } else if (prev) {
      slide.style.opacity = "0";
      anims.push(slide.animate([{ opacity: 0 }, { opacity: 1 }], { duration: reduced ? 700 : 10, fill: "forwards" }));
    }

    slide._kb = item.type === "photo" ? kenBurns(slide, S.dur + TR + 600) : null;

    var finished = false;
    function done() {
      if (finished) return;
      finished = true;
      if (S.busy && S.busy.slide === slide) S.busy = null;
      if (slide._g) slide._g.removeAttribute("mask");
      var defs = slide._root && slide._root.querySelector("mask");
      if (defs) defs.parentNode.removeChild(defs);
      var tr = slide._root && slide._root.querySelector(".trails");
      if (tr) tr.parentNode.removeChild(tr);
      // tira as telas antigas
      Array.prototype.slice.call(screenEl.children).forEach(function (c) { if (c !== slide) { if (c._kb) c._kb.cancel(); c.remove(); } });
    }
    S.current = slide;
    if (anims.length) {
      S.busy = { slide: slide, anims: anims, done: done };
      Promise.all(anims.map(function (a) { return a.finished.catch(function () {}); })).then(done);
    } else done();

    setCaption(item);
    updateProgress();
    preload(i);
  }

  // ---------- legenda ----------
  function setCaption(item) {
    if (item.type !== "photo") {
      captionEl.classList.remove("is-on");
      return;
    }
    var p = item.photo;
    var html = '<p class="caption__album"></p><p class="caption__title"></p>';
    if (p.description && p.description !== p.title) html += '<p class="caption__desc"></p>';
    var inner = document.createElement("div");
    inner.className = "caption__inner";
    inner.innerHTML = html;
    var alb = ALBUMS[p.album] || "";
    var albEl = inner.querySelector(".caption__album");
    if (alb && alb.toLowerCase() !== p.title.toLowerCase()) albEl.textContent = alb; else albEl.remove();
    inner.querySelector(".caption__title").textContent = p.title;
    var d = inner.querySelector(".caption__desc");
    if (d) d.textContent = p.description;
    var old = captionEl.querySelector(".caption__inner");
    if (old) {
      old.classList.add("is-out");
      setTimeout(function () { old.remove(); }, 600);
    }
    captionEl.appendChild(inner);
    captionEl.classList.add("is-on");
    requestAnimationFrame(function () { requestAnimationFrame(function () { inner.classList.add("is-in"); }); });
  }

  // ---------- progresso ----------
  function buildMarks() {
    marksEl.innerHTML = "";
    var n = S.items.length;
    S.items.forEach(function (it, i) {
      if (it.type === "card" && i > 0) {
        var m = document.createElement("i");
        m.style.left = (i / n * 100) + "%";
        marksEl.appendChild(m);
      }
    });
  }
  function photoNumber(i) {
    var c = 0;
    for (var k = 0; k <= i; k++) if (S.items[k].type === "photo") c++;
    return c;
  }
  function updateProgress() {
    var n = S.items.length;
    var f = n ? (S.idx + clamp(S.elapsed / S.dur, 0, 1)) / n : 0;
    progressFill.style.transform = "scaleX(" + f.toFixed(4) + ")";
    progress.setAttribute("aria-valuenow", Math.round(f * 100));
    var num = Math.max(1, photoNumber(S.idx));
    var txt = num + " / " + S.photoCount;
    if (clockEl.textContent !== txt) clockEl.textContent = txt;
    progress.setAttribute("aria-valuetext", "Foto " + num + " de " + S.photoCount);
  }

  // ---------- laço ----------
  function tick(t) {
    S.raf = requestAnimationFrame(tick);
    var dt = S.last ? Math.min(100, t - S.last) : 16;
    S.last = t;
    listen(t);
    if (!S.playing || S.ended || S.idx < 0) return;
    S.elapsed += dt;
    var item = S.items[S.idx];
    var due = S.elapsed >= S.dur;
    // perto do fim, espera a próxima batida (até 800 ms) para virar a foto no tempo da música
    if (!A.simulated && A.analyser && item.type === "photo") {
      due = (S.elapsed >= S.dur - 650 && A.beatNow) || S.elapsed >= S.dur + 800;
    }
    if (due) advance();
    else if ((S.frame = (S.frame || 0) + 1) % 6 === 0) updateProgress();
  }

  function advance() {
    if (S.idx >= S.items.length - 1) return finish();
    show(S.idx + 1);
  }

  // ---------- controles ----------
  function setPlaying(on) {
    S.playing = on;
    theater.classList.toggle("is-paused", !on);
    playBtn.setAttribute("aria-label", on ? "Pausar" : "Continuar");
    var kb = S.current && S.current._kb;
    if (kb) { if (on) kb.play(); else kb.pause(); }
    if (on) { playAudio(); lockWake(); } else { pauseAudio(); }
    wake();
  }
  function step(d) {
    if (S.ended) return;
    var i = clamp(S.idx + d, 0, S.items.length - 1);
    if (i !== S.idx) show(i);
    wake();
  }

  function wake() {
    theater.classList.remove("is-idle");
    clearTimeout(S.idleTimer);
    S.idleTimer = setTimeout(function () {
      var a = document.activeElement;
      var kbFocus = a && controls.contains(a) && a.matches(":focus-visible");
      if (S.playing && !S.ended && !kbFocus) theater.classList.add("is-idle");
    }, 2500);
  }

  // tela cheia
  var fsEl = document.documentElement;
  var canFs = !!(fsEl.requestFullscreen || fsEl.webkitRequestFullscreen);
  if (!canFs) fsBtn.hidden = true;
  function isFs() { return !!(document.fullscreenElement || document.webkitFullscreenElement); }
  function toggleFs(force) {
    var want = force === undefined ? !isFs() : force;
    try {
      if (want && !isFs()) {
        var r = (fsEl.requestFullscreen || fsEl.webkitRequestFullscreen).call(fsEl);
        if (r && r.catch) r.catch(function () {});
      } else if (!want && isFs()) {
        var x = (document.exitFullscreen || document.webkitExitFullscreen).call(document);
        if (x && x.catch) x.catch(function () {});
      }
    } catch (e) {}
  }
  function onFsChange() {
    var on = isFs();
    theater.classList.toggle("is-fs", on);
    fsBtn.setAttribute("aria-label", on ? "Sair da tela cheia" : "Tela cheia");
  }
  document.addEventListener("fullscreenchange", onFsChange);
  document.addEventListener("webkitfullscreenchange", onFsChange);

  // tela acesa
  var lock = null;
  function lockWake() {
    if (lock || !("wakeLock" in navigator)) return;
    navigator.wakeLock.request("screen").then(function (l) {
      lock = l;
      l.addEventListener("release", function () { lock = null; });
    }).catch(function () {});
  }
  function unlockWake() { if (lock) { lock.release().catch(function () {}); lock = null; } }
  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState === "visible" && S.playing && !theater.hidden) lockWake();
  });

  // ---------- abrir / fechar a sessão ----------
  var opener = null;
  function openSession(e) {
    if (e) e.preventDefault();
    var key = (roomsEl.querySelector("input:checked") || {}).value || "todas";
    var rand = shuffleInput.checked;
    store("cinema:sala", key);
    store("cinema:aleatorio", rand ? "1" : "0");
    S.items = buildPlaylist(key, rand);
    S.photoCount = S.items.filter(function (x) { return x.type === "photo"; }).length;
    var cards = S.items.length - S.photoCount;
    // a sessão cabe na música quando dá; senão, a música recomeça
    S.photoDur = clamp((SONG_LEN * 1000 - cards * S.cardDur) / Math.max(1, S.photoCount), 3400, 6200);
    S.loopSong = S.photoCount * S.photoDur + cards * S.cardDur > SONG_LEN * 1000 - 4000;
    S.ended = false;
    S.idx = -1;
    S.current = null;
    screenEl.innerHTML = "";
    endingEl.hidden = true;
    theater.classList.remove("is-ended");
    buildMarks();
    opener = document.activeElement;

    // o primeiro toque do usuário liga a música
    if (!A.el) startAudio();
    else { A.el.loop = S.loopSong; try { A.el.currentTime = 0; } catch (err) {} }
    if (A.el) A.el.loop = S.loopSong;

    theater.hidden = false;
    document.body.classList.add("is-showing");
    requestAnimationFrame(function () { theater.classList.add("is-open"); });
    if (window.matchMedia("(pointer: coarse)").matches || window.innerWidth < 900) toggleFs(true);
    setPlaying(true);
    show(0, { instant: true });
    if (!reduced && S.current) S.current.animate([{ opacity: 0, transform: "scale(1.04)" }, { opacity: 1, transform: "none" }], { duration: 1400, delay: 300, easing: "cubic-bezier(.16,1,.3,1)", fill: "backwards" });
    playBtn.focus({ preventScroll: true });
    wake();
    if (!S.raf) S.raf = requestAnimationFrame(tick);
  }

  function closeSession() {
    setPlaying(false);
    if (A.el) { try { A.el.currentTime = 0; } catch (e) {} }
    toggleFs(false);
    unlockWake();
    theater.classList.remove("is-open", "is-idle", "is-ended");
    document.body.classList.remove("is-showing");
    setTimeout(function () { if (!theater.classList.contains("is-open")) { theater.hidden = true; screenEl.innerHTML = ""; S.current = null; } }, reduced ? 0 : 500);
    if (window.Sky) Sky.setEnergy(0);
    var start = $("start");
    (opener && opener.focus ? opener : start).focus({ preventScroll: true });
  }

  function finish() {
    S.ended = true;
    S.playing = false;
    theater.classList.add("is-ended");
    theater.classList.remove("is-idle");
    captionEl.classList.remove("is-on");
    unlockWake();
    fadeOutAudio(reduced ? 600 : 6000);
    endingEl.hidden = false;
    document.querySelectorAll("[data-days]").forEach(function (el) { el.textContent = window.Neneins ? Neneins.daysTogether().toLocaleString("pt-BR") : ""; });
    requestAnimationFrame(function () { requestAnimationFrame(function () { endingEl.classList.add("is-in"); }); });
    if (window.Sky && !reduced) Sky.pulse(0.9);
    setTimeout(function () { $("replay").focus({ preventScroll: true }); }, 300);
    updateProgress();
  }

  function replay() {
    endingEl.classList.remove("is-in");
    endingEl.hidden = true;
    theater.classList.remove("is-ended");
    S.ended = false;
    if (A.el) { try { A.el.currentTime = 0; } catch (e) {} }
    if (A.gain) A.gain.gain.value = A.muted ? 0 : 1;
    setPlaying(true);
    show(0);
  }

  // ---------- eventos ----------
  $("ticket").addEventListener("submit", openSession);
  playBtn.addEventListener("click", function () { if (!S.ended) setPlaying(!S.playing); });
  $("prev").addEventListener("click", function () { step(-1); });
  $("next").addEventListener("click", function () { step(1); });
  muteBtn.addEventListener("click", function () { setMuted(!A.muted); wake(); });
  fsBtn.addEventListener("click", function () { toggleFs(); wake(); });
  $("exit").addEventListener("click", closeSession);
  $("replay").addEventListener("click", replay);
  progress.addEventListener("click", function (e) {
    var r = progress.getBoundingClientRect();
    var i = clamp(Math.floor((e.clientX - r.left) / r.width * S.items.length), 0, S.items.length - 1);
    if (S.ended) { endingEl.hidden = true; endingEl.classList.remove("is-in"); theater.classList.remove("is-ended"); S.ended = false; setPlaying(true); }
    show(i);
    wake();
  });

  ["pointermove", "pointerdown", "touchstart"].forEach(function (ev) {
    theater.addEventListener(ev, function () { if (!theater.hidden) wake(); }, { passive: true });
  });
  // toque na foto (fora dos controles): mostra controles; segundo toque pausa
  screenEl.addEventListener("click", function () {
    if (theater.classList.contains("was-idle")) return;
    if (window.matchMedia("(pointer: fine)").matches) setPlaying(!S.playing);
  });
  theater.addEventListener("pointerdown", function () {
    theater.classList.toggle("was-idle", theater.classList.contains("is-idle"));
  }, true);

  document.addEventListener("keydown", function (e) {
    if (theater.hidden || e.altKey || e.ctrlKey || e.metaKey) return;
    var k = e.key;
    if (k === " " || k === "Spacebar" || k === "k") {
      if (e.target.closest && e.target.closest("button, a") && k !== "k") return; // o botão já trata o espaço
      e.preventDefault(); if (!S.ended) setPlaying(!S.playing);
    } else if (k === "ArrowRight") { e.preventDefault(); step(1); }
    else if (k === "ArrowLeft") { e.preventDefault(); step(-1); }
    else if (k === "f" || k === "F") { toggleFs(); }
    else if (k === "m" || k === "M") { setMuted(!A.muted); }
    else if (k === "Escape") { if (!isFs()) closeSession(); }
    else return;
    wake();
  });

  // girar o celular ou redimensionar: refaz a tela atual sem transição
  var rz;
  window.addEventListener("resize", function () {
    if (theater.hidden || S.idx < 0) return;
    clearTimeout(rz);
    rz = setTimeout(function () {
      var el = S.elapsed;
      finishBusy();
      var keepKb = S.current;
      show(S.idx, { instant: true });
      S.elapsed = el;
      if (keepKb && keepKb !== S.current) keepKb.remove();
    }, 220);
  });

  // pausa se a aba sumir
  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState === "hidden" && S.playing && !theater.hidden) setPlaying(false);
  });

  // a lâmpada do letreiro acompanha o céu já na bilheteria
  if (!S.raf) S.raf = requestAnimationFrame(tick);

  // ganchos de teste
  window.__cinema = { S: S, A: A, show: show, finish: finish, setPlaying: setPlaying };
})();
