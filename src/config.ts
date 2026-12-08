import { config } from 'dotenv'
import { z } from 'zod'

config({ quiet: true })

const EnvSchema = z.object({
  LLM_API_KEY: z.string().min(1),
  LLM_BASE_URL: z.string().min(1).default('https://api.deepseek.com/v1'),
  LLM_MODEL: z.string().min(1).default('deepseek-chat'),
  LLM_TEMPERATURE: z.coerce.number().min(0).max(2).default(0.7),
  LLM_MAX_TOKENS: z.coerce.number().int().positive().optional(),
  LLM_TIMEOUT_MS: z.coerce.number().int().positive().default(60_000),
})

export type Env = z.infer<typeof EnvSchema>

let cached: Env | undefined

/** 懒加载：只有真的要调模型时才校验，--help 之类不依赖配置 */
export function getEnv(): Env {
  if (cached) return cached

  if (!process.env.LLM_API_KEY) {
    console.error(
      [
        '没读到 LLM_API_KEY。',
        '在项目根目录执行： Copy-Item .env.example .env',
        '然后打开 .env 填上 key（DeepSeek、百炼、智谱、火山方舟任选一家）。',
      ].join('\n'),
    )
    process.exit(1)
  }

  const parsed = EnvSchema.safeParse(process.env)
  if (!parsed.success) {
    const lines = parsed.error.issues
      .map((issue) => `  - ${issue.path.join('.') || '(根)'}: ${issue.message}`)
      .join('\n')
    console.error(`环境变量格式不对：\n${lines}`)
    process.exit(1)
  }

  cached = parsed.data
  return cached
}
