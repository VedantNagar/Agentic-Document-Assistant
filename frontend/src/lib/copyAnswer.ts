// "Copy answer" for people who paste into Word or an email.
//
// The AI writes Markdown: "**3 March**" for bold, "| a | b |" for tables.
// Copying that text gives the reader the symbols. So we copy what is on the
// screen instead, in two versions at once: HTML, which Word turns into real
// bold text, headings and tables, and plain text for places such as WhatsApp
// or Notepad. The program you paste into picks the one it understands.

// The answer without the app's own classes, so the pasted text takes the look
// of the document and not of our (perhaps dark) screen.
function cleanCopy(shown: HTMLElement, sourcesTitle: string, sources: string[]): HTMLElement {
  const copy = document.createElement('div')
  copy.innerHTML = shown.innerHTML
  for (const el of copy.querySelectorAll('*'))
    for (const { name } of [...el.attributes]) if (!['href', 'start'].includes(name)) el.removeAttribute(name)

  // Word shows a table without lines unless told otherwise.
  for (const table of copy.querySelectorAll('table')) table.setAttribute('style', 'border-collapse:collapse')
  for (const cell of copy.querySelectorAll('th,td')) cell.setAttribute('style', 'border:1px solid #999;padding:4px 8px;text-align:left')

  if (sources.length > 0) {
    const title = document.createElement('p')
    title.append(Object.assign(document.createElement('strong'), { textContent: sourcesTitle }))
    const list = document.createElement('ul')
    list.append(...sources.map((s) => Object.assign(document.createElement('li'), { textContent: s })))
    copy.append(title, list)
  }
  return copy
}

function plainText(content: HTMLElement): string {
  const copy = content.cloneNode(true) as HTMLElement
  // Bullets and numbers are drawn by the browser and are not part of the text.
  for (const list of copy.querySelectorAll('ul,ol'))
    [...list.children].forEach((item, i) => {
      const marker = list.tagName === 'OL' ? `${(list as HTMLOListElement).start + i}. ` : '• '
      ;(item.querySelector(':scope > p') ?? item).prepend(marker)
    })
  // innerText only keeps line breaks for elements that are on the page.
  copy.style.cssText = 'position:fixed;left:-9999px;top:0;width:60rem'
  copy.setAttribute('aria-hidden', 'true')
  document.body.append(copy)
  const text = copy.innerText
  copy.remove()
  return text.replace(/\n{3,}/g, '\n\n').trim()
}

/** Copies an answer as it is shown, followed by its sources. False if the browser refused. */
export async function copyAnswer(shown: HTMLElement, sourcesTitle: string, sources: string[]): Promise<boolean> {
  const content = cleanCopy(shown, sourcesTitle, sources)
  const html = content.innerHTML
  const text = plainText(content)
  try {
    const part = (type: string, value: string) => ({ [type]: new Blob([value], { type }) })
    await navigator.clipboard.write([new ClipboardItem({ ...part('text/html', html), ...part('text/plain', text) })])
    return true
  } catch {
    // The modern way needs HTTPS and some browsers refuse it. The old way:
    // start a normal copy (it needs something selected) and fill it ourselves.
    const area = document.createElement('textarea')
    area.value = text
    area.style.cssText = 'position:fixed;opacity:0'
    document.body.append(area)
    area.select()
    const fill = (e: ClipboardEvent) => {
      e.preventDefault()
      e.clipboardData?.setData('text/html', html)
      e.clipboardData?.setData('text/plain', text)
    }
    document.addEventListener('copy', fill)
    const ok = document.execCommand('copy')
    document.removeEventListener('copy', fill)
    area.remove()
    return ok
  }
}
