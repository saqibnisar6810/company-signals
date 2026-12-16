# Built from the staged folder that tools/deploy/stage.mjs makes: one bundled file plus the apify runtime.
FROM apify/actor-node:22
COPY package*.json ./
RUN npm --quiet set progress=false \
 && npm install --omit=dev --omit=optional --no-audit --no-fund \
 && npm cache clean --force
COPY . ./
CMD ["node", "main.js"]
