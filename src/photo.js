// Fotoğraftan yüz noktaları (MediaPipe Face Landmarker, tamamen cihaz içinde çalışır).
// Ayrı paket olarak docs/mp/photo.js'e derlenir ve yalnızca gerektiğinde yüklenir.
import { FaceLandmarker } from '@mediapipe/tasks-vision';

let lm = null;
async function init() {
  if (lm) return lm;
  const base = new URL('mp/', document.baseURI).href;
  lm = await FaceLandmarker.createFromOptions(
    { wasmLoaderPath: base + 'vision_wasm_internal.js', wasmBinaryPath: base + 'vision_wasm_internal.wasm' },
    {
      baseOptions: { modelAssetPath: base + 'face_landmarker.task', delegate: 'CPU' },
      runningMode: 'IMAGE', numFaces: 1,
    },
  );
  return lm;
}

/** Görüntüdeki yüzün 478 noktasını döndürür: [{x,y,z}] (0..1, görüntü genişliği/yüksekliği oranında) veya null */
async function detect(source) {
  const f = await init();
  const r = f.detect(source);
  return r.faceLandmarks && r.faceLandmarks[0] ? r.faceLandmarks[0] : null;
}

window.PhotoFace = { init, detect };
