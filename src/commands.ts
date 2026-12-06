import { buildHumanizePrompt, parseCommandInput, type PromptContext } from "./prompt.ts"

export const COMMAND_NAME = "humanize-korean"
export const COMMAND_DESCRIPTION = "한글 AI 티 제거 (light/standard/heavy). 옵션: --strict, --genre <essay|column|report|blog|abstract>, --strength <보수|기본|적극>"

export async function registerCommand(ctx: any, context: PromptContext): Promise<void> {
  await ctx.command.transform((editor: any) => {
    editor.add({
      name: COMMAND_NAME,
      description: COMMAND_DESCRIPTION,
      execute: async ({ sessionID, prompt, delivery }: any) => {
        const parsed = parseCommandInput(prompt.text ?? "")
        await ctx.session.prompt({
          ...prompt,
          sessionID,
          delivery,
          text: buildHumanizePrompt(parsed.text, parsed.options, context),
        })
      },
    })
  })
}
