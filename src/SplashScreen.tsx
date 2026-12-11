import { useEffect, useState } from 'react'

interface Props { onDone: () => void }

export default function SplashScreen({ onDone }: Props) {
  const [leaving, setLeaving] = useState(false)
  useEffect(() => {
    const finish = setTimeout(() => setLeaving(true), 2500)
    const unmount = setTimeout(onDone, 3100)
    return () => { clearTimeout(finish); clearTimeout(unmount) }
  }, [onDone])
  return <div className={`splash-screen${leaving ? ' is-leaving' : ''}`} aria-label="Lodestar 正在启动">
    <div className="splash-content">
      <img className="splash-logo" src="/logo.png" alt="Lodestar 标志" />
      <h1>Lodestar</h1>
      <p>你的 AI 编程导师</p>
    </div>
    <div className="splash-progress" aria-hidden="true"><span className={leaving ? 'is-complete' : ''} /></div>
  </div>
}
