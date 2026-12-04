import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  createFootballGroup,
  createGoalGroup,
  createGoalkeeperGroup,
  createStadiumEnvironment,
} from '../game/models';
import { soundEngine } from '../game/sound';
import {
  createAdBoardTexture,
  createBallTexture,
  createContactShadowTexture,
  createNetTexture,
  createPitchTexture,
} from '../game/textures';
import {
  CameraPreset,
  GOAL_DEPTH,
  GOAL_H,
  GOAL_HALF_W,
  GOAL_Z,
  GamePhase,
  PENALTY_SPOT_Z,
  ShotOutcome,
  SpinDir,
  ZONE_KEYS,
  ZONES,
  ZoneKey,
} from '../game/types';

export interface ActiveShotRequest {
  id: number;
  zone: ZoneKey;
  spin: SpinDir;
  phaseAtTrigger: 'SHOOT' | 'SAVE';
}

interface FootballViewportProps {
  phase: GamePhase;
  cameraPreset: CameraPreset;
  shotRequest: ActiveShotRequest | null;
  resetSignal: number;
  onZoneTap: (zone: ZoneKey) => void;
  onShotResolved: (outcome: ShotOutcome) => void;
  onHoverZoneChange: (zone: ZoneKey | null) => void;
}

// Pre-allocated math helpers outside the render loop (Zero GC)
const _camTargetPos = new THREE.Vector3();
const _camLookTarget = new THREE.Vector3();
const _camCurrentLook = new THREE.Vector3(0, 1.35, GOAL_Z);
const _pointerNdc = new THREE.Vector2();

function detectSoftwareWebGL(): boolean {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export default function FootballViewport({
  phase,
  cameraPreset,
  shotRequest,
  resetSignal,
  onZoneTap,
  onShotResolved,
  onHoverZoneChange,
}: FootballViewportProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [contextLost, setContextLost] = useState(false);
  const [webglUnsupported, setWebglUnsupported] = useState(false);

  // Mutable refs so React UI updates never tear down or recreate the WebGL scene
  const phaseRef = useRef<GamePhase>(phase);
  const cameraPresetRef = useRef<CameraPreset>(cameraPreset);
  const onZoneTapRef = useRef(onZoneTap);
  const onShotResolvedRef = useRef(onShotResolved);
  const onHoverZoneChangeRef = useRef(onHoverZoneChange);

  phaseRef.current = phase;
  cameraPresetRef.current = cameraPreset;
  onZoneTapRef.current = onZoneTap;
  onShotResolvedRef.current = onShotResolved;
  onHoverZoneChangeRef.current = onHoverZoneChange;

  // Imperative simulation handle exposed to props effects
  const simRef = useRef<{
    launchShot: (req: ActiveShotRequest) => void;
    resetActors: () => void;
    setKitMode: (isSave: boolean) => void;
  } | null>(null);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglUnsupported(true);
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.touchAction = 'none';

    const initW = container.clientWidth || window.innerWidth;
    const initH = container.clientHeight || window.innerHeight;
    renderer.setSize(initW, initH);
    container.appendChild(renderer.domElement);

    // WebGL context loss safety
    const handleContextLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const handleContextRestored = () => {
      setContextLost(false);
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored);

    // Scene & night-stadium atmosphere with horizon-matched fog
    const scene = new THREE.Scene();
    const skyColor = 0x071323;
    scene.background = new THREE.Color(skyColor);
    scene.fog = new THREE.FogExp2(skyColor, 0.0115);

    const camera = new THREE.PerspectiveCamera(48, initW / initH, 0.2, 220);
    camera.position.set(0, 2.35, -0.4);
    camera.lookAt(_camCurrentLook);

    // Mandatory studio environment reflection (RoomEnvironment)
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmremGenerator.dispose();

    // 3-Point Stadium Floodlight Rig (Warm Key + Cool Hemisphere Fill + Rim Backlight)
    const hemiLight = new THREE.HemisphereLight(0x7dd3fc, 0x0f291e, 0.72);
    hemiLight.position.set(0, 40, 0);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff1d6, 2.3);
    keyLight.position.set(-22, 28, 12);
    keyLight.target.position.set(0, 0, -11);
    scene.add(keyLight.target);
    keyLight.castShadow = !isSoftwareGl;
    if (!isSoftwareGl) {
      keyLight.shadow.mapSize.width = 2048;
      keyLight.shadow.mapSize.height = 2048;
      keyLight.shadow.camera.near = 4;
      keyLight.shadow.camera.far = 85;
      keyLight.shadow.camera.left = -22;
      keyLight.shadow.camera.right = 22;
      keyLight.shadow.camera.top = 22;
      keyLight.shadow.camera.bottom = -22;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x93c5fd, 1.05);
    rimLight.position.set(24, 18, -28);
    rimLight.target.position.set(0, 1, -10);
    scene.add(rimLight.target);
    scene.add(rimLight);

    // Procedural Textures
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const pitchTex = createPitchTexture(maxAniso);
    const ballTex = createBallTexture(maxAniso);
    const netTex = createNetTexture(maxAniso);
    const adTex = createAdBoardTexture(maxAniso);
    const shadowTex = createContactShadowTexture();

    // Procedural 3D Models
    const stadium = createStadiumEnvironment(scene, pitchTex, adTex);
    const goalRig = createGoalGroup(netTex, maxAniso);
    scene.add(goalRig.group);

    const keeperRig = createGoalkeeperGroup(shadowTex);
    scene.add(keeperRig.root);

    const footballRig = createFootballGroup(ballTex, shadowTex, scene);
    footballRig.group.position.set(0, 0.22, PENALTY_SPOT_Z);
    scene.add(footballRig.group);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Raycaster strictly targeting goal zone planes on layer 1
    const raycaster = new THREE.Raycaster();
    raycaster.layers.set(1);

    // Simulation state inside animation loop
    const ballState = {
      x: 0,
      y: 0.22,
      z: PENALTY_SPOT_Z,
      vx: 0,
      vy: 0,
      vz: 0,
      curveAccel: 0,
      spinRateY: 0,
      active: false,
      inGoalNet: false,
      deflected: false,
      outcomeReported: false,
    };

    const keeperState = {
      targetX: 0,
      targetY: 0,
    };

    let activeOutcome: ShotOutcome | null = null;
    let cheerEnergy = 0;
    let hoveredZone: ZoneKey | null = null;
    let lastRaycastMs = 0;

    const resetActors = () => {
      ballState.x = 0;
      ballState.y = 0.22;
      ballState.z = PENALTY_SPOT_Z;
      ballState.vx = 0;
      ballState.vy = 0;
      ballState.vz = 0;
      ballState.curveAccel = 0;
      ballState.spinRateY = 0;
      ballState.active = false;
      ballState.inGoalNet = false;
      ballState.deflected = false;
      ballState.outcomeReported = false;
      activeOutcome = null;
      keeperState.targetX = 0;
      keeperState.targetY = 0;
      footballRig.group.position.set(0, 0.22, PENALTY_SPOT_Z);
      footballRig.ballMesh.rotation.set(0, 0, 0);
      footballRig.clearTrail();
      footballRig.updateShadowAndTrail(0, 0.22, PENALTY_SPOT_Z, false);
      keeperRig.resetPose();
    };

    const launchShot = (req: ActiveShotRequest) => {
      const zInfo = ZONES[req.zone];
      footballRig.clearTrail();
      ballState.x = 0;
      ballState.y = 0.22;
      ballState.z = PENALTY_SPOT_Z;
      ballState.inGoalNet = false;
      ballState.deflected = false;
      ballState.outcomeReported = false;
      ballState.active = true;

      if (req.phaseAtTrigger === 'SHOOT') {
        keeperRig.setKitMode(false);
        const aimX = zInfo.nx * (GOAL_HALF_W - 0.35);
        const aimY = Math.max(0.26, zInfo.ny * (GOAL_H - 0.24));
        const flightTime = 0.62;
        const ax = req.spin * 4.4;

        ballState.vx = (aimX - 0) / flightTime - 0.5 * ax * flightTime;
        ballState.vy = (aimY - 0.22) / flightTime + 0.5 * 9.8 * flightTime;
        ballState.vz = (GOAL_Z - PENALTY_SPOT_Z) / flightTime;
        ballState.curveAccel = ax;
        ballState.spinRateY = -req.spin * 16;

        const cpuDiveKey = ZONE_KEYS[Math.floor(Math.random() * ZONE_KEYS.length)];
        const kd = ZONES[cpuDiveKey];
        keeperState.targetX = kd.nx * (GOAL_HALF_W - 0.52);
        keeperState.targetY = kd.ny > 0.5 ? 0.92 : 0.16;

        const dist = Math.hypot(aimX - keeperState.targetX, aimY - keeperState.targetY);
        const saved = dist < 1.15 && Math.random() < 0.72;

        activeOutcome = {
          isUserShot: true,
          scored: !saved,
          zone: req.zone,
          keeperZone: cpuDiveKey,
          text: saved
            ? `SAVED! Keeper parried away from ${zInfo.label}!`
            : `GOAL! Curled into ${zInfo.label}!`,
        };
      } else {
        // SAVE phase: User dives to req.zone, CPU shoots at random zone
        keeperRig.setKitMode(true);
        keeperState.targetX = zInfo.nx * (GOAL_HALF_W - 0.52);
        keeperState.targetY = zInfo.ny > 0.5 ? 0.92 : 0.16;

        const cpuShotKey = ZONE_KEYS[Math.floor(Math.random() * ZONE_KEYS.length)];
        const cs = ZONES[cpuShotKey];
        const aimX = cs.nx * (GOAL_HALF_W - 0.35);
        const aimY = Math.max(0.26, cs.ny * (GOAL_H - 0.24));
        const flightTime = 0.66;
        const cpuSpin = Math.random() < 0.35 ? (Math.random() < 0.5 ? -1 : 1) : 0;
        const ax = cpuSpin * 2.8;

        ballState.vx = (aimX - 0) / flightTime - 0.5 * ax * flightTime;
        ballState.vy = (aimY - 0.22) / flightTime + 0.5 * 9.8 * flightTime;
        ballState.vz = (GOAL_Z - PENALTY_SPOT_Z) / flightTime;
        ballState.curveAccel = ax;
        ballState.spinRateY = -cpuSpin * 12;

        const dist = Math.hypot(aimX - keeperState.targetX, aimY - keeperState.targetY);
        const saved = dist < 1.25 && Math.random() < 0.78;

        activeOutcome = {
          isUserShot: false,
          scored: !saved,
          zone: cpuShotKey,
          keeperZone: req.zone,
          text: saved
            ? `WHAT A SAVE! You dived ${zInfo.label} and stopped it!`
            : `CPU SCORES! Shot went ${cs.label} (you went ${zInfo.label}).`,
        };
      }

      soundEngine.playWhistle(false);
      setTimeout(() => {
        soundEngine.playKick();
      }, 60);
    };

    simRef.current = {
      launchShot,
      resetActors,
      setKitMode: (isSave: boolean) => keeperRig.setKitMode(isSave),
    };

    // Pointer hover & tap on 3D goalmouth
    const getZoneAtPointer = (clientX: number, clientY: number): ZoneKey | null => {
      const rect = renderer.domElement.getBoundingClientRect();
      _pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      _pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(_pointerNdc, camera);
      const hits = raycaster.intersectObjects(goalRig.hitZones, false);
      if (hits.length > 0) {
        return (hits[0].object.userData.zoneKey as ZoneKey) ?? null;
      }
      return null;
    };

    const handlePointerMove = (e: PointerEvent) => {
      const now = performance.now();
      if (now - lastRaycastMs < 32) return;
      lastRaycastMs = now;

      const canAct = phaseRef.current === 'SHOOT' || phaseRef.current === 'SAVE';
      if (!canAct) {
        if (hoveredZone !== null) {
          hoveredZone = null;
          goalRig.setHoverZone(null, false);
          onHoverZoneChangeRef.current(null);
        }
        renderer.domElement.style.cursor = 'default';
        return;
      }

      const z = getZoneAtPointer(e.clientX, e.clientY);
      if (z !== hoveredZone) {
        hoveredZone = z;
        goalRig.setHoverZone(z, canAct);
        onHoverZoneChangeRef.current(z);
      }
      renderer.domElement.style.cursor = z ? 'pointer' : 'crosshair';
    };

    const handlePointerDown = (e: PointerEvent) => {
      const canAct = phaseRef.current === 'SHOOT' || phaseRef.current === 'SAVE';
      if (!canAct) return;

      const rayZone = getZoneAtPointer(e.clientX, e.clientY);
      if (rayZone) {
        onZoneTapRef.current(rayZone);
        return;
      }

      // Fallback tap-anywhere-on-pitch mapping matching prototype ergonomics
      const rect = renderer.domElement.getBoundingClientRect();
      const px = (e.clientX - rect.left) / rect.width;
      const py = (e.clientY - rect.top) / rect.height;
      const col = px < 0.34 ? 'L' : px < 0.67 ? 'C' : 'R';
      const row = py < 0.48 ? 'T' : 'B';
      onZoneTapRef.current(`${row}${col}` as ZoneKey);
    };

    renderer.domElement.addEventListener('pointermove', handlePointerMove);
    renderer.domElement.addEventListener('pointerdown', handlePointerDown);

    // Resize observer
    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    };
    window.addEventListener('resize', handleResize);

    // Animation loop with software WebGL pacing
    const clock = new THREE.Clock();
    let frameId = 0;
    let disposed = false;

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    };

    const tick = () => {
      if (disposed) return;
      const dt = Math.min(0.05, clock.getDelta());
      const elapsed = clock.elapsedTime;
      const isAnimating = phaseRef.current === 'ANIMATING';

      // Clear hover reticle while animating or game over
      if (!isAnimating && (phaseRef.current === 'SHOOT' || phaseRef.current === 'SAVE')) {
        goalRig.setHoverZone(hoveredZone, true);
      } else {
        goalRig.setHoverZone(null, false);
      }

      // Advance ball physics
      if (ballState.active) {
        ballState.x += ballState.vx * dt;
        ballState.y += ballState.vy * dt;
        ballState.vy -= 9.8 * dt;
        ballState.z += ballState.vz * dt;

        if (!ballState.inGoalNet && !ballState.deflected) {
          ballState.vx += ballState.curveAccel * dt;
        }

        // Spin football realistically
        footballRig.ballMesh.rotation.x -= Math.abs(ballState.vz) * dt * 1.1;
        footballRig.ballMesh.rotation.y += ballState.spinRateY * dt;

        // Ground bounce
        if (ballState.y < 0.22) {
          ballState.y = 0.22;
          ballState.vy = Math.abs(ballState.vy) * 0.42;
          ballState.vx *= 0.88;
          ballState.vz *= 0.88;
        }

        // Check keeper parry plane just in front of goal line (GOAL_Z + 0.38)
        if (
          !ballState.deflected &&
          !ballState.inGoalNet &&
          activeOutcome &&
          !activeOutcome.scored &&
          ballState.z <= GOAL_Z + 0.48
        ) {
          ballState.deflected = true;
          ballState.z = GOAL_Z + 0.5;
          // Parried outward & upward
          const deflectSide = ballState.x >= keeperState.targetX ? 1 : -1;
          ballState.vz = Math.abs(ballState.vz) * 0.36;
          ballState.vx = deflectSide * (4.2 + Math.random() * 2.2);
          ballState.vy = 3.2;
          ballState.curveAccel = 0;

          soundEngine.playSave();
          if (!activeOutcome.isUserShot) {
            cheerEnergy = 0.75;
          }
          if (!ballState.outcomeReported) {
            ballState.outcomeReported = true;
            onShotResolvedRef.current(activeOutcome);
          }
        }

        // Check goal line crossing when scored
        if (
          !ballState.inGoalNet &&
          !ballState.deflected &&
          activeOutcome &&
          activeOutcome.scored &&
          ballState.z <= GOAL_Z
        ) {
          ballState.inGoalNet = true;
          goalRig.triggerNetRipple(ballState.x, ballState.y, 0.72);
          soundEngine.playGoal(activeOutcome.isUserShot);
          cheerEnergy = activeOutcome.isUserShot ? 1.0 : 0.25;

          // Damp inside net
          ballState.vz *= 0.22;
          ballState.vx *= 0.35;
          ballState.curveAccel = 0;

          if (!ballState.outcomeReported) {
            ballState.outcomeReported = true;
            onShotResolvedRef.current(activeOutcome);
          }
        }

        // Keep ball inside goal net bounds once scored
        if (ballState.inGoalNet) {
          const minZ = GOAL_Z - GOAL_DEPTH + 0.35;
          if (ballState.z < minZ) {
            ballState.z = minZ;
            ballState.vz = 0;
            ballState.vx *= 0.5;
          }
          ballState.x = THREE.MathUtils.clamp(
            ballState.x,
            -GOAL_HALF_W + 0.26,
            GOAL_HALF_W - 0.26,
          );
          ballState.y = Math.min(ballState.y, GOAL_H - 0.26);
        }
      }

      footballRig.group.position.set(ballState.x, ballState.y, ballState.z);
      footballRig.updateShadowAndTrail(
        ballState.x,
        ballState.y,
        ballState.z,
        ballState.active && !ballState.inGoalNet && !ballState.deflected,
      );

      // Update articulated keeper
      keeperRig.updatePose(
        dt,
        elapsed,
        isAnimating || ballState.inGoalNet || ballState.deflected,
        keeperState.targetX,
        keeperState.targetY,
      );

      // Update net ripple & crowd cheer decay
      goalRig.updateNet(dt);
      cheerEnergy = THREE.MathUtils.damp(cheerEnergy, 0, 1.3, dt);
      stadium.update(elapsed, cheerEnergy);

      // Smooth exponential camera choreography
      const preset = cameraPresetRef.current;
      if (preset === 'striker') {
        const followX = ballState.active ? ballState.x * 0.22 : 0;
        const followZ = ballState.active ? Math.max(-3.8, -0.4 + (ballState.z - PENALTY_SPOT_Z) * 0.14) : -0.4;
        _camTargetPos.set(followX, 2.32, followZ);
        _camLookTarget.set(ballState.active ? ballState.x * 0.45 : 0, 1.35, GOAL_Z);
      } else if (preset === 'broadcast') {
        const followX = ballState.active ? 7.2 + ballState.x * 0.3 : 7.8;
        _camTargetPos.set(followX, 5.1, -1.2);
        _camLookTarget.set(
          ballState.active ? ballState.x * 0.45 : 0,
          1.15,
          ballState.active ? THREE.MathUtils.lerp(-12, GOAL_Z, 0.5) : -13.2,
        );
      } else {
        // Keeper POV inside/behind goal looking out at penalty spot
        _camTargetPos.set(0, 1.85, GOAL_Z - 2.6);
        _camLookTarget.set(
          ballState.active ? ballState.x * 0.45 : 0,
          ballState.active ? Math.max(0.6, ballState.y * 0.5) : 0.85,
          ballState.active ? Math.min(PENALTY_SPOT_Z, ballState.z) : PENALTY_SPOT_Z,
        );
      }

      const camLambda = 6.2;
      camera.position.x = THREE.MathUtils.damp(camera.position.x, _camTargetPos.x, camLambda, dt);
      camera.position.y = THREE.MathUtils.damp(camera.position.y, _camTargetPos.y, camLambda, dt);
      camera.position.z = THREE.MathUtils.damp(camera.position.z, _camTargetPos.z, camLambda, dt);

      _camCurrentLook.x = THREE.MathUtils.damp(_camCurrentLook.x, _camLookTarget.x, camLambda, dt);
      _camCurrentLook.y = THREE.MathUtils.damp(_camCurrentLook.y, _camLookTarget.y, camLambda, dt);
      _camCurrentLook.z = THREE.MathUtils.damp(_camCurrentLook.z, _camLookTarget.z, camLambda, dt);
      camera.lookAt(_camCurrentLook);

      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', handleResize);
      renderer.domElement.removeEventListener('pointermove', handlePointerMove);
      renderer.domElement.removeEventListener('pointerdown', handlePointerDown);
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);

      scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
          if (Array.isArray(obj.material)) {
            obj.material.forEach((m) => m.dispose());
          } else {
            obj.material.dispose();
          }
        }
      });

      pitchTex.dispose();
      ballTex.dispose();
      netTex.dispose();
      adTex.dispose();
      shadowTex.dispose();
      envTex.dispose();
      renderer.dispose();

      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  // Trigger shot animation when shotRequest changes
  useEffect(() => {
    if (shotRequest && simRef.current) {
      simRef.current.launchShot(shotRequest);
    }
  }, [shotRequest]);

  // Reset actors when resetSignal increments
  useEffect(() => {
    if (simRef.current) {
      simRef.current.resetActors();
    }
  }, [resetSignal]);

  // Keep keeper jersey synchronized with current SHOOT / SAVE phase when idle
  useEffect(() => {
    if (simRef.current && (phase === 'SHOOT' || phase === 'SAVE')) {
      simRef.current.setKitMode(phase === 'SAVE');
    }
  }, [phase]);

  if (webglUnsupported || contextLost) {
    return (
      <div className="relative flex h-full w-full items-center justify-center bg-[#06101b] text-slate-200">
        <div className="max-w-sm rounded-xl border border-white/10 bg-[#0b1829] p-6 text-center">
          <p className="font-display text-2xl font-bold text-white">
            {contextLost ? '3D Pitch Restoring...' : '3D WebGL Unavailable'}
          </p>
          <p className="mt-2 text-sm text-slate-400">
            {contextLost
              ? 'Graphics context interrupted. Reload or wait a moment for the stadium view to return.'
              : 'Your browser could not initialize WebGL for the 3D stadium viewport.'}
          </p>
        </div>
      </div>
    );
  }

  return <div ref={mountRef} className="h-full w-full" aria-label="3D Football Pitch Viewport" />;
}
