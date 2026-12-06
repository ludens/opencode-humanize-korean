import { readFileSync } from "node:fs"
import { assertGenre } from "../genre.ts"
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

interface GateReport {
  change_rate?: { rate?: number; scope?: string; verdict?: string }
  s1_targets?: unknown
  antithesis?: unknown
  golden?: unknown
  sentence_touch?: unknown
  numbers_dropped?: unknown
  modality?: unknown
  gate?: { verdict?: string; exit_code?: number }
}

function gateNote(code: number): string {
  switch (code) {
    case 0:
      return "converged: adopt the rewritten text"
    case 1:
      return "warning: report the failing axis and consider finalize"
    case 2:
      return "abort: do NOT adopt the rewritten text; roll back and rerun once"
    default:
      return "undecidable: check the input files and rerun the gate"
  }
}

export function gateTool(config: ToolConfig): HumanizeTool {
  return {
    name: "humanize_gate",
    description:
      "Run the deterministic structure gate on 01_input.txt vs final.md. Returns exit code, change rate, grade axes and whether the rewrite may be adopted.",
    input: {
      type: "object",
      properties: {
        run_id: { type: "string" },
        genre: { type: "string", enum: ["essay", "column", "report", "blog", "abstract"] },
      },
      required: ["run_id"],
      additionalProperties: false,
    },
    async execute(input, context) {
      const runId = asString(input.run_id, "run_id") as string
      const genre = assertGenre(input.genre)
      const runDir = requireRunDir(config, runId)
      const before = requireFile(runDir, "01_input.txt")
      const after = requireFile(runDir, "final.md")

      const result = await runPython({
        python: config.python,
        script: upstreamScript("verify_gates.py"),
        args: ["--before", before, "--after", after, "--genre", genre, "--json"],
        cwd: config.projectDir,
        env: pythonEnv(config),
        signal: context.signal,
      })

      const report = (parseTrailingJson(result.stdout) ?? {}) as GateReport
      const code = result.code
      const grade = /^grade:\s*([A-D])\b/m.exec(readFileSync(after, "utf8"))?.[1]
      if (code !== 0 && code !== 1 && code !== 2 && code !== 3) {
        return jsonResult({
          ok: false,
          run_id: runId,
          exit_code: code,
          error: formatPythonFailure(result),
        })
      }

      return jsonResult(
        {
          ok: code !== 2,
          run_id: runId,
          exit_code: code,
          adopt: code !== 2,
          note: gateNote(code),
          grade,
          change_rate: report.change_rate,
          s1_targets: report.s1_targets,
          antithesis: report.antithesis,
          golden: report.golden,
          sentence_touch: report.sentence_touch,
          numbers_dropped: report.numbers_dropped,
          modality: report.modality,
          verdict: report.gate?.verdict,
          stdout: report.gate ? undefined : result.stdout.trim(),
        },
        { run_id: runId, exit_code: code },
      )
    },
  }
}
