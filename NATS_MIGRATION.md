# Redis to NATS Migration Plan

This document outlines the process of migrating from Redis pub/sub to NATS for messaging in the Auction system.

## Overview

The migration involves replacing Redis pub/sub with NATS while maintaining the existing message naming conventions and patterns. NATS offers better performance, scalability, and more advanced messaging features compared to Redis pub/sub.

## Changes Made

1. **New Configuration Files**:
   - Added `nats.ts` configuration files to both `auction-processor` and `auction-distributor` services
   - Updated `.env.example` with NATS configuration variables

2. **New Message Handlers**:
   - Created `NatsEventHandler.ts` in `auction-processor`
   - Created `NatsPubSubService.ts` in `auction-distributor`

3. **Message Format Changes**:
   - Changed from Redis channel format (`roomId|EVENT_TYPE`) to NATS subject format (`roomId.EVENT_TYPE`)
   - Added conversion logic to maintain compatibility with existing code

4. **Docker Support**:
   - Added NATS service to `docker-compose.yml`

## Implementation Details

### Message Pattern Translation
- Redis uses pipe (`|`) notation: `roomId|EVENT_TYPE`
- NATS uses dot (`.`) notation: `roomId.EVENT_TYPE`
- Conversion happens at the boundary between services

### Wildcard Subscription
- Redis: `*|PLACE_BID`
- NATS: `*.PLACE_BID`

### Compatibility Layer
The implementation includes compatibility classes that maintain the original Redis API while using NATS under the hood:
- `RedisEventHandler` → delegates to `NatsEventHandler`
- `RedisPubSubService` → delegates to `NatsPubSubService`

## How to Deploy

1. Install NATS in both services:
   ```
   npm install nats --save
   ```

2. Add NATS configuration to `.env` files:
   ```
   NATS_URL=nats://localhost:4222
   NATS_USER=
   NATS_PASSWORD=
   NATS_TOKEN=
   ```

3. Start the NATS server:
   ```
   docker-compose up -d nats
   ```

4. Restart both services:
   ```
   docker-compose restart auction-processor auction-distributor
   ```

## Rollback Plan

Since we're using compatibility layers, rolling back is straightforward:
1. Comment out the new NATS-based implementation in both services
2. Restore the original Redis implementation in both services
3. Restart both services

## Benefits of NATS

- **Performance**: NATS is specifically designed for high-throughput messaging
- **Scalability**: NATS can scale to millions of messages with minimal overhead
- **Features**: Advanced patterns like request-reply, queueing, and load balancing
- **Monitoring**: Built-in monitoring and management capabilities
- **JetStream**: Persistent streaming capabilities for more complex use cases (future enhancement)

## Next Steps

After the migration is stable:

1. Consider implementing request-reply patterns for bidirectional communication
2. Explore JetStream for persistent messaging (e.g., for auction history)
3. Remove the Redis compatibility layer to fully leverage NATS features
4. Add monitoring and observability for NATS messaging 