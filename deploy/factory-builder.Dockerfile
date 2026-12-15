FROM node:22-bookworm-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --include=dev
COPY --chown=node:node lib ./lib
COPY --chown=node:node scripts ./scripts
COPY --chown=node:node tsconfig.json ./
USER node
CMD ["node", "--conditions=react-server", "--import", "tsx", "scripts/run-factory-build-worker.ts", "--drain"]
