// Docket #108 — lays a document out into fixed page boxes so that EVERY printed
// page carries the same header and footer. The browser cannot be relied on for
// this: Chrome stops repeating a table header taller than about a quarter of a
// page, and a downloaded PDF is a picture that knows nothing about pages.
//
// The source marks its parts with data attributes:
//   data-doc-header   repeated at the top of every page
//   data-doc-footer   repeated at the bottom of every page
//   data-doc-section  a run of pages; each section starts on a new page
//     data-doc-intro    on the section's first page only
//     data-doc-table    the table (or its wrapper) whose rows are paged, with
//                       the column headings repeated
//     data-doc-closing  once, after the section's last row (e.g. the total)
//
// Existing nodes are only cloned and moved; nothing is built from data.

/** Rounding room, so a page that fits by layout does not spill when printed. */
const SPILL_ALLOWANCE = 0.5

type Parts = { header: HTMLElement; footer: HTMLElement; sections: HTMLElement[] }

type PageBuilder = {
  newPage: () => HTMLElement
  /** Adds to the current page's body, above the footer. */
  add: (node: Node) => void
  remove: (node: Element) => void
  overflows: () => boolean
  pages: HTMLElement[]
}

function readParts(source: HTMLElement): Parts {
  const header = source.querySelector<HTMLElement>('[data-doc-header]')
  const footer = source.querySelector<HTMLElement>('[data-doc-footer]')
  const sections = Array.from(source.querySelectorAll<HTMLElement>('[data-doc-section]'))
  if (!header || !footer || sections.length === 0) {
    throw new Error('document_parts_missing')
  }
  return { header, footer, sections }
}

function pageBuilder(
  source: HTMLElement,
  target: HTMLElement,
  parts: Parts,
  pageHeight: number
): PageBuilder {
  const doc = source.ownerDocument
  const pages: HTMLElement[] = []
  let body: HTMLElement
  return {
    pages,
    newPage: () => {
      // The source's own classes carry the padding and the type size.
      const page = doc.createElement('div')
      page.className = source.className
      page.setAttribute('data-doc-page', '')
      page.style.cssText = `display:flex;flex-direction:column;box-sizing:border-box;min-height:${pageHeight}px;`
      body = doc.createElement('div')
      const footer = doc.createElement('div')
      footer.style.marginTop = 'auto'
      footer.appendChild(parts.footer.cloneNode(true))
      page.append(parts.header.cloneNode(true), body, footer)
      target.appendChild(page)
      pages.push(page)
      return page
    },
    add: (node) => {
      body.appendChild(node)
    },
    remove: (node) => node.remove(),
    // min-height lets a page grow, so growing past it is what overflow means.
    overflows: () =>
      pages[pages.length - 1].getBoundingClientRect().height > pageHeight + SPILL_ALLOWANCE,
  }
}

/** An empty copy of the table (and its wrapper) with the column headings, each
 * held to the source's width so every page lines up. */
function emptyTable(host: HTMLElement): { node: HTMLElement; tbody: HTMLElement } {
  const sourceTable = (host.matches('table') ? host : host.querySelector('table')) as HTMLElement
  const table = sourceTable.cloneNode(false) as HTMLElement
  const thead = sourceTable.querySelector('thead')
  if (thead) {
    const copy = thead.cloneNode(true) as HTMLElement
    const widths = Array.from(
      thead.querySelectorAll('th'),
      (th) => th.getBoundingClientRect().width
    )
    copy.querySelectorAll('th').forEach((th, i) => {
      th.style.width = `${widths[i]}px`
    })
    table.appendChild(copy)
  }
  const tbody = sourceTable.ownerDocument.createElement('tbody')
  table.appendChild(tbody)
  if (host === sourceTable) return { node: table, tbody }
  const wrapper = host.cloneNode(false) as HTMLElement
  wrapper.appendChild(table)
  return { node: wrapper, tbody }
}

function layoutRows(builder: PageBuilder, host: HTMLElement): void {
  let table = emptyTable(host)
  builder.add(table.node)
  const rows = Array.from(host.querySelectorAll<HTMLTableRowElement>('tbody > tr'))
  for (const row of rows) {
    const copy = row.cloneNode(true) as HTMLElement
    table.tbody.appendChild(copy)
    if (!builder.overflows()) continue
    // A row taller than a whole page stays where it is rather than looping.
    const onlyRowOnPage = table.tbody.children.length === 1
    const pageIsFresh = table.node.parentElement?.children.length === 1
    if (onlyRowOnPage && pageIsFresh) continue
    copy.remove()
    // Nothing left under the headings: take them off this page too.
    if (table.tbody.children.length === 0) builder.remove(table.node)
    builder.newPage()
    table = emptyTable(host)
    builder.add(table.node)
    table.tbody.appendChild(copy)
  }
}

function layoutSection(builder: PageBuilder, section: HTMLElement): void {
  builder.newPage()
  const intro = section.querySelector<HTMLElement>('[data-doc-intro]')
  if (intro) builder.add(intro.cloneNode(true))
  const table = section.querySelector<HTMLElement>('[data-doc-table]')
  if (table) layoutRows(builder, table)
  const closing = section.querySelector<HTMLElement>('[data-doc-closing]')
  if (!closing) return
  const copy = closing.cloneNode(true) as HTMLElement
  builder.add(copy)
  if (!builder.overflows()) return
  copy.remove()
  builder.newPage()
  builder.add(copy)
}

/**
 * Builds the pages of `source` into `target`, which must be in the same document
 * and already attached at the width the pages print at. Returns the pages. On any
 * failure the half-built pages are removed and the error is thrown, leaving the
 * source as it was, so a caller can still print or download it unpaginated.
 */
export function layoutPages(
  source: HTMLElement,
  target: HTMLElement,
  pageHeight: number
): HTMLElement[] {
  const parts = readParts(source)
  const builder = pageBuilder(source, target, parts, pageHeight)
  try {
    for (const section of parts.sections) layoutSection(builder, section)
  } catch (error) {
    builder.pages.forEach((page) => page.remove())
    throw error
  }
  return builder.pages
}

/** Resolves once every image under `root` has loaded or failed, and the fonts
 * are in: measuring before that gives the wrong heights. */
export async function whenReadyToMeasure(root: HTMLElement): Promise<void> {
  const images = Array.from(root.querySelectorAll('img'))
  await Promise.all(
    images.map((img) =>
      img.complete
        ? Promise.resolve()
        : new Promise<void>((resolve) => {
            img.addEventListener('load', () => resolve(), { once: true })
            img.addEventListener('error', () => resolve(), { once: true })
          })
    )
  )
  await root.ownerDocument.fonts?.ready
}
