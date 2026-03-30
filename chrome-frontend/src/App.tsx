import { useState, useRef, useEffect, useCallback } from 'react'
import { ArrowLeft, ArrowRight, RotateCw, Shield, MoreVertical, Loader2 } from 'lucide-react'
import './App.css'

const API = import.meta.env.VITE_API_URL || 'http://localhost:8000'

function App() {
  const [urlInput, setUrlInput] = useState('')
  const [proxy, setProxy] = useState('45.90.28.250')
  const [proxies, setProxies] = useState<string[]>([])
  const [menu, setMenu] = useState(false)
  const [loading, setLoading] = useState(false)
  const [screenshotUrl, setScreenshotUrl] = useState('')
  const [connected, setConnected] = useState(false)
  const imgRef = useRef<HTMLImageElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null)

  const refreshScreenshot = useCallback(() => {
    setScreenshotUrl(`${API}/api/screenshot?t=${Date.now()}`)
  }, [])

  const fetchUrl = useCallback(async () => {
    try {
      const res = await fetch(`${API}/api/url`)
      const data = await res.json()
      setUrlInput(data.url || '')
    } catch { /* ignore */ }
  }, [])

  // Start polling screenshots
  useEffect(() => {
    const init = async () => {
      try {
        const res = await fetch(`${API}/api/proxy`)
        const data = await res.json()
        setProxy(data.proxy)
        setProxies(data.proxies)
        setConnected(true)
        refreshScreenshot()
        await fetchUrl()
      } catch {
        setConnected(false)
      }
    }
    init()

    intervalRef.current = setInterval(() => {
      refreshScreenshot()
    }, 1500)

    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current)
    }
  }, [refreshScreenshot, fetchUrl])

  // Close menu on outside click
  useEffect(() => {
    if (!menu) return
    const close = () => setMenu(false)
    setTimeout(() => document.addEventListener('click', close), 0)
    return () => document.removeEventListener('click', close)
  }, [menu])

  const api = async (path: string, body?: object) => {
    setLoading(true)
    try {
      const res = await fetch(`${API}${path}`, {
        method: body ? 'POST' : 'GET',
        headers: body ? { 'Content-Type': 'application/json' } : {},
        body: body ? JSON.stringify(body) : undefined,
      })
      const data = await res.json()
      if (data.url) {
        setUrlInput(data.url)
      }
      setTimeout(refreshScreenshot, 500)
      return data
    } catch (e) {
      console.error(e)
    } finally {
      setLoading(false)
    }
  }

  const navigate = async (url: string) => {
    let u = url.trim()
    if (!u) return
    if (!/^https?:\/\//i.test(u)) {
      if (/^[\w-]+(\.[\w-]+)+/.test(u)) u = 'https://' + u
      else u = 'https://www.google.com/search?q=' + encodeURIComponent(u)
    }
    await api('/api/navigate', { url: u })
  }

  const handleClick = async (e: React.MouseEvent<HTMLImageElement>) => {
    if (!imgRef.current) return
    const rect = imgRef.current.getBoundingClientRect()
    const scaleX = 1280 / rect.width
    const scaleY = 720 / rect.height
    const x = Math.round((e.clientX - rect.left) * scaleX)
    const y = Math.round((e.clientY - rect.top) * scaleY)
    await api('/api/click', { x, y })
  }

  const handleScroll = async (e: React.WheelEvent<HTMLImageElement>) => {
    await api('/api/scroll', { x: 0, y: 0, delta_x: 0, delta_y: e.deltaY > 0 ? 300 : -300 })
  }

  const handleKeyDown = async (e: React.KeyboardEvent) => {
    if (e.target instanceof HTMLInputElement) return
    e.preventDefault()
    const keyMap: Record<string, string> = {
      Enter: 'Enter', Backspace: 'Backspace', Tab: 'Tab',
      Escape: 'Escape', ArrowUp: 'ArrowUp', ArrowDown: 'ArrowDown',
      ArrowLeft: 'ArrowLeft', ArrowRight: 'ArrowRight',
      ' ': 'Space',
    }
    const key = keyMap[e.key]
    if (key) {
      await api('/api/key', { key })
    } else if (e.key.length === 1) {
      await api('/api/type', { text: e.key })
    }
  }

  const switchProxy = async (p: string) => {
    setMenu(false)
    setLoading(true)
    await api('/api/proxy', { proxy: p })
    setProxy(p)
  }

  return (
    <div className="flex flex-col h-screen w-screen bg-neutral-900 text-white" onKeyDown={handleKeyDown} tabIndex={0}>
      {/* Toolbar */}
      <div className="flex items-center gap-2 px-3 py-2 bg-neutral-800 border-b border-neutral-700 shrink-0">
        <button onClick={() => api('/api/back')} className="p-1.5 rounded hover:bg-neutral-700 text-gray-300">
          <ArrowLeft size={18} />
        </button>
        <button onClick={() => api('/api/forward')} className="p-1.5 rounded hover:bg-neutral-700 text-gray-300">
          <ArrowRight size={18} />
        </button>
        <button onClick={() => api('/api/refresh')} className="p-1.5 rounded hover:bg-neutral-700 text-gray-300">
          <RotateCw size={16} />
        </button>

        <div className="flex-1 flex items-center bg-neutral-700 rounded-full px-3 h-8">
          <input
            value={urlInput}
            onChange={e => setUrlInput(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') { e.stopPropagation(); navigate(urlInput) } }}
            onFocus={e => e.target.select()}
            placeholder="Search Google or type a URL"
            className="flex-1 bg-transparent text-sm text-white outline-none placeholder-gray-400"
          />
          {loading && <Loader2 size={14} className="animate-spin text-blue-400 ml-2" />}
        </div>

        <div className="relative">
          <button onClick={e => { e.stopPropagation(); setMenu(!menu) }} className="p-1.5 rounded hover:bg-neutral-700 text-gray-300">
            <MoreVertical size={18} />
          </button>
          {menu && (
            <div className="absolute right-0 top-10 bg-neutral-800 border border-neutral-600 rounded-lg shadow-xl z-50 w-52 py-2" onClick={e => e.stopPropagation()}>
              <div className="px-3 py-1 text-xs text-gray-400 uppercase font-semibold flex items-center gap-1">
                <Shield size={12} /> Proxy
              </div>
              {proxies.map(p => (
                <button
                  key={p}
                  onClick={() => switchProxy(p)}
                  className={`w-full text-left px-3 py-1.5 text-sm hover:bg-neutral-700 flex justify-between ${proxy === p ? 'text-blue-400' : 'text-gray-300'}`}
                >
                  {p}
                  {proxy === p && <span className="text-xs bg-blue-500/20 text-blue-400 px-1.5 rounded">Active</span>}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex items-center gap-1 text-xs text-gray-500 px-2">
          <Shield size={11} className="text-green-500" />
          {proxy}
        </div>
      </div>

      {/* Browser View */}
      <div ref={containerRef} className="flex-1 bg-black overflow-hidden flex items-center justify-center relative">
        {!connected ? (
          <div className="text-gray-400 text-center">
            <Loader2 size={32} className="animate-spin mx-auto mb-3" />
            <p>Connecting to browser...</p>
          </div>
        ) : screenshotUrl ? (
          <img
            ref={imgRef}
            src={screenshotUrl}
            alt="Browser"
            onClick={handleClick}
            onWheel={handleScroll}
            className="max-w-full max-h-full object-contain cursor-pointer"
            draggable={false}
          />
        ) : (
          <div className="text-gray-400">
            <Loader2 size={32} className="animate-spin mx-auto mb-3" />
            <p>Loading browser...</p>
          </div>
        )}
      </div>
    </div>
  )
}

export default App
