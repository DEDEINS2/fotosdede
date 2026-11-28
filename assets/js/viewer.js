/* viewer.js · visualizador de fotos em tela cheia ("Noite Estrelada")
   API:
     Viewer.open(lista, indice, { origem: elementoClicado })
     Viewer.close()
     Viewer.next() · Viewer.prev() · Viewer.go(indice) · Viewer.isOpen() · Viewer.current()
     document "viewer:change" -> e.detail = { photo, index }   (também "viewer:open" e "viewer:close")
   Deep link: com #foto-<id> na URL, abre a foto usando window.PHOTOS.
   Dica: miniaturas com data-photo-id="<id>" permitem voltar o zoom para a foto certa ao fechar. */
(function () {
  "use strict";

  var MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
  var EASE = "cubic-bezier(0.16, 1, 0.3, 1)";
  var EASE_IN = "cubic-bezier(0.5, 0, 0.75, 0)";
  var SLIDE_MS = 4000;
  var MAX_ZOOM = 4;
  var mq = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : { matches: false };
  function reduced() { return mq.matches; }

  var S = {
    open: false, closing: false, list: [], index: 0,
    origin: null, originId: null, returnFocus: null, lifted: [],
    pushed: false, ignorePop: 0, playing: false, timer: 0,
    plaqueOpen: true, chromeHidden: false,
    frame: null, z: { s: 1, x: 0, y: 0 }, inerted: []
  };
  var el = {};
  try { if (localStorage.getItem("vw-plaque") === "0") S.plaqueOpen = false; } catch (e) {}

  /* ---------- ícones ---------- */
  function svg(d, extra) {
    return '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"' + (extra || "") + ">" + d + "</svg>";
  }
  var I = {
    prev: svg('<path d="M15 5l-7 7 7 7"/>'),
    next: svg('<path d="M9 5l7 7-7 7"/>'),
    close: svg('<path d="M6 6l12 12M18 6L6 18"/>'),
    play: svg('<path d="M8 5.5v13l10.5-6.5z" fill="currentColor" stroke="none"/>'),
    pause: svg('<path d="M8 5.5v13M16 5.5v13" stroke-width="2.6"/>'),
    info: svg('<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.2"/><circle cx="12" cy="7.8" r=".6" fill="currentColor"/>'),
    dl: svg('<path d="M12 4v11M7 10.5l5 5 5-5M5 19.5h14"/>'),
    share: svg('<path d="M12 15V4M7.5 8.5L12 4l4.5 4.5"/><path d="M6 12.5v5.2c0 .9.7 1.6 1.6 1.6h8.8c.9 0 1.6-.7 1.6-1.6v-5.2"/>')
  };

  /* ---------- utilidades ---------- */
  function clean(s) { return (s == null ? "" : String(s)).trim(); }
  function texts(p) {
    var t = clean(p.title), d = clean(p.description);
    if (!t) { t = d; d = ""; }
    if (d === t) d = "";
    return { title: t, desc: d };
  }
  function altOf(p) { var x = texts(p); return x.desc ? x.title + ". " + x.desc : x.title; }
  function fmtDate(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || "");
    if (!m) return "";
    return (+m[3]) + " de " + MESES[+m[2] - 1] + " de " + m[1];
  }
  function albumName(p) { return (window.ALBUMS && window.ALBUMS[p.album]) || ""; }
  function cur() { return S.list[S.index]; }
  function emit(name, detail) {
    try { document.dispatchEvent(new CustomEvent(name, { detail: detail })); } catch (e) {}
  }
  function baseUrl() { return location.href.split("#")[0]; }
  function hashFor(p) { return "#foto-" + p.id; }
  function isMobile() { return window.innerWidth < 760; }
  function anim(node, frames, opts) {
    if (!node.animate) return { finished: Promise.resolve(), cancel: function () {} };
    var a = node.animate(frames, opts);
    if (!a.finished) a.finished = new Promise(function (r) { a.onfinish = r; });
    return a;
  }
  function done(a, fn) { a.finished.then(fn, fn); }

  /* ---------- montagem ---------- */
  function build() {
    if (el.root) return;
    var root = document.createElement("div");
    root.className = "vw";
    root.hidden = true;
    root.tabIndex = -1;
    root.setAttribute("role", "dialog");
    root.setAttribute("aria-modal", "true");
    root.setAttribute("aria-labelledby", "vw-title");
    root.innerHTML =
      '<div class="vw-backdrop" aria-hidden="true"><i class="vw-glow"></i></div>' +
      '<div class="vw-stage"></div>' +
      '<div class="vw-progress" aria-hidden="true"><span></span></div>' +
      '<div class="vw-top">' +
        '<p class="vw-count" aria-live="polite"></p>' +
        '<div class="vw-actions">' +
          '<button type="button" class="vw-btn vw-play" aria-pressed="false" aria-label="Iniciar apresentação">' + I.play + I.pause + "</button>" +
          '<button type="button" class="vw-btn vw-info" aria-controls="vw-plaque" aria-expanded="true" aria-label="Esconder legenda">' + I.info + "</button>" +
          '<a class="vw-btn vw-btn--txt vw-dl" href="#" download>' + I.dl + '<span class="vw-lbl">Baixar</span></a>' +
          '<button type="button" class="vw-btn vw-btn--txt vw-share">' + I.share + '<span class="vw-lbl">Compartilhar</span></button>' +
          '<button type="button" class="vw-btn vw-close" aria-label="Fechar">' + I.close + "</button>" +
        "</div>" +
      "</div>" +
      '<button type="button" class="vw-nav vw-prev" aria-label="Foto anterior">' + I.prev + "</button>" +
      '<button type="button" class="vw-nav vw-next" aria-label="Próxima foto">' + I.next + "</button>" +
      '<aside class="vw-plaque" id="vw-plaque" aria-label="Legenda da foto">' +
        '<div class="vw-plaque-in">' +
          '<p class="vw-album"></p>' +
          '<h2 class="vw-title" id="vw-title"></h2>' +
          '<p class="vw-desc"></p>' +
          '<p class="vw-meta"><span class="vw-date"></span><span class="vw-pos"></span></p>' +
        "</div>" +
      "</aside>" +
      '<nav class="vw-strip" aria-label="Todas as fotos"><div class="vw-strip-track"></div></nav>' +
      '<div class="vw-toast" role="status" aria-live="polite"></div>';
    document.body.appendChild(root);
    el.root = root;
    ["backdrop", "stage", "progress", "top", "count", "play", "info", "dl", "share", "close", "prev", "next",
     "plaque", "album", "title", "desc", "date", "pos", "strip", "toast"].forEach(function (k) {
      el[k] = root.querySelector(".vw-" + k);
    });
    el.track = root.querySelector(".vw-strip-track");
    el.bar = el.progress.firstChild;

    el.close.addEventListener("click", function () { close(); });
    el.prev.addEventListener("click", function () { interacted(); step(-1); });
    el.next.addEventListener("click", function () { interacted(); step(1); });
    el.play.addEventListener("click", function () { play(!S.playing); });
    el.info.addEventListener("click", function () { interacted(); setPlaque(!S.plaqueOpen, true); });
    el.share.addEventListener("click", function () { interacted(); share(); });
    el.dl.addEventListener("click", function () { interacted(); });
    el.track.addEventListener("click", function (e) {
      var b = e.target.closest(".vw-thumb");
      if (!b) return;
      interacted();
      var i = +b.getAttribute("data-i");
      go(i, i > S.index ? 1 : -1);
    });
    document.addEventListener("keydown", onKey);
    gestures();
  }

  function buildStrip() {
    var list = S.list;
    if (el.track._list === list) return;
    el.track._list = list;
    var h = 60, html = "";
    for (var i = 0; i < list.length; i++) {
      var p = list[i];
      var w = Math.round(Math.max(34, Math.min(110, h * (p.w / p.h))));
      html += '<button type="button" class="vw-thumb" tabindex="-1" data-i="' + i + '" style="width:' + w + 'px" aria-label="Foto ' + (i + 1) + ": " +
        texts(p).title.replace(/"/g, "&quot;") + '"><img src="' + p.thumb + '" alt="" loading="lazy" decoding="async" width="' + w + '" height="' + h + '"></button>';
    }
    el.track.innerHTML = html;
    el.root.classList.toggle("is-single", list.length < 2);
  }

  /* ---------- geometria ---------- */
  function box() {
    var W = window.innerWidth, H = window.innerHeight;
    if (isMobile()) {
      var top = 60, bottom = 68;
      if (S.plaqueOpen && !S.chromeHidden) bottom += el.plaque.offsetHeight + 10;
      return { x: 10, y: top, w: W - 20, h: Math.max(120, H - top - bottom) };
    }
    var strip = S.list.length > 1 && H >= 640;
    var t = 84, b = strip ? 112 : 48, l = 100, r = S.plaqueOpen ? 420 : 100;
    if (W < 1100 && S.plaqueOpen) r = 360;
    return { x: l, y: t, w: W - l - r, h: H - t - b };
  }
  function fit(p) {
    var b = box();
    var s = Math.min(b.w / p.w, b.h / p.h);
    var w = Math.round(p.w * s), h = Math.round(p.h * s);
    return { x: Math.round(b.x + (b.w - w) / 2), y: Math.round(b.y + (b.h - h) / 2), w: w, h: h };
  }
  function place(f, r) {
    f._r = r;
    f.style.left = r.x + "px"; f.style.top = r.y + "px";
    f.style.width = r.w + "px"; f.style.height = r.h + "px";
  }

  /* ---------- quadro da foto ---------- */
  function makeFrame(p, i) {
    var f = document.createElement("figure");
    f.className = "vw-frame";
    f.setAttribute("data-kb", i % 2 ? "b" : "a");
    f.innerHTML = '<div class="vw-zoom"><div class="vw-kb"><img class="vw-ph" alt="" aria-hidden="true" decoding="async"><img class="vw-img"></div></div>';
    var ph = f.querySelector(".vw-ph"), img = f.querySelector(".vw-img");
    f._zoom = f.firstChild;
    ph.src = p.thumb;
    img.alt = altOf(p);
    img.decoding = "async";
    img.draggable = false; ph.draggable = false;
    var ready = function () { f.classList.add("is-loaded"); };
    img.addEventListener("load", function () {
      if (img.decode) img.decode().then(ready, ready); else ready();
    });
    img.src = p.src;
    if (img.complete && img.naturalWidth) f.classList.add("is-loaded", "is-instant");
    return f;
  }
  function preload() {
    var n = S.list.length;
    [1, -1, 2].forEach(function (d) {
      if (n < 2) return;
      var p = S.list[(S.index + d + n) % n];
      var im = new Image(); im.decoding = "async";
      im.src = Math.abs(d) === 1 ? p.src : p.thumb;
    });
  }

  /* ---------- informações ---------- */
  function updateInfo() {
    var p = cur(), x = texts(p), n = S.list.length;
    el.title.textContent = x.title;
    el.desc.textContent = x.desc;
    el.desc.hidden = !x.desc;
    var a = albumName(p);
    el.album.textContent = a;
    el.album.hidden = !a;
    var d = fmtDate(p.date);
    el.date.textContent = d;
    el.date.hidden = !d;
    el.plaque.classList.toggle("no-date", !d);
    var pos = (S.index + 1) + " de " + n;
    el.pos.textContent = pos;
    el.count.textContent = pos;
    el.dl.href = p.src;
    el.dl.setAttribute("download", "neneins-foto-" + p.id + "." + (p.src.split(".").pop() || "jpg"));
    el.dl.setAttribute("aria-label", "Baixar foto original");
    el.share.setAttribute("aria-label", "Compartilhar foto");
    // filmstrip
    var old = el.track.querySelector('[aria-current="true"]');
    if (old) { old.removeAttribute("aria-current"); old.tabIndex = -1; }
    var b = el.track.children[S.index];
    if (b) {
      b.setAttribute("aria-current", "true");
      b.tabIndex = 0;
      if (el.strip.offsetParent !== null) {
        var left = b.offsetLeft - el.strip.clientWidth / 2 + b.offsetWidth / 2;
        el.strip.scrollTo({ left: left, behavior: reduced() || !S.open ? "auto" : "smooth" });
      }
    }
  }

  function setPlaque(open, animate) {
    S.plaqueOpen = open;
    try { localStorage.setItem("vw-plaque", open ? "1" : "0"); } catch (e) {}
    el.root.classList.toggle("is-plaque-closed", !open);
    el.info.setAttribute("aria-expanded", String(open));
    el.info.setAttribute("aria-label", open ? "Esconder legenda" : "Mostrar legenda");
    if (S.frame) relayout(animate);
  }

  function relayout(animate) {
    var f = S.frame;
    if (!f) return;
    var p = cur(), from = f._r, to = fit(p);
    resetZoom(false);
    place(f, to);
    if (animate && from && !reduced()) {
      var sx = from.w / to.w, sy = from.h / to.h;
      var dx = from.x + from.w / 2 - (to.x + to.w / 2), dy = from.y + from.h / 2 - (to.y + to.h / 2);
      anim(f, [{ transform: "translate(" + dx + "px," + dy + "px) scale(" + sx + "," + sy + ")" }, { transform: "none" }], { duration: 520, easing: EASE });
    }
  }

  /* ---------- abrir / fechar ---------- */
  function originImg(o) {
    if (!o || !o.getBoundingClientRect) return null;
    if (o.tagName === "IMG") return o;
    return o.querySelector("img") || o;
  }
  function visibleRect(node) {
    if (!node || !node.isConnected) return null;
    var r = node.getBoundingClientRect();
    if (r.width < 4 || r.height < 4) return null;
    var vis = Math.min(r.bottom, innerHeight) - Math.max(r.top, 0);
    if (vis < r.height * 0.35) return null;
    if (r.right < 0 || r.left > innerWidth) return null;
    return r;
  }
  function findTarget(p) {
    if (S.origin && S.originId === p.id && S.origin.isConnected) return S.origin;
    var all = document.querySelectorAll('[data-photo-id="' + p.id + '"]');
    for (var i = 0; i < all.length; i++) if (!el.root.contains(all[i]) && all[i].getClientRects().length) return all[i];
    return null;
  }
  function lift(node) {
    unlift();
    if (!node) return;
    node.classList.add("vw-lifted");
    S.lifted.push(node);
  }
  function unlift() {
    S.lifted.forEach(function (n) { n.classList.remove("vw-lifted"); });
    S.lifted = [];
  }
  function flipFrom(r, to, radius) {
    var s = Math.max(r.width / to.w, r.height / to.h);
    var dx = r.left + r.width / 2 - (to.x + to.w / 2);
    var dy = r.top + r.height / 2 - (to.y + to.h / 2);
    var ix = Math.max(0, (to.w - r.width / s) / 2), iy = Math.max(0, (to.h - r.height / s) / 2);
    return {
      transform: "translate(" + dx + "px," + dy + "px) scale(" + s + ")",
      clipPath: "inset(" + iy + "px " + ix + "px round " + (radius / s) + "px)"
    };
  }
  function radiusOf(node) { var v = parseFloat(getComputedStyle(node).borderTopLeftRadius); return isNaN(v) ? 0 : v; }

  function lock() {
    var de = document.documentElement;
    var gap = window.innerWidth - de.clientWidth;
    S.lockPrev = { o: de.style.overflow, p: document.body.style.paddingRight };
    de.style.overflow = "hidden";
    if (gap > 0) document.body.style.paddingRight = gap + "px";
    de.classList.add("vw-locked");
  }
  function unlock() {
    var de = document.documentElement;
    if (S.lockPrev) { de.style.overflow = S.lockPrev.o; document.body.style.paddingRight = S.lockPrev.p; }
    de.classList.remove("vw-locked");
  }
  function setInert(on) {
    if (on) {
      S.inerted = [];
      Array.prototype.forEach.call(document.body.children, function (c) {
        if (c === el.root || c.inert || c.tagName === "SCRIPT") return;
        c.inert = true; c.setAttribute("aria-hidden", "true");
        S.inerted.push(c);
      });
    } else {
      S.inerted.forEach(function (c) { c.inert = false; c.removeAttribute("aria-hidden"); });
      S.inerted = [];
    }
  }

  function open(list, index, opts) {
    opts = opts || {};
    list = list && list.length ? Array.prototype.slice.call(list) : null;
    if (!list) return;
    build();
    index = Math.max(0, Math.min(list.length - 1, index | 0));
    if (S.open) {
      S.list = list; buildStrip();
      go(index, index >= S.index ? 1 : -1, 0, true);
      return;
    }
    if (S.closing) finishClose();
    S.list = list; S.index = index;
    S.origin = opts.origem || opts.origin || null;
    S.originId = list[index].id;
    S.returnFocus = S.origin || document.activeElement;
    S.open = true; S.chromeHidden = false;
    var p = cur();

    // histórico: um pushState na abertura; Voltar fecha
    if (opts._fromHistory) S.pushed = true;
    else {
      try {
        if (/^#foto-\d+$/.test(location.hash)) history.replaceState(history.state, "", baseUrl());
        history.pushState({ viewer: true }, "", baseUrl() + hashFor(p));
        S.pushed = true;
      } catch (e) { S.pushed = false; }
    }

    lock();
    el.root.hidden = false;
    el.root.classList.remove("is-open", "is-zoomed", "is-chrome-hidden", "is-playing");
    el.root.classList.toggle("is-plaque-closed", !S.plaqueOpen);
    el.info.setAttribute("aria-expanded", String(S.plaqueOpen));
    el.info.setAttribute("aria-label", S.plaqueOpen ? "Esconder legenda" : "Mostrar legenda");
    setInert(true);
    buildStrip();
    updateInfo();

    var f = makeFrame(p, S.index);
    f.classList.add("is-current");
    el.stage.appendChild(f);
    var to = fit(p);
    place(f, to);
    S.frame = f;
    resetZoom(false);

    var oi = originImg(S.origin), r = visibleRect(oi);
    void el.root.offsetWidth;
    el.root.classList.add("is-open");
    if (!reduced()) {
      if (r) {
        lift(oi);
        var a = anim(f, [flipFrom(r, to, radiusOf(oi)), { transform: "none", clipPath: "inset(0px 0px round 3px)" }], { duration: 640, easing: EASE });
        done(a, function () { if (!S.open) return; });
      } else {
        anim(f, [{ opacity: 0, transform: "translateY(18px) scale(.96)" }, { opacity: 1, transform: "none" }], { duration: 520, easing: EASE });
      }
      if (window.Sky && window.Sky.pulse) window.Sky.pulse(0.45);
    } else if (r) lift(oi);

    el.root.focus({ preventScroll: true });
    preload();
    emit("viewer:open", { photo: p, index: S.index });
    emit("viewer:change", { photo: p, index: S.index });
  }

  function close(fromPop) {
    if (!S.open || S.closing) return;
    S.closing = true;
    play(false);
    var p = cur(), f = S.frame;
    var currentTransform = f ? f.style.transform : "";
    resetZoom(false);
    var target = findTarget(p), ti = originImg(target);
    if (ti && !visibleRect(ti)) {
      // traz a miniatura para a vista (atrás do fundo) para a foto voltar ao lugar dela
      try { ti.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" }); } catch (e) { ti.scrollIntoView(); }
    }
    var r = visibleRect(ti);
    el.root.classList.remove("is-open");
    el.root.classList.add("is-closing");

    if (S.pushed && !fromPop) {
      S.ignorePop++;
      history.back();
    }
    S.pushed = false;

    var a;
    if (f && !reduced()) {
      f.style.transform = "";
      var start = { transform: currentTransform || "none", clipPath: "inset(0px 0px round 3px)", opacity: 1 };
      if (r) {
        lift(ti);
        var end = flipFrom(r, f._r, radiusOf(ti));
        end.opacity = 1;
        a = anim(f, [start, end], { duration: 480, easing: "cubic-bezier(0.4, 0, 0.2, 1)", fill: "forwards" });
      } else {
        a = anim(f, [start, { transform: (currentTransform || "") + " scale(.94)", opacity: 0, clipPath: "inset(0px 0px round 3px)" }], { duration: 300, easing: EASE_IN, fill: "forwards" });
      }
      S.closeAnim = a;
      done(a, finishClose);
    } else finishClose();
  }

  function finishClose() {
    if (!S.closing) return;
    S.closing = false;
    S.open = false;
    el.root.hidden = true;
    el.root.classList.remove("is-closing", "is-zoomed", "is-chrome-hidden", "is-playing");
    el.stage.innerHTML = "";
    S.frame = null;
    unlift();
    unlock();
    setInert(false);
    var p = cur();
    var back = findTarget(p) || S.returnFocus;
    if (back && back.focus) {
      if (!back.matches("a,button,input,select,textarea,[tabindex]")) back = back.closest("a,button,[tabindex]") || S.returnFocus;
      try { back && back.focus({ preventScroll: true }); } catch (e) {}
    }
    emit("viewer:close", { photo: p, index: S.index });
  }

  /* ---------- navegação ---------- */
  function step(d) { go(S.index + d, d); }

  function go(i, dir, fromDx, force) {
    if (!S.open || S.closing) return;
    var n = S.list.length;
    if (n < 1) return;
    i = ((i % n) + n) % n;
    if (i === S.index && !force) { if (fromDx) snapBack(); return; }
    dir = dir || 0;
    resetZoom(false);
    unlift();
    // tira quadros que ainda estavam saindo
    el.stage.querySelectorAll(".vw-frame.is-leaving").forEach(function (x) { x.remove(); });
    var old = S.frame;
    S.index = i;
    var p = cur();
    updateInfo();
    var f = makeFrame(p, i);
    f.classList.add("is-current");
    el.stage.appendChild(f);
    place(f, fit(p));
    S.frame = f;

    if (old) {
      old.classList.remove("is-current");
      old.classList.add("is-leaving");
      var oldT = old.style.transform || "none";
      old.style.transform = "";
      if (reduced()) old.remove();
      else if (S.playing && !fromDx) {
        // apresentação: dissolve lento
        done(anim(old, [{ opacity: 1 }, { opacity: 0 }], { duration: 1100, easing: "ease-in-out", fill: "forwards" }), function () { old.remove(); });
        anim(f, [{ opacity: 0 }, { opacity: 1 }], { duration: 1100, easing: "ease-in-out" });
      } else {
        var W = Math.min(window.innerWidth * 0.5, 520);
        var out = dir ? -dir * W : 0;
        done(anim(old, [{ transform: oldT, opacity: 1 }, { transform: "translateX(" + ((fromDx || 0) + out) + "px) scale(" + (dir ? 0.96 : 0.98) + ")", opacity: 0 }],
          { duration: 420, easing: "cubic-bezier(0.4, 0, 0.2, 1)", fill: "forwards" }), function () { old.remove(); });
        anim(f, [{ transform: "translateX(" + (dir * W * 0.6) + "px) scale(.97)", opacity: 0 }, { transform: "none", opacity: 1 }],
          { duration: 560, easing: EASE, delay: 40, fill: "backwards" });
      }
      if (!reduced() && !S.playing) {
        anim(el.plaque.firstChild, [{ opacity: 0.15, transform: "translateY(6px)" }, { opacity: 1, transform: "none" }], { duration: 480, easing: EASE });
      }
    }
    if (S.pushed) { try { history.replaceState({ viewer: true }, "", baseUrl() + hashFor(p)); } catch (e) {} }
    preload();
    if (S.playing) schedule();
    emit("viewer:change", { photo: p, index: S.index });
  }

  /* ---------- apresentação ---------- */
  function play(on) {
    if (!el.root) return;
    S.playing = !!on && S.open && S.list.length > 1;
    el.root.classList.toggle("is-playing", S.playing);
    el.play.setAttribute("aria-pressed", String(S.playing));
    el.play.setAttribute("aria-label", S.playing ? "Pausar apresentação" : "Iniciar apresentação");
    clearTimeout(S.timer);
    if (S.playing) schedule();
    else el.bar.classList.remove("is-run");
  }
  function schedule() {
    clearTimeout(S.timer);
    el.bar.classList.remove("is-run");
    void el.bar.offsetWidth;
    el.bar.style.animationDuration = SLIDE_MS + "ms";
    el.bar.classList.add("is-run");
    // reinicia o Ken Burns do quadro atual
    S.timer = setTimeout(function () { if (S.playing) go(S.index + 1, 1); }, SLIDE_MS);
  }
  function interacted() { if (S.playing) play(false); }

  /* ---------- compartilhar ---------- */
  var toastT = 0;
  function toast(msg) {
    el.toast.textContent = msg;
    el.toast.classList.add("is-on");
    clearTimeout(toastT);
    toastT = setTimeout(function () { el.toast.classList.remove("is-on"); }, 2600);
  }
  function share() {
    var p = cur(), url = baseUrl() + hashFor(p), x = texts(p);
    var data = { title: x.title + " · Álbum dos Neneins", text: x.title, url: url };
    if (navigator.share && (!navigator.canShare || navigator.canShare(data))) {
      navigator.share(data).catch(function (e) { if (!e || e.name !== "AbortError") copy(url); });
    } else copy(url);
  }
  function copy(url) {
    var fallback = function () {
      var ta = document.createElement("textarea");
      ta.value = url; ta.setAttribute("readonly", ""); ta.style.cssText = "position:fixed;opacity:0;top:0;left:0";
      el.root.appendChild(ta); ta.select();
      var ok = false; try { ok = document.execCommand("copy"); } catch (e) {}
      ta.remove();
      try { el.share.focus({ preventScroll: true }); } catch (e) {}
      toast(ok ? "Link da foto copiado" : "Copie o link: " + url);
    };
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(url).then(function () { toast("Link da foto copiado"); }, fallback);
    else fallback();
  }

  /* ---------- zoom ---------- */
  function applyZoom(animate) {
    var f = S.frame;
    if (!f) return;
    var z = S.z, zEl = f._zoom;
    zEl.classList.toggle("is-anim", !!animate && !reduced());
    zEl.style.transform = z.s === 1 && !z.x && !z.y ? "" : "translate3d(" + z.x + "px," + z.y + "px,0) scale(" + z.s + ")";
    el.root.classList.toggle("is-zoomed", z.s > 1.01);
  }
  function clampPan() {
    var f = S.frame; if (!f) return;
    var z = S.z, r = f._r;
    // a foto ampliada sempre cobre o quadro original
    var mx = Math.max(0, (r.w * z.s - r.w) / 2), my = Math.max(0, (r.h * z.s - r.h) / 2);
    z.x = Math.max(-mx, Math.min(mx, z.x));
    z.y = Math.max(-my, Math.min(my, z.y));
  }
  function zoomAt(s, cx, cy, animate) {
    var f = S.frame; if (!f) return;
    var r = f._r, z = S.z;
    s = Math.max(1, Math.min(maxZoom(), s));
    var qx = cx - (r.x + r.w / 2), qy = cy - (r.y + r.h / 2);
    var k = s / z.s;
    z.x = qx - (qx - z.x) * k;
    z.y = qy - (qy - z.y) * k;
    z.s = s;
    if (s <= 1.001) { z.s = 1; z.x = 0; z.y = 0; }
    clampPan();
    applyZoom(animate);
  }
  // não amplia muito além da resolução real da foto
  function maxZoom() {
    var f = S.frame, p = cur();
    if (!f || !p) return MAX_ZOOM;
    return Math.max(2.5, Math.min(MAX_ZOOM, (p.w / f._r.w) * 2.2));
  }
  function resetZoom(animate) {
    S.z = { s: 1, x: 0, y: 0 };
    applyZoom(animate);
  }

  /* ---------- gestos ---------- */
  function gestures() {
    var stage = el.stage, pts = new Map(), g = null, lastTap = null, tapT = 0;

    function center() { var a = Array.from(pts.values()); return { x: (a[0].x + a[1].x) / 2, y: (a[0].y + a[1].y) / 2, d: Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y) || 1 }; }
    function begin(e) {
      g = { mode: null, x0: e.clientX, y0: e.clientY, t0: performance.now(), lx: e.clientX, ly: e.clientY, lt: performance.now(), vx: 0, vy: 0,
        zx: S.z.x, zy: S.z.y, onFrame: !!(S.frame && e.target.closest && e.target.closest(".vw-frame.is-current")), type: e.pointerType };
    }

    stage.addEventListener("pointerdown", function (e) {
      if (!S.open || S.closing) return;
      if (e.pointerType === "mouse" && e.button !== 0) return;
      try { stage.setPointerCapture(e.pointerId); } catch (er) {}
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      interacted();
      if (pts.size === 1) begin(e);
      else if (pts.size === 2 && g) {
        var c = center();
        g.mode = "pinch"; g.c0 = c; g.s0 = S.z.s; g.zx = S.z.x; g.zy = S.z.y;
        if (S.frame) S.frame.style.transform = "";
      }
    });

    stage.addEventListener("pointermove", function (e) {
      if (!pts.has(e.pointerId) || !g) return;
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      var f = S.frame; if (!f) return;
      if (g.mode === "pinch" && pts.size >= 2) {
        var c = center(), r = f._r, z = S.z;
        var s = Math.max(0.8, Math.min(maxZoom() * 1.15, g.s0 * c.d / g.c0.d));
        var q0x = g.c0.x - (r.x + r.w / 2), q0y = g.c0.y - (r.y + r.h / 2);
        var cxp = (q0x - g.zx) / g.s0, cyp = (q0y - g.zy) / g.s0;
        z.s = s;
        z.x = (c.x - (r.x + r.w / 2)) - cxp * s;
        z.y = (c.y - (r.y + r.h / 2)) - cyp * s;
        applyZoom(false);
        return;
      }
      var now = performance.now(), dt = Math.max(1, now - g.lt);
      g.vx = (e.clientX - g.lx) / dt; g.vy = (e.clientY - g.ly) / dt;
      g.lx = e.clientX; g.ly = e.clientY; g.lt = now;
      var dx = e.clientX - g.x0, dy = e.clientY - g.y0;
      if (!g.mode) {
        if (Math.hypot(dx, dy) < 8) return;
        if (S.z.s > 1.01) g.mode = "pan";
        else if (Math.abs(dx) > Math.abs(dy) * 1.1) g.mode = S.list.length > 1 ? "swipe" : "none";
        else if (dy > 0) g.mode = "dismiss";
        else g.mode = "none";
        if (g.mode === "swipe" || g.mode === "dismiss") el.root.classList.add("is-dragging");
      }
      if (g.mode === "pan") {
        S.z.x = g.zx + dx; S.z.y = g.zy + dy; clampPan(); applyZoom(false);
      } else if (g.mode === "swipe") {
        f.style.transform = "translate3d(" + dx + "px,0,0) rotate(" + (dx / 90) + "deg)";
      } else if (g.mode === "dismiss") {
        var k = Math.max(0, dy);
        f.style.transform = "translate3d(" + (dx * 0.4) + "px," + k + "px,0) scale(" + Math.max(0.82, 1 - k / 1400) + ")";
        el.backdrop.style.opacity = String(Math.max(0.25, 1 - k / 500));
      }
    });

    function end(e) {
      if (!pts.has(e.pointerId)) return;
      pts.delete(e.pointerId);
      if (!g) return;
      var f = S.frame;
      if (g.mode === "pinch") {
        if (pts.size === 1) {
          var rest = Array.from(pts.values())[0];
          g = { mode: "pan", x0: rest.x, y0: rest.y, zx: S.z.x, zy: S.z.y, lx: rest.x, ly: rest.y, lt: performance.now(), vx: 0, vy: 0 };
          if (S.z.s <= 1.01) g.mode = "none";
        } else if (pts.size === 0) {
          if (S.z.s < 1.02) resetZoom(true);
          else if (S.z.s > maxZoom()) { var m = maxZoom(), z0 = S.z; S.z = { s: m, x: z0.x * m / z0.s, y: z0.y * m / z0.s }; clampPan(); applyZoom(true); }
          else { clampPan(); applyZoom(true); }
          g = null;
        }
        return;
      }
      if (pts.size) return;
      var dx = e.clientX - g.x0, dy = e.clientY - g.y0;
      el.root.classList.remove("is-dragging");
      if (g.mode === "swipe" && f) {
        var thr = Math.min(110, window.innerWidth * 0.18);
        if (dx < -thr || (g.vx < -0.45 && dx < -20)) go(S.index + 1, 1, dx);
        else if (dx > thr || (g.vx > 0.45 && dx > 20)) go(S.index - 1, -1, dx);
        else snapBack();
      } else if (g.mode === "dismiss" && f) {
        if (dy > 120 || (g.vy > 0.6 && dy > 30)) { el.backdrop.style.opacity = ""; close(); }
        else { snapBack(); }
      } else if (g.mode === "pan") {
        // inércia leve
      } else if (!g.mode && e.type === "pointerup") {
        tap(e, g);
      }
      g = null;
    }
    stage.addEventListener("pointerup", end);
    stage.addEventListener("pointercancel", function (e) { el.root.classList.remove("is-dragging"); if (g && g.mode !== "pinch") snapBack(); end(e); });

    function tap(e, gg) {
      var now = performance.now();
      if (lastTap && now - lastTap.t < 300 && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 30) {
        clearTimeout(tapT); lastTap = null;
        if (S.z.s > 1.01) resetZoom(true);
        else zoomAt(2.5, e.clientX, e.clientY, true);
        return;
      }
      if (!gg.onFrame && S.z.s <= 1.01) { close(); return; }
      lastTap = { t: now, x: e.clientX, y: e.clientY };
      if (gg.type !== "mouse") {
        clearTimeout(tapT);
        tapT = setTimeout(function () {
          lastTap = null;
          if (!S.open) return;
          S.chromeHidden = !S.chromeHidden;
          el.root.classList.toggle("is-chrome-hidden", S.chromeHidden);
        }, 300);
      }
    }

    stage.addEventListener("wheel", function (e) {
      if (!S.open || !S.frame) return;
      e.preventDefault();
      interacted();
      var dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
      var k = Math.exp(-dy * (e.ctrlKey ? 0.01 : 0.0015));
      zoomAt(S.z.s * k, e.clientX, e.clientY, false);
    }, { passive: false });
  }

  function snapBack() {
    var f = S.frame;
    el.backdrop.style.opacity = "";
    if (!f) return;
    var t = f.style.transform;
    f.style.transform = "";
    if (t && !reduced()) anim(f, [{ transform: t }, { transform: "none" }], { duration: 380, easing: EASE });
  }

  /* ---------- teclado e foco ---------- */
  function focusables() {
    return Array.prototype.filter.call(
      el.root.querySelectorAll('button, a[href], [tabindex]:not([tabindex="-1"])'),
      function (n) { return !n.disabled && n.getClientRects().length && getComputedStyle(n).visibility !== "hidden"; });
  }
  function onKey(e) {
    if (!S.open || S.closing) return;
    var k = e.key;
    if (k === "Escape") { e.preventDefault(); if (S.z.s > 1.01) resetZoom(true); else close(); return; }
    if (k === "Tab") {
      var list = focusables(); if (!list.length) return;
      var first = list[0], last = list[list.length - 1], a = document.activeElement;
      if (e.shiftKey && (a === first || a === el.root)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && a === last) { e.preventDefault(); first.focus(); }
      return;
    }
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    if (k === "ArrowRight") { e.preventDefault(); interacted(); step(1); }
    else if (k === "ArrowLeft") { e.preventDefault(); interacted(); step(-1); }
    else if (k === "Home") { e.preventDefault(); interacted(); go(0, -1); }
    else if (k === "End") { e.preventDefault(); interacted(); go(S.list.length - 1, 1); }
    else if (k === "+" || k === "=" || k === "-") {
      e.preventDefault(); interacted();
      var r = S.frame._r;
      zoomAt(k === "-" ? S.z.s / 1.5 : S.z.s * 1.5, r.x + r.w / 2, r.y + r.h / 2, true);
    } else if (k === "i" || k === "I") { setPlaque(!S.plaqueOpen, true); }
  }

  /* ---------- histórico / deep link ---------- */
  function photoFromHash() {
    var m = /^#foto-(\d+)$/.exec(location.hash);
    if (!m || !window.PHOTOS) return -1;
    var id = +m[1];
    for (var i = 0; i < window.PHOTOS.length; i++) if (window.PHOTOS[i].id === id) return i;
    return -1;
  }
  function openFromHash(fromHistory) {
    var i = photoFromHash();
    if (i < 0) return false;
    var id = window.PHOTOS[i].id;
    var o = document.querySelector('[data-photo-id="' + id + '"]');
    open(window.PHOTOS, i, { origem: o && visibleRect(originImg(o)) ? o : null, _fromHistory: fromHistory });
    return true;
  }
  window.addEventListener("popstate", function () {
    if (S.ignorePop > 0) { S.ignorePop--; return; }
    if (S.open && !S.closing) {
      var hi = photoFromHash();
      if (hi >= 0) {
        // outra foto no histórico: navega dentro do visualizador
        var hid = window.PHOTOS[hi].id;
        for (var j = 0; j < S.list.length; j++) if (S.list[j].id === hid) { if (j !== S.index) go(j, j > S.index ? 1 : -1); return; }
        S.list = window.PHOTOS; buildStrip(); go(hi, 1, 0, true);
        return;
      }
      close(true);
    } else if (!S.open && !S.closing) openFromHash(true);
  });
  window.addEventListener("hashchange", function () {
    if (!S.open && !S.closing && S.ignorePop === 0 && photoFromHash() >= 0) openFromHash(true);
  });
  var rz = 0;
  window.addEventListener("resize", function () {
    if (!S.open) return;
    cancelAnimationFrame(rz);
    rz = requestAnimationFrame(function () { relayout(false); updateInfo(); });
  });
  if (mq.addEventListener) mq.addEventListener("change", function () {});

  function boot() {
    build();
    if (window.Viewer.deepLink !== false) requestAnimationFrame(function () { if (!S.open) openFromHash(false); });
  }

  window.Viewer = {
    open: open,
    close: function () { close(false); },
    next: function () { step(1); },
    prev: function () { step(-1); },
    go: function (i) { go(i, i >= S.index ? 1 : -1); },
    play: function (on) { play(on !== false); },
    isOpen: function () { return S.open; },
    current: function () { return S.open ? { photo: cur(), index: S.index, list: S.list } : null; },
    deepLink: true
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
