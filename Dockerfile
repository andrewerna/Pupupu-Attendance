FROM node:24-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends libreoffice-impress python3 fonts-liberation fonts-dejavu-core && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package*.json ./
RUN --mount=type=secret,id=registry_ca \
    if [ -f /run/secrets/registry_ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/registry_ca; fi && npm ci --omit=dev --omit=optional
COPY public/ ./public/
COPY server.js attendance.js presentations.js validate_pptx.py ./
RUN chmod a+r package*.json *.js *.py && chmod -R a+rX public && mkdir data && chown node:node data
USER node
EXPOSE 3000
CMD ["node", "server.js"]
