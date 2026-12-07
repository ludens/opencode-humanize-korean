import assert from "node:assert/strict"
import test from "node:test"
import { nextPackageVersion, replaceNoticeMetadata } from "../scripts/sync-upstream-metadata.ts"

test("new upstream version resets the port revision", () => {
  assert.equal(nextPackageVersion("2.4.9", "2.4.8", "2.4.8-3"), "2.4.9-1")
})

test("same upstream version bumps the port revision", () => {
  assert.equal(nextPackageVersion("2.4.8", "2.4.8", "2.4.8-1"), "2.4.8-2")
})

test("package version without a port revision is rejected", () => {
  assert.throws(() => nextPackageVersion("2.4.8", "2.4.8", "2.4.8"), /port revision/)
})

test("NOTICE version and commit lines are replaced", () => {
  const notice = "Upstream\n- Version: 2.4.8\n- Commit: old\n"
  assert.equal(
    replaceNoticeMetadata(notice, "2.4.9", "new"),
    "Upstream\n- Version: 2.4.9\n- Commit: new\n",
  )
})

test("missing NOTICE metadata fails loudly", () => {
  assert.throws(() => replaceNoticeMetadata("- Version: 2.4.8\n", "2.4.9", "new"), /Commit/)
})
