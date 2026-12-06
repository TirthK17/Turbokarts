FROM node:22-alpine
WORKDIR /app
COPY package*.json ./
COPY packages/shared/package.json packages/shared/
COPY packages/simulation/package.json packages/simulation/
COPY apps/server/package.json apps/server/
COPY apps/client/package.json apps/client/
RUN npm ci --omit=dev
COPY . .
RUN npm run build
EXPOSE 2567
ENV NODE_ENV=production
ENV PORT=2567
CMD ["npm", "run", "start"]
