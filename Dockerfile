FROM node:22-alpine

WORKDIR /app

COPY package.json server.js index.html manifest.json ./
COPY css ./css
COPY js ./js

RUN mkdir -p /app/books /app/data

EXPOSE 8080

CMD ["node", "server.js"]
