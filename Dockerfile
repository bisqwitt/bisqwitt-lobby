FROM node:22-bookworm-slim
WORKDIR /app
COPY package.json server.mjs lobby.html lobby.css lobby.js ./
COPY checks ./checks
RUN npm test
ENV PORT=8080
USER node
EXPOSE 8080
CMD ["node", "server.mjs"]
