FROM node:22-alpine

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=8002

WORKDIR /app

COPY --chown=node:node . .

RUN mkdir -p /app/assets/uploads \
    && chown -R node:node /app/data /app/assets/uploads

USER node

EXPOSE 8002

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node scripts/healthcheck.js

CMD ["node", "server.js"]
