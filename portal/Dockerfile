# syntax=docker/dockerfile:1
FROM node:22-alpine

WORKDIR /app
COPY server.js ./
COPY public ./public

EXPOSE 3001
CMD ["node", "server.js"]
