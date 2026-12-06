import assert from "node:assert/strict"
import test from "node:test"
import { parseModelRef, parseOptions, resolveWorkspace, workspacePath } from "../src/options.ts"

test("parseOptions applies defaults and ignores wrong types", () => {
  assert.deepEqual(parseOptions(), { python: "python3", workspace: "_workspace", model: undefined, strict: false })
  assert.deepEqual(parseOptions({ python: " /usr/bin/python3 ", workspace: "", model: 7, strict: true }), {
    python: "/usr/bin/python3",
    workspace: "_workspace",
    model: undefined,
    strict: true,
  })
})

test("resolveWorkspace keeps absolute paths and resolves relative ones from the project", () => {
  assert.equal(resolveWorkspace("/work/project", "_workspace"), "/work/project/_workspace")
  assert.equal(resolveWorkspace("/work/project", "/tmp/runs"), "/tmp/runs")
  assert.equal(workspacePath("/work/project", parseOptions({ workspace: "out" })), "/work/project/out")
})

test("parseModelRef splits provider/model", () => {
  assert.deepEqual(parseModelRef("opencode-go/subq-savant-1.4-free"), {
    providerID: "opencode-go",
    id: "subq-savant-1.4-free",
  })
  assert.equal(parseModelRef("no-slash"), undefined)
  assert.equal(parseModelRef("/model"), undefined)
  assert.equal(parseModelRef("provider/"), undefined)
})
