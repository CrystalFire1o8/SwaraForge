import { useEffect, useRef } from 'react';
import * as THREE from 'three';

interface AcousticSculpture3DProps {
  analyserRef: React.MutableRefObject<AnalyserNode | null>;
  scrollProgressRef: React.MutableRefObject<number>;
  isPlaying: boolean;
  isBusy: boolean;
  stemLevels: { vocals: number; drums: number; bass: number; other: number };
}

export default function AcousticSculpture3D({
  analyserRef,
  scrollProgressRef,
  isPlaying,
  isBusy,
  stemLevels,
}: AcousticSculpture3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const stateRef = useRef({ isPlaying, isBusy, stemLevels });
  stateRef.current = { isPlaying, isBusy, stemLevels };

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    // Igloo exact glacial palette (#b6bac5) + deep volumetric fog
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#b6bac5');
    scene.fog = new THREE.FogExp2('#b6bac5', 0.042);

    const camera = new THREE.PerspectiveCamera(
      42,
      container.clientWidth / container.clientHeight,
      0.1,
      120
    );
    camera.position.set(0, 0.6, 8.8);

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    container.appendChild(renderer.domElement);

    // Glacial Studio Lighting
    scene.add(new THREE.HemisphereLight('#ffffff', '#5b6478', 1.45));
    const keyLight = new THREE.DirectionalLight('#ffffff', 2.4);
    keyLight.position.set(8, 12, 8);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight('#a8b8d8', 1.6);
    rimLight.position.set(-8, -4, -6);
    scene.add(rimLight);

    const pulseLight = new THREE.PointLight('#ff4d00', 0, 16);
    scene.add(pulseLight);

    // Shared Ice Material (Igloo frosted crystal look)
    const iceMat = new THREE.MeshPhysicalMaterial({
      color: '#dce2ee',
      roughness: 0.14,
      metalness: 0.08,
      transmission: 0.62,
      thickness: 1.8,
      ior: 1.44,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
      flatShading: true,
    });

    const obsidianMat = new THREE.MeshStandardMaterial({
      color: '#2a303e',
      roughness: 0.3,
      metalness: 0.78,
      flatShading: true,
    });

    // =========================================================================
    // CHAPTER 0 (Y = 0): OVERLOOK — Glacial Acoustic Monolith & Sound Ridge
    // =========================================================================
    const ch0 = new THREE.Group();
    ch0.position.set(0, 0, 0);
    scene.add(ch0);

    const monoGeo = new THREE.IcosahedronGeometry(2.1, 3);
    const monoPos = monoGeo.attributes.position as THREE.BufferAttribute;
    const monoBase = new Float32Array(monoPos.array.length);
    monoBase.set(monoPos.array);
    const monolith = new THREE.Mesh(monoGeo, iceMat);
    ch0.add(monolith);

    const monoCage = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(2.55, 1)),
      new THREE.LineBasicMaterial({ color: '#383e4e', transparent: true, opacity: 0.25 })
    );
    ch0.add(monoCage);

    // Glacial Sound-Wave Mountain Ridge below Hero
    const ridgeGeo = new THREE.PlaneGeometry(36, 24, 48, 32);
    ridgeGeo.rotateX(-Math.PI / 2);
    const ridgePos = ridgeGeo.attributes.position as THREE.BufferAttribute;
    const ridgeBase = new Float32Array(ridgePos.array.length);
    for (let i = 0; i < ridgePos.array.length; i += 3) {
      const x = ridgePos.array[i];
      const z = ridgePos.array[i + 2];
      const dist = Math.hypot(x, z);
      ridgePos.array[i + 1] =
        Math.sin(x * 0.35) * Math.cos(z * 0.35) * 1.1 + (dist > 5 ? (dist - 5) * 0.18 : 0);
    }
    ridgeBase.set(ridgePos.array);
    const ridgeMesh = new THREE.Mesh(
      ridgeGeo,
      new THREE.MeshBasicMaterial({ color: '#484e60', wireframe: true, transparent: true, opacity: 0.22 })
    );
    ridgeMesh.position.y = -2.8;
    ch0.add(ridgeMesh);

    // =========================================================================
    // CHAPTER 1 (Y = -13): COMPOSE — Levitating Vinyl, Tonearm & 6 Strings
    // =========================================================================
    const ch1 = new THREE.Group();
    ch1.position.set(2.1, -13, 0);
    scene.add(ch1);

    const vinylGroup = new THREE.Group();
    ch1.add(vinylGroup);

    const disc = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, 0.08, 64), iceMat);
    vinylGroup.add(disc);
    vinylGroup.add(new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.72, 0.095, 40), obsidianMat));

    const marker = new THREE.Mesh(
      new THREE.BoxGeometry(0.28, 0.11, 0.06),
      new THREE.MeshBasicMaterial({ color: '#ff4d00' })
    );
    marker.position.set(0.42, 0.01, 0);
    vinylGroup.add(marker);

    for (let i = 0; i < 10; i++) {
      const g = new THREE.Mesh(
        new THREE.TorusGeometry(0.92 + i * 0.115, 0.004, 8, 84),
        new THREE.MeshBasicMaterial({ color: '#383e4e', transparent: true, opacity: 0.22 })
      );
      g.rotation.x = Math.PI / 2;
      g.position.y = 0.044;
      vinylGroup.add(g);
    }

    // Articulated Tonearm
    const tonearmPivot = new THREE.Group();
    tonearmPivot.position.set(2.35, 0.35, -1.45);
    ch1.add(tonearmPivot);
    tonearmPivot.add(new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 0.28, 20), obsidianMat));
    const armRod = new THREE.Mesh(
      new THREE.CylinderGeometry(0.022, 0.022, 2.5, 12),
      new THREE.MeshStandardMaterial({ color: '#e6eaf2', metalness: 0.9, roughness: 0.15 })
    );
    armRod.rotation.x = Math.PI / 2;
    armRod.position.set(0, 0.06, 1.22);
    tonearmPivot.add(armRod);
    const cartridge = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 0.09, 0.3),
      new THREE.MeshStandardMaterial({ color: '#ff4d00', roughness: 0.3 })
    );
    cartridge.position.set(-0.07, 0.03, 2.48);
    cartridge.rotation.y = -0.35;
    tonearmPivot.add(cartridge);

    // 6 Vibrating Acoustic Strings
    const stringLines: { line: THREE.Line; baseX: number; phase: number }[] = [];
    const stringSegs = 24;
    for (let s = 0; s < 6; s++) {
      const baseX = (s - 2.5) * 0.4;
      const pts: THREE.Vector3[] = [];
      for (let j = 0; j <= stringSegs; j++) {
        pts.push(new THREE.Vector3(baseX, -2.0 + (j / stringSegs) * 4.2, -2.2));
      }
      const line = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(pts),
        new THREE.LineBasicMaterial({
          color: s === 2 ? '#ff4d00' : '#383e4e',
          transparent: true,
          opacity: s === 2 ? 0.65 : 0.35,
        })
      );
      ch1.add(line);
      stringLines.push({ line, baseX, phase: s * 1.1 });
    }

    // =========================================================================
    // CHAPTER 2 (Y = -26): STEMS — 4 Floating Igloo Ice-Block Enclosures
    // =========================================================================
    const ch2 = new THREE.Group();
    ch2.position.set(2.1, -26, 0);
    scene.add(ch2);

    const stemCubePositions = [
      { key: 'vocals', pos: [-1.45, 1.15, 0.2] },
      { key: 'drums', pos: [1.45, 1.15, -0.3] },
      { key: 'bass', pos: [-1.45, -1.15, -0.2] },
      { key: 'other', pos: [1.45, -1.15, 0.3] },
    ] as const;

    const stemCubes: { key: 'vocals' | 'drums' | 'bass' | 'other'; group: THREE.Group; core: THREE.Mesh }[] = [];
    for (const item of stemCubePositions) {
      const g = new THREE.Group();
      g.position.set(item.pos[0], item.pos[1], item.pos[2]);

      // Outer frosted ice cube enclosure
      const cube = new THREE.Mesh(new THREE.BoxGeometry(1.55, 1.55, 1.55), iceMat);
      g.add(cube);

      // Crisp architectural wireframe border
      const edges = new THREE.LineSegments(
        new THREE.EdgesGeometry(new THREE.BoxGeometry(1.62, 1.62, 1.62)),
        new THREE.LineBasicMaterial({ color: '#383e4e', transparent: true, opacity: 0.35 })
      );
      g.add(edges);

      // Inner musical artifact core
      const coreGeo =
        item.key === 'vocals'
          ? new THREE.OctahedronGeometry(0.45, 0)
          : item.key === 'drums'
          ? new THREE.CylinderGeometry(0.45, 0.45, 0.35, 16)
          : item.key === 'bass'
          ? new THREE.TorusGeometry(0.38, 0.14, 12, 24)
          : new THREE.IcosahedronGeometry(0.45, 0);
      const core = new THREE.Mesh(coreGeo, item.key === 'vocals' ? new THREE.MeshStandardMaterial({ color: '#ff4d00', roughness: 0.3 }) : obsidianMat);
      g.add(core);

      ch2.add(g);
      stemCubes.push({ key: item.key, group: g, core });
    }

    // =========================================================================
    // CHAPTER 3 (Y = -39): VAULT — Igloo-Style Volumetric Particle Cloud
    // =========================================================================
    const ch3 = new THREE.Group();
    ch3.position.set(1.8, -39, 0);
    scene.add(ch3);

    const volCount = 1600;
    const volGeo = new THREE.BufferGeometry();
    const volPos = new Float32Array(volCount * 3);
    const volBase = new Float32Array(volCount * 3);
    for (let i = 0; i < volCount; i++) {
      // Arrange into a 3D torus-sphere sound cloud
      const u = Math.random() * Math.PI * 2;
      const v = Math.random() * Math.PI * 2;
      const R = 2.4 + (Math.random() - 0.5) * 0.7;
      const r = 0.85 * Math.random();
      const x = (R + r * Math.cos(v)) * Math.cos(u);
      const y = r * Math.sin(v) * 1.4;
      const z = (R + r * Math.cos(v)) * Math.sin(u);
      volPos[i * 3] = volBase[i * 3] = x;
      volPos[i * 3 + 1] = volBase[i * 3 + 1] = y;
      volPos[i * 3 + 2] = volBase[i * 3 + 2] = z;
    }
    volGeo.setAttribute('position', new THREE.BufferAttribute(volPos, 3));
    const volCloud = new THREE.Points(
      volGeo,
      new THREE.PointsMaterial({ color: '#2b3140', size: 0.055, transparent: true, opacity: 0.75 })
    );
    ch3.add(volCloud);

    // =========================================================================
    // GLOBAL FALLING GLACIAL SNOW / SOUND DUST ACROSS ALL 4 CHAMBERS
    // =========================================================================
    const snowCount = 700;
    const snowGeo = new THREE.BufferGeometry();
    const snowPos = new Float32Array(snowCount * 3);
    for (let i = 0; i < snowCount; i++) {
      snowPos[i * 3] = (Math.random() - 0.5) * 26;
      snowPos[i * 3 + 1] = 6 - Math.random() * 52;
      snowPos[i * 3 + 2] = (Math.random() - 0.5) * 18;
    }
    snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPos, 3));
    const snow = new THREE.Points(
      snowGeo,
      new THREE.PointsMaterial({ color: '#ffffff', size: 0.05, transparent: true, opacity: 0.7 })
    );
    scene.add(snow);

    // Mouse Parallax
    const mouse = { x: 0, y: 0 };
    const onMouseMove = (e: MouseEvent) => {
      mouse.x = (e.clientX / window.innerWidth - 0.5) * 2;
      mouse.y = (e.clientY / window.innerHeight - 0.5) * 2;
    };
    const onResize = () => {
      if (!container) return;
      camera.aspect = container.clientWidth / container.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(container.clientWidth, container.clientHeight);
    };
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('resize', onResize);

    // =========================================================================
    // ANIMATION LOOP: SMOOTH SCROLL DESCENT + LIVE AUDIO REACTIVITY
    // =========================================================================
    const freqData = new Uint8Array(128);
    const clock = new THREE.Clock();
    let smoothScroll = 0;
    let tonearmAngle = -0.35;
    let animId = 0;

    const animate = () => {
      const t = clock.getElapsedTime();
      const { isPlaying: playing, isBusy: busy, stemLevels: levels } = stateRef.current;

      // Smoothly ease camera along scroll progress (0.0 -> 1.0 maps to Y: 0 -> -39)
      smoothScroll += (scrollProgressRef.current - smoothScroll) * 0.065;
      const camY = -smoothScroll * 39;

      // Read live audio FFT
      let bass = 0, mid = 0, high = 0;
      if (playing && analyserRef.current) {
        analyserRef.current.getByteFrequencyData(freqData);
        for (let i = 0; i < 10; i++) bass += freqData[i];
        for (let i = 10; i < 42; i++) mid += freqData[i];
        for (let i = 42; i < 96; i++) high += freqData[i];
        bass /= 10 * 255;
        mid /= 32 * 255;
        high /= 54 * 255;
      } else if (playing) {
        bass = 0.3 + 0.16 * Math.sin(t * 5.0);
        mid = 0.24 + 0.12 * Math.cos(t * 3.8);
        high = 0.18 + 0.1 * Math.sin(t * 7.2);
      } else if (busy) {
        bass = 0.22 + 0.14 * Math.sin(t * 3.5);
        mid = 0.16;
        high = 0.12;
      }

      // Position camera with subtle Igloo-style mouse drift
      camera.position.x += (mouse.x * 0.85 - camera.position.x) * 0.05;
      camera.position.y = camY + 0.5 - mouse.y * 0.4;
      camera.position.z = 8.6 + Math.sin(smoothScroll * Math.PI * 3) * 0.9;
      camera.lookAt(mouse.x * 0.3, camY - 0.1, 0);

      pulseLight.position.set(1.5, camY + 1.0, 2.5);
      pulseLight.intensity = busy ? 4.2 + Math.sin(t * 6) * 1.5 : bass * 5.0;

      // --- Animate Chapter 0: Monolith & Sound Ridge ---
      monolith.rotation.y = t * 0.22 + smoothScroll * 3.5;
      monolith.rotation.x = t * 0.12;
      monoCage.rotation.y = -t * 0.15;
      const mArr = monoPos.array as Float32Array;
      const mAmp = 0.06 + bass * 0.42 + (busy ? 0.12 : 0);
      for (let i = 0; i < mArr.length; i += 3) {
        const bx = monoBase[i], by = monoBase[i + 1], bz = monoBase[i + 2];
        const w = Math.sin(bx * 1.4 + t * 1.8) * Math.cos(by * 1.4 - t * 1.4);
        const s = 1 + w * mAmp;
        mArr[i] = bx * s;
        mArr[i + 1] = by * s;
        mArr[i + 2] = bz * s;
      }
      monoPos.needsUpdate = true;
      monoGeo.computeVertexNormals();

      // --- Animate Chapter 1: Vinyl, Tonearm & Strings ---
      ch1.rotation.y = -0.3 + mouse.x * 0.25;
      ch1.rotation.x = 0.25 + mouse.y * 0.12;
      vinylGroup.rotation.y -= playing ? 0.035 : busy ? 0.018 : 0.005;
      vinylGroup.position.y = Math.sin(t * 1.6) * 0.08 + bass * 0.18;

      const targetArm = playing ? 0.42 : -0.35;
      tonearmAngle += (targetArm - tonearmAngle) * 0.06;
      tonearmPivot.rotation.y = tonearmAngle;

      for (const s of stringLines) {
        const pos = s.line.geometry.attributes.position as THREE.BufferAttribute;
        const arr = pos.array as Float32Array;
        const amp = 0.015 + mid * 0.18 + high * 0.12 + Math.abs(mouse.x) * 0.03;
        for (let j = 0; j <= stringSegs; j++) {
          const norm = j / stringSegs;
          arr[j * 3] = s.baseX + Math.sin(norm * Math.PI * 3 + t * 22 + s.phase) * amp * Math.sin(norm * Math.PI);
        }
        pos.needsUpdate = true;
      }

      // --- Animate Chapter 2: 4 Floating Stem Ice-Block Enclosures ---
      ch2.rotation.y = mouse.x * 0.2;
      for (let i = 0; i < stemCubes.length; i++) {
        const sc = stemCubes[i];
        const gainNorm = Math.max(0.35, Math.min(1.45, (levels[sc.key] + 24) / 24));
        const audioBoost = sc.key === 'bass' ? bass : sc.key === 'drums' ? bass * 0.8 + high * 0.4 : mid;
        sc.group.rotation.x = t * 0.25 + i;
        sc.group.rotation.y = t * 0.32 + i * 0.7;
        sc.group.scale.setScalar(gainNorm * (0.92 + audioBoost * 0.35));
        sc.core.rotation.y = -t * 1.1;
      }

      // --- Animate Chapter 3: Volumetric Particle Cloud ---
      volCloud.rotation.y = t * (playing ? 0.28 : 0.08);
      volCloud.rotation.x = Math.sin(t * 0.3) * 0.25;
      const vArr = volGeo.attributes.position.array as Float32Array;
      const vAmp = 0.08 + bass * 0.65;
      for (let i = 0; i < vArr.length; i += 3) {
        const bx = volBase[i], by = volBase[i + 1], bz = volBase[i + 2];
        const pulse = 1 + Math.sin(bx * 1.2 + t * 2.5) * vAmp;
        vArr[i] = bx * pulse;
        vArr[i + 1] = by * pulse + Math.cos(bz + t * 2.0) * (mid * 0.35);
        vArr[i + 2] = bz * pulse;
      }
      volGeo.attributes.position.needsUpdate = true;

      // --- Snow Drift ---
      snow.rotation.y = t * 0.015;

      renderer.render(scene, camera);
      animId = requestAnimationFrame(animate);
    };

    animate();

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('resize', onResize);
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [analyserRef, scrollProgressRef]);

  return <div ref={mountRef} className="fixed inset-0 z-0 pointer-events-none" />;
}
