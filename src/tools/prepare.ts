import { existsSync } from "node:fs"
import { join } from "node:path"
import { assertGenre } from "../genre.ts"
import { upstreamScript } from "../paths.ts"
import { formatPythonFailure, readJsonFile, runPython } from "../python.ts"
import { allocateRunId, assertRunId, runDirFor, writeInput } from "../workspace.ts"
import {
  asBoolean,
  asString,
  jsonResult,
  pythonEnv,
  requireFile,
  requireRunDir,
  resolveRunFile,
  runFiles,
  type HumanizeTool,
  type ToolConfig,
} from "./common.ts"

interface MetricsShape {
  version?: string
  genre?: string
  char_count?: number
  risk_band?: string
  risk_score?: number
  route_hint?: string
  route_reason?: string
  route_signals?: unknown
  metrics?: unknown
  error?: unknown
}

function summarizeMetrics(metrics: MetricsShape): Record<string, unknown> {
  return {
    version: metrics.version,
    genre: metrics.genre,
    char_count: metrics.char_count,
    risk_band: metrics.risk_band,
    risk_score: metrics.risk_score,
    route_hint: metrics.route_hint,
    route_reason: metrics.route_reason,
    route_signals: metrics.route_signals,
    metrics: metrics.metrics,
    error: metrics.error,
  }
}

function summarizeManifest(manifest: unknown): unknown {
  if (!manifest || typeof manifest !== "object") return undefined
  const record = manifest as Record<string, unknown>
  const chunks = Array.isArray(record.chunks) ? record.chunks : undefined
  if (!chunks) return record
  return {
    ...record,
    chunks: chunks.map((chunk) => {
      const item = (chunk ?? {}) as Record<string, unknown>
      return {
        index: item.index ?? item.idx ?? item.n,
        passthrough: item.passthrough,
        input_file: item.input_file,
        rewritten_file: item.rewritten_file,
      }
    }),
  }
}

export function prepareTool(config: ToolConfig): HumanizeTool {
  return {
    name: "humanize_prepare",
    description:
      "Create or reuse a humanize run directory, save the Korean input, and run the upstream metrics shim. Returns run_id, route_hint and the combined input path.",
    input: {
      type: "object",
      properties: {
        text: { type: "string", description: "Korean text to humanize. Required for a new run." },
        genre: { type: "string", enum: ["essay", "column", "report", "blog", "abstract"] },
        diagnosis: {
          type: "string",
          description: "Optional diagnosis file inside the run directory (02_diagnosis.md) to prepend.",
        },
        chunk: { type: "boolean", description: "Heavy path only: let the shim split long input into chunks." },
        run_id: { type: "string", description: "Existing run id to reuse (for diagnosis merge or re-chunking)." },
      },
      additionalProperties: false,
    },
    async execute(input, context) {
      const genre = assertGenre(input.genre)
      const text = asString(input.text, "text", false)
      const chunk = asBoolean(input.chunk, "chunk")
      const runIdInput = asString(input.run_id, "run_id", false)

      let runId: string
      if (runIdInput) {
        runId = assertRunId(runIdInput)
        const dir = requireRunDir(config, runId)
        if (text !== undefined) {
          const inputPath = join(dir, "01_input.txt")
          if (existsSync(inputPath)) {
            throw new Error("text with an existing run_id is ambiguous; omit text to reuse 01_input.txt")
          }
          writeInput(dir, text)
        }
      } else {
        if (text === undefined) throw new Error("text is required for a new run")
        runId = allocateRunId(config.workspaceRoot)
        writeInput(runDirFor(config.workspaceRoot, runId), text)
      }

      const runDir = requireRunDir(config, runId)
      requireFile(runDir, "01_input.txt")
      const diagnosis = asString(input.diagnosis, "diagnosis", false)
      const args = ["--run-dir", runDir, "--genre", genre]
      if (diagnosis) {
        const diagnosisPath = resolveRunFile(runDir, diagnosis, config.projectDir)
        if (!existsSync(diagnosisPath)) throw new Error(`diagnosis file not found: ${diagnosisPath}`)
        args.push("--diagnosis", diagnosisPath)
      }
      if (chunk) args.push("--chunk")

      const result = await runPython({
        python: config.python,
        script: upstreamScript("prepare_monolith_input.py"),
        args,
        cwd: config.projectDir,
        env: pythonEnv(config),
        signal: context.signal,
      })

      const files = runFiles(runDir)
      if (result.code !== 0) {
        return jsonResult({
          ok: false,
          run_id: runId,
          exit_code: result.code,
          error: formatPythonFailure(result),
          files,
        })
      }

      const metricsPath = join(runDir, "00_metrics.json")
      const metrics = existsSync(metricsPath) ? (readJsonFile(metricsPath) as MetricsShape) : {}
      const manifestPath = join(runDir, "chunk_manifest.json")
      const manifest = existsSync(manifestPath) ? readJsonFile(manifestPath) : undefined
      const combinedPath = chunk
        ? manifestPath
        : join(runDir, "01_input_with_metrics.txt")

      return jsonResult(
        {
          ok: true,
          run_id: runId,
          run_dir: runDir,
          route_hint: metrics.route_hint ?? "standard",
          degraded: Boolean(metrics.error),
          metrics: summarizeMetrics(metrics),
          input_path: combinedPath,
          chunk_manifest: summarizeManifest(manifest),
          files,
        },
        { run_id: runId, route_hint: metrics.route_hint ?? "standard" },
      )
    },
  }
}
