import { Extension } from '@tiptap/core'

/** em en que avanza cada nivel de sangría de párrafo entero. */
const BLOCK_STEP = 1.5

/**
 * Formato de manuscrito para párrafos (y nivel de sangría también en títulos):
 * - `sangria` (primera línea, estilo libro): ON por defecto. Se QUITA por párrafo
 *   con la clase `no-sangria`. Es el botón tipo "negrita" (activar/desactivar).
 *   Usar una clase (y no un estilo en línea) evita "hornear" estilos en cada
 *   párrafo: el valor por defecto no renderiza nada y el contenido se mantiene
 *   limpio; el CSS (`.tiptap p` / el manuscrito exportado) pone la sangría.
 * - `indent` (párrafo entero, estilo Word): nivel 0–8 que desplaza el bloque a la
 *   derecha con `margin-left`. Son los botones de aumentar/disminuir sangría. Va
 *   como estilo en línea, así que se conserva al guardar y al exportar.
 * - `align` (alineación del bloque): 'left' | 'center' | 'right' | null. En texto
 *   usa `text-align`; en imágenes usa márgenes automáticos (text-align no aplica
 *   a elementos inline). También estilo en línea → sobrevive al export.
 */
export const ManuscriptFormat = Extension.create({
  name: 'manuscriptFormat',
  addGlobalAttributes() {
    return [
      {
        types: ['paragraph'],
        attributes: {
          // Sangría de primera línea. Estado triple para poder respetar la
          // convención (1er párrafo a ras) Y dejar forzarla/quitarla por párrafo:
          //   null  = por defecto (lo decide el CSS: a ras el 1º, sangrado el resto)
          //   'on'  = forzar sangría (p. ej. sangrar también el primer párrafo)
          //   'off' = forzar sin sangría
          // Va por CLASE (no estilo en línea) para no "hornear" estilos: el valor
          // por defecto no renderiza nada y el contenido se mantiene limpio.
          sangria: {
            default: null,
            parseHTML: (el) => {
              const cl = (el as HTMLElement).classList
              if (cl.contains('sangria-on')) return 'on'
              if (cl.contains('no-sangria')) return 'off'
              return null
            },
            renderHTML: (attrs) => {
              if (attrs.sangria === 'on') return { class: 'sangria-on' }
              if (attrs.sangria === 'off') return { class: 'no-sangria' }
              return {}
            },
          },
        },
      },
      {
        types: ['paragraph', 'heading'],
        attributes: {
          indent: {
            default: 0,
            parseHTML: (el) => {
              const ml = (el as HTMLElement).style?.marginLeft
              if (!ml) return 0
              const n = Math.round(parseFloat(ml) / BLOCK_STEP)
              return Number.isFinite(n) ? Math.max(0, Math.min(8, n)) : 0
            },
            renderHTML: (attrs) =>
              attrs.indent
                ? { style: `margin-left: ${attrs.indent * BLOCK_STEP}em` }
                : {},
          },
        },
      },
      {
        // Alineación: texto con text-align, imágenes con márgenes automáticos.
        // Distinguimos el tipo de nodo por la presencia de `src` (solo imagen lo tiene).
        types: ['paragraph', 'heading', 'image'],
        attributes: {
          align: {
            default: null,
            parseHTML: (el) => {
              const st = (el as HTMLElement).style
              const ta = st?.textAlign
              if (ta === 'center' || ta === 'right' || ta === 'left') return ta
              // Imagen centrada/desplazada por márgenes
              if (st?.marginLeft === 'auto' && st?.marginRight === 'auto')
                return 'center'
              if (st?.marginLeft === 'auto' && st?.marginRight === '0px')
                return 'right'
              if (st?.marginLeft === '0px' && st?.marginRight === 'auto')
                return 'left'
              return null
            },
            renderHTML: (attrs) => {
              if (!attrs.align) return {}
              if (attrs.src !== undefined) {
                // Es una imagen: alinear con display block + márgenes
                if (attrs.align === 'center')
                  return { style: 'display: block; margin-left: auto; margin-right: auto' }
                if (attrs.align === 'right')
                  return { style: 'display: block; margin-left: auto; margin-right: 0' }
                return { style: 'display: block; margin-left: 0; margin-right: auto' }
              }
              return { style: `text-align: ${attrs.align}` }
            },
          },
        },
      },
    ]
  },
})