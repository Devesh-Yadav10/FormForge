FROM node:24-alpine AS build
WORKDIR /app
ARG VITE_API_URL=http://localhost:4000
ENV VITE_API_URL=$VITE_API_URL
COPY package.json package-lock.json ./
COPY packages/engine/package.json packages/engine/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci --ignore-scripts
COPY packages/engine packages/engine
RUN npm run build --workspace=@dfb/engine
COPY apps/api/src/seed/sample.ts apps/api/src/seed/
COPY apps/api/src/services/analytics.ts apps/api/src/services/
COPY apps/api/src/db/store.ts apps/api/src/db/
COPY apps/web apps/web
RUN npm run build --workspace=@dfb/web

FROM nginx:alpine
COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/apps/web/dist /usr/share/nginx/html
EXPOSE 80
