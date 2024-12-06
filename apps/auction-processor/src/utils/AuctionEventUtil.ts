import { BaseEvent } from "../types/AuctionEvents";

export function createEvent<T extends BaseEvent>(
  event: T["event"],
  roomId: string,
  data: T["data"],
): T {
  return {
    event,
    roomId,
    timestamp: Date.now(),
    data,
  } as T;
}
