import { existsSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { upstreamScript } from "../paths.ts"
import { formatPythonFailure, runPython, tailLines } from "../python.ts"
import {
  asString,
  jsonResult,
  pythonEnv,
  requireFile,
  requireRunDir,
  type HumanizeTool,
  type ToolConfig,
} from "./common.ts"

export function reassembleTool(config: ToolConfig): HumanizeTool {
  return {
    name: "humanize_reassemble",
    description:
      "Heavy path only: merge rewritten chunk files with passthrough sections into 03_reassembled.md and report the character reconciliation.",
    input: {
      type: "object",
      properties: { run_id: { type: "string" } },
      required: ["run_id"],
      additionalProperties: false,
    },
    async execute(input, context) {
      const runId = asString(input.run_id, "run_id") as string
      const runDir = requireRunDir(config, runId)
      requireFile(runDir, "chunk_manifest.json")

      const result = await runPython({
        python: config.python,
        script: upstreamScript("reassemble_chunks.py"),
        args: ["--run-dir", runDir],
        cwd: config.projectDir,
        env: pythonEnv(config),
        signal: context.signal,
      })
      if (result.code !== 0) {
        return jsonResult({
          ok: false,
          run_id: runId,
          exit_code: result.code,
          error: formatPythonFailure(result),
        })
      }

      const outputPath = join(runDir, "03_reassembled.md")
      if (!existsSync(outputPath)) {
        return jsonResult({ ok: false, run_id: runId, error: `missing reassembled output: ${outputPath}` })
      }
      const text = readFileSync(outputPath, "utf8")
      return jsonResult(
        {
          ok: true,
          run_id: runId,
          output_path: outputPath,
          chars: text.length,
          stdout: tailLines(result.stdout, 20),
        },
        { run_id: runId, chars: text.length },
      )
    },
  }
}
