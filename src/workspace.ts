import { randomBytes } from "node:crypto"
import { existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs"
import { join, resolve, sep } from "node:path"

export const RUN_ID_PATTERN = /^[A-Za-z0-9._-]+$/

export function assertRunId(runId: string): string {
  if (!runId || runId.length > 128 || !RUN_ID_PATTERN.test(runId)) {
    throw new Error(`invalid run_id: ${JSON.stringify(runId)} (allowed: A-Z a-z 0-9 . _ -)`)
  }
  if (runId === "." || runId === "..") throw new Error(`invalid run_id: ${runId}`)
  return runId
}

export function runDirFor(workspaceRoot: string, runId: string): string {
  const root = resolve(workspaceRoot)
  const dir = resolve(root, assertRunId(runId))
  if (dir !== root && !dir.startsWith(root + sep)) throw new Error(`run_id escapes workspace: ${runId}`)
  return dir
}

export function localDatePrefix(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, "0")
  const d = String(date.getDate()).padStart(2, "0")
  return `${y}-${m}-${d}`
}

function nextSequence(workspaceRoot: string, prefix: string): number {
  if (!existsSync(workspaceRoot)) return 1
  const pattern = new RegExp(`^${prefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}-(\\d{3})(?:-|$)`)
  let max = 0
  for (const entry of readdirSync(workspaceRoot, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue
    const match = pattern.exec(entry.name)
    if (match) max = Math.max(max, Number(match[1]))
  }
  return max + 1
}

export interface AllocateOptions {
  date?: Date
  tag?: string
}

/**
 * Allocate `YYYY-MM-DD-NNN-TAG` with an exclusive mkdir.
 * On a collision the next sequence number is tried, so concurrent sessions never share a run directory.
 */
export function allocateRunId(workspaceRoot: string, options: AllocateOptions = {}): string {
  const date = options.date ?? new Date()
  const prefix = localDatePrefix(date)
  mkdirSync(workspaceRoot, { recursive: true })
  let sequence = nextSequence(workspaceRoot, prefix)
  for (let attempt = 0; attempt < 1000; attempt++, sequence++) {
    const tag = options.tag ?? randomBytes(2).toString("hex")
    const runId = `${prefix}-${String(sequence).padStart(3, "0")}-${tag}`
    try {
      mkdirSync(join(workspaceRoot, runId))
      return runId
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error
    }
  }
  throw new Error(`could not allocate a run directory under ${workspaceRoot}`)
}

export function writeInput(runDir: string, text: string): string {
  const path = join(runDir, "01_input.txt")
  writeFileSync(path, text, "utf8")
  return path
}
