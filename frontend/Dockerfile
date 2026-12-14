# ── Stage 1: build ──────────────────────────────────────────────────────────
# Node is only needed to turn the TypeScript/React source into static files.
FROM node:22-alpine AS build

WORKDIR /app

# Copy only the package files first: as long as they don't change, Docker
# reuses the cached "npm ci" layer and rebuilds skip the slow install.
COPY package.json package-lock.json ./
# npm ci installs exactly what package-lock.json lists (reproducible builds),
# unlike npm install, which may pick newer versions.
RUN npm ci

COPY . .
# VITE_API_URL is left unset: nginx below serves the page and the API from
# the same address, so the app calls the relative path /api.
RUN npm run build

# ── Stage 2: serve ──────────────────────────────────────────────────────────
# Starts from a fresh, small image. Only the built files are copied across;
# Node, node_modules and the source code stay behind in stage 1.
FROM nginx:1.29-alpine

COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html

EXPOSE 80
# The nginx base image already starts nginx in the foreground; no CMD needed.
