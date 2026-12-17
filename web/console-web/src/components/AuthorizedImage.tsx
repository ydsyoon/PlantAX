import { useEffect, useState } from 'react'
import { useApi } from '../api/apiContext'

interface AuthorizedImageProps {
  src: string
  alt: string
  className?: string
}

interface LoadResult {
  src: string
  objectUrl: string | null
  failed: boolean
}

export function AuthorizedImage({ src, alt, className }: AuthorizedImageProps) {
  const api = useApi()
  const [result, setResult] = useState<LoadResult | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    let createdUrl: string | null = null
    api.http
      .getBlob(src, controller.signal)
      .then((blob) => {
        createdUrl = URL.createObjectURL(blob)
        setResult({ src, objectUrl: createdUrl, failed: false })
      })
      .catch(() => {
        if (!controller.signal.aborted) setResult({ src, objectUrl: null, failed: true })
      })
    return () => {
      controller.abort()
      if (createdUrl) URL.revokeObjectURL(createdUrl)
    }
  }, [api, src])

  const current = result?.src === src ? result : null
  if (current?.failed) {
    return (
      <div className={className} role="img" aria-label={alt} style={{ display: 'grid', placeItems: 'center', height: '100%', color: 'var(--text-muted)', fontSize: 12 }}>
        ✕
      </div>
    )
  }
  if (!current?.objectUrl) return <div className="skeleton" style={{ width: '100%', height: '100%' }} aria-hidden="true" />
  return <img src={current.objectUrl} alt={alt} className={className} />
}
