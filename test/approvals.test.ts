import { describe, expect, test } from "bun:test"
import { ANTIGRAVITY_APPROVAL_ACTIONS, insertDefaultAsk } from "../src/history-sanitizer.js"

describe("default ask for agy's approval actions", () => {
  test("inserted right after the catch-all allow; later rules still win; deny-all agents untouched", () => {
    const rules: any[] = [
      { action: "*", resource: "*", effect: "allow" },
      { action: "antigravity.execute", resource: "git *", effect: "allow" },
    ]
    expect(insertDefaultAsk(rules, ANTIGRAVITY_APPROVAL_ACTIONS)).toBe(true)
    expect(rules.map((r) => `${r.action}:${r.effect}`)).toEqual(["*:allow", "antigravity.*:ask", "antigravity.execute:allow"])
    expect(insertDefaultAsk(rules, ANTIGRAVITY_APPROVAL_ACTIONS)).toBe(false)
    const denyAll: any[] = [{ action: "*", resource: "*", effect: "deny" }]
    expect(insertDefaultAsk(denyAll, ANTIGRAVITY_APPROVAL_ACTIONS)).toBe(false)
  })
})

describe("approval review fixes", () => {
  test("a narrower antigravity.* rule of the user keeps the default ask", () => {
    const rules: any[] = [
      { action: "*", resource: "*", effect: "allow" },
      { action: "antigravity.*", resource: "*.env", effect: "deny" },
    ]
    expect(insertDefaultAsk(rules, ANTIGRAVITY_APPROVAL_ACTIONS)).toBe(true)
    expect(rules[1]).toEqual({ action: "antigravity.*", resource: "*", effect: "ask" })
  })
})
