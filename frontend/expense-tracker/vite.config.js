import { defineConfig } from "vite"
import react from "@vitejs/plugin-react"
import tailwindcss from "@tailwindcss/vite"
import { readFileSync } from "node:fs"

// Serve the worker, WASM and language data locally, including during development.
// A scan never needs a third-party script or OCR endpoint.
function scanAssets() {
  const files = new Map([
    ["worker.min.js", "tesseract.js/dist/worker.min.js"],
    ["core.js", "tesseract.js-core/tesseract-core-lstm.wasm.js"],
    ["eng.traineddata.gz", "@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz"],
  ])
  const read = file => readFileSync(new URL("./node_modules/" + file, import.meta.url))
  return {
    name: "statement-ocr",
    configureServer(server) {
      server.middlewares.use("/statement-ocr", (req, res, next) => {
        const file = files.get(req.url.slice(1))
        if (!file) return next()
        res.setHeader("Content-Type", file.endsWith(".js") ? "text/javascript" : "application/gzip")
        res.end(read(file))
      })
    },
    generateBundle() {
      for (const [name, file] of files) {
        this.emitFile({ type: "asset", fileName: "statement-ocr/" + name, source: read(file) })
      }
    },
  }
}

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    scanAssets(),
  ],
})
