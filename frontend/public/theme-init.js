// Runs before the page is drawn: apply the saved or system theme now,
// otherwise a dark-mode user sees a white flash while React loads.
// A file of its own, not inline in index.html, because the
// Content-Security-Policy only allows scripts from this site's own files.
;(function () {
  try {
    var t = localStorage.getItem('theme') || 'system'
    var dark = t === 'dark' || (t === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches)
    if (dark) document.documentElement.classList.add('dark')
  } catch (e) {}
})()
