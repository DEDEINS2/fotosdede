/* exposicao.js · "Exposição Neneins": pendura as fotos nas salas e faz as paredes andarem.
   Desktop (ponteiro fino, movimento permitido): cada sala fica presa e a parede corre na horizontal com a rolagem.
   Toque: fileira horizontal nativa com scroll-snap. Movimento reduzido: tudo empilhado, sem prender nada. */
(function () {
  "use strict";

  var PHOTOS = window.PHOTOS || [];
  var ALBUMS = window.ALBUMS || {};

  // visualizador: usa o real; se ainda não existir, abre a foto no álbum pelo deep link
  if (!window.Viewer || typeof window.Viewer.open !== "function") {
    window.Viewer = {
      open: function (list, i) { var p = list[i]; if (p) location.href = "index.html#foto-" + p.id; },
      close: function () {}
    };
  }

  /* ---------- curadoria ----------
     ordem das salas: a visita à exposição abre a mostra; depois a história em ordem de vida:
     onde se conheceram, o cotidiano que veio depois, a cidade, a música, a primeira serra e a viagem mais recente. */
  var SALAS = [
    { album: "vangogh", molduras: ["gilt"],
      obras: [37, 63, 64, 62, 65, 67, 61, 68, 69, 70, 71] },
    { album: "escola", molduras: ["wood-mat"],
      obras: [1, 10, 3, 59, 4, 8] },
    { album: "nos", molduras: ["black-mat", "wood", "float", "black-mat", "oak-mat", "wood"],
      obras: [40, 9, 11, 20, 23, 29, 39, 12, 22, 21, 80, 2] },
    { album: "saopaulo", molduras: ["black", "black-mat"],
      obras: [25, 24, 26, 27, 35] },
    { album: "hungria", molduras: ["black-mat", "float", "black"],
      obras: [76, 77, 38, 74, 73, 75, 78, 72, 79] },
    { album: "campos", molduras: ["wood", "wood-mat"],
      obras: [50, 17, 15, 16, 51, 14, 53, 52] },
    { album: "monteverde", molduras: ["oak-mat", "oak", "black-mat"],
      obras: [100, 106, 95, 66, 85, 111, 94, 87, 104, 99, 113, 91] }
  ];

  // fotos que mostram só a pintura (conferidas uma a uma: a 61 são livros, a 62 é uma selfie)
  var PINTURAS = [63, 64, 65, 67, 68, 69, 70];
  function ehPintura(p) { return PINTURAS.indexOf(p.id) >= 0; }

  var MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
  function dataLonga(iso) {
    if (!iso) return "";
    var a = iso.split("-");
    return parseInt(a[2], 10) + " de " + MESES[parseInt(a[1], 10) - 1] + " de " + a[0];
  }

  // alturas (em vh) e desníveis para a parede não parecer uma grade
  var ALT_RETRATO = [52, 44, 56, 48, 54, 42];
  var ALT_PAISAGEM = [38, 44, 34];
  var DESNIVEL = [0, -4, 3, -2, 5, -5, 2];
  // espessura total (moldura + passe-partout) em px, para a luz mirar no centro do quadro
  var PAD = { "gilt": 30, "wood": 16, "wood-mat": 40, "black": 9, "black-mat": 35, "oak": 14, "oak-mat": 38, "float": 0 };

  function el(tag, cls, txt) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (txt != null) e.textContent = txt;
    return e;
  }

  var porId = {};
  PHOTOS.forEach(function (p) { porId[p.id] = p; });

  var reduzido = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function pendurar(sala, cfg, idxSala, proxima) {
    var lista = PHOTOS.filter(function (p) { return p.album === cfg.album; });
    var parede = sala.querySelector("[data-parede]");
    var total = lista.length;
    var obras = cfg.obras.map(function (id) { return porId[id]; }).filter(Boolean);
    var nome = ALBUMS[cfg.album] || "";

    sala.querySelector(".sala-rotulo-nome").textContent = "Sala " + (idxSala + 1) + ", " + nome;
    var conta = sala.querySelector("[data-conta]");
    if (conta) conta.textContent = obras.length === total
      ? total + " fotografias, todas na parede"
      : obras.length + " das " + total + " fotografias da sala estão na parede";

    var frag = document.createDocumentFragment();
    var nr = 0, nl = 0;
    obras.forEach(function (p, i) {
      var paisagem = p.w > p.h;
      var h = paisagem ? ALT_PAISAGEM[nl++ % ALT_PAISAGEM.length] : ALT_RETRATO[nr++ % ALT_RETRATO.length];
      h = Math.round(h * (cfg.escala || 1));
      var tipo = cfg.molduras[i % cfg.molduras.length];

      var fig = el("figure", "obra obra--" + tipo.split("-")[0] + (paisagem ? " obra--paisagem" : ""));
      fig.style.setProperty("--pad", PAD[tipo] || 0);
      fig.style.setProperty("--h", h);
      fig.style.setProperty("--dy", DESNIVEL[i % DESNIVEL.length]);
      fig.style.setProperty("--ar", (p.w / p.h).toFixed(4));

      var luz = el("span", "obra-luz"); luz.setAttribute("aria-hidden", "true");
      fig.appendChild(luz);

      var btn = el("button", "moldura moldura--" + tipo.split("-")[0] + (tipo.indexOf("-mat") > 0 ? " moldura--mat" : ""));
      btn.type = "button";
      btn.setAttribute("data-i", String(lista.indexOf(p)));
      btn.setAttribute("data-photo-id", String(p.id));
      btn.setAttribute("aria-label", "Ampliar a foto: " + p.title.trim());
      var tela = el("span", "tela");
      var img = new Image();
      img.src = p.thumb;
      img.width = p.w; img.height = p.h;
      img.alt = (p.description || p.title).trim();
      img.loading = "lazy";
      img.decoding = "async";
      tela.appendChild(img);
      btn.appendChild(tela);
      fig.appendChild(btn);

      // a plaquinha do museu
      var cap = el("figcaption", "placa");
      var t = p.title.trim(), d = (p.description || "").trim();
      cap.appendChild(el("p", "placa-titulo", t));
      if (d && d !== t) cap.appendChild(el("p", "placa-desc", d));
      var meta = el("p", "placa-meta");
      meta.appendChild(el("span", null, nome));
      meta.appendChild(el("span", null, ehPintura(p) ? "fotografia de uma pintura de Vincent van Gogh" : "fotografia"));
      if (p.date) meta.appendChild(el("span", null, dataLonga(p.date)));
      cap.appendChild(meta);
      cap.appendChild(el("p", "placa-acervo", "acervo nº " + p.id));
      fig.appendChild(cap);

      frag.appendChild(fig);
    });

    // fim da parede: ver a sala inteira + próxima sala
    var fim = el("div", "sala-fim");
    if (obras.length < total) {
      fim.appendChild(el("p", "sala-fim-texto", "Esta parede mostra " + obras.length + " de " + total + ". As outras estão guardadas no álbum."));
      var ver = el("a", "btn", "Ver as " + total + " fotos da sala");
      ver.href = "index.html?sala=" + cfg.album;
      fim.appendChild(ver);
    } else {
      fim.appendChild(el("p", "sala-fim-texto", "Fim da sala " + (idxSala + 1) + "."));
      var ver2 = el("a", "btn btn--ghost", "Ver esta sala no álbum");
      ver2.href = "index.html?sala=" + cfg.album;
      fim.appendChild(ver2);
    }
    if (proxima) {
      var prox = el("a", "sala-proxima");
      prox.href = "#sala-" + proxima.album;
      prox.appendChild(el("span", "sala-proxima-rot", "próxima sala"));
      prox.appendChild(el("span", "sala-proxima-nome", ALBUMS[proxima.album]));
      fim.appendChild(prox);
    } else {
      var sai = el("a", "sala-proxima");
      sai.href = "#saida-titulo";
      sai.appendChild(el("span", "sala-proxima-rot", "por aqui"));
      sai.appendChild(el("span", "sala-proxima-nome", "Saída"));
      fim.appendChild(sai);
    }
    frag.appendChild(fim);
    parede.appendChild(frag);

    parede.addEventListener("click", function (e) {
      var b = e.target.closest(".moldura");
      if (!b) return;
      window.Viewer.open(lista, parseInt(b.getAttribute("data-i"), 10), { origem: b.querySelector("img") });
    });
  }

  // portas da planta
  function planta() {
    var ol = document.querySelector("[data-portas]");
    if (!ol) return;
    SALAS.forEach(function (cfg, i) {
      var n = PHOTOS.filter(function (p) { return p.album === cfg.album; }).length;
      var li = el("li");
      var a = el("a", "porta");
      a.href = "#sala-" + cfg.album;
      a.appendChild(el("span", "porta-num", "Sala " + (i + 1)));
      a.appendChild(el("span", "porta-nome", ALBUMS[cfg.album]));
      a.appendChild(el("span", "porta-conta", n + (n === 1 ? " foto" : " fotos")));
      li.appendChild(a);
      ol.appendChild(li);
    });
  }

  function montar() {
    var acervo = document.querySelector("[data-acervo]");
    if (acervo) acervo.textContent = PHOTOS.length;
    planta();
    // o quadro do cartaz também abre (é a foto 36, da sala Van Gogh)
    var cartaz = document.querySelector("[data-cartaz]");
    if (cartaz) cartaz.addEventListener("click", function () {
      var vg = PHOTOS.filter(function (p) { return p.album === "vangogh"; });
      var i = vg.findIndex(function (p) { return p.id === 36; });
      window.Viewer.open(vg, Math.max(0, i), { origem: cartaz.querySelector("img") });
    });
    SALAS.forEach(function (cfg, i) {
      var sala = document.getElementById("sala-" + cfg.album);
      if (sala) pendurar(sala, cfg, i, SALAS[i + 1]);
    });
  }

  /* ---------- luzes que acendem conforme você passa (toque) ---------- */
  var nativasOk = false;
  function luzesNativas() {
    if (nativasOk) return; nativasOk = true;
    if (!("IntersectionObserver" in window)) { document.querySelectorAll(".obra").forEach(function (o) { o.classList.add("is-lit"); }); return; }
    document.querySelectorAll(".sala-parede").forEach(function (parede) {
      var io = new IntersectionObserver(function (es) {
        es.forEach(function (e) { e.target.classList.toggle("is-lit", e.isIntersecting); });
      }, { root: parede, threshold: 0.55 });
      parede.querySelectorAll(".obra").forEach(function (o) { io.observe(o); });
      var barra = parede.parentNode.querySelector(".sala-progresso i");
      var tick = false;
      parede.addEventListener("scroll", function () {
        if (tick) return; tick = true;
        requestAnimationFrame(function () {
          tick = false;
          var max = parede.scrollWidth - parede.clientWidth;
          barra.style.transform = "scaleX(" + (max > 0 ? parede.scrollLeft / max : 0) + ")";
        });
      }, { passive: true });
    });
  }

  /* ---------- paredes que andam (desktop) ---------- */
  function paredesPresas() {
    var gsap = window.gsap, ST = window.ScrollTrigger;
    if (!gsap || !ST) return false;
    gsap.registerPlugin(ST);
    var mm = gsap.matchMedia();
    mm.add("(min-width: 900px) and (hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)", function () {
      var root = document.documentElement;
      root.classList.add("expo-pin");
      var gatilhos = [];
      document.querySelectorAll(".sala").forEach(function (sala) {
        var parede = sala.querySelector(".sala-parede");
        var intro = sala.querySelector(".sala-intro");
        parede.insertBefore(intro, parede.firstChild); // o texto de parede entra na parede
        var barra = sala.querySelector(".sala-progresso i");
        var dist = function () { return Math.max(0, parede.scrollWidth - window.innerWidth); };
        var tw = gsap.to(parede, {
          x: function () { return -dist(); },
          ease: "none",
          scrollTrigger: {
            trigger: sala,
            start: "top top",
            end: function () { return "+=" + dist(); },
            pin: true,
            scrub: 0.6,
            anticipatePin: 1,
            invalidateOnRefresh: true,
            onUpdate: function (s) { barra.style.transform = "scaleX(" + s.progress.toFixed(4) + ")"; },
            onToggle: function (s) { sala.classList.toggle("is-ativa", s.isActive); }
          }
        });
        gatilhos.push(tw.scrollTrigger);
        // a parede inteira entra de uma vez na tela: busca as miniaturas da sala um pouco antes de chegar nela
        ST.create({ trigger: sala, start: "top 300%", once: true, onEnter: function () {
          sala.querySelectorAll("img[loading=lazy]").forEach(function (im) { im.loading = "eager"; });
        } });
        sala.querySelectorAll(".obra").forEach(function (o) {
          ST.create({ trigger: o, containerAnimation: tw, start: "left 82%", end: "right 18%", toggleClass: { targets: o, className: "is-lit" } });
        });
        // teclado: ao focar uma obra fora da tela, rola a página até ela ficar no meio
        parede.addEventListener("focusin", function (e) {
          var alvo = e.target.closest(".obra, .sala-fim, .sala-intro");
          var st = tw.scrollTrigger;
          if (!alvo || !st) return;
          var meio = alvo.offsetLeft + alvo.offsetWidth / 2 - window.innerWidth / 2;
          var y = st.start + Math.max(0, Math.min(dist(), meio));
          if (Math.abs(window.scrollY - y) > 4) window.scrollTo({ top: y, behavior: "auto" });
          parede.scrollLeft = 0;
        });
      });
      // visualizador: ao trocar de foto, a parede presa anda por baixo até a obra correspondente,
      // para que ao fechar a foto voe de volta ao quadro certo (sem scrollIntoView brigando com o pin)
      var aoTrocar = function (e) {
        var p = e.detail && e.detail.photo;
        if (!p) return;
        var b = document.querySelector('.sala-parede [data-photo-id="' + p.id + '"]');
        if (!b) return;
        var obra = b.closest(".obra"), sala = b.closest(".sala");
        var st = gatilhos.filter(function (g) { return g.trigger === sala; })[0];
        if (!st || !obra) return;
        var parede = sala.querySelector(".sala-parede");
        var dist = Math.max(0, parede.scrollWidth - window.innerWidth);
        var meio = obra.offsetLeft + b.offsetWidth / 2 - window.innerWidth / 2;
        var y = Math.round(st.start + Math.max(0, Math.min(dist, meio)));
        if (Math.abs(window.scrollY - y) < 2) return;
        window.scrollTo(0, y);
        ST.update();
        var t = st.getTween && st.getTween();
        if (t) t.progress(1);
        obra.classList.add("is-lit");
      };
      var aoFechar = function () {
        document.querySelectorAll(".sala-pin").forEach(function (pin) { pin.scrollLeft = 0; pin.scrollTop = 0; });
      };
      document.addEventListener("viewer:change", aoTrocar);
      document.addEventListener("viewer:close", aoFechar);
      var refrescar = function () { ST.refresh(); };
      if (document.fonts && document.fonts.ready) document.fonts.ready.then(refrescar);
      window.addEventListener("load", refrescar, { once: true });
      return function () {
        document.removeEventListener("viewer:change", aoTrocar);
        document.removeEventListener("viewer:close", aoFechar);
        root.classList.remove("expo-pin");
        document.querySelectorAll(".sala").forEach(function (sala) {
          var intro = sala.querySelector(".sala-intro");
          sala.querySelector(".sala-pin").insertBefore(intro, sala.querySelector(".sala-parede"));
          sala.querySelectorAll(".obra").forEach(function (o) { o.classList.remove("is-lit"); });
        });
      };
    });
    mm.add("not all and (min-width: 900px) and (hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)", function () {
      luzesNativas();
    });
    return true;
  }

  // âncoras para salas presas: o navegador acerta sozinho, mas a rolagem suave pode brigar com o pin
  function ancoras() {
    document.addEventListener("click", function (e) {
      var a = e.target.closest('a[href^="#sala-"], a[href="#saida-titulo"]');
      if (!a) return;
      var alvo = document.querySelector(a.getAttribute("href"));
      if (!alvo) return;
      e.preventDefault();
      var st = window.ScrollTrigger && window.ScrollTrigger.getAll().filter(function (s) { return s.trigger === alvo; })[0];
      var y = st ? st.start : alvo.getBoundingClientRect().top + window.scrollY - (alvo.classList.contains("sala") ? 0 : 96);
      window.scrollTo({ top: y, behavior: reduzido ? "auto" : "smooth" });
      history.replaceState(null, "", a.getAttribute("href"));
    });
  }

  function init() {
    montar();
    ancoras();
    if (!paredesPresas()) luzesNativas();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
