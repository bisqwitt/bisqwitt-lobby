FROM node:22-bookworm-slim
WORKDIR /app
COPY server.mjs auth.mjs monitoring.html monitoring.css monitoring.js ./
ENV PORT=8080
USER node
EXPOSE 8080
CMD ["node", "server.mjs"]
