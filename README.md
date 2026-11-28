# Álbum dos Neneins 📸✨

Álbum de fotos do Felipe e da Vittorya, no estilo *A Noite Estrelada* de Van Gogh.
No ar em **https://dedeins2.github.io/fotosdede/** — irmão do site principal https://dedeins2.github.io/

## Páginas
- **index.html** — o álbum: herói com polaroides no céu, salas por álbum, busca e mosaico das 114 fotos.
  Links diretos: `index.html?sala=vangogh` (salas: escola, nos, saopaulo, vangogh, hungria, campos, monteverde)
  e `index.html#foto-85` (abre uma foto).
- **exposicao.html** — a "Exposição Neneins": um museu com uma parede por sala, molduras, placas e luzes.
- **cinema.html** — sessão de cinema com as fotos e a música "Amor e Fé" (Hungria); o céu dança com a música.
- **qrcode.html** — QR code do álbum para baixar e compartilhar.

## Como adicionar uma foto
1. Coloque a foto em `fotos/fotoN.jpg` (N = próximo número, ex.: `foto115.jpg`).
2. Gere a miniatura (precisa do ffmpeg):
   ```
   ffmpeg -i fotos/foto115.jpg -vf "scale='min(640,iw)':-2" -q:v 78 fotos/mini/foto115.webp
   ```
3. Em `assets/data/fotos.js`, acrescente um item no fim da lista `PHOTOS`:
   ```js
   {"id":115,"title":"...","description":"...","src":"fotos/foto115.jpg","thumb":"fotos/mini/foto115.webp",
    "w":1080,"h":1920,"category":"viagem","favorite":false,"album":"nos","date":null}
   ```
   `w`/`h` = largura e altura reais da foto; `date` no formato `"2026-01-31"` quando souber a data.

## Estrutura
- `assets/css/base.css`, `assets/js/sky.js`, `assets/js/common.js` — base compartilhada com o site principal (céu pintado, cores, menu).
- `assets/js/viewer.js` + `assets/css/viewer.css` — visualizador de fotos em tela cheia.
- `assets/data/fotos.js` — os dados das fotos (títulos e descrições originais).
