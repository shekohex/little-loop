# The media processor. Node runs the TypeScript as it is. One image, two
# containers: the coordinator (this CMD) and the decoder, which the stack starts
# without a network as another user.
FROM node:24-trixie-slim@sha256:83079001d4ca6bf276035aa1c7b819b9542fc87a858a4fdc52ccc014bbf92143
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
# No install scripts: NodeAV's would download an `ffmpeg` command we never run.
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund && npm cache clean --force
COPY src ./src
# coordinator 10001 holds the credential; decoder 10002 opens strangers' files.
# They share only /handoff, which the decoder's group may enter but not change.
RUN groupadd --gid 10003 handoff \
  && useradd --uid 10001 --user-group --no-create-home coordinator \
  && useradd --uid 10002 --gid 10003 --no-create-home decoder \
  && install -d -o coordinator -g handoff -m 2750 /handoff \
  && install -d -o coordinator -g coordinator -m 0700 /work \
  && install -d -o decoder -g handoff -m 0700 /scratch
USER 10001
CMD ["node", "src/coordinator/main.ts"]
