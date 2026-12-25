'use strict';
(() => {
  const $ = id => document.getElementById(id);
  const hero = $('hero'), field = $('field'), logEl = $('log');
  const waterCanvas = $('water'), topCanvas = $('surface');
  const under = document.createElement('canvas');
  const uc = under.getContext('2d'), tc = topCanvas.getContext('2d');
  const TAU = Math.PI * 2;
  const rand = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');

  /* ---------- Contenu : à modifier ici ---------- */
  const DOMAINS = {
    systeme: { title: 'Système', text: 'Installer, isoler et automatiser des machines Linux.', items: [
      ['Inception', 'infrastructure de services conteneurisés avec Docker Compose'],
      ['Born2beRoot', 'installation et durcissement d\'un serveur Linux'],
      ['libasm', 'fonctions de base réécrites en assembleur']] },
    reseau: { title: 'Réseau', text: 'Comprendre le chemin d\'un paquet, de la source à la destination.', items: [
      ['NetPractice', 'adressage IP, masques et routage'],
      ['X-2R', 'messagerie client-serveur en C, avec des sockets'],
      ['Badge Cisco Networking Basics', 'protocoles, adressage IPv4 et exercices sur Packet Tracer']] },
    cyber: { title: 'Cybersécurité', text: 'Trouver la faille, la comprendre, puis savoir la corriger.', items: [
      ['Snow Crash', 'exploitation de failles système en environnement d\'entraînement'],
      ['Darkly', 'audit d\'une application web volontairement vulnérable'],
      ['Camagru', 'application web de partage de photos']] },
    cloud: { title: 'Cloud', text: 'La suite du parcours, en cours d\'apprentissage.', items: [
      ['Kubernetes', 'orchestrer des conteneurs'],
      ['Terraform et Ansible', 'décrire et configurer une infrastructure par le code'],
      ['Rust', 'préparer les projets noyau KFS de 42']] }
  };

  /* ---------- État ---------- */
  let W = 0, H = 0, dpr = 1, quality = 1, paused = reduced.matches, visible = true;
  let time = 0, last = 0, next = 0, raf = 0, slow = 0, acc = 0, fieldX = 0, fieldY = 0;
  const STEP = 1000 / 60; // 60 images par seconde au plus, même sur un écran 144 Hz
  const drops = [], food = [];
  const pointer = { x: -999, y: -999, lx: 0, ly: 0, on: false };
  const places = { systeme: [.25, .27, 1.08], reseau: [.73, .2, .92], cyber: [.77, .7, 1.1], cloud: [.27, .78, .95] };
  const pads = [...document.querySelectorAll('.pad')].map((el, i) => ({
    el, key: el.dataset.domain, x: 0, y: 0, hx: 0, hy: 0, vx: 0, vy: 0, r: 70, rot: i * 1.7 + .5, glow: 0, hue: 128 + i * 9
  }));
  const links = [[0, 1], [1, 2], [2, 3], [3, 0]];
  const drop = (x, y, r = 14, s = .3) => { if (drops.length < 60) drops.push([x / W, y / H, r / H, s]); };

  /* ---------- Koïs ---------- */
  const SEG = 13;
  function makeFish(x, y, len, base, spots, speed) {
    const a = rand(0, TAU), pts = [];
    for (let i = 0; i < SEG; i++) pts.push({ x: x - Math.cos(a) * i * len / SEG, y: y - Math.sin(a) * i * len / SEG });
    return { pts, a, len, base, spots, speed, v: speed, phase: rand(0, 6), tx: x, ty: y, until: 0 };
  }
  const koi = [];
  let intruder = null;

  function moveFish(f, tx, ty, want, dt, turn) {
    const h = f.pts[0];
    let d = Math.atan2(ty - h.y, tx - h.x) - f.a;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    f.a += clamp(d, -turn * dt, turn * dt);
    f.v += (want - f.v) * Math.min(1, dt * 3);
    f.phase += dt * (2.5 + f.v * .055);
    h.x += Math.cos(f.a) * f.v * dt;
    h.y += Math.sin(f.a) * f.v * dt;
    const gap = f.len / SEG;
    for (let i = 1; i < SEG; i++) {
      const p = f.pts[i], q = f.pts[i - 1], dx = p.x - q.x, dy = p.y - q.y, l = Math.hypot(dx, dy) || 1;
      p.x = q.x + dx / l * gap; p.y = q.y + dy / l * gap;
    }
  }

  function updateKoi(f, dt) {
    const h = f.pts[0];
    let want = f.speed, turn = 1.5;
    if (intruder && Math.hypot(intruder.pts[0].x - h.x, intruder.pts[0].y - h.y) < 230) {
      f.tx = h.x * 2 - intruder.pts[0].x; f.ty = h.y * 2 - intruder.pts[0].y;
      f.until = time + .6; want = f.speed * 3.6; turn = 5;
    } else if (food.length) {
      let best = null, bd = 1e9;
      for (const p of food) { const d = Math.hypot(p.x - h.x, p.y - h.y); if (d < bd) { bd = d; best = p; } }
      f.tx = best.x; f.ty = best.y; f.until = time + .3; want = f.speed * 2.4; turn = 3.8;
      if (bd < 16) { food.splice(food.indexOf(best), 1); drop(h.x, h.y, 13, .3); }
    } else if (time > f.until || Math.hypot(f.tx - h.x, f.ty - h.y) < 50) {
      const near = pointer.on && Math.random() < .5;
      f.tx = near ? pointer.x + rand(-90, 90) : rand(.05, .95) * W;
      f.ty = near ? pointer.y + rand(-90, 90) : rand(.1, .92) * H;
      f.until = time + rand(4, 9);
    }
    moveFish(f, clamp(f.tx, 30, W - 30), clamp(f.ty, 40, H - 40), want, dt, turn);
  }

  function drawFish(c, f, shadow) {
    const L = f.len, P = [];
    for (let i = 0; i < SEG; i++) {
      const p = f.pts[i], a = f.pts[Math.max(0, i - 1)], b = f.pts[Math.min(SEG - 1, i + 1)];
      const l = Math.hypot(a.x - b.x, a.y - b.y) || 1, nx = -(a.y - b.y) / l, ny = (a.x - b.x) / l;
      const t = i / (SEG - 1), sway = Math.sin(f.phase - i * .5) * L * .05 * t * t;
      P.push({ x: p.x + nx * sway, y: p.y + ny * sway, nx, ny, w: L * .098 * Math.pow(Math.sin(Math.PI * Math.pow(.04 + t * .93, .6)), .8) });
    }
    const body = () => {
      const n = P[0], fx = Math.cos(f.a) * L * .055, fy = Math.sin(f.a) * L * .055;
      c.beginPath(); c.moveTo(n.x - n.nx * n.w, n.y - n.ny * n.w);
      c.bezierCurveTo(n.x - n.nx * n.w * .7 + fx, n.y - n.ny * n.w * .7 + fy, n.x + n.nx * n.w * .7 + fx, n.y + n.ny * n.w * .7 + fy, n.x + n.nx * n.w, n.y + n.ny * n.w);
      for (let i = 1; i < SEG; i++) c.lineTo(P[i].x + P[i].nx * P[i].w, P[i].y + P[i].ny * P[i].w);
      for (let i = SEG - 1; i >= 0; i--) c.lineTo(P[i].x - P[i].nx * P[i].w, P[i].y - P[i].ny * P[i].w);
      c.closePath();
    };
    c.save();
    if (shadow) { c.translate(16, 24); c.globalAlpha = .3; }
    const fin = shadow ? '#031018' : f.base;
    c.fillStyle = c.strokeStyle = fin; c.lineJoin = 'round';
    // Nageoires et queue
    if (!shadow) c.globalAlpha = .62;
    for (const s of [-1, 1]) {
      const p = P[3], ang = Math.atan2(P[2].y - P[4].y, P[2].x - P[4].x) + s * (2.15 + Math.sin(f.phase * .6) * .16);
      c.beginPath();
      c.ellipse(p.x + p.nx * s * p.w + Math.cos(ang) * L * .075, p.y + p.ny * s * p.w + Math.sin(ang) * L * .075, L * .1, L * .036, ang, 0, TAU);
      c.fill();
    }
    const e = P[SEG - 1], q = P[SEG - 3], ta = Math.atan2(e.y - q.y, e.x - q.x) + Math.sin(f.phase - 6.5) * .3;
    const pt = (r, a) => [e.x + Math.cos(ta + a) * L * r, e.y + Math.sin(ta + a) * L * r];
    c.beginPath(); c.moveTo(q.x, q.y);
    c.quadraticCurveTo(...pt(.12, .55), ...pt(.27, .4));
    c.quadraticCurveTo(...pt(.16, .08), ...pt(.23, -.36));
    c.quadraticCurveTo(...pt(.12, -.5), q.x, q.y); c.fill();
    if (!shadow) c.globalAlpha = 1;
    body(); c.lineWidth = L * .02; c.stroke(); c.fill();
    if (!shadow) {
      c.save(); body(); c.clip();
      for (const [i, sx, sy, col] of f.spots) {
        const p = P[i]; c.fillStyle = col; c.beginPath();
        c.ellipse(p.x + p.nx * L * .02, p.y + p.ny * L * .02, L * sx, L * sy, Math.atan2(p.nx, -p.ny), 0, TAU); c.fill();
      }
      c.strokeStyle = 'rgba(8,30,40,.28)'; c.lineWidth = L * .05;
      for (const s of [-1, 1]) {
        c.beginPath();
        P.forEach((p, i) => c[i ? 'lineTo' : 'moveTo'](p.x + p.nx * p.w * s, p.y + p.ny * p.w * s)); c.stroke();
      }
      c.restore();
      c.strokeStyle = 'rgba(255,255,255,.35)'; c.lineWidth = L * .012; c.beginPath();
      for (let i = 4; i < 9; i++) c[i > 4 ? 'lineTo' : 'moveTo'](P[i].x, P[i].y);
      c.stroke();
      c.fillStyle = f.eye || '#10212b';
      for (const s of [-1, 1]) { c.beginPath(); c.arc(P[1].x + P[1].nx * P[1].w * .8 * s, P[1].y + P[1].ny * P[1].w * .8 * s, L * .013, 0, TAU); c.fill(); }
    }
    c.restore();
  }

  /* ---------- Intrusion simulée ---------- */
  let logTimers = [];
  const say = t => { logEl.textContent = t; };
  function startIntrusion() {
    if (intruder) return;
    if (paused) setPaused(false);
    logTimers.forEach(clearTimeout); logTimers = [];
    const target = pads[2], fromRight = target.x < W / 2;
    intruder = makeFish(fromRight ? W + 60 : -60, H * .45, 230, '#35202a', [[4, .1, .03, '#a3293a'], [7, .1, .03, '#a3293a'], [10, .07, .02, '#a3293a']], 260);
    intruder.a = fromRight ? Math.PI : 0;
    intruder.pts.forEach((p, i) => { p.x = intruder.pts[0].x + (fromRight ? 1 : -1) * i * 230 / SEG; p.y = H * .45; });
    intruder.eye = '#ff5267'; intruder.blocked = false; intruder.born = time;
    say('Simulation : trafic inconnu détecté.');
    $('intrude').disabled = true;
  }
  function updateIntruder(dt) {
    const f = intruder, h = f.pts[0], t = pads[2];
    if (!f.blocked) {
      moveFish(f, t.x, t.y, 260, dt, 2.4);
      if (Math.hypot(h.x - t.x, h.y - t.y) < t.r + 90 || time - f.born > 12) {
        f.blocked = true; f.left = h.x < t.x; f.since = time;
        pads.forEach(p => { p.glow = 1; for (let i = 0; i < 12; i++) drop(p.x + Math.cos(i / 12 * TAU) * p.r * 1.15, p.y + Math.sin(i / 12 * TAU) * p.r * 1.15, 16, .34); });
        say('Pare-feu : connexion bloquée.');
      }
    } else {
      // Sortie recalculée à chaque image : l'écran peut changer de taille. Au pire, fin après 10 s
      moveFish(f, f.left ? -500 : W + 500, H * .5, 480, dt, 5);
      if (h.x < -280 || h.x > W + 280 || time - f.since > 10) {
        intruder = null; $('intrude').disabled = false;
        say('Source isolée. Les koïs reprennent leur ronde.');
        logTimers.push(setTimeout(() => say(''), 6000));
      }
    }
  }

  /* ---------- Dessin ---------- */
  function curve(a, b) {
    const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    return [mx + (b.y - a.y) * .18, my - (b.x - a.x) * .18];
  }
  function drawUnder() {
    uc.clearRect(0, 0, W, H);
    uc.lineCap = 'round';
    links.forEach(([i, j], n) => {
      const a = pads[i], b = pads[j], [cx, cy] = curve(a, b), hot = Math.max(a.glow, b.glow);
      uc.strokeStyle = `rgba(150,196,150,${.34 + hot * .4})`; uc.lineWidth = 5;
      uc.beginPath(); uc.moveTo(a.x, a.y); uc.quadraticCurveTo(cx, cy, b.x, b.y); uc.stroke();
      for (let k = 0; k < 3; k++) {
        const t = (time * .16 + k / 3 + n * .13) % 1, s = 1 - t;
        const x = s * s * a.x + 2 * s * t * cx + t * t * b.x, y = s * s * a.y + 2 * s * t * cy + t * t * b.y;
        uc.fillStyle = 'rgba(255,205,120,.22)'; uc.beginPath(); uc.arc(x, y, 11, 0, TAU); uc.fill();
        uc.fillStyle = '#ffe3ae'; uc.beginPath(); uc.arc(x, y, 3.6, 0, TAU); uc.fill();
      }
    });
    const all = intruder ? [...koi, intruder] : koi;
    all.forEach(f => drawFish(uc, f, true));
    all.forEach(f => drawFish(uc, f, false));
    uc.fillStyle = 'rgba(2,14,20,.42)';
    for (const p of pads) { uc.beginPath(); uc.arc(p.x + 13, p.y + 19, p.r * .98, 0, TAU); uc.fill(); }
  }
  // Chaque nénuphar est dessiné une fois, puis réutilisé comme une image
  function paintPad(p) {
    const r = p.r, half = Math.ceil(r * 1.04), cv = p.img ??= document.createElement('canvas'), c = cv.getContext('2d');
    p.half = half; cv.width = cv.height = Math.ceil(half * 2 * dpr);
    c.setTransform(dpr, 0, 0, dpr, half * dpr, half * dpr);
    const g = c.createRadialGradient(-r * .25, -r * .3, r * .1, 0, 0, r);
    g.addColorStop(0, `hsl(${p.hue} 34% 37%)`); g.addColorStop(.75, `hsl(${p.hue} 38% 27%)`); g.addColorStop(1, `hsl(${p.hue - 30} 36% 36%)`);
    c.beginPath(); c.moveTo(r * .18, 0);
    for (let i = 0; i <= 60; i++) {
      const a = .17 + i / 60 * (TAU - .34), rr = r * (1 + Math.sin(a * 5 + p.hue) * .014 + Math.sin(a * 11) * .008);
      c.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
    }
    c.closePath(); c.fillStyle = g; c.fill();
    c.strokeStyle = 'rgba(212,226,168,.22)'; c.lineWidth = 1.2;
    for (let i = 1; i < 14; i++) {
      const a = .17 + i / 14 * (TAU - .34);
      c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(Math.cos(a + .1) * r * .5, Math.sin(a + .1) * r * .5, Math.cos(a) * r * .93, Math.sin(a) * r * .93); c.stroke();
    }
  }
  function drawTop() {
    tc.setTransform(dpr, 0, 0, dpr, 0, 0); tc.clearRect(0, 0, W, H);
    for (const p of food) { tc.fillStyle = '#e8b46a'; tc.beginPath(); tc.arc(p.x, p.y, 3.4, 0, TAU); tc.fill(); }
    for (const p of pads) {
      const r = p.r, rot = p.rot + Math.sin(time * .35 + p.hue) * .07;
      tc.save(); tc.translate(p.x, p.y); tc.rotate(rot);
      if (p.glow > .02) { tc.strokeStyle = `rgba(255,190,120,${p.glow})`; tc.lineWidth = 3; tc.beginPath(); tc.arc(0, 0, r * (1.12 + (1 - p.glow) * .5), 0, TAU); tc.stroke(); }
      tc.drawImage(p.img, -p.half, -p.half, p.half * 2, p.half * 2);
      tc.restore();
      // Voyant d'activité, comme sur un équipement réseau
      const on = Math.sin(time * 5 + p.hue * 3) > -.3;
      tc.fillStyle = on ? '#ffd58d' : '#927c50'; tc.beginPath(); tc.arc(p.x, p.y + r * .42, 3.6, 0, TAU); tc.fill();
      p.el.style.transform = `translate(${p.x - fieldX - r}px, ${p.y - fieldY - r}px)`;
    }
  }

  /* ---------- Eau WebGL2 ---------- */
  const water = (() => {
    const gl = waterCanvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'low-power' });
    if (!gl || !gl.getExtension('EXT_color_buffer_float')) return null;
    const head = '#version 300 es\nprecision highp float;\n';
    const VS = head + `in vec2 p; out vec2 v; uniform float flip; void main(){ v=vec2(p.x*.5+.5, .5+p.y*.5*flip); gl_Position=vec4(p,0.,1.); }`;
    const SIM = head + `in vec2 v; out vec4 o; uniform sampler2D s; uniform vec2 px; uniform float asp; uniform vec4 d[12]; uniform int n;
      void main(){ vec2 c=texture(s,v).rg;
        float sum=texture(s,v+vec2(px.x,0.)).r+texture(s,v-vec2(px.x,0.)).r+texture(s,v+vec2(0.,px.y)).r+texture(s,v-vec2(0.,px.y)).r;
        float h=(sum*.5-c.g)*.982;
        for(int i=0;i<n;i++){ vec2 q=(v-d[i].xy)*vec2(asp,1.); h-=d[i].w*exp(-dot(q,q)/(d[i].z*d[i].z)); }
        o=vec4(clamp(h,-2.,2.),c.r,0.,1.); }`;
    const FS = head + `in vec2 v; out vec4 o; uniform sampler2D s,u; uniform vec2 px; uniform float asp,t;
      vec2 h2(vec2 p){ p=vec2(dot(p,vec2(127.1,311.7)),dot(p,vec2(269.5,183.3))); return fract(sin(p)*43758.5453); }
      float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h2(i).x,h2(i+vec2(1,0)).x,f.x),mix(h2(i+vec2(0,1)).x,h2(i+1.).x,f.x),f.y); }
      float cell(vec2 p,float k){ vec2 i=floor(p),f=fract(p); float a=9.,b=9.;
        for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ vec2 g=vec2(x,y),r=g+.5+.42*sin(k+6.283*h2(i+g))-f; float d=length(r); if(d<a){b=a;a=d;}else if(d<b)b=d; }
        return b-a; }
      void main(){
        vec2 g=vec2(texture(s,v+vec2(px.x,0.)).r-texture(s,v-vec2(px.x,0.)).r, texture(s,v+vec2(0.,px.y)).r-texture(s,v-vec2(0.,px.y)).r);
        vec2 q=v*vec2(asp,1.);
        vec2 swell=.05*vec2(sin(q.y*9.+t*.7)+sin(q.x*5.-t*.5),cos(q.x*8.+t*.6)+sin(q.y*6.+t*.4));
        vec2 n=g+swell*.55, r=q+n*.05;
        float bed=vn(r*5.)*.5+vn(r*13.)*.3+vn(r*34.)*.2;
        vec3 c=mix(vec3(.028,.115,.165),vec3(.075,.255,.29),bed*.75+.25*smoothstep(1.3,.1,distance(q,vec2(asp*.72,.35))));
        float ca=pow(1.-smoothstep(0.,.3,cell(r*4.2+swell*2.+(vec2(vn(r*6.+t*.2),vn(r*6.+9.-t*.2))-.5)*.75,t*.55)),3.)*.7+pow(1.-smoothstep(0.,.32,cell(r*7.3-swell*3.,t*.7+4.)),3.)*.3;
        c+=vec3(.10,.21,.20)*ca*(.3+.65*smoothstep(.1,.9,v.x));
        vec4 f=texture(u,clamp(v+n*.028,0.,1.));
        c=c*(1.-f.a)+f.rgb*vec3(.86,.94,.95)*(.93+ca*.25);
        vec2 m=q+n*.42-vec2(asp*.52,.2); m.y*=.8;
        m+=(vec2(vn(q*16.+t*.5),vn(q*16.-t*.4+7.))-.5)*.07;
        c+=vec3(1.,.83,.6)*(smoothstep(.075,.0,length(m))*.38+exp(-dot(m,m)*30.)*.13);
        vec3 N=normalize(vec3(-g*3.2,1.)); float sp=pow(max(dot(N,normalize(vec3(.35,-.5,.8))),0.),42.);
        float flat_=pow(.8/length(vec3(.35,-.5,.8)),42.);
        c+=vec3(.85,.93,.9)*max(sp-flat_,0.)*.55;
        c*=1.-.35*smoothstep(.45,.95,distance(v,vec2(.55,.5)));
        o=vec4(c,1.); }`;
    const prog = fs => {
      const p = gl.createProgram();
      for (const [type, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, fs]]) {
        const sh = gl.createShader(type); gl.shaderSource(sh, src); gl.compileShader(sh);
        if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh));
        gl.attachShader(p, sh);
      }
      gl.bindAttribLocation(p, 0, 'p'); gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
      const cache = {};
      return { p, u: k => cache[k] ??= gl.getUniformLocation(p, k) };
    };
    let sim, view;
    try { sim = prog(SIM); view = prog(FS); } catch (e) { console.error(e); return null; }
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    const tex = () => {
      const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
      for (const [k, val] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, val);
      return t;
    };
    const buf = [0, 1].map(() => ({ t: tex(), f: gl.createFramebuffer() })), scene = tex();
    let sw = 0, sh = 0, cur = 0;
    return {
      resize() {
        sh = 200; sw = Math.round(clamp(sh * W / H, 64, 520)); cur = 0;
        for (const b of buf) {
          gl.bindTexture(gl.TEXTURE_2D, b.t);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG16F, sw, sh, 0, gl.RG, gl.HALF_FLOAT, null);
          gl.bindFramebuffer(gl.FRAMEBUFFER, b.f);
          gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, b.t, 0);
          gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
        }
        this.scale();
      },
      scale() { waterCanvas.width = Math.max(1, Math.round(W * quality)); waterCanvas.height = Math.max(1, Math.round(H * quality)); },
      step() {
        const batch = drops.splice(0, 12), d = new Float32Array(48);
        batch.forEach((b, i) => d.set(b, i * 4));
        gl.useProgram(sim.p); gl.viewport(0, 0, sw, sh);
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, buf[cur].t);
        gl.bindFramebuffer(gl.FRAMEBUFFER, buf[1 - cur].f);
        gl.uniform1i(sim.u('s'), 0); gl.uniform1f(sim.u('flip'), 1); gl.uniform1f(sim.u('asp'), W / H);
        gl.uniform2f(sim.u('px'), 1 / sw, 1 / sh); gl.uniform4fv(sim.u('d[0]'), d); gl.uniform1i(sim.u('n'), batch.length);
        gl.drawArrays(gl.TRIANGLES, 0, 3); cur = 1 - cur;
      },
      draw() {
        gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, waterCanvas.width, waterCanvas.height);
        gl.useProgram(view.p);
        gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, scene);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, under);
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, buf[cur].t);
        gl.uniform1i(view.u('s'), 0); gl.uniform1i(view.u('u'), 1); gl.uniform1f(view.u('flip'), -1);
        gl.uniform2f(view.u('px'), 1 / sw, 1 / sh); gl.uniform1f(view.u('asp'), W / H); gl.uniform1f(view.u('t'), time);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
    };
  })();
  let glOk = !!water;
  // Repli : l'étang reste animé en Canvas 2D, sans réfraction
  const useFallback = () => { glOk = false; waterCanvas.hidden = true; };
  if (!glOk) useFallback();
  waterCanvas.addEventListener('webglcontextlost', () => { useFallback(); render(); });

  function render() {
    drawUnder(); drawTop();
    if (glOk) water.draw();
    else { tc.globalCompositeOperation = 'destination-over'; tc.drawImage(under, 0, 0, W, H); tc.globalCompositeOperation = 'source-over'; }
  }

  /* ---------- Boucle ---------- */
  function update(dt) {
    time += dt;
    koi.forEach(f => updateKoi(f, dt));
    if (intruder) updateIntruder(dt);
    for (let i = food.length - 1; i >= 0; i--) if (time > food[i].end) food.splice(i, 1);
    for (const p of pads) {
      const dx = p.x - pointer.x, dy = p.y - pointer.y, d = Math.hypot(dx, dy) || 1;
      if (pointer.on && d > p.r * .8 && d < p.r * 1.7) { p.vx += dx / d * 26 * dt; p.vy += dy / d * 26 * dt; }
      p.vx += ((p.hx + Math.sin(time * .5 + p.hue) * 5 - p.x) * 2.2 - p.vx * 1.6) * dt;
      p.vy += ((p.hy + Math.cos(time * .43 + p.hue) * 5 - p.y) * 2.2 - p.vy * 1.6) * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.glow *= Math.exp(-dt * 1.5);
    }
    if (Math.random() < dt * .7) drop(rand(0, W), rand(0, H), 8, .16);
    if (!glOk) { drops.length = 0; return; }
    acc += dt; let n = 0;
    while (acc >= 1 / 60 && n++ < 3) { water.step(); acc -= 1 / 60; }
    if (n > 3) acc = 0;
  }
  function frame(now) {
    raf = requestAnimationFrame(frame);
    if (now < next - 4) return;
    next = Math.max(next + STEP, now);
    const ms = now - last; last = now;
    if (ms < 200) slow = slow * .95 + ms * .05;
    if (glOk && slow > 40 && quality > .6) { quality *= .8; slow = 16; water.scale(); }
    // En cas d'erreur imprévue, l'étang se fige et le reste du site continue
    try { update(clamp(ms / 1000, 0, .04)); render(); } catch (e) { console.error(e); setPaused(true); }
  }
  function sync() {
    cancelAnimationFrame(raf); raf = 0;
    if (!paused && visible && !document.hidden) { last = next = performance.now(); raf = requestAnimationFrame(frame); }
  }
  function setPaused(v) {
    paused = v; $('pause').textContent = v ? 'Animer' : 'Pause'; sync();
    document.dispatchEvent(new CustomEvent('pond:pause', { detail: v }));
  }
  // Partagé avec js/site.js
  window.Pond = { makeFish, moveFish, drawFish, get paused() { return paused; } };

  function layout() {
    const w = hero.clientWidth, h = hero.clientHeight;
    if (!w || !h) return;
    const fx = field.offsetLeft, fy = field.offsetTop, fw = field.offsetWidth, fh = field.offsetHeight;
    const base = clamp(Math.min(fw * .17, fh * .19), 48, 98);
    const sized = w !== W || h !== H;
    W = w; H = h; dpr = Math.min(devicePixelRatio || 1, 1.5); fieldX = fx; fieldY = fy;
    for (const p of pads) {
      const [x, y, s] = places[p.key]; p.r = base * s;
      const ox = p.hx, oy = p.hy;
      p.hx = fx + clamp(x * fw, p.r, fw - p.r); p.hy = fy + clamp(y * fh, p.r, fh - p.r);
      // Suit la mise en page sans délai : un nénuphar ne doit pas flotter sur le panneau
      if (paused || !p.x) { p.x = p.hx; p.y = p.hy; } else { p.x += p.hx - ox; p.y += p.hy - oy; }
      p.el.style.width = p.el.style.height = p.r * 2 + 'px';
      paintPad(p);
    }
    if (sized) {
      under.width = W; under.height = H; topCanvas.width = W * dpr; topCanvas.height = H * dpr;
      if (glOk) water.resize();
    }
    if (!koi.length) {
      const o = '#ff6a35', k = '#1c2a33', s = W < 820 ? .72 : 1;
      koi.push(
        makeFish(W * .45, H * .3, 190 * s, '#fbf1e2', [[2, .07, .07, o], [6, .1, .08, o], [10, .06, .06, o]], 46),
        makeFish(W * .62, H * .55, 160 * s, '#ff8a4a', [[4, .1, .03, '#ffc08a'], [8, .08, .03, '#ffc08a']], 56),
        makeFish(W * .3, H * .5, 145 * s, '#f6ead8', [[3, .06, .05, k], [6, .07, .06, o], [9, .05, .05, k]], 52),
        makeFish(W * .85, H * .45, 125 * s, '#f2c25c', [[5, .12, .03, '#ffe2a0']], 62));
      for (let i = 0; i < 240; i++) { time += .03; koi.forEach(f => updateKoi(f, .03)); }
    }
    render();
  }

  /* ---------- Interactions ---------- */
  const pos = e => { const b = hero.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
  hero.addEventListener('pointermove', e => {
    const [x, y] = pos(e); pointer.x = x; pointer.y = y; pointer.on = true;
    if (!paused && Math.hypot(x - pointer.lx, y - pointer.ly) > 16) { drop(x, y, 11, .11); pointer.lx = x; pointer.ly = y; }
  });
  hero.addEventListener('pointerleave', () => { pointer.on = false; });
  function feed(x, y) {
    if (paused) return;
    drop(x, y, 18, .5);
    for (let i = 0; i < 5 && food.length < 30; i++) food.push({ x: clamp(x + rand(-34, 34), 20, W - 20), y: clamp(y + rand(-34, 34), 20, H - 20), end: time + 14 });
  }
  hero.addEventListener('click', e => { if (!e.target.closest('button, a, #panel')) feed(...pos(e)); });
  $('feed').addEventListener('click', () => { if (paused) setPaused(false); feed(rand(.35, .65) * W, rand(.35, .6) * H); });
  $('intrude').addEventListener('click', startIntrusion);
  $('pause').addEventListener('click', () => setPaused(!paused));

  let opened = null;
  function closePanel(focus) {
    if (!opened) return;
    const el = opened.el; opened = null; el.setAttribute('aria-expanded', 'false');
    $('panel').hidden = true; $('intro').hidden = false; if (focus) el.focus({ preventScroll: true });
  }
  function openPanel(p) {
    if (opened === p) return closePanel(true);
    closePanel(false); opened = p; p.el.setAttribute('aria-expanded', 'true');
    const d = DOMAINS[p.key];
    $('panel-title').textContent = d.title; $('panel-text').textContent = d.text;
    $('panel-list').replaceChildren(...d.items.map(([name, desc]) => {
      const li = document.createElement('li'), b = document.createElement('strong');
      b.textContent = name; li.append(b, ' : ' + desc); return li;
    }));
    $('intro').hidden = true; $('panel').hidden = false; $('panel').focus({ preventScroll: true });
    p.glow = 1; if (!paused) for (let i = 0; i < 10; i++) drop(p.x + Math.cos(i / 10 * TAU) * p.r, p.y + Math.sin(i / 10 * TAU) * p.r, 14, .25);
    if (paused) render();
  }
  pads.forEach(p => p.el.addEventListener('click', () => openPanel(p)));
  $('panel-close').addEventListener('click', () => closePanel(true));
  addEventListener('keydown', e => { if (e.key === 'Escape') closePanel(true); });

  $('pause').hidden = false;
  document.documentElement.classList.add('live');
  layout();
  const ro = new ResizeObserver(layout); ro.observe(hero); ro.observe(field);
  document.addEventListener('pond:visible', e => { visible = e.detail; sync(); });
  document.addEventListener('visibilitychange', sync);
  reduced.addEventListener('change', e => setPaused(e.matches));
  setPaused(paused);
})();
