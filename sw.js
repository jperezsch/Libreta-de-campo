// Service Worker de Libreta de Campo (WikiTaxa)
// Estrategia: network-first, con caché como respaldo si no hay conexión.
// Así los cambios nuevos se ven de inmediato en cuanto hay internet.
// v2.107: con señal muy débil la red puede quedar colgada; si hay copia guardada y la red no responde en 3 s, se abre la copia
// (la descarga sigue en segundo plano y deja la caché al día para la próxima vez). Sin copia guardada se espera a la red.
// Mapa opcional: los paquetes .pmtiles y las descargas con cache "no-store" (catálogo, mapas) NO pasan por aquí.
// Las cachés se comparten entre todas las apps del dominio, por eso solo se borran las propias (prefijo "libreta-campo-").
var CACHE_NAME = "libreta-campo-v77";
var ESPERA_RED_MS = 3000;
var ARCHIVOS = [
  "./",
  "./index.html",
  "./manifest.json",
  "./icon-192.png",
  "./icon-512.png"
];

self.addEventListener("install", function(evt){
  evt.waitUntil(
    caches.open(CACHE_NAME).then(function(cache){ return cache.addAll(ARCHIVOS); })
  );
  self.skipWaiting();
});

self.addEventListener("activate", function(evt){
  evt.waitUntil(
    caches.keys().then(function(keys){
      return Promise.all(keys.filter(function(k){ return k.indexOf("libreta-campo-") === 0 && k !== CACHE_NAME; }).map(function(k){ return caches.delete(k); }));
    }).then(function(){ return self.clients.claim(); })
  );
});

self.addEventListener("fetch", function(evt){
  if(evt.request.method !== "GET") return;
  if(evt.request.cache === "no-store") return;
  if(/\.pmtiles(\?|$)/.test(evt.request.url)) return;
  if(/^https:\/\/services\.arcgisonline\.com\//.test(evt.request.url)) return;   // v2.72: teselas satelitales, no se guardan en la caché de la app
  if(/^https:\/\/nominatim\.openstreetmap\.org\//.test(evt.request.url)) return;   // v2.79: búsqueda de lugares en el mapa, no se guarda
  if(/^https:\/\/tiles\.openfreemap\.org\//.test(evt.request.url)) return;   // v2.93: calles y lugares en línea, no se guardan en la caché de la app
  var req = evt.request;
  function desdeRed(){
    return fetch(req).then(function(resp){
      if(resp && resp.status === 200){
        var respClone = resp.clone();
        caches.open(CACHE_NAME).then(function(cache){ cache.put(req, respClone); });
      }
      return resp;
    });
  }
  function sinRed(){
    return caches.match(req).then(function(cached){
      if(cached) return cached;
      // v2.56: solo las navegaciones caen a index.html; un script o estilo que falta no debe recibir una página HTML
      if(req.mode === "navigate") return caches.match("./index.html");
      return new Response("", {status: 504, statusText: "Sin conexión y sin copia guardada"});
    });
  }
  var red = desdeRed();
  evt.waitUntil(red.catch(function(){}));   // deja terminar la descarga y la actualización de la caché aunque ya se haya respondido con la copia
  evt.respondWith(
    caches.match(req).then(function(cached){
      if(!cached) return red.catch(sinRed);
      return new Promise(function(resolve){
        var resuelto = false;
        function una(r){ if(!resuelto){ resuelto = true; clearTimeout(t); resolve(r); } }
        var t = setTimeout(function(){ una(cached); }, ESPERA_RED_MS);
        red.then(una, function(){ una(cached); });
      });
    })
  );
});
// v2.113
