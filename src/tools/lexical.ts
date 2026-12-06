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

const MODES = ["hints", "restore"] as const
type Mode = (typeof MODES)[number]

export function lexicalTool(config: ToolConfig): HumanizeTool {
  return {
    name: "humanize_lexical",
    description:
      "Lexical layer: mode=hints lists context-sensitive vocabulary checks for 01_input.txt; mode=restore reverts newly injected 2-point lexicon words in final.md.",
    input: {
      type: "object",
      properties: {
        run_id: { type: "string" },
        mode: { type: "string", enum: [...MODES] },
        genre: { type: "string", enum: ["essay", "column", "report", "blog", "abstract"] },
      },
      required: ["run_id", "mode"],
      additionalProperties: false,
    },
    async execute(input, context) {
      const runId = asString(input.run_id, "run_id") as string
      const mode = asString(input.mode, "mode") as Mode
      if (!MODES.includes(mode)) throw new Error(`invalid mode: ${mode} (allowed: ${MODES.join(", ")})`)
      const genre = assertGenre(input.genre)
      const runDir = requireRunDir(config, runId)

      if (mode === "hints") {
        const inputPath = requireFile(runDir, "01_input.txt")
        const result = await runPython({
          python: config.python,
          script: upstreamScript("lexical_layer.py"),
          args: ["hints", "--input", inputPath, "--genre", genre, "--json"],
          cwd: config.projectDir,
          env: pythonEnv(config),
          signal: context.signal,
        })
        if (result.code !== 0) {
          return jsonResult({ ok: false, run_id: runId, exit_code: result.code, error: formatPythonFailure(result) })
        }
        return jsonResult({ ok: true, run_id: runId, mode, hints: parseTrailingJson(result.stdout) ?? [] })
      }

      const before = requireFile(runDir, "01_input.txt")
      const after = requireFile(runDir, "final.md")
      const result = await runPython({
        python: config.python,
        script: upstreamScript("lexical_layer.py"),
        args: ["restore", "--before", before, "--after", after, "--out", after, "--json"],
        cwd: config.projectDir,
        env: pythonEnv(config),
        signal: context.signal,
      })
      if (result.code !== 0) {
        return jsonResult({ ok: false, run_id: runId, exit_code: result.code, error: formatPythonFailure(result) })
      }
      return jsonResult({ ok: true, run_id: runId, mode, report: parseTrailingJson(result.stderr) ?? null })
    },
  }
}
