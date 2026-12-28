import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  ArrowLeft,
  Compass,
  Layers,
  Map as MapIcon,
  Mountain,
  RotateCcw,
  Search,
} from 'lucide-react';
import { ILOILO_MAP_LGUS, IloiloMapLgu } from '../data/iloiloMapPaths';
import { Municipality, User } from '../types';
import {
  DISTRICT_PALETTES,
  IloiloDistrictMap,
  normalizeIloiloLguName,
} from './IloiloDistrictMap';
import {
  BuiltLguRelief,
  MAX_ELEVATION_METERS,
  buildIloiloContourLinesGeometry,
  buildLguReliefGeometry,
  svgToWorldXZ,
} from '../utils/iloiloTopography';

interface IloiloTopographicMap3DProps {
  municipalities: Municipality[];
  users: User[];
  selectedLguPsgc: string | null;
  onSelectLgu: (lgu: IloiloMapLgu) => void;
  onClearSelectedLgu?: () => void;
  selectedDistrictScope?: string;
  onSelectDistrictScope?: (district: string) => void;
  onSelectProvinceScope?: () => void;
  lockedDistrict?: string | null;
  sizeVariant?: 'login' | 'stats';
  twoStepMapMode?: boolean;
  topLeftOverlay?: React.ReactNode;
  bottomRightOverlay?: React.ReactNode;
  onSwitchTo2D?: () => void;
}

type TerrainColorMode = 'topographic' | 'district';

const MUNICIPAL_RELIEF_TINTS = [
  '#38bdf8',
  '#fb923c',
  '#34d399',
  '#a78bfa',
  '#fb7185',
  '#facc15',
  '#2dd4bf',
  '#a3e635',
  '#818cf8',
  '#e879f9',
  '#f59e0b',
];

const MUNICIPAL_TINT_BY_PSGC: Record<string, string> = (() => {
  const byDistrict = new Map<string, IloiloMapLgu[]>();
  for (const lgu of ILOILO_MAP_LGUS) {
    if (!lgu.isProvinceLgu) continue;
    const list = byDistrict.get(lgu.district) || [];
    list.push(lgu);
    byDistrict.set(lgu.district, list);
  }
  const out: Record<string, string> = {};
  for (const list of byDistrict.values()) {
    list.forEach((lgu, idx) => {
      out[lgu.psgc] = MUNICIPAL_RELIEF_TINTS[idx % MUNICIPAL_RELIEF_TINTS.length];
    });
  }
  return out;
})();

const DISTRICT_LABEL_ANCHORS: Array<{
  district: string;
  shortLabel: string;
  svgX: number;
  svgY: number;
  elevationHint: number;
}> = [
  {
    district: '1st Congressional District',
    shortLabel: '1st District',
    svgX: 162,
    svgY: 545,
    elevationHint: 1.05,
  },
  {
    district: '2nd Congressional District',
    shortLabel: '2nd District',
    svgX: 282,
    svgY: 468,
    elevationHint: 0.72,
  },
  {
    district: '3rd Congressional District',
    shortLabel: '3rd District',
    svgX: 292,
    svgY: 342,
    elevationHint: 1.55,
  },
  {
    district: '4th Congressional District',
    shortLabel: '4th District',
    svgX: 405,
    svgY: 360,
    elevationHint: 0.78,
  },
  {
    district: '5th Congressional District',
    shortLabel: '5th District',
    svgX: 552,
    svgY: 238,
    elevationHint: 0.88,
  },
];

function detectSoftwareWebGL(): { supported: boolean; isSoftwareGl: boolean } {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return { supported: false, isSoftwareGl: false };
  }
  try {
    const canvas = document.createElement('canvas');
    const gl =
      (canvas.getContext('webgl2') as WebGL2RenderingContext | null) ||
      (canvas.getContext('webgl') as WebGLRenderingContext | null);
    if (!gl) return { supported: false, isSoftwareGl: false };

    let rendererName = '';
    const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
    if (debugInfo) {
      rendererName = String(gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) || '');
    } else {
      rendererName = String(gl.getParameter(gl.RENDERER) || '');
    }

    const isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(
      rendererName
    );
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return { supported: true, isSoftwareGl };
  } catch {
    return { supported: false, isSoftwareGl: false };
  }
}

/**
 * Generates a subtle cartographic bathymetry + nautical graticule texture
 * for the surrounding Visayan Sea & Guimaras Strait.
 */
function createBathymetryTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(
      size * 0.5,
      size * 0.5,
      size * 0.04,
      size * 0.5,
      size * 0.5,
      size * 0.52
    );
    grad.addColorStop(0, '#c6e2f2');
    grad.addColorStop(0.35, '#b6d8ec');
    grad.addColorStop(0.75, '#c4e0f1');
    grad.addColorStop(1, '#d7e9f5');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    // Subtle concentric bathymetric shelf rings
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.24)';
    ctx.lineWidth = 1.5;
    for (let r = 80; r <= 470; r += 52) {
      ctx.beginPath();
      ctx.ellipse(size * 0.5, size * 0.5, r * 1.06, r * 0.94, -0.32, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Fine cartographic graticule grid
    ctx.strokeStyle = 'rgba(51, 92, 129, 0.08)';
    ctx.lineWidth = 1;
    const step = 64;
    for (let x = 0; x <= size; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, size);
      ctx.stroke();
    }
    for (let y = 0; y <= size; y += step) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(size, y);
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
  tex.needsUpdate = true;
  return tex;
}

/**
 * Composite 3-part architectural beacon marker (beveled plinth + brass mast + faceted crystal crown)
 * with its pivot cleanly at the bottom-center (y = 0) so it rests flush on any terrain elevation.
 */
interface BeaconNode {
  group: THREE.Group;
  crownMat: THREE.MeshStandardMaterial;
  baseSurfaceY: number;
  psgc: string;
}

function createBeaconMarker(
  psgc: string,
  plinthGeo: THREE.BufferGeometry,
  mastGeo: THREE.BufferGeometry,
  crownGeo: THREE.BufferGeometry,
  plinthMat: THREE.MeshStandardMaterial,
  mastMat: THREE.MeshStandardMaterial
): BeaconNode {
  const group = new THREE.Group();
  group.name = `beacon-${psgc}`;

  const plinth = new THREE.Mesh(plinthGeo, plinthMat);
  plinth.position.y = 0.035;
  plinth.castShadow = true;
  plinth.receiveShadow = true;
  group.add(plinth);

  const mast = new THREE.Mesh(mastGeo, mastMat);
  mast.position.y = 0.21;
  mast.castShadow = true;
  group.add(mast);

  const crownMat = new THREE.MeshStandardMaterial({
    color: '#0f766e',
    emissive: '#14b8a6',
    emissiveIntensity: 0.42,
    roughness: 0.24,
    metalness: 0.35,
  });
  const crown = new THREE.Mesh(crownGeo, crownMat);
  crown.position.y = 0.43;
  crown.castShadow = true;
  group.add(crown);

  return { group, crownMat, baseSurfaceY: 0.2, psgc };
}

interface LguMeshEntry {
  built: BuiltLguRelief;
  tileGroup: THREE.Group;
  mesh: THREE.Mesh;
  material: THREE.MeshStandardMaterial;
  borderLine: THREE.LineSegments;
  borderMaterial: THREE.LineBasicMaterial;
  beacon: BeaconNode;
  currentLiftY: number;
  targetLiftY: number;
}

interface CameraGoal {
  position: THREE.Vector3;
  target: THREE.Vector3;
}

export const IloiloTopographicMap3D: React.FC<IloiloTopographicMap3DProps> = (props) => {
  const {
    municipalities,
    users,
    selectedLguPsgc,
    onSelectLgu,
    onClearSelectedLgu,
    selectedDistrictScope = 'All Districts',
    onSelectDistrictScope,
    onSelectProvinceScope,
    lockedDistrict = null,
    sizeVariant = 'login',
    twoStepMapMode = false,
    topLeftOverlay,
    bottomRightOverlay,
    onSwitchTo2D,
  } = props;

  const [webglUnavailable, setWebglUnavailable] = useState(false);
  const [hoveredPsgc, setHoveredPsgc] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [reliefScale, setReliefScale] = useState<number>(1.45);
  const [colorMode, setColorMode] = useState<TerrainColorMode>('topographic');
  const [showContours, setShowContours] = useState<boolean>(true);
  const [elevationStatsByPsgc, setElevationStatsByPsgc] = useState<
    Record<string, { avg: number; peak: number }>
  >({});

  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const labelNodesRef = useRef<Record<string, HTMLDivElement | null>>({});

  // Live state mirrors for zero-reinit Three.js loop
  const stateRef = useRef({
    selectedLguPsgc,
    selectedDistrictScope,
    hoveredPsgc: null as string | null,
    reliefScale,
    colorMode,
    showContours,
    twoStepMapMode,
    lockedDistrict,
  });

  const callbacksRef = useRef({
    onSelectLgu,
    onClearSelectedLgu,
    onSelectDistrictScope,
    onSelectProvinceScope,
  });
  callbacksRef.current = {
    onSelectLgu,
    onClearSelectedLgu,
    onSelectDistrictScope,
    onSelectProvinceScope,
  };

  // Match provisioned municipalities & active staff per LGU
  const lguStatusByPsgc = useMemo(() => {
    const muniByKey = new Map<string, Municipality>();
    for (const m of municipalities) {
      muniByKey.set(normalizeIloiloLguName(m.name), m);
    }

    const staffCountByMuniId = new Map<string, number>();
    for (const u of users) {
      if (
        (u.role === 'municipal_encoder' || u.role === 'municipal_assistant') &&
        u.status === 'Active'
      ) {
        staffCountByMuniId.set(
          u.municipalityId,
          (staffCountByMuniId.get(u.municipalityId) || 0) + 1
        );
      }
    }

    const out: Record<
      string,
      { municipality: Municipality | null; staffCount: number; isActivated: boolean }
    > = {};
    for (const lgu of ILOILO_MAP_LGUS) {
      const muni = muniByKey.get(normalizeIloiloLguName(lgu.name)) || null;
      const staffCount = muni ? staffCountByMuniId.get(muni.id) || 0 : 0;
      out[lgu.psgc] = {
        municipality: muni,
        staffCount,
        isActivated: Boolean(muni),
      };
    }
    return out;
  }, [municipalities, users]);

  const lguStatusRef = useRef(lguStatusByPsgc);
  lguStatusRef.current = lguStatusByPsgc;

  const selectedLguObj = useMemo(
    () => ILOILO_MAP_LGUS.find((l) => l.psgc === selectedLguPsgc) || null,
    [selectedLguPsgc]
  );

  const hoveredLguObj = useMemo(
    () => ILOILO_MAP_LGUS.find((l) => l.psgc === hoveredPsgc) || null,
    [hoveredPsgc]
  );

  const isProvinceOverview =
    twoStepMapMode && selectedDistrictScope === 'All Districts' && !selectedLguObj;

  // Imperative bridge into the Three.js scene (camera fly, material refresh, render trigger)
  const sceneBridgeRef = useRef<{
    flyToCurrentScope: () => void;
    syncVisuals: () => void;
    requestRender: () => void;
  } | null>(null);

  // Sync reactive React props into Three.js state ref without recreating WebGL context
  useEffect(() => {
    stateRef.current.selectedLguPsgc = selectedLguPsgc;
    stateRef.current.selectedDistrictScope = selectedDistrictScope;
    stateRef.current.hoveredPsgc = hoveredPsgc;
    stateRef.current.reliefScale = reliefScale;
    stateRef.current.colorMode = colorMode;
    stateRef.current.showContours = showContours;
    stateRef.current.twoStepMapMode = twoStepMapMode;
    stateRef.current.lockedDistrict = lockedDistrict;
    sceneBridgeRef.current?.syncVisuals();
  }, [
    selectedLguPsgc,
    selectedDistrictScope,
    hoveredPsgc,
    reliefScale,
    colorMode,
    showContours,
    twoStepMapMode,
    lockedDistrict,
    lguStatusByPsgc,
  ]);

  // Smooth camera flight whenever district or municipality scope changes
  useEffect(() => {
    sceneBridgeRef.current?.flyToCurrentScope();
  }, [selectedDistrictScope, selectedLguPsgc]);

  const handleResetCamera = useCallback(() => {
    sceneBridgeRef.current?.flyToCurrentScope();
  }, []);

  // Main Three.js scene lifecycle (created once, cleanly disposed on unmount)
  useEffect(() => {
    const mountEl = canvasMountRef.current;
    if (!mountEl) return;

    const { supported, isSoftwareGl } = detectSoftwareWebGL();
    if (!supported) {
      setWebglUnavailable(true);
      return;
    }

    let disposed = false;
    let contextLost = false;

    const scene = new THREE.Scene();
    const skyColor = new THREE.Color('#d7e9f5');
    scene.background = skyColor;
    scene.fog = new THREE.FogExp2('#d7e9f5', 0.0105);

    const width = Math.max(1, mountEl.clientWidth);
    const height = Math.max(1, mountEl.clientHeight);

    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 220);
    camera.position.set(1.2, 23.5, 22.8);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
        alpha: false,
      });
    } catch {
      setWebglUnavailable(true);
      return;
    }

    renderer.setPixelRatio(
      isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2)
    );
    renderer.setSize(width, height);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = !isSoftwareGl;
    if (!isSoftwareGl) {
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    }

    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    mountEl.appendChild(renderer.domElement);

    // PMREM studio environment reflections (on every device, guarded for restricted WebGL contexts)
    let envTarget: THREE.WebGLRenderTarget | null = null;
    try {
      const pmremGenerator = new THREE.PMREMGenerator(renderer);
      const roomEnv = new RoomEnvironment();
      envTarget = pmremGenerator.fromScene(roomEnv, 0.04);
      scene.environment = envTarget.texture;
      roomEnv.dispose();
      pmremGenerator.dispose();
    } catch {
      envTarget = null;
    }

    // Balanced 3-point cartographic daylight rig
    const hemiLight = new THREE.HemisphereLight('#e0f2fe', '#7a8a99', 0.88);
    scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight('#fff7e6', 2.05);
    sunLight.position.set(15, 24, 15);
    if (!isSoftwareGl) {
      sunLight.castShadow = true;
      sunLight.shadow.mapSize.set(2048, 2048);
      sunLight.shadow.camera.near = 4;
      sunLight.shadow.camera.far = 68;
      sunLight.shadow.camera.left = -19;
      sunLight.shadow.camera.right = 19;
      sunLight.shadow.camera.top = 19;
      sunLight.shadow.camera.bottom = -19;
      sunLight.shadow.bias = -0.0005;
      sunLight.shadow.normalBias = 0.022;
    }
    scene.add(sunLight);

    const rimLight = new THREE.DirectionalLight('#bae6fd', 0.62);
    rimLight.position.set(-16, 13, -15);
    scene.add(rimLight);

    // Extended surrounding Visayan Sea & Guimaras Strait surface fading into fog
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const seaTex = createBathymetryTexture(maxAniso);
    const seaGeo = new THREE.PlaneGeometry(170, 170, 1, 1);
    const seaMat = new THREE.MeshStandardMaterial({
      map: seaTex,
      roughness: 0.44,
      metalness: 0.14,
    });
    const seaMesh = new THREE.Mesh(seaGeo, seaMat);
    seaMesh.rotation.x = -Math.PI / 2;
    seaMesh.position.y = 0;
    seaMesh.receiveShadow = !isSoftwareGl;
    seaMesh.name = 'visayan-sea';
    scene.add(seaMesh);

    // Subtle coastal shelf ring under Iloilo so the island feels grounded in the sea
    const shelfGeo = new THREE.PlaneGeometry(36, 34);
    const shelfMat = new THREE.MeshStandardMaterial({
      color: '#a8d1e8',
      roughness: 0.65,
      metalness: 0.05,
      transparent: true,
      opacity: 0.35,
    });
    const shelfMesh = new THREE.Mesh(shelfGeo, shelfMat);
    shelfMesh.rotation.x = -Math.PI / 2;
    shelfMesh.position.set(0.3, 0.008, -0.2);
    scene.add(shelfMesh);

    // Shared beacon geometries & base materials
    const beaconPlinthGeo = new THREE.CylinderGeometry(0.11, 0.15, 0.07, 8);
    const beaconMastGeo = new THREE.CylinderGeometry(0.024, 0.032, 0.3, 8);
    const beaconCrownGeo = new THREE.OctahedronGeometry(0.115, 0);
    const beaconPlinthMat = new THREE.MeshStandardMaterial({
      color: '#334155',
      roughness: 0.34,
      metalness: 0.72,
    });
    const beaconMastMat = new THREE.MeshStandardMaterial({
      color: '#e2e8f0',
      roughness: 0.28,
      metalness: 0.8,
    });

    // Build all 44 LGU sculpted 3D relief tiles
    const mapRoot = new THREE.Group();
    scene.add(mapRoot);

    const entries: LguMeshEntry[] = [];
    const pickableMeshes: THREE.Mesh[] = [];
    const districtBounds = new Map<string, THREE.Box3>();
    const provinceBounds = new THREE.Box3();
    const elevStatsMap: Record<string, { avg: number; peak: number }> = {};

    for (const lgu of ILOILO_MAP_LGUS) {
      const built = buildLguReliefGeometry(lgu, 10.5);
      elevStatsMap[lgu.psgc] = {
        avg: built.avgElevationMeters,
        peak: built.peakElevationMeters,
      };

      const tileGroup = new THREE.Group();
      tileGroup.name = `lgu-tile-${lgu.psgc}`;

      const material = new THREE.MeshStandardMaterial({
        vertexColors: true,
        color: new THREE.Color('#ffffff'),
        emissive: new THREE.Color('#000000'),
        emissiveIntensity: 0,
        roughness: 0.74,
        metalness: 0.05,
        flatShading: false,
      });

      const mesh = new THREE.Mesh(built.geometry, material);
      mesh.castShadow = !isSoftwareGl;
      mesh.receiveShadow = !isSoftwareGl;
      mesh.userData = { psgc: lgu.psgc, lgu };
      tileGroup.add(mesh);
      pickableMeshes.push(mesh);

      const borderMaterial = new THREE.LineBasicMaterial({
        color: lgu.isProvinceLgu ? '#ffffff' : '#64748b',
        transparent: true,
        opacity: lgu.isProvinceLgu ? 0.52 : 0.42,
      });
      const borderLine = new THREE.LineSegments(built.borderGeometry, borderMaterial);
      tileGroup.add(borderLine);

      // Composite 3-part marker placed in mapRoot so its height isn't squashed/stretched by tileGroup.scale.y
      const beacon = createBeaconMarker(
        lgu.psgc,
        beaconPlinthGeo,
        beaconMastGeo,
        beaconCrownGeo,
        beaconPlinthMat,
        beaconMastMat
      );
      beacon.baseSurfaceY = built.worldCenter.y;
      beacon.group.position.set(built.worldCenter.x, built.worldCenter.y, built.worldCenter.z);
      beacon.group.visible = false;
      mapRoot.add(beacon.group);

      mapRoot.add(tileGroup);

      entries.push({
        built,
        tileGroup,
        mesh,
        material,
        borderLine,
        borderMaterial,
        beacon,
        currentLiftY: 0,
        targetLiftY: 0,
      });

      if (lgu.isProvinceLgu) {
        provinceBounds.union(built.worldBounds);
        const existingDistBox = districtBounds.get(lgu.district);
        if (existingDistBox) {
          existingDistBox.union(built.worldBounds);
        } else {
          districtBounds.set(lgu.district, built.worldBounds.clone());
        }
      }
    }

    setElevationStatsByPsgc(elevStatsMap);

    // Marching Squares 3D elevation contour lines
    const contourGeo = buildIloiloContourLinesGeometry([
      120, 260, 440, 680, 960, 1280, 1600,
    ]);
    const contourMat = new THREE.LineBasicMaterial({
      color: '#1e293b',
      transparent: true,
      opacity: 0.24,
    });
    const contourLines = new THREE.LineSegments(contourGeo, contourMat);
    contourLines.name = 'elevation-contours';
    mapRoot.add(contourLines);

    // OrbitControls setup
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.08;
    controls.rotateSpeed = 0.72;
    controls.zoomSpeed = 0.9;
    controls.panSpeed = 0.75;
    controls.minPolarAngle = 0.22;
    controls.maxPolarAngle = 1.24;
    controls.minDistance = 4.2;
    controls.maxDistance = 44;
    controls.target.set(0.2, 0.6, 0.2);

    // Pre-allocated scratch helpers (zero GC inside animation loop)
    const tmpColorA = new THREE.Color();
    const tmpColorB = new THREE.Color();
    const tmpEmissive = new THREE.Color();
    const tmpProj = new THREE.Vector3();
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();

    // Camera flight goal (cleared immediately when user grabs OrbitControls)
    let activeGoal: CameraGoal | null = null;
    let currentReliefScale = stateRef.current.reliefScale;

    const computeCameraGoalForScope = (): CameraGoal => {
      const s = stateRef.current;
      const goalTarget = new THREE.Vector3();
      const goalPos = new THREE.Vector3();

      if (s.selectedLguPsgc) {
        const entry = entries.find((e) => e.built.lgu.psgc === s.selectedLguPsgc);
        if (entry) {
          const box = entry.built.worldBounds;
          const size = new THREE.Vector3();
          box.getSize(size);
          box.getCenter(goalTarget);
          goalTarget.y = Math.max(0.35, entry.built.worldCenter.y * s.reliefScale * 0.7);
          const span = Math.max(size.x, size.z, 2.2);
          const dist = Math.max(5.8, span * 2.15);
          goalPos.set(
            goalTarget.x + dist * 0.16,
            goalTarget.y + dist * 0.95,
            goalTarget.z + dist * 0.84
          );
          return { position: goalPos, target: goalTarget };
        }
      }

      if (s.selectedDistrictScope && s.selectedDistrictScope !== 'All Districts') {
        const box = districtBounds.get(s.selectedDistrictScope);
        if (box) {
          const size = new THREE.Vector3();
          box.getSize(size);
          box.getCenter(goalTarget);
          goalTarget.y = 0.65;
          const span = Math.max(size.x, size.z, 5.4);
          const dist = Math.max(10.5, span * 1.48);
          goalPos.set(
            goalTarget.x + dist * 0.12,
            goalTarget.y + dist * 0.94,
            goalTarget.z + dist * 0.86
          );
          return { position: goalPos, target: goalTarget };
        }
      }

      // Province Overview framing all 5 Congressional Districts of Iloilo
      const size = new THREE.Vector3();
      provinceBounds.getSize(size);
      provinceBounds.getCenter(goalTarget);
      goalTarget.y = 0.55;
      const span = Math.max(size.x, size.z, 20);
      const dist = span * 1.06;
      goalPos.set(
        goalTarget.x + dist * 0.1,
        goalTarget.y + dist * 0.92,
        goalTarget.z + dist * 0.86
      );
      return { position: goalPos, target: goalTarget };
    };

    // Apply initial camera position cleanly on mount
    const initGoal = computeCameraGoalForScope();
    camera.position.copy(initGoal.position);
    controls.target.copy(initGoal.target);
    controls.update();

    // Cancel automatic camera flight as soon as user starts dragging/zooming
    const onControlsStart = () => {
      activeGoal = null;
    };
    controls.addEventListener('start', onControlsStart);

    // Sync LGU material tints, borders, elevation lifts, and beacon states
    const syncVisuals = () => {
      const s = stateRef.current;
      const statusMap = lguStatusRef.current;
      const hoveredEntry = s.hoveredPsgc
        ? entries.find((e) => e.built.lgu.psgc === s.hoveredPsgc)
        : null;
      const hoveredDist =
        hoveredEntry && hoveredEntry.built.lgu.isProvinceLgu
          ? hoveredEntry.built.lgu.district
          : null;
      const inOverview =
        s.twoStepMapMode &&
        s.selectedDistrictScope === 'All Districts' &&
        !s.selectedLguPsgc;

      contourLines.visible = s.showContours;

      for (const entry of entries) {
        const lgu = entry.built.lgu;
        const isProvinceLgu = lgu.isProvinceLgu;
        const isSelected = lgu.psgc === s.selectedLguPsgc;
        const isDirectHover = lgu.psgc === s.hoveredPsgc;
        const isInSelectedDistrict =
          isProvinceLgu &&
          (s.selectedDistrictScope === 'All Districts' ||
            lgu.district === s.selectedDistrictScope);
        const isInHoveredDistrict = Boolean(
          isProvinceLgu && hoveredDist && lgu.district === hoveredDist
        );
        const isOutsideSelectedDistrict =
          isProvinceLgu &&
          s.selectedDistrictScope !== 'All Districts' &&
          lgu.district !== s.selectedDistrictScope;

        const isDistrictHovered =
          isInHoveredDistrict && (inOverview || isOutsideSelectedDistrict);

        const st = statusMap[lgu.psgc];
        const isActivated = Boolean(st?.isActivated);
        const hasStaff = (st?.staffCount || 0) > 0;
        const palette = DISTRICT_PALETTES[lgu.district];

        // Compute color tint multiplier (multiplies baked hypsometric vertex colors)
        if (!isProvinceLgu) {
          // Iloilo City (Independent HUC)
          tmpColorA.set('#cbd5e1');
          tmpEmissive.set('#000000');
          entry.material.emissiveIntensity = 0;
          entry.targetLiftY = 0;
          entry.borderMaterial.color.set('#64748b');
          entry.borderMaterial.opacity = 0.45;
        } else if (s.colorMode === 'topographic') {
          if (isSelected) {
            tmpColorA.set('#fef9c3');
            tmpEmissive.set(palette ? palette.selectedFill : '#0f766e');
            entry.material.emissiveIntensity = 0.24;
            entry.targetLiftY = 0.22;
            entry.borderMaterial.color.set('#0f172a');
            entry.borderMaterial.opacity = 0.96;
          } else if (isDirectHover && !inOverview && isInSelectedDistrict) {
            tmpColorA.set('#ffffff');
            tmpEmissive.set('#0284c7');
            entry.material.emissiveIntensity = 0.16;
            entry.targetLiftY = 0.16;
            entry.borderMaterial.color.set('#0f172a');
            entry.borderMaterial.opacity = 0.9;
          } else if (isDistrictHovered) {
            tmpColorA.set('#ffffff');
            tmpEmissive.set(palette ? palette.hoverFill : '#0ea5e9');
            entry.material.emissiveIntensity = 0.16;
            entry.targetLiftY = 0.12;
            entry.borderMaterial.color.set('#ffffff');
            entry.borderMaterial.opacity = 0.85;
          } else if (isOutsideSelectedDistrict) {
            tmpColorA.set('#a8b8c8');
            tmpEmissive.set('#000000');
            entry.material.emissiveIntensity = 0;
            entry.targetLiftY = -0.02;
            entry.borderMaterial.color.set('#cbd5e1');
            entry.borderMaterial.opacity = 0.28;
          } else {
            // Vivid natural topographic terrain with gentle tint cue for active district
            tmpColorA.set('#ffffff');
            tmpEmissive.set('#000000');
            entry.material.emissiveIntensity = 0;
            entry.targetLiftY = 0;
            entry.borderMaterial.color.set(
              s.selectedDistrictScope !== 'All Districts' ? '#ffffff' : '#f1f5f9'
            );
            entry.borderMaterial.opacity =
              s.selectedDistrictScope !== 'All Districts' ? 0.72 : 0.46;
          }
        } else {
          // District Relief cartographic mode (tints sculpted elevation with district/LGU hues)
          const baseHex =
            s.selectedDistrictScope !== 'All Districts' && isInSelectedDistrict
              ? MUNICIPAL_TINT_BY_PSGC[lgu.psgc] || palette?.activeFill || '#60a5fa'
              : palette?.activeFill || '#60a5fa';

          tmpColorA.set('#ffffff').lerp(tmpColorB.set(baseHex), 0.74);

          if (isSelected) {
            tmpColorA.set('#ffffff').lerp(tmpColorB.set(palette?.selectedFill || '#0f766e'), 0.8);
            tmpEmissive.set(palette?.selectedFill || '#0f766e');
            entry.material.emissiveIntensity = 0.26;
            entry.targetLiftY = 0.22;
            entry.borderMaterial.color.set('#0f172a');
            entry.borderMaterial.opacity = 0.96;
          } else if (isDirectHover && !inOverview && isInSelectedDistrict) {
            tmpEmissive.set(baseHex);
            entry.material.emissiveIntensity = 0.2;
            entry.targetLiftY = 0.16;
            entry.borderMaterial.color.set('#0f172a');
            entry.borderMaterial.opacity = 0.9;
          } else if (isDistrictHovered) {
            tmpEmissive.set(palette?.hoverFill || '#0284c7');
            entry.material.emissiveIntensity = 0.18;
            entry.targetLiftY = 0.12;
            entry.borderMaterial.color.set('#ffffff');
            entry.borderMaterial.opacity = 0.9;
          } else if (isOutsideSelectedDistrict) {
            tmpColorA.set('#94a3b8');
            tmpEmissive.set('#000000');
            entry.material.emissiveIntensity = 0;
            entry.targetLiftY = -0.02;
            entry.borderMaterial.color.set('#cbd5e1');
            entry.borderMaterial.opacity = 0.28;
          } else {
            tmpEmissive.set('#000000');
            entry.material.emissiveIntensity = 0;
            entry.targetLiftY = 0;
            entry.borderMaterial.color.set('#ffffff');
            entry.borderMaterial.opacity = 0.65;
          }
        }

        entry.material.color.copy(tmpColorA);
        entry.material.emissive.copy(tmpEmissive);

        // Beacon visibility & crown color (Activated LGUs or selected LGU)
        const showBeacon =
          isProvinceLgu &&
          (isSelected || (isActivated && (!isOutsideSelectedDistrict || inOverview)));
        entry.beacon.group.visible = showBeacon;
        if (showBeacon) {
          if (isSelected) {
            entry.beacon.crownMat.color.set('#f59e0b');
            entry.beacon.crownMat.emissive.set('#fbbf24');
            entry.beacon.crownMat.emissiveIntensity = 0.75;
            entry.beacon.group.scale.setScalar(1.22);
          } else if (hasStaff) {
            entry.beacon.crownMat.color.set('#059669');
            entry.beacon.crownMat.emissive.set('#10b981');
            entry.beacon.crownMat.emissiveIntensity = 0.45;
            entry.beacon.group.scale.setScalar(0.92);
          } else {
            entry.beacon.crownMat.color.set('#0284c7');
            entry.beacon.crownMat.emissive.set('#38bdf8');
            entry.beacon.crownMat.emissiveIntensity = 0.35;
            entry.beacon.group.scale.setScalar(0.84);
          }
        }
      }

      requestRender();
    };

    // Update projected DOM map labels directly (no React re-renders per frame)
    const updateProjectedLabels = () => {
      const s = stateRef.current;
      const inOverview =
        s.twoStepMapMode &&
        s.selectedDistrictScope === 'All Districts' &&
        !s.selectedLguPsgc;
      const w = renderer.domElement.clientWidth;
      const h = renderer.domElement.clientHeight;
      if (w <= 0 || h <= 0) return;

      // 1. District overview labels
      for (const anchor of DISTRICT_LABEL_ANCHORS) {
        const el = labelNodesRef.current[`dist:${anchor.district}`];
        if (!el) continue;
        if (!inOverview) {
          el.style.opacity = '0';
          continue;
        }
        const [wx, wz] = svgToWorldXZ(anchor.svgX, anchor.svgY);
        tmpProj.set(wx, anchor.elevationHint * currentReliefScale + 0.55, wz);
        tmpProj.project(camera);
        if (tmpProj.z > 1) {
          el.style.opacity = '0';
          continue;
        }
        const sx = (tmpProj.x * 0.5 + 0.5) * w;
        const sy = (-tmpProj.y * 0.5 + 0.5) * h;
        el.style.transform = `translate3d(${sx}px, ${sy}px, 0) translate(-50%, -50%)`;
        el.style.opacity = '1';
      }

      // 2. Active district / selected / hovered LGU labels
      for (const entry of entries) {
        const lgu = entry.built.lgu;
        const el = labelNodesRef.current[`lgu:${lgu.psgc}`];
        if (!el) continue;

        const isSelected = lgu.psgc === s.selectedLguPsgc;
        const isHovered = lgu.psgc === s.hoveredPsgc;
        const inActiveDistrict =
          !inOverview &&
          lgu.isProvinceLgu &&
          lgu.district === s.selectedDistrictScope;

        const shouldShow =
          isSelected ||
          (!inOverview && inActiveDistrict) ||
          (!inOverview && isHovered);

        if (!shouldShow) {
          el.style.opacity = '0';
          continue;
        }

        const surfaceY =
          entry.built.worldCenter.y * currentReliefScale +
          entry.currentLiftY +
          (entry.beacon.group.visible ? 0.65 : 0.25);

        tmpProj.set(entry.built.worldCenter.x, surfaceY, entry.built.worldCenter.z);
        tmpProj.project(camera);
        if (tmpProj.z > 1 || tmpProj.x < -1.05 || tmpProj.x > 1.05 || tmpProj.y < -1.05 || tmpProj.y > 1.05) {
          el.style.opacity = '0';
          continue;
        }

        const sx = (tmpProj.x * 0.5 + 0.5) * w;
        const sy = (-tmpProj.y * 0.5 + 0.5) * h;
        el.style.transform = `translate3d(${sx}px, ${sy}px, 0) translate(-50%, -100%)`;
        el.style.opacity = isSelected || isHovered ? '1' : '0.88';
      }
    };

    // Coalesced render-on-demand loop with software-GL fenceSync pacing
    let rafId = 0;
    let pollTimer = 0;
    let renderScheduled = false;
    let inRenderFrame = false;
    let lastTime = performance.now();

    const afterDraw = (onReady: () => void) => {
      if (!isSoftwareGl) {
        onReady();
        return;
      }
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (typeof gl.fenceSync !== 'function') {
        pollTimer = window.setTimeout(onReady, 16);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      if (!sync) {
        onReady();
        return;
      }
      gl.flush();
      const poll = () => {
        if (disposed) {
          gl.deleteSync(sync);
          return;
        }
        const status = gl.clientWaitSync(sync, 0, 0);
        if (
          status === gl.ALREADY_SIGNALED ||
          status === gl.CONDITION_SATISFIED ||
          status === gl.WAIT_FAILED
        ) {
          gl.deleteSync(sync);
          onReady();
        } else {
          pollTimer = window.setTimeout(poll, 4);
        }
      };
      pollTimer = window.setTimeout(poll, 0);
    };

    const requestRender = () => {
      if (disposed || contextLost || renderScheduled) return;
      renderScheduled = true;
      rafId = window.requestAnimationFrame(renderFrame);
    };

    const renderFrame = (now: number) => {
      renderScheduled = false;
      if (disposed || contextLost) return;

      const delta = Math.min((now - lastTime) / 1000, 0.1);
      lastTime = now;

      let needsMoreFrames = false;

      // 1. Smoothly damp relief vertical exaggeration scale
      const targetRelief = stateRef.current.reliefScale;
      if (Math.abs(currentReliefScale - targetRelief) > 0.002) {
        currentReliefScale = THREE.MathUtils.damp(
          currentReliefScale,
          targetRelief,
          7.5,
          delta
        );
        needsMoreFrames = true;
      } else {
        currentReliefScale = targetRelief;
      }
      contourLines.scale.y = currentReliefScale;

      // 2. Smoothly damp individual LGU vertical lift & keep beacons flush on top
      for (const entry of entries) {
        if (Math.abs(entry.currentLiftY - entry.targetLiftY) > 0.0015) {
          entry.currentLiftY = THREE.MathUtils.damp(
            entry.currentLiftY,
            entry.targetLiftY,
            9,
            delta
          );
          needsMoreFrames = true;
        } else {
          entry.currentLiftY = entry.targetLiftY;
        }
        entry.tileGroup.scale.y = currentReliefScale;
        entry.tileGroup.position.y = entry.currentLiftY;

        if (entry.beacon.group.visible) {
          entry.beacon.group.position.y =
            entry.beacon.baseSurfaceY * currentReliefScale + entry.currentLiftY;
        }
      }

      // 3. Smoothly fly camera toward active scope goal (if user isn't orbiting)
      if (activeGoal) {
        const lambda = 5.5;
        camera.position.x = THREE.MathUtils.damp(
          camera.position.x,
          activeGoal.position.x,
          lambda,
          delta
        );
        camera.position.y = THREE.MathUtils.damp(
          camera.position.y,
          activeGoal.position.y,
          lambda,
          delta
        );
        camera.position.z = THREE.MathUtils.damp(
          camera.position.z,
          activeGoal.position.z,
          lambda,
          delta
        );
        controls.target.x = THREE.MathUtils.damp(
          controls.target.x,
          activeGoal.target.x,
          lambda,
          delta
        );
        controls.target.y = THREE.MathUtils.damp(
          controls.target.y,
          activeGoal.target.y,
          lambda,
          delta
        );
        controls.target.z = THREE.MathUtils.damp(
          controls.target.z,
          activeGoal.target.z,
          lambda,
          delta
        );

        const posDist = camera.position.distanceTo(activeGoal.position);
        const tgtDist = controls.target.distanceTo(activeGoal.target);
        if (posDist < 0.03 && tgtDist < 0.02) {
          camera.position.copy(activeGoal.position);
          controls.target.copy(activeGoal.target);
          activeGoal = null;
        } else {
          needsMoreFrames = true;
        }
      }

      inRenderFrame = true;
      const damped = controls.update();
      inRenderFrame = false;
      if (damped) {
        needsMoreFrames = true;
      }

      renderer.render(scene, camera);
      updateProjectedLabels();

      if (needsMoreFrames) {
        afterDraw(requestRender);
      }
    };

    const onControlsChange = () => {
      if (inRenderFrame) return;
      requestRender();
    };
    controls.addEventListener('change', onControlsChange);

    // Raycasting pointer interactions (throttled hover + drag-safe click)
    let pointerDownX = 0;
    let pointerDownY = 0;
    let isPointerDown = false;
    let lastHoverTs = 0;
    let lastPickedPsgc: string | null = null;

    const raycastAtClientPoint = (clientX: number, clientY: number): IloiloMapLgu | null => {
      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObjects(pickableMeshes, false);
      if (hits.length > 0) {
        return (hits[0].object.userData?.lgu as IloiloMapLgu) || null;
      }
      return null;
    };

    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      isPointerDown = true;
      pointerDownX = e.clientX;
      pointerDownY = e.clientY;
    };

    const onPointerMove = (e: PointerEvent) => {
      const now = performance.now();
      if (now - lastHoverTs < 32) return;
      lastHoverTs = now;

      if (isPointerDown) {
        const moveDist = Math.hypot(e.clientX - pointerDownX, e.clientY - pointerDownY);
        if (moveDist > 6) {
          renderer.domElement.style.cursor = 'grabbing';
          return;
        }
      }

      const lgu = raycastAtClientPoint(e.clientX, e.clientY);
      const psgc = lgu ? lgu.psgc : null;
      renderer.domElement.style.cursor =
        lgu && lgu.isProvinceLgu ? 'pointer' : 'grab';

      if (psgc !== lastPickedPsgc) {
        lastPickedPsgc = psgc;
        stateRef.current.hoveredPsgc = psgc;
        setHoveredPsgc(psgc);
        syncVisuals();
      }
    };

    const onPointerLeave = () => {
      isPointerDown = false;
      if (lastPickedPsgc !== null) {
        lastPickedPsgc = null;
        stateRef.current.hoveredPsgc = null;
        setHoveredPsgc(null);
        syncVisuals();
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      if (e.button !== 0) return;
      const moveDist = Math.hypot(e.clientX - pointerDownX, e.clientY - pointerDownY);
      isPointerDown = false;
      if (moveDist > 6) return; // User was orbiting/dragging, not clicking

      const s = stateRef.current;
      const cb = callbacksRef.current;
      const hitLgu = raycastAtClientPoint(e.clientX, e.clientY);

      if (!hitLgu) {
        // Clicked on open sea: exact parity with 2D map background click
        if (s.selectedLguPsgc && cb.onClearSelectedLgu) {
          cb.onClearSelectedLgu();
          return;
        }
        if (
          s.twoStepMapMode &&
          s.selectedDistrictScope !== 'All Districts' &&
          cb.onSelectDistrictScope
        ) {
          cb.onSelectDistrictScope('All Districts');
          return;
        }
        if (cb.onSelectProvinceScope) {
          cb.onSelectProvinceScope();
        }
        return;
      }

      if (!hitLgu.isProvinceLgu) return;
      if (s.lockedDistrict && hitLgu.district !== s.lockedDistrict) return;

      const inOverview =
        s.twoStepMapMode &&
        s.selectedDistrictScope === 'All Districts' &&
        !s.selectedLguPsgc;

      if (inOverview) {
        if (cb.onSelectDistrictScope) {
          cb.onSelectDistrictScope(hitLgu.district);
        } else {
          cb.onSelectLgu(hitLgu);
        }
        return;
      }

      if (
        s.twoStepMapMode &&
        s.selectedDistrictScope !== 'All Districts' &&
        hitLgu.district !== s.selectedDistrictScope
      ) {
        if (cb.onSelectDistrictScope) {
          cb.onSelectDistrictScope(hitLgu.district);
          return;
        }
      }

      if (s.selectedLguPsgc === hitLgu.psgc && cb.onClearSelectedLgu) {
        cb.onClearSelectedLgu();
        return;
      }

      cb.onSelectLgu(hitLgu);
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerleave', onPointerLeave);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    // WebGL context loss resilience
    const onContextLost = (e: Event) => {
      e.preventDefault();
      contextLost = true;
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(pollTimer);
    };
    const onContextRestored = () => {
      contextLost = false;
      requestRender();
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost, false);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored, false);

    // Responsive ResizeObserver
    const resizeObserver = new ResizeObserver((obsEntries) => {
      if (disposed) return;
      for (const oe of obsEntries) {
        const w = Math.max(1, Math.floor(oe.contentRect.width));
        const h = Math.max(1, Math.floor(oe.contentRect.height));
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
        requestRender();
      }
    });
    resizeObserver.observe(mountEl);

    // Expose imperative bridge
    sceneBridgeRef.current = {
      flyToCurrentScope: () => {
        activeGoal = computeCameraGoalForScope();
        requestRender();
      },
      syncVisuals,
      requestRender,
    };

    // Initial visual sync + first render
    syncVisuals();
    requestRender();

    return () => {
      disposed = true;
      sceneBridgeRef.current = null;
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(pollTimer);
      resizeObserver.disconnect();

      controls.removeEventListener('start', onControlsStart);
      controls.removeEventListener('change', onControlsChange);
      controls.dispose();

      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerleave', onPointerLeave);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);

      for (const entry of entries) {
        entry.built.geometry.dispose();
        entry.built.borderGeometry.dispose();
        entry.material.dispose();
        entry.borderMaterial.dispose();
        entry.beacon.crownMat.dispose();
      }

      contourGeo.dispose();
      contourMat.dispose();
      seaGeo.dispose();
      seaMat.dispose();
      seaTex.dispose();
      shelfGeo.dispose();
      shelfMat.dispose();
      beaconPlinthGeo.dispose();
      beaconMastGeo.dispose();
      beaconCrownGeo.dispose();
      beaconPlinthMat.dispose();
      beaconMastMat.dispose();
      envTarget?.dispose();

      renderer.dispose();
      if (renderer.domElement.parentNode === mountEl) {
        mountEl.removeChild(renderer.domElement);
      }
    };
  }, []);

  // Quick search filtered LGUs (matches 2D map accessibility strip)
  const searchableLgus = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return ILOILO_MAP_LGUS.filter((l) => {
      if (!l.isProvinceLgu) return false;
      if (lockedDistrict && l.district !== lockedDistrict) return false;
      if (selectedDistrictScope !== 'All Districts' && l.district !== selectedDistrictScope) {
        return false;
      }
      if (!q) return true;
      return (
        l.name.toLowerCase().includes(q) ||
        l.district.toLowerCase().includes(q) ||
        l.psgc.includes(q)
      );
    }).sort((a, b) => a.name.localeCompare(b.name));
  }, [searchTerm, selectedDistrictScope, lockedDistrict]);

  // Graceful fallback to 2D SVG map if WebGL is unavailable
  if (webglUnavailable) {
    return <IloiloDistrictMap {...props} />;
  }

  const activeInfoLgu = hoveredLguObj || selectedLguObj;
  const activeInfoElev = activeInfoLgu ? elevationStatsByPsgc[activeInfoLgu.psgc] : null;
  const activeInfoStatus = activeInfoLgu ? lguStatusByPsgc[activeInfoLgu.psgc] : null;

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden"
    >
      {/* 3D Topographic Canvas Stage */}
      <div
        className={`relative w-full overflow-hidden select-none bg-[#d7e9f5] ${
          sizeVariant === 'login'
            ? 'h-[500px] sm:h-[560px] lg:h-[600px]'
            : 'h-[420px] sm:h-[480px]'
        }`}
      >
        {/* Dedicated Three.js WebGL Mount (never receives React children) */}
        <div ref={canvasMountRef} className="absolute inset-0 w-full h-full" />

        {/* Screen-Projected Semantic Labels Layer (updated directly via refs, zero 60fps React re-renders) */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden z-10"
        >
          {DISTRICT_LABEL_ANCHORS.map((anchor) => {
            const pal = DISTRICT_PALETTES[anchor.district];
            return (
              <div
                key={anchor.district}
                ref={(el) => {
                  labelNodesRef.current[`dist:${anchor.district}`] = el;
                }}
                style={{ opacity: 0, willChange: 'transform, opacity' }}
                className="absolute top-0 left-0 px-2 py-0.5 rounded-md bg-slate-900/80 text-white text-[11px] font-bold tracking-tight border border-white/25 shadow-sm whitespace-nowrap transition-opacity duration-150"
              >
                <span
                  className="inline-block w-2 h-2 rounded-xs mr-1.5 align-middle"
                  style={{ backgroundColor: pal?.activeFill || '#38bdf8' }}
                />
                {anchor.shortLabel}
              </div>
            );
          })}

          {ILOILO_MAP_LGUS.map((lgu) => {
            const isSelected = lgu.psgc === selectedLguPsgc;
            const isHovered = lgu.psgc === hoveredPsgc;
            const st = lguStatusByPsgc[lgu.psgc];
            const cleanName = lgu.name.replace(/^City of /, '');
            return (
              <div
                key={lgu.psgc}
                ref={(el) => {
                  labelNodesRef.current[`lgu:${lgu.psgc}`] = el;
                }}
                style={{ opacity: 0, willChange: 'transform, opacity' }}
                className={`absolute top-0 left-0 px-1.5 py-0.5 rounded-sm whitespace-nowrap transition-opacity duration-150 ${
                  isSelected
                    ? 'bg-slate-900 text-white text-[11px] font-bold border border-amber-300 shadow-md z-20'
                    : isHovered
                    ? 'bg-white text-slate-900 text-[11px] font-bold border border-slate-400 shadow-sm z-20'
                    : 'bg-white/90 text-slate-800 text-[10px] font-semibold border border-slate-300/80 shadow-2xs'
                }`}
              >
                <span>{cleanName}</span>
                {st?.isActivated && !isSelected && (
                  <span className="ml-1 text-[9px] font-bold text-emerald-700">●</span>
                )}
              </div>
            );
          })}
        </div>

        {/* Top-Left Floating Overlay Slot (Staff Password Box) */}
        {topLeftOverlay && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="absolute top-3 left-3 z-30 max-w-[calc(100%-1.5rem)]"
          >
            {topLeftOverlay}
          </div>
        )}

        {/* Top-Right Compact 3D Topographic Controls */}
        <div
          onClick={(e) => e.stopPropagation()}
          className="absolute top-3 right-3 z-20 flex flex-wrap items-center justify-end gap-1.5 max-w-[65%]"
        >
          {/* Elevation Relief Exaggeration Selector */}
          <div
            className="inline-flex items-center bg-white/95 border border-slate-200 rounded-lg shadow-xs p-0.5"
            title="Vertical Elevation Scale"
          >
            <span className="px-1.5 text-[10px] font-bold text-slate-500 flex items-center gap-1 whitespace-nowrap">
              <Mountain className="w-3 h-3 text-emerald-700" />
              <span className="hidden sm:inline">Relief</span>
            </span>
            {[
              { label: '1×', val: 1.0 },
              { label: '1.5×', val: 1.45 },
              { label: '2.1×', val: 2.1 },
            ].map((opt) => (
              <button
                key={opt.label}
                type="button"
                onClick={() => setReliefScale(opt.val)}
                className={`px-1.5 py-1 text-[10px] font-bold rounded-md transition cursor-pointer ${
                  Math.abs(reliefScale - opt.val) < 0.05
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Terrain Shading Mode */}
          <div className="inline-flex items-center bg-white/95 border border-slate-200 rounded-lg shadow-xs p-0.5">
            <button
              type="button"
              onClick={() => setColorMode('topographic')}
              className={`px-2 py-1 text-[10px] font-bold rounded-md transition cursor-pointer whitespace-nowrap ${
                colorMode === 'topographic'
                  ? 'bg-emerald-700 text-white'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              Topo
            </button>
            <button
              type="button"
              onClick={() => setColorMode('district')}
              className={`px-2 py-1 text-[10px] font-bold rounded-md transition cursor-pointer whitespace-nowrap ${
                colorMode === 'district'
                  ? 'bg-sky-700 text-white'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              District
            </button>
          </div>

          {/* Contour Lines Toggle */}
          <button
            type="button"
            onClick={() => setShowContours((v) => !v)}
            title="Toggle elevation contour lines"
            className={`px-2 py-1.5 text-[10px] font-bold rounded-lg border shadow-xs transition cursor-pointer inline-flex items-center gap-1 whitespace-nowrap ${
              showContours
                ? 'bg-white/95 border-slate-300 text-slate-900'
                : 'bg-white/80 border-slate-200 text-slate-500'
            }`}
          >
            <Layers className="w-3 h-3" />
            <span className="hidden sm:inline">Contours</span>
          </button>

          {/* Reset Camera Angle */}
          <button
            type="button"
            onClick={handleResetCamera}
            title="Reset 3D camera angle"
            className="p-1.5 bg-white/95 hover:bg-slate-100 border border-slate-200 text-slate-700 rounded-lg shadow-xs transition cursor-pointer"
            aria-label="Reset 3D camera angle"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>

          {/* Switch to 2D Flat Map */}
          {onSwitchTo2D && (
            <button
              type="button"
              onClick={onSwitchTo2D}
              title="Switch to 2D Flat Map"
              className="px-2 py-1.5 bg-white/95 hover:bg-slate-100 border border-slate-200 text-slate-800 text-[10px] font-bold rounded-lg shadow-xs transition cursor-pointer inline-flex items-center gap-1 whitespace-nowrap"
            >
              <MapIcon className="w-3 h-3 text-slate-600" />
              <span>2D</span>
            </button>
          )}
        </div>

        {/* Bottom-Left Topographic Elevation Readout + Legend + Zoom Navigation */}
        <div
          onClick={(e) => e.stopPropagation()}
          className="absolute bottom-3 left-3 z-20 flex flex-col items-start gap-2 max-w-[270px] sm:max-w-[310px]"
        >
          {/* Back / Zoom-Out Control when drilled into District or Municipality */}
          {(selectedLguObj || selectedDistrictScope !== 'All Districts') && (
            <button
              type="button"
              onClick={() => {
                if (selectedLguObj && onClearSelectedLgu) {
                  onClearSelectedLgu();
                } else if (onSelectDistrictScope) {
                  onSelectDistrictScope('All Districts');
                }
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-semibold rounded-lg shadow-sm transition cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>
                {selectedLguObj
                  ? `Back to ${DISTRICT_PALETTES[selectedLguObj.district]?.short || 'District'}`
                  : 'Back to Iloilo Province'}
              </span>
            </button>
          )}

          {/* Live Elevation & Terrain Telemetry Card */}
          <div className="bg-white/95 border border-slate-200 rounded-xl shadow-sm px-3 py-2.5 w-full space-y-2">
            {activeInfoLgu ? (
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-bold text-slate-900 truncate">
                    {activeInfoLgu.name}
                  </p>
                  {activeInfoLgu.isProvinceLgu ? (
                    <span className="text-[10px] font-semibold text-slate-600 whitespace-nowrap shrink-0">
                      {DISTRICT_PALETTES[activeInfoLgu.district]?.short || activeInfoLgu.district}
                    </span>
                  ) : (
                    <span className="text-[10px] font-semibold text-slate-500 whitespace-nowrap shrink-0">
                      Independent HUC
                    </span>
                  )}
                </div>

                {activeInfoElev && (
                  <div className="flex items-center gap-3 text-[11px] text-slate-600 font-mono-tabular">
                    <span>
                      Avg <strong className="text-slate-900">{activeInfoElev.avg} m</strong>
                    </span>
                    <span className="text-slate-300">|</span>
                    <span>
                      Peak <strong className="text-slate-900">{activeInfoElev.peak} m</strong>
                    </span>
                    {activeInfoLgu.isProvinceLgu && (
                      <>
                        <span className="text-slate-300">|</span>
                        <span
                          className={
                            activeInfoStatus?.isActivated
                              ? 'text-emerald-700 font-semibold'
                              : 'text-slate-500'
                          }
                        >
                          {activeInfoStatus?.isActivated
                            ? `${activeInfoStatus.staffCount} staff`
                            : 'Inactive'}
                        </span>
                      </>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div className="flex items-center gap-2 text-[11px] text-slate-700">
                <Compass className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                <span className="leading-snug">
                  {isProvinceOverview
                    ? 'Click a district to zoom in · Drag to tilt & orbit 3D terrain'
                    : 'Click a municipality to sign in · Click sea to zoom out'}
                </span>
              </div>
            )}

            {/* Hypsometric Elevation Gradient Scale */}
            <div className="pt-1 border-t border-slate-100 space-y-1">
              <div
                className="h-1.5 w-full rounded-xs"
                style={{
                  background:
                    'linear-gradient(90deg, #5fb896 0%, #77c488 16%, #b6d482 32%, #dfcf84 48%, #d8a96c 64%, #c3835b 78%, #a98c7c 90%, #eae6df 100%)',
                }}
              />
              <div className="flex items-center justify-between text-[9px] font-mono-tabular text-slate-500">
                <span>0 m Coastal</span>
                <span>600 m Uplands</span>
                <span>{MAX_ELEVATION_METERS.toLocaleString()} m Peak</span>
              </div>
            </div>
          </div>
        </div>

        {/* Bottom-Right Floating Overlay Slot (Applicant Phone Intake) */}
        {bottomRightOverlay && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="absolute bottom-3 right-3 z-20 w-[238px] sm:w-[258px] max-w-[calc(100%-1.5rem)]"
          >
            {bottomRightOverlay}
          </div>
        )}
      </div>

      {/* Accessible Quick Search & Municipality Picker Strip */}
      <div className="border-t border-slate-200 bg-slate-50/80 px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center gap-2.5">
        <div className="relative sm:w-56 shrink-0">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Quick search LGU..."
            className="w-full pl-8 pr-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
          />
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 flex-1">
          {searchableLgus.slice(0, searchTerm ? 14 : 10).map((lgu) => {
            const isSel = lgu.psgc === selectedLguPsgc;
            const st = lguStatusByPsgc[lgu.psgc];
            return (
              <button
                key={lgu.psgc}
                type="button"
                onClick={() => onSelectLgu(lgu)}
                className={`px-2.5 py-1 text-[11px] font-semibold rounded-md border transition cursor-pointer whitespace-nowrap shrink-0 ${
                  isSel
                    ? 'bg-slate-900 text-white border-slate-900'
                    : st?.isActivated
                    ? 'bg-white text-slate-800 border-emerald-300 hover:border-emerald-500 hover:bg-emerald-50'
                    : 'bg-white text-slate-600 border-slate-200 hover:border-slate-400 hover:text-slate-900'
                }`}
              >
                {lgu.name.replace(/^City of /, '')}
              </button>
            );
          })}
          {!searchTerm && searchableLgus.length > 10 && (
            <span className="text-[11px] text-slate-400 whitespace-nowrap pl-1">
              +{searchableLgus.length - 10} more (search or click map)
            </span>
          )}
        </div>
      </div>
    </div>
  );
};
