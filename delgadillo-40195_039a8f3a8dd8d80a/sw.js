importScripts('/src/js/idb.js');
importScripts('/src/js/utility.js');

var CACHE_STATIC_NAME = 'static-v14';
var CACHE_DYNAMIC_NAME = 'dynamic-v10';
var FIREBASE_POSTS_URL = 'https://delgadillo-40195-default-rtdb.firebaseio.com/post.json';
var STATIC_FILES = [
  '/',
  '/index.html',
  '/help/',
  '/help/index.html',
  '/offline.html',
  '/manifest.json',
  '/src/js/app.js',
  '/src/js/feed.js',
  '/src/js/idb.js',
  '/src/js/utility.js',
  '/src/css/app.css',
  '/src/css/feed.css',
  '/src/css/help.css',
  '/src/images/main-image.jpg',
  '/src/images/icons/icon-192.png',
  '/src/images/icons/icon-512.png',
  '/src/images/icons/icon-192-maskable.png',
  '/src/images/icons/icon-512-maskable.png'
];

self.addEventListener('install', function(event) {
  event.waitUntil(
    caches.open(CACHE_STATIC_NAME)
      .then(function(cache) {
        return cache.addAll(STATIC_FILES);
      })
      .then(function() {
        return self.skipWaiting();
      })
  );
});

self.addEventListener('activate', function(event) {
  event.waitUntil(
    caches.keys()
      .then(function(keys) {
        return Promise.all(keys.map(function(key) {
          if (key !== CACHE_STATIC_NAME && key !== CACHE_DYNAMIC_NAME) {
            return caches.delete(key);
          }
        }));
      })
      .then(function() {
        return self.clients.claim();
      })
  );
});

function saveFirebasePosts(response) {
  return response.clone().json().then(function(data) {
    var posts = [];
    if (data && typeof data === 'object') {
      posts = Object.keys(data).map(function(key) {
        var post = data[key];
        post.id = post.id || key;
        return post;
      });
    }

    return clearAllData('posts').then(function() {
      return Promise.all(posts.map(function(post) {
        return writeData('posts', post);
      }));
    });
  });
}

self.addEventListener('fetch', function(event) {
  if (event.request.method !== 'GET') {
    return;
  }

  if (event.request.url === FIREBASE_POSTS_URL) {
    event.respondWith(
      fetch(event.request).then(function(response) {
        if (response.ok) {
          return saveFirebasePosts(response).catch(function(error) {
            console.error('No se pudieron guardar publicaciones en caché:', error);
          }).then(function() {
            return response;
          });
        }
        return response;
      })
    );
    return;
  }

  event.respondWith(
    caches.match(event.request).then(function(cachedResponse) {
      if (cachedResponse) {
        return cachedResponse;
      }

      return fetch(event.request).then(function(response) {
        if (response.ok && new URL(event.request.url).origin !== self.location.origin) {
          var responseToCache = response.clone();
          return caches.open(CACHE_DYNAMIC_NAME)
            .then(function(cache) {
              return cache.put(event.request, responseToCache);
            })
            .then(function() {
              return response;
            });
        }
        return response;
      }).catch(function() {
        if (event.request.mode === 'navigate') {
          return caches.match('/offline.html');
        }
        return Response.error();
      });
    })
  );
});

self.addEventListener('sync', function(event) {
  if (event.tag !== 'sync-new-posts') {
    return;
  }

  event.waitUntil(
    readAllData('sync-posts').then(function(posts) {
      return posts.reduce(function(chain, post) {
        var postUrl = FIREBASE_POSTS_URL.replace(
          '/post.json',
          '/post/' + encodeURIComponent(post.id) + '.json'
        );

        return chain.then(function() {
          return fetch(postUrl, {
            method: 'PUT',
            headers: {
              'Content-Type': 'application/json',
              'Accept': 'application/json'
            },
            body: JSON.stringify(post)
          }).then(function(response) {
            if (!response.ok) {
              throw new Error('Firebase rechazó la publicación pendiente (HTTP ' + response.status + ').');
            }
            return Promise.all([
              deleteItemFromData('sync-posts', post.id),
              writeData('posts', post)
            ]);
          });
        });
      }, Promise.resolve());
    })
  );
});

self.addEventListener('notificationclick', function(event) {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function(clients) {
      for (var i = 0; i < clients.length; i++) {
        if (clients[i].url.indexOf(self.location.origin) === 0) {
          return clients[i].focus();
        }
      }
      return self.clients.openWindow('/');
    })
  );
});
