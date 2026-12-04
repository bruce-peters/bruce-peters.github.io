import * as THREE from "three";
import { createGLTFLoader } from "./gltf.js";
import {
  PROJECTS,
  SCREENSHOT_PANES,
} from "../data/projects.js";
import {
  wordPillTexture,
  phonemeCardTexture,
  projectCardTexture,
  updateProjectCardWithImage,
  makeFloatingCard,
} from "./textures.js";

// Load an HTMLImageElement, optionally registering it with a THREE.LoadingManager
// so the boot/loading screen can wait for it. Resolves the manager item on both
// success and failure so a missing image never traps the loading screen.
function loadImage(src, onload, manager) {
  const img = new Image();
  if (manager) manager.itemStart(src);
  img.onload = () => {
    onload(img);
    if (manager) manager.itemEnd(src);
  };
  img.onerror = () => {
    if (manager) {
      manager.itemError(src);
      manager.itemEnd(src);
    }
  };
  img.src = src;
  return img;
}

export function makeStars() {
  const geo = new THREE.BufferGeometry();
  const count = 1400;
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const r = 60 + Math.random() * 60;
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(2 * Math.random() - 1);
    positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    positions[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta) * 0.4;
    positions[i * 3 + 2] = r * Math.cos(phi);
    const c = 0.4 + Math.random() * 0.6;
    colors[i * 3] = c;
    colors[i * 3 + 1] = c * 0.95;
    colors[i * 3 + 2] = c * 0.85;
  }
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  const mat = new THREE.PointsMaterial({
    size: 0.18,
    sizeAttenuation: true,
    vertexColors: true,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
  });
  return new THREE.Points(geo, mat);
}


// The Word Wiz demo (the sound collider) lives in its own module.
export { buildReader } from "./readerCollider.js";

export function buildProjectCard(p, opts = {}, manager) {
  const slim = opts.slim ?? true;

  // In slim mode the card is just the project's screenshot. A project with no
  // image would render as an empty frame — skip it; the scene's other visuals
  // (robot, fields, Word Wiz demo, screenshot panes) carry that node instead.
  if (slim && !p.image) return null;

  const g = new THREE.Group();
  g.position.set(...(opts.pos ?? p.pos));

  const t = projectCardTexture(p, slim);
  const card = makeFloatingCard(t, 2.6);
  card.userData.basePos = new THREE.Vector3(0, 0, 0);
  card.userData.phase = Math.random() * Math.PI * 2;
  g.add(card);

  // A project with a `video` plays it in the card's panel: the poster (`image`)
  // is painted first, then frames are redrawn into the card canvas while the
  // clip plays. setPlaying() starts and stops it so only the card in view
  // decodes video.
  let video = null;
  if (p.video) {
    video = document.createElement("video");
    Object.assign(video, { muted: true, loop: true, playsInline: true, preload: "auto" });
    video.src = p.video;
    video.addEventListener("loadeddata", () => updateProjectCardWithImage(t, p, video));
  }
  let lastFrame = -1;
  g.userData.setPlaying = (on) => {
    if (!video) return;
    if (on && video.paused) video.play().catch(() => {});
    else if (!on && !video.paused) video.pause();
  };

  // If the project carries an image, load it async and paint it into the card panel
  if (p.image) {
    if (p.image2) {
      let img1 = null, img2 = null;
      const tryUpdate = () => { if (img1 && img2) updateProjectCardWithImage(t, p, img1, img2); };
      loadImage(p.image,  (img) => { img1 = img; tryUpdate(); }, manager);
      loadImage(p.image2, (img) => { img2 = img; tryUpdate(); }, manager);
    } else {
      loadImage(p.image, (img) => updateProjectCardWithImage(t, p, img), manager);
    }
  }

  // Archive cards sit on a museum-style pedestal. Group is lifted to y=2.5,
  // so card bottom is at local y=-1.3 (world y=1.2) and ground is local y=-2.5.
  if (p.isArchive) {
    const pedMat = new THREE.MeshStandardMaterial({
      color: 0x1a1814,
      roughness: 0.7,
      metalness: 0.15,
    });
    const capMat = new THREE.MeshStandardMaterial({
      color: 0x2a2620,
      roughness: 0.55,
      metalness: 0.25,
    });

    const base = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.14, 1.6), pedMat);
    base.position.y = -2.43;
    base.castShadow = true;
    base.receiveShadow = true;
    g.add(base);

    const column = new THREE.Mesh(
      new THREE.BoxGeometry(0.95, 1.0, 0.95),
      pedMat
    );
    column.position.y = -1.85;
    column.castShadow = true;
    column.receiveShadow = true;
    g.add(column);

    const cap = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.08, 1.25), capMat);
    cap.position.y = -1.31;
    cap.castShadow = true;
    cap.receiveShadow = true;
    g.add(cap);

    const accent = new THREE.Mesh(
      new THREE.PlaneGeometry(1.2, 1.2),
      new THREE.MeshBasicMaterial({
        color: 0x000000,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
      })
    );
    accent.rotation.x = -Math.PI / 2;
    accent.position.y = -2.359;
    g.add(accent);
  }

  // Use fixed rotY if supplied (for arena-side cards), else random wobble
  g.rotation.y = opts.rotY ?? (Math.random() - 0.5) * 0.4;
  g.rotation.x = opts.rotX ?? (Math.random() - 0.5) * 0.1;
  g.userData.baseRot = g.rotation.clone();

  const hit = new THREE.Mesh(
    new THREE.BoxGeometry(2.6 * t.aspect + 0.4, 2.6 + 0.4, 0.4),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  hit.userData.projectId = p.id;
  hit.userData.isProjectHit = true;
  g.add(hit);

  g.userData.project = p;
  g.userData.update = (time) => {
    card.position.y = Math.sin(time * 0.6 + card.userData.phase) * 0.12;
    card.position.x = Math.sin(time * 0.4 + card.userData.phase * 1.2) * 0.06;
    g.rotation.y =
      g.userData.baseRot.y + Math.sin(time * 0.3 + card.userData.phase) * 0.06;
    // Redraw at most 30 times a second, and only when a new frame is up.
    if (video && !video.paused && video.readyState >= 2 && time - lastFrame > 1 / 30) {
      lastFrame = time;
      updateProjectCardWithImage(t, p, video);
    }
  };
  return g;
}

// Archive corridor — a floor-disc gate plus a git commit graph (one node per
// archive work) running down −Z. The actual project content is the DOM cards
// rendered over the scene; the graph is the on-theme backdrop, and the node for
// the project the camera is parked on lights up (see update(t, activeId)).
export function buildArchive() {
  const ARCHIVE = PROJECTS.find((p) => p.id === "archive");
  const g = new THREE.Group();
  g.position.set(...ARCHIVE.pos);

  // ── Git commit graph running down the corridor ──────────────────────────
  // Each archive work is a commit node; consecutive commits are joined by an
  // edge, and a lane change (trunk ↔ branch) renders as a branch/merge. Node
  // positions come from projects.js (world space) and are converted to local.
  const ACCENT = 0x57d36a;
  const works = PROJECTS.filter((p) => p.isArchive);

  // deterministic 7-char "sha" from a string (FNV-1a)
  const shaOf = (s) => {
    let h = 0x811c9dc5;
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    return (h >>> 0).toString(16).padStart(8, "0").slice(0, 7);
  };

  // thin emissive tube between two local-space points
  const edgeBetween = (a, b) => {
    const dir = new THREE.Vector3().subVectors(b, a);
    const len = dir.length();
    const mat = new THREE.MeshStandardMaterial({
      color: 0x0a1a0f,
      emissive: ACCENT,
      emissiveIntensity: 0.4,
      roughness: 0.5,
      metalness: 0.0,
    });
    const mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.035, 0.035, len, 8),
      mat
    );
    mesh.position.copy(a).add(b).multiplyScalar(0.5);
    mesh.quaternion.setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      dir.normalize()
    );
    return { mesh, mat };
  };

  // small "sha   year" label plane facing the camera (+Z)
  const labelFor = (sha, year) => {
    const c = document.createElement("canvas");
    c.width = 256;
    c.height = 64;
    const x = c.getContext("2d");
    x.font = "500 26px 'JetBrains Mono', monospace";
    x.textBaseline = "middle";
    x.fillStyle = "#57d36a";
    x.fillText(sha, 8, 34);
    const shaW = x.measureText(sha).width;
    x.fillStyle = "#7c776d";
    x.fillText(`    ${year}`, 8 + shaW, 34);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(2.0, 0.5),
      new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        opacity: 0.35,
        depthWrite: false,
      })
    );
    return mesh;
  };

  const localOf = (p) =>
    new THREE.Vector3(
      p.pos[0] - ARCHIVE.pos[0],
      p.pos[1] - ARCHIVE.pos[1],
      p.pos[2] - ARCHIVE.pos[2]
    );

  const nodeMeshes = [];
  const edges = [];

  // edges first so nodes render on top
  for (let i = 1; i < works.length; i++) {
    const e = edgeBetween(localOf(works[i - 1]), localOf(works[i]));
    e.a = i - 1;
    e.b = i;
    g.add(e.mesh);
    edges.push(e);
  }

  works.forEach((p, i) => {
    const pos = localOf(p);
    const mat = new THREE.MeshStandardMaterial({
      color: 0x0c1f12,
      emissive: ACCENT,
      emissiveIntensity: 0.55,
      roughness: 0.35,
      metalness: 0.2,
    });
    const node = new THREE.Mesh(new THREE.SphereGeometry(0.17, 20, 20), mat);
    node.position.copy(pos);
    g.add(node);

    const label = labelFor(shaOf(p.title), p.year);
    // offset the label toward the branch side so it never sits under a node
    label.position.set(pos.x + (p.archiveLane === 1 ? 1.5 : -1.5), pos.y + 0.05, pos.z);
    g.add(label);

    nodeMeshes.push({ id: p.id, mesh: node, mat, label });
  });

  g.userData = {
    project: ARCHIVE,
    // activeId is the id of the project the camera is currently parked on.
    update: (t, activeId) => {
      nodeMeshes.forEach((n, idx) => {
        const active = n.id === activeId;
        const tgtEmis = active ? 2.6 : 0.5 + 0.12 * Math.sin(t * 1.4 + idx);
        n.mat.emissiveIntensity += (tgtEmis - n.mat.emissiveIntensity) * 0.12;
        const tgtScale = active ? 1.8 : 1.0;
        const s = n.mesh.scale.x + (tgtScale - n.mesh.scale.x) * 0.12;
        n.mesh.scale.setScalar(s);
        const tgtOp = active ? 1.0 : 0.32;
        n.label.material.opacity += (tgtOp - n.label.material.opacity) * 0.12;
      });
      edges.forEach((e) => {
        const lit =
          nodeMeshes[e.a].id === activeId || nodeMeshes[e.b].id === activeId;
        const tgt = lit ? 1.5 : 0.35;
        e.mat.emissiveIntensity += (tgt - e.mat.emissiveIntensity) * 0.12;
      });
    },
  };
  return g;
}

const AMBIENT_WORDS = [
  ["code", "green"],
  ["design", "lime"],
  ["craft", "green"],
  ["make", "pink"],
  ["shoot", "green"],
  ["aim", "lime"],
  ["build", "green"],
  ["ship", "coral"],
  ["learn", "green"],
  ["read", "lime"],
  ["cat", "green"],
  ["sat", "pink"],
  ["mat", "lime"],
  ["the", "green"],
  ["fly", "green"],
  ["dark", "pink"],
  ["paint", "coral"],
  ["/k/", "white"],
  ["/æ/", "white"],
  ["/t/", "white"],
  ["robot", "green"],
  ["field", "lime"],
  ["orbit", "green"],
  ["null", "pink"],
  ["hello", "green"],
  ["scope", "lime"],
  ["hooks", "green"],
  ["render", "coral"],
];

export function buildAmbient() {
  const g = new THREE.Group();
  AMBIENT_WORDS.forEach(([word, variant]) => {
    const t = wordPillTexture(word, variant);
    const card = makeFloatingCard(t, 0.45, { opacity: 0.55 });
    const r = 16 + Math.random() * 18;
    const theta = Math.random() * Math.PI * 2;
    const yBias = (Math.random() - 0.5) * 14;
    card.position.set(Math.cos(theta) * r, yBias, Math.sin(theta) * r * 0.85);
    card.rotation.y = -theta + Math.PI / 2 + (Math.random() - 0.5) * 0.6;
    card.rotation.x = (Math.random() - 0.5) * 0.3;
    card.rotation.z = (Math.random() - 0.5) * 0.2;
    card.userData.basePos = card.position.clone();
    card.userData.baseRot = card.rotation.clone();
    card.userData.phase = Math.random() * Math.PI * 2;
    card.userData.speed = 0.3 + Math.random() * 0.5;
    g.add(card);
  });
  g.userData = {
    update: (t) => {
      g.children.forEach((c) => {
        const p = c.userData.phase;
        const s = c.userData.speed;
        c.position.y = c.userData.basePos.y + Math.sin(t * s + p) * 0.6;
        c.position.x = c.userData.basePos.x + Math.cos(t * s * 0.7 + p) * 0.4;
        c.rotation.z = c.userData.baseRot.z + Math.sin(t * s * 0.5 + p) * 0.05;
      });
    },
  };
  return g;
}

// ---------------------------------------------------------------------------
// ABOUT section builder
// ---------------------------------------------------------------------------

// Local rounded-rect helper (mirrors the one in textures.js)
function _rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// Rounded-rect path with square top corners and rounded bottom — for clipping a
// photo into the bottom of a card so it follows the body's bottom radius.
function _rrBottom(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + w, y);
  ctx.lineTo(x + w, y + h - r);
  ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
  ctx.lineTo(x + r, y + h);
  ctx.arcTo(x, y + h, x, y + h - r, r);
  ctx.closePath();
}

function _aboutTex(canvas) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 8;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Terminal-framed portrait — the same phosphor treatment as the DOM identity
// band (grayscale + scanlines + green glow), rendered to a canvas so it floats
// as the centerpiece of the About cluster. The image loads async; the frame
// draws immediately and the texture refreshes once the photo arrives.
function aboutPortraitTexture(src, manager) {
  const cw = 560,
    titleBar = 78;
  const photoH = Math.round(cw * 1.25); // 4:5 portrait
  const ch = titleBar + photoH;
  const canvas = document.createElement("canvas");
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext("2d");

  const draw = (img) => {
    ctx.clearRect(0, 0, cw, ch);

    // Card body
    ctx.fillStyle = "#161619";
    _rr(ctx, 4, 4, cw - 8, ch - 8, 26);
    ctx.fill();

    // Photo region — clipped to the body's bottom radius
    const px = 8,
      py = titleBar,
      pw = cw - 16,
      ph = photoH - 12;
    ctx.save();
    _rrBottom(ctx, px, py, pw, ph, 22);
    ctx.clip();

    // Render mode for the portrait. Flip to true for the green-ASCII printout;
    // false shows the plain phosphor-graded photo (both kept for comparison).
    const ASCII = false;

    // Terminal backdrop behind the ASCII printout
    ctx.fillStyle = "#0c0c0e";
    ctx.fillRect(px, py, pw, ph);

    if (img && !ASCII) {
      // Plain photo — cropped to the top 70%, natural color (no phosphor grade).
      const sw = img.width;
      const sh = img.height * 0.7; // drop the bottom 30%
      const dispR = pw / ph;
      const sr = sw / sh;
      let dw, dh;
      if (sr > dispR) {
        dh = ph;
        dw = ph * sr;
      } else {
        dw = pw;
        dh = pw / sr;
      }
      ctx.drawImage(
        img,
        0,
        0,
        sw,
        sh,
        px + (pw - dw) / 2,
        py + (ph - dh) / 2,
        dw,
        dh
      );
    } else if (img) {
      // Crop the bottom 30% of the source, then render the remaining top
      // portion as green phosphor ASCII — a terminal printout of the face.
      const cols = 110;
      const cellW = pw / cols;
      const cellH = cellW * 1.8; // mono line a touch taller than wide
      const rows = Math.floor(ph / cellH);

      const sw = img.width;
      const sh = img.height * 0.7; // drop the bottom 30%

      // cover-fit the cropped region into the photo box, then convert into the
      // sample grid. Each cell renders at cellW×cellH (non-square), so the fit
      // is computed in display units and divided by the cell size per axis —
      // otherwise the anisotropic cell aspect warps the face vertically.
      const sample = document.createElement("canvas");
      sample.width = cols;
      sample.height = rows;
      const sctx = sample.getContext("2d");
      const dispR = pw / ph;
      const sr = sw / sh;
      let dwD, dhD;
      if (sr > dispR) {
        dhD = ph;
        dwD = ph * sr;
      } else {
        dwD = pw;
        dhD = pw / sr;
      }
      sctx.drawImage(
        img,
        0,
        0,
        sw,
        sh,
        (pw - dwD) / 2 / cellW,
        (ph - dhD) / 2 / cellH,
        dwD / cellW,
        dhD / cellH
      );
      const data = sctx.getImageData(0, 0, cols, rows).data;

      // dark → light glyph ramp; brighter pixels print denser characters
      const ramp = " .,:;irsXA253hMHGS#9B&@";
      ctx.font = `${cellH}px 'JetBrains Mono', monospace`;
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const i = (r * cols + c) * 4;
          const lum =
            (0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]) / 255;
          const gi = Math.min(ramp.length - 1, Math.floor(lum * ramp.length));
          const glyph = ramp[gi];
          if (glyph === " ") continue;
          ctx.fillStyle = `rgba(87,211,106,${(0.3 + lum * 0.7).toFixed(3)})`;
          ctx.fillText(glyph, px + c * cellW, py + r * cellH);
        }
      }
    }

    // Green phosphor glow rising from the bottom (ASCII mode only — keep the
    // plain photo in natural color)
    if (ASCII) {
      const grad = ctx.createLinearGradient(0, py + ph, 0, py + ph * 0.4);
      grad.addColorStop(0, "rgba(87,211,106,0.28)");
      grad.addColorStop(1, "rgba(87,211,106,0)");
      ctx.fillStyle = grad;
      ctx.fillRect(px, py, pw, ph);
    }
    ctx.restore();

    // Title bar — chrome + traffic lights + path label
    ctx.fillStyle = "#1d1d21";
    _rr(ctx, 4, 4, cw - 8, titleBar, 26);
    ctx.fill();
    ctx.fillRect(4, titleBar - 26, cw - 8, 26); // square off the bar's bottom
    ctx.strokeStyle = "#26262b";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(8, titleBar);
    ctx.lineTo(cw - 8, titleBar);
    ctx.stroke();

    const dots = ["#e63b6d", "#c7ee5e", "#57d36a"];
    dots.forEach((col, i) => {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(40 + i * 30, 41, 9, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.fillStyle = "#6f6b62";
    ctx.font = `500 24px 'JetBrains Mono', monospace`;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText("~/bruce/portrait.png", 150, 42);

    // Outer border
    ctx.strokeStyle = "#26262b";
    ctx.lineWidth = 2;
    _rr(ctx, 4, 4, cw - 8, ch - 8, 26);
    ctx.stroke();
  };

  draw(null);
  const tex = _aboutTex(canvas);

  if (src) {
    loadImage(src, (img) => {
      draw(img);
      tex.needsUpdate = true;
    }, manager);
  }

  return { tex, aspect: cw / ch };
}

export function buildAbout(manager) {
  const ABOUT = PROJECTS.find((p) => p.id === "about");
  const g = new THREE.Group();
  g.position.set(...ABOUT.pos);

  // The DOM About card owns the prose, skills, and wins. The 3D layer stays
  // sparse on purpose: just the portrait, on the open side so the card never
  // covers it.

  // Deterministic RNG so the layout is stable between reloads.
  const _rng = (() => {
    let s = 42;
    return () => {
      s = (s * 16807) % 2147483647;
      return (s - 1) / 2147483646;
    };
  })();

  // Card-plane basis: panels face the camera by sharing this Y rotation. dx runs
  // along the card's right axis, fwdOffset along its forward (toward-camera) axis.
  const cardRotY = 0.42;
  const fwd = new THREE.Vector3(Math.sin(cardRotY), 0, Math.cos(cardRotY));
  const rgt = new THREE.Vector3(Math.cos(cardRotY), 0, -Math.sin(cardRotY));

  // place(mesh, dx, dy, fwdOffset, jitter) — position in the card plane + register bob.
  const place = (mesh, dx, dy, fwdOffset, jitter = 0.2) => {
    mesh.position.set(
      rgt.x * dx + fwd.x * fwdOffset,
      dy,
      rgt.z * dx + fwd.z * fwdOffset
    );
    mesh.rotation.y = cardRotY + (_rng() - 0.5) * jitter;
    mesh.userData.basePos = mesh.position.clone();
    mesh.userData.phase = _rng() * Math.PI * 2;
    mesh.userData.speed = 0.22 + _rng() * 0.32;
    g.add(mesh);
    return mesh;
  };

  // ── Portrait — the human centerpiece. Terminal-framed + phosphor-graded to
  //    match the DOM identity band. Brought slightly forward so it reads as
  //    the focal point.
  if (ABOUT.photo) {
    const portrait = makeFloatingCard(aboutPortraitTexture(ABOUT.photo, manager), 2.8, {
      opacity: 1,
    });
    // Centered in the open space left of the DOM card, level with it.
    place(portrait, 0.4, 0.8, 1.0, 0.06);
  }

  g.userData = {
    project: ABOUT,
    update: (time) => {
      g.children.forEach((c) => {
        if (!c.userData.basePos) return;
        const p = c.userData.phase ?? 0;
        const s = c.userData.speed ?? 0.45;
        c.position.y = c.userData.basePos.y + Math.sin(time * s + p) * 0.1;
        c.position.x =
          c.userData.basePos.x + Math.cos(time * s * 0.7 + p) * 0.06;
      });
    },
  };
  return g;
}

// ---------------------------------------------------------------------------
// FIELD MODEL — real 2026 FRC field GLB from AdvantageScope
// Loaded async; silently skips if missing.
// Config from Field3d_2026FRCFieldV1.zip:
//   widthInches: 651.22 (~16.54m long axis), heightInches: 317.677 (~8.07m wide)
// The GLB is already Y-up (GLTF standard), so we do NOT apply the AdvantageScope
// config rotations (those are for AS's internal Z-up field coordinate system).
// Raw bbox confirmed: X=22.56 (long), Z=9.14 (wide), Y=3.09 (structures) → flat.
// ---------------------------------------------------------------------------
export function loadFieldModel(scene, basePos = [0, 0, 0], manager) {
  // Wrap the field in a group whose position is the tunable offset. The model
  // is auto-centered relative to the group, so moving the group moves the field.
  const group = new THREE.Group();
  group.position.set(basePos[0], basePos[1], basePos[2]);
  scene.add(group);

  const loader = createGLTFLoader(manager);
  loader.load(
    "/models/field.glb",
    (gltf) => {
      const model = gltf.scene;

      // No rotation needed — GLB is already Y-up with long axis along X.
      // Scale = 1.0 (raw GLB units). Field is 22.56 × 9.14 scene units,
      // ~2× the original 0.45 scale. SCENE_PER_METER = 22.56/16.54 ≈ 1.365.
      const s = 1.0;
      model.scale.setScalar(s);

      // Center on XZ, put floor at y=0 (relative to the group).
      // precise=true: the optimized GLB is a few merged meshes, each in one
      // CAD part's rotated frame, so the fast per-mesh box is metres too big.
      model.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(model, true);
      const center = box.getCenter(new THREE.Vector3());
      model.position.set(-center.x, -box.min.y + 0.01, -center.z);

      // Staged fuel is stripped at build time (scripts/optimize-models.mjs).
      // Structures cast shadows too, so the hub and towers sit on the carpet.
      model.traverse((child) => {
        if (child.isMesh) {
          child.receiveShadow = true;
          child.castShadow = true;
        }
      });

      group.add(model);
    },
    undefined,
    () => { /* silently skip if missing */ }
  );

  return group;
}

// ---------------------------------------------------------------------------
// 2025 REEFSCAPE FIELD MODEL — Field3d_2025FRCFieldWeldedV2 from AdvantageScope
// GLB is Z-up so we apply the config rotations: x:90° then z:180°.
// Dimensions: 690.875" × 317" (17.55m × 8.05m).
// ---------------------------------------------------------------------------
export function loadField2025Model(scene, basePos = [0, 0, 0], manager) {
  const group = new THREE.Group();
  group.position.set(basePos[0], basePos[1], basePos[2]);
  scene.add(group);

  const loader = createGLTFLoader(manager);
  loader.load(
    "/models/field2025.glb",
    (gltf) => {
      const model = gltf.scene;
      model.scale.setScalar(1.0);

      // No rotation — try Y-up standard like the 2026 field

      // precise=true for the same reason as loadFieldModel above.
      model.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(model, true);
      const center = box.getCenter(new THREE.Vector3());
      model.position.set(-center.x, -box.min.y + 0.01, -center.z);

      // Staged game pieces (GE-25500 = coral, GE-25501 = algae) are stripped at
      // build time (scripts/optimize-models.mjs); structural elements stay.
      model.traverse((child) => {
        if (child.isMesh) {
          child.receiveShadow = true;
          child.castShadow = true;
        }
      });

      group.add(model);
    },
    undefined,
    () => { /* silently skip if missing */ }
  );

  return group;
}

// ---------------------------------------------------------------------------
// ROBOT MODEL — 2026 Iron Panthers robot GLB
// Loaded async; silently skips if missing.
// ---------------------------------------------------------------------------
export function loadRobotModel(scene) {
  const loader = createGLTFLoader();
  loader.load(
    "/models/robot.glb",
    (gltf) => {
      const model = gltf.scene;

      // Scale to match field: scale = 1.0 (raw GLB units)
      const s = 1.0;
      model.scale.setScalar(s);

      model.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(model, true);
      const center = box.getCenter(new THREE.Vector3());
      // Place robot on field: centered on XZ, floor touching y=0
      model.position.set(-center.x, -box.min.y, -center.z);

      model.traverse((child) => {
        if (child.isMesh) {
          child.castShadow = true;
          child.receiveShadow = true;
        }
      });

      scene.add(model);
    },
    undefined,
    () => { /* silently skip if missing */ }
  );
}

export function buildScreenshotPanes(scene, allUpdaters, manager) {
  const loader = new THREE.TextureLoader(manager);
  const animatedPanes = [];
  // Each slot: { mesh } — filled once the texture loads
  const paneRefs = SCREENSHOT_PANES.map(() => ({ mesh: null }));

  SCREENSHOT_PANES.forEach((cfg, idx) => {
    loader.load(
      cfg.src,
      (tex) => {
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = 8;
        const aspect =
          tex.image?.width && tex.image?.height
            ? tex.image.width / tex.image.height
            : cfg.aspect;
        const w = cfg.height * aspect;
        const mesh = new THREE.Mesh(
          new THREE.PlaneGeometry(w, cfg.height),
          // Opaque and depth-writing: a see-through pane let the field and the
          // auto path behind it show through the screenshot.
          new THREE.MeshBasicMaterial({
            map: tex,
            side: THREE.DoubleSide,
          })
        );
        mesh.position.set(...cfg.pos);
        mesh.rotation.y = cfg.rotY;
        mesh.rotation.x = cfg.rotX;

        // No frame behind the pane: the screenshot is the whole object.
        scene.add(mesh);

        mesh.userData.basePos = mesh.position.clone();
        mesh.userData.phase = cfg.phase;
        mesh.userData.speed = cfg.speed;
        animatedPanes.push(mesh);

        paneRefs[idx].mesh = mesh;
      },
      undefined,
      () => {
        /* silently skip missing files */
      }
    );
  });

  allUpdaters.push((t) => {
    animatedPanes.forEach((m) => {
      if (!m.userData.basePos) return;
      const p = m.userData.phase;
      const s = m.userData.speed;
      m.position.y = m.userData.basePos.y + Math.sin(t * s + p) * 0.14;
      m.position.x = m.userData.basePos.x + Math.sin(t * s * 0.6 + p) * 0.06;
      m.rotation.z = Math.sin(t * s * 0.4 + p) * 0.02;
    });
  });

  return {
    setPanePos(i, pos) {
      const ref = paneRefs[i];
      if (!ref?.mesh) return;
      ref.mesh.position.set(pos[0], pos[1], pos[2]);
      ref.mesh.userData.basePos.set(pos[0], pos[1], pos[2]);
    },
    setPaneRot(i, rotY, rotX) {
      const ref = paneRefs[i];
      if (!ref?.mesh) return;
      ref.mesh.rotation.y = rotY;
      ref.mesh.rotation.x = rotX;
    },
  };
}
