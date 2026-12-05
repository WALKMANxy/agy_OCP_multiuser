import { describe, expect, test } from "bun:test"
import { createAgyUsageFetcher, createUsagePushFilter, parseAgyUsageOutput } from "../src/usage.js"

const REAL_AGY_USAGE_JSON = JSON.stringify({
  conversation_id: "",
  status: "SUCCESS",
  response:
    "Gemini Models\tWeekly Limit Remaining\t87%\t2026-12-08T21:47:22Z\nGemini Models\tFive Hour Limit Remaining\t48%\t2026-12-02T02:47:22Z\n",
  duration_seconds: 0,
  num_turns: 0,
  usage: { input_tokens: 0, output_tokens: 0, thinking_tokens: 0, cache_read_tokens: 0, total_tokens: 0 },
  command: {
    name: "usage",
    data: {
      groups: [
        {
          name: "Gemini Models",
          description: "Models within this group: Gemini 4 Neon, Gemini 4 Carbon, Gemini 4 Hydrogen",
          buckets: [
            {
              id: "gemini-weekly",
              name: "Weekly Limit Remaining",
              description: "You have used some of your weekly limit, it will fully refresh in 6 days, 20 hours.",
              window: "weekly",
              remaining_fraction: 0.8700640797615051,
              reset_time: "2026-12-08T21:47:22Z",
            },
            {
              id: "gemini-5h",
              name: "Five Hour Limit Remaining",
              description: "You have used some of your 5-hour limit, it will fully refresh in 1 hour, 21 minutes.",
              window: "5h",
              remaining_fraction: 0.4802563190460205,
              reset_time: "2026-12-02T02:47:22Z",
            },
          ],
        },
        {
          name: "Claude and GPT models",
          description: "Models within this group: Claude Opus 5.5, Claude Sonnet 5.5",
          buckets: [
            {
              id: "3p-weekly",
              name: "Weekly Limit Remaining",
              description: "Refresh in 2 days, 9 hours.",
              window: "weekly",
              remaining_fraction: 0.7593981027603149,
              reset_time: "2026-12-04T10:33:21Z",
            },
            {
              id: "3p-5h",
              name: "Five Hour Limit Remaining",
              description: "Refresh in 3 hours, 24 minutes.",
              window: "5h",
              remaining_fraction: 0.9669524431228638,
              reset_time: "2026-12-02T04:50:32Z",
            },
          ],
        },
      ],
    },
  },
})

describe("parseAgyUsageOutput", () => {
  test("parses real agy /usage JSON and orders 5h bucket before weekly", () => {
    const summary = parseAgyUsageOutput(REAL_AGY_USAGE_JSON, 1700000000000)
    expect(summary.error).toBeNull()
    expect(summary.fetchedAt).toBe(1700000000000)
    expect(summary.groups).toHaveLength(2)

    const gemini = summary.groups[0]!
    expect(gemini.name).toBe("Gemini Models")
    expect(gemini.buckets.map((b) => b.window)).toEqual(["5h", "weekly"])
    expect(gemini.buckets[0]!.remainingFraction).toBeCloseTo(0.480256, 5)
    expect(gemini.buckets[0]!.resetTime).toBe("2026-12-02T02:47:22Z")
    expect(gemini.buckets[1]!.remainingFraction).toBeCloseTo(0.870064, 5)

    const thirdParty = summary.groups[1]!
    expect(thirdParty.name).toBe("Claude and GPT models")
    expect(thirdParty.buckets.map((b) => b.id)).toEqual(["3p-5h", "3p-weekly"])
  })

  test("returns error summary on invalid JSON or non-SUCCESS status", () => {
    expect(parseAgyUsageOutput("not json").error).toBe("Invalid JSON from agy /usage")
    expect(parseAgyUsageOutput("").error).toBe("Empty output from agy /usage")
    expect(
      parseAgyUsageOutput(JSON.stringify({ status: "ERROR", response: "Not logged in" })).error,
    ).toBe("Not logged in")
  })
})

describe("createAgyUsageFetcher", () => {
  test("caches successful responses within TTL and bypasses cache when force=true", async () => {
    let calls = 0
    let clock = 10_000
    const getUsage = createAgyUsageFetcher({
      ttlMs: 60_000,
      now: () => clock,
      runner: async () => {
        calls += 1
        return { stdout: REAL_AGY_USAGE_JSON, stderr: "", code: 0 }
      },
    })

    const first = await getUsage(false)
    expect(first.error).toBeNull()
    expect(calls).toBe(1)

    clock += 30_000
    const second = await getUsage(false)
    expect(second.fetchedAt).toBe(first.fetchedAt)
    expect(calls).toBe(1)

    const forced = await getUsage(true)
    expect(forced.fetchedAt).toBe(40_000)
    expect(calls).toBe(2)

    clock += 61_000
    const expired = await getUsage(false)
    expect(expired.fetchedAt).toBe(101_000)
    expect(calls).toBe(3)
  })

  test("does not cache errors as success; backs off unforced retries", async () => {
    let calls = 0
    let clock = 10_000
    const getUsage = createAgyUsageFetcher({
      now: () => clock,
      runner: async () => {
        calls += 1
        if (calls <= 2) return { stdout: "", stderr: "agy failed", code: 1 }
        return { stdout: REAL_AGY_USAGE_JSON, stderr: "", code: 0 }
      },
    })

    const errRes = await getUsage(false)
    expect(errRes.error).toBe("agy failed")
    expect(errRes.groups).toHaveLength(0)

    // Within the first minute an unforced refresh (busy -> idle) does not respawn agy.
    clock += 30_000
    expect((await getUsage(false)).error).toBe("agy failed")
    expect(calls).toBe(1)

    // After it, one retry; it fails again and the wait doubles.
    clock += 31_000
    expect((await getUsage(false)).error).toBe("agy failed")
    expect(calls).toBe(2)
    clock += 90_000
    await getUsage(false)
    expect(calls).toBe(2)

    // An explicit refresh always runs, and success clears the backoff.
    const okRes = await getUsage(true)
    expect(okRes.error).toBeNull()
    expect(okRes.groups).toHaveLength(2)
    expect(calls).toBe(3)
  })
})

test("quota pushes skip errors and unchanged snapshots", () => {
  const shouldPush = createUsagePushFilter()
  const snap = (used: number) => ({ fetchedAt: used, groups: [{ name: "g", description: "", buckets: [{ used } as any] }], error: null })
  expect(shouldPush(snap(1))).toBe(true)
  expect(shouldPush(snap(1))).toBe(false)
  expect(shouldPush({ fetchedAt: 2, groups: [], error: "boom" })).toBe(false)
  expect(shouldPush(snap(2))).toBe(true)
})
