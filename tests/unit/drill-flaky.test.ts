import { expect, it } from "vitest";

// CI drill (throwaway): fails on the first attempt of a CI run only, like a flaky test.
it("drill: passes only when CI reruns it", () => {
  expect(process.env.GITHUB_RUN_ATTEMPT).not.toBe("1");
});
