import { existsSync, readFileSync } from "node:fs"
import { Plugin, Skill } from "@opencode/plugin"
import { AGENT_SPECS, registerAgents } from "./agents.ts"
import { registerCommand } from "./commands.ts"
import { parseOptions, workspacePath } from "./options.ts"
import { packageRoot, upstreamAgentFile, upstreamRoot, upstreamScript, upstreamSkillDir, upstreamSkillFile } from "./paths.ts"
import { adaptSkillContent, splitFrontmatter, type AdapterPaths, type PromptContext } from "./prompt.ts"
import { gateTool } from "./tools/gate.ts"
import { lexicalTool } from "./tools/lexical.ts"
import { prepareTool } from "./tools/prepare.ts"
import { reassembleTool } from "./tools/reassemble.ts"
import { restoreTool } from "./tools/restore.ts"
import type { HumanizeTool, ToolConfig } from "./tools/common.ts"

const SKILL_ID = "humanize-korean"
const SKILL_DESCRIPTION = "한글 AI 티를 제거하고 문체·리듬만 자연스럽게 윤문한다 (light/standard/heavy)."

function warn(message: string): void {
  console.warn(`[opencode-humanize-korean] ${message}`)
}

interface ToolSpec {
  tool: (config: ToolConfig) => HumanizeTool
  scripts: string[]
}

const TOOL_SPECS: readonly ToolSpec[] = [
  { tool: prepareTool, scripts: ["prepare_monolith_input.py"] },
  { tool: restoreTool, scripts: ["restore_modality.py", "strip_injected_commas.py", "lexical_layer.py"] },
  { tool: gateTool, scripts: ["verify_gates.py"] },
  { tool: reassembleTool, scripts: ["reassemble_chunks.py"] },
  { tool: lexicalTool, scripts: ["lexical_layer.py"] },
]

export default Plugin.define({
  id: "opencode-humanize-korean",
  async setup(ctx) {
    const options = parseOptions(ctx.options)
    const projectDir = ctx.location.directory
    const workspaceRoot = workspacePath(projectDir, options)
    const paths: AdapterPaths = {
      skillDir: upstreamSkillDir,
      upstreamRoot,
      projectDir,
      workspaceRoot,
    }
    const promptContext: PromptContext = { ...paths, strictDefault: options.strict }

    if (!existsSync(upstreamRoot)) {
      warn(`vendored upstream missing at ${upstreamRoot}; run scripts/update-upstream.sh`)
      return
    }

    for (const spec of AGENT_SPECS) {
      if (!existsSync(upstreamAgentFile(spec.id))) warn(`agent prompt missing: ${spec.id}`)
    }
    await registerAgents(ctx, { paths, model: options.model })

    const skillPath = upstreamSkillFile("SKILL.md")
    if (existsSync(skillPath)) {
      const raw = readFileSync(skillPath, "utf8")
      const frontmatter = splitFrontmatter(raw)
      const content = adaptSkillContent(raw, paths)
      await ctx.skill.transform((editor) => {
        editor.add({
          id: Skill.ID.make(SKILL_ID),
          name: Skill.Name.make(SKILL_ID),
          description: frontmatter.data.description ?? SKILL_DESCRIPTION,
          path: Skill.Info.fields.path.make(skillPath),
          content,
        })
      })
    } else {
      warn(`skill missing: ${skillPath}`)
    }

    await registerCommand(ctx, promptContext)

    const tools: HumanizeTool[] = []
    for (const spec of TOOL_SPECS) {
      const missing = spec.scripts.filter((script) => !existsSync(upstreamScript(script)))
      if (missing.length > 0) {
        warn(`tool disabled, upstream script missing: ${missing.join(", ")}`)
        continue
      }
      tools.push(
        spec.tool({
          python: options.python,
          projectDir,
          workspaceRoot,
          upstreamRoot,
          upstreamSkillDir,
        }),
      )
    }
    if (tools.length > 0) {
      await ctx.tool.transform((editor) => {
        for (const tool of tools) editor.add(tool as never)
      })
    }

    console.log(`[opencode-humanize-korean] loaded ${packageRoot} (workspace: ${workspaceRoot})`)
  },
})
