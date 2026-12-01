FROM node:20-alpine

ENV NODE_ENV=production
WORKDIR /opt/nocturne

COPY provider-contract.mjs lifecycle.mjs worker.mjs ./
USER node

CMD ["node", "worker.mjs"]
