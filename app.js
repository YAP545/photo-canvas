(function () {
  'use strict';

  const $ = id => document.getElementById(id);
  const camView = $('camView'),
    editView = $('editView'),
    video = $('video'),
    cv = $('c'),
    ctx = cv.getContext('2d');

  let stream = null,
    camReq = 0,
    facing = 'environment',
    photo = null,
    items = [],
    tool = 'draw',
    color = '#ef4444',
    selected = null,
    drag = null,
    cur = null,
    blobUrl = null;

  /* ---------- Stickers (project-status set; add `src` to use Figma exports) ---------- */
  const STICKERS = [
    { label: 'On Track', color: '#16a34a', icon: '✓' },
    { label: 'At Risk', color: '#f59e0b', icon: '!' },
    { label: 'Blocked', color: '#dc2626', icon: '✕' },
    { label: 'Done', color: '#2563eb', icon: '★' },
    { label: 'In Progress', color: '#7c3aed', icon: '▶' },
    { label: 'In Review', color: '#0891b2', icon: '◉' },
    { label: 'On Hold', color: '#64748b', icon: '❚❚' },
    { label: 'Not Started', color: '#94a3b8', icon: '○' }
  ];

  function stickerSVG(s) {
    return 'data:image/svg+xml;utf8,' + encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="100" viewBox="0 0 300 100">
   <rect x="4" y="4" width="292" height="92" rx="46" fill="#fff" stroke="${s.color}" stroke-width="6"/>
   <circle cx="50" cy="50" r="32" fill="${s.color}"/>
   <text x="50" y="62" font-family="Arial,sans-serif" font-size="${s.icon.length > 1 ? 24 : 36}" font-weight="700" fill="#fff" text-anchor="middle">${s.icon}</text>
   <text x="175" y="60" font-family="Arial,sans-serif" font-size="30" font-weight="700" fill="${s.color}" text-anchor="middle">${s.label}</text></svg>`
    );
  }

  STICKERS.forEach(s => {
    if (!s.src) s.src = stickerSVG(s);
    s.img = new Image();
    s.img.src = s.src;
    const b = document.createElement('button');
    b.title = s.label;
    const img = document.createElement('img');
    img.src = s.src;
    img.alt = s.label;
    b.appendChild(img);
    b.onclick = () => addSticker(s);
    $('library').appendChild(b);
  });

  /* ---------- Colors ---------- */
  ['#ef4444', '#f59e0b', '#22c55e', '#3b82f6', '#a855f7', '#ffffff', '#000000'].forEach(c => {
    const b = document.createElement('button');
    b.className = 'swatch' + (c === color ? ' on' : '');
    b.style.background = c;
    b.setAttribute('aria-label', 'Colour ' + c);
    b.onclick = () => {
      color = c;
      [...$('swatches').children].forEach(x => x.classList.toggle('on', x === b));
      setTool('draw');
    };
    $('swatches').appendChild(b);
  });

  /* ---------- Camera ---------- */
  async function startCamera() {
    const req = ++camReq;
    stopCamera(false);
    $('shoot').disabled = true;
    $('camMsg').textContent = 'Starting camera…';
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('unsupported');
      const nextStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: facing, width: { ideal: 1920 }, height: { ideal: 1080 } },
        audio: false
      });
      if (req !== camReq || photo) {
        nextStream.getTracks().forEach(t => t.stop());
        return;
      }
      stream = nextStream;
      video.srcObject = stream;
      video.style.transform = facing === 'user' ? 'scaleX(-1)' : '';
      await video.play().catch(() => {});
      if (req !== camReq || photo) return;
      $('camMsg').textContent = 'Frame your shot and tap the shutter.';
      $('shoot').disabled = false;
    } catch (e) {
      if (req !== camReq || photo) return;
      $('shoot').disabled = true;
      $('camMsg').textContent = 'Camera unavailable (' + (e.name || e.message) + '). Allow camera access, or use Upload to take or pick a photo.';
    }
  }

  function stopCamera(cancelPending = true) {
    if (cancelPending) camReq++;
    if (stream) {
      stream.getTracks().forEach(t => t.stop());
      stream = null;
    }
    video.srcObject = null;
  }

  $('flip').onclick = () => {
    facing = facing === 'environment' ? 'user' : 'environment';
    startCamera();
  };

  $('shoot').onclick = () => {
    const w = video.videoWidth,
      h = video.videoHeight;
    if (!w) return;
    const t = document.createElement('canvas');
    t.width = w;
    t.height = h;
    const x = t.getContext('2d');
    if (facing === 'user') {
      x.translate(w, 0);
      x.scale(-1, 1);
    }
    x.drawImage(video, 0, 0, w, h);
    const im = new Image();
    im.onload = () => openEditor(im);
    im.src = t.toDataURL('image/jpeg', .92);
  };

  $('file').onchange = e => {
    const f = e.target.files[0];
    if (!f) return;
    if (blobUrl) URL.revokeObjectURL(blobUrl);
    blobUrl = URL.createObjectURL(f);
    const im = new Image();
    im.onload = () => openEditor(im);
    im.onerror = () => {
      $('camMsg').textContent = 'Could not load that image file. Try another photo.';
    };
    im.src = blobUrl;
    e.target.value = '';
  };

  /* ---------- Editor ---------- */
  function openEditor(im) {
    const max = 1600,
      k = Math.min(1, max / Math.max(im.naturalWidth, im.naturalHeight));
    cv.width = Math.round(im.naturalWidth * k);
    cv.height = Math.round(im.naturalHeight * k);
    photo = im;
    items = [];
    selected = null;
    stopCamera();
    camView.style.display = 'none';
    editView.classList.remove('hidden');
    editView.style.display = 'flex';
    setTool('draw');
    render();
  }

  function backToCamera() {
    photo = null;
    items = [];
    selected = null;
    drag = null;
    cur = null;
    editView.style.display = 'none';
    camView.style.display = 'flex';
    startCamera();
  }

  /* Eraser paints the original photo back via a transformed pattern stroke */
  function render(forExport) {
    if (!photo) return;
    ctx.clearRect(0, 0, cv.width, cv.height);
    ctx.drawImage(photo, 0, 0, cv.width, cv.height);
    const pat = ctx.createPattern(photo, 'no-repeat');
    if (pat && pat.setTransform) {
      pat.setTransform(new DOMMatrix().scale(cv.width / photo.naturalWidth, cv.height / photo.naturalHeight));
    }
    for (const it of items) {
      if (it.t === 's') {
        ctx.save();
        ctx.lineCap = ctx.lineJoin = 'round';
        ctx.lineWidth = it.size;
        const st = (it.erase && pat) ? pat : it.color;
        ctx.strokeStyle = st;
        ctx.fillStyle = st;
        const p = it.pts;
        ctx.beginPath();
        ctx.moveTo(p[0].x, p[0].y);
        if (p.length === 1) {
          ctx.arc(p[0].x, p[0].y, it.size / 2, 0, 7);
          ctx.fill();
        } else {
          for (let i = 1; i < p.length; i++) ctx.lineTo(p[i].x, p[i].y);
          ctx.stroke();
        }
        ctx.restore();
      } else {
        if (!it.img.complete || !it.img.naturalWidth) continue;
        const h = it.w * it.img.naturalHeight / it.img.naturalWidth;
        ctx.save();
        ctx.translate(it.x, it.y);
        ctx.rotate(it.rot * Math.PI / 180);
        ctx.drawImage(it.img, -it.w / 2, -h / 2, it.w, h);
        if (!forExport && it === selected) {
          ctx.strokeStyle = '#4f46e5';
          ctx.lineWidth = 3;
          ctx.setLineDash([10, 6]);
          ctx.strokeRect(-it.w / 2 - 6, -h / 2 - 6, it.w + 12, h + 12);
        }
        ctx.restore();
      }
    }
  }

  function pos(e) {
    const r = cv.getBoundingClientRect();
    return {
      x: (e.clientX - r.left) * cv.width / r.width,
      y: (e.clientY - r.top) * cv.height / r.height
    };
  }

  function hit(it, p) {
    if (!it.img.complete || !it.img.naturalWidth) return false;
    const h = it.w * it.img.naturalHeight / it.img.naturalWidth,
      a = -it.rot * Math.PI / 180;
    const dx = p.x - it.x,
      dy = p.y - it.y,
      lx = dx * Math.cos(a) - dy * Math.sin(a),
      ly = dx * Math.sin(a) + dy * Math.cos(a);
    return Math.abs(lx) <= it.w / 2 && Math.abs(ly) <= h / 2;
  }

  function addSticker(s) {
    if (!photo) return;
    const it = { t: 'k', img: s.img, x: cv.width / 2, y: cv.height / 2, w: cv.width * .4, rot: 0 };
    items.push(it);
    select(it);
    setTool('sticker');
    render();
  }

  function select(it) {
    selected = it;
    $('selOpts').classList.toggle('hidden', !it);
    if (it) {
      $('stSize').value = Math.round(it.w / cv.width * 100);
      $('stRot').value = it.rot;
    }
  }

  function setTool(t) {
    tool = t;
    $('toolDraw').classList.toggle('on', t === 'draw');
    $('toolSticker').classList.toggle('on', t === 'sticker');
    $('toolErase').classList.toggle('on', t === 'erase');
    $('drawOpts').classList.toggle('hidden', t === 'sticker');
    if (t !== 'sticker') select(null);
    cv.style.cursor = t === 'sticker' ? 'move' : 'crosshair';
    render();
  }

  $('toolDraw').onclick = () => setTool('draw');
  $('toolSticker').onclick = () => setTool('sticker');
  $('toolErase').onclick = () => setTool('erase');

  cv.addEventListener('pointerdown', e => {
    if (!photo) return;
    cv.setPointerCapture(e.pointerId);
    const p = pos(e);
    const sc = cv.width / cv.getBoundingClientRect().width;
    if (tool === 'sticker') {
      let f = null;
      for (let i = items.length - 1; i >= 0; i--) {
        if (items[i].t === 'k' && hit(items[i], p)) {
          f = items[i];
          break;
        }
      }
      select(f);
      if (f) {
        drag = { dx: f.x - p.x, dy: f.y - p.y };
        items.splice(items.indexOf(f), 1);
        items.push(f);
      }
      render();
      return;
    }
    cur = {
      t: 's',
      pts: [p],
      color: tool === 'erase' ? null : color,
      size: $('size').value * sc * (tool === 'erase' ? 1.5 : 1),
      erase: tool === 'erase'
    };
    items.push(cur);
    render();
  });

  cv.addEventListener('pointermove', e => {
    const p = pos(e);
    if (drag && selected) {
      selected.x = p.x + drag.dx;
      selected.y = p.y + drag.dy;
      render();
    } else if (cur) {
      cur.pts.push(p);
      render();
    }
  });

  const end = () => {
    drag = null;
    cur = null;
  };
  cv.addEventListener('pointerup', end);
  cv.addEventListener('pointercancel', end);

  $('stSize').oninput = e => {
    if (selected) {
      selected.w = cv.width * e.target.value / 100;
      render();
    }
  };
  $('stRot').oninput = e => {
    if (selected) {
      selected.rot = +e.target.value;
      render();
    }
  };
  $('stDel').onclick = () => {
    if (selected) {
      items.splice(items.indexOf(selected), 1);
      select(null);
      render();
    }
  };
  $('undo').onclick = () => {
    const l = items.pop();
    if (l === selected) select(null);
    render();
  };
  $('clear').onclick = () => {
    if (items.length) {
      items = [];
      select(null);
      render();
    }
  };

  $('discard').onclick = backToCamera;
  $('retake').onclick = backToCamera;

  /* ---------- Export ---------- */
  let outBlob = null,
    outUrl = null;
  $('export').onclick = () => {
    const sel = selected;
    selected = null;
    render(true);
    cv.toBlob(b => {
      if (!photo) return;
      selected = sel;
      render();
      if (!b) return;
      outBlob = b;
      if (outUrl) URL.revokeObjectURL(outUrl);
      outUrl = URL.createObjectURL(b);
      $('outImg').src = outUrl;
      $('dl').href = outUrl;
      const f = new File([b], 'photo-canvas.png', { type: 'image/png' });
      $('share').classList.toggle('hidden', !(navigator.canShare && navigator.canShare({ files: [f] })));
      $('exportModal').classList.remove('hidden');
    }, 'image/png');
  };
  $('share').onclick = () => {
    navigator.share({ files: [new File([outBlob], 'photo-canvas.png', { type: 'image/png' })] }).catch(() => {});
  };
  $('closeModal').onclick = () => $('exportModal').classList.add('hidden');

  startCamera();
})();
