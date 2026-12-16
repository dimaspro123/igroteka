FROM node:24.22.3-bookworm-slim
WORKDIR /app
COPY --chown=node:node package*.json ./
RUN npm ci --omit=dev
COPY --chown=node:node . .
RUN npm run build && mkdir -p /data && chown node:node /data
USER node
ENV PORT=3000 DATABASE_PATH=/data/igroteka.sqlite
EXPOSE 3000
VOLUME ["/data"]
CMD ["node", "local.js"]
