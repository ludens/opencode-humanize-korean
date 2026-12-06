import { createHash } from "node:crypto"
import { existsSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { upstreamScript } from "../paths.ts"
import { formatPythonFailure, parseTrailingJson, runPython } from "../python.ts"
import {
  asString,
  jsonResult,
  pythonEnv,
  requireFile,
  requireRunDir,
  type HumanizeTool,
  type ToolConfig,
} from "./common.ts"

function sha256(path: string): string {
  return createHash("sha256").update(readFileSync(path)).digest("hex")
}

interface Step {
  name: string
  script: string
  args: string[]
}

export function restoreTool(config: ToolConfig): HumanizeTool {
  return {
    name: "humanize_restore",
    description:
      "Run the deterministic restoration passes on final.md: modality restore, injected-comma strip, and lexical restore. Idempotent; reports restored and held counts.",
    input: {
      type: "object",
      properties: { run_id: { type: "string" } },
      required: ["run_id"],
      additionalProperties: false,
    },
    async execute(input, context) {
      const runId = asString(input.run_id, "run_id") as string
      const runDir = requireRunDir(config, runId)
      const before = requireFile(runDir, "01_input.txt")
      const after = requireFile(runDir, "final.md")
      const hashBefore = sha256(after)
      const diagnosisPath = join(runDir, "02_diagnosis.md")
      const allCommas =
        existsSync(diagnosisPath) && /\bC-11\b/.test(readFileSync(diagnosisPath, "utf8"))

      const steps: Step[] = [
        {
          name: "restore_modality",
          script: upstreamScript("restore_modality.py"),
          args: ["--before", before, "--after", after, "--out", after, "--json"],
        },
        {
          name: "strip_injected_commas",
          script: upstreamScript("strip_injected_commas.py"),
          args: [
            "--before",
            before,
            "--after",
            after,
            "--out",
            after,
            "--json",
            ...(allCommas ? ["--all"] : []),
          ],
        },
        {
          name: "lexical_restore",
          script: upstreamScript("lexical_layer.py"),
          args: ["restore", "--before", before, "--after", after, "--out", after, "--json"],
        },
      ]

      const reports: unknown[] = []
      for (const step of steps) {
        const result = await runPython({
          python: config.python,
          script: step.script,
          args: step.args,
          cwd: config.projectDir,
          env: pythonEnv(config),
          signal: context.signal,
        })
        if (result.code !== 0) {
          return jsonResult({
            ok: false,
            run_id: runId,
            failed_step: step.name,
            error: formatPythonFailure(result),
            reports,
          })
        }
        reports.push({ step: step.name, report: parseTrailingJson(result.stderr) ?? null })
      }

      const hashAfter = sha256(after)
      return jsonResult(
        {
          ok: true,
          run_id: runId,
          final_path: join(runDir, "final.md"),
          changed: hashBefore !== hashAfter,
          all_commas: allCommas,
          reports,
        },
        { run_id: runId, changed: hashBefore !== hashAfter },
      )
    },
  }
}
