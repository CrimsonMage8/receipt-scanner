{
const $ = id => document.getElementById(id), video = $('video');
const screens = ['home', 'cam', 'crop', 'done'];
let stream = null, loop = 0, session = 0, shot = null, quad = null, pages = [], mode = 'clean', pdf = null, build = 0, saved = false;
try { mode = localStorage.mode || 'clean'; $('auto').setAttribute('aria-pressed', localStorage.auto !== '0'); } catch {}

const show = s => screens.forEach(x => $(x).hidden = x !== s);
let msgT; const say = t => { $('msg').textContent = t; $('msg').hidden = false; clearTimeout(msgT); msgT = setTimeout(() => $('msg').hidden = true, 5000); };
const canvas = (w, h) => Object.assign(document.createElement('canvas'), {width: w, height: h});
const ctx2 = c => c.getContext('2d', {willReadFrequently: true});

/* camera */
const small = canvas(1, 1);
function find(src, w, h) {
  const k = 260 / Math.max(w, h); small.width = Math.round(w * k); small.height = Math.round(h * k);
  const c = ctx2(small); c.drawImage(src, 0, 0, small.width, small.height);
  return Scan.detect(c.getImageData(0, 0, small.width, small.height));
}
async function openCam() {
  if (!navigator.mediaDevices?.getUserMedia) { say('The live camera needs Safari and an https link. Pick or take a photo instead.'); $('pick').click(); return; }
  stopCam(); const me = session; show('cam'); $('hint').textContent = 'Starting camera';
  try {
    const s = await navigator.mediaDevices.getUserMedia({audio: false, video: {facingMode: 'environment', width: {ideal: 3840}, height: {ideal: 2160}}});
    if (me !== session) { s.getTracks().forEach(t => t.stop()); return; }
    stream = s; video.srcObject = s; await video.play();
    const track = s.getVideoTracks()[0]; $('torch').hidden = !track.getCapabilities?.().torch; $('torch').setAttribute('aria-pressed', false);
    watch();
  } catch (e) {
    if (me !== session) return;
    stopCam(); show(pages.length ? 'done' : 'home');
    say(e.name === 'NotAllowedError' ? 'Camera access is off. Allow it in Settings, Apps, Safari, Camera, or use a photo.' : 'The camera did not start. Try again, or use a photo.');
  }
}
function stopCam() { session++; clearTimeout(loop); stream?.getTracks().forEach(t => t.stop()); stream = null; video.srcObject = null; }
function watch() {
  let last = null, still = 0;
  const tick = () => {
    if (!stream) return;
    const w = video.videoWidth, h = video.videoHeight;
    if (w) {
      const q = find(video, w, h), auto = $('auto').getAttribute('aria-pressed') === 'true';
      const calm = q && last && q.every((p, i) => Math.hypot(p[0] - last[i][0], p[1] - last[i][1]) < .02);
      const inside = q && q.every(p => p[0] > .005 && p[0] < .995 && p[1] > .005 && p[1] < .995);
      still = calm && inside ? still + 1 : 0; last = q;
      outline(q, w, h);
      $('hint').textContent = !q ? 'Looking for a receipt' : !inside ? 'Fit the whole receipt in view' : auto ? 'Hold still' : 'Receipt found';
      if (auto && still >= 7) { snap(); return; }
    }
    loop = setTimeout(tick, 130);
  };
  tick();
}
function outline(q, w, h) {
  const c = $('over'), r = c.getBoundingClientRect(), d = devicePixelRatio || 1;
  c.width = r.width * d; c.height = r.height * d; if (!q) return;
  const k = Math.min(c.width / w, c.height / h), ox = (c.width - w * k) / 2, oy = (c.height - h * k) / 2, x = c.getContext('2d');
  x.beginPath(); q.forEach(p => x.lineTo(ox + p[0] * w * k, oy + p[1] * h * k)); x.closePath();
  x.fillStyle = '#ffd84d40'; x.fill(); x.lineWidth = 4 * d; x.lineJoin = 'round'; x.strokeStyle = '#ffd84d'; x.stroke();
}
function snap() { if (video.videoWidth) { const w = video.videoWidth, h = video.videoHeight; take(video, w, h); } }

/* crop */
function take(src, w, h) {
  const k = Math.min(1, 3600 / Math.max(w, h)); shot = canvas(Math.round(w * k), Math.round(h * k));
  ctx2(shot).drawImage(src, 0, 0, shot.width, shot.height); stopCam();
  quad = find(shot, shot.width, shot.height);
  if (!quad) { quad = [[.08, .06], [.92, .06], [.92, .94], [.08, .94]]; say('I could not find the edges. Drag the corners to fit.'); }
  show('crop'); drawCrop();
}
const box = () => { const r = $('cropc').getBoundingClientRect(), k = Math.min((r.width - 32) / shot.width, (r.height - 32) / shot.height); return {r, k, x: (r.width - shot.width * k) / 2, y: (r.height - shot.height * k) / 2}; };
let grab = -1, dx = 0, dy = 0;
function drawCrop() {
  if (!shot || $('crop').hidden) return;
  const c = $('cropc'), b = box(), d = devicePixelRatio || 1, x = c.getContext('2d'), W = shot.width * b.k, H = shot.height * b.k;
  c.width = b.r.width * d; c.height = b.r.height * d; x.scale(d, d); x.drawImage(shot, b.x, b.y, W, H);
  const p = quad.map(q => [b.x + q[0] * W, b.y + q[1] * H]);
  x.beginPath(); x.rect(b.x, b.y, W, H); p.forEach((q, i) => i ? x.lineTo(...q) : x.moveTo(...q)); x.closePath(); x.fillStyle = '#0009'; x.fill('evenodd');
  x.beginPath(); p.forEach(q => x.lineTo(...q)); x.closePath(); x.lineWidth = 3; x.strokeStyle = '#ffd84d'; x.stroke();
  for (const q of p) { x.beginPath(); x.arc(q[0], q[1], 13, 0, 7); x.fillStyle = '#ffd84d'; x.fill(); x.strokeStyle = '#1d1a05'; x.lineWidth = 2; x.stroke(); }
  if (grab >= 0) { // magnifier, on the side away from the finger
    const [px, py] = p[grab], R = 56, mx = px < b.r.width / 2 ? b.r.width - R - 6 : R + 6, my = R + 6, z = 2.5;
    x.save(); x.beginPath(); x.arc(mx, my, R, 0, 7); x.fillStyle = '#000'; x.fill(); x.clip();
    x.drawImage(shot, mx - quad[grab][0] * W * z, my - quad[grab][1] * H * z, W * z, H * z);
    x.strokeStyle = '#ffd84d'; x.lineWidth = 2; x.beginPath(); x.moveTo(mx - 14, my); x.lineTo(mx + 14, my); x.moveTo(mx, my - 14); x.lineTo(mx, my + 14); x.stroke(); x.restore();
    x.beginPath(); x.arc(mx, my, R, 0, 7); x.lineWidth = 3; x.strokeStyle = '#ffd84d'; x.stroke();
  }
}
$('cropc').onpointerdown = e => {
  const b = box(), X = e.clientX - b.r.left, Y = e.clientY - b.r.top; let best = 60; grab = -1;
  quad.forEach((q, i) => { const qx = b.x + q[0] * shot.width * b.k, qy = b.y + q[1] * shot.height * b.k, d = Math.hypot(qx - X, qy - Y); if (d < best) { best = d; grab = i; dx = qx - X; dy = qy - Y; } });
  if (grab >= 0) { $('cropc').setPointerCapture(e.pointerId); drawCrop(); }
};
$('cropc').onpointermove = e => {
  if (grab < 0) return; const b = box(), f = v => Math.min(1, Math.max(0, v));
  quad[grab] = [f((e.clientX - b.r.left + dx - b.x) / (shot.width * b.k)), f((e.clientY - b.r.top + dy - b.y) / (shot.height * b.k))]; drawCrop();
};
$('cropc').onpointerup = $('cropc').onpointercancel = () => { grab = -1; drawCrop(); };
addEventListener('resize', drawCrop);

/* pages and saving */
async function render(p) {
  const img = mode === 'photo' ? p.flat : Scan.clean(p.flat, mode === 'color'), a = canvas(img.width, img.height);
  a.getContext('2d').putImageData(img, 0, 0);
  const side = p.turn % 2, c = side ? canvas(a.height, a.width) : canvas(a.width, a.height), x = c.getContext('2d');
  x.translate(c.width / 2, c.height / 2); x.rotate(p.turn * Math.PI / 2); x.drawImage(a, -a.width / 2, -a.height / 2);
  const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', .85));
  return {jpeg: new Uint8Array(await blob.arrayBuffer()), w: c.width, h: c.height, blob};
}
// The PDF is made ahead of time: iOS only opens the share sheet straight from a tap.
async function refresh(goto) {
  const me = ++build; pdf = null; saved = false; $('save').disabled = true; $('save').textContent = 'Preparing';
  document.querySelectorAll('#modes button').forEach(b => b.setAttribute('aria-pressed', b.dataset.m === mode));
  await new Promise(r => setTimeout(r, 30));
  const out = [];
  try { for (const p of pages) { if (me !== build) return; out.push(await render(p)); } }
  catch { if (me === build) { $('save').textContent = 'Save PDF'; say('That page could not be processed. Retake it.'); } return; }
  if (me !== build) return;
  $('pages').querySelectorAll('img').forEach(i => URL.revokeObjectURL(i.src));
  $('pages').replaceChildren(...out.map((o, i) => {
    const f = document.createElement('figure'), im = new Image(), cap = document.createElement('figcaption'), del = document.createElement('button'), rot = document.createElement('button');
    im.src = URL.createObjectURL(o.blob); im.alt = 'Scanned page ' + (i + 1); del.textContent = 'Delete'; rot.textContent = 'Rotate';
    del.onclick = () => { pages.splice(i, 1); pages.length ? refresh(Math.max(0, i - 1)) : reset(); };
    rot.onclick = () => { pages[i].turn = (pages[i].turn + 1) % 4; refresh(i); };
    cap.append(del, rot); f.append(im, cap); return f;
  }));
  if (goto != null) $('pages').scrollLeft = $('pages').children[goto]?.offsetLeft || 0;
  pdf = Scan.pdf(out); $('save').disabled = false; $('save').textContent = pages.length > 1 ? `Save PDF (${pages.length} pages)` : 'Save PDF';
}
function fileName() {
  const d = new Date(), z = n => String(n).padStart(2, '0'), tidy = s => s.replace(/[\\/:*?"<>|\n]+/g, ' ').trim().slice(0, 50);
  const s = tidy($('store').value), t = tidy($('total').value);
  return [`${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`, s || `Receipt ${z(d.getHours())}.${z(d.getMinutes())}.${z(d.getSeconds())}`, t].filter(Boolean).join(' ') + '.pdf';
}
$('save').onclick = async () => {
  if (!pdf) return;
  const file = new File([pdf], fileName(), {type: 'application/pdf'});
  if (navigator.canShare?.({files: [file]})) {
    try { await navigator.share({files: [file]}); saved = true; }
    catch (e) { if (e.name !== 'AbortError') say('The share sheet did not open. Tap Save PDF again.'); }
  } else {
    const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name; a.click(); saved = true;
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }
};
let sure = 0;
const calm = () => { sure = 0; $('fresh').textContent = 'New receipt'; };
function reset() { build++; pages = []; pdf = null; shot = null; calm(); $('store').value = $('total').value = ''; $('pages').replaceChildren(); show('home'); }

/* tap the receipt on the home screen for dark mode */
const root = document.documentElement;
const paint = () => { const on = 'dark' in root.dataset; $('dark').setAttribute('aria-pressed', on); document.querySelector('meta[name=theme-color]').content = on ? '#000000' : '#14342b'; };
$('dark').onclick = () => { root.toggleAttribute('data-dark'); paint(); try { localStorage.dark = 'dark' in root.dataset ? '1' : '0'; } catch {} };
paint();

$('scan').onclick = $('more').onclick = openCam;
$('camx').onclick = () => { stopCam(); show(pages.length ? 'done' : 'home'); };
$('shot').onclick = snap;
$('auto').onclick = e => { const on = e.target.getAttribute('aria-pressed') !== 'true'; e.target.setAttribute('aria-pressed', on); try { localStorage.auto = on ? '1' : '0'; } catch {} };
$('torch').onclick = async e => { const on = e.target.getAttribute('aria-pressed') !== 'true'; try { await stream.getVideoTracks()[0].applyConstraints({advanced: [{torch: on}]}); e.target.setAttribute('aria-pressed', on); } catch { say('The light is not available.'); } };
$('pick').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  const im = new Image(), u = URL.createObjectURL(f);
  try { im.src = u; await im.decode(); take(im, im.naturalWidth, im.naturalHeight); } catch { say('That picture could not be opened. Try another.'); }
  URL.revokeObjectURL(u);
};
$('cropx').onclick = openCam;
$('full').onclick = () => { quad = [[0, 0], [1, 0], [1, 1], [0, 1]]; drawCrop(); };
$('cropok').onclick = () => {
  const w = shot.width, h = shot.height, q = Scan.order(quad.map(p => [p[0] * w, p[1] * h]));
  if (Scan.area(q) < w * h * .003) { say('That area is too small. Move the corners apart.'); return; }
  const flat = Scan.warp(ctx2(shot).getImageData(0, 0, w, h), q);
  pages.push({flat, turn: 0}); shot = null; $('pages').replaceChildren(); show('done'); refresh(pages.length - 1);
};
document.querySelectorAll('#modes button').forEach(b => b.onclick = () => { mode = b.dataset.m; try { localStorage.mode = mode; } catch {} refresh(Math.round($('pages').scrollLeft / ($('pages').clientWidth || 1))); });
$('fresh').onclick = () => { if (saved || sure) return reset(); sure = setTimeout(calm, 3000); $('fresh').textContent = 'Discard this one?'; };
document.addEventListener('visibilitychange', () => { if (document.hidden && stream) { stopCam(); show(pages.length ? 'done' : 'home'); } });
if (navigator.standalone || matchMedia('(display-mode: standalone)').matches) $('tip').hidden = true;
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
}
