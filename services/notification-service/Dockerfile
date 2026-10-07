FROM node:24.11.1-bookworm-slim
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY src ./src
COPY migrations ./migrations
USER node
CMD ["node", "src/main.mjs", "consumer"]
