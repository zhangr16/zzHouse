FROM node:20-alpine

WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev
COPY index.js ./
COPY sentiment ./sentiment
COPY scripts ./scripts
COPY data ./data

ENV PORT=3000
ENV EASTMONEY_AUTO_CRAWL=1
ENV EASTMONEY_AUTO_CRAWL_TIMES=12:30,15:10
EXPOSE 3000
CMD ["node", "index.js"]
