// Service worker: abre offline e recebe os avisos. Trocar VERSAO a cada publicação.
const VERSAO = 'radar-de-leiloes-1.1.1';
const ARQUIVOS = ['./', 'index.html', 'estilo.css', 'manifest.webmanifest', 'icones/icone.svg', 'js/app.js', 'js/util.js', 'js/analise.js', 'js/analise-ia.js', 'js/ia.js',
  'js/regiao.js', 'js/filtros.js', 'js/caixa.js', 'js/github.js', 'js/avisos.js', 'js/conta.js', 'js/conta-dados.js', 'js/comum/busca.js', 'js/comum/ia.js', 'js/comum/prova.js', 'js/vendor/selar.js', 'js/vendor/firebase.js', 'data/municipios.json'];

self.addEventListener('install', (e) => { e.waitUntil(caches.open(VERSAO).then((c) => c.addAll(ARQUIVOS)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSAO).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  // No Firebase os dados vêm do GitHub Pages (outro endereço): também guardados para abrir sem internet.
  const dadosPages = url.origin === 'https://newtonsanches.github.io' && url.pathname.startsWith('/radar-de-leiloes/data/');
  if (url.origin !== location.origin && !dadosPages) return;
  if (url.pathname.startsWith('/__/')) return; // login e configuração do Firebase: sempre pela rede
  // Dados da varredura: rede primeiro (frescos), cache se estiver sem internet.
  if (dadosPages || /\/data\/(?!municipios)/.test(url.pathname)) {
    e.respondWith(fetch(e.request).then((r) => { const c = r.clone(); caches.open(VERSAO).then((k) => k.put(e.request, c)); return r; }).catch(() => caches.match(e.request)));
    return;
  }
  e.respondWith(caches.match(e.request).then((r) => r || fetch(e.request)));
});

self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { titulo: 'Radar de Leilões', corpo: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.titulo || 'Radar de Leilões', { body: d.corpo || '', tag: d.tag, data: { url: d.url || './' }, icon: 'icones/icone.svg', badge: 'icones/icone.svg' }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = e.notification.data?.url || './';
  e.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then((cs) => {
    const aberto = cs.find((c) => c.url.startsWith(self.registration.scope));
    if (aberto) { aberto.focus(); return aberto.navigate(url).catch(() => {}); }
    return clients.openWindow(url);
  }));
});
