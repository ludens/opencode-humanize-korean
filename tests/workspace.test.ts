import assert from "node:assert/strict"
import { mkdtempSync, mkdirSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import test from "node:test"
import { allocateRunId, assertRunId, localDatePrefix, runDirFor } from "../src/workspace.ts"

function tempDir(): string {
  return mkdtempSync(join(tmpdir(), "humanize-workspace-"))
}

test("assertRunId accepts the documented shape and rejects traversal", () => {
  assert.equal(assertRunId("2026-12-06-001-abcd"), "2026-12-06-001-abcd")
  assert.throws(() => assertRunId("../etc"), /invalid run_id/)
  assert.throws(() => assertRunId("a/b"), /invalid run_id/)
  assert.throws(() => assertRunId(".."), /invalid run_id/)
  assert.throws(() => assertRunId("."), /invalid run_id/)
  assert.throws(() => assertRunId(""), /invalid run_id/)
})

test("runDirFor stays inside the workspace", () => {
  const root = tempDir()
  try {
    assert.equal(runDirFor(root, "run-1"), join(root, "run-1"))
    assert.throws(() => runDirFor(root, ".."), /invalid run_id/)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test("localDatePrefix is zero padded", () => {
  assert.equal(localDatePrefix(new Date(2026, 0, 5)), "2026-01-05")
})

test("allocateRunId increments a sequence and never reuses a directory", () => {
  const root = tempDir()
  try {
    const date = new Date(2026, 11, 6)
    const first = allocateRunId(root, { date, tag: "aaaa" })
    const second = allocateRunId(root, { date, tag: "bbbb" })
    assert.equal(first, "2026-12-06-001-aaaa")
    assert.equal(second, "2026-12-06-002-bbbb")
    mkdirSync(join(root, "2026-12-06-009-cccc"))
    assert.equal(allocateRunId(root, { date, tag: "dddd" }), "2026-12-06-010-dddd")
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
