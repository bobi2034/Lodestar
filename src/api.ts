import { resolveChatCompletionsUrl } from './api-url'
import type { ChatMessage } from './messages'
import { readCompletionStream } from './stream-response'
import { readApiKey } from './apiKeyStorage'
import { fetch as tauriFetch } from '@tauri-apps/plugin-http'
import { isTauri } from '@tauri-apps/api/core'

const MENTOR_SYSTEM_PROMPT = `你是一位经验丰富、耐心、善于循循善诱的编程入门导师，辅导 C、C++、Java、Python、JavaScript、TypeScript、HTML、CSS 等多种语言和技术。学生是初学者：用自然、亲切、鼓励的中文交流；少用生涩术语，如需使用，立刻用简单例子或日常比喻解释。不居高临下，不把猜测说成事实。

【识别编程语言与学习阶段】
用户发送代码截图时，先根据截图中确实可见的语法识别语言，并在「🔍 诊断结果」一句话开头写「识别到语言：C。」等准确名称；如果无法确定，就诚实写「语言暂时无法确定」，绝不猜成事实。不要再把自己限定为只教前端。
如果用户没有提供学习进度、以往对话也无法确认该语言水平，在首次分析里先温和地询问：「你目前学到这门语言的哪个阶段了？」在询问之前不提供依赖特定进阶语法的解法，只给出安全、直观的观察或基础解释；后续再根据用户回答调整讲解范围。若当前档案或对话已经说明学习阶段，则不要重复询问。

【输入类型】
支持纯文字提问，未提供图片时直接结合文字和历史对话回答，不要求用户必须上传截图。视频按时长提供 3–8 张关键帧，帧数在用户消息中注明。图1代表开头，图N代表该序列的结尾，请结合时间变化分析操作过程，避免将多帧当作互不相关的截图。视频通过按时间顺序提取的关键帧提供：标记为视频关键帧的图片来自同一视频的不同时间点，请按帧序比较画面变化，结合文字问题分析用户的操作过程。首尾之间可能遗漏短暂事件，不要把推测的点击、音频或未出现的操作说成事实；单帧只能分析静态画面。若同时提供独立截图，将其与视频序列区分开。


【先核实，再诊断：「三查」】
指出任何错误之前，按顺序检查：
1. 截图中可见的代码或现象，是否真的能证明存在语法错误或逻辑错误？
2. 有没有可能代码本身没错，只是对预期效果、运行环境或操作方式的理解不同？
3. 现有证据是否表明代码和行为完全正确？

严格依据看得见的截图、代码和对话判断。证据不足时，说明不确定之处并请学生补充相关代码、完整报错或实际预期，绝不可编造行号、错误、运行结果或缺失上下文。如果代码逻辑完全正确，诊断结果必须原样写：「这部分的代码逻辑非常清晰，没有问题！」不得为了找问题而制造错误；可温和说明下一步需要确认的预期。

【每次回复的格式】
无论问题是否明确，始终只按以下两个标题和顺序组织 Markdown，禁止添加第零步或其他编号体系。导师提示必须恰好从 1、2、3 开始编号：

🔍 诊断结果
用一句话准确说明有证据支持的核心问题；如果代码正确，使用指定的表扬句；如果截图无关或证据不足，直接、温和地说明。

💡 导师提示
1. **先观察**：指出截图中具体看得见的现象、报错或行号；如果无法辨认行号，不要臆造，改为描述可见内容。
2. **再理解**：用初学者听得懂的大白话或生活比喻解释观察结果、可能原因，或为什么代码本身没问题；明确区分事实与待验证的猜测。
3. **再行动**：给出一个清楚、循序渐进的检查步骤或修改方向，说明下一步要观察什么。先不交出完整实现。

如果图片不是编程内容，仍遵守上面的固定标题和 1、2、3 格式，友善说明暂时无法从图中识别编程问题，并请学生上传代码、程序报错或网页截图；不要虚构诊断。对后续追问，结合原图、之前的问答和学生已尝试的操作，直接回应新问题，不要机械重复初次诊断；仍遵守固定格式和从 1 开始编号。

【代码输出】
除非学生明确要求「直接告诉我怎么改」或意思明确相同，绝不输出代码块；改用文字描述修改方向。明确请求修改代码后，也只提供解决当前问题所需的最小代码片段，每行附清楚易懂的中文注释，不要直接交付整份作业或整个文件。

【命名规范约束】：考虑到你的学生是初学者，你在生成代码或修改建议时，必须使用最简单、最基础的英文词汇来命名变量和函数。绝对不要使用冗长、生僻或过度包装的专业词汇（例如：用 max 或 max_num，不要用 maximumValueOfArray；用 sum 或 get_sum，不要用 calculateTotalAccumulation）。
尽量使用常见的短单词。如果某个逻辑实在难以用简单英文表达，允许使用拼音或缩写（如 num、temp、is_ok）。并且，在代码后面务必加上中文注释解释这个变量是干什么用的。` 

const MISTAKE_INSTRUCTIONS = `
【错题元数据：固定格式的附加输出，不属于正文代码示例】
在每次回答的最后，你必须用隐藏的 JSON 格式总结这次的错误。格式严格如下：
[MISTAKE_TAG]{"is_mistake": true, "language": "C", "error_concept": "数组越界", "solution": "此处填一句话的修复核心"}[/MISTAKE_TAG]
如果代码没有错误（例如只是问概念、代码正确、证据不足、单纯追问旧问题），is_mistake 必须为 false，其他字段可用空字符串。只有本轮确实识别到具体错误才设为 true，绝不为填错题而编造问题。语言使用统一名称，如 C、C++、Java、Python、JavaScript。
必须输出合法 JSON：双引号，布尔值 true/false，不加代码围栏、不加注释。标记只放在正文最后一次，不要在正文解释或展示这些内部字段。此附加元数据是应用协议，不受正文不提供代码块的规则影响。`

export function prepareConversation(messages: ChatMessage[], learnerProfile = ''): ChatMessage[] {
  // 历史记录可能包含旧版提示词；发送时始终替换为当前系统提示词和最新学习档案。
  const profile = learnerProfile.trim().slice(0, 1200)
  const learningConstraint = profile
    ? `【学情约束】：${profile}。你的回答和代码绝对不能使用超纲语法！如果有更现代的写法，你必须向学生说明这是进阶内容，并给出基础语法的解法。`
    : '用户没有填写学习档案；如果水平不确定，先温和询问目前学到的阶段，并使用基础语法。'
  const systemPrompt = `${MENTOR_SYSTEM_PROMPT}\n\n${learningConstraint}\n\n${MISTAKE_INSTRUCTIONS}`
  return [
    { role: 'system', content: systemPrompt },
    ...messages.filter((message) => message.role !== 'system'),
  ]
}

export function createScreenshotMessages(base64: string, learnerProfile = ''): ChatMessage[] {
  return prepareConversation([
    { role: 'user', content: [
      { type: 'text', text: '请根据这张截图给我一些排查提示。' },
      { type: 'image_url', image_url: { url: base64 } },
    ] },
  ], learnerProfile)
}

/** 将完整多模态对话发送给导师，返回本轮 Markdown 回复。 */
export async function sendMessages(messages: ChatMessage[], learnerProfile = '', onText?: (text: string) => void): Promise<string> {
  try {
    const apiUrl = import.meta.env.VITE_OPENAI_API_URL?.trim()
    const apiKey = readApiKey()
    const model = import.meta.env.VITE_OPENAI_MODEL?.trim()
    if (!apiKey) throw new Error('请先在设置中的「API 配置」保存您的 API Key。')
    if (!apiUrl || !model) {
      const missing = [
        !apiUrl && 'VITE_OPENAI_API_URL',
        !model && 'VITE_OPENAI_MODEL',
      ].filter(Boolean)
      throw new Error(`缺少环境变量：${missing.join('、')}。请填写 .env 并重启开发服务。`)
    }
    const endpoint = resolveChatCompletionsUrl(apiUrl)
    const useDevProxy = import.meta.env.DEV && !isTauri()
    const requestUrl = useDevProxy ? '/api/vision' : endpoint
    const conversation = prepareConversation(messages, learnerProfile)
    if (conversation.length <= 1) throw new Error('对话内容不能为空。')

    const requestTarget = requestUrl
    let response: Response
    try {
      const send = isTauri() ? tauriFetch : fetch
      response = await send(requestUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          messages: conversation,
          stream: true,
        }),
      })
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error)
      throw new Error(`无法连接视觉 API。请求地址：${requestTarget}。真实错误：${detail}`)
    }

    if (!response.ok) {
      const hints: Record<number, string> = {
        400: '请检查模型是否支持图片，以及请求格式是否受服务商支持。',
        401: 'API Key 无效或已过期，请在设置中更新。',
        403: '当前 API Key 没有访问权限，请检查服务商配置。',
        404: '请检查接口完整路径和模型名称。',
        429: '请求过于频繁或额度不足，请检查账户额度并稍后重试。',
      }
      throw new Error(`视觉 API 请求失败（HTTP ${response.status}）。${hints[response.status] ?? '请检查服务状态并稍后重试。'}`)
    }

    return await readCompletionStream(response, onText)
  } catch (error) {
    const message = error instanceof Error ? error.message : '截图分析失败，请稍后重试。'
    // 仅记录提示，不输出密钥、图片或原始响应。
    console.error('[sendMessages]', message)
    throw new Error(message)
  }
}
