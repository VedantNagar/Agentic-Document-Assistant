import { apiBlob } from '../api/client'

// Open an uploaded PDF in a new tab, at a given page if known.
//
// The file needs the login token, so it is downloaded with fetch and shown
// from a temporary blob: URL. Browsers' built-in PDF viewers understand
// "#page=N" and jump straight to the cited page.
export async function openDocument(workspaceId: number, documentId: number, page?: number): Promise<void> {
  // Open the tab now, while still inside the click: a tab opened after an
  // await is treated as a pop-up and blocked by most browsers.
  const tab = window.open('', '_blank')
  if (tab) {
    tab.document.title = 'Opening document…'
    tab.document.body.style.font = '15px system-ui, sans-serif'
    tab.document.body.textContent = 'Opening document…'
  }

  try {
    const blob = await apiBlob(`/workspaces/${workspaceId}/documents/${documentId}/file`)
    const url = URL.createObjectURL(blob)
    const target = page ? `${url}#page=${page}` : url
    if (tab) tab.location.href = target
    else window.location.href = target // pop-ups fully blocked: open here instead
    // Free the memory later; long enough for the viewer to have loaded it.
    setTimeout(() => URL.revokeObjectURL(url), 5 * 60 * 1000)
  } catch (err) {
    tab?.close()
    throw err
  }
}
