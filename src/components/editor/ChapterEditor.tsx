import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useEditor, EditorContent, type Editor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import Placeholder from '@tiptap/extension-placeholder'
import Mention from '@tiptap/extension-mention'
import { makeMentionSuggestion } from './mentionSuggestion'
import Image from '@tiptap/extension-image'
import { toast } from '@/lib/toast'
import {
  saveChapterImage,
  hydrateChapterHtml,
  dehydrateChapterHtml,
} from '@/lib/chapterImages'
import {
  Bold,
  Italic,
  Strikethrough,
  Heading1,
  Heading2,
  Heading3,
  Quote,
  List,
  ListOrdered,
  Minus,
  Undo2,
  Redo2,
  ImagePlus,
  Check,
  Loader2,
  History,
  Sparkles,
  MessageSquare,
  Pilcrow,
  IndentIncrease,
  IndentDecrease,
  AlignLeft,
  AlignCenter,
  AlignRight,
} from 'lucide-react'
import { db, type Chapter } from '@/lib/db'
import {
  touchProject,
  logWords,
  maybeAutoVersion,
  ensureChapterBaseline,
} from '@/lib/repo'
import { ChapterHistory } from './ChapterHistory'
import { StyleAnalysis } from './StyleAnalysis'
import { LocateHighlight, locateEcho, locateAll } from './locateHighlight'
import { ManuscriptFormat } from './manuscriptFormat'
import { setActiveEditorFlush } from '@/lib/editorFlush'
import { cn, countWords, now } from '@/lib/utils'
import { CHAPTER_STATUS } from '@/lib/constants'
import { useUi } from '@/store/ui'

/**
 * ¿El párrafo actual MUESTRA sangría de primera línea? Tiene en cuenta el estado
 * explícito ('on'/'off') y, si es por defecto (null), la convención de libro: el
 * primer párrafo va a ras y el resto sangrado. Así el botón "alterna lo que ves".
 */
/** ¿El párrafo actual tiene sangría EXPLÍCITA activada? */
function paragraphIndented(editor: Editor): boolean {
  return editor.getAttributes('paragraph').sangria === 'on'
}

function ToolbarButton({
  onClick,
  active,
  disabled,
  title,
  children,
}: {
  onClick: () => void
  active?: boolean
  disabled?: boolean
  title: string
  children: ReactNode
}) {
  return (
    <button
      type="button"
      title={title}
      onClick={onClick}
      disabled={disabled}
      className={cn(
        'flex h-8 w-8 items-center justify-center rounded-md transition disabled:opacity-30',
        active
          ? 'bg-accent text-accent-foreground'
          : 'text-muted-foreground hover:bg-muted hover:text-foreground',
      )}
    >
      {children}
    </button>
  )
}

function insertImage(
  editor: Editor,
  chapter: Chapter,
  blobToId: { current: Map<string, string> },
) {
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = 'image/*'
  input.onchange = async () => {
    const file = input.files?.[0]
    if (!file) return
    try {
      // Opción B: la imagen va a la tabla images; el editor usa su blob URL
      const { id, url } = await saveChapterImage(
        chapter.id,
        chapter.projectId,
        file,
      )
            blobToId.current.set(url, id)
      // Heredar la alineación del párrafo actual (si tiene)
      const currentAlign = editor.getAttributes('paragraph').align ?? null
      editor
        .chain()
        .focus()
        .setImage({ src: url, alt: file.name })
        .updateAttributes('image', { align: currentAlign })
        .run()
    } catch {
      toast('No se pudo insertar la imagen', 'error')
    }
  }
  input.click()
}
/** Nodo al que se le aplica la alineación: imagen > título > párrafo. */
function alignTarget(editor: Editor): 'image' | 'heading' | 'paragraph' {
  if (editor.isActive('image')) return 'image'
  if (editor.isActive('heading')) return 'heading'
  return 'paragraph'
}

/** Clic en el botón: pone la alineación o la quita si ya estaba (toggle). */
function toggleAlign(editor: Editor, align: 'left' | 'center' | 'right') {
  const type = alignTarget(editor)
  const current = editor.getAttributes(type).align
  editor
    .chain()
    .focus()
    .updateAttributes(type, { align: current === align ? null : align })
    .run()
}function Toolbar({
  editor,
  chapter,
  blobToId,
  stuck,
}: {
  editor: Editor
  chapter: Chapter
  blobToId: { current: Map<string, string> }
  stuck?: boolean
}) {
  // Forzamos re-render al cambiar la seleccion para resaltar botones activos
  const [, force] = useState(0)
  useEffect(() => {
    const update = () => force((n) => n + 1)
    editor.on('selectionUpdate', update)
    editor.on('transaction', update)
    return () => {
      editor.off('selectionUpdate', update)
      editor.off('transaction', update)
    }
  }, [editor])

const Divider = () => <div className="mx-1.5 h-6 w-px bg-border/70" />

  return (
<div className={cn('flex flex-wrap items-center gap-0.6', stuck ? 'pt-0 pb-1.5' : 'py-1.5')}>

      <ToolbarButton
        title="Negrita (Ctrl+B)"
        active={editor.isActive('bold')}
        onClick={() => editor.chain().focus().toggleBold().run()}
      >
        <Bold size={16} />
      </ToolbarButton>
      <ToolbarButton
        title="Cursiva (Ctrl+I)"
        active={editor.isActive('italic')}
        onClick={() => editor.chain().focus().toggleItalic().run()}
      >
        <Italic size={16} />
      </ToolbarButton>
      <ToolbarButton
        title="Tachado"
        active={editor.isActive('strike')}
        onClick={() => editor.chain().focus().toggleStrike().run()}
      >
        <Strikethrough size={16} />
      </ToolbarButton>
      <Divider />
      <ToolbarButton
        title="Título 1"
        active={editor.isActive('heading', { level: 1 })}
        onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()}
      >
        <Heading1 size={16} />
      </ToolbarButton>
      <ToolbarButton
        title="Título 2"
        active={editor.isActive('heading', { level: 2 })}
        onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
      >
        <Heading2 size={16} />
      </ToolbarButton>
      <ToolbarButton
        title="Título 3"
        active={editor.isActive('heading', { level: 3 })}
        onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}
      >
        <Heading3 size={16} />
      </ToolbarButton>
      <Divider />
      <ToolbarButton
        title="Alinear a la izquierda"
        active={editor.getAttributes(alignTarget(editor)).align === 'left'}
        onClick={() => toggleAlign(editor, 'left')}
      >
        <AlignLeft size={16} />
      </ToolbarButton>
      <ToolbarButton
        title="Centrar"
        active={editor.getAttributes(alignTarget(editor)).align === 'center'}
        onClick={() => toggleAlign(editor, 'center')}
      >
        <AlignCenter size={16} />
      </ToolbarButton>
      <ToolbarButton
        title="Alinear a la derecha"
        active={editor.getAttributes(alignTarget(editor)).align === 'right'}
        onClick={() => toggleAlign(editor, 'right')}
      >
        <AlignRight size={16} />
      </ToolbarButton>
      <Divider />
      <ToolbarButton
        title="Cita"
        active={editor.isActive('blockquote')}
        onClick={() => editor.chain().focus().toggleBlockquote().run()}
      >
        <Quote size={16} />
      </ToolbarButton>
      <ToolbarButton
        title="Lista"
        active={editor.isActive('bulletList')}
        onClick={() => editor.chain().focus().toggleBulletList().run()}
      >
        <List size={16} />
      </ToolbarButton>
      <ToolbarButton
        title="Lista numerada"
        active={editor.isActive('orderedList')}
        onClick={() => editor.chain().focus().toggleOrderedList().run()}
      >
        <ListOrdered size={16} />
      </ToolbarButton>
      <ToolbarButton
        title="Separador"
        onClick={() => editor.chain().focus().setHorizontalRule().run()}
      >
        <Minus size={16} />
      </ToolbarButton>
      <ToolbarButton
        title="Insertar imagen"
        onClick={() => insertImage(editor, chapter, blobToId)}
      >
        <ImagePlus size={16} />
      </ToolbarButton>
      <Divider />
      <ToolbarButton
        title="Diálogo — inserta la raya (—)"
        onClick={() => {
          const para = editor.state.selection.$from.parent
          const empty = para.type.name === 'paragraph' && para.content.size === 0
          const chain = editor.chain().focus()
          // Si el párrafo ya tiene texto, empezamos una línea nueva para el diálogo.
          if (empty) chain.insertContent('—').run()
          else chain.splitBlock().insertContent('—').run()
        }}
      >
        <MessageSquare size={16} />
      </ToolbarButton>
      <ToolbarButton
        title="Sangría de primera línea (clic para activarla o quitarla en este párrafo)"
        disabled={!editor.isActive('paragraph')}
        active={editor.isActive('paragraph') && paragraphIndented(editor)}
        onClick={() => {
          const ind = paragraphIndented(editor)
          editor
            .chain()
            .focus()
            .updateAttributes('paragraph', { sangria: ind ? null : 'on' })
            .run()
        }}
      >
        <Pilcrow size={16} />
      </ToolbarButton>
      <ToolbarButton
        title="Disminuir sangría del párrafo"
        disabled={
          (editor.getAttributes(
            editor.isActive('heading') ? 'heading' : 'paragraph',
          ).indent || 0) === 0
        }
        onClick={() => {
          const type = editor.isActive('heading') ? 'heading' : 'paragraph'
          const lvl = editor.getAttributes(type).indent || 0
          editor
            .chain()
            .focus()
            .updateAttributes(type, { indent: Math.max(0, lvl - 1) })
            .run()
        }}
      >
        <IndentDecrease size={16} />
      </ToolbarButton>
      <ToolbarButton
        title="Aumentar sangría del párrafo (estilo Word)"
        onClick={() => {
          const type = editor.isActive('heading') ? 'heading' : 'paragraph'
          const lvl = editor.getAttributes(type).indent || 0
          editor
            .chain()
            .focus()
            .updateAttributes(type, { indent: Math.min(8, lvl + 1) })
            .run()
        }}
      >
        <IndentIncrease size={16} />
      </ToolbarButton>
      <Divider />
      <ToolbarButton
        title="Deshacer (Ctrl+Z)"
        disabled={!editor.can().undo()}
        onClick={() => editor.chain().focus().undo().run()}
      >
        <Undo2 size={16} />
      </ToolbarButton>
      <ToolbarButton
        title="Rehacer (Ctrl+Y)"
        disabled={!editor.can().redo()}
        onClick={() => editor.chain().focus().redo().run()}
      >
        <Redo2 size={16} />
      </ToolbarButton>
    </div>
  )
}

export function ChapterEditor({ chapter }: { chapter: Chapter }) {
  const editorFont = useUi((s) => s.editorFont)
  const [title, setTitle] = useState(chapter.title)
  const [status, setStatus] = useState(chapter.status)
  const [words, setWords] = useState(chapter.wordCount)
  const [saved, setSaved] = useState(true)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [styleOpen, setStyleOpen] = useState(false)

  const patchData = useRef<Partial<Chapter>>({})
  const patchTimer = useRef<number | null>(null)
  const lastWords = useRef(chapter.wordCount)

  // Detecta si la barra sticky ya se "pegó" al tope (para compactarla).
  // Ojo: el scroll no ocurre en window, sino en el contenedor interno del
  // layout (sidebar + área con overflow). Buscamos ese ancestro scrolleable.
  const barRef = useRef<HTMLDivElement>(null)
  const [stuck, setStuck] = useState(false)

  useEffect(() => {
    const el = barRef.current
    if (!el) return

    let scroller: HTMLElement | null = el.parentElement
    while (scroller && scroller !== document.body) {
      const oy = getComputedStyle(scroller).overflowY
      if (oy === 'auto' || oy === 'scroll') break
      scroller = scroller.parentElement
    }

    const isWindow = !scroller || scroller === document.documentElement

    const onScroll = () => {
      const top = el.getBoundingClientRect().top
      const limit = isWindow ? 0 : scroller!.getBoundingClientRect().top
      setStuck(top <= limit + 1)
    }

    onScroll()
    const target: HTMLElement | Window = isWindow ? window : scroller!
    target.addEventListener('scroll', onScroll, { passive: true })
    return () => target.removeEventListener('scroll', onScroll)
  }, [])

  async function flushPatch() {
    if (Object.keys(patchData.current).length === 0) return
    const data = { ...patchData.current, updatedAt: now() }
    const hadContent = 'content' in patchData.current
    patchData.current = {}
    await db.chapters.update(chapter.id, data)
    await touchProject(chapter.projectId)
    setSaved(true)
    // Instantánea automática del historial (throttled dentro de maybeAutoVersion).
    if (hadContent) {
      const fresh = await db.chapters.get(chapter.id)
      if (fresh) void maybeAutoVersion(fresh)
    }
  }

  function patch(part: Partial<Chapter>, immediate = false) {
    patchData.current = { ...patchData.current, ...part }
    setSaved(false)
    if (patchTimer.current) window.clearTimeout(patchTimer.current)
    if (immediate) void flushPatch()
    else patchTimer.current = window.setTimeout(() => void flushPatch(), 500)
  }

    // --- Imágenes por referencia (Opción B) ---
  const blobToId = useRef(new Map<string, string>())
  const [readyHtml, setReadyHtml] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    void hydrateChapterHtml(chapter.content, chapter.id, chapter.projectId).then(
      (r) => {
        if (cancelled) return
        blobToId.current = r.blobToId
        setReadyHtml(r.html)
      },
    )
    return () => {
      cancelled = true
    }
  }, [chapter.id])
  const editor = useEditor(
    {
      autofocus: 'end',
      extensions: [
        StarterKit,
        ManuscriptFormat,
        LocateHighlight,
        Placeholder.configure({
          placeholder: 'Había una vez… empieza a escribir tu historia aquí.',
        }),
        Image.configure({
          inline: false,
          allowBase64: true,
          HTMLAttributes: {
            style:
              'max-width: 100%; height: auto; margin: 1em 0;',
          },
        }),
        Mention.configure({
          HTMLAttributes: { class: 'mention' },
          renderText: ({ node }) => `@${node.attrs.label ?? node.attrs.id}`,
          suggestion: makeMentionSuggestion(chapter.projectId),
        }),
      ],
      content: readyHtml ?? '<p></p>', // ✏️ CAMBIO 1: hidratado cuando esté listo
      onUpdate: ({ editor }) => {
        // ✏️ CAMBIO 2: deshidratar antes de guardar (nunca blobs en la BD)
        const html = dehydrateChapterHtml(editor.getHTML(), blobToId.current)
        const wc = countWords(html)
        setWords(wc)
        const delta = wc - lastWords.current
        lastWords.current = wc
        if (delta > 0) void logWords(delta)
        patch({ content: html, wordCount: wc })
      },
      editorProps: {
        attributes: {
          spellcheck: 'true',
          class: cn(
            'tiptap min-h-[55vh] max-w-none leading-[1.85]',
            editorFont === 'serif'
              ? 'font-serif text-[1.13rem]'
              : 'font-sans text-[1.02rem]',
          ),
        },
        handleKeyDown: (view, event) => {
          // Heredar sangría al presionar Enter
          if (event.key === 'Enter' && !event.shiftKey) {
            const { $from } = view.state.selection
            const currentPara = $from.parent
            if (currentPara.type.name === 'paragraph') {
              const sangria = currentPara.attrs.sangria
              // Programar la herencia después de que TipTap cree el nuevo párrafo
              setTimeout(() => {
                const { $from: newFrom } = view.state.selection
                const newPara = newFrom.parent
                if (newPara.type.name === 'paragraph' && newPara.attrs.sangria !== sangria) {
                  view.dispatch(
                    view.state.tr.setNodeMarkup(newFrom.before(), undefined, {
                      ...newPara.attrs,
                      sangria,
                    })
                  )
                }
              }, 0)
            }
          }
          return false
        },
      },
    },
    [readyHtml], // ✏️ CAMBIO 3: recrear el editor cuando llega el contenido
  )

  // Guardar lo pendiente al desmontar (cambio de capítulo)
  useEffect(() => {
    return () => {
      if (patchTimer.current) window.clearTimeout(patchTimer.current)
      void flushPatch()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Registrar el flush (para exportar lo último) y guardar lo pendiente si se
  // cierra/oculta la pestaña (no solo al desmontar React).
  useEffect(() => {
    const flush = () => void flushPatch()
    setActiveEditorFlush(flushPatch)
    const onVis = () => {
      if (document.visibilityState === 'hidden') flush()
    }
    document.addEventListener('visibilitychange', onVis)
    window.addEventListener('pagehide', flush)
    return () => {
      setActiveEditorFlush(null)
      document.removeEventListener('visibilitychange', onVis)
      window.removeEventListener('pagehide', flush)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Línea base del historial: guarda el estado actual la primera vez que se abre
  // el capítulo (idempotente y a prueba de StrictMode, ver repo).
  useEffect(() => {
    void ensureChapterBaseline(chapter)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chapter.id])

  // Al restaurar una versión del historial: recargar el editor con ese texto
  // (cambio externo explícito; no interfiere con la escritura normal).
  // Opcion B: la version guardada usa image://id -> hidratar para mostrarlas,
  // y persistir deshidratado para que la BD no quede con el texto anterior.
  async function handleRestored(content: string, wordCount: number) {
    if (!editor) return
    const r = await hydrateChapterHtml(content, chapter.id, chapter.projectId)
    blobToId.current = r.blobToId
    editor.commands.setContent(r.html || '<p></p>', { emitUpdate: false })
    patch({ content: dehydrateChapterHtml(r.html, blobToId.current), wordCount })
    setWords(wordCount)
    lastWords.current = wordCount
    setSaved(true)
  }
  
  return (
        <div className="mx-auto flex min-h-full w-full max-w-3xl flex-col px-6">
        {/* Cabecera transitoria: título + estado (se va con el scroll) */}
      <div className="flex items-center gap-3 pt-8">
        <input
          value={title}
          onChange={(e) => {
            setTitle(e.target.value)
            patch({ title: e.target.value })
          }}
          placeholder="Título del capítulo"
          className="min-w-0 flex-1 bg-transparent font-serif text-3xl font-semibold outline-none placeholder:text-muted-foreground/50"
        />
        <select
          value={status}
          onChange={(e) => {
            const v = e.target.value as Chapter['status']
            setStatus(v)
            patch({ status: v }, true)
          }}
          className="h-8 shrink-0 cursor-pointer rounded-full border border-border bg-card px-3 text-xs font-medium text-muted-foreground outline-none"
        >
          {CHAPTER_STATUS.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label}
            </option>
          ))}
        </select>
      </div>

      {/* Barra de estado PERMANENTE: sticky con fondo sólido (no translúcido) */}
      {/* COMENTADO - reemplazado por barra integrada
      <div className="sticky top-0 z-20 -mx-6 bg-card px-6 py-2">
        <div className="flex items-center gap-3 text-xs text-muted-foreground">
          <span>{words.toLocaleString('es-ES')} palabras</span>
          <span className="flex items-center gap-1">
            {saved ? (
              <>
                <Check size={13} /> Guardado
              </>
            ) : (
              <>
                <Loader2 size={13} className="animate-spin" /> Guardando…
              </>
            )}
          </span>
          <div className="ml-auto flex items-center gap-1">
            <button
              onClick={() => {
                void flushPatch()
                setStyleOpen(true)
              }}
              title="Estilo: repeticiones y vocabulario"
              className="flex items-center gap-1 rounded-md px-2 py-1 transition hover:bg-muted hover:text-foreground"
            >
              <Sparkles size={13} /> Estilo
            </button>
            <button
              onClick={() => {
                void flushPatch()
                setHistoryOpen(true)
              }}
              title="Historial de versiones"
              className="flex items-center gap-1 rounded-md px-2 py-1 transition hover:bg-muted hover:text-foreground"
            >
              <History size={13} /> Historial
            </button>
          </div>
        </div>
      </div>
      */}

      {/* Barra permanente integrada (Fase 1): estado + herramientas en un solo bloque */}
      <div
        ref={barRef}
        className={cn(
          'sticky top-0 z-20 -mx-6 border-b border-border bg-card px-6 transition-all duration-200',
          stuck ? 'pt-1 pb-0' : 'pt-2 pb-0',
        )}
      >
        {/* Fila superior: palabras, guardado, estilo, historial */}
        <div className="flex items-center gap-3 text-xs text-muted-foreground">
          <span>{words.toLocaleString('es-ES')} palabras</span>
          <span className="flex items-center gap-1">
            {saved ? (
              <>
                <Check size={13} /> Guardado
              </>
            ) : (
              <>
                <Loader2 size={13} className="animate-spin" /> Guardando…
              </>
            )}
          </span>
          <div className="ml-auto flex items-center gap-1">
            <button
              onClick={() => {
                void flushPatch()
                setStyleOpen(true)
              }}
              title="Estilo: repeticiones y vocabulario"
              className="flex items-center gap-1 rounded-md px-2 py-1 transition hover:bg-muted hover:text-foreground"
            >
              <Sparkles size={13} /> Estilo
            </button>
            <button
              onClick={() => {
                void flushPatch()
                setHistoryOpen(true)
              }}
              title="Historial de versiones"
              className="flex items-center gap-1 rounded-md px-2 py-1 transition hover:bg-muted hover:text-foreground"
            >
              <History size={13} /> Historial
            </button>
          </div>
        </div>

        {/* Fila inferior: Toolbar (se compacta al pegarse) */}
        {editor && readyHtml !== null && (
          <div className={stuck ? 'mt-0' : 'mt-2'}>
          <Toolbar editor={editor} chapter={chapter} blobToId={blobToId} stuck={stuck} />
          </div>
        )}
      </div>

      {/* Barra de herramientas (sticky, pegada debajo del estado) */}
      {/* COMENTADO - reemplazado por barra integrada
      <div className="sticky top-10 z-10 -mx-6 px-6 py-2 pointer-events-none">
        {editor && readyHtml !== null && (
          <Toolbar editor={editor} chapter={chapter} blobToId={blobToId} />
        )}
      </div>
      */}

      {/* Lienzo de escritura */}
      <div className="flex-1 cursor-text pb-40 pt-5" onClick={() => editor?.chain().focus().run()}>
        <EditorContent editor={editor} />
      </div>

      {historyOpen && (
        <ChapterHistory
          chapter={chapter}
          onClose={() => setHistoryOpen(false)}
          onRestored={handleRestored}
        />
      )}

      {styleOpen && editor && (
        <StyleAnalysis
          content={editor.getHTML()}
          onClose={() => setStyleOpen(false)}
          onLocate={(query, kind) => {
            // Cerramos el panel (tapa el texto) y saltamos a la palabra/frase.
            setStyleOpen(false)
            if (kind === 'echo') locateEcho(editor, query)
            else locateAll(editor, query)
          }}
        />
      )}
    </div>
  )
}
