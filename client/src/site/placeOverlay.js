export const placeOverlay = (trigger, menu, { gap = 6, matchWidth = true, prefer = 'auto' } = {}) => {
  if (!trigger || !menu) return null
  const rect = trigger.getBoundingClientRect()
  const width = matchWidth ? rect.width : Math.max(rect.width, menu.offsetWidth || rect.width)
  const height = menu.offsetHeight || 240
  const vw = window.innerWidth
  const vh = window.innerHeight
  const spaceBelow = vh - rect.bottom - gap
  const spaceAbove = rect.top - gap
  const openUp =
    prefer === 'top'
      ? spaceAbove >= Math.min(height, 180) || spaceAbove > spaceBelow
      : spaceBelow < Math.min(height, 220) && spaceAbove > spaceBelow
  const maxHeight = Math.max(140, Math.min(320, openUp ? spaceAbove - 8 : spaceBelow - 8))
  let top = openUp ? rect.top - gap - Math.min(height, maxHeight) : rect.bottom + gap
  top = Math.min(Math.max(8, top), vh - 8 - Math.min(height, maxHeight))
  let left = rect.left
  left = Math.min(Math.max(8, left), vw - width - 8)
  return {
    position: 'fixed',
    top: `${Math.round(top)}px`,
    left: `${Math.round(left)}px`,
    width: `${Math.round(width)}px`,
    maxHeight: `${Math.round(maxHeight)}px`,
    zIndex: 320,
  }
}

export const bindOverlay = (reposition) => {
  reposition()
  const onScroll = () => reposition()
  window.addEventListener('resize', reposition)
  window.addEventListener('scroll', onScroll, true)
  return () => {
    window.removeEventListener('resize', reposition)
    window.removeEventListener('scroll', onScroll, true)
  }
}
