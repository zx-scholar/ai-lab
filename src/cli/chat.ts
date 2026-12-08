#!/usr/bin/env node
import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { stdin, stdout } from 'node:process'
import readline from 'node:readline/promises'
import OpenAI from 'openai'
import { getEnv } from '../config.js'
import { getClient, getModel } from '../llm/client.js'
import { CostMeter } from '../llm/cost.js'

type Msg = { role: 'system' | 'user' | 'assistant'; content: string }

const SYSTEM_PROMPT = readFileSync(path.resolve(import.meta.dirname, '../prompts/system.md'), 'utf8').trim()

/** 字符数预算裁剪：保留 system，从最早的对白开始丢，至少留最近两轮 */
function trimHistory(history: Msg[], maxChars = 60_000): Msg[] {
  const system = history[0]
  const rest = system ? history.slice(1) : history
  let total = rest.reduce((sum, m) => sum + m.content.length, 0)
  let start = 0
  while (total > maxChars && rest.length - start > 2) {
    total -= rest[start]?.content.length ?? 0
    start += 1
  }
  return system ? [system, ...rest.slice(start)] : rest.slice(start)
}

async function streamTurn(history: Msg[], meter: CostMeter): Promise<string> {
  const env = getEnv()
  const stream = await getClient().chat.completions.create({
    model: getModel(),
    messages: history as Parameters<ReturnType<typeof getClient>['chat']['completions']['create']>[0]['messages'],
    temperature: env.LLM_TEMPERATURE,
    ...(env.LLM_MAX_TOKENS ? { max_tokens: env.LLM_MAX_TOKENS } : {}),
    stream: true,
    stream_options: { include_usage: true },
  })

  let text = ''
  for await (const chunk of stream) {
    const delta = chunk.choices[0]?.delta?.content
    if (delta) {
      text += delta
      stdout.write(delta)
    }
    if (chunk.usage) {
      meter.add(chunk.usage.prompt_tokens, chunk.usage.completion_tokens)
    }
  }
  return text
}

function printError(error: unknown): void {
  if (error instanceof OpenAI.APIError) {
    const hint =
      error.status === 401
        ? 'API key 无效，检查 .env 里的 LLM_API_KEY'
        : error.status === 403
          ? '这个 key 没有该模型权限，或账户欠费'
          : error.status === 404
            ? '模型名或 LLM_BASE_URL 不对，注意百炼要带 /compatible-mode/v1'
            : error.status === 429
              ? '触发限流，等一两分钟或换个模型'
              : ''
    stdout.write(`\n[错误] HTTP ${error.status} ${error.message}${hint ? `\n[提示] ${hint}` : ''}\n`)
    return
  }
  if (error instanceof Error && /ENOTFOUND|ECONNREFUSED|ETIMEDOUT|fetch failed|timeout/i.test(error.message)) {
    stdout.write(`\n[错误] 网络不通：${error.message}\n[提示] 检查 baseURL、公司代理或系统代理设置\n`)
    return
  }
  stdout.write(`\n[错误] ${String(error)}\n`)
}

function printUsage(): void {
  stdout.write(
    [
      '用法：',
      '  pnpm chat                 进入多轮对话',
      '  pnpm chat "一句话问题"      单轮问答后退出',
      '',
      '对话内命令：',
      '  /reset          清空上下文（保留 system）',
      '  /system <文本>  替换 system 提示词',
      '  /history        查看上下文条数与字符数',
      '  /cost           查看累计 token 与费用',
      '  /save <路径>    把整段对话存成 JSON',
      '  /help           显示这份帮助',
      '  /exit           退出',
      '',
    ].join('\n'),
  )
}

function printBanner(): void {
  const env = getEnv()
  stdout.write([`ai-lab · ${env.LLM_MODEL}`, `base: ${env.LLM_BASE_URL}`, '输入 /help 看命令，Ctrl+C 退出', ''].join('\n'))
}

async function repl(): Promise<void> {
  const rl = readline.createInterface({ input: stdin, output: stdout })
  const meter = new CostMeter(getModel())
  let history: Msg[] = [{ role: 'system', content: SYSTEM_PROMPT }]

  rl.on('SIGINT', () => {
    rl.close()
    stdout.write('\n')
    process.exit(0)
  })

  printBanner()

  for (;;) {
    let line: string
    try {
      line = (await rl.question('\n你 > ')).trim()
    } catch {
      break
    }
    if (!line) continue

    if (line.startsWith('/')) {
      const [command, ...rest] = line.split(/\s+/)
      const argument = rest.join(' ').trim()

      switch (command) {
        case '/exit':
        case '/quit':
          rl.close()
          stdout.write(`\n本次会话：${meter.oneLine()}\n`)
          return
        case '/reset':
          history = [{ role: 'system', content: SYSTEM_PROMPT }]
          stdout.write('[已清空上下文]')
          break
        case '/system':
          if (!argument) {
            stdout.write('[用法] /system 你想要的角色描述')
            break
          }
          history[0] = { role: 'system', content: argument }
          stdout.write('[system 已替换]')
          break
        case '/history': {
          const turns = history.slice(1)
          const chars = turns.reduce((n, m) => n + m.content.length, 0)
          stdout.write(`[上下文] ${turns.length} 条，${chars.toLocaleString()} 字符`)
          break
        }
        case '/cost':
          stdout.write(meter.report())
          break
        case '/save': {
          if (!argument) {
            stdout.write('[用法] /save ./transcripts/session.json')
            break
          }
          const file = path.resolve(argument)
          writeFileSync(file, JSON.stringify({ model: getModel(), history }, null, 2), 'utf8')
          stdout.write(`[已保存] ${file}`)
          break
        }
        case '/help':
          printUsage()
          break
        default:
          stdout.write(`[未知命令] ${command}，输入 /help 看列表`)
      }
      continue
    }

    history.push({ role: 'user', content: line })
    history = trimHistory(history)

    stdout.write('\nAI > ')
    const started = performance.now()
    try {
      const answer = await streamTurn(history, meter)
      history.push({ role: 'assistant', content: answer })
      stdout.write(`\n[${((performance.now() - started) / 1000).toFixed(1)}s] ${meter.oneLine()}`)
    } catch (error) {
      printError(error)
    }
  }

  rl.close()
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2)
  const first = argv[0]

  if (first === '--help' || first === '-h') {
    printUsage()
    return
  }

  const question = argv.join(' ').trim()
  if (!question) {
    await repl()
    return
  }

  const meter = new CostMeter(getModel())
  const history: Msg[] = [
    { role: 'system', content: SYSTEM_PROMPT },
    { role: 'user', content: question },
  ]
  const started = performance.now()
  try {
    await streamTurn(history, meter)
    stdout.write(`\n\n[${((performance.now() - started) / 1000).toFixed(1)}s] ${meter.oneLine()}\n`)
  } catch (error) {
    printError(error)
    process.exitCode = 1
  }
}

await main()
