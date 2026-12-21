import { expect, test } from "bun:test"
import { providerDisplayName } from "../src/profiles.js"

test("the model picker shows the family in front of a profile name that doesn't say it", () => {
  // Two plugins' profiles named alike stay apart.
  expect(providerDisplayName("Antigravity", "work-masamune")).toBe("Antigravity · work-masamune")
  expect(providerDisplayName("Antigravity", "  personal-max ")).toBe("Antigravity · personal-max")
  // A name that already says the family is shown as it is.
  expect(providerDisplayName("Antigravity", "antigravity-acp")).toBe("antigravity-acp")
  expect(providerDisplayName("Antigravity", "Work Antigravity")).toBe("Work Antigravity")
  expect(providerDisplayName("Antigravity", "ANTIGRAVITY 2 (WSL)")).toBe("ANTIGRAVITY 2 (WSL)")
  expect(providerDisplayName("Antigravity", "")).toBe("Antigravity")
})
