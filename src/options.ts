import { isAbsolute, normalize, resolve } from "node:path"

export interface HumanizeOptions {
  python: string
  workspace: string
  model?: string
  strict: boolean
}

export const DEFAULT_WORKSPACE = "_workspace"

function asString(value: unknown, fallback: string): string {
  return typeof value === "string" && value.trim() ? value.trim() : fallback
}

export function parseOptions(raw: Readonly<Record<string, unknown>> = {}): HumanizeOptions {
  return {
    python: asString(raw.python, "python3"),
    workspace: asString(raw.workspace, DEFAULT_WORKSPACE),
    model: typeof raw.model === "string" && raw.model.trim() ? raw.model.trim() : undefined,
    strict: raw.strict === true,
  }
}

/** Absolute workspace paths are kept; relative ones resolve from the project directory. */
export function resolveWorkspace(projectDir: string, workspace: string): string {
  const root = isAbsolute(workspace) ? normalize(workspace) : resolve(projectDir, workspace)
  return root
}

export function workspacePath(projectDir: string, options: HumanizeOptions): string {
  return resolveWorkspace(projectDir, options.workspace)
}

export interface ModelRef {
  providerID: string
  id: string
}

/** `provider/model` (optionally `provider/model#variant` is not supported by agents). */
export function parseModelRef(value: string): ModelRef | undefined {
  const trimmed = value.trim()
  const slash = trimmed.indexOf("/")
  if (slash <= 0 || slash === trimmed.length - 1) return undefined
  const providerID = trimmed.slice(0, slash)
  const id = trimmed.slice(slash + 1)
  if (!providerID || !id) return undefined
  return { providerID, id }
}
