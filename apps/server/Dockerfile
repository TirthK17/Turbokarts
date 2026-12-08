FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
COPY packages/shared/package.json packages/shared/
COPY packages/simulation/package.json packages/simulation/
COPY apps/server/package.json apps/server/
COPY apps/client/package.json apps/client/
RUN npm ci --include=dev
COPY . .
RUN npm run build && npm prune --omit=dev

FROM node:24-bookworm-slim
WORKDIR /app
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/packages ./packages
COPY --from=build /app/apps ./apps
USER node
EXPOSE 2567
ENV NODE_ENV=production
ENV PORT=2567
CMD ["node", "apps/server/dist/index.js"]
