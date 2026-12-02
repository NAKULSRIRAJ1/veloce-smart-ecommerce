import { useEffect, useRef } from 'react';
import * as THREE from 'three';

function createSoftShadowTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(128, 128, 12, 128, 128, 124);
  grad.addColorStop(0, 'rgba(10, 12, 32, 0.52)');
  grad.addColorStop(0.55, 'rgba(10, 12, 32, 0.22)');
  grad.addColorStop(1, 'rgba(10, 12, 32, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function buildShoppingCart() {
  const cartGroup = new THREE.Group();
  const wheels = [];

  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xe8edf7,
    metalness: 0.85,
    roughness: 0.18,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: 0x6366f1,
    metalness: 0.35,
    roughness: 0.28,
  });
  const darkMetalMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    metalness: 0.7,
    roughness: 0.35,
  });
  const glassBasketMat = new THREE.MeshPhysicalMaterial({
    color: 0xa5b4fc,
    transparent: true,
    opacity: 0.16,
    roughness: 0.15,
    metalness: 0.1,
    side: THREE.DoubleSide,
  });

  // Translucent inner basket liner for sleek 3D depth
  const basketInner = new THREE.Mesh(
    new THREE.BoxGeometry(1.78, 0.92, 1.18),
    glassBasketMat
  );
  basketInner.position.set(0, 0.88, 0);
  cartGroup.add(basketInner);

  // Horizontal wire rails around basket (4 tiers)
  const railHeights = [0.46, 0.70, 0.96, 1.24, 1.38];
  railHeights.forEach((y, idx) => {
    const scale = 0.86 + idx * 0.045;
    const w = 1.72 * scale;
    const d = 1.12 * scale;
    const thickness = idx === railHeights.length - 1 ? 0.038 : 0.022;

    const frontRail = new THREE.Mesh(new THREE.CylinderGeometry(thickness, thickness, w, 12), chromeMat);
    frontRail.rotation.z = Math.PI / 2;
    frontRail.position.set(0, y, d / 2);
    frontRail.castShadow = true;
    cartGroup.add(frontRail);

    const backRail = frontRail.clone();
    backRail.position.z = -d / 2;
    cartGroup.add(backRail);

    const leftRail = new THREE.Mesh(new THREE.CylinderGeometry(thickness, thickness, d, 12), chromeMat);
    leftRail.rotation.x = Math.PI / 2;
    leftRail.position.set(-w / 2, y, 0);
    leftRail.castShadow = true;
    cartGroup.add(leftRail);

    const rightRail = leftRail.clone();
    rightRail.position.x = w / 2;
    cartGroup.add(rightRail);
  });

  // Vertical side ribs & bottom grid
  for (let i = -3; i <= 3; i++) {
    const xPos = i * 0.25;
    const ribFront = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.94, 10), chromeMat);
    ribFront.position.set(xPos, 0.92, 0.56);
    ribFront.rotation.x = -0.09;
    cartGroup.add(ribFront);

    const ribBack = ribFront.clone();
    ribBack.position.z = -0.56;
    ribBack.rotation.x = 0.09;
    cartGroup.add(ribBack);

    const baseCross = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 1.02, 10), chromeMat);
    baseCross.rotation.x = Math.PI / 2;
    baseCross.position.set(xPos, 0.45, 0);
    cartGroup.add(baseCross);
  }

  for (let j = -2; j <= 2; j++) {
    const zPos = j * 0.22;
    const ribLeft = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.94, 10), chromeMat);
    ribLeft.position.set(-0.88, 0.92, zPos);
    ribLeft.rotation.z = 0.09;
    cartGroup.add(ribLeft);

    const ribRight = ribLeft.clone();
    ribRight.position.x = 0.88;
    ribRight.rotation.z = -0.09;
    cartGroup.add(ribRight);
  }

  // Handle support arms & Veloce indigo grip bar
  [-0.56, 0.56].forEach((z) => {
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.72, 14), chromeMat);
    arm.position.set(-1.14, 1.54, z);
    arm.rotation.z = 0.52;
    arm.castShadow = true;
    cartGroup.add(arm);

    const lowerStrut = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.034, 0.65, 14), chromeMat);
    lowerStrut.position.set(-0.84, 0.28, z * 0.95);
    lowerStrut.rotation.z = 0.42;
    cartGroup.add(lowerStrut);
  });

  const handleGrip = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 1.24, 18), accentMat);
  handleGrip.rotation.x = Math.PI / 2;
  handleGrip.position.set(-1.32, 1.78, 0);
  handleGrip.castShadow = true;
  cartGroup.add(handleGrip);

  // Lower chassis rails
  [-0.52, 0.52].forEach((z) => {
    const chassisBar = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 1.76, 12), chromeMat);
    chassisBar.rotation.z = Math.PI / 2;
    chassisBar.position.set(0.02, 0.06, z);
    cartGroup.add(chassisBar);
  });
  const frontChassis = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 1.06, 12), chromeMat);
  frontChassis.rotation.x = Math.PI / 2;
  frontChassis.position.set(0.88, 0.06, 0);
  cartGroup.add(frontChassis);

  // 4 rotating caster wheels
  const wheelCoords = [
    [-0.78, -0.11, -0.52],
    [-0.78, -0.11, 0.52],
    [0.82, -0.11, -0.52],
    [0.82, -0.11, 0.52],
  ];
  wheelCoords.forEach(([x, y, z]) => {
    const wheelAssembly = new THREE.Group();
    wheelAssembly.position.set(x, y, z);

    const fork = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.16, 0.09), chromeMat);
    fork.position.set(0, 0.09, 0);
    wheelAssembly.add(fork);

    const tire = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.042, 12, 24), darkMetalMat);
    tire.castShadow = true;
    wheelAssembly.add(tire);

    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.06, 16), accentMat);
    hub.rotation.x = Math.PI / 2;
    wheelAssembly.add(hub);

    // Subtle spoke bar so rotation is visibly crisp
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.02, 0.07), chromeMat);
    wheelAssembly.add(spoke);

    wheels.push(wheelAssembly);
    cartGroup.add(wheelAssembly);
  });

  return { cartGroup, wheels };
}

function buildEcommerceProducts() {
  const items = [];

  // 1. Gift Box with satin ribbon & bow
  const gift = new THREE.Group();
  const giftBox = new THREE.Mesh(
    new THREE.BoxGeometry(0.44, 0.36, 0.44),
    new THREE.MeshStandardMaterial({ color: 0xf43f5e, roughness: 0.32, metalness: 0.1 })
  );
  giftBox.castShadow = true;
  gift.add(giftBox);
  const ribbonMat = new THREE.MeshStandardMaterial({ color: 0xfef08a, roughness: 0.25, metalness: 0.45 });
  const r1 = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.38, 0.08), ribbonMat);
  const r2 = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.38, 0.46), ribbonMat);
  const bowL = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.024, 10, 18), ribbonMat);
  bowL.position.set(-0.06, 0.22, 0);
  bowL.rotation.y = 0.4;
  const bowR = bowL.clone();
  bowR.position.x = 0.06;
  bowR.rotation.y = -0.4;
  gift.add(r1, r2, bowL, bowR);
  items.push({
    mesh: gift,
    restPos: new THREE.Vector3(-0.36, 0.72, 0.18),
    restRot: new THREE.Euler(0.12, 0.4, -0.08),
    dropDelay: 0.3,
  });

  // 2. Stylized 3D Sneaker / Shoe
  const shoe = new THREE.Group();
  const sole = new THREE.Mesh(
    new THREE.BoxGeometry(0.54, 0.11, 0.25),
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4 })
  );
  sole.castShadow = true;
  const upper = new THREE.Mesh(
    new THREE.BoxGeometry(0.42, 0.17, 0.22),
    new THREE.MeshStandardMaterial({ color: 0x4f46e5, roughness: 0.35, metalness: 0.12 })
  );
  upper.position.set(-0.04, 0.12, 0);
  const toe = new THREE.Mesh(
    new THREE.SphereGeometry(0.11, 16, 12),
    new THREE.MeshStandardMaterial({ color: 0x818cf8, roughness: 0.35 })
  );
  toe.scale.set(1.2, 0.75, 0.95);
  toe.position.set(0.17, 0.08, 0);
  shoe.add(sole, upper, toe);
  items.push({
    mesh: shoe,
    restPos: new THREE.Vector3(0.32, 0.66, -0.14),
    restRot: new THREE.Euler(-0.1, -0.55, 0.15),
    dropDelay: 0.95,
  });

  // 3. Boutique Shopping Bag
  const bag = new THREE.Group();
  const bagBody = new THREE.Mesh(
    new THREE.BoxGeometry(0.38, 0.44, 0.24),
    new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.3, metalness: 0.15 })
  );
  bagBody.castShadow = true;
  const handleMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3 });
  const h1 = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.016, 10, 18, Math.PI), handleMat);
  h1.position.set(0, 0.22, 0.06);
  const h2 = h1.clone();
  h2.position.z = -0.06;
  bag.add(bagBody, h1, h2);
  items.push({
    mesh: bag,
    restPos: new THREE.Vector3(0.02, 0.76, -0.22),
    restRot: new THREE.Euler(0.05, 0.25, 0.06),
    dropDelay: 1.55,
  });

  // 4. Electronics / Wireless Headphones Pod
  const headphones = new THREE.Group();
  const hpMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.22, metalness: 0.65 });
  const glowMat = new THREE.MeshStandardMaterial({
    color: 0xa78bfa,
    emissive: 0x6366f1,
    emissiveIntensity: 0.6,
    roughness: 0.2,
  });
  const arch = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.028, 12, 24, Math.PI), hpMat);
  const cupL = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.06, 18), hpMat);
  cupL.rotation.z = Math.PI / 2;
  cupL.position.set(-0.18, -0.02, 0);
  const ringL = new THREE.Mesh(new THREE.TorusGeometry(0.065, 0.012, 8, 20), glowMat);
  ringL.rotation.y = Math.PI / 2;
  ringL.position.set(-0.21, -0.02, 0);
  const cupR = cupL.clone();
  cupR.position.x = 0.18;
  const ringR = ringL.clone();
  ringR.position.x = 0.21;
  headphones.add(arch, cupL, ringL, cupR, ringR);
  items.push({
    mesh: headphones,
    restPos: new THREE.Vector3(0.42, 0.82, 0.24),
    restRot: new THREE.Euler(0.2, 0.6, -0.15),
    dropDelay: 2.15,
  });

  return items;
}

export default function ShoppingCart3DScene({ mode = 'login', transitioning = false }) {
  const containerRef = useRef(null);
  const transitionRef = useRef(transitioning);
  const modeRef = useRef(mode);

  useEffect(() => {
    transitionRef.current = transitioning;
  }, [transitioning]);

  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return undefined;

    const width = container.clientWidth || 520;
    const height = container.clientHeight || 480;

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x16123a, 0.045);

    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 60);
    camera.position.set(0.3, 1.85, 5.4);
    camera.lookAt(0, 0.72, 0);

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    // Studio 3-point lighting
    const hemiLight = new THREE.HemisphereLight(0xe0e7ff, 0x1e1b4b, 1.15);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xffffff, 2.1);
    keyLight.position.set(3.8, 6.2, 4.5);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.width = 512;
    keyLight.shadow.mapSize.height = 512;
    scene.add(keyLight);

    const rimLight = new THREE.PointLight(0x818cf8, 5.5, 16);
    rimLight.position.set(-3.2, 2.8, -2.5);
    scene.add(rimLight);

    const warmAccent = new THREE.PointLight(0xf472b6, 2.6, 12);
    warmAccent.position.set(2.8, 1.2, 2.2);
    scene.add(warmAccent);

    // Stage root holding cart + products + shadow
    const stageGroup = new THREE.Group();
    scene.add(stageGroup);

    const shadowTex = createSoftShadowTexture();
    const shadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(3.4, 2.4),
      new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false })
    );
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.set(0, -0.24, 0);
    stageGroup.add(shadowPlane);

    const { cartGroup, wheels } = buildShoppingCart();
    stageGroup.add(cartGroup);

    const products = buildEcommerceProducts();
    products.forEach((item) => {
      item.mesh.position.set(item.restPos.x * 1.4, item.restPos.y + 3.4, item.restPos.z);
      stageGroup.add(item.mesh);
    });

    // Subtle floating bokeh particles
    const particleCount = 42;
    const pPositions = new Float32Array(particleCount * 3);
    for (let i = 0; i < particleCount; i++) {
      pPositions[i * 3] = (Math.random() - 0.5) * 8.5;
      pPositions[i * 3 + 1] = Math.random() * 4.5 - 0.5;
      pPositions[i * 3 + 2] = (Math.random() - 0.5) * 6.0;
    }
    const particleGeo = new THREE.BufferGeometry();
    particleGeo.setAttribute('position', new THREE.BufferAttribute(pPositions, 3));
    const particleMat = new THREE.PointsMaterial({
      color: 0xc7d2fe,
      size: 0.055,
      transparent: true,
      opacity: 0.65,
    });
    const particles = new THREE.Points(particleGeo, particleMat);
    scene.add(particles);

    // Pointer parallax tracking
    const pointer = { x: 0, y: 0 };
    const handlePointerMove = (e) => {
      const rect = container.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = ((e.clientY - rect.top) / rect.height) * 2 - 1;
    };
    container.addEventListener('pointermove', handlePointerMove);

    const resizeObserver = new ResizeObserver(() => {
      if (!container) return;
      const w = container.clientWidth || 400;
      const h = container.clientHeight || 400;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    resizeObserver.observe(container);

    const clock = new THREE.Clock();
    let successProgress = 0;
    let rafId = 0;

    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const dt = Math.min(clock.getDelta(), 0.05);
      const elapsed = clock.getElapsedTime();
      const isReg = modeRef.current === 'register';

      // Entrance curve (0 -> 1 over ~1.1s)
      const enterT = Math.min(elapsed / 1.15, 1.0);
      const easeOut = 1 - Math.pow(1 - enterT, 3);

      if (transitionRef.current) {
        successProgress = Math.min(successProgress + dt * 1.45, 1.0);
      }

      const targetBaseYaw = isReg ? 0.38 : -0.34;
      const startX = isReg ? -3.6 : 3.8;
      const startY = isReg ? 0.85 : 0.0;

      if (successProgress > 0) {
        // Cinematic forward drive toward camera on real login/register success
        const driveEase = successProgress * successProgress * (3 - 2 * successProgress);
        stageGroup.position.x = THREE.MathUtils.lerp(stageGroup.position.x, 0, 0.14);
        stageGroup.position.y = THREE.MathUtils.lerp(0, -0.25, driveEase);
        stageGroup.position.z = THREE.MathUtils.lerp(0, 4.9, driveEase);
        const scaleBoost = 1 + driveEase * 0.45;
        stageGroup.scale.setScalar(scaleBoost);
        stageGroup.rotation.y = THREE.MathUtils.lerp(stageGroup.rotation.y, 0.02, 0.14);
        stageGroup.rotation.x = THREE.MathUtils.lerp(stageGroup.rotation.x, -0.06, 0.14);
        wheels.forEach((w) => {
          w.rotation.z -= dt * 18.0;
        });
        particles.position.z += dt * 4.5;
      } else {
        // Entrance + gentle floating & pointer parallax
        stageGroup.position.x = (1 - easeOut) * startX;
        stageGroup.position.y = (1 - easeOut) * startY + Math.sin(elapsed * 1.55) * 0.055;
        stageGroup.position.z = (1 - easeOut) * -1.4;
        stageGroup.scale.setScalar(1);

        const idleYaw = targetBaseYaw + Math.sin(elapsed * 0.7) * 0.14 + pointer.x * 0.16;
        const idlePitch = 0.04 + pointer.y * -0.06;
        stageGroup.rotation.y = THREE.MathUtils.lerp(stageGroup.rotation.y, idleYaw, 0.08);
        stageGroup.rotation.x = THREE.MathUtils.lerp(stageGroup.rotation.x, idlePitch, 0.08);

        // Rotate wheels visibly during entrance and gently during idle float
        const wheelSpin = (1 - easeOut) * 10.5 + 0.75 + Math.cos(elapsed * 1.55) * 0.35;
        wheels.forEach((w) => {
          w.rotation.z -= dt * wheelSpin;
        });
      }

      // Drop products naturally into the cart sequentially, with subtle bounce
      products.forEach((item, idx) => {
        const localT = elapsed - item.dropDelay;
        if (localT <= 0) {
          if (isReg) {
            const angle = elapsed * 1.2 + idx * 1.55;
            item.mesh.position.set(Math.cos(angle) * 1.35, 1.95 + Math.sin(elapsed * 2 + idx) * 0.15, Math.sin(angle) * 0.9);
          } else {
            item.mesh.position.set(item.restPos.x * 1.25, item.restPos.y + 2.75 + Math.sin(elapsed * 2 + idx) * 0.12, item.restPos.z);
          }
          item.mesh.rotation.y += dt * 0.9;
        } else {
          const dropDur = 0.85;
          const p = Math.min(localT / dropDur, 1.0);
          // Damped bounce ease
          const bounce = p < 1
            ? 1 - Math.pow(1 - p, 2) * Math.abs(Math.cos(p * Math.PI * 1.7))
            : 1;
          const startDropY = item.restPos.y + 2.75;
          const curY = THREE.MathUtils.lerp(startDropY, item.restPos.y, bounce);
          const curX = THREE.MathUtils.lerp(item.mesh.position.x, item.restPos.x, 0.12);
          const curZ = THREE.MathUtils.lerp(item.mesh.position.z, item.restPos.z, 0.12);
          item.mesh.position.set(curX, curY + Math.sin(elapsed * 2.1 + idx) * 0.015, curZ);
          item.mesh.rotation.x = THREE.MathUtils.lerp(item.mesh.rotation.x, item.restRot.x, 0.1);
          item.mesh.rotation.y = THREE.MathUtils.lerp(item.mesh.rotation.y, item.restRot.y, 0.1);
          item.mesh.rotation.z = THREE.MathUtils.lerp(item.mesh.rotation.z, item.restRot.z, 0.1);
        }
      });

      particles.rotation.y = elapsed * 0.05;
      renderer.render(scene, camera);
    };

    animate();

    return () => {
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      container.removeEventListener('pointermove', handlePointerMove);
      scene.traverse((obj) => {
        if (obj.geometry) obj.geometry.dispose();
        if (obj.material) {
          if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
          else obj.material.dispose();
        }
      });
      shadowTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return <div ref={containerRef} style={{ width: '100%', height: '100%', minHeight: 320 }} />;
}
