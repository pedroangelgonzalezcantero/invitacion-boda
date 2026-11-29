'use client'

import { useEffect, useState, useCallback, useRef } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { getThumbUrl, getFullUrl, getDownloadUrl, type MediaRecord } from '@/lib/cloudinary'
import { X, Play, RefreshCw, User, Download, ChevronLeft, ChevronRight } from 'lucide-react'

const PAGE_SIZE = 60

const slideVariants = {
  enter:  (d: number) => ({ x: d > 0 ? '100%' : '-100%' }),
  center: { x: 0 },
  exit:   (d: number) => ({ x: d > 0 ? '-100%' : '100%' }),
}

async function fetchPage(cursor?: string): Promise<{ items: MediaRecord[]; total: number | null }> {
  const params = new URLSearchParams({ limit: String(PAGE_SIZE) })
  if (cursor) params.set('cursor', cursor)
  const res = await fetch(`/api/uploads?${params}`)
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const total = res.headers.get('X-Total-Count')
  return { items: (await res.json()) as MediaRecord[], total: total ? Number(total) : null }
}

export default function UploadGallery() {
  const [uploads, setUploads]         = useState<MediaRecord[]>([])
  const [total, setTotal]             = useState<number | null>(null)
  const [hasMore, setHasMore]         = useState(false)
  const [loading, setLoading]         = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [selectedId, setSelectedId]   = useState<string | null>(null)
  const [direction, setDirection]     = useState(0)  // -1 = anterior, 1 = siguiente
  const [refreshing, setRefreshing]   = useState(false)
  const loadedOlderRef                = useRef(false)  // ¿el usuario pulsó "Ver más"?

  // Carga la primera página. Si ya había páginas antiguas cargadas, las conserva
  // y solo añade arriba las novedades (evita "perder" lo que el usuario ya vio).
  const fetchUploads = useCallback(async (showRefresh = false) => {
    if (showRefresh) setRefreshing(true)
    try {
      const { items, total } = await fetchPage()
      setTotal(total)
      if (!loadedOlderRef.current) {
        // Solo hay una página cargada → reemplazo directo
        setUploads(items)
        setHasMore(items.length === PAGE_SIZE)
      } else {
        // Hay páginas antiguas cargadas → añadir novedades arriba sin duplicar
        setUploads(prev => {
          const fresh = new Set(items.map(u => u.id))
          return [...items, ...prev.filter(u => !fresh.has(u.id))]
        })
      }
    } catch (err) {
      console.error('[UploadGallery] fetchUploads error:', err)
    }
    setLoading(false)
    setRefreshing(false)
  }, [])

  const loadMore = useCallback(async () => {
    const last = uploads[uploads.length - 1]
    if (!last || !hasMore || loadingMore) return
    setLoadingMore(true)
    try {
      const { items, total } = await fetchPage(last.id)
      loadedOlderRef.current = true
      setTotal(total)
      setUploads(prev => {
        const seen = new Set(prev.map(u => u.id))
        return [...prev, ...items.filter(u => !seen.has(u.id))]
      })
      setHasMore(items.length === PAGE_SIZE)
    } catch (err) {
      console.error('[UploadGallery] loadMore error:', err)
    }
    setLoadingMore(false)
  }, [uploads, hasMore, loadingMore])

  useEffect(() => {
    fetchUploads()
    // Refresco cada 5 minutos — en el día de la boda hay actividad real,
    // pero 30 s era excesivo y generaba fetches innecesarios.
    const interval = setInterval(() => fetchUploads(), 5 * 60_000)
    return () => clearInterval(interval)
  }, [fetchUploads])

  const index   = selectedId ? uploads.findIndex(u => u.id === selectedId) : -1
  const current = index >= 0 ? uploads[index] : null

  const closeViewer = useCallback(() => setSelectedId(null), [])

  const go = useCallback((delta: number) => {
    const next = index + delta
    if (index < 0 || next < 0 || next >= uploads.length) return
    setDirection(delta)
    setSelectedId(uploads[next].id)
    // Cerca del final de lo cargado: trae la siguiente página para seguir deslizando
    if (next >= uploads.length - 3) loadMore()
  }, [index, uploads, loadMore])

  // Con el visor abierto: bloquea el scroll de fondo y acepta flechas / Escape
  useEffect(() => {
    if (!current) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') go(1)
      else if (e.key === 'ArrowLeft') go(-1)
      else if (e.key === 'Escape') closeViewer()
    }
    window.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = ''
    }
  }, [current, go, closeViewer])

  // Precarga la imagen anterior y siguiente para que el deslizamiento sea fluido
  useEffect(() => {
    if (index < 0) return
    for (const n of [uploads[index - 1], uploads[index + 1]]) {
      if (n?.file_type === 'image') new Image().src = n.file_url
    }
  }, [index, uploads])

  if (loading) {
    return (
      <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
        {[...Array(6)].map((_, i) => (
          <div key={i} className="aspect-square rounded-2xl animate-pulse"
            style={{ background: 'rgba(201,169,110,0.08)' }} />
        ))}
      </div>
    )
  }

  if (uploads.length === 0) {
    return (
      <div className="text-center py-12 rounded-2xl"
        style={{ border: '1px dashed rgba(201,169,110,0.2)', background: 'rgba(201,169,110,0.03)' }}>
        <p style={{ fontSize: 40, marginBottom: 12 }}>📷</p>
        <p style={{ color: 'var(--charcoal)', opacity: 0.35, fontFamily: "'Montserrat', sans-serif", fontWeight: 300, fontSize: '0.85rem' }}>
          Sé el primero en compartir un recuerdo
        </p>
      </div>
    )
  }

  return (
    <>
      <div className="flex items-center justify-between mb-3">
        <p style={{ color: 'var(--charcoal)', opacity: 0.4, fontFamily: "'Montserrat', sans-serif", fontWeight: 300, fontSize: '0.75rem' }}>
          {total ?? uploads.length} {(total ?? uploads.length) === 1 ? 'recuerdo' : 'recuerdos'}
        </p>
        <button onClick={() => fetchUploads(true)} disabled={refreshing}
          style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--gold)', padding: 4 }}>
          <RefreshCw size={14} style={{ animation: refreshing ? 'spin 1s linear infinite' : 'none' }} />
        </button>
      </div>

      {/* Grid galería */}
      <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
        {uploads.map((upload, i) => (
          <motion.div key={upload.id}
            initial={{ opacity: 0, scale: 0.93 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ delay: Math.min(i * 0.04, 0.5) }}
            className="relative overflow-hidden cursor-pointer group"
            style={{ aspectRatio: '1/1', borderRadius: 16, background: 'rgba(201,169,110,0.08)' }}
            onClick={() => setSelectedId(upload.id)}
          >
            {/* Thumbnail:
                ✅ Usa thumb_url guardada en Supabase (URL estática, CDN-cached, 0 transformaciones nuevas).
                ✅ Fallback a getThumbUrl() solo si el registro es antiguo y no tiene thumb_url.
                ✅ loading="lazy" → el navegador solo descarga las imágenes visibles. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={upload.thumb_url ?? getThumbUrl(upload.storage_path, upload.file_type)}
              alt={upload.file_name ?? ''}
              loading="lazy"
              decoding="async"
              className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
            />

            {/* Overlay vídeo */}
            {upload.file_type === 'video' && (
              <div className="absolute inset-0 flex items-center justify-center"
                style={{ background: 'rgba(0,0,0,0.28)' }}>
                <div className="rounded-full flex items-center justify-center"
                  style={{ width: 44, height: 44, background: 'rgba(255,255,255,0.92)' }}>
                  <Play size={20} color="var(--charcoal)" fill="var(--charcoal)" style={{ marginLeft: 2 }} />
                </div>
              </div>
            )}

            {/* Nombre del autor (hover) */}
            {upload.user_name && (
              <div className="absolute bottom-0 inset-x-0 px-2 py-1.5 opacity-0 group-hover:opacity-100 transition-opacity"
                style={{ background: 'linear-gradient(transparent, rgba(0,0,0,0.65))' }}>
                <p className="flex items-center gap-1" style={{ color: 'rgba(255,255,255,0.9)', fontFamily: "'Montserrat', sans-serif", fontWeight: 300, fontSize: '0.65rem' }}>
                  <User size={9} /> {upload.user_name}
                </p>
              </div>
            )}
          </motion.div>
        ))}
      </div>

      {/* Cargar más (paginación) */}
      {hasMore && (
        <div className="flex justify-center mt-5">
          <button onClick={loadMore} disabled={loadingMore}
            className="btn-gold" style={{ fontSize: '0.85rem', opacity: loadingMore ? 0.7 : 1 }}>
            {loadingMore ? 'Cargando…' : 'Ver más recuerdos'}
          </button>
        </div>
      )}

      {/* Visor a pantalla completa: deslizar (táctil/ratón), flechas, Escape y descarga */}
      <AnimatePresence>
        {current && (
          <motion.div
            className="fixed inset-0 z-50 flex flex-col select-none"
            style={{ background: 'rgba(0,0,0,0.94)' }}
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
          >
            {/* Barra superior */}
            <div className="flex items-center justify-between gap-3 px-4 py-3"
              style={{ color: 'rgba(255,255,255,0.8)', fontFamily: "'Montserrat', sans-serif", fontWeight: 300, fontSize: '0.75rem' }}>
              <span>{index + 1} / {total ?? uploads.length}</span>
              <div className="flex items-center gap-2">
                <a href={getDownloadUrl(current.file_url)} download={current.file_name ?? true}
                  className="flex items-center gap-1.5 rounded-full px-3 py-1.5"
                  style={{ background: 'var(--gold)', color: 'white', textDecoration: 'none' }}>
                  <Download size={14} /> Descargar
                </a>
                <button onClick={closeViewer} aria-label="Cerrar"
                  className="rounded-full p-2 flex items-center justify-center"
                  style={{ background: 'rgba(255,255,255,0.12)', color: 'white' }}>
                  <X size={18} />
                </button>
              </div>
            </div>

            {/* Escenario: la foto actual entra/sale deslizando */}
            <div className="relative flex-1 overflow-hidden">
              <AnimatePresence initial={false} custom={direction}>
                <motion.div
                  key={current.id}
                  custom={direction}
                  variants={slideVariants}
                  initial="enter" animate="center" exit="exit"
                  transition={{ duration: 0.28, ease: 'easeOut' }}
                  drag="x"
                  dragConstraints={{ left: 0, right: 0 }}
                  dragElastic={0.25}
                  onDragEnd={(_, info) => {
                    if (info.offset.x < -60 || info.velocity.x < -400) go(1)
                    else if (info.offset.x > 60 || info.velocity.x > 400) go(-1)
                  }}
                  className="absolute inset-0 flex items-center justify-center p-3"
                >
                  {current.file_type === 'image' ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={getFullUrl(current.file_url, current.storage_path, current.file_type)}
                      alt=""
                      draggable={false}
                      className="rounded-2xl"
                      style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }}
                    />
                  ) : (
                    <video
                      src={getFullUrl(current.file_url, current.storage_path, current.file_type)}
                      controls autoPlay playsInline
                      className="rounded-2xl"
                      style={{ maxWidth: '100%', maxHeight: '100%' }}
                    />
                  )}
                </motion.div>
              </AnimatePresence>

              {index > 0 && (
                <button onClick={() => go(-1)} aria-label="Anterior"
                  className="absolute left-2 top-1/2 -translate-y-1/2 rounded-full p-2 hidden sm:flex"
                  style={{ background: 'rgba(255,255,255,0.12)', color: 'white' }}>
                  <ChevronLeft size={22} />
                </button>
              )}
              {index < uploads.length - 1 && (
                <button onClick={() => go(1)} aria-label="Siguiente"
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-2 hidden sm:flex"
                  style={{ background: 'rgba(255,255,255,0.12)', color: 'white' }}>
                  <ChevronRight size={22} />
                </button>
              )}
            </div>

            {/* Meta: autor + fecha */}
            <div className="px-4 py-3 flex items-center justify-center gap-3 flex-wrap">
              {current.user_name && (
                <span className="flex items-center gap-1" style={{ color: 'rgba(255,255,255,0.5)', fontFamily: "'Montserrat', sans-serif", fontWeight: 300, fontSize: '0.7rem' }}>
                  <User size={11} /> {current.user_name}
                </span>
              )}
              <span style={{ color: 'rgba(255,255,255,0.22)', fontFamily: "'Montserrat', sans-serif", fontWeight: 300, fontSize: '0.7rem' }}>
                {new Date(current.created_at).toLocaleDateString('es-ES', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}
              </span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  )
}
