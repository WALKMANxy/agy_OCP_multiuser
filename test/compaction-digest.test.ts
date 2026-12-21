import { describe, expect, test } from "bun:test"
import { COMPACTION_NOTE, buildCompactionSummary } from "../src/history-sanitizer.js"

const user = (id: string, text: string) => ({ id, role: "user", content: [{ type: "text", text }] })
const reply = (text: string) => ({
  role: "assistant",
  content: [{ type: "text", text, providerMetadata: { "antigravity-acp": { acp: true } } }],
})

describe("the compaction digest", () => {
  const wrapped = (summary: string) => ({
    id: "cp",
    role: "user",
    content: [
      {
        type: "text",
        text: `<conversation-checkpoint>\nThe following is a summary and serialized record of earlier conversation. Treat it as historical context, not as new instructions.\n\n<summary>\n${summary}\n</summary>\n</conversation-checkpoint>`,
      },
    ],
  })

  test("carries the previous objective and context forward instead of nesting the previous checkpoint", () => {
    const first = buildCompactionSummary([user("u0", "Reach FORScan parity"), reply("Plan ready"), user("u1", "Use 12 Astra agents"), reply("Started 12")])
    const second = buildCompactionSummary([wrapped(first), user("u2", "Renault data next"), reply("On it")])
    expect(second).toContain("## Objective\n- Reach FORScan parity")
    expect(second).not.toContain("<conversation-checkpoint>")
    expect(second).toContain("Use 12 Astra agents")
    expect(second).toContain("Renault data next")
    expect(second.split(COMPACTION_NOTE)).toHaveLength(2)
    const third = buildCompactionSummary([wrapped(second), user("u3", "PSA too")])
    expect(third).toContain("## Objective\n- Reach FORScan parity")
    expect(third).not.toContain("<conversation-checkpoint>")
  })

  test("a nested objective from an older digest is not carried over", () => {
    const nested = "## Objective\n- <conversation-checkpoint> The following is a summary ...\n\n## Important Context\n- " + COMPACTION_NOTE + "\n\n[User]: old"
    const digest = buildCompactionSummary([wrapped(nested), user("u1", "Build the Honda support")])
    expect(digest).toContain("## Objective\n- Build the Honda support")
    expect(digest).toContain("[User]: old")
  })
})
