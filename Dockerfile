# Use Node.js 20 LTS Alpine for smaller image size
FROM node:20-alpine AS base

# Install dumb-init for proper signal handling
RUN apk add --no-cache dumb-init

# Set working directory
WORKDIR /app

# Install dependencies only (for better caching)
FROM base AS deps
COPY package.json bun.lock ./
RUN npm ci --only=production && npm cache clean --force

# Development stage
FROM base AS dev
COPY package.json bun.lock ./
RUN npm ci
COPY . .
RUN npm run build
EXPOSE 3000
CMD ["dumb-init", "npm", "run", "start:dev"]

# Build stage
FROM base AS build
COPY package.json bun.lock ./
RUN npm ci
COPY . .
RUN npm run build

# Production stage
FROM base AS production

# Create non-root user
RUN addgroup -g 1001 -S nodejs
RUN adduser -S nestjs -u 1001

# Copy package files
COPY package.json bun.lock ./

# Install production dependencies only
RUN npm ci --only=production && npm cache clean --force

# Copy built application
COPY --from=build --chown=nestjs:nodejs /app/dist ./dist

# Switch to non-root user
USER nestjs

# Expose port
EXPOSE 3000

# Health check
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD node --version || exit 1

# Start the application
CMD ["dumb-init", "node", "dist/main.js"]

# Multi-stage build labels
LABEL org.opencontainers.image.title="Deep Agent Architecture"
LABEL org.opencontainers.image.description="Advanced AI agent system with NestJS"
LABEL org.opencontainers.image.version="1.0.0"
LABEL org.opencontainers.image.authors="Deep Agent Team"
LABEL org.opencontainers.image.source="https://github.com/capy/deep-agent-architecture"