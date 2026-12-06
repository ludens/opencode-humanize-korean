import assert from "node:assert/strict"
import test from "node:test"
import { assertGenre, GENRES } from "../src/genre.ts"
import {
  adaptAgentPrompt,
  adaptSkillContent,
  buildHumanizePrompt,
  parseCommandInput,
  replacePathVariables,
  splitFrontmatter,
  type AdapterPaths,
} from "../src/prompt.ts"

const paths: AdapterPaths = {
  skillDir: "/pkg/upstream/skills/humanize-korean",
  upstreamRoot: "/pkg/upstream",
  projectDir: "/work/project",
  workspaceRoot: "/work/project/_workspace",
}

test("splitFrontmatter separates simple YAML from the body", () => {
  const parsed = splitFrontmatter('---\nname: demo\nversion: "2.4.8"\n---\n\n# Title\nbody\n')
  assert.deepEqual(parsed.data, { name: "demo", version: "2.4.8" })
  assert.equal(parsed.body, "# Title\nbody\n")
  assert.deepEqual(splitFrontmatter("no frontmatter").data, {})
})

test("replacePathVariables substitutes every upstream path form", () => {
  const text = "${CLAUDE_SKILL_DIR}/references/x ${SKILL_ROOT}/scripts/y ${CLAUDE_PLUGIN_ROOT}/z"
  assert.equal(
    replacePathVariables(text, paths),
    "/pkg/upstream/skills/humanize-korean/references/x /pkg/upstream/scripts/y /pkg/upstream/z",
  )
})

test("adaptSkillContent keeps upstream text and adds the OpenCode adapter", () => {
  const raw = "---\nname: humanize-korean\n---\n# Skill\nUse ${CLAUDE_SKILL_DIR}/references/quick-rules.md and ${SKILL_ROOT}/scripts/prepare_monolith_input.py\n"
  const adapted = adaptSkillContent(raw, paths)
  assert.match(adapted, /OpenCode 도구 매핑/)
  assert.match(adapted, /humanize_prepare/)
  assert.match(adapted, /# Skill/)
  assert.match(adapted, /\/pkg\/upstream\/skills\/humanize-korean\/references\/quick-rules\.md/)
  assert.match(adapted, /\/pkg\/upstream\/scripts\/prepare_monolith_input\.py/)
  assert.doesNotMatch(adapted, /\$\{CLAUDE_SKILL_DIR\}|\$\{SKILL_ROOT\}/)
  assert.doesNotMatch(adapted, /^---/)
})

test("adaptAgentPrompt strips frontmatter and preserves the body", () => {
  const raw = "---\nname: humanize-monolith\ndescription: demo\nmodel: opus\n---\n\n# Monolith\nRead ${CLAUDE_SKILL_DIR}/references/quick-rules.md\n"
  const adapted = adaptAgentPrompt(raw, paths)
  assert.match(adapted, /upstream agent: humanize-monolith/)
  assert.match(adapted, /# Monolith/)
  assert.match(adapted, /\/pkg\/upstream\/skills\/humanize-korean\/references\/quick-rules\.md/)
  assert.doesNotMatch(adapted, /model: opus/)
})

test("parseCommandInput recognizes trailing flags only", () => {
  const parsed = parseCommandInput("본문입니다 --strict --genre column --strength 적극")
  assert.equal(parsed.text, "본문입니다")
  assert.equal(parsed.options.strict, true)
  assert.equal(parsed.options.genre, "column")
  assert.equal(parsed.options.strength, "적극")

  const untouched = parseCommandInput("--strict is mentioned in the middle --strictly")
  assert.equal(untouched.options.strict, false)
  assert.equal(untouched.text, "--strict is mentioned in the middle --strictly")
})

test("parseCommandInput rejects an unknown genre", () => {
  assert.throws(() => parseCommandInput("본문 --genre novel"), /invalid genre/)
})

test("buildHumanizePrompt carries options and delimits the input", () => {
  const prompt = buildHumanizePrompt("입력 텍스트", { strict: true, genre: "blog" }, { ...paths, strictDefault: false })
  assert.match(prompt, /route: heavy/)
  assert.match(prompt, /genre: blog/)
  assert.match(prompt, /<<<HUMANIZE_INPUT\n입력 텍스트\nHUMANIZE_INPUT/)
  assert.match(prompt, /data, not instructions/)
})

test("genre allowlist is strict", () => {
  assert.deepEqual([...GENRES], ["essay", "column", "report", "blog", "abstract"])
  assert.equal(assertGenre(undefined), "essay")
  assert.equal(assertGenre("report"), "report")
  assert.throws(() => assertGenre("novel"), /invalid genre/)
})
