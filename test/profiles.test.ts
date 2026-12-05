import { describe, expect, test } from "bun:test"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import {
  addWslProfileToRegistry,
  buildRunnerSpawnSpec,
  removeProfileFromRegistry,
  resolveEffectiveProfiles,
  slugifyProfileId,
  validateNewProfileId,
  windowsPathToWslPath,
} from "../src/profiles.js"

describe("multi-profile registry and WSL2 runner", () => {
  test("slugifyProfileId prefixes antigravity-acp- cleanly", () => {
    expect(slugifyProfileId("Work")).toBe("antigravity-acp-work")
    expect(slugifyProfileId("Antigravity 2 (WSL)")).toBe("antigravity-acp-antigravity-2-wsl")
    expect(slugifyProfileId("antigravity-acp-wsl")).toBe("antigravity-acp-wsl")
  })

  test("validateNewProfileId rejects reserved and duplicate IDs", () => {
    const taken = new Set(["antigravity-acp", "antigravity-acp-2"])
    expect(validateNewProfileId("antigravity-acp", taken)).not.toBeNull()
    expect(validateNewProfileId("antigravity-acp-2", taken)).not.toBeNull()
    expect(validateNewProfileId("claude-agent", taken)).not.toBeNull()
    expect(validateNewProfileId("antigravity-acp-wsl", taken)).toBeNull()
  })

  test("windowsPathToWslPath converts drive and UNC WSL paths", () => {
    expect(windowsPathToWslPath("D:\\coding\\project")).toBe("/mnt/d/coding/project")
    expect(windowsPathToWslPath("C:/Users/artor/Documents")).toBe("/mnt/c/Users/artor/Documents")
    expect(windowsPathToWslPath("\\\\wsl$\\Ubuntu\\home\\user\\repo")).toBe("/home/user/repo")
    expect(windowsPathToWslPath("\\\\wsl.localhost\\Ubuntu\\tmp")).toBe("/tmp")
    expect(windowsPathToWslPath("/home/user/repo")).toBe("/home/user/repo")
  })

  test("buildRunnerSpawnSpec builds native and WSL2 commands", () => {
    const nativeSpec = buildRunnerSpawnSpec(
      { type: "native" },
      ["acp", "--stdio"],
      "D:\\coding\\proj",
      () => "C:\\agy.exe",
    )
    expect(nativeSpec.command).toBe("C:\\agy.exe")
    expect(nativeSpec.args).toEqual(["acp", "--stdio"])
    expect(nativeSpec.acpCwd).toBe("D:\\coding\\proj")
    expect(nativeSpec.isRemote).toBe(false)

    const wslSpec = buildRunnerSpawnSpec(
      { type: "wsl", distro: "Ubuntu" },
      ["acp", "--stdio"],
      "D:\\coding\\proj",
      () => "C:\\agy.exe",
    )
    expect(wslSpec.command).toBe("wsl.exe")
    expect(wslSpec.args).toEqual([
      "-d",
      "Ubuntu",
      "--",
      "bash",
      "-lc",
      "exec agy 'acp' '--stdio'",
    ])
    expect(wslSpec.acpCwd).toBe("/mnt/d/coding/proj")
    expect(wslSpec.isRemote).toBe(true)
  })

  test("addWslProfileToRegistry and removeProfileFromRegistry round-trip cleanly", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "agy-profiles-test-"))
    const regPath = path.join(tmpDir, "antigravity-acp-profiles.json")
    try {
      const added = await addWslProfileToRegistry(regPath, {
        name: "Work WSL",
        id: "antigravity-acp-work",
        distro: "Ubuntu",
      })
      expect(added.id).toBe("antigravity-acp-work")
      expect(added.runner).toEqual({ type: "wsl", distro: "Ubuntu" })

      const resolved = resolveEffectiveProfiles({ registryPath: regPath })
      expect(resolved.profiles.map((p) => p.id)).toEqual([
        "antigravity-acp",
        "antigravity-acp-work",
      ])
      expect(resolved.profiles[0]!.removable).toBe(false)
      expect(resolved.profiles[1]!.removable).toBe(true)

      expect(await removeProfileFromRegistry(regPath, "antigravity-acp-work")).toBe(true)
      const afterRemove = resolveEffectiveProfiles({ registryPath: regPath })
      expect(afterRemove.profiles.map((p) => p.id)).toEqual(["antigravity-acp"])
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true })
    }
  })
})
