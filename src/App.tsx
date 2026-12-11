import { isTauri } from '@tauri-apps/api/core'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowUp, BookOpen, Image, MessageSquare, Plus, Settings2, Sun, Video, X } from 'lucide-react'
import ApiKeySetup from './ApiKeySetup'
import { readApiKey, saveApiKey } from './apiKeyStorage'
import SplashScreen from './SplashScreen'
import UpdateManager from './UpdateManager'
import CodeBlock from './CodeBlock'
import AlwaysOnTopButton from './AlwaysOnTopButton'
import { useTheme } from './theme'
import Markdown from 'react-markdown'
import rehypeHighlight from 'rehype-highlight'
import remarkGfm from 'remark-gfm'
import { sendMessages } from './api'
import { extractFramesFromVideo } from './videoUtils'
import MessageContent from './MessageContent'
import RegionRecorder from './RegionRecorder'
import StreamingReply from './StreamingReply'
import type { StreamingReplyHandle } from './StreamingReply'
import MistakeNotebook from './MistakeNotebook'
import { parseMistakeResponse } from './mistake-response'
import { getMistakes, saveMistake } from './mistakes'
import type { MistakeRecord } from './mistakes'
import type { ChatMessage, MessagePart } from './messages'
import { getHistory, listHistory, restoreMessages, saveHistory, updateHistoryMessages } from './history'
import type { HistorySummary } from './history'

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new Error('读取图片失败'))
    reader.readAsDataURL(file)
  })
}

function useFilePreview(file: File | null) {
  const [url, setUrl] = useState('')
  useEffect(() => {
    if (!file) { setUrl(''); return }
    const next = URL.createObjectURL(file)
    setUrl(next)
    return () => URL.revokeObjectURL(next)
  }, [file])
  return url
}

export default function App() {
  const desktop = isTauri()
  const { mode, setMode } = useTheme()
  const [hasApiKey, setHasApiKey] = useState(() => Boolean(readApiKey()))
  const [splashVisible, setSplashVisible] = useState(true)
  const finishSplash = useCallback(() => setSplashVisible(false), [])
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [inputText, setInputText] = useState('')
  const [imageFile, setImageFile] = useState<File | null>(null)
  const [videoFile, setVideoFile] = useState<File | null>(null)
  const imagePreview = useFilePreview(imageFile)
  const videoPreview = useFilePreview(videoFile)
  const imageInput = useRef<HTMLInputElement>(null)
  const videoInput = useRef<HTMLInputElement>(null)
  const chatLog = useRef<HTMLDivElement>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [learnerProfile, setLearnerProfile] = useState(() => {
    try { return localStorage.getItem('lodestar:learner-profile') ?? '' } catch { return '' }
  })
  const profileRef = useRef(learnerProfile)
  const [profileError, setProfileError] = useState('')
  const [history, setHistory] = useState<HistorySummary[]>([])
  const [historyError, setHistoryError] = useState('')
  const [error, setError] = useState('')
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [requestBusy, setBusy] = useState(false)
  const [recordingBusy, setRecordingBusy] = useState(false)
  const busy = requestBusy || recordingBusy
  const lock = useRef(false)
  const streamBubble = useRef<StreamingReplyHandle>(null)
  const [streaming, setStreaming] = useState(false)
  const [extractingFrames, setExtractingFrames] = useState(false)
  const [dragging, setDragging] = useState(false)
  const historyRequest = useRef(0)
  const [activeTab, setActiveTab] = useState<'chat' | 'mistakes'>('chat')
  const [mistakes, setMistakes] = useState<MistakeRecord[]>([])
  const [mistakesLoading, setMistakesLoading] = useState(false)
  const [mistakesError, setMistakesError] = useState('')

  const refreshMistakes = useCallback(async () => {
    if (!desktop) return
    setMistakesLoading(true)
    try {
      setMistakes(await getMistakes())
      setMistakesError('')
    } catch {
      setMistakesError('错题本读取失败，请重试。')
    } finally { setMistakesLoading(false) }
  }, [desktop])

  useEffect(() => { if (activeTab === 'mistakes') void refreshMistakes() }, [activeTab, refreshMistakes])

  const refreshHistory = useCallback(async () => {
    const request = ++historyRequest.current
    try {
      const rows = await listHistory()
      if (request === historyRequest.current) { setHistory(rows); setHistoryError('') }
    } catch {
      if (request === historyRequest.current) setHistoryError('历史记录读取失败，请稍后重试。')
    }
  }, [])

  useEffect(() => { if (desktop) void refreshHistory() }, [desktop, refreshHistory])
  useEffect(() => {
    if (chatLog.current) chatLog.current.scrollTop = chatLog.current.scrollHeight
  }, [messages, busy])
  useEffect(() => {
    if (settingsOpen) dialog.current?.showModal()
    else dialog.current?.close()
  }, [settingsOpen])

  function updateApiKey(value: string) {
    saveApiKey(value)
    setHasApiKey(true)
  }

  function updateProfile(value: string) {
    profileRef.current = value
    setLearnerProfile(value)
    try { localStorage.setItem('lodestar:learner-profile', value); setProfileError('') }
    catch { setProfileError('无法保存档案，本次会话仍会使用当前内容。') }
  }

  function chooseFiles(files: FileList | File[]) {
    if (busy || lock.current) return
    setError('')
    for (const file of Array.from(files)) {
      if (['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) setImageFile(file)
      else if (/\.(mp4|mov|webm)$/i.test(file.name)) setVideoFile(file)
      else setError('支持 PNG、JPG、WebP 图片，以及 MP4、MOV、WebM 视频。')
    }
  }

  function newChat() {
    if (lock.current) return
    setActiveTab('chat')
    setMessages([]); setSelectedId(null); setImageFile(null); setVideoFile(null); setInputText(''); setError('')
  }

  async function showHistory(id: number) {
    if (lock.current) return
    lock.current = true; setBusy(true); setError('')
    try {
      const record = await getHistory(id)
      if (!record) throw new Error('未找到历史记录')
      const restored = restoreMessages(record).map((message): ChatMessage => message.role === 'assistant' && typeof message.content === 'string'
        ? { ...message, content: parseMistakeResponse(message.content).text }
        : message)
      setActiveTab('chat')
        setMessages(restored); setSelectedId(id); setInputText(''); setImageFile(null); setVideoFile(null)
    } catch { setError('读取历史对话失败，请重试。') }
    finally { lock.current = false; setBusy(false) }
  }

  async function handleSend(recordedFile?: File) {
    const videoToSend = recordedFile ?? videoFile
    const imageToSend = recordedFile ? null : imageFile
    if (lock.current || (!inputText.trim() && !imageToSend && !videoToSend)) return
    lock.current = true; setBusy(true); setError('')
    const previous = messages
    const text = recordedFile ? '' : inputText.trim()
    if (!recordedFile) setInputText('')
    setExtractingFrames(Boolean(videoToSend))
    try {
      // 录屏和视频附件复用同一条抽帧、发送和保存流程。
      const base64 = imageToSend ? await fileToBase64(imageToSend) : ''
      const frames = videoToSend ? await extractFramesFromVideo(videoToSend) : []
      setExtractingFrames(false)
      const question = text || (videoToSend ? '请分析这段操作录屏中的问题。' : '请根据这张截图给我一些学习建议。')
      const content: MessagePart[] = [{ type: 'text', text: question }]
      if (base64) {
        content.push({ type: 'text', text: '额外提供的独立截图（不是视频关键帧）：' }, { type: 'image_url', image_url: { url: base64 } })
      }
      if (frames.length) {
        content.push({ type: 'text', text: `这是一段用户操作录屏，按时间顺序为你提供了 ${frames.length} 张图片，图1代表开头，图${frames.length}代表结尾。请结合时间变化分析操作过程。以下图片全部来自同一个视频。` })
        frames.forEach((url, index) => content.push(
          { type: 'text', text: '视频关键帧 ' + (index + 1) + '/' + frames.length + '（时间顺序）' },
          { type: 'image_url', image_url: { url } },
        ))
      }
      const user: ChatMessage = { role: 'user', content: base64 || frames.length ? content : question }
      const pending = [...previous, user]
      setStreaming(true)
      setMessages(pending)
      let reply: string
      try { reply = await sendMessages(pending, profileRef.current, (raw) => streamBubble.current?.update(raw)) }
      catch (err) {
        setMessages(previous)
        throw err
      }
      const parsed = parseMistakeResponse(reply)
      const visibleReply = parsed.text || '导师本轮未返回正文，请补充问题后重试。'
      const completed: ChatMessage[] = [...pending, { role: 'assistant', content: visibleReply }]
      setMessages(completed)
      setStreaming(false)
      if (!recordedFile) { setImageFile(null); setVideoFile(null) }
      if (desktop) {
        if (parsed.mistake) {
          try {
            await saveMistake(parsed.mistake)
            await refreshMistakes()
          } catch {
            setMistakesError('回复已收到，但错题保存失败，请检查本地数据库。')
          }
        }
        try {
          if (selectedId !== null) await updateHistoryMessages(selectedId, completed)
          else {
            const id = await saveHistory(base64 || frames[0] || '', visibleReply, completed)
            setSelectedId(id)
          }
          await refreshHistory()
        } catch { setHistoryError('回复已收到，但保存失败。下一轮成功后将再次保存完整对话。') }
      }
    } catch (err) {
      setInputText((current) => current || text)
      setError(err instanceof Error ? err.message : '发送失败，请重试。')
    } finally { lock.current = false; setBusy(false); setStreaming(false); setExtractingFrames(false) }
  }

  if (!hasApiKey) return <>
    <ApiKeySetup required onSave={updateApiKey} />
  </>

  return <>
    <main className="workspace" inert={splashVisible} onDragOver={(event) => { event.preventDefault(); if (event.dataTransfer.types.includes('Files')) setDragging(true) }}
      onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false) }}
      onDrop={(event) => { event.preventDefault(); setDragging(false); chooseFiles(event.dataTransfer.files) }}>
      <aside className="history-sidebar">
        <div className="workspace-brand"><span className="brand-icon"><MessageSquare size={16} aria-hidden="true" /></span>Lodestar</div>
        <button className="new-chat flex items-center gap-2" type="button" disabled={busy} onClick={newChat}><Plus size={16} aria-hidden="true" /> 新对话</button>
        <div className="history-header"><h2>历史记录</h2><span className="history-count">{history.length}</span></div>
        {historyError && <p className="history-error" role="alert">{historyError}</p>}
        {!desktop && <p className="history-empty">桌面应用支持本地历史记录。</p>}
        {desktop && !history.length && <p className="history-empty">暂无历史记录</p>}
        <ul className="history-list">{history.map((record) => <li key={record.id}>
          <button type="button" disabled={busy} className={`history-item ${selectedId === record.id ? 'is-selected' : ''}`} aria-current={selectedId === record.id ? 'true' : undefined} onClick={() => void showHistory(record.id)}>
            <span className="history-date">{new Date(record.created_at).toLocaleString('zh-CN')}</span>
            <span className="history-preview">{parseMistakeResponse(record.preview).text}</span>
          </button>
        </li>)}</ul>
      </aside>
      <section className={`conversation ${dragging ? 'dragging' : ''}`}>
        <header className="conversation-header">
          <nav className="view-tabs" aria-label="功能视图">
            <button type="button" aria-pressed={activeTab === 'chat'} onClick={() => setActiveTab('chat')}><MessageSquare size={15} aria-hidden="true" />对话</button>
            <button type="button" disabled={recordingBusy} aria-pressed={activeTab === 'mistakes'} onClick={() => setActiveTab('mistakes')}><BookOpen size={15} aria-hidden="true" />错题本</button>
          </nav>
          <div>
            <button type="button" className="mobile-new-chat" disabled={busy} onClick={newChat}>新对话</button>
            <AlwaysOnTopButton />
            <button type="button" className="settings-trigger" aria-label="设置" aria-haspopup="dialog" onClick={() => setSettingsOpen(true)}><Settings2 size={18} aria-hidden="true" /></button>
          </div>
        </header>
        {mistakesError && activeTab === 'chat' && <p className="notebook-warning error" role="alert">{mistakesError}</p>}
        {activeTab === 'mistakes' && <MistakeNotebook records={mistakes} desktop={desktop} loading={mistakesLoading} error={mistakesError} onRefresh={() => void refreshMistakes()} />}
        <div hidden={activeTab !== 'chat'} className="conversation-log" ref={chatLog} role="log" aria-label="聊天记录" aria-live="polite">
          {!messages.length && <div className="welcome"><h1>跟着提示，找到问题</h1><p>直接提问，或添加截图后一起发送。导师会按你的学习进度讲解。</p></div>}
          {messages.map((message, index) => message.role === 'system' ? null : <article key={index} className={`chat-message chat-${message.role}`}>
            <span className="chat-author">{message.role === 'user' ? '你' : '导师'}</span>
            <div className="chat-bubble">
              {typeof message.content === 'string' ? message.role === 'assistant' ? <div className="markdown-body"><Markdown remarkPlugins={[remarkGfm]} rehypePlugins={[rehypeHighlight]} skipHtml components={{ pre: CodeBlock }}>{parseMistakeResponse(message.content).text}</Markdown></div> : <p>{message.content}</p>
                : <MessageContent parts={message.content} />}
            </div>
          </article>)}
          {streaming && <StreamingReply ref={streamBubble} />}
          {extractingFrames && <p className="chat-thinking" role="status"><span className="thinking-spinner" aria-hidden="true" />正在提取视频画面...</p>}
          {busy && !streaming && !extractingFrames && <p className="chat-thinking" role="status"><span className="thinking-spinner" aria-hidden="true" />正在处理，请稍候…</p>}
        </div>
        <form hidden={activeTab !== 'chat'} className="composer" onSubmit={(event) => { event.preventDefault(); void handleSend() }}>
          {dragging && <p className="drop-hint">松开以添加图片或视频</p>}
          {(imageFile || videoFile) && <div className="attachment-previews">
            {imageFile && <div className="attachment"><img src={imagePreview} alt="待发送图片" /><span>{imageFile.name}</span><button type="button" disabled={busy} aria-label="移除图片" onClick={() => setImageFile(null)}>×</button></div>}
            {videoFile && <div className="attachment"><video src={videoPreview} controls preload="metadata" /><span>{videoFile.name}</span><button type="button" disabled={busy} aria-label="移除视频" onClick={() => setVideoFile(null)}>×</button></div>}
          </div>}
          {videoFile && <p className="composer-note">发送时按时长提取 3–8 张时序画面，保留开头和结尾。导师只接收压缩图片，原视频不会上传。</p>}
          {error && <p className="error" role="alert">{error}</p>}
          <label className="sr-only" htmlFor="chat-input">输入问题</label>
          <textarea id="chat-input" value={inputText} rows={3} placeholder="输入问题，也可以拖入图片或视频…" onChange={(event) => setInputText(event.target.value)}
            onKeyDown={(event) => { if (!busy && event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); void handleSend() } }} />
          <div className="composer-actions"><div>
            <button type="button" disabled={busy} onClick={() => imageInput.current?.click()}><Image size={16} aria-hidden="true" />图片</button>
            <button type="button" disabled={busy} onClick={() => videoInput.current?.click()}><Video size={16} aria-hidden="true" />视频</button>
            <RegionRecorder disabled={busy} onBusy={setRecordingBusy} onError={setError}
              onFile={(file) => void handleSend(file)} />
          </div><button className="send-button" type="submit" disabled={busy || (!inputText.trim() && !imageFile && !videoFile)}><ArrowUp size={16} aria-hidden="true" />{busy ? '处理中…' : '发送'}</button></div>
          <input ref={imageInput} hidden type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => { if (event.target.files) chooseFiles(event.target.files); event.target.value = '' }} />
          <input ref={videoInput} hidden type="file" accept=".mp4,.mov,.webm,video/mp4,video/quicktime,video/webm" onChange={(event) => { if (event.target.files) chooseFiles(event.target.files); event.target.value = '' }} />
        </form>
      </section>
      <dialog ref={dialog} className="profile-dialog" aria-labelledby="learning-profile-title" onCancel={() => setSettingsOpen(false)} onClose={() => setSettingsOpen(false)}>
        <header className="profile-dialog-header"><h2 id="learning-profile-title">设置</h2><button type="button" className="settings-close" aria-label="关闭设置" onClick={() => setSettingsOpen(false)}><X size={18} aria-hidden="true" /></button></header>
        <UpdateManager />
        <section className="api-settings-section" aria-labelledby="api-settings-title">
          <h3 id="api-settings-title">API 配置</h3>
          {settingsOpen && <ApiKeySetup onSave={updateApiKey} />}
        </section>
        <fieldset className="theme-fieldset">
          <legend><Sun size={15} aria-hidden="true" /> 外观主题</legend>
          <div className="theme-options" role="group" aria-label="外观主题">
            {([['light', '浅色'], ['dark', '深色'], ['system', '跟随系统']] as const).map(([value, label]) => (
              <button key={value} type="button" aria-pressed={mode === value} onClick={() => setMode(value)}>{label}</button>
            ))}
          </div>
        </fieldset>
        <label htmlFor="learner-profile">我的当前学习进度（超纲拦截）</label>
        <textarea autoFocus id="learner-profile" rows={5} maxLength={1200} value={learnerProfile} onChange={(event) => updateProfile(event.target.value)} placeholder="例如：我目前学 C 语言，只学到了循环和数组，没学指针。请绝对不要使用指针！" />
        <p className="profile-help">更改自动保存在本机，并随下次提问发送给导师。</p>
        {profileError && <p role="alert">{profileError}</p>}
        <div className="profile-dialog-footer"><span>{learnerProfile.length}/1200</span><button type="button" className="profile-save-button" onClick={() => setSettingsOpen(false)}>完成</button></div>
        <p className="update-test-success">✨ v0.2.1 自动更新测试成功！</p>
      </dialog>
    </main>
    {splashVisible && <SplashScreen onDone={finishSplash} />}
  </>
}
