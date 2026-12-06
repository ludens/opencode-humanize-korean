import { existsSync, readdirSync } from "node:fs"
import { isAbsolute, relative, resolve, sep } from "node:path"
import { runDirFor } from "../workspace.ts"

export interface ToolConfig {
  python: string
  projectDir: string
  workspaceRoot: string
  upstreamRoot: string
  upstreamSkillDir: string
}

export interface ToolCallContext {
  signal: AbortSignal
}

export interface ToolResult {
  content: string
  metadata?: Record<string, unknown>
}

export interface HumanizeTool {
  name: string
  description: string
  input: Record<string, unknown>
  execute: (input: Record<string, unknown>, context: ToolCallContext) => Promise<ToolResult>
}

export function jsonResult(value: unknown, metadata?: Record<string, unknown>): ToolResult {
  return { content: JSON.stringify(value, null, 2), metadata }
}

export function requireRunDir(config: ToolConfig, runId: unknown): string {
  if (typeof runId !== "string") throw new Error("run_id is required")
  const dir = runDirFor(config.workspaceRoot, runId)
  if (!existsSync(dir)) throw new Error(`run_id not found: ${runId} (${dir})`)
  return dir
}

export function requireFile(dir: string, name: string): string {
  const path = resolve(dir, name)
  if (!existsSync(path)) throw new Error(`missing file: ${path}`)
  return path
}

/** Accept a bare filename, an absolute path, or a project-relative path, but never escape the run directory. */
export function resolveRunFile(runDir: string, value: string, projectDir?: string): string {
  const candidates = isAbsolute(value)
    ? [resolve(value)]
    : [resolve(runDir, value), ...(projectDir ? [resolve(projectDir, value)] : [])]
  const safe = candidates.filter((path) => {
    const rel = relative(runDir, path)
    return !rel.startsWith("..") && !isAbsolute(rel) && !rel.split(sep).includes("..")
  })
  if (safe.length === 0) throw new Error(`path escapes run directory: ${value}`)
  return safe.find((path) => existsSync(path)) ?? safe[0]
}

export function runFiles(runDir: string): string[] {
  try {
    return readdirSync(runDir, { withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => entry.name)
      .sort()
  } catch {
    return []
  }
}

export function pythonEnv(config: ToolConfig): NodeJS.ProcessEnv {
  return {
    ...process.env,
    CLAUDE_SKILL_DIR: config.upstreamSkillDir,
    PYTHONDONTWRITEBYTECODE: "1",
  }
}

export function asString(value: unknown, name: string, required = true): string | undefined {
  if (value === undefined || value === null || value === "") {
    if (required) throw new Error(`${name} is required`)
    return undefined
  }
  if (typeof value !== "string") throw new Error(`${name} must be a string`)
  return value
}

export function asBoolean(value: unknown, name: string): boolean {
  if (value === undefined || value === null) return false
  if (typeof value !== "boolean") throw new Error(`${name} must be a boolean`)
  return value
}
