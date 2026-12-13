import { createServer } from 'vite';
import { basename, join, resolve } from 'node:path';
import { existsSync } from 'node:fs';

// Run on loopback with local OCR assets. No user profile, network uploads or screenshots.
export async function openReader(root, privateDir, interactive = false) {
  const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
  const browser = await chromium.launch({ headless: !interactive, channel: process.env.CHROME_CHANNEL || 'chrome', args: ['--enable-precise-memory-info'] });
  const server = await createServer({ root, configFile: false, envFile: false, publicDir: false,
    server: { host: '127.0.0.1', port: 0, hmr: false }, logLevel: 'error',
    optimizeDeps: { include: ['tesseract.js', 'mediabunny'] },
  });
  await server.listen();
  const url = server.resolvedUrls.local[0];
  const context = await browser.newContext({ serviceWorkers: 'block' });
  await context.route('**/*', (route) => {
    const href = route.request().url();
    if (href === url + 'benchmark.html') return route.fulfill({ contentType: 'text/html',
      body: '<input type="file"><video muted playsinline></video>' });
    if (href.startsWith(url) || href.startsWith('blob:')) return route.continue();
    const name = basename(new URL(href).pathname);
    const path = ['eng.traineddata.gz','jpn.traineddata.gz'].includes(name) ? join(privateDir, 'models', name)
      : name === 'worker.min.js' ? resolve('node_modules/tesseract.js/dist', name)
        : /^tesseract-core[-\w]*\.wasm\.js$/.test(name) ? resolve('node_modules/tesseract.js-core', name) : null;
    if (!path || !existsSync(path)) return route.abort();
    return route.fulfill({ path, headers: { 'Access-Control-Allow-Origin': '*' } });
  });
  return {
    close: () => Promise.all([browser.close(), server.close()]),
    async read(row, v2, notes, fusion) {
      const page = await context.newPage();
      try {
        await page.goto(url + 'benchmark.html');
        const live = row.mode === 'youtube';
        if (!live) await page.setInputFiles('input', resolve(privateDir, row.file));
        const result = page.evaluate(async ({ simulated, live, at, v2, notes, fusion, contentRect }) => {
          const source = document.querySelector('video');
          const file = document.querySelector('input').files[0];
          let video = source;
          const once = (target, event) => new Promise((ok, fail) => {
            target.addEventListener(event, ok, { once: true });
            target.addEventListener('error', () => fail(new Error('decode')), { once: true });
          });
          if (live) {
            const button = document.createElement('button');
            button.textContent = '재생 중인 YouTube 탭 공유';
            document.querySelector('input').replaceWith(button);
            const stream = await new Promise((resolve, reject) => {
              button.onclick = () => navigator.mediaDevices.getDisplayMedia({
                video: { displaySurface: 'browser' }, audio: false,
              }).then(resolve, reject);
            });
            if (stream.getVideoTracks()[0]?.getSettings().displaySurface !== 'browser') {
              stream.getTracks().forEach(track => track.stop());
              throw new Error('Expected a shared browser tab');
            }
            button.disabled = true;
            source.srcObject = stream;
            await source.play();
          } else {
            const loaded = once(source, 'loadeddata');
            source.src = URL.createObjectURL(file);
            await loaded;
            if (at) {
              const ready = once(source, 'seeked');
              source.currentTime = at;
              await ready;
            }
          }
          const { recognizeChartText } = await import('/src/features/layoutAnalysis/ocr.js');
          if (simulated) {
            video = document.createElement('video');
            video.muted = true;
            video.srcObject = source.captureStream();
            await source.play();
            await video.play();
          }
          const start = performance.now();
          let geometry;
          if (notes || (v2 && !simulated)) {
            const { detectGeometryMultiFrame } = await import('/src/features/layoutAnalysis/geometryPipeline.js');
            geometry = await detectGeometryMultiFrame(video, { contentRect, advanced: notes }).catch(() => null);
          }
          const reading = performance.now();
          const value = await recognizeChartText(video, undefined, contentRect, { v2, side: geometry?.side })
            .catch(error => { if (!notes) throw error; return { ocrUnavailable: true }; });
          const result = { width: video.videoWidth, height: video.videoHeight,
            ocrMs: Math.round(performance.now() - reading), ocrUnavailable: !!value.ocrUnavailable, heapBytes: performance.memory?.usedJSHeapSize,
            titles: value.titles, artists: value.artists, difficulties: value.difficulties,
            evidence: value.evidence, difficultyConflict: value.difficultyConflict,
            level: value.levels?.best?.level, colorDifficulty: value.colorDifficulty,
            textDifficulty: value.textDifficulty, difficultyEvidence: value.difficultyEvidence };
          if (notes) {
            try {
              if (!geometry) throw new Error('geometry');
              result.geometrySide = geometry.side;
              result.failure = 'notes';
              const { startAnalysis } = await import('/src/features/layoutAnalysis/analysisRun.js');
              const track = video.srcObject?.getVideoTracks()[0];
              const { analysisStartSeconds } = await import('/src/features/layoutAnalysis/videoSampling.js');
              const startSeconds = analysisStartSeconds(source);
              const durationMs = live ? 30000 : Math.min(30000, (source.duration - startSeconds) * 1000);
              result.observedNotes = await startAnalysis({ source: simulated || live ? { kind:'stream', track }
                : { kind:'file', file, startSeconds }, geometry, width: video.videoWidth,
                height: video.videoHeight, durationMs, fusion }).result;
              result.failure = null;
            } catch { result.failure ||= 'geometry'; }
          }
          result.browserMs = Math.round(performance.now() - start);
          return result;
        }, { live, simulated: row.mode === 'simulated', at: row.at || 0, v2, notes, fusion,
          contentRect: row.contentRect || null });
        let timer;
        try {
          return await Promise.race([result, new Promise((_, reject) => {
            timer = setTimeout(() => reject(new Error('capture timeout')), live ? 210000 : 90000);
          })]);
        } finally { clearTimeout(timer); }
      } finally { await page.close(); }
    },
  };
}
