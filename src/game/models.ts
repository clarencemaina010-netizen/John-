import * as THREE from 'three';
import {
  GOAL_DEPTH,
  GOAL_H,
  GOAL_HALF_W,
  GOAL_Z,
  ZONE_KEYS,
  ZONES,
  ZoneKey,
} from './types';

export interface GoalRig {
  group: THREE.Group;
  hitZones: THREE.Mesh[];
  hoverReticle: THREE.Group;
  backNetMesh: THREE.Mesh;
  backNetBasePos: Float32Array;
  triggerNetRipple: (impactX: number, impactY: number, strength?: number) => void;
  updateNet: (dt: number) => void;
  setHoverZone: (zone: ZoneKey | null, active: boolean) => void;
}

export function createGoalGroup(
  netTexture: THREE.CanvasTexture,
  maxAnisotropy: number,
): GoalRig {
  const group = new THREE.Group();
  group.position.set(0, 0, GOAL_Z);

  const postMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.22,
    metalness: 0.38,
  });

  const jointMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    roughness: 0.35,
    metalness: 0.65,
  });

  const postR = 0.065;

  // 1. Left & Right Upright Posts (bottom-center grounded at y = 0)
  const uprightGeo = new THREE.CylinderGeometry(postR, postR, GOAL_H, 16);
  const leftPost = new THREE.Mesh(uprightGeo, postMat);
  leftPost.position.set(-GOAL_HALF_W, GOAL_H / 2, 0);
  leftPost.castShadow = true;
  leftPost.receiveShadow = true;
  group.add(leftPost);

  const rightPost = new THREE.Mesh(uprightGeo, postMat);
  rightPost.position.set(GOAL_HALF_W, GOAL_H / 2, 0);
  rightPost.castShadow = true;
  rightPost.receiveShadow = true;
  group.add(rightPost);

  // 2. Crossbar
  const crossbarGeo = new THREE.CylinderGeometry(postR, postR, GOAL_HALF_W * 2, 16);
  crossbarGeo.rotateZ(Math.PI / 2);
  const crossbar = new THREE.Mesh(crossbarGeo, postMat);
  crossbar.position.set(0, GOAL_H, 0);
  crossbar.castShadow = true;
  group.add(crossbar);

  // 3. Corner Elbow Caps & Base Plates
  const elbowGeo = new THREE.SphereGeometry(postR * 1.05, 14, 14);
  const leftElbow = new THREE.Mesh(elbowGeo, jointMat);
  leftElbow.position.set(-GOAL_HALF_W, GOAL_H, 0);
  const rightElbow = new THREE.Mesh(elbowGeo, jointMat);
  rightElbow.position.set(GOAL_HALF_W, GOAL_H, 0);
  group.add(leftElbow, rightElbow);

  const basePlateGeo = new THREE.CylinderGeometry(0.11, 0.12, 0.04, 14);
  const leftBase = new THREE.Mesh(basePlateGeo, jointMat);
  leftBase.position.set(-GOAL_HALF_W, 0.02, 0);
  const rightBase = new THREE.Mesh(basePlateGeo, jointMat);
  rightBase.position.set(GOAL_HALF_W, 0.02, 0);
  group.add(leftBase, rightBase);

  // 4. Back Stanchions & Ground Support Frame
  const topDepth = 0.85;
  const backTopGeo = new THREE.CylinderGeometry(0.038, 0.038, topDepth, 10);
  backTopGeo.rotateX(Math.PI / 2);
  const leftTopBar = new THREE.Mesh(backTopGeo, jointMat);
  leftTopBar.position.set(-GOAL_HALF_W, GOAL_H, -topDepth / 2);
  const rightTopBar = new THREE.Mesh(backTopGeo, jointMat);
  rightTopBar.position.set(GOAL_HALF_W, GOAL_H, -topDepth / 2);
  group.add(leftTopBar, rightTopBar);

  // Diagonal rear support struts
  const makeStrut = (xPos: number) => {
    const start = new THREE.Vector3(xPos, GOAL_H, -topDepth);
    const end = new THREE.Vector3(xPos, 0.04, -GOAL_DEPTH);
    const dir = new THREE.Vector3().subVectors(end, start);
    const len = dir.length();
    const strutGeo = new THREE.CylinderGeometry(0.032, 0.036, len, 10);
    const mesh = new THREE.Mesh(strutGeo, jointMat);
    mesh.position.copy(start).addScaledVector(dir, 0.5);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    mesh.castShadow = true;
    group.add(mesh);
  };
  makeStrut(-GOAL_HALF_W);
  makeStrut(GOAL_HALF_W);

  // Ground rear bar & side rails
  const rearGroundGeo = new THREE.CylinderGeometry(0.038, 0.038, GOAL_HALF_W * 2, 12);
  rearGroundGeo.rotateZ(Math.PI / 2);
  const rearGroundBar = new THREE.Mesh(rearGroundGeo, jointMat);
  rearGroundBar.position.set(0, 0.04, -GOAL_DEPTH);
  group.add(rearGroundBar);

  const sideGroundGeo = new THREE.CylinderGeometry(0.038, 0.038, GOAL_DEPTH, 10);
  sideGroundGeo.rotateX(Math.PI / 2);
  const leftGroundRail = new THREE.Mesh(sideGroundGeo, jointMat);
  leftGroundRail.position.set(-GOAL_HALF_W, 0.04, -GOAL_DEPTH / 2);
  const rightGroundRail = new THREE.Mesh(sideGroundGeo, jointMat);
  rightGroundRail.position.set(GOAL_HALF_W, 0.04, -GOAL_DEPTH / 2);
  group.add(leftGroundRail, rightGroundRail);

  // 5. Woven Net Panels
  const backTex = netTexture.clone();
  backTex.repeat.set(16, 6);
  backTex.anisotropy = maxAnisotropy;
  backTex.needsUpdate = true;

  const netMat = new THREE.MeshStandardMaterial({
    map: backTex,
    transparent: true,
    alphaTest: 0.15,
    side: THREE.DoubleSide,
    roughness: 0.85,
    metalness: 0.0,
    depthWrite: false,
  });

  // Back net (slanted slightly back from -topDepth to -GOAL_DEPTH, subdivided for ripple!)
  const backGeo = new THREE.PlaneGeometry(GOAL_HALF_W * 2, GOAL_H, 24, 12);
  const posAttr = backGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < posAttr.count; i++) {
    const y = posAttr.getY(i); // -GOAL_H/2 .. +GOAL_H/2
    const t = 1 - (y + GOAL_H / 2) / GOAL_H; // 0 at top, 1 at bottom
    const zOffset = -THREE.MathUtils.lerp(topDepth, GOAL_DEPTH, t);
    posAttr.setZ(i, zOffset);
  }
  backGeo.computeVertexNormals();
  const backNetBasePos = new Float32Array(posAttr.array as Float32Array);

  const backNetMesh = new THREE.Mesh(backGeo, netMat);
  backNetMesh.position.set(0, GOAL_H / 2, 0);
  group.add(backNetMesh);

  // Top roof net
  const topTex = netTexture.clone();
  topTex.repeat.set(16, 3);
  topTex.anisotropy = maxAnisotropy;
  topTex.needsUpdate = true;
  const topNetMat = netMat.clone();
  topNetMat.map = topTex;
  const topNetGeo = new THREE.PlaneGeometry(GOAL_HALF_W * 2, topDepth, 1, 1);
  topNetGeo.rotateX(Math.PI / 2);
  const topNet = new THREE.Mesh(topNetGeo, topNetMat);
  topNet.position.set(0, GOAL_H - 0.02, -topDepth / 2);
  group.add(topNet);

  // Side trapezoidal nets (left & right)
  const buildSideNet = (xPos: number) => {
    const sideTex = netTexture.clone();
    sideTex.repeat.set(5, 6);
    sideTex.anisotropy = maxAnisotropy;
    sideTex.needsUpdate = true;
    const sideMat = netMat.clone();
    sideMat.map = sideTex;

    const geo = new THREE.BufferGeometry();
    const verts = new Float32Array([
      0, 0, 0,
      0, GOAL_H, 0,
      0, GOAL_H, -topDepth,
      0, 0, -GOAL_DEPTH,
    ]);
    const uvs = new Float32Array([
      0, 0,
      0, 1,
      0.5, 1,
      1, 0,
    ]);
    geo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setIndex([0, 1, 2, 0, 2, 3]);
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, sideMat);
    mesh.position.set(xPos, 0, 0);
    group.add(mesh);
  };
  buildSideNet(-GOAL_HALF_W);
  buildSideNet(GOAL_HALF_W);

  // 6. Invisible Raycast Hit Zones on layer 1 for direct pitch/goal tapping
  const hitZones: THREE.Mesh[] = [];
  const colW = (GOAL_HALF_W * 2) / 3;
  const rowH = GOAL_H / 2;
  const hitMat = new THREE.MeshBasicMaterial({ visible: false });

  ZONE_KEYS.forEach((key) => {
    const colIdx = key[1] === 'L' ? -1 : key[1] === 'C' ? 0 : 1;
    const isTop = key[0] === 'T';
    const geo = new THREE.PlaneGeometry(colW * 1.05, rowH * 1.15);
    const mesh = new THREE.Mesh(geo, hitMat);
    mesh.position.set(
      colIdx * colW,
      isTop ? GOAL_H * 0.75 : GOAL_H * 0.25,
      0.1,
    );
    mesh.layers.set(1);
    mesh.userData.zoneKey = key;
    hitZones.push(mesh);
    group.add(mesh);
  });

  // 7. Hover Target Reticle on Goal Plane
  const hoverReticle = new THREE.Group();
  hoverReticle.visible = false;
  const ringGeo = new THREE.RingGeometry(0.32, 0.39, 32);
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0x4ade80,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
  });
  const innerDotGeo = new THREE.CircleGeometry(0.08, 16);
  const innerDot = new THREE.Mesh(innerDotGeo, ringMat);
  const outerRing = new THREE.Mesh(ringGeo, ringMat);
  hoverReticle.add(outerRing, innerDot);
  group.add(hoverReticle);

  // Net ripple state
  let rippleStrength = 0;
  let rippleX = 0;
  let rippleY = GOAL_H * 0.5;
  let rippleAge = 0;

  const triggerNetRipple = (impactX: number, impactY: number, strength = 0.55) => {
    rippleX = impactX;
    rippleY = impactY - GOAL_H / 2;
    rippleStrength = strength;
    rippleAge = 0;
  };

  const updateNet = (dt: number) => {
    if (rippleStrength <= 0.004) return;
    rippleAge += dt;
    rippleStrength *= Math.exp(-3.2 * dt);

    const pos = backGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const bx = backNetBasePos[i * 3];
      const by = backNetBasePos[i * 3 + 1];
      const bz = backNetBasePos[i * 3 + 2];

      // Pin edges attached to posts/crossbar/ground
      const edgeX = 1 - Math.pow(Math.abs(bx) / GOAL_HALF_W, 4);
      const edgeY = 1 - Math.pow(Math.abs(by) / (GOAL_H / 2), 4);
      const pin = Math.max(0, edgeX * edgeY);

      const dist = Math.hypot(bx - rippleX, by - rippleY);
      const wave = Math.exp(-dist * 0.65) * Math.sin(rippleAge * 22 - dist * 2.5);
      const push = Math.exp(-dist * 0.7) * 0.65;
      pos.setZ(i, bz - pin * rippleStrength * (push + wave * 0.45));
    }
    pos.needsUpdate = true;
  };

  const setHoverZone = (zone: ZoneKey | null, active: boolean) => {
    if (!zone || !active) {
      hoverReticle.visible = false;
      return;
    }
    const zInfo = ZONES[zone];
    hoverReticle.visible = true;
    hoverReticle.position.set(
      zInfo.nx * (GOAL_HALF_W - 0.35),
      Math.max(0.28, zInfo.ny * (GOAL_H - 0.25)),
      0.08,
    );
  };

  return {
    group,
    hitZones,
    hoverReticle,
    backNetMesh,
    backNetBasePos,
    triggerNetRipple,
    updateNet,
    setHoverZone,
  };
}

export interface GoalkeeperRig {
  root: THREE.Group;
  setKitMode: (isUserKeeper: boolean) => void;
  resetPose: () => void;
  updatePose: (
    dt: number,
    elapsed: number,
    isAnimating: boolean,
    targetX: number,
    targetY: number,
  ) => void;
  getPosition: (out: THREE.Vector3) => void;
}

export function createGoalkeeperGroup(contactShadowTex: THREE.CanvasTexture): GoalkeeperRig {
  const root = new THREE.Group();
  root.position.set(0, 0, GOAL_Z + 0.38);

  // Contact shadow grounded at y = 0.02
  const shadowMat = new THREE.MeshBasicMaterial({
    map: contactShadowTex,
    transparent: true,
    opacity: 0.52,
    depthWrite: false,
  });
  const shadowPlane = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.1), shadowMat);
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.set(0, 0.02, 0);
  root.add(shadowPlane);

  // Body pivot for diving tilts & leaps (sits at pelvis center)
  const bodyPivot = new THREE.Group();
  bodyPivot.position.set(0, 0.96, 0);
  root.add(bodyPivot);

  // Materials with varied PBR roughness/metalness
  const jerseyMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    roughness: 0.78,
    metalness: 0.04,
  });
  const stripeMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.72,
    metalness: 0.05,
  });
  const shortsMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.75,
    metalness: 0.05,
  });
  const skinMat = new THREE.MeshStandardMaterial({
    color: 0xe8b896,
    roughness: 0.58,
    metalness: 0.0,
  });
  const hairMat = new THREE.MeshStandardMaterial({
    color: 0x1e1b18,
    roughness: 0.88,
    metalness: 0.02,
  });
  const gloveMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.34,
    metalness: 0.08,
  });
  const gloveTrimMat = new THREE.MeshStandardMaterial({
    color: 0x22c55e,
    roughness: 0.38,
    metalness: 0.1,
  });
  const bootMat = new THREE.MeshStandardMaterial({
    color: 0x111827,
    roughness: 0.42,
    metalness: 0.18,
  });

  // 1. Pelvis / Shorts block
  const pelvis = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.22, 0.26), shortsMat);
  pelvis.castShadow = true;
  bodyPivot.add(pelvis);

  // 2. Torso + Collar + Chest Stripe
  const torsoGroup = new THREE.Group();
  torsoGroup.position.set(0, 0.12, 0);
  bodyPivot.add(torsoGroup);

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.58, 0.28), jerseyMat);
  torso.position.set(0, 0.29, 0);
  torso.castShadow = true;
  torsoGroup.add(torso);

  const chestBand = new THREE.Mesh(new THREE.BoxGeometry(0.53, 0.12, 0.29), stripeMat);
  chestBand.position.set(0, 0.36, 0);
  torsoGroup.add(chestBand);

  // 3. Head + Neck + Hair
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.62, 0);
  torsoGroup.add(headGroup);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.085, 0.1, 12), skinMat);
  neck.position.set(0, 0.04, 0);
  headGroup.add(neck);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.145, 18, 16), skinMat);
  head.position.set(0, 0.2, 0);
  head.castShadow = true;
  headGroup.add(head);

  const hair = new THREE.Mesh(
    new THREE.SphereGeometry(0.152, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.58),
    hairMat,
  );
  hair.position.set(0, 0.21, -0.01);
  headGroup.add(hair);

  // 4. Arms + Padded Gloves
  const makeArm = (side: -1 | 1) => {
    const armPivot = new THREE.Group();
    armPivot.position.set(side * 0.32, 0.52, 0);

    const upperArm = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.068, 0.24, 6, 10),
      jerseyMat,
    );
    upperArm.position.set(0, -0.15, 0);
    upperArm.castShadow = true;
    armPivot.add(upperArm);

    const forearm = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.056, 0.24, 6, 10),
      skinMat,
    );
    forearm.position.set(0, -0.42, 0.04);
    forearm.rotation.x = -0.25;
    forearm.castShadow = true;
    armPivot.add(forearm);

    const glove = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.17, 0.09), gloveMat);
    glove.position.set(0, -0.62, 0.08);
    glove.castShadow = true;
    armPivot.add(glove);

    const wristStrap = new THREE.Mesh(
      new THREE.BoxGeometry(0.135, 0.045, 0.095),
      gloveTrimMat,
    );
    wristStrap.position.set(0, -0.53, 0.07);
    armPivot.add(wristStrap);

    torsoGroup.add(armPivot);
    return armPivot;
  };

  const leftArmPivot = makeArm(-1);
  const rightArmPivot = makeArm(1);

  // 5. Legs + Socks + Cleats
  const makeLeg = (side: -1 | 1) => {
    const legPivot = new THREE.Group();
    legPivot.position.set(side * 0.14, -0.06, 0);

    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.088, 0.28, 6, 10), shortsMat);
    thigh.position.set(0, -0.19, 0);
    thigh.castShadow = true;
    legPivot.add(thigh);

    const shin = new THREE.Mesh(new THREE.CapsuleGeometry(0.068, 0.34, 6, 10), jerseyMat);
    shin.position.set(0, -0.55, 0);
    shin.castShadow = true;
    legPivot.add(shin);

    const cleat = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.1, 0.26), bootMat);
    cleat.position.set(0, -0.82, 0.05);
    cleat.castShadow = true;
    legPivot.add(cleat);

    bodyPivot.add(legPivot);
    return legPivot;
  };

  const leftLegPivot = makeLeg(-1);
  const rightLegPivot = makeLeg(1);

  // Keeper kinematic state
  let currentX = 0;
  let currentY = 0;
  let diveRoll = 0;

  const setKitMode = (isUserKeeper: boolean) => {
    if (isUserKeeper) {
      jerseyMat.color.setHex(0x0ea5e9); // Electric Sky Blue when player defends
      gloveTrimMat.color.setHex(0x38bdf8);
    } else {
      jerseyMat.color.setHex(0xfacc15); // Championship Gold when CPU defends
      gloveTrimMat.color.setHex(0x22c55e);
    }
  };

  const resetPose = () => {
    currentX = 0;
    currentY = 0;
    diveRoll = 0;
    root.position.set(0, 0, GOAL_Z + 0.38);
    bodyPivot.position.set(0, 0.96, 0);
    bodyPivot.rotation.set(0, 0, 0);
    torsoGroup.rotation.set(0, 0, 0);
    leftArmPivot.rotation.set(-0.45, 0, -0.45);
    rightArmPivot.rotation.set(-0.45, 0, 0.45);
    leftLegPivot.rotation.set(0, 0, -0.14);
    rightLegPivot.rotation.set(0, 0, 0.14);
    shadowPlane.position.set(0, 0.02, 0);
    shadowPlane.scale.set(1, 1, 1);
  };

  const updatePose = (
    dt: number,
    elapsed: number,
    isAnimating: boolean,
    targetX: number,
    targetY: number,
  ) => {
    if (isAnimating) {
      const k = 1 - Math.exp(-9.5 * dt);
      currentX = THREE.MathUtils.lerp(currentX, targetX, k);
      currentY = THREE.MathUtils.lerp(currentY, targetY, k);

      // Dive angle proportional to horizontal reach
      const desiredRoll = THREE.MathUtils.clamp(-targetX * 0.48, -1.25, 1.25);
      diveRoll = THREE.MathUtils.lerp(diveRoll, desiredRoll, k);

      root.position.x = currentX;
      bodyPivot.position.y = 0.96 + currentY * 0.65;
      bodyPivot.rotation.z = diveRoll;
      bodyPivot.rotation.x = 0.12;

      // Stretch arms up/out toward the dive direction
      const armReach = Math.min(1, Math.abs(targetX) * 0.55 + targetY * 0.4);
      leftArmPivot.rotation.set(-0.8 - armReach * 1.4, 0, -0.35 - armReach * 0.35);
      rightArmPivot.rotation.set(-0.8 - armReach * 1.4, 0, 0.35 + armReach * 0.35);
      leftLegPivot.rotation.set(0, 0, -0.22 - armReach * 0.2);
      rightLegPivot.rotation.set(0, 0, 0.22 + armReach * 0.2);

      // Keep contact shadow anchored on pitch below keeper
      shadowPlane.position.y = 0.02;
      const heightFade = Math.max(0.55, 1 - currentY * 0.35);
      shadowPlane.scale.set(1.25 * heightFade, heightFade, 1);
      shadowMat.opacity = 0.5 * heightFade;
    } else {
      // Alert goalkeeper ready stance (subtle side-to-side bounce)
      const sway = Math.sin(elapsed * 3.4) * 0.14;
      const bounce = Math.abs(Math.sin(elapsed * 6.8)) * 0.045;
      currentX = THREE.MathUtils.lerp(currentX, sway, 1 - Math.exp(-6 * dt));
      currentY = THREE.MathUtils.lerp(currentY, 0, 1 - Math.exp(-8 * dt));
      diveRoll = THREE.MathUtils.lerp(diveRoll, 0, 1 - Math.exp(-8 * dt));

      root.position.x = currentX;
      bodyPivot.position.y = 0.93 + bounce;
      bodyPivot.rotation.set(0.14, 0, diveRoll);
      torsoGroup.rotation.set(0.12, 0, 0);

      leftArmPivot.rotation.set(-0.65, 0, -0.58 + Math.sin(elapsed * 3.4) * 0.06);
      rightArmPivot.rotation.set(-0.65, 0, 0.58 - Math.sin(elapsed * 3.4) * 0.06);
      leftLegPivot.rotation.set(-0.18, 0, -0.2);
      rightLegPivot.rotation.set(-0.18, 0, 0.2);

      shadowPlane.scale.set(1, 1, 1);
      shadowMat.opacity = 0.52;
    }
  };

  const getPosition = (out: THREE.Vector3) => {
    out.set(root.position.x, bodyPivot.position.y, root.position.z);
  };

  resetPose();

  return {
    root,
    setKitMode,
    resetPose,
    updatePose,
    getPosition,
  };
}

export interface FootballRig {
  group: THREE.Group;
  ballMesh: THREE.Mesh;
  shadowMesh: THREE.Mesh;
  trailMesh: THREE.InstancedMesh;
  updateShadowAndTrail: (x: number, y: number, z: number, recordTrail: boolean) => void;
  clearTrail: () => void;
}

export function createFootballGroup(
  ballTexture: THREE.CanvasTexture,
  contactShadowTex: THREE.CanvasTexture,
  scene: THREE.Scene,
): FootballRig {
  const group = new THREE.Group();

  const ballMat = new THREE.MeshPhysicalMaterial({
    map: ballTexture,
    roughness: 0.36,
    metalness: 0.04,
    clearcoat: 0.35,
    clearcoatRoughness: 0.28,
  });

  const ballGeo = new THREE.SphereGeometry(0.22, 32, 24);
  const ballMesh = new THREE.Mesh(ballGeo, ballMat);
  ballMesh.castShadow = true;
  ballMesh.receiveShadow = true;
  group.add(ballMesh);

  // Subtle brass valve ring detail
  const valveMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.5,
    metalness: 0.4,
  });
  const valve = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.01, 10), valveMat);
  valve.position.set(0, 0.218, 0);
  ballMesh.add(valve);

  // Ground contact shadow placed in world scene
  const shadowMat = new THREE.MeshBasicMaterial({
    map: contactShadowTex,
    transparent: true,
    opacity: 0.6,
    depthWrite: false,
  });
  const shadowMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.64, 0.64), shadowMat);
  shadowMesh.rotation.x = -Math.PI / 2;
  shadowMesh.position.set(0, 0.02, 0);
  scene.add(shadowMesh);

  // Trajectory comet trail (InstancedMesh of 24 translucent air-wake rings)
  const TRAIL_COUNT = 24;
  const trailGeo = new THREE.SphereGeometry(0.08, 10, 8);
  const trailMat = new THREE.MeshBasicMaterial({
    color: 0x86efac,
    transparent: true,
    opacity: 0.38,
    depthWrite: false,
  });
  const trailMesh = new THREE.InstancedMesh(trailGeo, trailMat, TRAIL_COUNT);
  trailMesh.frustumCulled = false;
  scene.add(trailMesh);

  const trailPoints: THREE.Vector3[] = Array.from(
    { length: TRAIL_COUNT },
    () => new THREE.Vector3(0, -10, 0),
  );
  let trailHead = 0;
  let trailActiveCount = 0;
  const dummy = new THREE.Object3D();

  const clearTrail = () => {
    trailActiveCount = 0;
    trailHead = 0;
    for (let i = 0; i < TRAIL_COUNT; i++) {
      dummy.position.set(0, -10, 0);
      dummy.scale.setScalar(0.001);
      dummy.updateMatrix();
      trailMesh.setMatrixAt(i, dummy.matrix);
    }
    trailMesh.instanceMatrix.needsUpdate = true;
  };

  const updateShadowAndTrail = (x: number, y: number, z: number, recordTrail: boolean) => {
    shadowMesh.position.set(x, 0.02, z);
    const heightScale = THREE.MathUtils.clamp(1 + (y - 0.22) * 0.45, 0.85, 2.2);
    const heightAlpha = THREE.MathUtils.clamp(0.62 - (y - 0.22) * 0.16, 0.14, 0.62);
    shadowMesh.scale.setScalar(heightScale);
    shadowMat.opacity = heightAlpha;

    if (recordTrail) {
      trailPoints[trailHead].set(x, y, z);
      trailHead = (trailHead + 1) % TRAIL_COUNT;
      trailActiveCount = Math.min(TRAIL_COUNT, trailActiveCount + 1);

      for (let i = 0; i < TRAIL_COUNT; i++) {
        if (i >= trailActiveCount) {
          dummy.position.set(0, -10, 0);
          dummy.scale.setScalar(0.001);
        } else {
          // Age from newest (0) to oldest (trailActiveCount - 1)
          const idx = (trailHead - 1 - i + TRAIL_COUNT) % TRAIL_COUNT;
          const ageNorm = 1 - i / TRAIL_COUNT;
          dummy.position.copy(trailPoints[idx]);
          dummy.scale.setScalar(ageNorm * 0.85);
        }
        dummy.updateMatrix();
        trailMesh.setMatrixAt(i, dummy.matrix);
      }
      trailMesh.instanceMatrix.needsUpdate = true;
    }
  };

  clearTrail();

  return {
    group,
    ballMesh,
    shadowMesh,
    trailMesh,
    updateShadowAndTrail,
    clearTrail,
  };
}

export interface StadiumController {
  update: (elapsed: number, cheerEnergy: number) => void;
}

export function createStadiumEnvironment(
  scene: THREE.Scene,
  pitchTexture: THREE.CanvasTexture,
  adTexture: THREE.CanvasTexture,
): StadiumController {
  // 1. Extended outer stadium apron so horizon blends naturally into fog
  const outerGroundMat = new THREE.MeshStandardMaterial({
    color: 0x0b2217,
    roughness: 0.95,
    metalness: 0.0,
  });
  const outerGround = new THREE.Mesh(new THREE.PlaneGeometry(280, 280), outerGroundMat);
  outerGround.rotation.x = -Math.PI / 2;
  outerGround.position.set(0, -0.02, 0);
  outerGround.receiveShadow = true;
  scene.add(outerGround);

  // 2. Mowed & chalk-lined turf pitch
  const pitchMat = new THREE.MeshStandardMaterial({
    map: pitchTexture,
    roughness: 0.88,
    metalness: 0.0,
  });
  const pitch = new THREE.Mesh(new THREE.PlaneGeometry(68, 60), pitchMat);
  pitch.rotation.x = -Math.PI / 2;
  pitch.position.set(0, 0, 5); // Covers Z: -25 .. +35
  pitch.receiveShadow = true;
  scene.add(pitch);

  // 3. Perimeter Advertising Boards (North behind goal, East, West)
  const boardTexNorth = adTexture.clone();
  boardTexNorth.repeat.set(3, 1);
  boardTexNorth.needsUpdate = true;
  const boardMatNorth = new THREE.MeshStandardMaterial({
    map: boardTexNorth,
    emissive: 0x1e293b,
    emissiveMap: boardTexNorth,
    emissiveIntensity: 0.55,
    roughness: 0.4,
  });

  const northBoard = new THREE.Mesh(new THREE.BoxGeometry(66, 1.15, 0.35), boardMatNorth);
  northBoard.position.set(0, 0.575, -22.5);
  northBoard.castShadow = true;
  scene.add(northBoard);

  const sideBoardMat = new THREE.MeshStandardMaterial({
    map: adTexture,
    emissive: 0x1e293b,
    emissiveMap: adTexture,
    emissiveIntensity: 0.45,
    roughness: 0.4,
  });
  const westBoard = new THREE.Mesh(new THREE.BoxGeometry(0.35, 1.15, 56), sideBoardMat);
  westBoard.position.set(-34.5, 0.575, 5);
  const eastBoard = new THREE.Mesh(new THREE.BoxGeometry(0.35, 1.15, 56), sideBoardMat);
  eastBoard.position.set(34.5, 0.575, 5);
  scene.add(westBoard, eastBoard);

  // 4. Tiered Concrete Grandstands (North bowl + East/West wings)
  const concreteMat = new THREE.MeshStandardMaterial({
    color: 0x162235,
    roughness: 0.85,
    metalness: 0.08,
  });
  const fasciaMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.7,
    metalness: 0.2,
  });

  const buildStandTier = (
    w: number,
    d: number,
    x: number,
    y: number,
    z: number,
    rotY = 0,
  ) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, 1.4, d), concreteMat);
    mesh.position.set(x, y, z);
    mesh.rotation.y = rotY;
    mesh.receiveShadow = true;
    scene.add(mesh);
  };

  // North main stand behind the goal (6 stepped tiers)
  for (let t = 0; t < 6; t++) {
    buildStandTier(78, 3.2, 0, 1.1 + t * 1.35, -26 - t * 2.8);
  }
  // North roof canopy
  const roof = new THREE.Mesh(new THREE.BoxGeometry(80, 0.6, 16), fasciaMat);
  roof.position.set(0, 14.5, -34);
  roof.rotation.x = 0.08;
  scene.add(roof);

  // East & West stands
  for (let t = 0; t < 5; t++) {
    buildStandTier(3.2, 62, -38 - t * 2.8, 1.1 + t * 1.35, 5);
    buildStandTier(3.2, 62, 38 + t * 2.8, 1.1 + t * 1.35, 5);
  }

  // 5. Instanced Stadium Crowd (~1,260 varied spectator silhouettes)
  const crowdGeo = new THREE.CapsuleGeometry(0.22, 0.42, 4, 6);
  const crowdMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.82,
    metalness: 0.02,
  });

  const crowdPositions: { x: number; y: number; z: number; phase: number }[] = [];
  const palette = [
    new THREE.Color(0x16a34a),
    new THREE.Color(0xf8fafc),
    new THREE.Color(0x0284c7),
    new THREE.Color(0xfacc15),
    new THREE.Color(0xef4444),
    new THREE.Color(0x334155),
    new THREE.Color(0x94a3b8),
  ];

  // North stand spectators
  for (let t = 0; t < 6; t++) {
    const y = 2.15 + t * 1.35;
    const z = -25.4 - t * 2.8;
    for (let x = -35; x <= 35; x += 0.92) {
      if (Math.random() < 0.86) {
        crowdPositions.push({
          x: x + (Math.random() - 0.5) * 0.25,
          y,
          z: z + (Math.random() - 0.5) * 0.25,
          phase: Math.random() * Math.PI * 2,
        });
      }
    }
  }
  // Side stand spectators
  for (let t = 0; t < 4; t++) {
    const y = 2.15 + t * 1.35;
    const offset = 37.6 + t * 2.8;
    for (let z = -20; z <= 22; z += 1.25) {
      if (Math.random() < 0.8) {
        crowdPositions.push({ x: -offset, y, z, phase: Math.random() * Math.PI * 2 });
      }
      if (Math.random() < 0.8) {
        crowdPositions.push({ x: offset, y, z, phase: Math.random() * Math.PI * 2 });
      }
    }
  }

  const crowdMesh = new THREE.InstancedMesh(crowdGeo, crowdMat, crowdPositions.length);
  const dummy = new THREE.Object3D();
  crowdPositions.forEach((p, idx) => {
    dummy.position.set(p.x, p.y, p.z);
    const scale = 0.88 + Math.random() * 0.26;
    dummy.scale.set(scale, scale, scale);
    dummy.updateMatrix();
    crowdMesh.setMatrixAt(idx, dummy.matrix);
    crowdMesh.setColorAt(idx, palette[Math.floor(Math.random() * palette.length)]);
  });
  crowdMesh.instanceMatrix.needsUpdate = true;
  if (crowdMesh.instanceColor) crowdMesh.instanceColor.needsUpdate = true;
  crowdMesh.computeBoundingSphere();
  scene.add(crowdMesh);

  // 6. Four Composite Stadium Floodlight Towers
  const mastMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.45,
    metalness: 0.72,
  });
  const lampHeadMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xfff7ed,
    emissiveIntensity: 2.2,
    roughness: 0.2,
  });

  const buildFloodlightTower = (x: number, z: number) => {
    const tower = new THREE.Group();
    tower.position.set(x, 0, z);
    tower.lookAt(0, 0, -10);

    const base = new THREE.Mesh(new THREE.BoxGeometry(1.8, 2.2, 1.8), concreteMat);
    base.position.set(0, 1.1, 0);
    tower.add(base);

    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.62, 26, 12), mastMat);
    pole.position.set(0, 14, 0);
    tower.add(pole);

    const headRack = new THREE.Mesh(new THREE.BoxGeometry(5.6, 2.6, 0.65), mastMat);
    headRack.position.set(0, 27, 0.3);
    headRack.rotation.x = 0.32;
    tower.add(headRack);

    // 3 rows x 4 lamp pods
    for (let r = -1; r <= 1; r++) {
      for (let c = -1.5; c <= 1.5; c += 1) {
        const bulb = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.58, 0.2), lampHeadMat);
        bulb.position.set(c * 1.25, 27 + r * 0.72, 0.65);
        bulb.rotation.x = 0.32;
        tower.add(bulb);
      }
    }
    scene.add(tower);
  };

  buildFloodlightTower(-42, -32);
  buildFloodlightTower(42, -32);
  buildFloodlightTower(-42, 26);
  buildFloodlightTower(42, 26);

  // 7. Corner Flags
  const flags: THREE.Mesh[] = [];
  const flagPoleMat = new THREE.MeshStandardMaterial({ color: 0xfef08a, roughness: 0.4 });
  const flagClothMat = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    roughness: 0.7,
    side: THREE.DoubleSide,
  });

  [-32, 32].forEach((fx) => {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.5, 8), flagPoleMat);
    pole.position.set(fx, 0.75, GOAL_Z);
    scene.add(pole);

    const pennant = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.34), flagClothMat);
    pennant.position.set(fx + (fx < 0 ? 0.26 : -0.26), 1.32, GOAL_Z);
    scene.add(pennant);
    flags.push(pennant);
  });

  const update = (elapsed: number, cheerEnergy: number) => {
    // Gentle corner flag flutter
    flags.forEach((f, idx) => {
      f.rotation.y = Math.sin(elapsed * 4.5 + idx) * 0.25;
    });

    // Subtle crowd sway or celebratory jump on goal
    const amplitude = 0.04 + cheerEnergy * 0.38;
    const speed = 2.2 + cheerEnergy * 9.5;
    if (cheerEnergy > 0.01) {
      for (let i = 0; i < crowdPositions.length; i++) {
        const p = crowdPositions[i];
        const jump = Math.abs(Math.sin(elapsed * speed + p.phase)) * amplitude;
        dummy.position.set(p.x, p.y + jump, p.z);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        crowdMesh.setMatrixAt(i, dummy.matrix);
      }
      crowdMesh.instanceMatrix.needsUpdate = true;
    }
  };

  return { update };
}
