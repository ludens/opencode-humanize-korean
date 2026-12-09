import assert from "node:assert/strict"
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import test from "node:test"
import { upstreamRoot, upstreamSkillDir } from "../src/paths.ts"
import type { ToolConfig } from "../src/tools/common.ts"
import { gateTool } from "../src/tools/gate.ts"
import { lexicalTool } from "../src/tools/lexical.ts"
import { prepareTool } from "../src/tools/prepare.ts"
import { reassembleTool } from "../src/tools/reassemble.ts"
import { restoreTool } from "../src/tools/restore.ts"

const SAMPLE =
  "인공지능 기술은 빠르게 발전하고 있다. 이는 우리 사회에 많은 변화를 가져오고 있다. 따라서 우리는 이에 대한 준비가 필요하다. 결론적으로 인공지능은 우리 삶의 중요한 부분이 될 것이다.\n"

interface Harness {
  root: string
  config: ToolConfig
  context: { signal: AbortSignal }
}

function harness(): Harness {
  const root = mkdtempSync(join(tmpdir(), "humanize-tools-"))
  return {
    root,
    config: {
      python: "python3",
      projectDir: root,
      workspaceRoot: join(root, "_workspace"),
      upstreamRoot,
      upstreamSkillDir,
    },
    context: { signal: new AbortController().signal },
  }
}

function parse(content: string): any {
  return JSON.parse(content)
}

test("prepare creates a run and gate accepts an unchanged rewrite", async () => {
  const h = harness()
  try {
    const prepared = parse(
      (await prepareTool(h.config).execute({ text: SAMPLE, genre: "essay" }, h.context)).content,
    )
    assert.equal(prepared.ok, true)
    assert.match(prepared.run_id, /^\d{4}-\d{2}-\d{2}-\d{3}-[0-9a-f]{4}$/)
    assert.ok(["light", "standard", "heavy"].includes(prepared.route_hint))
    assert.ok(prepared.files.includes("00_metrics.json"))
    assert.ok(prepared.files.includes("01_input_with_metrics.txt"))

    writeFileSync(join(prepared.run_dir, "final.md"), `${SAMPLE}\n<!-- HUMANIZE-SUMMARY\ngrade: B\n-->\n`, "utf8")
    const gate = parse(
      (await gateTool(h.config).execute({ run_id: prepared.run_id, genre: "essay" }, h.context)).content,
    )
    assert.equal(gate.exit_code, 0)
    assert.equal(gate.adopt, true)
    assert.equal(gate.grade, "B")
    assert.equal(gate.change_rate.rate, 0)
  } finally {
    rmSync(h.root, { recursive: true, force: true })
  }
})

test("prepare accepts a project-relative diagnosis path and reports degradation", async () => {
  const h = harness()
  try {
    const prepared = parse((await prepareTool(h.config).execute({ text: SAMPLE }, h.context)).content)
    writeFileSync(join(prepared.run_dir, "02_diagnosis.md"), "# 진단\n- C-11 연결어미 쉼표\n", "utf8")
    const merged = parse(
      (
        await prepareTool(h.config).execute(
          { run_id: prepared.run_id, diagnosis: `_workspace/${prepared.run_id}/02_diagnosis.md` },
          h.context,
        )
      ).content,
    )
    assert.equal(merged.ok, true)
    assert.equal(merged.degraded, false)
    assert.match(merged.metrics.route_hint ?? "standard", /light|standard|heavy/)
  } finally {
    rmSync(h.root, { recursive: true, force: true })
  }
})

test("gate exit 2 forbids adopting the rewrite", async () => {
  const h = harness()
  try {
    const prepared = parse((await prepareTool(h.config).execute({ text: SAMPLE }, h.context)).content)
    writeFileSync(
      join(prepared.run_dir, "final.md"),
      "완전히 다른 내용입니다. 전혀 무관한 문장을 길게 씁니다. ".repeat(10),
      "utf8",
    )
    const gate = parse((await gateTool(h.config).execute({ run_id: prepared.run_id }, h.context)).content)
    assert.equal(gate.exit_code, 2)
    assert.equal(gate.adopt, false)
    assert.match(gate.note, /do NOT adopt/)
  } finally {
    rmSync(h.root, { recursive: true, force: true })
  }
})

test("gate exit 1 warns but still allows adoption", async () => {
  const h = harness()
  try {
    const prepared = parse((await prepareTool(h.config).execute({ text: SAMPLE }, h.context)).content)
    writeFileSync(
      join(prepared.run_dir, "final.md"),
      "머신러닝의 진화 속도는 상상을 초월한다. 그 여파로 사회 구조가 빠르게 흔들린다. 따라서 촘촘한 대비책을 지금 세워야 한다. 결국 인공지능은 삶의 핵심 축이 될 전망이다. 전문가들도 같은 진단을 내놓는다.",
      "utf8",
    )
    const gate = parse((await gateTool(h.config).execute({ run_id: prepared.run_id }, h.context)).content)
    assert.equal(gate.exit_code, 1)
    assert.equal(gate.adopt, true)
    assert.match(gate.note, /warning/)
  } finally {
    rmSync(h.root, { recursive: true, force: true })
  }
})

test("restore is idempotent and reports all three passes", async () => {
  const h = harness()
  try {
    const prepared = parse((await prepareTool(h.config).execute({ text: SAMPLE }, h.context)).content)
    const finalPath = join(prepared.run_dir, "final.md")
    writeFileSync(finalPath, SAMPLE, "utf8")

    const first = parse((await restoreTool(h.config).execute({ run_id: prepared.run_id }, h.context)).content)
    assert.equal(first.ok, true)
    assert.equal(first.reports.length, 3)
    const afterFirst = readFileSync(finalPath, "utf8")

    const second = parse((await restoreTool(h.config).execute({ run_id: prepared.run_id }, h.context)).content)
    assert.equal(second.ok, true)
    assert.equal(second.changed, false)
    assert.equal(readFileSync(finalPath, "utf8"), afterFirst)

    writeFileSync(join(prepared.run_dir, "02_diagnosis.md"), "# 진단\n- C-11 연결어미 뒤 쉼표\n", "utf8")
    const third = parse((await restoreTool(h.config).execute({ run_id: prepared.run_id }, h.context)).content)
    assert.equal(third.ok, true)
    assert.equal(third.all_commas, true)
  } finally {
    rmSync(h.root, { recursive: true, force: true })
  }
})

test("lexical hints returns a list for the input", async () => {
  const h = harness()
  try {
    const prepared = parse((await prepareTool(h.config).execute({ text: SAMPLE }, h.context)).content)
    const hints = parse(
      (await lexicalTool(h.config).execute({ run_id: prepared.run_id, mode: "hints" }, h.context)).content,
    )
    assert.equal(hints.ok, true)
    assert.ok(Array.isArray(hints.hints))
  } finally {
    rmSync(h.root, { recursive: true, force: true })
  }
})

test("heavy chunking reassembles losslessly", async () => {
  const h = harness()
  try {
    const long = (SAMPLE + "\n").repeat(200)
    const prepared = parse(
      (await prepareTool(h.config).execute({ text: long, chunk: true, genre: "essay" }, h.context)).content,
    )
    assert.equal(prepared.ok, true)
    assert.ok(prepared.chunk_manifest.body_chunk_count >= 2)

    const runDir = prepared.run_dir
    const source = readFileSync(join(runDir, "01_input.txt"), "utf8")
    const manifest = JSON.parse(readFileSync(join(runDir, "chunk_manifest.json"), "utf8"))
    for (const chunk of manifest.chunks) {
      if (chunk.passthrough) continue
      writeFileSync(join(runDir, chunk.rewritten_file), source.slice(chunk.start, chunk.end), "utf8")
    }

    const reassembled = parse((await reassembleTool(h.config).execute({ run_id: prepared.run_id }, h.context)).content)
    assert.equal(reassembled.ok, true)
    assert.equal(readFileSync(reassembled.output_path, "utf8"), source)
  } finally {
    rmSync(h.root, { recursive: true, force: true })
  }
})
