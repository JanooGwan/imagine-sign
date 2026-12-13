# Build the static files with npm run build -w web before packaging.
FROM nginx:stable-alpine
LABEL org.opencontainers.image.source="https://github.com/JanooGwan/imagine-sign"
COPY --chmod=644 deploy/nginx.conf /etc/nginx/nginx.conf
COPY --chmod=u=rwX,go=rX web/dist/ /srv/inky/
USER nginx
EXPOSE 8080
ENTRYPOINT ["nginx", "-g", "daemon off;"]
