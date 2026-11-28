/* album.js · home do álbum: fotos no céu do herói, salas, busca e galeria */
(function () {
  "use strict";

  var PHOTOS = window.PHOTOS || [];
  var ALBUMS = window.ALBUMS || {};
  var reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var hasGsap = !!window.gsap && !reduced;

  // a ordem dos capítulos conta a história: da escola até Monte Verde
  var ORDER = ["escola", "nos", "hungria", "saopaulo", "vangogh", "campos", "monteverde"];
  Object.keys(ALBUMS).forEach(function (k) { if (ORDER.indexOf(k) < 0) ORDER.push(k); });

  var NOTES = {
    escola: "Onde os Neneins se conheceram e começaram a namorar, em 9 de maio de 2022.",
    nos: "Prints, sorrisos, caretas e as coisinhas do dia a dia que viraram grandes.",
    hungria: "O show do Hungria, o cantor da nossa música, Amor e Fé.",
    saopaulo: "Os passeios pela Liberdade e por São Paulo.",
    vangogh: "A exposição de Van Gogh em São Paulo. Algumas destas são as próprias pinturas, como a Noite Estrelada sobre o Ródano e o Terraço do Café.",
    campos: "Uma das nossas viagens dos sonhos, em Campos do Jordão.",
    monteverde: "Monte Verde, Minas Gerais, em 7 de dezembro de 2025."
  };

  // nomes curtos para a fita das salas (o nome inteiro fica no título do capítulo)
  var SHORT = { escola: "Escola", nos: "Dia a dia", hungria: "Hungria", saopaulo: "São Paulo", vangogh: "Van Gogh", campos: "Campos", monteverde: "Monte Verde" };

  var isFav = function (p) { return p.favorite || p.category === "preferidas"; };
  var SALAS = [
    { id: "todas", label: "Todas", test: function () { return true; } },
    { id: "preferidas", label: "Preferidas", test: isFav },
    { id: "viagens", label: "Viagens", test: function (p) { return p.category === "viagem"; } }
  ].concat(ORDER.map(function (k) {
    return { id: k, label: SHORT[k] || ALBUMS[k] || k, full: ALBUMS[k] || k, test: function (p) { return p.album === k; }, album: true };
  }));
  var SALA_BY_ID = {};
  SALAS.forEach(function (s) { SALA_BY_ID[s.id] = s; });

  // ---------- utilidades ----------
  function norm(s) {
    return String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
  }
  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; });
  }
  function title(p) { return String(p.title || "").trim(); }
  function desc(p) {
    var d = String(p.description || "").trim();
    return d && d !== title(p) ? d : "";
  }
  function altText(p) {
    var d = desc(p);
    return d ? title(p) + ". " + d : title(p);
  }
  function fmt(n) { return n.toLocaleString("pt-BR"); }
  function plural(n, one, many) { return fmt(n) + " " + (n === 1 ? one : many); }

  PHOTOS.forEach(function (p) {
    p.__search = norm([title(p), p.description, ALBUMS[p.album], p.album].join(" "));
  });

  function openViewer(list, index, el) {
    var V = window.Viewer;
    if (V && typeof V.open === "function") V.open(list, index, { origem: el });
    else if (list[index]) window.open(list[index].src, "_blank", "noopener");
  }

  var STAR_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2.5l2.6 6.3 6.8.5-5.2 4.4 1.6 6.6L12 16.8l-5.8 3.5 1.6-6.6L2.6 9.3l6.8-.5z"/></svg>';

  // ---------- estado + URL ----------
  var params = new URLSearchParams(location.search);
  var state = {
    sala: SALA_BY_ID[params.get("sala")] ? params.get("sala") : "todas",
    q: params.get("q") || "",
    view: params.get("vista") === "grade" ? "grade" : "mosaico"
  };
  var current = []; // lista filtrada, na ordem em que aparece na tela

  function syncURL() {
    var u = new URLSearchParams(location.search);
    state.sala !== "todas" ? u.set("sala", state.sala) : u.delete("sala");
    state.q.trim() ? u.set("q", state.q.trim()) : u.delete("q");
    state.view === "grade" ? u.set("vista", "grade") : u.delete("vista");
    var qs = u.toString();
    history.replaceState(history.state, "", location.pathname + (qs ? "?" + qs : "") + location.hash);
  }

  // ---------- herói: fotos penduradas no céu ----------
  var HERO = [
    // id, x, y, largura, rotação, some no celular?, legenda manuscrita
    [3, "5%", "16%", "clamp(96px, 10vw, 152px)", "-7deg", false, "o começo"],
    [77, "15.5%", "46%", "clamp(84px, 8.6vw, 136px)", "5deg", true, "Amor e Fé"],
    [15, "4.5%", "64%", "clamp(80px, 8vw, 124px)", "-4deg", true, "Campos"],
    [64, "80%", "33%", "clamp(96px, 10.4vw, 158px)", "6deg", false, "Van Gogh"],
    [98, "89%", "58%", "clamp(84px, 8.4vw, 130px)", "-6deg", false, "Monte Verde"],
    [2, "72.5%", "63%", "clamp(80px, 8vw, 120px)", "8deg", true, "sorriso hihi"]
  ];
  var HERO_SM = { 3: ["4%", "88px", "-8deg"], 98: ["36.5%", "106px", "2deg"], 64: ["68%", "84px", "7deg"] };

  function buildHero() {
    var host = document.getElementById("hero-photos");
    if (!host) return [];
    var small = window.matchMedia("(max-width: 760px)").matches;
    var list = [];
    HERO.forEach(function (h) {
      var p = PHOTOS.filter(function (x) { return x.id === h[0]; })[0];
      if (!p) return;
      var i = list.length;
      list.push(p);
      var pos = small && HERO_SM[h[0]] ? HERO_SM[h[0]] : [h[1], h[2]];
      var w = small ? "104px" : h[3];
      var rot = small && HERO_SM[h[0]] ? HERO_SM[h[0]][2] : h[4];
      var el = document.createElement("div");
      el.className = "pol" + (h[5] ? " pol--hide-sm" : "");
      el.style.cssText = "--x:" + pos[0] + ";--y:" + pos[1] + ";--w:" + w + ";--rot:" + rot;
      el.innerHTML =
        '<span class="pol-drift"><button type="button" class="pol-card" data-i="' + i + '" aria-label="Abrir foto: ' + esc(title(p)) + '">' +
        '<img src="' + esc(p.thumb) + '" alt="" width="' + p.w + '" height="' + p.h + '" decoding="async" fetchpriority="' + (i < 2 ? "high" : "auto") + '">' +
        '<span class="pol-cap">' + esc(h[6]) + "</span></button></span>";
      host.appendChild(el);
    });
    host.addEventListener("click", function (e) {
      var b = e.target.closest(".pol-card");
      if (!b) return;
      // aberta pelo céu: o zoom de volta procura as polaroides (vêm antes da galeria no DOM)
      host.querySelectorAll(".pol-card").forEach(function (c) { c.setAttribute("data-photo-id", list[+c.getAttribute("data-i")].id); });
      openViewer(list, +b.getAttribute("data-i"), b);
    });
    host.addEventListener("pointerenter", function (e) {
      if (e.target.closest && e.target.closest(".pol-card") && window.Sky) window.Sky.pulse(0.25);
    }, true);
    return host.querySelectorAll(".pol");
  }

  // ---------- salas ----------
  var salasEl = document.getElementById("salas");
  function buildSalas() {
    salasEl.innerHTML = SALAS.map(function (s, i) {
      var n = PHOTOS.filter(s.test).length;
      if (!n) return "";
      return (s.album && !SALAS[i - 1].album ? '<span class="sala-sep" aria-hidden="true"></span>' : "") +
        '<button type="button" class="sala" data-sala="' + s.id + '" aria-pressed="' + (s.id === state.sala) + '"' + (s.full && s.full !== s.label ? ' title="' + esc(s.full) + '"' : "") + '>' +
        '<span class="sala-label">' + esc(s.label) + '</span>' +
        '<span class="sala-count" aria-label="' + plural(n, "foto", "fotos") + '">' + n + "</span></button>";
    }).join("");
    salasEl.addEventListener("click", function (e) {
      var b = e.target.closest(".sala");
      if (!b || b.getAttribute("data-sala") === state.sala) return;
      state.sala = b.getAttribute("data-sala");
      update(true);
      b.scrollIntoView({ block: "nearest", inline: "center", behavior: reduced ? "auto" : "smooth" });
    });
  }
  function markSalas() {
    salasEl.querySelectorAll(".sala").forEach(function (b) {
      b.setAttribute("aria-pressed", String(b.getAttribute("data-sala") === state.sala));
    });
  }

  // ---------- galeria ----------
  var gal = document.getElementById("galeria");
  var counter = document.getElementById("contador");

  function tile(p, i) {
    var t = title(p);
    return '<button type="button" class="tile" data-i="' + i + '" data-photo-id="' + p.id + '" style="--r:' + (p.w / p.h).toFixed(4) + '">' +
      '<img src="' + esc(p.thumb) + '" alt="' + esc(altText(p)) + '" width="' + p.w + '" height="' + p.h + '" loading="lazy" decoding="async">' +
      (isFav(p) ? '<span class="tile-fav" title="Preferida">' + STAR_SVG + "</span>" : "") +
      '<span class="tile-cap" aria-hidden="true">' + esc(t) + "</span></button>";
  }

  function filtered() {
    var sala = SALA_BY_ID[state.sala];
    var q = norm(state.q);
    var words = q ? q.split(/\s+/) : [];
    return PHOTOS.filter(function (p) {
      if (!sala.test(p)) return false;
      for (var i = 0; i < words.length; i++) if (p.__search.indexOf(words[i]) < 0) return false;
      return true;
    });
  }

  function emptyHTML() {
    var q = state.q.trim();
    var sala = SALA_BY_ID[state.sala];
    var where = state.sala === "todas" ? "no álbum" : "em " + (sala.full || sala.label);
    var actions = '<button type="button" class="btn btn--ghost" data-act="limpar">Limpar a busca</button>';
    if (state.sala !== "todas") actions = '<button type="button" class="btn" data-act="todas">Buscar em todas as salas</button>' + actions;
    return '<div class="empty">' +
      '<svg class="empty-star" viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="7" fill="currentColor"/><circle cx="32" cy="32" r="15" fill="none" stroke="currentColor" stroke-width="2" stroke-dasharray="7 5" stroke-linecap="round"/><circle cx="32" cy="32" r="25" fill="none" stroke="#6b9be0" stroke-width="1.5" stroke-dasharray="4 7" stroke-linecap="round"/></svg>' +
      "<h3>Nenhuma foto com “" + esc(q) + "” " + esc(where) + "</h3>" +
      "<p>Tente outra palavra, como Monte Verde, escola, Hungria ou girassóis.</p>" +
      '<div class="empty-actions">' + actions + "</div></div>";
  }

  function render() {
    var list = filtered();
    var grouped = state.sala === "todas" && !state.q.trim();
    var html = "";
    current = [];

    if (!list.length) {
      html = emptyHTML();
    } else if (grouped) {
      ORDER.forEach(function (k) {
        var items = list.filter(function (p) { return p.album === k; });
        if (!items.length) return;
        var start = current.length;
        current = current.concat(items);
        html += '<section class="chapter chapter--' + k + '" aria-labelledby="cap-' + k + '">' +
          '<header class="chapter-head"><h3 class="chapter-title" id="cap-' + k + '">' + esc(ALBUMS[k] || k) +
          '<span class="chapter-count">' + plural(items.length, "foto", "fotos") + "</span></h3>" +
          (NOTES[k] ? '<p class="chapter-note">' + esc(NOTES[k]) + "</p>" : "") + "</header>" +
          '<div class="tiles' + (k === "vangogh" ? " is-gilded" : "") + '">' +
          items.map(function (p, j) { return tile(p, start + j); }).join("") + "</div></section>";
      });
    } else {
      current = list;
      var k = SALA_BY_ID[state.sala].album ? state.sala : "";
      html = '<section class="chapter chapter--flat' + (k === "vangogh" ? " chapter--vangogh" : "") + '">' +
        (k && NOTES[k] && !state.q.trim() ? '<header class="chapter-head flat-head"><p class="chapter-note">' + esc(NOTES[k]) + "</p></header>" : "") +
        '<div class="tiles' + (k === "vangogh" ? " is-gilded" : "") + '">' + list.map(tile).join("") + "</div></section>";
    }
    gal.innerHTML = html;
    fitRows();

    var sala = SALA_BY_ID[state.sala];
    var q = state.q.trim();
    var txt;
    if (!list.length) txt = "Nenhuma foto encontrada.";
    else if (state.sala === "todas" && !q) txt = "<strong>" + fmt(list.length) + "</strong> fotos em " + ORDER.filter(function (k) { return list.some(function (p) { return p.album === k; }); }).length + " capítulos da nossa história.";
    else txt = "<strong>" + plural(list.length, "foto", "fotos") + "</strong>" +
      (state.sala !== "todas" ? " em " + esc(sala.full || sala.label) : "") +
      (q ? " com “" + esc(q) + "”" : "") + ".";
    counter.innerHTML = txt;
  }

  // capítulos curtos (uma linha só) esticam para fechar a largura, sem ficar um buraco no fim
  function fitRows() {
    if (state.view !== "mosaico") return;
    var W = gal.clientWidth;
    var rh = parseFloat(getComputedStyle(gal).getPropertyValue("--rh")) || 250;
    gal.querySelectorAll(".tiles").forEach(function (t) {
      var gap = parseFloat(getComputedStyle(t).columnGap) || 10;
      var sum = 0;
      t.querySelectorAll(".tile").forEach(function (el) { sum += parseFloat(el.style.getPropertyValue("--r")) * rh + gap; });
      t.classList.toggle("is-fill", sum >= W * 0.6 && sum <= W);
    });
  }
  var rz;
  window.addEventListener("resize", function () { clearTimeout(rz); rz = setTimeout(fitRows, 150); });

  gal.addEventListener("click", function (e) {
    var t = e.target.closest(".tile");
    if (t) document.querySelectorAll(".pol-card[data-photo-id]").forEach(function (c) { c.removeAttribute("data-photo-id"); });
    if (t) { openViewer(current, +t.getAttribute("data-i"), t); return; }
    var a = e.target.closest("[data-act]");
    if (!a) return;
    if (a.getAttribute("data-act") === "todas") { state.sala = "todas"; update(false); }
    else { setQuery(""); update(false); input.focus(); }
  });

  // troca rápida: a galeria some, redesenha e volta (só transform/opacity)
  var busy = null;
  function update(fromSala) {
    markSalas();
    syncURL();
    var toolbar = document.getElementById("toolbar");
    var needScroll = fromSala && toolbar.classList.contains("is-stuck");
    if (!hasGsap) {
      render();
      if (needScroll) scrollToGallery();
      return;
    }
    if (busy) busy.kill();
    busy = gsap.to(gal, {
      opacity: 0, y: 6, duration: 0.14, ease: "power1.in",
      onComplete: function () {
        render();
        if (needScroll) scrollToGallery();
        busy = gsap.fromTo(gal, { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: 0.45, ease: "expo.out", clearProps: "transform" });
        if (window.ScrollTrigger) ScrollTrigger.refresh();
      }
    });
  }
  function scrollToGallery() {
    var top = gal.getBoundingClientRect().top + window.scrollY - 72 - document.getElementById("toolbar").offsetHeight - 70;
    window.scrollTo({ top: Math.max(0, top), behavior: "auto" });
  }

  // ---------- busca ----------
  var input = document.getElementById("busca");
  var clearBtn = document.getElementById("busca-limpar");
  function setQuery(v) {
    state.q = v;
    input.value = v;
    clearBtn.hidden = !v;
  }
  var tmr;
  input.addEventListener("input", function () {
    state.q = input.value;
    clearBtn.hidden = !input.value;
    clearTimeout(tmr);
    tmr = setTimeout(function () { update(false); }, 160);
  });
  input.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && input.value) { e.preventDefault(); setQuery(""); update(false); }
  });
  clearBtn.addEventListener("click", function () { setQuery(""); update(false); input.focus(); });

  // ---------- mosaico / grade ----------
  document.querySelectorAll(".view-btn").forEach(function (b) {
    b.addEventListener("click", function () {
      var v = b.getAttribute("data-view");
      if (v === state.view) return;
      state.view = v;
      markView();
      fitRows();
      syncURL();
      if (hasGsap) gsap.fromTo(gal, { opacity: 0.2 }, { opacity: 1, duration: 0.4, ease: "power2.out" });
    });
  });
  function markView() {
    gal.setAttribute("data-view", state.view);
    document.querySelectorAll(".view-btn").forEach(function (b) {
      b.setAttribute("aria-pressed", String(b.getAttribute("data-view") === state.view));
    });
  }

  // ---------- barra grudada + voltar ao topo ----------
  function chrome() {
    var toolbar = document.getElementById("toolbar");
    var topBtn = document.getElementById("topo");
    var tick = false;
    function on() {
      tick = false;
      var r = toolbar.getBoundingClientRect();
      toolbar.classList.toggle("is-stuck", r.top <= 73 && window.scrollY > 200);
      topBtn.classList.toggle("is-on", window.scrollY > window.innerHeight * 1.2);
    }
    window.addEventListener("scroll", function () { if (!tick) { tick = true; requestAnimationFrame(on); } }, { passive: true });
    on();
    topBtn.addEventListener("click", function () {
      window.scrollTo({ top: 0, behavior: reduced ? "auto" : "smooth" });
      var brand = document.querySelector(".brand");
      if (brand) brand.focus({ preventScroll: true });
    });
  }

  // ---------- teaser do cinema: três quadros do filme ----------
  function buildReel() {
    var reel = document.getElementById("more-reel");
    if (!reel) return;
    reel.innerHTML = [100, 15, 74].map(function (id) {
      var p = PHOTOS.filter(function (x) { return x.id === id; })[0];
      return p ? '<img src="' + esc(p.thumb) + '" alt="" loading="lazy" decoding="async" width="' + p.w + '" height="' + p.h + '">' : "";
    }).join("");
  }

  // ---------- entrada orquestrada ----------
  function entrance(pols) {
    var count = document.getElementById("hero-count");
    if (count) count.textContent = fmt(PHOTOS.length);
    if (!hasGsap) return;

    var cards = [].map.call(pols, function (p) { return p.querySelector(".pol-card"); });
    var drifts = [].map.call(pols, function (p) { return p.querySelector(".pol-drift"); });
    var tl = gsap.timeline({ defaults: { ease: "expo.out" } });
    tl.from(".hero-title .word", { yPercent: 110, duration: 1.4, stagger: 0.12 }, 0.15)
      .from("[data-hero='kicker']", { opacity: 0, y: 12, rotation: -8, duration: 1.1 }, 0.05)
      .from(cards, {
        opacity: 0, scale: 0.35, y: -140, rotation: function (i) { return i % 2 ? 24 : -24; },
        duration: 1.6, stagger: { each: 0.09, from: "random" }, ease: "elastic.out(0.9, 0.62)"
      }, 0.35)
      .from("[data-hero='lede'], [data-hero='stats'], [data-hero='actions']", { opacity: 0, y: 16, duration: 1, stagger: 0.1 }, 0.7)
      .add(function () { if (window.Sky) window.Sky.pulse(0.7); }, 0.4);

    if (count) {
      var o = { v: 0 };
      tl.to(o, { v: PHOTOS.length, duration: 1.6, ease: "power3.out", onUpdate: function () { count.textContent = fmt(Math.round(o.v)); } }, 0.8);
    }

    // as fotos balançam devagar com o vento do redemoinho
    drifts.forEach(function (d, i) {
      gsap.to(d, {
        y: gsap.utils.random(-14, 14), x: gsap.utils.random(-8, 8), rotation: gsap.utils.random(-3, 3),
        duration: gsap.utils.random(4.5, 7.5), ease: "sine.inOut", yoyo: true, repeat: -1, delay: 1.6 + i * 0.2
      });
    });

    // ao rolar, sobem em velocidades diferentes, como se o céu ficasse para trás
    if (window.ScrollTrigger) {
      gsap.registerPlugin(ScrollTrigger);
      [].forEach.call(pols, function (p, i) {
        gsap.to(p, {
          yPercent: -(60 + (i % 3) * 55), ease: "none",
          scrollTrigger: { trigger: ".hero", start: "top top", end: "bottom top", scrub: 0.6 }
        });
      });
      gsap.to(".hero-copy", {
        y: -60, opacity: 0.2, ease: "none",
        scrollTrigger: { trigger: ".hero", start: "top top", end: "bottom top", scrub: 0.6 }
      });
    }
  }

  // ---------- início ----------
  function init() {
    if (!gal) return;
    var pols = buildHero();
    buildSalas();
    buildReel();
    setQuery(state.q);
    markView();
    render();
    chrome();
    entrance(pols);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
