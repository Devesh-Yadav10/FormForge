FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/engine/package.json packages/engine/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci --ignore-scripts
COPY packages/engine packages/engine
COPY apps/api apps/api
RUN npm run build --workspace=@dfb/engine && npm run build --workspace=@dfb/api \
 && npm prune --omit=dev

FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/package.json ./package.json
COPY --from=build /app/packages/engine ./packages/engine
COPY --from=build /app/apps/api ./apps/api
USER node
EXPOSE 4000
CMD ["node", "apps/api/dist/index.js"]
