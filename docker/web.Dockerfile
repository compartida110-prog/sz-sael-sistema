# Imagen del frontend: nginx sirve los archivos estaticos y reenvia /api a la API.
# Se construye desde la RAIZ del proyecto:   docker compose build web
FROM nginx:1.27-alpine

# Solo lo que el navegador necesita (sin node_modules, pruebas ni herramientas de desarrollo)
COPY frontend/index.html frontend/404.html frontend/favicon.svg /usr/share/nginx/html/
COPY frontend/css /usr/share/nginx/html/css
COPY frontend/fonts /usr/share/nginx/html/fonts
COPY frontend/js /usr/share/nginx/html/js
COPY frontend/pages /usr/share/nginx/html/pages

# La API vive en la misma direccion (ruta /api): se reemplaza js/config.js por uno que lo dice
COPY docker/config.js /usr/share/nginx/html/js/config.js
COPY docker/nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 80
