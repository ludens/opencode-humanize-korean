import { existsSync } from "node:fs"
import { parseModelRef } from "./options.ts"
import { upstreamAgentFile } from "./paths.ts"
import { loadAgentPrompt, type AdapterPaths } from "./prompt.ts"

export interface AgentSpec {
  id: string
  description: string
}

export const AGENT_SPECS: readonly AgentSpec[] = [
  {
    id: "humanize-monolith",
    description: "한글 AI 티를 제거하는 단일 호출 윤문 에이전트. light·standard·heavy 공용.",
  },
  {
    id: "humanize-diagnostician",
    description: "정밀 경로 1단계. 글을 지배하는 AI 티 패턴 3~6개를 taxonomy ID로 진단한다.",
  },
  {
    id: "humanize-finalizer",
    description: "정밀 경로 마지막 단계. 원문과 윤문본을 대조해 의미 보존·자연성을 판정하고 국소 보정한다.",
  },
]

export interface AgentRegistrationOptions {
  paths: AdapterPaths
  model?: string
}

export async function registerAgents(ctx: any, options: AgentRegistrationOptions): Promise<void> {
  const model = options.model ? parseModelRef(options.model) : undefined
  await ctx.agent.transform((editor: any) => {
    for (const spec of AGENT_SPECS) {
      const path = upstreamAgentFile(spec.id)
      if (!existsSync(path)) continue
      const prompt = loadAgentPrompt(path, options.paths)
      editor.update(spec.id, (agent: any) => {
        agent.mode = "subagent"
        agent.description = spec.description
        agent.system = prompt.adapted
        if (model) agent.model = model
      })
    }
  })
}
