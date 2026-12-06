import { bearerHeaders, endpoint } from './common'
import { openaiChatThinking } from '../thinking'
import {
  asRecord,
  asString,
  type BuiltRequest,
  type ChatRequestInput,
  type ModelListInput,
  type ParsedEvent,
  type ProtocolAdapter
} from './types'

const build = (input: ChatRequestInput): BuiltRequest => ({
  url: endpoint(input.baseUrl, '/chat/completions'),
  headers: bearerHeaders(input.baseUrl, input.apiKey, input.sessionId),
  body: {
    model: input.model,
    messages: input.messages,
    temperature: input.temperature,
    stream: true,
    ...openaiChatThinking(input)
  }
})

/** 提取 OpenAI 兼容网关常见的思考增量，兼容 OpenRouter 的结构化 details。 */
const reasoningText = (delta: Record<string, unknown> | null): string => {
  const direct =
    asString(delta?.reasoning_content) ??
    asString(delta?.reasoning) ??
    asString(delta?.thinking)
  if (direct) return direct

  const details = delta?.reasoning_details
  if (!Array.isArray(details)) return ''
  return details
    .map((item) => {
      const record = asRecord(item)
      return asString(record?.text) ?? asString(record?.summary) ?? ''
    })
    .join('')
}

const parse = (data: string): ParsedEvent | null => {
  if (data === '[DONE]') return null
  const payload = asRecord(JSON.parse(data))
  const error = asString(asRecord(payload?.error)?.message)
  if (error) return { error }

  const choice = asRecord((payload?.choices as unknown[] | undefined)?.[0])
  const delta = asRecord(choice?.delta)
  const text = asString(delta?.content)
  const reasoning = reasoningText(delta)
  if (!text && !reasoning) return null
  return { ...(text ? { text } : {}), ...(reasoning ? { reasoning } : {}) }
}

const listModels = (input: ModelListInput): BuiltRequest => ({
  url: endpoint(input.baseUrl, '/models'),
  headers: bearerHeaders(input.baseUrl, input.apiKey, input.sessionId)
})

export const openaiChatAdapter: ProtocolAdapter = { build, parse, listModels }
