import { fileURLToPath } from "node:url"
import { join } from "node:path"

/** Package root. `src/paths.ts` sits one level below it. */
export const packageRoot = fileURLToPath(new URL("..", import.meta.url))
export const upstreamRoot = fileURLToPath(new URL("../upstream/", import.meta.url))
export const upstreamSkillDir = join(upstreamRoot, "skills", "humanize-korean")
export const upstreamAgentsDir = join(upstreamRoot, "agents")
export const upstreamScriptsDir = join(upstreamRoot, "scripts")

export function upstreamSkillFile(name: string): string {
  return join(upstreamSkillDir, name)
}

export function upstreamAgentFile(id: string): string {
  return join(upstreamAgentsDir, `${id}.md`)
}

export function upstreamScript(name: string): string {
  return join(upstreamScriptsDir, name)
}
