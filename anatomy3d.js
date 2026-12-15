// === SCULPTED 3D ANATOMICAL ATLAS RIG ===
window.createISTDPAnatomyRig = function(THREE, mannequinGroup, skinMat, muscleMat, visceralMat, visceralOpacity) {
  const state = { visceralOpacity };
  const boneMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, transparent: true, opacity: 0.72, roughness: 0.35 });
  const organHeartMat = new THREE.MeshStandardMaterial({ color: 0xe11d48, emissive: 0x881337, emissiveIntensity: 0.35, transparent: true, opacity: state.visceralOpacity, roughness: 0.3 });
  const organStomachMat = new THREE.MeshStandardMaterial({ color: 0xd97706, emissive: 0x78350f, emissiveIntensity: 0.25, transparent: true, opacity: state.visceralOpacity, roughness: 0.4 });
  const organBrainMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0369a1, emissiveIntensity: 0.3, transparent: true, opacity: state.visceralOpacity, roughness: 0.35 });

  function makeLatheLimb(radii, height, segs = 18) {
    const pts = radii.map((r, i) => new THREE.Vector2(r, (i / (radii.length - 1) - 0.5) * height));
    return new THREE.LatheGeometry(pts, segs);
  }

  // Spine Pivot (supports physical slump & upright surge)
  const spinePivot = new THREE.Group();
  spinePivot.position.set(0, 0.35, 0);
  mannequinGroup.add(spinePivot);

  // Articulated Spine Vertebrae (12 segments)
  for (let i = 0; i < 12; i++) {
    const v = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.04, 0.055, 12), boneMat);
    v.position.set(0, 0.05 + i * 0.088, -0.10 - Math.sin((i / 11) * Math.PI) * 0.03);
    spinePivot.add(v);
  }

  // Pelvis & Abdomen Shell
  const pelvis = new THREE.Mesh(makeLatheLimb([0.22, 0.24, 0.21, 0.19], 0.24), skinMat);
  pelvis.position.set(0, -0.06, 0);
  spinePivot.add(pelvis);

  const abdomenMesh = new THREE.Mesh(makeLatheLimb([0.20, 0.21, 0.23, 0.25], 0.44), muscleMat);
  abdomenMesh.position.set(0, 0.22, 0);
  spinePivot.add(abdomenMesh);

  // Ribcage & Sternum (expands physically on sighing & rage)
  const chestMesh = new THREE.Group();
  chestMesh.position.set(0, 0.66, 0);
  spinePivot.add(chestMesh);

  const sternum = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.36, 0.03), boneMat);
  sternum.position.set(0, 0.02, 0.16);
  chestMesh.add(sternum);

  for (let r = 0; r < 7; r++) {
    const yOff = 0.18 - r * 0.055;
    const w = 0.19 + Math.sin((r / 6) * Math.PI * 0.85) * 0.07;
    [-1, 1].forEach(side => {
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.02, yOff + 0.02, -0.10),
        new THREE.Vector3(side * w, yOff, 0.0),
        new THREE.Vector3(side * 0.03, yOff - 0.02, 0.155)
      ]);
      const rib = new THREE.Mesh(new THREE.TubeGeometry(curve, 16, 0.013, 8, false), boneMat);
      chestMesh.add(rib);
    });
  }

  // Translucent Outer Torso Muscle Contour
  const torsoShell = new THREE.Mesh(makeLatheLimb([0.22, 0.26, 0.30, 0.27], 0.54), muscleMat);
  chestMesh.add(torsoShell);

  // Diaphragm Dome (N12)
  const diaphragmMesh = new THREE.Mesh(new THREE.SphereGeometry(0.21, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.45), visceralMat);
  diaphragmMesh.position.set(0, 0.42, 0);
  diaphragmMesh.scale.set(1.0, 0.45, 0.78);
  spinePivot.add(diaphragmMesh);

  // Sculpted Heart (N18) - Double-beat physics
  const heartMesh = new THREE.Group();
  heartMesh.position.set(0.055, 0.67, 0.05);
  const hLeft = new THREE.Mesh(new THREE.SphereGeometry(0.055, 16, 16), organHeartMat);
  hLeft.scale.set(0.85, 1.25, 0.85);
  const hRight = new THREE.Mesh(new THREE.SphereGeometry(0.045, 16, 16), organHeartMat);
  hRight.position.set(-0.04, 0.02, 0);
  heartMesh.add(hLeft, hRight);
  spinePivot.add(heartMesh);

  // Sculpted J-Shaped Stomach (N19)
  const stomachCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.01, 0.52, 0.02),
    new THREE.Vector3(0.09, 0.42, 0.05),
    new THREE.Vector3(0.08, 0.33, 0.06),
    new THREE.Vector3(0.01, 0.34, 0.05)
  ]);
  const stomachMesh = new THREE.Mesh(new THREE.TubeGeometry(stomachCurve, 20, 0.048, 12, false), organStomachMat);
  spinePivot.add(stomachMesh);

  // Coiled Intestines (N20)
  const gutCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.08, 0.25, 0.04),
    new THREE.Vector3(0.08, 0.22, 0.06),
    new THREE.Vector3(-0.09, 0.16, 0.05),
    new THREE.Vector3(0.09, 0.12, 0.05),
    new THREE.Vector3(0.0, 0.07, 0.04)
  ]);
  const intestineMesh = new THREE.Mesh(new THREE.TubeGeometry(gutCurve, 32, 0.032, 10, false), visceralMat);
  spinePivot.add(intestineMesh);

  // Neck, Head, Jaw (N07) & Bi-Hemispheric Brain (N24)
  const neckPivot = new THREE.Group();
  neckPivot.position.set(0, 0.94, 0);
  spinePivot.add(neckPivot);

  const neckMesh = new THREE.Mesh(makeLatheLimb([0.10, 0.08, 0.085], 0.22), muscleMat);
  neckMesh.position.set(0, 0.08, 0);
  neckPivot.add(neckMesh);

  const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.205, 24, 24), skinMat);
  cranium.position.set(0, 0.28, 0.01);
  cranium.scale.set(0.92, 1.08, 1.0);
  neckPivot.add(cranium);

  const jawMesh = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.09, 0.15), skinMat);
  jawMesh.position.set(0, 0.17, 0.06);
  neckPivot.add(jawMesh);

  const brainL = new THREE.Mesh(new THREE.SphereGeometry(0.095, 16, 16), organBrainMat);
  brainL.position.set(-0.055, 0.31, 0.0);
  brainL.scale.set(0.85, 0.95, 1.25);
  const brainR = new THREE.Mesh(new THREE.SphereGeometry(0.095, 16, 16), organBrainMat);
  brainR.position.set(0.055, 0.31, 0.0);
  brainR.scale.set(0.85, 0.95, 1.25);
  neckPivot.add(brainL, brainR);

  // Articulated Shoulders & Contoured Arms (N01, N02, N03, N04, N09)
  const shoulderPivotL = new THREE.Group();
  shoulderPivotL.position.set(-0.31, 0.84, 0);
  spinePivot.add(shoulderPivotL);
  const shoulderPivotR = new THREE.Group();
  shoulderPivotR.position.set(0.31, 0.84, 0);
  spinePivot.add(shoulderPivotR);

  [ [shoulderPivotL, -1], [shoulderPivotR, 1] ].forEach(([piv, s]) => {
    const deltoid = new THREE.Mesh(new THREE.SphereGeometry(0.095, 14, 14), muscleMat);
    const upperArm = new THREE.Mesh(makeLatheLimb([0.055, 0.072, 0.082, 0.07], 0.42), muscleMat);
    upperArm.position.set(s * 0.09, -0.20, 0);
    upperArm.rotation.z = s * -0.22;
    const forearm = new THREE.Mesh(makeLatheLimb([0.042, 0.058, 0.065, 0.052], 0.40), muscleMat);
    forearm.position.set(s * 0.21, -0.55, 0.05);
    forearm.rotation.z = s * -0.14;
    forearm.rotation.x = -0.18;
    const hand = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.11, 0.04), skinMat);
    hand.position.set(s * 0.25, -0.79, 0.10);
    piv.add(deltoid, upperArm, forearm, hand);
  });

  // Contoured Lower Limbs (N15, N16, N17)
  [-1, 1].forEach(s => {
    const thigh = new THREE.Mesh(makeLatheLimb([0.078, 0.105, 0.118, 0.108], 0.56), muscleMat);
    thigh.position.set(s * 0.16, -0.05, 0);
    mannequinGroup.add(thigh);
    const calf = new THREE.Mesh(makeLatheLimb([0.048, 0.068, 0.082, 0.065], 0.54), muscleMat);
    calf.position.set(s * 0.16, -0.58, 0);
    mannequinGroup.add(calf);
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.07, 0.24), skinMat);
    foot.position.set(s * 0.16, -0.88, 0.06);
    mannequinGroup.add(foot);
  });


  return {
    spinePivot, chestMesh, diaphragmMesh, heartMesh, stomachMesh,
    intestineMesh, neckPivot, shoulderPivotL, shoulderPivotR
  };
};
