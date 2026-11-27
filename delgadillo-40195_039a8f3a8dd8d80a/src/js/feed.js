var shareImageButton = document.querySelector('#share-image-button');
var createPostArea = document.querySelector('#create-post');
var closeCreatePostModalButton = document.querySelector('#close-create-post-modal-btn');
var sharedMomentsArea = document.querySelector('#shared-moments');
var form = document.querySelector('#create-post-form');
var titleInput = document.querySelector('#title');
var locationInput = document.querySelector('#location');
var imageInput = document.querySelector('#image-url');
var postButton = document.querySelector('#post-btn');
var statusArea = document.querySelector('#app-status');

var url = 'https://delgadillo-40195-default-rtdb.firebaseio.com/post.json';
var imageUrl = '/src/images/main-image.jpg';
var currentPosts = [];
var isSyncingPendingPosts = false;
var networkLoadCompleted = false;

function showStatus(message, isError) {
  statusArea.textContent = message;
  statusArea.classList.toggle('error', Boolean(isError));
}

function openCreatePostModal() {
  createPostArea.style.transform = 'translateY(0)';
}

function closeCreatePostModal() {
  createPostArea.style.transform = 'translateY(100vh)';
}

shareImageButton.addEventListener('click', openCreatePostModal);
closeCreatePostModalButton.addEventListener('click', closeCreatePostModal);

function imageSource(value) {
  if (!value) {
    return imageUrl;
  }

  try {
    var parsed = new URL(value, window.location.origin);
    if (parsed.href.indexOf('uteqgram-gael') !== -1) {
      return imageUrl;
    }
    if (parsed.protocol === 'https:' ||
        (parsed.protocol === 'http:' && parsed.origin === window.location.origin)) {
      return parsed.origin === window.location.origin
        ? parsed.pathname + parsed.search + parsed.hash
        : parsed.href;
    }
  } catch (error) {
    return imageUrl;
  }

  return imageUrl;
}

function createCard(data) {
  var cardWrapper = document.createElement('div');
  cardWrapper.className = 'shared-moment-card mdl-card mdl-shadow--2dp';

  var cardTitle = document.createElement('div');
  cardTitle.className = 'mdl-card__title';

  var image = document.createElement('img');
  image.className = 'post-image';
  image.src = imageSource(data.image);
  image.alt = data.title || 'Imagen de la publicación';
  image.addEventListener('error', function() {
    image.src = imageUrl;
  });
  cardTitle.appendChild(image);

  var cardTitleTextElement = document.createElement('h2');
  cardTitleTextElement.className = 'mdl-card__title-text';
  cardTitleTextElement.textContent = data.title || 'Sin título';
  cardTitle.appendChild(cardTitleTextElement);
  cardWrapper.appendChild(cardTitle);

  var cardSupportingText = document.createElement('div');
  cardSupportingText.className = 'mdl-card__supporting-text';
  cardSupportingText.textContent = data.location || '';
  cardWrapper.appendChild(cardSupportingText);

  sharedMomentsArea.appendChild(cardWrapper);
}

function updateUI(data) {
  sharedMomentsArea.textContent = '';
  currentPosts = Array.isArray(data) ? data.slice() : [];
  currentPosts.forEach(createCard);
}

function firebasePosts(data) {
  if (!data || typeof data !== 'object') {
    return [];
  }

  return Object.keys(data).map(function(key) {
    var post = data[key];
    return {
      id: post.id || key,
      title: post.title || '',
      location: post.location || '',
      image: imageSource(post.image)
    };
  });
}

function savePostsToCache(posts) {
  return clearAllData('posts').then(function() {
    return Promise.all(posts.map(function(post) {
      return writeData('posts', post);
    }));
  });
}

function loadPosts() {
  if ('indexedDB' in window) {
    readAllData('posts')
      .then(function(posts) {
        if (posts.length && !networkLoadCompleted) {
          updateUI(posts);
          showStatus('Mostrando publicaciones guardadas en este dispositivo.');
        }
      })
      .catch(function(error) {
        console.error('No se pudieron leer las publicaciones guardadas:', error);
      });
  }

  fetch(url)
    .then(function(response) {
      if (!response.ok) {
        throw new Error('Firebase respondió con HTTP ' + response.status);
      }
      return response.json();
    })
    .then(function(data) {
      var posts = firebasePosts(data);
      networkLoadCompleted = true;
      updateUI(posts);
      return savePostsToCache(posts);
    })
    .then(function() {
      showStatus(currentPosts.length
        ? 'Publicaciones actualizadas desde Firebase.'
        : 'Aún no hay publicaciones. ¡Comparte la primera!');
    })
    .catch(function(error) {
      console.error('No se pudieron obtener publicaciones de Firebase:', error);
      if (!currentPosts.length) {
        showStatus('No se pudo conectar a Firebase. Se mostrarán publicaciones guardadas si existen.', true);
      }
    });
}

function createPostId() {
  return Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
}

function postUrl(postId) {
  return url.replace('/post.json', '/post/' + encodeURIComponent(postId) + '.json');
}

function addToCurrentPosts(post) {
  currentPosts.unshift(post);
  updateUI(currentPosts);
}

function queuePostForSync(post) {
  return Promise.all([
    writeData('posts', post),
    writeData('sync-posts', post)
  ]).then(function() {
    addToCurrentPosts(post);
    closeCreatePostModal();
    showStatus('Sin conexión: la publicación quedó guardada en este dispositivo y se enviará al volver a conectarte.');

    if ('serviceWorker' in navigator && 'SyncManager' in window) {
      navigator.serviceWorker.ready
        .then(function(registration) {
          return registration.sync.register('sync-new-posts');
        })
        .catch(function(error) {
          console.warn('La sincronización automática no está disponible; se intentará al volver a abrir la app:', error);
        });
    }
  });
}

function sendPost(post) {
  return fetch(postUrl(post.id), {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      'Accept': 'application/json'
    },
    body: JSON.stringify(post)
  }).then(function(response) {
    if (!response.ok) {
      throw new Error('Firebase rechazó la publicación (HTTP ' + response.status + '). Revisa las reglas de Realtime Database.');
    }
    return response.json();
  });
}

function flushPendingPosts() {
  if (isSyncingPendingPosts || !navigator.onLine || !('indexedDB' in window)) {
    return Promise.resolve();
  }

  isSyncingPendingPosts = true;
  return readAllData('sync-posts')
    .then(function(posts) {
      return posts.reduce(function(chain, post) {
        return chain.then(function() {
          return sendPost(post).then(function() {
            return Promise.all([
              deleteItemFromData('sync-posts', post.id),
              writeData('posts', post)
            ]);
          });
        });
      }, Promise.resolve());
    })
    .then(function() {
      if (currentPosts.length) {
        showStatus('Publicaciones pendientes sincronizadas con Firebase.');
      }
    })
    .catch(function(error) {
      console.error('No se pudieron sincronizar publicaciones pendientes:', error);
      showStatus(error.message, true);
    })
    .then(function() {
      isSyncingPendingPosts = false;
    });
}

form.addEventListener('submit', function(event) {
  event.preventDefault();

  var title = titleInput.value.trim();
  var location = locationInput.value.trim();
  var requestedImage = imageInput.value.trim();

  if (!title || !location) {
    showStatus('Escribe un título y una ubicación antes de publicar.', true);
    return;
  }

  if (requestedImage && imageSource(requestedImage) === imageUrl) {
    showStatus('La imagen debe ser una URL HTTPS válida o una ruta local del sitio.', true);
    return;
  }

  var post = {
    id: createPostId(),
    title: title,
    location: location,
    image: imageSource(requestedImage)
  };

  postButton.disabled = true;
  showStatus('Publicando...');

  if (!navigator.onLine) {
    queuePostForSync(post)
      .catch(function(error) {
        console.error('No se pudo guardar la publicación sin conexión:', error);
        showStatus('No se pudo guardar la publicación en este dispositivo.', true);
      })
      .then(function() {
        postButton.disabled = false;
        form.reset();
      });
    return;
  }

  sendPost(post)
    .then(function() {
      addToCurrentPosts(post);
      closeCreatePostModal();
      form.reset();
      return writeData('posts', post)
        .then(function() {
          showStatus('¡Publicación guardada en Firebase!');
        })
        .catch(function(error) {
          console.error('La publicación se guardó en Firebase, pero no en la caché local:', error);
          showStatus('¡Publicación guardada en Firebase! No se pudo actualizar la caché local.', true);
        });
    })
    .catch(function(error) {
      console.error('No se pudo publicar:', error);
      if (!navigator.onLine || error instanceof TypeError) {
        return queuePostForSync(post);
      }
      showStatus(error.message, true);
    })
    .then(function() {
      postButton.disabled = false;
    });
});

window.addEventListener('online', flushPendingPosts);
loadPosts();
flushPendingPosts();
