# The media processor. Node runs the TypeScript as it is. One code base, two images:
# the coordinator (the last stage, so the default target) and the decoder, which the
# stack starts without a network as another user. Build from this directory:
#
#   docker buildx build --target coordinator -t littleloop-media-processor .
#   docker buildx build --target decoder -t littleloop-media-decoder .
FROM node:24-trixie-slim@sha256:83079001d4ca6bf276035aa1c7b819b9542fc87a858a4fdc52ccc014bbf92143 AS base
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
# No install scripts: NodeAV's would download an `ffmpeg` command we never run.
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund && npm cache clean --force
COPY src ./src
# AGPL for LittleLoop, GPL for the FFmpeg build inside node-av; see FFMPEG-NOTICE.txt.
COPY licenses /usr/share/licenses/littleloop
# coordinator 10001 holds the credential; decoder 10002 opens strangers' files.
# They share only /handoff, which the decoder's group may enter but not change.
RUN groupadd --gid 10003 handoff \
  && useradd --uid 10001 --user-group --no-create-home coordinator \
  && useradd --uid 10002 --gid 10003 --no-create-home decoder \
  && install -d -o coordinator -g handoff -m 2750 /handoff \
  && install -d -o coordinator -g coordinator -m 0700 /work \
  && install -d -o decoder -g handoff -m 0700 /scratch

# Opens, probes, joins and converts files. No network and no credential: its only door is
# the coordinator's socket in /handoff.
FROM base AS decoder
ARG VERSION=dev
ARG REVISION=unknown
LABEL org.opencontainers.image.title="LittleLoop media decoder" \
      org.opencontainers.image.description="The sandboxed half of LittleLoop's media processor: opens untrusted video files. Run it with no network, as in deploy/compose." \
      org.opencontainers.image.source="https://github.com/shekohex/little-loop" \
      org.opencontainers.image.url="https://github.com/shekohex/little-loop" \
      org.opencontainers.image.documentation="https://github.com/shekohex/little-loop/blob/main/docs/self-hosting.md" \
      org.opencontainers.image.licenses="AGPL-3.0-or-later" \
      org.opencontainers.image.version="${VERSION}" \
      org.opencontainers.image.revision="${REVISION}"
USER 10002:10003
# The decoder makes /scratch/tasks once it is ready to take work.
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD ["node", "-e", "require('node:fs').accessSync('/scratch/tasks')"]
CMD ["node", "src/decoder/main.ts"]

# Claims work from the server, fetches links, and hands every file to the decoder.
FROM base AS coordinator
ARG VERSION=dev
ARG REVISION=unknown
LABEL org.opencontainers.image.title="LittleLoop media processor" \
      org.opencontainers.image.description="LittleLoop's link importer and video processor (coordinator): asks the LittleLoop server for work and hands files to the decoder." \
      org.opencontainers.image.source="https://github.com/shekohex/little-loop" \
      org.opencontainers.image.url="https://github.com/shekohex/little-loop" \
      org.opencontainers.image.documentation="https://github.com/shekohex/little-loop/blob/main/docs/self-hosting.md" \
      org.opencontainers.image.licenses="AGPL-3.0-or-later" \
      org.opencontainers.image.version="${VERSION}" \
      org.opencontainers.image.revision="${REVISION}"
# PROCESSOR_TOKEN_FILE: the token from a file (a compose volume or a Docker secret).
COPY --chmod=0755 docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh
USER 10001
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD ["node", "-e", "require('node:fs').accessSync('/handoff/coordinator.sock')"]
ENTRYPOINT ["/usr/local/bin/docker-entrypoint.sh"]
CMD ["node", "src/coordinator/main.ts"]
