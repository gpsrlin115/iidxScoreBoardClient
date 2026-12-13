import { createServer } from 'vite';
import { basename, join, resolve } from 'node:path';
import { existsSync } from 'node:fs';

const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
// Hosts a YouTube embed needs to play. Only a live row reaches them.
const PLAYBACK_HOST = /(?:^|\.)(?:youtube\.com|youtube-nocookie\.com|googlevideo\.com|ytimg\.com|ggpht\.com|gstatic\.com|googleapis\.com|google\.com|doubleclick\.net)$/;

const benchmarkPage = (href) => {
  const videoId = new URL(href).searchParams.get('live');
  if (!videoId) return '<input type="file"><video muted playsinline></video>';
  if (!VIDEO_ID.test(videoId)) throw new Error('Invalid live video id');
  const origin = new URL(href).origin;
  // The app's embed address, muted so it may start without a gesture. Controls,
  // captions and annotations stay off so nothing covers the game screen.
  const src = 'https://www.youtube.com/embed/' + videoId + '?enablejsapi=1&playsinline=1&rel=0&autoplay=1&mute=1'
    + '&controls=0&disablekb=1&iv_load_policy=3&cc_load_policy=0&origin=' + encodeURIComponent(origin);
  // Same capture target as the app: an isolated box around the player.
  return '<body style="margin:0;background:#000"><div id="target" style="isolation:isolate;width:1280px;height:720px;background:#000">'
    + '<iframe width="1280" height="720" style="border:0;display:block" allow="autoplay; encrypted-media" src="' + src + '"></iframe>'
    + '</div><input type="file" hidden><video muted playsinline style="width:320px"></video></body>';
};

// Run on loopback with local OCR assets. No user profile, uploads or screenshots.
// A live row plays a public YouTube video on the benchmark page and shares that
// tab through the app's own capture code. --auto-accept-this-tab-capture answers
// the browser's "share this tab" prompt; LIVE_CAPTURE=prompt leaves it to a person.
// Live rows run headless by default. A visible window lets the real pointer
// bring YouTube's title bar over the banner, which silently skews a reading;
// a video that will not start headless fails explicitly instead. LIVE_HEADED=1
// shows the window for such a video; keep the pointer off it meanwhile.
export async function openReader(root, privateDir, live = false) {
  const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
  const prompt = process.env.LIVE_CAPTURE === 'prompt';
  const args = ['--enable-precise-memory-info', ...live ? ['--autoplay-policy=no-user-gesture-required',
    ...prompt ? [] : ['--auto-accept-this-tab-capture']] : []];
  const browser = await chromium.launch({ headless: !live || (!prompt && process.env.LIVE_HEADED !== '1'),
    channel: process.env.CHROME_CHANNEL || 'chrome', args });
  const server = await createServer({ root, configFile: false, envFile: false, publicDir: false,
    server: { host: '127.0.0.1', port: 0, hmr: false }, logLevel: 'error',
    optimizeDeps: { include: ['tesseract.js', 'mediabunny'] },
  });
  await server.listen();
  const url = server.resolvedUrls.local[0];
  const context = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 1360, height: 860 } });
  await context.route('**/*', (route) => {
    const href = route.request().url();
    if (href.split('?')[0] === url + 'benchmark.html') return route.fulfill({ contentType: 'text/html', body: benchmarkPage(href) });
    if (href.startsWith(url) || href.startsWith('blob:')) return route.continue();
    const name = basename(new URL(href).pathname);
    const path = ['eng.traineddata.gz','jpn.traineddata.gz'].includes(name) ? join(privateDir, 'models', name)
      : name === 'worker.min.js' ? resolve('node_modules/tesseract.js/dist', name)
        : /^tesseract-core[-\w]*\.wasm\.js$/.test(name) ? resolve('node_modules/tesseract.js-core', name) : null;
    if (path && existsSync(path)) return route.fulfill({ path, headers: { 'Access-Control-Allow-Origin': '*' } });
    if (live && !path && PLAYBACK_HOST.test(new URL(href).hostname)) return route.continue();
    return route.abort();
  });
  return {
    close: () => Promise.all([browser.close(), server.close()]),
    async read(row, v2, notes, fusion) {
      const page = await context.newPage();
      try {
        const live = row.mode === 'youtube';
        if (live && !VIDEO_ID.test(row.videoId)) throw new Error('A live row needs its videoId');
        await page.goto(url + 'benchmark.html' + (live ? '?live=' + row.videoId : ''));
        // A pointer resting on the embed keeps YouTube's title bar and controls over the banner.
        if (live) await page.mouse.move(1350, 850);
        if (!live) await page.setInputFiles('input', resolve(privateDir, row.file));
        const result = page.evaluate(async ({ simulated, live, at, v2, notes, fusion, contentRect }) => {
          const source = document.querySelector('video');
          const file = document.querySelector('input').files[0];
          let video = source;
          const once = (target, event) => new Promise((ok, fail) => {
            target.addEventListener(event, ok, { once: true });
            target.addEventListener('error', () => fail(new Error('decode')), { once: true });
          });
          // Follows the embed's own player messages. Content time only passes the
          // target after any advert, so the capture starts on the game screen. The
          // title bar shown after a load or seek can stay for about four seconds,
          // so eight seconds of uninterrupted play pass before the capture.
          const playFrom = (iframe, requested) => new Promise((ok, fail) => {
            let state = -1, time = 0, duration = 0, target = requested, sentAt = 0, captions = true;
            const send = (message) => iframe.contentWindow?.postMessage(
              JSON.stringify({ ...message, id: 'benchmark', channel: 'widget' }), '*');
            const ping = setInterval(() => send({ event: 'listening' }), 500);
            const timer = setTimeout(() => finish(new Error('live playback did not reach its start')), 90000);
            const finish = (error) => {
              clearInterval(ping);
              clearTimeout(timer);
              removeEventListener('message', receive);
              if (error) fail(error); else ok(target);
            };
            function receive(event) {
              if (event.source !== iframe.contentWindow) return;
              let message;
              try { message = JSON.parse(event.data); } catch { return; }
              // 2: bad request, 5: player error, 100: removed, 101/150: embedding not allowed.
              if (message?.event === 'onError') { finish(new Error('live player error ' + message.info)); return; }
              const info = message?.info;
              if (!info || typeof info !== 'object') return;
              if (Number.isFinite(info.playerState)) state = info.playerState;
              if (Number.isFinite(info.currentTime)) time = info.currentTime;
              if (Number.isFinite(info.duration) && info.duration > 0) duration = info.duration;
              // Without a recorded start, read the middle of the play, past song select.
              if (target == null && duration) target = Math.round(duration * 0.4);
              if (target == null) return;
              // Automatic captions follow the viewer's language and cover the screen.
              if (state === 1 && captions) {
                captions = false;
                send({ event: 'command', func: 'unloadModule', args: ['captions'] });
              }
              if (state === 1 && time >= target + 8) { finish(); return; }
              // Seek when short of the target, and ask again while not playing.
              const behind = time < target - 2;
              if ((behind || state !== 1) && performance.now() - sentAt > 3000) {
                sentAt = performance.now();
                if (behind) send({ event: 'command', func: 'seekTo', args: [target, true] });
                send({ event: 'command', func: 'playVideo', args: [] });
              }
            }
            addEventListener('message', receive);
          });
          let capture = null;
          if (live) {
            const liveAt = await playFrom(document.querySelector('iframe'), Number.isFinite(at) ? at : null);
            const { requestYouTubeTab, attachStream } = await import('/src/features/layoutAnalysis/capture.js');
            const stream = await requestYouTubeTab(navigator.mediaDevices, document.getElementById('target'));
            await attachStream(source, stream);
            const settings = stream.getVideoTracks()[0].getSettings();
            capture = { liveAt, captureFps: settings.frameRate, elementRestricted: stream.iidaranElementRestricted };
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
          if (notes) {
            const { detectGeometryMultiFrame } = await import('/src/features/layoutAnalysis/geometryPipeline.js');
            geometry = await detectGeometryMultiFrame(video, { contentRect, advanced: notes }).catch(() => null);
          }
          // As in the app, a measured playfield side never filters the badges.
          const reading = performance.now();
          const value = await recognizeChartText(video, undefined, contentRect, { v2, side: null })
            .catch(error => { if (!notes) throw error; return { ocrUnavailable: true }; });
          const result = { width: video.videoWidth, height: video.videoHeight, ...capture,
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
          source.srcObject?.getTracks().forEach((track) => track.stop());
          return result;
        // A manifest rectangle stands for one the viewer drew. Without one the
        // reader trims bars as the app does for a whole file or shared tab.
        }, { live, simulated: row.mode === 'simulated', at: live ? row.at ?? null : row.at || 0, v2, notes, fusion,
          contentRect: row.contentRect ? { ...row.contentRect, manual: true } : null });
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
