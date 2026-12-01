FROM node:20-alpine

ENV NODE_ENV=production
WORKDIR /opt/nocturne

COPY runtime/provider-contract.mjs ./provider-contract.mjs
COPY runtime/lifecycle.mjs ./lifecycle.mjs
COPY runtime/worker.mjs ./worker.mjs

USER node
CMD ["node", "worker.mjs"]
