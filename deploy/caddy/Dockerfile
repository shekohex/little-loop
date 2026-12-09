# syntax=docker/dockerfile:1.7
#
# Caddy with the Cloudflare DNS module, for the `lan` profile of deploy/compose: HTTPS on
# the home network with a real certificate, proven over DNS-01, so no port has to be open
# to the internet. Stock Caddy has no DNS modules. Built by us from the pinned releases
# below instead of taking a third party's image, because this container holds a token that
# can edit the family's DNS zone.
#
#   docker buildx build -t littleloop-caddy deploy/caddy

ARG CADDY_VERSION=2.11.9
ARG CADDY_BUILDER=caddy:2.11.9-builder-alpine@sha256:eb9c50343f779a125fd9d5fc3fbafcde2bafb6d61454af0bdad174f3a4eb6ae6
ARG CADDY_IMAGE=caddy:2.11.9-alpine@sha256:003a97808e781aa9f7e75cc2f43d34d461099031faf5e20faefb9f61126836f0
ARG CLOUDFLARE_MODULE_VERSION=v0.2.4

# Go cross-compiles, so the build always runs on the builder's own architecture.
FROM --platform=$BUILDPLATFORM ${CADDY_BUILDER} AS build
ARG TARGETOS
ARG TARGETARCH
ARG CADDY_VERSION
ARG CLOUDFLARE_MODULE_VERSION
RUN GOOS="$TARGETOS" GOARCH="$TARGETARCH" xcaddy build "v${CADDY_VERSION}" \
      --with "github.com/caddy-dns/cloudflare@${CLOUDFLARE_MODULE_VERSION}" \
      --output /out/caddy

# Nothing runs in this stage, so no emulation is needed for the other architecture.
FROM ${CADDY_IMAGE}
COPY --from=build /out/caddy /usr/bin/caddy
