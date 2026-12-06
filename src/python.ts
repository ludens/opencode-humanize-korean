import { execFile } from "node:child_process"
import { readFileSync } from "node:fs"
import { promisify } from "node:util"

const execFileAsync = promisify(execFile)

export interface PythonRun {
  python: string
  script: string
  args: string[]
  cwd: string
  env?: NodeJS.ProcessEnv
  signal?: AbortSignal
}

export interface PythonResult {
  code: number
  stdout: string
  stderr: string
  script: string
  args: string[]
}

export class PythonMissingError extends Error {
  constructor(python: string) {
    super(`python executable not found: ${python}. Install Python 3 or set the plugin option "python".`)
    this.name = "PythonMissingError"
  }
}

export async function runPython(run: PythonRun): Promise<PythonResult> {
  try {
    const result = await execFileAsync(run.python, [run.script, ...run.args], {
      cwd: run.cwd,
      env: run.env,
      signal: run.signal,
      encoding: "utf8",
      maxBuffer: 32 * 1024 * 1024,
    })
    return { code: 0, stdout: result.stdout, stderr: result.stderr, script: run.script, args: run.args }
  } catch (error) {
    const failure = error as NodeJS.ErrnoException & {
      code?: string | number
      stdout?: string
      stderr?: string
    }
    if (failure.code === "ENOENT") throw new PythonMissingError(run.python)
    if (typeof failure.code === "number") {
      return {
        code: failure.code,
        stdout: failure.stdout ?? "",
        stderr: failure.stderr ?? "",
        script: run.script,
        args: run.args,
      }
    }
    throw error
  }
}

export function tailLines(text: string, count = 20): string {
  const lines = text.replace(/\r\n/g, "\n").trimEnd().split("\n")
  return lines.slice(-count).join("\n")
}

/** Human-readable failure with exit code, stderr tail and args. Never includes the environment. */
export function formatPythonFailure(result: PythonResult): string {
  const lines = [
    `script failed: ${result.script}`,
    `exit_code: ${result.code}`,
    `args: ${result.args.join(" ")}`,
    "stderr (last 20 lines):",
    tailLines(result.stderr) || "(empty)",
  ]
  return lines.join("\n")
}

export function readJsonFile(path: string): unknown {
  return JSON.parse(readFileSync(path, "utf8"))
}

/** Parse the last JSON object/array in a stream that may contain human-readable lines before it. */
export function parseTrailingJson(text: string): unknown {
  const trimmed = text.trimEnd()
  for (let index = trimmed.lastIndexOf("{"); index >= 0; index = trimmed.lastIndexOf("{", index - 1)) {
    try {
      return JSON.parse(trimmed.slice(index))
    } catch {
      // keep scanning towards the start
    }
  }
  return undefined
}
