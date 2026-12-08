import OpenAI from 'openai'
import { getEnv } from '../config.js'

let instance: OpenAI | undefined

export function getModel(): string {
  return getEnv().LLM_MODEL
}

/**
 * 用 OpenAI SDK 连任意 OpenAI 兼容接口（DeepSeek / 百炼 / 智谱 / 火山方舟都行），
 * 靠 LLM_BASE_URL 切换，不用为每家供应商装一个 SDK。
 */
export function getClient(): OpenAI {
  if (!instance) {
    const env = getEnv()
    instance = new OpenAI({
      apiKey: env.LLM_API_KEY,
      baseURL: env.LLM_BASE_URL,
      timeout: env.LLM_TIMEOUT_MS,
      maxRetries: 2,
    })
  }
  return instance
}
