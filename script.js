// script.js
// SkyBlue Car Detector using coco-ssd (TensorFlow.js)
// Author: delivered by ChatGPT — copy and paste into a file named script.js

const video = document.getElementById('video');
const overlay = document.getElementById('overlay');
const overlayCtx = overlay.getContext('2d');
const startBtn = document.getElementById('startBtn');
const stopBtn = document.getElementById('stopBtn');
const detectionsEl = document.getElementById('detections');
const hint = document.getElementById('hint');

let model = null;
let stream = null;
let isRunning = false;
let rafId = null;

// desired detection classes (we care about 'car' but also show trucks and buses optionally)
const TARGET_CLASSES = new Set(['car', 'truck', 'bus', 'motorcycle']);

// Load model once on page load to reduce start delay (optional)
let modelPromise = cocoSsd.load(); // start loading in background

function resizeCanvasToVideo() {
  if (!video || !overlay) return;
  overlay.width = video.videoWidth;
  overlay.height = video.videoHeight;
  overlay.style.width = video.clientWidth + 'px';
  overlay.style.height = video.clientHeight + 'px';
}

// draw a nice rounded box and label
function drawBox(box, label, score) {
  const [x, y, width, height] = box;
  const ctx = overlayCtx;
  const pad = Math.max(2, Math.round(Math.min(width, height) * 0.02));
  ctx.lineWidth = Math.max(3, Math.round(Math.min(width, height) * 0.015));
  ctx.strokeStyle = '#0288D1'; // sky-blue-ish border
  ctx.fillStyle = 'rgba(2,136,209,0.12)';
  // rounded rect background
  roundRect(ctx, x - pad, y - pad, width + pad * 2, height + pad * 2, 8);
  ctx.fill();
  ctx.stroke();

  // label box
  const labelText = `${label} ${(score * 100).toFixed(0)}%`;
  ctx.font = 'bold 16px Inter, Arial';
  ctx.textBaseline = 'top';
  const textMetrics = ctx.measureText(labelText);
  const textW = textMetrics.width + 12;
  const textH = 22;
  ctx.fillStyle = 'rgba(2,136,209,1)';
  roundRect(ctx, x, Math.max(0, y - textH - 8), textW, textH, 6);
  ctx.fillStyle = '#fff';
  ctx.fillText(labelText, x + 6, Math.max(0, y - textH - 8) + 3);
}

// helper: draw rounded rect path and stroke/fill (without clearing)
function roundRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

// update the sidebar list with progress bars
function updateSidebar(detections) {
  // filter to cars/trucks/bus/motorcycle and sort by score descending
  const filtered = detections
    .filter(d => TARGET_CLASSES.has(d.class))
    .sort((a, b) => b.score - a.score);

  if (filtered.length === 0) {
    detectionsEl.innerHTML = `<div class="empty">No cars detected</div>`;
    return;
  }

  detectionsEl.innerHTML = '';
  filtered.forEach((d, idx) => {
    const item = document.createElement('div');
    item.className = 'detect-item';

    const left = document.createElement('div');
    left.className = 'detect-left';
    left.innerHTML = `
      <div class="label-row">
        <div class="label-name">${d.class}</div>
        <div class="confidence">${(d.score*100).toFixed(1)}%</div>
      </div>
      <div class="progress"><i style="width:${(d.score*100).toFixed(1)}%"></i></div>
    `;
    item.appendChild(left);

    detectionsEl.appendChild(item);
  });
}

// main detection loop
async function detectFrame() {
  if (!isRunning) return;
  if (!model) {
    model = await modelPromise;
    if (!model) {
      console.error('Model failed to load.');
      return;
    }
  }

  try {
    // model.detect accepts video element
    const predictions = await model.detect(video, 10); // up to 10 detections
    // Clear overlay
    overlayCtx.clearRect(0, 0, overlay.width, overlay.height);

    // draw all detections but highlight cars/trucks etc
    predictions.forEach(pred => {
      const [x, y, w, h] = pred.bbox;
      // draw only if score high enough (>0.3)
      if (pred.score < 0.30) return;
      // we only draw boxes for target classes to reduce clutter
      if (TARGET_CLASSES.has(pred.class)) {
        drawBox(pred.bbox, pred.class, pred.score);
      }
    });

    // update sidebar (only target classes)
    updateSidebar(predictions);
  } catch (err) {
    console.error('Detection error:', err);
  }

  rafId = requestAnimationFrame(detectFrame);
}

// Start camera and loop
async function start() {
  if (isRunning) return;
  startBtn.disabled = true;
  hint.style.display = 'none';

  try {
    // ask for webcam (prefer rear camera if available for mobiles)
    stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        facingMode: 'environment',
        width: { ideal: 1280 },
        height: { ideal: 720 }
      }
    });
    video.srcObject = stream;

    // wait metadata to get size
    await new Promise((resolve) => {
      video.onloadedmetadata = () => {
        video.play();
        resizeCanvasToVideo();
        resolve();
      };
    });

    // load model if not loaded yet
    model = await modelPromise;

    isRunning = true;
    stopBtn.disabled = false;
    startBtn.disabled = true;
    // start detect loop
    detectFrame();
    // ensure overlay resizes when window changes
    window.addEventListener('resize', resizeCanvasToVideo);
  } catch (err) {
    console.error('Could not start video:', err);
    alert('Camera access denied or not available. Check your permissions and HTTPS.');
    startBtn.disabled = false;
    hint.style.display = 'block';
  }
}

// Stop everything
function stop() {
  isRunning = false;
  startBtn.disabled = false;
  stopBtn.disabled = true;
  if (rafId) cancelAnimationFrame(rafId);
  if (stream) {
    stream.getTracks().forEach(t => t.stop());
    stream = null;
  }
  overlayCtx.clearRect(0, 0, overlay.width, overlay.height);
  detectionsEl.innerHTML = `<div class="empty">Stream stopped</div>`;
  hint.style.display = 'block';
  window.removeEventListener('resize', resizeCanvasToVideo);
}

// UI wiring
startBtn.addEventListener('click', start);
stopBtn.addEventListener('click', () => {
  stop();
});

// disable stop button until started
stopBtn.disabled = true;

// On page visibility change, pause detection to save CPU
document.addEventListener('visibilitychange', () => {
  if (document.hidden && isRunning) {
    // pause loop & video
    if (rafId) cancelAnimationFrame(rafId);
    video.pause();
  } else if (!document.hidden && isRunning) {
    video.play();
    detectFrame();
  }
});

// Keep canvas size in sync when video changes size (e.g., mobile rotation)
new ResizeObserver(() => {
  resizeCanvasToVideo();
}).observe(document.querySelector('.video-wrap'));

// init sidebar message
detectionsEl.innerHTML = `<div class="empty">Press Start to detect cars</div>`;
