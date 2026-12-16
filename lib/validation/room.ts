import { z } from "zod";

// Room name taken from a URL path segment (ADR-003). Same rules as `room` in bookingInputSchema.
export const roomParamSchema = z.object({
  room: z.string().trim().min(1, "Room is required").max(50),
});

export type RoomParam = z.infer<typeof roomParamSchema>;
