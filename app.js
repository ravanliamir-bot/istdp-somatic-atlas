(() => {
  const { NODES_DATA, PRESETS_DATA, QUIZ_DATA, EVAL_ITEMS } = window.ISTDP_DATA;
  const STORYBOARDS = window.ISTDP_STORYBOARDS || [];
  const EXTRA = window.ISTDP_EXTRA || { SPECTRUMS: [], EXTRA_QUIZ: [] };
  const ALL_QUIZ = [...QUIZ_DATA, ...EXTRA.EXTRA_QUIZ];

  let state = {
    activeTab: 'atlas',
    activePresetCode: 'P01',
    selectedNodeId: 'N01',
    activeStoryboardId: null,
    activeFrameIdx: 0,
    autoPauseDecision: true,
    decisionPausedAt: -1,
    liveLight: 'GREEN',
    liveObserver: true,
    liveNodes: new Set(['N01', 'N02', 'N24']),
    liveLogs: [{ time: '00:00', text: 'شروع جلسه لایو — ماکت در حالت پایه چراغ سبز قرار دارد.' }],
    quizIndex: 0,
    quizScore: 0,
    quizAnswered: {},
    evalChecked: new Set(),
    timelinePlaying: true,
    timelineTime: 0,
    slowMo: false,
    skinOpacity: 0.35,
    muscleOpacity: 0.85,
    visceralOpacity: 0.90
  };

  // Three.js Setup
  const container = document.getElementById('three-container');
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0b0f17);

  const camera = new THREE.PerspectiveCamera(42, container.clientWidth / container.clientHeight, 0.1, 100);
  camera.position.set(0, 0.75, 4.1);

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setSize(container.clientWidth, container.clientHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  container.appendChild(renderer.domElement);

  scene.add(new THREE.AmbientLight(0xdbeafe, 0.55));
  const dirLight1 = new THREE.DirectionalLight(0xffffff, 0.9);
  dirLight1.position.set(3, 5, 4);
  scene.add(dirLight1);
  const dirLight2 = new THREE.DirectionalLight(0x38bdf8, 0.45);
  dirLight2.position.set(-4, 2, -3);
  scene.add(dirLight2);

  const grid = new THREE.GridHelper(4, 16, 0x1e293b, 0x111827);
  grid.position.y = -0.95;
  scene.add(grid);

  const mannequinGroup = new THREE.Group();
  scene.add(mannequinGroup);

  const skinMat = new THREE.MeshStandardMaterial({ color: 0x475569, transparent: true, opacity: state.skinOpacity, roughness: 0.6, depthWrite: false });
  const muscleMat = new THREE.MeshStandardMaterial({ color: 0x1e3a5f, transparent: true, opacity: state.muscleOpacity, roughness: 0.45 });
  const visceralMat = new THREE.MeshStandardMaterial({ color: 0x334155, transparent: true, opacity: state.visceralOpacity, roughness: 0.4 });

  function addPart(geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    mannequinGroup.add(m);
    return m;
  }

  const {
    spinePivot, chestMesh, diaphragmMesh, heartMesh, stomachMesh,
    intestineMesh, neckPivot, shoulderPivotL, shoulderPivotR
  } = window.createISTDPAnatomyRig(THREE, mannequinGroup, skinMat, muscleMat, visceralMat, state.visceralOpacity);

  // Somatization Inward-to-Outward Arrows (N19 Stomach)
  const somaArrowsGroup = new THREE.Group();
  somaArrowsGroup.position.set(0.07, 0.74, 0.07);
  [
    [0, 0, 1], [0.7, 0.3, 0.7], [-0.7, 0.3, 0.7], [0, -0.5, 0.85]
  ].forEach(([dx, dy, dz]) => {
    const dir = new THREE.Vector3(dx, dy, dz).normalize();
    const arrow = new THREE.ArrowHelper(dir, new THREE.Vector3(0, 0, 0), 0.28, 0xf43f5e, 0.08, 0.05);
    somaArrowsGroup.add(arrow);
  });
  somaArrowsGroup.visible = false;
  mannequinGroup.add(somaArrowsGroup);

  // Perceptual Fog & Dissociation Ghost
  const fogMat = new THREE.MeshBasicMaterial({ color: 0xf43f5e, transparent: true, opacity: 0.0, wireframe: true });
  const perceptualFog = new THREE.Mesh(new THREE.SphereGeometry(0.35, 24, 24), fogMat);
  perceptualFog.position.set(0, 1.58, 0);
  mannequinGroup.add(perceptualFog);

  const ghostMat = new THREE.MeshBasicMaterial({ color: 0xf43f5e, transparent: true, opacity: 0.0, wireframe: true });
  const ghostMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.18, 1.2, 12), ghostMat);
  ghostMesh.position.set(0.55, 1.15, -0.35);
  mannequinGroup.add(ghostMesh);

  const beamMat = new THREE.LineBasicMaterial({ color: 0x10b981, transparent: true, opacity: 0.9 });
  const beamGeo = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(0, 1.72, 0.14),
    new THREE.Vector3(0, 0.85, 0.16)
  ]);
  mannequinGroup.add(new THREE.Line(beamGeo, beamMat));

  // Custom GLSL Somatic Wave Interference Field
  const somaticUniforms = {
    uTime: { value: 0 },
    uStriated: { value: 0.25 },
    uSympathetic: { value: 0.1 },
    uVisceral: { value: 0.0 },
    uPrimal: { value: 0.0 }
  };
  const somaticFieldMat = new THREE.ShaderMaterial({
    uniforms: somaticUniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vPos;
      uniform float uTime;
      uniform float uStriated;
      uniform float uVisceral;
      uniform float uPrimal;
      void main() {
        vUv = uv;
        vec3 p = position;
        float tremor = sin(p.y * 28.0 + uTime * 18.0) * 0.012 * uStriated;
        float sag = -0.04 * uVisceral * (1.0 - uv.y);
        float swell = sin(uv.y * 6.2831 - uTime * 3.5) * 0.025 * uPrimal;
        p.x += tremor + swell;
        p.y += sag;
        vPos = p;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      varying vec3 vPos;
      uniform float uTime;
      uniform float uStriated;
      uniform float uSympathetic;
      uniform float uVisceral;
      uniform float uPrimal;
      void main() {
        float wStriated = 0.5 + 0.5 * sin(vUv.y * 36.0 + uTime * 10.0);
        float wSymp = 0.5 + 0.5 * sin(length(vUv - vec2(0.5, 0.72)) * 22.0 - uTime * 9.0);
        float wVisc = 0.5 + 0.5 * sin(length(vUv - vec2(0.5, 0.38)) * 18.0 - uTime * 4.5);
        float wPrimal = smoothstep(0.0, 1.0, fract(vUv.y - uTime * 0.45));

        vec3 cStriated = vec3(0.06, 0.72, 0.51) * wStriated * uStriated;
        vec3 cSymp = vec3(0.96, 0.62, 0.04) * wSymp * uSympathetic;
        vec3 cVisc = vec3(0.95, 0.25, 0.37) * wVisc * uVisceral;
        vec3 cPrimal = vec3(0.98, 0.80, 0.08) * wPrimal * uPrimal;

        vec3 col = cStriated + cSymp + cVisc + cPrimal;
        float alpha = clamp((uStriated * 0.28 + uSympathetic * 0.32 + uVisceral * 0.38 + uPrimal * 0.45), 0.0, 0.72);
        gl_FragColor = vec4(col, alpha * (0.35 + 0.65 * sin(vUv.x * 3.14159)));
      }
    `
  });
  const somaticFieldMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.25, 1.18, 28, 24, true), somaticFieldMat);
  somaticFieldMesh.position.set(0, 1.06, 0);
  mannequinGroup.add(somaticFieldMesh);

  const emotionMix = { striated: 0.25, sympathetic: 0.1, visceral: 0.0, primal: 0.0, mode: 'mixed' };
  const physicsState = { slumpY: 0, slumpVel: 0, tiltX: 0 };

  function syncMixerUI() {
    const map = [
      ['mix-striated', 'val-mix-striated', emotionMix.striated],
      ['mix-sympathetic', 'val-mix-sympathetic', emotionMix.sympathetic],
      ['mix-visceral', 'val-mix-visceral', emotionMix.visceral],
      ['mix-primal', 'val-mix-primal', emotionMix.primal]
    ];
    map.forEach(([id, valId, v]) => {
      const el = document.getElementById(id);
      const valEl = document.getElementById(valId);
      if (el) el.value = Math.round(v * 100);
      if (valEl) valEl.textContent = Math.round(v * 100) + '%';
    });
    const activeChannels = [emotionMix.striated, emotionMix.sympathetic, emotionMix.visceral, emotionMix.primal].filter(x => x > 0.15).length;
    const stiffEl = document.getElementById('phys-stiffness');
    const interEl = document.getElementById('phys-interference');
    const clarEl = document.getElementById('phys-clarity');
    if (stiffEl) stiffEl.textContent = emotionMix.visceral > 0.55 ? 'افت شدید (شل‌شدگی)' : (emotionMix.striated > 0.6 ? 'سفتی و قفل عضلانی' : 'متعادل');
    if (interEl) interEl.textContent = activeChannels >= 2 ? `تداخل ${activeChannels} موج هم‌زمان` : (activeChannels === 1 ? 'تک‌کانال' : 'آرام');
    const clarity = Math.max(15, Math.round(100 - emotionMix.visceral * 75));
    if (clarEl) clarEl.textContent = clarity + '%';
  }

  const nodeMeshes = [];
  const clickableMeshes = [];
  NODES_DATA.forEach(n => {
    const makeSphere = (posArr) => {
      const mat = new THREE.MeshStandardMaterial({
        color: n.color, emissive: n.color, emissiveIntensity: 0.2, transparent: true, opacity: 0.45
      });
      const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.042, 16, 16), mat);
      mesh.position.set(posArr[0], posArr[1], posArr[2]);
      mesh.userData = { nodeId: n.id, baseColor: n.color, basePos: [...posArr] };
      mannequinGroup.add(mesh);
      nodeMeshes.push(mesh);
      clickableMeshes.push(mesh);
    };
    makeSphere(n.pos);
    if (n.pos2) makeSphere(n.pos2);
  });

  let isDragging = false, prevX = 0, prevY = 0;
  let targetCamPos = new THREE.Vector3(0, 0.75, 4.1);
  let targetLookAt = new THREE.Vector3(0, 0.55, 0);
  const raycaster = new THREE.Raycaster();
  const mouse = new THREE.Vector2();

  container.addEventListener('pointerdown', (e) => { isDragging = true; prevX = e.clientX; prevY = e.clientY; });
  window.addEventListener('pointerup', () => { isDragging = false; });
  container.addEventListener('pointermove', (e) => {
    if (!isDragging) return;
    mannequinGroup.rotation.y += (e.clientX - prevX) * 0.01;
    mannequinGroup.rotation.x = Math.max(-0.4, Math.min(0.4, mannequinGroup.rotation.x + (e.clientY - prevY) * 0.005));
    prevX = e.clientX;
    prevY = e.clientY;
  });
  container.addEventListener('click', (e) => {
    const rect = renderer.domElement.getBoundingClientRect();
    mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(mouse, camera);
    const hits = raycaster.intersectObjects(clickableMeshes);
    if (hits.length > 0) {
      const hitId = hits[0].object.userData.nodeId;
      selectNode(hitId);
      if (state.activeTab === 'live') toggleLiveNode(hitId);
    }
  });

  const waveCtx = document.getElementById('waveform-chart').getContext('2d');
  const waveChart = new Chart(waveCtx, {
    type: 'line',
    data: {
      labels: Array.from({ length: 16 }, (_, i) => `${i}s`),
      datasets: [{
        label: 'شدت برانگیختگی / اضطراب',
        data: PRESETS_DATA[0].wave,
        borderColor: '#10b981',
        backgroundColor: 'rgba(16, 185, 129, 0.14)',
        borderWidth: 2, tension: 0.35, fill: true, pointRadius: 2
      }]
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: {
        x: { ticks: { color: '#94a3b8', font: { size: 9 } }, grid: { color: 'rgba(51,65,85,0.25)' } },
        y: { min: 0, max: 100, ticks: { color: '#94a3b8', font: { size: 9 } }, grid: { color: 'rgba(51,65,85,0.25)' } }
      }
    }
  });

  function showToast(msg) {
    const t = document.getElementById('toast');
    t.textContent = msg;
    t.classList.remove('hidden');
    setTimeout(() => t.classList.add('hidden'), 2600);
  }

  function getActiveNodesSet() {
    if (state.activeTab === 'live') return state.liveNodes;
    const p = PRESETS_DATA.find(x => x.code === state.activePresetCode) || PRESETS_DATA[0];
    return new Set(p.nodes);
  }

  function getActiveLight() {
    if (state.activeTab === 'live') return state.liveLight;
    const p = PRESETS_DATA.find(x => x.code === state.activePresetCode) || PRESETS_DATA[0];
    return p.light;
  }

  function getObserverStatus() {
    if (state.activeTab === 'live') return state.liveObserver;
    const p = PRESETS_DATA.find(x => x.code === state.activePresetCode) || PRESETS_DATA[0];
    return p.observerConnected;
  }

  function updateTrafficUI() {
    const light = getActiveLight();
    const badge = document.getElementById('traffic-light-badge');
    const dot = document.getElementById('traffic-dot');
    const label = document.getElementById('traffic-label');
    const obsEl = document.getElementById('observer-status');
    const obsConnected = getObserverStatus();

    badge.className = 'px-3.5 py-1.5 rounded-xl font-bold text-sm flex items-center gap-2 border';
    if (light === 'GREEN') {
      badge.classList.add('bg-emerald-500/20', 'text-emerald-300', 'border-emerald-500/40');
      dot.className = 'w-3 h-3 rounded-full bg-emerald-400 pulse-ring';
      label.textContent = 'چراغ سبز (GREEN)';
    } else if (light === 'AMBER') {
      badge.classList.add('bg-amber-500/20', 'text-amber-300', 'border-amber-500/40');
      dot.className = 'w-3 h-3 rounded-full bg-amber-400 pulse-ring';
      label.textContent = 'هشدار / دفاع (AMBER)';
    } else {
      badge.classList.add('bg-rose-500/20', 'text-rose-300', 'border-rose-500/40');
      dot.className = 'w-3 h-3 rounded-full bg-rose-500 pulse-ring';
      label.textContent = 'چراغ قرمز (RED_STOP)';
    }

    if (obsConnected) {
      obsEl.textContent = 'متصل و فعال';
      obsEl.className = 'font-semibold text-emerald-400';
      beamMat.color.setHex(0x10b981);
      beamMat.opacity = 0.9;
    } else {
      obsEl.textContent = 'قطع / گسسته (نابینایی بدنی)';
      obsEl.className = 'font-semibold text-rose-400';
      beamMat.color.setHex(0x64748b);
      beamMat.opacity = 0.25;
    }
  }

  function applyPreset(code) {
    const presetObj = PRESETS_DATA.find(x => x.code === code);
    if (presetObj) {
      if (presetObj.light === 'GREEN' && presetObj.mode === 'ragePassage') {
        Object.assign(emotionMix, { striated: 0.35, sympathetic: 0.15, visceral: 0.0, primal: 0.95 });
      } else if (presetObj.light === 'GREEN') {
        Object.assign(emotionMix, { striated: 0.65, sympathetic: 0.15, visceral: 0.0, primal: 0.1 });
      } else if (presetObj.light === 'YELLOW') {
        Object.assign(emotionMix, { striated: 0.4, sympathetic: 0.75, visceral: 0.35, primal: 0.0 });
      } else {
        Object.assign(emotionMix, { striated: 0.1, sympathetic: 0.45, visceral: 0.9, primal: 0.0 });
      }
      syncMixerUI();
    }
    state.activePresetCode = code;
    const p = PRESETS_DATA.find(x => x.code === code) || PRESETS_DATA[0];
    document.getElementById('active-preset-code').textContent = p.code;
    document.getElementById('active-preset-title').textContent = p.title;
    document.getElementById('detail-code').textContent = p.code;
    document.getElementById('detail-title').textContent = p.title;
    document.getElementById('detail-subtitle').textContent = p.subtitle;
    document.getElementById('detail-intervention').textContent = p.intervention;
    document.getElementById('persp-clinical').textContent = p.clinical;
    document.getElementById('persp-somatic').textContent = p.somatic;
    document.getElementById('persp-neuro').textContent = p.neuro;
    document.getElementById('persp-pedagogy').textContent = p.pedagogy;

    const capBar = document.getElementById('capacity-bar');
    capBar.style.width = `${p.capacity}%`;
    capBar.className = `h-full transition-all duration-500 ${p.light === 'GREEN' ? 'bg-emerald-500' : p.light === 'AMBER' ? 'bg-amber-500' : 'bg-rose-500'}`;
    document.getElementById('capacity-value').textContent = `${p.capacity}%`;

    const colorHex = p.light === 'GREEN' ? '#10b981' : p.light === 'AMBER' ? '#f59e0b' : '#f43f5e';
    waveChart.data.datasets[0].data = p.wave;
    waveChart.data.datasets[0].borderColor = colorHex;
    waveChart.data.datasets[0].backgroundColor = colorHex + '26';
    waveChart.update();

    renderPresetsGrid();
    updateTrafficUI();
    if (p.nodes.length > 0) selectNode(p.nodes[0]);
  }

  function selectNode(nodeId) {
    state.selectedNodeId = nodeId;
    const n = NODES_DATA.find(x => x.id === nodeId);
    if (!n) return;
    document.getElementById('node-badge').textContent = n.id;
    document.getElementById('insp-name').textContent = n.name;
    const layerLabel = n.layer === 'muscle' ? 'عضلات اسکلتی (مخطط)' : n.layer === 'visceral' ? 'احشایی و خودمختار' : 'مغز و ادراک';
    document.getElementById('insp-meta').textContent = `لایه: ${layerLabel} · کانال: ${n.channel}`;
    document.getElementById('insp-question').textContent = n.q;
    renderNodeChips();
  }

  function renderSpectrums() {
    const wrap = document.getElementById('spectrum-bar');
    if (!wrap) return;
    wrap.innerHTML = '';
    EXTRA.SPECTRUMS.forEach(sp => {
      const btn = document.createElement('button');
      const isSelected = state.activePresetCode === sp.preset;
      btn.className = `text-right p-2 rounded-xl border text-[11px] transition ${isSelected ? 'bg-sky-500/15 border-sky-400 text-white' : 'bg-slate-900/70 border-slate-800 text-slate-300 hover:bg-slate-800'}`;
      btn.innerHTML = `<div class="font-bold">${sp.label}</div><div class="text-[10px] text-slate-400 mt-0.5 line-clamp-2">${sp.desc}</div>`;
      btn.addEventListener('click', () => {
        state.activeStoryboardId = null;
        renderStoryboards();
        applyPreset(sp.preset);
      });
      wrap.appendChild(btn);
    });
  }

  function renderStoryboards() {
    const selWrap = document.getElementById('storyboard-selector');
    const framesWrap = document.getElementById('storyboard-frames');
    if (!selWrap || !framesWrap) return;

    selWrap.innerHTML = '';
    STORYBOARDS.forEach(sb => {
      const active = sb.id === state.activeStoryboardId;
      const btn = document.createElement('button');
      btn.className = `px-2.5 py-1.5 rounded-lg text-[11px] border transition ${active ? 'bg-emerald-600 border-emerald-400 text-white font-bold' : 'bg-slate-900 border-slate-800 text-slate-300 hover:bg-slate-800'}`;
      btn.textContent = `${sb.id}: ${sb.title.replace(/استوری‌بورد \d+: /, '')}`;
      btn.addEventListener('click', () => {
        state.activeStoryboardId = sb.id;
        state.activeFrameIdx = 0;
        state.timelineTime = 0;
        state.decisionPausedAt = -1;
        state.timelinePlaying = true;
        applyPreset(sb.frames[0].preset);
        renderStoryboards();
      });
      selWrap.appendChild(btn);
    });

    const activeSb = STORYBOARDS.find(x => x.id === state.activeStoryboardId);
    framesWrap.innerHTML = '';
    if (!activeSb) {
      framesWrap.innerHTML = '<div class="text-[11px] text-slate-400 col-span-5">یک استوری‌بورد را انتخاب کنید تا توالی ۵ فریمی روی ماکت و تایم‌لاین ۱۵ ثانیه‌ای اجرا شود.</div>';
      return;
    }

    activeSb.frames.forEach((f, idx) => {
      const isCur = idx === state.activeFrameIdx;
      const card = document.createElement('button');
      card.className = `text-right p-2 rounded-xl border transition text-[10px] leading-relaxed ${
        isCur ? 'bg-sky-500/20 border-sky-400 text-white' : 'bg-slate-900/70 border-slate-800 text-slate-400 hover:text-slate-200'
      }`;
      card.innerHTML = `<div class="font-bold ${f.decisionPoint ? 'text-amber-400' : 'text-sky-400'}">${f.label} (${f.t}s)</div><div class="mt-1">${f.text}</div>`;
      card.addEventListener('click', () => {
        state.activeFrameIdx = idx;
        state.timelineTime = f.t;
        applyPreset(f.preset);
        renderStoryboards();
      });
      framesWrap.appendChild(card);
    });
  }

  function renderPresetsGrid() {
    const grid = document.getElementById('presets-grid');
    grid.innerHTML = '';
    PRESETS_DATA.forEach(p => {
      const active = p.code === state.activePresetCode;
      const dotColor = p.light === 'GREEN' ? 'bg-emerald-400' : p.light === 'AMBER' ? 'bg-amber-400' : 'bg-rose-500';
      const btn = document.createElement('button');
      btn.className = `text-right p-2.5 rounded-xl border transition-all flex items-start gap-2 ${active ? 'bg-emerald-500/15 border-emerald-500/60 text-white' : 'bg-slate-900/70 border-slate-800 text-slate-300 hover:bg-slate-800/80'}`;
      btn.innerHTML = `<span class="w-2.5 h-2.5 rounded-full ${dotColor} mt-1 shrink-0"></span><div class="min-w-0"><div class="text-[11px] font-bold text-slate-400">${p.code}</div><div class="text-xs font-semibold truncate">${p.title}</div></div>`;
      btn.addEventListener('click', () => {
        state.activeStoryboardId = null;
        renderStoryboards();
        applyPreset(p.code);
        renderSpectrums();
      });
      grid.appendChild(btn);
    });
  }

  function renderNodeChips() {
    const wrap = document.getElementById('node-chips-list');
    wrap.innerHTML = '';
    const activeSet = getActiveNodesSet();
    NODES_DATA.forEach(n => {
      const isSelected = n.id === state.selectedNodeId;
      const isActive = activeSet.has(n.id);
      const btn = document.createElement('button');
      btn.className = `px-2 py-1 rounded-lg text-[10px] font-medium border transition ${
        isSelected ? 'bg-sky-600 text-white border-sky-400' :
        isActive ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40' :
        'bg-slate-900 text-slate-400 border-slate-800 hover:text-slate-200'
      }`;
      btn.textContent = `${n.id} ${n.name.split(' ')[0]}`;
      btn.addEventListener('click', () => selectNode(n.id));
      wrap.appendChild(btn);
    });
  }

  function renderQuiz() {
    const q = ALL_QUIZ[state.quizIndex];
    document.getElementById('quiz-index-label').textContent = state.quizIndex + 1;
    document.getElementById('quiz-total-label').textContent = ALL_QUIZ.length;
    document.getElementById('quiz-score').textContent = state.quizScore;
    document.getElementById('quiz-item-title').textContent = q.title;
    document.getElementById('quiz-preset-ref').textContent = `پیش‌تنظیم ماکت: ${q.preset}`;
    document.getElementById('quiz-vignette').textContent = q.vignette;
    document.getElementById('quiz-question-text').textContent = q.question;
    applyPreset(q.preset);

    const optsWrap = document.getElementById('quiz-options');
    optsWrap.innerHTML = '';
    const chosenIdx = state.quizAnswered[q.id];
    q.options.forEach((opt, idx) => {
      const btn = document.createElement('button');
      let cls = 'w-full text-right p-3 rounded-xl border text-xs sm:text-sm transition-all ';
      if (chosenIdx === undefined) cls += 'bg-slate-900/80 border-slate-700/80 hover:bg-slate-800 text-slate-200';
      else if (opt.correct) cls += 'bg-emerald-500/20 border-emerald-500 text-emerald-200 font-semibold';
      else if (chosenIdx === idx) cls += 'bg-rose-500/20 border-rose-500 text-rose-200';
      else cls += 'bg-slate-900/40 border-slate-800 text-slate-500';
      btn.className = cls;
      btn.textContent = opt.text;
      btn.disabled = chosenIdx !== undefined;
      btn.addEventListener('click', () => {
        state.quizAnswered[q.id] = idx;
        if (opt.correct) state.quizScore += 1;
        renderQuiz();
      });
      optsWrap.appendChild(btn);
    });

    const fb = document.getElementById('quiz-feedback');
    if (chosenIdx !== undefined) {
      fb.classList.remove('hidden');
      const isRight = q.options[chosenIdx].correct;
      fb.className = `rounded-xl p-4 border space-y-2 text-xs leading-relaxed ${isRight ? 'bg-emerald-950/30 border-emerald-500/40' : 'bg-rose-950/30 border-rose-500/40'}`;
      document.getElementById('quiz-feedback-header').textContent = isRight ? 'پاسخ صحیح — تحلیل بالینی و ماکت' : 'نیاز به بازنگری — پیامد روی ماکت';
      document.getElementById('quiz-feedback-header').className = `font-bold text-sm ${isRight ? 'text-emerald-400' : 'text-rose-400'}`;
      document.getElementById('quiz-feedback-correct').textContent = q.rightFeedback;
      document.getElementById('quiz-feedback-wrong').textContent = `پیامد خطا روی ماکت: ${q.wrongFeedback}`;
    } else {
      fb.classList.add('hidden');
    }
  }

  function toggleLiveNode(nodeId) {
    if (state.liveNodes.has(nodeId)) { state.liveNodes.delete(nodeId); addLiveLog(`گره ${nodeId} خاموش شد.`); }
    else { state.liveNodes.add(nodeId); addLiveLog(`گره ${nodeId} در ماکت لایو فعال شد.`); }
    renderLiveNodesGrid();
  }

  function addLiveLog(text) {
    const now = new Date();
    const ts = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;
    state.liveLogs.unshift({ time: ts, text });
    renderLiveLogs();
  }

  function renderLiveNodesGrid() {
    const grid = document.getElementById('live-nodes-grid');
    grid.innerHTML = '';
    NODES_DATA.forEach(n => {
      const active = state.liveNodes.has(n.id);
      const btn = document.createElement('button');
      btn.className = `p-2 rounded-lg border text-right text-[11px] transition ${active ? 'bg-emerald-500/20 border-emerald-500/60 text-emerald-200 font-semibold' : 'bg-slate-900/70 border-slate-800 text-slate-400 hover:text-slate-200'}`;
      btn.textContent = `${n.id} · ${n.name}`;
      btn.addEventListener('click', () => toggleLiveNode(n.id));
      grid.appendChild(btn);
    });
  }

  function renderLiveLogs() {
    const wrap = document.getElementById('live-log-list');
    wrap.innerHTML = '';
    state.liveLogs.forEach(item => {
      const div = document.createElement('div');
      div.className = 'flex items-start gap-2 text-slate-300 border-b border-slate-800/60 pb-1.5';
      div.innerHTML = `<span class="font-mono text-[10px] text-sky-400 shrink-0 mt-0.5">${item.time}</span><span>${item.text}</span>`;
      wrap.appendChild(div);
    });
  }

  function renderEvalChecklist() {
    const wrap = document.getElementById('eval-checklist');
    wrap.innerHTML = '';
    EVAL_ITEMS.forEach((label, idx) => {
      const checked = state.evalChecked.has(idx);
      const row = document.createElement('label');
      row.className = `flex items-start gap-2 p-2.5 rounded-xl border cursor-pointer transition ${checked ? 'bg-emerald-500/15 border-emerald-500/50 text-emerald-100' : 'bg-slate-900/70 border-slate-800 text-slate-300 hover:bg-slate-800/70'}`;
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = checked;
      cb.className = 'mt-0.5 accent-emerald-500';
      cb.addEventListener('change', () => {
        if (cb.checked) state.evalChecked.add(idx); else state.evalChecked.delete(idx);
        document.getElementById('eval-score-pill').textContent = `تیک خورده: ${state.evalChecked.size} از ${EVAL_ITEMS.length} شاخص کلیدی`;
        renderEvalChecklist();
      });
      const span = document.createElement('span');
      span.textContent = `${idx + 1}. ${label}`;
      row.appendChild(cb);
      row.appendChild(span);
      wrap.appendChild(row);
    });
  }

  document.querySelectorAll('.nav-tab').forEach(btn => {
    btn.addEventListener('click', () => {
      const tab = btn.dataset.tab;
      state.activeTab = tab;
      document.querySelectorAll('.nav-tab').forEach(b => {
        b.className = b === btn
          ? 'nav-tab px-3 py-1.5 rounded-lg text-xs sm:text-sm font-medium transition-all bg-emerald-600 text-white shadow-sm'
          : 'nav-tab px-3 py-1.5 rounded-lg text-xs sm:text-sm font-medium transition-all text-slate-300 hover:text-white hover:bg-slate-800';
      });
      document.querySelectorAll('.tab-panel').forEach(p => p.classList.add('hidden'));
      document.getElementById(`tab-${tab}`).classList.remove('hidden');
      const stageCol = document.getElementById('stage-column');
      const contentCol = document.getElementById('content-column');
      if (tab === 'reference') {
        stageCol.classList.add('hidden');
        contentCol.classList.remove('lg:col-span-7');
        contentCol.classList.add('lg:col-span-12');
      } else {
        stageCol.classList.remove('hidden');
        contentCol.classList.remove('lg:col-span-12');
        contentCol.classList.add('lg:col-span-7');
      }
      if (tab === 'quiz') renderQuiz();
      updateTrafficUI();
    });
  });

  const camPresets = {
    front: { pos: [0, 0.75, 4.1], look: [0, 0.55, 0], rotY: 0 },
    threeQuarter: { pos: [2.2, 0.9, 3.3], look: [0, 0.55, 0], rotY: 0.4 },
    head: { pos: [0, 1.55, 1.35], look: [0, 1.55, 0], rotY: 0 },
    torso: { pos: [0, 0.8, 1.65], look: [0, 0.78, 0], rotY: 0 },
    hands: { pos: [0.6, 0.35, 1.55], look: [0.3, 0.35, 0], rotY: 0 }
  };
  document.querySelectorAll('.cam-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const c = camPresets[btn.dataset.cam];
      if (!c) return;
      targetCamPos.set(...c.pos);
      targetLookAt.set(...c.look);
      mannequinGroup.rotation.set(0, c.rotY, 0);
    });
  });

  document.getElementById('slider-skin').addEventListener('input', (e) => { skinMat.opacity = e.target.value / 100; document.getElementById('val-skin').textContent = `${e.target.value}%`; });
  document.getElementById('slider-muscle').addEventListener('input', (e) => { muscleMat.opacity = e.target.value / 100; document.getElementById('val-muscle').textContent = `${e.target.value}%`; });
  document.getElementById('slider-visceral').addEventListener('input', (e) => { visceralMat.opacity = e.target.value / 100; document.getElementById('val-visceral').textContent = `${e.target.value}%`; });
  document.getElementById('btn-xray-preset').addEventListener('click', () => {
    document.getElementById('slider-skin').value = 10; document.getElementById('slider-muscle').value = 25; document.getElementById('slider-visceral').value = 100;
    skinMat.opacity = 0.1; muscleMat.opacity = 0.25; visceralMat.opacity = 1.0;
    document.getElementById('val-skin').textContent = '10%'; document.getElementById('val-muscle').textContent = '25%'; document.getElementById('val-visceral').textContent = '100%';
  });

  document.getElementById('btn-play-timeline').addEventListener('click', () => { state.timelinePlaying = !state.timelinePlaying; });
  document.getElementById('btn-slowmo').addEventListener('click', (e) => { state.slowMo = !state.slowMo; e.target.classList.toggle('bg-emerald-600', state.slowMo); });
  document.getElementById('btn-reset-timeline').addEventListener('click', () => { state.timelineTime = 0; state.decisionPausedAt = -1; });
  document.getElementById('timeline-scrubber').addEventListener('input', (e) => { state.timelineTime = parseFloat(e.target.value); });

  const autoPauseCb = document.getElementById('chk-autopause');
  if (autoPauseCb) autoPauseCb.addEventListener('change', (e) => { state.autoPauseDecision = e.target.checked; });

  document.getElementById('btn-prev-quiz').addEventListener('click', () => { if (state.quizIndex > 0) { state.quizIndex--; renderQuiz(); } });
  document.getElementById('btn-next-quiz').addEventListener('click', () => { if (state.quizIndex < ALL_QUIZ.length - 1) { state.quizIndex++; renderQuiz(); } });
  document.getElementById('btn-restart-quiz').addEventListener('click', () => { state.quizIndex = 0; state.quizScore = 0; state.quizAnswered = {}; renderQuiz(); });

  document.querySelectorAll('.live-light-btn').forEach(btn => {
    btn.addEventListener('click', () => { state.liveLight = btn.dataset.liveLight; updateTrafficUI(); addLiveLog(`تغییر وضعیت چراغ توسط مدرس به: ${state.liveLight}`); });
  });
  document.getElementById('btn-toggle-observer').addEventListener('click', (e) => {
    state.liveObserver = !state.liveObserver;
    e.target.textContent = `اتصال N24: ${state.liveObserver ? 'فعال' : 'قطع'}`;
    updateTrafficUI();
    addLiveLog(`وضعیت منِ مشاهده‌گر (N24) تغییر کرد: ${state.liveObserver ? 'متصل' : 'گسسته'}`);
  });
  document.getElementById('btn-clear-live-nodes').addEventListener('click', () => { state.liveNodes.clear(); renderLiveNodesGrid(); addLiveLog('تمامی گره‌های ماکت لایو خاموش شدند.'); });
  document.getElementById('btn-add-live-log').addEventListener('click', () => {
    const inp = document.getElementById('live-note-input');
    if (!inp.value.trim()) return;
    addLiveLog(inp.value.trim());
    inp.value = '';
  });
  document.getElementById('btn-copy-live-log').addEventListener('click', () => {
    const text = state.liveLogs.map(l => `[${l.time}] ${l.text}`).join('\n');
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(() => showToast('گزارش جلسه لایو کپی شد.')).catch(() => showToast('گزارش آماده شد.'));
    } else showToast('گزارش جلسه ثبت شد.');
  });

  const exportAuditBtn = document.getElementById('btn-export-audit');
  if (exportAuditBtn) {
    exportAuditBtn.addEventListener('click', () => {
      const payload = {
        nodesCount: NODES_DATA.length,
        presetsCount: PRESETS_DATA.length,
        storyboardsCount: STORYBOARDS.length,
        quizCount: ALL_QUIZ.length,
        quizScore: state.quizScore,
        evalCheckedCount: state.evalChecked.size,
        evalCheckedIndices: Array.from(state.evalChecked)
      };
      const jsonStr = JSON.stringify(payload, null, 2);
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(jsonStr).then(() => showToast('گزارش JSON ممیزی علمی کپی شد.')).catch(() => showToast('گزارش ممیزی آماده شد.'));
      } else showToast('گزارش ممیزی ثبت شد.');
    });
  }

  ['striated', 'sympathetic', 'visceral', 'primal'].forEach(key => {
    const el = document.getElementById('mix-' + key);
    if (el) {
      el.addEventListener('input', (e) => {
        emotionMix.mode = 'mixed';
        emotionMix[key] = Number(e.target.value) / 100;
        syncMixerUI();
      });
    }
  });
  const btnMixed = document.getElementById('btn-mode-mixed');
  const btnSeq = document.getElementById('btn-mode-seq');
  if (btnMixed && btnSeq) {
    btnMixed.addEventListener('click', () => {
      emotionMix.mode = 'mixed';
      btnMixed.className = 'text-[11px] px-2.5 py-1 rounded-lg bg-sky-600 text-white font-bold';
      btnSeq.className = 'text-[11px] px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700';
      showToast('حالت ترکیب هم‌زمان فعال شد.');
    });
    btnSeq.addEventListener('click', () => {
      emotionMix.mode = 'sequential';
      state.timelinePlaying = true;
      state.timelineTime = 0;
      btnSeq.className = 'text-[11px] px-2.5 py-1 rounded-lg bg-amber-600 text-white font-bold';
      btnMixed.className = 'text-[11px] px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700';
      showToast('پخش توالی خُردخُرد (0s تا 15s) آغاز شد.');
    });
  }
  syncMixerUI();

  let lastClock = performance.now();
  function animate(now) {
    requestAnimationFrame(animate);
    const dt = Math.min(0.05, (now - lastClock) / 1000);
    lastClock = now;
    if (state.timelinePlaying) {
      state.timelineTime = (state.timelineTime + dt * (state.slowMo ? 0.5 : 1)) % 15;
      document.getElementById('timeline-scrubber').value = state.timelineTime.toFixed(1);
      document.getElementById('timeline-sec').textContent = state.timelineTime.toFixed(1);

      if (state.activeStoryboardId) {
        const sb = STORYBOARDS.find(x => x.id === state.activeStoryboardId);
        if (sb) {
          const frameIdx = Math.min(4, Math.floor(state.timelineTime / 3));
          if (frameIdx !== state.activeFrameIdx) {
            state.activeFrameIdx = frameIdx;
            applyPreset(sb.frames[frameIdx].preset);
            renderStoryboards();
            if (state.autoPauseDecision && sb.frames[frameIdx].decisionPoint && state.decisionPausedAt !== frameIdx) {
              state.decisionPausedAt = frameIdx;
              state.timelinePlaying = false;
              showToast('توقف خودکار در نقطه تصمیم چراغ (فریم ۳)');
            }
          }
        }
      }
    }
    camera.position.lerp(targetCamPos, 0.08);
    camera.lookAt(targetLookAt);

    const activeSet = getActiveNodesSet();
    const preset = PRESETS_DATA.find(x => x.code === state.activePresetCode) || PRESETS_DATA[0];
    const t = now * 0.004;

    const rageOrder = ['N13', 'N12', 'N11', 'N09', 'N04', 'N02', 'N24'];
    const wavePhase = (state.timelineTime % 3) / 3;

    nodeMeshes.forEach(mesh => {
      const id = mesh.userData.nodeId;
      const isActive = activeSet.has(id);
      const isSelected = id === state.selectedNodeId;
      if (isActive) {
        let pulse = 1 + 0.25 * Math.sin(t * 1.8);
        if (preset.mode === 'ragePassage' && state.activeTab !== 'live') {
          const idx = rageOrder.indexOf(id);
          const dist = idx >= 0 ? Math.abs(wavePhase - idx / rageOrder.length) : 1;
          pulse = dist < 0.22 ? 1.55 : 1.05;
          mesh.material.color.setHex(0xfacc15); mesh.material.emissive.setHex(0xfacc15);
        } else if (preset.mode === 'griefRelief' && state.activeTab !== 'live') {
          mesh.material.color.setHex(0x60a5fa); mesh.material.emissive.setHex(0x3b82f6);
        } else {
          mesh.material.color.setHex(mesh.userData.baseColor); mesh.material.emissive.setHex(mesh.userData.baseColor);
        }
        mesh.scale.setScalar(isSelected ? pulse * 1.25 : pulse);
        mesh.material.opacity = 0.95;
        mesh.material.emissiveIntensity = 0.9;
        mesh.position.x = preset.mode === 'tremor' ? mesh.userData.basePos[0] + Math.sin(t * 18) * 0.008 : mesh.userData.basePos[0];
      } else {
        mesh.scale.setScalar(isSelected ? 1.15 : 0.7);
        mesh.material.opacity = isSelected ? 0.85 : 0.22;
        mesh.material.emissiveIntensity = isSelected ? 0.5 : 0.05;
        mesh.position.x = mesh.userData.basePos[0];
      }
    });

    somaArrowsGroup.visible = (preset.mode === 'somatization' && state.activeTab !== 'live');
    if (somaArrowsGroup.visible) {
      const s = 0.85 + 0.3 * Math.sin(t * 2.5);
      somaArrowsGroup.scale.setScalar(s);
    }

    if (emotionMix.mode === 'sequential' && state.timelinePlaying) {
      const tt = state.timelineTime;
      emotionMix.striated = Math.max(0, Math.min(1, tt < 4 ? tt / 3.0 : Math.max(0.2, 1 - (tt - 4) / 6)));
      emotionMix.sympathetic = Math.max(0, Math.min(1, tt > 3 && tt < 9 ? (tt - 3) / 3.0 : (tt >= 9 ? Math.max(0.1, 1 - (tt - 9) / 4) : 0)));
      emotionMix.visceral = Math.max(0, Math.min(1, tt > 6.5 && tt < 11.5 ? (tt - 6.5) / 2.5 : (tt >= 11.5 ? Math.max(0, 1 - (tt - 11.5) / 2.5) : 0)));
      emotionMix.primal = Math.max(0, Math.min(1, tt > 10.5 ? (tt - 10.5) / 3.0 : 0));
      syncMixerUI();
    }

    somaticUniforms.uTime.value = now * 0.001;
    somaticUniforms.uStriated.value += (emotionMix.striated - somaticUniforms.uStriated.value) * 0.12;
    somaticUniforms.uSympathetic.value += (emotionMix.sympathetic - somaticUniforms.uSympathetic.value) * 0.12;
    somaticUniforms.uVisceral.value += (emotionMix.visceral - somaticUniforms.uVisceral.value) * 0.12;
    somaticUniforms.uPrimal.value += (emotionMix.primal - somaticUniforms.uPrimal.value) * 0.12;

    const targetSlump = (preset.mode === 'helplessness' ? -0.06 : 0) - emotionMix.visceral * 0.08 + emotionMix.primal * 0.03;
    const springForce = (targetSlump - physicsState.slumpY) * 28.0;
    physicsState.slumpVel = (physicsState.slumpVel + springForce * dt) * 0.82;
    physicsState.slumpY += physicsState.slumpVel * dt;
    mannequinGroup.position.y = physicsState.slumpY;

    const tunnelEl = document.getElementById('tunnel-vision-overlay');
    if (tunnelEl) {
      const tunnelAlpha = (preset.mode === 'perceptual' || preset.mode === 'dissociation') ? 0.85 : Math.max(0, (emotionMix.visceral - 0.35) * 1.25);
      tunnelEl.style.opacity = Math.min(0.95, tunnelAlpha).toFixed(2);
    }

    const breathAmp = (preset.mode === 'sighing' ? 0.075 : 0.02) + emotionMix.primal * 0.04;
    const breathWave = Math.sin(t * 0.85);
    chestMesh.scale.set(1 + breathAmp * breathWave, 1 + breathAmp * 0.3 * breathWave, 1 + breathAmp * breathWave);
    diaphragmMesh.position.y = 0.42 - breathAmp * 0.4 * breathWave;

    const bpmScale = 1.0 + emotionMix.sympathetic * 1.4;
    const beatPhase = (t * bpmScale) % (Math.PI * 2);
    const lubDub = Math.exp(-Math.pow((beatPhase - 0.8) * 3.5, 2)) * 0.18 + Math.exp(-Math.pow((beatPhase - 1.5) * 4.5, 2)) * 0.11;
    heartMesh.scale.setScalar(1 + lubDub);

    const churn = 1 + emotionMix.visceral * 0.12 * Math.sin(t * 2.4);
    stomachMesh.scale.set(churn, 1 / Math.sqrt(churn), churn);
    intestineMesh.scale.set(1 + emotionMix.visceral * 0.08 * Math.cos(t * 2.0), 1, churn);

    const shrugY = 0.84 + emotionMix.striated * 0.06 - emotionMix.visceral * 0.04;
    shoulderPivotL.position.y = shrugY;
    shoulderPivotR.position.y = shrugY;
    spinePivot.rotation.x = emotionMix.visceral * 0.14 - emotionMix.primal * 0.05;
    neckPivot.rotation.x = emotionMix.visceral * 0.18;
    fogMat.opacity = ((preset.mode === 'perceptual' || preset.mode === 'dissociation') && state.activeTab !== 'live') ? 0.28 + 0.12 * Math.sin(t * 2) : 0;
    ghostMat.opacity = (preset.mode === 'dissociation' && state.activeTab !== 'live') ? 0.25 + 0.1 * Math.sin(t) : 0;
    renderer.render(scene, camera);
  }

  window.addEventListener('resize', () => {
    if (!container.clientWidth || !container.clientHeight) return;
    camera.aspect = container.clientWidth / container.clientHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(container.clientWidth, container.clientHeight);
  });

  lucide.createIcons();
  applyPreset('P01');
  renderSpectrums();
  renderStoryboards();
  renderLiveNodesGrid();
  renderLiveLogs();
  renderEvalChecklist();
  requestAnimationFrame(animate);
})();
