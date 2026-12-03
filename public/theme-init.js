// Apply the saved or system theme before first paint, so there is no light/dark flash.
// A separate file (not inline) so the Content-Security-Policy can forbid inline scripts.
;(function () {
  try {
    var saved = localStorage.getItem('nh.theme')
    var dark = saved && saved !== 'system' ? saved === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches
    document.documentElement.dataset.theme = dark ? 'dark' : 'light'
  } catch {
    // Storage blocked: fall back to the light theme set by CSS.
  }
})()
