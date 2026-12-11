import { useState } from 'react'
import { ExternalLink, KeyRound } from 'lucide-react'
import { isTauri } from '@tauri-apps/api/core'
import { openUrl } from '@tauri-apps/plugin-opener'

interface Props { required?: boolean; inert?: boolean; onSave: (key: string) => void }

export default function ApiKeySetup({ required = false, inert = false, onSave }: Props) {
  const [value, setValue] = useState('')
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)
  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const key = value.trim()
    if (!key) { setError('请输入 API Key。'); return }
    setError('')
    try {
      onSave(key)
      setValue('')
      setSaved(true)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '保存 API Key 失败。')
    }
  }
  const content = <form className={`api-key-form${required ? ' is-required' : ''}`} onSubmit={submit}>
    {required && <div className="api-onboarding-copy"><KeyRound size={20} aria-hidden="true" /><h1>欢迎使用 Lodestar</h1><p>请先配置您的 AI 模型 API Key</p></div>}
    <label htmlFor={required ? 'onboarding-api-key' : 'settings-api-key'}>API Key</label>
    <input id={required ? 'onboarding-api-key' : 'settings-api-key'} type="password" autoComplete="new-password" value={value}
      onChange={event => { setValue(event.target.value); setSaved(false); setError('') }} placeholder={required ? '粘贴您的 API Key' : '输入新的 API Key'} required />
    <div className="api-key-form-footer">
      <a href="https://platform.deepseek.com/api_keys" target="_blank" rel="noreferrer" onClick={event => {
        if (!isTauri()) return
        event.preventDefault()
        void openUrl('https://platform.deepseek.com/api_keys').catch(() => setError('无法打开浏览器，请访问 https://platform.deepseek.com/api_keys 申请 Key。'))
      }}>点击查看申请教程 <ExternalLink size={13} aria-hidden="true" /></a>
      <button className="profile-save-button" type="submit">保存</button>
    </div>
    {error && <p className="error" role="alert">{error}</p>}
    {saved && <p className="api-key-security-note" role="status">API Key 已保存，将用于后续请求。</p>}
    {required && <p className="api-key-security-note">API Key 仅保存在此设备的本地浏览器存储中。</p>}
  </form>
  return required ? <main className="api-onboarding" inert={inert}>{content}</main> : content
}
