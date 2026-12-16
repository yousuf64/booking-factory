import { z } from "zod";
import { expandSeries, isValidTimeZone, MAX_OCCURRENCES, type SeriesRule } from "@/lib/recurrence";
import { bookingFields, checkBookingTimes } from "@/lib/validation/booking";

// `YYYY-MM-DD` that is a real calendar date (2027-02-30 is rejected).
function isCalendarDate(value: string): boolean {
  const [y, m, d] = value.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

function ruleOf(s: z.infer<typeof seriesFieldsSchema>): SeriesRule {
  return {
    startsAt: s.startsAt,
    endsAt: s.endsAt,
    timeZone: s.timeZone,
    frequency: s.frequency,
    until: s.until,
    count: s.count,
  };
}

const seriesFieldsSchema = z.object({
  ...bookingFields,
  timeZone: z.string().refine(isValidTimeZone, "Time zone must be an IANA time zone name"),
  frequency: z.enum(["weekdays", "weekly", "biweekly"]),
  until: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "until must be a date YYYY-MM-DD")
    .refine(isCalendarDate, "until must be a real calendar date")
    .optional(),
  count: z.number().int().min(1).max(MAX_OCCURRENCES).optional(),
});

// Body of POST /api/series (spec R1–R4, ADR-003, ADR-005). The output carries the expanded occurrences.
export const seriesInputSchema = seriesFieldsSchema
  .superRefine((s, ctx) => {
    checkBookingTimes(s, ctx);
    if ((s.until === undefined) === (s.count === undefined)) {
      ctx.addIssue({
        code: "custom",
        message: "Give exactly one of until and count",
        path: [s.until !== undefined ? "until" : "count"],
      });
    }
    // Expand only when every other check passed: field issues (e.g. an unknown time zone)
    // are already in ctx.issues, and expanding with them would be meaningless or throw.
    if (ctx.issues.length > 0) return;
    const result = expandSeries(ruleOf(s));
    if (!result.ok) {
      ctx.addIssue({ code: "custom", message: result.message, path: result.path });
    }
  })
  .transform((s) => {
    const result = expandSeries(ruleOf(s));
    // superRefine already rejected every { ok: false }, so this cannot happen.
    if (!result.ok) throw new Error(`unexpected expansion failure: ${result.message}`);
    return { ...s, occurrences: result.occurrences };
  });

export type SeriesInput = z.infer<typeof seriesInputSchema>;

// Route param `[id]` for /api/series/{id}/...: same rules as bookingIdParamsSchema.
export const seriesIdParamsSchema = z.object({
  id: z
    .string()
    .regex(/^\d+$/, "Series id must be a positive integer")
    .transform(Number)
    .pipe(z.number().int().positive().max(Number.MAX_SAFE_INTEGER)),
});
