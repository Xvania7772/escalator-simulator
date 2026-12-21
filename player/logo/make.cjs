// Рисует логотип: disc.webp (пластинка без наклейки — для заставки) и значки docs/icon-*.png.
// Запуск: cd player && NODE_PATH=$(npm root -g) node logo/make.cjs && node build.mjs
const { chromium } = require('playwright'), fs = require('fs'), path = require('path');
const D = __dirname, OUT = path.join(D, '../../docs');
(async () => {
  const b = await chromium.launch(), disc = fs.readFileSync(D + '/disc.html', 'utf8'), label = fs.readFileSync(D + '/label.svg', 'utf8');
  const p = await b.newPage({ viewport: { width: 512, height: 512 } });
  const N = 384; // 128 точек × 3
  await p.setContent('<style>:root{--s:' + N + 'px}</style>' + disc); const png = await p.screenshot({ omitBackground: true, clip: { x: 0, y: 0, width: N, height: N } });
  const webp = await p.evaluate(async (u) => { const i = new Image(); i.src = u; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; c.getContext('2d').drawImage(i, 0, 0); return c.toDataURL('image/webp', 0.86); }, 'data:image/png;base64,' + png.toString('base64'));
  fs.writeFileSync(D + '/disc.webp', Buffer.from(webp.split(',')[1], 'base64'));
  for (const n of [180, 192, 512]) {
    await p.setViewportSize({ width: n, height: n });
    await p.setContent('<style>:root{--s:' + n * 0.78 + 'px}body{background:#000!important}.bg{position:fixed;inset:0;background:radial-gradient(circle at 22% 12%,#ff8a5c 0,transparent 46%),radial-gradient(circle at 88% 92%,#2f6bff 0,transparent 55%),linear-gradient(135deg,#ff4d86,#a342f0 58%,#4a63ff)}.w{position:fixed;left:11%;top:11%;border-radius:50%;box-shadow:0 ' + n * 0.03 + 'px ' + n * 0.075 + 'px rgba(20,0,50,.6)}.lb{position:absolute;left:30%;top:30%;width:40%;height:40%}.lb svg{display:block}</style><div class="bg"></div><div class="w">' + disc + '<div class="lb">' + label + '</div></div>');
    await p.screenshot({ path: OUT + '/icon-' + n + '.png' });
  }
  console.log('disc.webp', fs.statSync(D + '/disc.webp').size, 'байт'); await b.close();
})();
