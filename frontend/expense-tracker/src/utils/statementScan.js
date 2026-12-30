import { createWorker, OEM, PSM } from "tesseract.js"

// A failed worker or language download must let the user return to file selection.
async function withTimeout(job, message) {
  let timer
  try {
    return await Promise.race([job, new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(message)), 60000)
    })])
  } finally {
    clearTimeout(timer)
  }
}

export async function openScanner() {
  const base = new URL("/statement-ocr/", window.location.origin).href
  const startError = "Could not start the scan reader. Check your connection and retry, or use CSV."
  const start = new Promise((resolve, reject) => {
    createWorker("eng", OEM.LSTM_ONLY, {
      workerPath: base + "worker.min.js",
      corePath: base + "core.js",
      langPath: base,
      cacheMethod: "none",
      workerBlobURL: false,
      errorHandler: reject,
    }).then(resolve, reject)
  })
  let worker
  try {
    worker = await withTimeout(start, startError)
  } catch {
    start.then(late => late.terminate(), () => {})
    throw new Error(startError)
  }
  return {
    close: () => worker.terminate(),
    async read(page) {
      const original = page.getViewport({ scale: 1 })
      const scale = Math.min(3, 2900 / Math.max(original.width, original.height))
      const viewport = page.getViewport({ scale })
      const canvas = document.createElement("canvas")
      canvas.width = Math.ceil(viewport.width)
      canvas.height = Math.ceil(viewport.height)
      try {
        await page.render({ canvasContext: canvas.getContext("2d"), viewport }).promise
        const message = "Scan reading timed out. Try a smaller statement or use CSV."
        await withTimeout(worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK, preserve_interword_spaces: "1" }), message)
        const { data } = await withTimeout(worker.recognize(canvas, {}, { tsv: true }), message)
        const items = []
        for (const line of data.tsv.split("\n")) {
          const fields = line.split("\t")
          if (fields[0] !== "5" || !fields[11]?.trim()) continue
          const [x,y,width,height] = fields.slice(6,10).map(Number)
          // Convert word boxes to the same coordinate system as text-based PDFs.
          const unit = 600 / viewport.width
          items.push({ str: fields[11], width: width * unit, scan: true,
            transform: [1, 0, 0, 1, x * unit, (canvas.height - y - height / 2) * unit] })
        }
        return items
      } finally { canvas.width = canvas.height = 0 }
    },
  }
}
