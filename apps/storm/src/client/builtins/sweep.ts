const sweepMs = 5000

const applyAt = (kind: string, progress: number): void => {
  const svg = document.querySelector(".live-graph-canvas")
  const thoth = document.querySelector(".thoth-host")
  if (kind === "thoth") {
    const detail = { x: -progress * 4000, y: -progress * 2000, zoom: 0.05 + progress * 0.95 }
    thoth?.dispatchEvent(new CustomEvent("thoth-viewport", { detail }))
    return
  }
  const width = Number(svg?.getAttribute("width") ?? 0)
  const height = Number(svg?.getAttribute("height") ?? 0)
  const shown = 1 - progress * 0.95
  svg?.setAttribute(
    "viewBox",
    `${progress * width * 0.5} ${progress * height * 0.3} ${width * shown} ${height * shown}`
  )
}

const step =
  (kind: string, start: number, last: number, deltas: ReadonlyArray<number>) =>
  (now: number): void => {
    const next = [...deltas, now - last]
    applyAt(kind, Math.min(1, (now - start) / sweepMs))
    if (now - start < sweepMs) {
      requestAnimationFrame(step(kind, start, now, next))
      return
    }
    document.body.setAttribute("data-sweep", next.join(","))
  }

const started = (event: Event): void => {
  if (!(event instanceof CustomEvent)) return
  document.body.removeAttribute("data-sweep")
  const kind = String(event.detail)
  requestAnimationFrame((first) => requestAnimationFrame(step(kind, first, first, [])))
}

export const listenForSweeps = (): void => {
  if (typeof window === "undefined") return
  window.addEventListener("spike-sweep", started)
}
