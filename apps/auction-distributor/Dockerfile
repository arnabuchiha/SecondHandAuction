# Base image with Node.js 18 and Alpine
FROM node:18-alpine AS base

# Install necessary system dependencies
RUN apk add --no-cache libc6-compat openssl

# Set working directory
WORKDIR /app

# Install Turbo globally
RUN npm install -g turbo

# Stage 1: Dependencies installation
FROM base AS dependencies
WORKDIR /app

# Copy package.json and package-lock.json or bun.lockb
COPY package.json ./

# Install all dependencies (development + production)
RUN npm install

# Stage 2: Build
FROM dependencies AS builder
WORKDIR /app

# Copy the entire project to the container
COPY . .
RUN npx prisma generate
# Run the TypeScript build process
RUN npm run build

# Generate the Prisma client


# Stage 3: Final runtime
FROM base AS runner
WORKDIR /app

# Copy built files and production dependencies from builder
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/prisma ./prisma

# Set the user to a non-root user for security
RUN addgroup --system --gid 1001 expressjs \
    && adduser --system --uid 1001 expressjs \
    && chown -R expressjs:expressjs /app

USER expressjs

# Expose the application port
EXPOSE 8010

# Command to start the application
CMD ["node", "dist/server.js"]
