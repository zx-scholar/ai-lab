# ai-lab

[![ci](https://github.com/zx-scholar/ai-lab/actions/workflows/ci.yml/badge.svg)](https://github.com/zx-scholar/ai-lab/actions/workflows/ci.yml)

一个只做一件事的最小工程：**用一套 OpenAI 兼容客户端，把「调模型」这件事跑通，再往上长 RAG 和 Agent**。

对应 8 周方案的第 1 周。当前实现：多轮流式对话、上下文裁剪、token 与费用统计、单轮问答模式。

## 快速开始

```powershell
cd E:\AcodeStorage\ai-lab
Copy-Item .env.example .env
# 打开 .env，填 LLM_API_KEY（DeepSeek / 百炼 / 智谱 / 火山方舟任选一家）
pnpm chat
```

单轮问答（适合挂到脚本里）：

```powershell
pnpm chat "用三句话解释 RAG 的召回和重排有什么区别"
```

## 目录

```
ai-lab/
├─ src/
│  ├─ config.ts          # .env 校验，懒加载，--help 不依赖配置
│  ├─ llm/
│  │  ├─ client.ts       # OpenAI 兼容客户端，靠 baseURL 切供应商
│  │  └─ cost.ts         # token 累计 + 按单价折算费用
│  ├─ prompts/system.md  # 默认 system 提示词，改这里立刻生效
│  └─ cli/chat.ts        # 第 1 周产出：流式多轮 CLI
├─ evals/
│  └─ cases.example.jsonl # 第 4 周评测集样例
├─ pricing.json          # 每百万 token 单价，自己按官方定价页填
├─ .env.example
└─ tsconfig.json
```

## 第 1 周的验收清单

跑完下面四条，第 1 周就算过：

1. `pnpm chat` 进入对话，连续问三轮相关问题，AI 能记住上文（说明 history 生效）。
2. 中途 `/reset`，再问同样的问题，AI 不再引用上文（说明清空生效）。
3. `/cost` 能看到输入/输出 token 数；把 `pricing.json` 填上单价后，同一命令能看到金额。
4. `pnpm chat "..."` 单轮模式输出后自动退出，退出码为 0。

## 这个骨架在 8 周里的位置

| 周 | 往哪加文件 | 需要新增依赖 | 验收命令 |
|---|---|---|---|
| 1 ✅ | 已就位 | `openai` `zod` `dotenv` `tsx` | `pnpm chat` |
| 2 | `src/prompts/` 加零样本/少样本/结构化三版；新增 `src/llm/structured.ts` 做 JSON 校验 | 无（用 zod） | 结构化输出解析成功率 ≥95% |
| 3 | `src/rag/loader.ts` `chunker.ts` `store.ts` `query.ts` | 先零依赖（内存 + 余弦）；要持久化再上 `better-sqlite3` | Top-3 命中率 ≥80% |
| 4 | `scripts/eval.ts` 读 `evals/cases.jsonl` | 无 | 输出命中率/正确率报表 |
| 5 | `src/agent/tools.ts`、`src/agent/mcp-server.ts` | `@modelcontextprotocol/sdk` | 工作流无人值守跑通 |
| 6 | `src/agent/graph.ts` 状态机 | `@langchain/langgraph` | 5 步以上，出错能回退 |
| 7 | `content/` 存成稿；`src/pipeline/writer.ts` | 无 | 5 篇发布 + 复盘表 |
| 8 | `src/server.ts` 暴露 HTTP 接口 + `Dockerfile` | `hono` | 部署可访问，附成本表 |

第 5 周那步不要一开始就写 MCP server。先用 Coze 或 Dify 把流程跑通，确认「工具调用链」长什么样，再回来自己写，能少踩一半坑。

## 换供应商只改 .env

```ini
# DeepSeek
LLM_BASE_URL=https://api.deepseek.com/v1
LLM_MODEL=deepseek-chat

# 阿里百炼（注意路径里必须带 compatible-mode）
LLM_BASE_URL=https://dashscope.aliyuncs.com/compatible-mode/v1
LLM_MODEL=qwen-plus

# 智谱
LLM_BASE_URL=https://open.bigmodel.cn/api/paas/v4
LLM_MODEL=glm-4.6

# 火山方舟：模型名填控制台里那个「接入点 ID」，不是模型代号
LLM_BASE_URL=https://ark.cn-beijing.volces.com/api/v3
LLM_MODEL=ep-xxxxxxxx
```

## 常见报错

| 现象 | 原因 | 处理 |
|---|---|---|
| `没读到 LLM_API_KEY` | 没建 `.env` 或不在项目根目录 | `Copy-Item .env.example .env` 后填 key |
| `HTTP 401` | key 错、过期、带了多余空格 | 重新复制，注意别把中文引号带进去 |
| `HTTP 404` | 模型名不对，或 baseURL 少了 `/v1` 段 | 对照上面那张表 |
| `HTTP 429` | 限流 | 等一分钟；或降并发、换模型 |
| `token 用量未返回` | 供应商不支持 `stream_options.include_usage` | 只影响统计，不影响对话；可换 `max_tokens` 那家测 |
| 中文输出成乱码 | PowerShell 编码 | `chcp 65001` 或改在 Windows Terminal 里跑 |

## 下一步

第 2 周开始，先别写新代码。把 `src/prompts/system.md` 复制成三份，同一道题（比如「把这段产品说明改写成小红书笔记」）分别用零样本、少样本、结构化输出跑一遍，把三份输出贴在一起对比。这一小时比读十篇提示词文章有用。
