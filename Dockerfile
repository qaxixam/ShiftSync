FROM node:22-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY worker.ts tsconfig.json ./
USER node
CMD ["node", "--import", "tsx", "worker.ts"]