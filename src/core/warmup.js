import * as THREE from 'three';

// Слой, на котором прогревается скрытое содержимое сцены. Основная камера его не видит (её маска = слой 0),
// поэтому в кадре ничего не мигает: прогрев рисуется в невидимую цель 1x1.
const WARM_LAYER = 31;
const TEX_MAP_KEYS = ['map', 'emissiveMap', 'normalMap', 'roughnessMap', 'alphaMap', 'bumpMap', 'metalnessMap', 'aoMap'];

function collectNodeTextures(node, warmedTexSet, outList) {
  const mat = node.material;
  const mats = Array.isArray(mat) ? mat : (mat ? [mat] : []);
  for (let i = 0; i < mats.length; i++) {
    const m = mats[i];
    for (let k = 0; k < TEX_MAP_KEYS.length; k++) {
      const tex = m[TEX_MAP_KEYS[k]];
      if (tex && tex.isTexture && !warmedTexSet.has(tex)) {
        warmedTexSet.add(tex);
        outList.push(tex);
      }
    }
    if (m.uniforms) {
      for (const uKey of Object.keys(m.uniforms)) {
        const val = m.uniforms[uKey]?.value;
        if (val && val.isTexture && !warmedTexSet.has(val)) {
          warmedTexSet.add(val);
          outList.push(val);
        }
      }
    }
  }
}

export function waitForGpuIdle(renderer, maxWaitMs = 900) {
  return new Promise((resolve) => {
    try {
      const gl = renderer.getContext?.();
      const sync = gl?.fenceSync && gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      if (!sync) {
        window.setTimeout(resolve, 16);
        return;
      }
      gl.flush();
      const deadline = performance.now() + maxWaitMs;
      const poll = () => {
        try {
          const st = gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (st === gl.UNSIGNALED && performance.now() < deadline) {
            window.setTimeout(poll, 6);
            return;
          }
          gl.deleteSync(sync);
        } catch {
          // ignore context loss
        }
        resolve();
      };
      window.setTimeout(poll, 6);
    } catch {
      resolve();
    }
  });
}

/**
 * Предкомпиляция шейдеров всей сцены до первого кадра.
 * Вариант шейдерной программы зависит от того, куда идёт рендер: на экран (с тон-мэппингом и sRGB) или в буфер
 * EffectComposer (без них). Поэтому при forComposer = true собираются оба варианта: сначала экранный (нужен при
 * авто-переходе на прямой рендер), затем вариант под HalfFloat-цель, которым сцена рисуется на самом деле.
 * Всегда возвращает Promise и не бросает исключений синхронно.
 */
export function precompileSceneShaders({ renderer, scene, camera, forComposer = false }) {
  const compileNow = () => {
    if (typeof renderer.compileAsync === 'function') return renderer.compileAsync(scene, camera);
    renderer.compile(scene, camera);
    return Promise.resolve();
  };
  let rt = null;
  const disposeTarget = () => {
    if (rt) {
      rt.dispose();
      rt = null;
    }
  };
  try {
    const jobs = [compileNow()];
    if (forComposer) {
      rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
      const prevTarget = renderer.getRenderTarget();
      try {
        renderer.setRenderTarget(rt);
        jobs.push(compileNow());
      } finally {
        renderer.setRenderTarget(prevTarget);
      }
    }
    return Promise.all(jobs).then(disposeTarget, (err) => {
      disposeTarget();
      throw err;
    });
  } catch (err) {
    disposeTarget();
    return Promise.reject(err);
  }
}

export function prewarmStartupRoots({
  renderer,
  scene,
  camera,
  roots = [],
  extraTextures = [],
  forComposer = false,
  direct = true,
  warmedTexSet = new WeakSet(),
  timeoutMs = 4200,
}) {
  const validRoots = roots.filter(Boolean);
  if (!validRoots.length) return Promise.resolve();

  scene.traverse((o) => { if (o.isLight) o.layers.enable(WARM_LAYER); });

  if (renderer.initTexture) {
    const startupTextures = [];
    for (let i = 0; i < validRoots.length; i++) {
      validRoots[i].traverse((node) => collectNodeTextures(node, warmedTexSet, startupTextures));
    }
    for (let i = 0; i < extraTextures.length; i++) {
      const tex = extraTextures[i];
      if (tex && tex.isTexture && !warmedTexSet.has(tex)) {
        warmedTexSet.add(tex);
        startupTextures.push(tex);
      }
    }
    for (let i = 0; i < startupTextures.length; i++) {
      renderer.initTexture(startupTextures[i]);
    }
  }

  const withRootsExposed = (fn) => {
    const saved = [];
    const savedAncestors = [];
    const seen = new Set();
    const exposeSubtree = (node) => {
      if (!seen.has(node)) {
        seen.add(node);
        saved.push(node, node.visible, node.frustumCulled, node.layers.mask);
        node.visible = true;
        node.frustumCulled = false;
        node.layers.enable(WARM_LAYER);
      }
      for (let c = 0; c < node.children.length; c++) {
        exposeSubtree(node.children[c]);
      }
    };
    for (let r = 0; r < validRoots.length; r++) {
      const root = validRoots[r];
      for (let p = root.parent; p && p !== scene; p = p.parent) {
        if (!p.visible && !seen.has(p)) {
          seen.add(p);
          savedAncestors.push(p);
          p.visible = true;
        }
      }
      exposeSubtree(root);
    }
    const prevSceneMask = scene.layers.mask;
    const prevCamMask = camera.layers.mask;
    try {
      scene.layers.enable(WARM_LAYER);
      camera.layers.set(WARM_LAYER);
      return fn();
    } finally {
      scene.layers.mask = prevSceneMask;
      camera.layers.mask = prevCamMask;
      for (let i = 0; i < saved.length; i += 4) {
        const o = saved[i];
        o.visible = saved[i + 1];
        o.frustumCulled = saved[i + 2];
        o.layers.mask = saved[i + 3];
      }
      for (let i = 0; i < savedAncestors.length; i++) {
        savedAncestors[i].visible = false;
      }
    }
  };

  let rt = null;
  const disposeRt = () => {
    if (rt) {
      rt.dispose();
      rt = null;
    }
  };

  const compileJobs = [];
  try {
    withRootsExposed(() => {
      const prevTarget = renderer.getRenderTarget();
      try {
        renderer.setRenderTarget(null);
        if (typeof renderer.compileAsync === 'function') {
          compileJobs.push(renderer.compileAsync(scene, camera));
        } else {
          renderer.compile(scene, camera);
        }
        if (forComposer) {
          rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
          renderer.setRenderTarget(rt);
          if (typeof renderer.compileAsync === 'function') {
            compileJobs.push(renderer.compileAsync(scene, camera));
          } else {
            renderer.compile(scene, camera);
          }
        }
      } finally {
        renderer.setRenderTarget(prevTarget);
      }
    });
  } catch (err) {
    disposeRt();
    console.warn('SECUDEX startup shader compile warning:', err);
    return Promise.resolve();
  }

  const bindOnePixel = () => {
    const prevViewport = new THREE.Vector4();
    const prevScissor = new THREE.Vector4();
    withRootsExposed(() => {
      const prevTarget = renderer.getRenderTarget();
      const prevScissorTest = renderer.getScissorTest();
      const prevAutoClear = renderer.autoClear;
      renderer.getViewport(prevViewport);
      renderer.getScissor(prevScissor);
      try {
        if (direct && !forComposer) {
          renderer.setRenderTarget(null);
          renderer.setViewport(0, 0, 1, 1);
          renderer.setScissor(0, 0, 1, 1);
          renderer.setScissorTest(true);
          renderer.autoClear = false;
        } else {
          if (!rt) rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
          renderer.setRenderTarget(rt);
        }
        renderer.render(scene, camera);
      } finally {
        renderer.autoClear = prevAutoClear;
        renderer.setScissorTest(prevScissorTest);
        renderer.setScissor(prevScissor);
        renderer.setViewport(prevViewport);
        renderer.setRenderTarget(prevTarget);
      }
    });
    disposeRt();
  };

  const compileDone = Promise.all(compileJobs).then(
    () => { bindOnePixel(); },
    (err) => {
      console.warn('SECUDEX startup async compile fallback:', err);
      disposeRt();
    }
  );

  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      resolve();
    };
    const timer = window.setTimeout(() => {
      disposeRt();
      finish();
    }, timeoutMs);
    compileDone.then(() => {
      window.clearTimeout(timer);
      finish();
    });
  });
}

function collectNestedHiddenSubgroups(group, out, skipSet) {
  for (const sub of group.children) {
    if (skipSet && skipSet.has(sub)) continue;
    if (!sub.visible && sub.children && sub.children.length > 0) {
      out.push(sub);
    }
    if (sub.children && sub.children.length > 0) {
      collectNestedHiddenSubgroups(sub, out, skipSet);
    }
  }
}

function collectHiddenStageGroups(obj, out, skipSet) {
  for (const child of obj.children) {
    if (skipSet && skipSet.has(child)) continue;
    if (!child.visible) {
      out.push(child);
      collectNestedHiddenSubgroups(child, out, skipSet);
    } else {
      collectHiddenStageGroups(child, out, skipSet);
    }
  }
}

/**
 * Пошаговый прогрев: за один вызов step() прогревается ровно одна скрытая группа сцены (или 1 текстура / доп. задача).
 * Даже при прямом рендере на экран область вывода сжимается до 1x1 пикселя (viewport + scissor),
 * чтобы скомпилировать экранный шейдер и загрузить буферы без полноэкранной нагрузки на слабую видеокарту.
 */
export function createSceneWarmup({
  renderer,
  scene,
  camera,
  extraTasks = [],
  skipRoots = null,
  warmedTexSet: sharedTexSet = null,
  onLog = null,
  direct = () => false,
}) {
  let rt = null;
  let tasks = null;
  let index = 0;
  let startedAt = 0;
  let asyncPending = false;
  const _prevViewport = new THREE.Vector4();
  const _prevScissor = new THREE.Vector4();
  const warmedTexSet = sharedTexSet || new WeakSet();
  const skipSet = skipRoots ? new Set(skipRoots.filter(Boolean)) : null;

  function warmSubtreeTextures(node) {
    if (!renderer.initTexture) return;
    const pending = [];
    collectNodeTextures(node, warmedTexSet, pending);
    for (let i = 0; i < pending.length; i++) {
      renderer.initTexture(pending[i]);
    }
  }

  function traverseWarmSubtree(node, root, saved) {
    if (skipSet && node !== root && skipSet.has(node)) return;
    if (node !== root && !node.visible) return;
    saved.push(node, node.visible, node.frustumCulled, node.layers.mask);
    node.visible = true;
    node.frustumCulled = false;
    node.layers.enable(WARM_LAYER);
    warmSubtreeTextures(node);
    for (const child of node.children) {
      traverseWarmSubtree(child, root, saved);
    }
  }

  function renderOnePixel(root) {
    let anyHidden = !root.visible;
    for (let p = root.parent; p && p !== scene; p = p.parent) {
      if (!p.visible) anyHidden = true;
    }
    if (!anyHidden) return;

    const savedAncestors = [];
    for (let p = root.parent; p && p !== scene; p = p.parent) {
      if (!p.visible) {
        savedAncestors.push(p);
        p.visible = true;
      }
    }
    const saved = [];
    traverseWarmSubtree(root, root, saved);

    const prevTarget = renderer.getRenderTarget();
    const prevMask = camera.layers.mask;
    const prevSceneMask = scene.layers.mask;
    const isDirect = direct();
    let prevScissorTest = false;
    let prevAutoClear = true;
    if (isDirect) {
      renderer.getViewport(_prevViewport);
      renderer.getScissor(_prevScissor);
      prevScissorTest = renderer.getScissorTest();
      prevAutoClear = renderer.autoClear;
    }
    try {
      scene.layers.enable(WARM_LAYER);
      camera.layers.set(WARM_LAYER);
      if (isDirect) {
        renderer.setRenderTarget(null);
        renderer.setViewport(0, 0, 1, 1);
        renderer.setScissor(0, 0, 1, 1);
        renderer.setScissorTest(true);
        renderer.autoClear = false;
      } else {
        if (!rt) rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
        renderer.setRenderTarget(rt);
      }
      renderer.render(scene, camera);
    } finally {
      scene.layers.mask = prevSceneMask;
      camera.layers.mask = prevMask;
      if (isDirect) {
        renderer.autoClear = prevAutoClear;
        renderer.setScissorTest(prevScissorTest);
        renderer.setScissor(_prevScissor);
        renderer.setViewport(_prevViewport);
      }
      renderer.setRenderTarget(prevTarget);
      for (let i = 0; i < saved.length; i += 4) {
        const o = saved[i];
        o.visible = saved[i + 1];
        o.frustumCulled = saved[i + 2];
        o.layers.mask = saved[i + 3];
      }
      for (let i = 0; i < savedAncestors.length; i++) {
        savedAncestors[i].visible = false;
      }
    }
  }

  function warmRoot(root) {
    let anyHidden = !root.visible;
    for (let p = root.parent; p && p !== scene; p = p.parent) {
      if (!p.visible) anyHidden = true;
    }
    if (!anyHidden) return null;

    if (typeof renderer.compileAsync === 'function') {
      const savedAncestors = [];
      for (let p = root.parent; p && p !== scene; p = p.parent) {
        if (!p.visible) {
          savedAncestors.push(p);
          p.visible = true;
        }
      }
      const saved = [];
      traverseWarmSubtree(root, root, saved);
      const prevTarget = renderer.getRenderTarget();
      const prevMask = camera.layers.mask;
      const prevSceneMask = scene.layers.mask;
      const isDirect = direct();
      let compilePromise;
      try {
        scene.layers.enable(WARM_LAYER);
        camera.layers.set(WARM_LAYER);
        if (isDirect) {
          renderer.setRenderTarget(null);
        } else {
          if (!rt) rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
          renderer.setRenderTarget(rt);
        }
        compilePromise = renderer.compileAsync(root, camera, scene);
      } finally {
        scene.layers.mask = prevSceneMask;
        camera.layers.mask = prevMask;
        renderer.setRenderTarget(prevTarget);
        for (let i = 0; i < saved.length; i += 4) {
          const o = saved[i];
          o.visible = saved[i + 1];
          o.frustumCulled = saved[i + 2];
          o.layers.mask = saved[i + 3];
        }
        for (let i = 0; i < savedAncestors.length; i++) {
          savedAncestors[i].visible = false;
        }
      }
      // Когда шейдер уже скомпилирован в фоне драйвером D3D11, быстрый 1x1 проход привязывает VAO/VBO без фриза
      return compilePromise.then(() => {
        renderOnePixel(root);
      });
    }

    renderOnePixel(root);
    return null;
  }

  function buildTasks() {
    // Сначала по одной за кадр догружаем текстуры скрытых групп (чтобы компиляция не совмещалась с пакетным upload),
    // затем компилируем скрытые шейдерные группы стадий (contract_drop → scan → transfer → beam), и в конце extraTasks.
    scene.traverse((o) => { if (o.isLight) o.layers.enable(WARM_LAYER); });
    const roots = [];
    collectHiddenStageGroups(scene, roots, skipSet);

    const list = [];
    if (renderer.initTexture) {
      const deferredTextures = [];
      for (let i = 0; i < roots.length; i++) {
        roots[i].traverse((node) => {
          if (skipSet && skipSet.has(node)) return;
          collectNodeTextures(node, warmedTexSet, deferredTextures);
        });
      }
      for (let i = 0; i < deferredTextures.length; i++) {
        const tex = deferredTextures[i];
        list.push({ label: `tex-stage-${i + 1}`, run: () => renderer.initTexture(tex) });
      }
    }
    for (let i = 0; i < roots.length; i++) {
      const r = roots[i];
      list.push({ label: r.name || r.type, run: () => warmRoot(r) });
    }
    extraTasks.forEach((t) => list.push({ label: t.label, run: t.run }));
    return list;
  }

  function disposeTarget() {
    if (rt) {
      rt.dispose();
      rt = null;
    }
  }

  return {
    get done() { return tasks !== null && index >= tasks.length && !asyncPending; },
    get total() { return tasks ? tasks.length : 0; },
    get progress() { return tasks && tasks.length ? index / tasks.length : 0; },
    /** Прогревает одну задачу (ждёт завершения фоновой компиляции предыдущей, чтобы не перегружать драйвер). */
    step() {
      if (asyncPending) return false;
      if (!tasks) {
        tasks = buildTasks();
        startedAt = performance.now();
        onLog?.(`warmup start: ${tasks.length} tasks`);
      }
      if (index >= tasks.length) return false;
      const curIdx = ++index;
      const task = tasks[curIdx - 1];
      const t0 = performance.now();
      let maybePromise = null;
      try {
        maybePromise = task.run();
      } catch (err) {
        console.warn('SECUDEX warmup task skipped:', task.label, err);
      }
      if (maybePromise && typeof maybePromise.then === 'function') {
        asyncPending = true;
        maybePromise.then(
          () => {
            asyncPending = false;
            onLog?.(`warmup ${curIdx}/${tasks.length} «${task.label}» ${(performance.now() - t0).toFixed(1)}ms (async)`);
            if (index >= tasks.length) {
              disposeTarget();
              onLog?.(`warmup done in ${(performance.now() - startedAt).toFixed(0)}ms`);
            }
          },
          (err) => {
            asyncPending = false;
            console.warn('SECUDEX async warmup skipped:', task.label, err);
            if (index >= tasks.length) disposeTarget();
          }
        );
        return true;
      }
      onLog?.(`warmup ${curIdx}/${tasks.length} «${task.label}» ${(performance.now() - t0).toFixed(1)}ms`);
      if (index >= tasks.length) {
        disposeTarget();
        onLog?.(`warmup done in ${(performance.now() - startedAt).toFixed(0)}ms`);
      }
      return true;
    },
  };
}
