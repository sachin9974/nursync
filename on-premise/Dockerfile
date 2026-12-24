FROM node:20-alpine

ENV NODE_ENV=production
WORKDIR /opt/nursync

COPY --chown=node:node server/package.json ./package.json
COPY --chown=node:node server/src ./src

USER node
EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:8080/health/live').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "src/server.js"]
