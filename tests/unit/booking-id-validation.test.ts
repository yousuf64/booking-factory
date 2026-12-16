import { describe, expect, it } from "vitest";
import { bookingIdParamsSchema } from "@/lib/validation/booking";

describe("bookingIdParamsSchema", () => {
  it("parses a numeric id to a number", () => {
    expect(bookingIdParamsSchema.parse({ id: "42" })).toEqual({ id: 42 });
  });

  it.each(["abc", "", "1.5", "-1", "0", "1e3", " 7", "99999999999999999999"])(
    "rejects %j",
    (id) => {
      const result = bookingIdParamsSchema.safeParse({ id });
      expect(result.success).toBe(false);
      expect(result.error?.issues[0]?.path).toEqual(["id"]);
    },
  );
});
