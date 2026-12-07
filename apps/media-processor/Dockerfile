# The media processor. Node runs the TypeScript as it is.
FROM node:24-trixie-slim@sha256:83079001d4ca6bf276035aa1c7b819b9542fc87a858a4fdc52ccc014bbf92143
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
# No install scripts: NodeAV's would download an `ffmpeg` command we never run.
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund && npm cache clean --force
COPY src ./src
# Everything it handles comes from a stranger, as far as it knows.
USER node
CMD ["node", "src/main.ts"]
