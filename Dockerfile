# Build web/dist with npm run build -w web before packaging.
FROM golang:1.26-alpine AS builder
WORKDIR /src
COPY api/go.mod api/*.go ./
RUN CGO_ENABLED=0 go test ./... && CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /signpen .

FROM alpine:3.23
LABEL org.opencontainers.image.source="https://github.com/JanooGwan/imagine-sign"
COPY --from=builder /signpen /usr/local/bin/signpen
COPY --chmod=u=rwX,go=rX web/dist/ /srv/web/
ENV GOMEMLIMIT=38MiB GOMAXPROCS=2
USER 65532:65532
EXPOSE 8080
ENTRYPOINT ["signpen", "-listen", ":8080", "-web", "/srv/web", "-env", "/run/signpen/.env", "-state", "/data/quota.json"]
CMD ["-origin", "https://signpen.r-e.kr"]
