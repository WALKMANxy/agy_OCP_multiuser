import { describe, expect, test } from "bun:test"
import {
  CLAUDE_CONTEXT_CAP,
  CLAUDE_CONTEXT_CAPS_PLUGIN,
  claudeContextCapFrom,
  detectClaudeContextCap,
  isClaudeFamily,
} from "../src/context-caps.js"

describe("claudeContextCapFrom", () => {
  test("an active claude-context-caps plugin (OpenCode 2.6+) means the 432k cap", () => {
    const list = { data: [{ id: "opencode.tool.read" }, { id: CLAUDE_CONTEXT_CAPS_PLUGIN, state: { status: "active" } }] }
    expect(claudeContextCapFrom(list)).toBe(CLAUDE_CONTEXT_CAP)
    expect(claudeContextCapFrom(list.data)).toBe(CLAUDE_CONTEXT_CAP)
  })

  test("no such plugin (OpenCode 2.5 and older, or opted out) means no cap", () => {
    expect(claudeContextCapFrom({ data: [{ id: "opencode.tool.read", state: { status: "active" } }] })).toBeUndefined()
    expect(claudeContextCapFrom({ data: [{ id: CLAUDE_CONTEXT_CAPS_PLUGIN, state: { status: "disabled" } }] })).toBeUndefined()
    expect(claudeContextCapFrom(undefined)).toBeUndefined()
  })

  test("a failing or missing plugin list means no cap", async () => {
    expect(await detectClaudeContextCap(undefined)).toBeUndefined()
    expect(await detectClaudeContextCap(async () => { throw new Error("boom") })).toBeUndefined()
    expect(await detectClaudeContextCap(async () => ({ data: [{ id: CLAUDE_CONTEXT_CAPS_PLUGIN, state: { status: "active" } }] }))).toBe(432_000)
  })

  test("only Claude families are capped", () => {
    expect(isClaudeFamily("claude-opus-5-5")).toBe(true)
    expect(isClaudeFamily("gemini-4-neon")).toBe(false)
    expect(isClaudeFamily(undefined)).toBe(false)
  })
})
