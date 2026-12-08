import { readFileSync } from 'node:fs'
import path from 'node:path'

/** 每百万 token 的单价 */
export interface UnitPrice {
  prompt: number
  completion: number
  currency?: string
}

export type PriceTable = Record<string, UnitPrice>

function loadPrices(): PriceTable {
  try {
    const file = path.resolve(import.meta.dirname, '../../pricing.json')
    const raw: unknown = JSON.parse(readFileSync(file, 'utf8'))
    if (!raw || typeof raw !== 'object') return {}

    const table: PriceTable = {}
    for (const [model, value] of Object.entries(raw as Record<string, unknown>)) {
      if (model.startsWith('_')) continue
      if (
        value &&
        typeof value === 'object' &&
        typeof (value as UnitPrice).prompt === 'number' &&
        typeof (value as UnitPrice).completion === 'number'
      ) {
        table[model] = value as UnitPrice
      }
    }
    return table
  } catch {
    return {}
  }
}

export class CostMeter {
  private promptTokens = 0
  private completionTokens = 0
  private calls = 0
  private usageSeen = false
  private readonly prices: PriceTable = loadPrices()

  constructor(private readonly model: string) {}

  add(promptTokens: number, completionTokens: number): void {
    this.calls += 1
    this.usageSeen = true
    this.promptTokens += promptTokens
    this.completionTokens += completionTokens
  }

  private get cost(): number | undefined {
    const price = this.prices[this.model]
    if (!price) return undefined
    return (this.promptTokens / 1e6) * price.prompt + (this.completionTokens / 1e6) * price.completion
  }

  /** 单行摘要，每轮结束打一行 */
  oneLine(): string {
    if (!this.usageSeen) {
      return 'token 用量未返回（该供应商可能不支持 stream_options.include_usage）'
    }
    const cost = this.cost
    const money = cost === undefined ? '单价未配置' : `¥${cost.toFixed(4)}`
    return `token ↑${this.promptTokens.toLocaleString()} ↓${this.completionTokens.toLocaleString()} · ${money}`
  }

  report(): string {
    const cost = this.cost
    return [
      `模型        ${this.model}`,
      `调用次数    ${this.calls}`,
      `输入 token  ${this.promptTokens.toLocaleString()}`,
      `输出 token  ${this.completionTokens.toLocaleString()}`,
      `估算费用    ${cost === undefined ? '未配置单价，在 pricing.json 里按官方定价页填' : `¥${cost.toFixed(4)}`}`,
    ].join('\n')
  }
}
