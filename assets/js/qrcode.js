/* qrcode.js · QR do álbum, colagem das preferidas, baixar e compartilhar */
(function () {
  "use strict";

  var URL_ALBUM = "https://dedeins2.github.io/fotosdede/";
  var INK = "#081634", PAPER = "#efe3c2";
  var box = document.getElementById("qrcode");
  var toastEl = document.getElementById("toast");

  // QR em alta resolução; o CSS ajusta o tamanho na tela
  if (window.QRCode && box) {
    new QRCode(box, {
      text: URL_ALBUM,
      width: 560,
      height: 560,
      colorDark: INK,
      colorLight: PAPER,
      correctLevel: QRCode.CorrectLevel.H
    });
    var img = box.querySelector("img");
    if (img) img.alt = "";
  }

  // colagem: algumas das preferidas presas atrás do quadro
  var collage = document.getElementById("collage");
  var picks = [2, 9, 29, 83, 21];
  var photos = (window.PHOTOS || []).filter(function (p) { return picks.indexOf(p.id) !== -1; });
  photos.sort(function (a, b) { return picks.indexOf(a.id) - picks.indexOf(b.id); });
  photos.forEach(function (p, i) {
    var f = document.createElement("div");
    f.className = "snap snap--" + (i + 1);
    var im = document.createElement("img");
    im.src = p.thumb;
    im.alt = "";
    im.width = p.w; im.height = p.h;
    im.loading = "lazy";
    im.decoding = "async";
    f.appendChild(im);
    collage.appendChild(f);
  });

  var tt;
  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add("is-on");
    clearTimeout(tt);
    tt = setTimeout(function () { toastEl.classList.remove("is-on"); }, 3200);
  }

  // baixar: um cartão de papel com o QR e o nome do álbum
  function qrSource() { return box.querySelector("canvas") || box.querySelector("img"); }
  function download() {
    var src = qrSource();
    if (!src) { toast("O QR code ainda está carregando. Tente de novo em instantes."); return; }
    var go = function () {
      var W = 900, H = 1100, c = document.createElement("canvas");
      c.width = W; c.height = H;
      var x = c.getContext("2d");
      x.fillStyle = PAPER; x.fillRect(0, 0, W, H);
      x.strokeStyle = "rgba(42,31,20,.28)"; x.lineWidth = 2; x.setLineDash([10, 8]);
      x.strokeRect(36, 36, W - 72, H - 72);
      x.setLineDash([]);
      x.imageSmoothingEnabled = false;
      x.drawImage(src, 150, 150, 600, 600);
      x.fillStyle = INK;
      x.textAlign = "center";
      x.font = "italic 600 62px Fraunces, Georgia, serif";
      x.fillText("Álbum dos Neneins", W / 2, 860);
      x.font = "500 44px Caveat, cursive";
      x.fillStyle = "#8a5a10";
      x.fillText("Felipe & Vittorya", W / 2, 925);
      x.font = "400 26px Fraunces, Georgia, serif";
      x.fillStyle = "rgba(42,31,20,.7)";
      x.fillText("dedeins2.github.io/fotosdede", W / 2, 990);
      var done = function (blob) {
        var a = document.createElement("a");
        a.download = "qrcode-album-dos-neneins.png";
        a.href = blob ? URL.createObjectURL(blob) : c.toDataURL("image/png");
        document.body.appendChild(a); a.click(); a.remove();
        if (blob) setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
        toast("QR code baixado.");
      };
      if (c.toBlob) c.toBlob(done, "image/png"); else done(null);
    };
    if (document.fonts && document.fonts.load) {
      Promise.all([document.fonts.load("italic 600 62px Fraunces"), document.fonts.load("500 44px Caveat")]).then(go, go);
    } else go();
  }

  function share() {
    var data = { title: "Álbum dos Neneins", text: "O álbum de memórias de Felipe e Vittorya", url: URL_ALBUM };
    if (navigator.share) {
      navigator.share(data).catch(function (err) { if (err && err.name !== "AbortError") copy(); });
    } else copy();
  }
  function copy() {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(URL_ALBUM).then(function () { toast("Link do álbum copiado."); }, fallback);
    } else fallback();
  }
  function fallback() {
    var t = document.createElement("textarea");
    t.value = URL_ALBUM; t.setAttribute("readonly", ""); t.style.position = "fixed"; t.style.opacity = "0";
    document.body.appendChild(t); t.select();
    var ok = false;
    try { ok = document.execCommand("copy"); } catch (e) {}
    t.remove();
    toast(ok ? "Link do álbum copiado." : "Copie o link: dedeins2.github.io/fotosdede");
  }

  document.getElementById("download").addEventListener("click", download);
  document.getElementById("share").addEventListener("click", share);
})();
