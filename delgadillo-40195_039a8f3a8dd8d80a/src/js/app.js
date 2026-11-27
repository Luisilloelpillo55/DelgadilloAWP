var statusArea = document.querySelector('#app-status');

function showAppStatus(message, isError) {
    if (!statusArea) {
        return;
    }

    statusArea.textContent = message;
    statusArea.classList.toggle('error', Boolean(isError));
}

if ('serviceWorker' in navigator) {
    navigator.serviceWorker
        .register('/sw.js', { updateViaCache: 'none' })
        .then(function(registration) {
            console.log('Service Worker registered');
            return registration.update();
        })
        .catch(function(error) {
            console.error('Service Worker registration failed:', error);
            showAppStatus('No se pudo activar el modo sin conexión. Revisa la consola del navegador.', true);
        });
}

Array.prototype.forEach.call(
    document.querySelectorAll('.enable-notifications'),
    function(button) {
        button.addEventListener('click', function() {
            if (!('Notification' in window)) {
                showAppStatus('Este navegador no permite notificaciones web.', true);
                return;
            }

            var permissionPromise = Notification.permission === 'default'
                ? Notification.requestPermission()
                : Promise.resolve(Notification.permission);

            permissionPromise.then(function(permission) {
                if (permission !== 'granted') {
                    showAppStatus(
                        permission === 'denied'
                            ? 'Las notificaciones están bloqueadas en los permisos del navegador.'
                            : 'No se concedió permiso para las notificaciones.',
                        true
                    );
                    return;
                }

                return navigator.serviceWorker.ready.then(function(registration) {
                    return registration.showNotification('UTEQGram', {
                        body: '¡Las notificaciones están habilitadas en este dispositivo!',
                        icon: '/src/images/main-image-sm.jpg'
                    });
                }).then(function() {
                    showAppStatus('Permiso concedido. Se mostró una notificación de prueba.');
                });
            }).catch(function(error) {
                console.error('No se pudo mostrar la notificación:', error);
                showAppStatus('No se pudo mostrar la notificación. Revisa los permisos del navegador.', true);
            });
        });
    }
);