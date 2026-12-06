import assert from "node:assert/strict"
import { existsSync } from "node:fs"
import { join } from "node:path"
import test from "node:test"
import { packageRoot, upstreamAgentFile, upstreamRoot, upstreamScript, upstreamSkillFile } from "../src/paths.ts"

test("paths resolve from import.meta.url, not process.cwd()", () => {
  assert.equal(existsSync(join(packageRoot, "package.json")), true)
  assert.equal(upstreamRoot.endsWith("upstream/"), true)
  assert.equal(existsSync(upstreamSkillFile("SKILL.md")), true)
  assert.equal(existsSync(upstreamAgentFile("humanize-monolith")), true)
  assert.equal(existsSync(upstreamScript("prepare_monolith_input.py")), true)
})
