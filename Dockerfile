FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:22-alpine
WORKDIR /app
# DATA_DIR holds career saves for Discord players: mount a volume there
ENV NODE_ENV=production PORT=8080 DATA_DIR=/data
RUN apk add --no-cache su-exec && mkdir -p /data && chown node:node /data
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY --from=build /app/dist ./dist
COPY --from=build /app/dist-server ./dist-server
EXPOSE 8080
# a freshly mounted volume belongs to root: hand it to the node user, then run as that user
CMD ["sh", "-c", "chown node:node \"$DATA_DIR\" 2>/dev/null; exec su-exec node node dist-server/index.js"]
