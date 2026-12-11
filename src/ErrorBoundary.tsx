import { Component } from 'react'
import type { ErrorInfo, ReactNode } from 'react'

interface Props { children: ReactNode }
interface State { hasError: boolean }

/** Prevent a WebView/GPU rendering failure from leaving a blank desktop window. */
export default class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false }

  static getDerivedStateFromError(): State {
    return { hasError: true }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[ui] 渲染失败', error, info.componentStack)
  }

  reload() {
    window.location.reload()
  }

  render() {
    if (!this.state.hasError) return this.props.children
    return <main className="runtime-fallback" role="alert">
      <div className="runtime-fallback-card">
        <div className="runtime-fallback-mark" aria-hidden="true">!</div>
        <h1>暂时无法加载 Lodestar</h1>
        <p>您的系统环境可能不支持该功能，请升级系统或联系开发者。</p>
        <button type="button" onClick={() => this.reload()}>重新加载</button>
      </div>
    </main>
  }
}
