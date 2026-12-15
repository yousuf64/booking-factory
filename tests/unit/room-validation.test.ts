import { describe, expect, it } from "vitest";
import { roomParamSchema } from "@/lib/validation/room";

describe("roomParamSchema", () => {
  it("accepts and trims a room name", () => {
    expect(roomParamSchema.parse({ room: "  Orchid " })).toEqual({ room: "Orchid" });
  });

  it("rejects an empty or blank room", () => {
    expect(roomParamSchema.safeParse({ room: "" }).success).toBe(false);
    expect(roomParamSchema.safeParse({ room: "   " }).success).toBe(false);
  });

  it("accepts 50 characters and rejects 51", () => {
    expect(roomParamSchema.safeParse({ room: "a".repeat(50) }).success).toBe(true);
    expect(roomParamSchema.safeParse({ room: "a".repeat(51) }).success).toBe(false);
  });
});
