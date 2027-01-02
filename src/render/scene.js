import { spawnView, inspectSpawn } from "../game/spawning.js";
import { WreckRenderer, wreckPose } from "./wrecks.js";
import { ItemEffects } from "./items.js";
import { AbilityEffects } from "./abilities.js";
import * as THREE from "three";
import { DustLink } from "./dust-link.js";
import { RoadEventsRenderer } from "./road-events.js";
import { ChaseCamera } from "./camera.js";
import { VehicleTrails } from "./trails.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { CONFIG } from "../game/config.js";
import { BuildingOcclusion } from "./occlusion.js";
import { ExplosionEffects } from "./explosions.js";
import { OfficerRenderer } from "./officers.js";
import { CityLifeRenderer } from "./city.js";
import { NightLights, NIGHT, sirenRed } from "./night.js";
import { WaterJets } from "./water.js";
import { GeneratedWorld } from "./world.js";
import { MaterialPass, paintToon } from "./pbr.js";
import { DestroyerRenderer } from "./destroyer.js";
import { ImpactFx } from "./impact-fx.js";
import { HitFx } from "./hitfx.js";
import { FloatingScores } from "./floating-score.js";
import { CITY_HALF } from "../world/citygen.js";
import { Weather } from "./weather.js";
import { OverpassRenderer } from "./overpass.js";
import { HelicopterRenderer } from "./helicopter.js";
import { CoinRenderer } from "./coins.js";
import { RepairRenderer } from "./repairs.js";
import { separatePlates } from "./hp-plate.js";
import { ChaosRenderer } from "./chaos.js";
import { TOON_MODELS, policeSuv } from "./toon-vehicles.js";
import { loadLow, buildLow, LOW_VEHICLES } from "./vehicles/low.js";
// 13th round (integration): a car drawn with an approved length keeps it
// in its new model - the MINI, 1.3 x 1.8 m since its "80 %" pass (the LOW
// model alone is 1.89 m). Drawing only: the collision circle is the game's.
const APPROVED_LENGTH = Object.freeze({ mini: 1.8 });
const fitBox = new THREE.Box3(), fitSize = new THREE.Vector3();
function fitApproved(car, id) {
  const want = APPROVED_LENGTH[id];
  if (!want) return car;
  car.updateMatrixWorld(true);
  fitBox.makeEmpty();
  car.traverse((o) => {
    if (!o.isMesh || o.userData?.xray || !o.geometry) return;
    o.geometry.computeBoundingBox();
    fitBox.union(o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld));
  });
  const len = fitBox.getSize(fitSize).z;
  if (len > want) car.scale.multiplyScalar(want / len);
  return car;
}
import { look, setLook, sizeVehicle } from "./view-test.js";
import { PLAYER_MODELS, policeCar as cartoonPolice, policeArmored } from "./cartoon.js";
import { BuildingCellsRenderer } from "./cells.js";
import { LocationsRuntime } from "../preview/locations/runtime.js";
import { jumpPitch } from "../game/jumps.js";
import { setLocations } from "../preview/locations/layout-consts.js";
import { TargetRenderer } from "./target.js";
import { CarrierRenderer } from "./carriers.js";
import { PickupRenderer } from "./pickups.js";
import { CargoFx } from "./cargo-fx.js";
import { HiddenObjectRenderer } from "./hidden-object.js";
import { MissionObjectRenderer } from "./mission-objects.js";
import { CheckpointRenderer } from "./checkpoints.js";
import { PortRenderer } from "./port.js";
import { BackgroundRenderer } from "./background.js";
import { MAPS, DEFAULT_MAP } from "../world/maps.js";
import { K, buildingGroup, coloredGeometry, playerCar, policeCar, parkBench, bakeStatic, ageKitCache } from "./kit.js";
const palette = [0xf34b32, 0xffbf22, 0x087cba, 0x13a783, 0xf38617, 0x2364ce];
export class CityRenderer {
  constructor(canvas, layout, options = {}) {
    // V1.9: phones get a lighter start (resolution, shadow map).
    const mobile = !!options.mobile;
    // V2.0: colours come from the map (downtown: the same colours as before).
    const theme = options.theme || MAPS[DEFAULT_MAP].theme;
    this.theme = theme;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: options.antialias !== false, // (14th round: render/quality.js)
      powerPreference: "high-performance",
      stencil: true, // (the player car's see-through silhouette)
    });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, mobile ? 1.5 : 1.7));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.setClearColor(theme.sky);
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog(theme.sky, theme.fogNear, theme.fogFar);
    this.cameraRig = new ChaseCamera(innerWidth, innerHeight);
    // (Phones: the view stops at the city edge plus a strip of outskirts.)
    if (layout.generated !== false) this.cameraRig.bounds = (layout.raster?.half ?? CITY_HALF) + 8;
    this.camera = this.cameraRig.camera;
    // (13th round: the look-ahead, drawn only; ?cam=classic without it.)
    this.cameraRig.lookAhead = options.lookAhead !== false;
    // Clear, warm sun with readable shadows; neutral fill.
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x5f5a58, 1.35);
    this.scene.add(this.hemi);
    const sun = new THREE.DirectionalLight(0xfff2e0, 3.3);
    sun.position.set(-45, 90, 35);
    sun.castShadow = true;
    sun.shadow.mapSize.set(mobile ? 1024 : 2048, mobile ? 1024 : 2048);
    Object.assign(sun.shadow.camera, {
      left: -90,
      right: 90,
      top: 90,
      bottom: -90,
      far: 220,
    });
    sun.shadow.bias = -0.001;
    this.scene.add(sun);
    this.sun = sun;
    this.materials = new Map();
    // (14th round: collapse dust drawn from the rules' own clouds.)
    this.dustLink = new DustLink();
    this.buildings = [];
    // Material test pass (pbr.js): off unless asked for (?gfx=pbr, or G).
    this.gfx = new MaterialPass(this.renderer, this.scene, theme);
    if (layout.procedural) {
      // V2.1 generated city (world.js).
      this.world = new GeneratedWorld(this.scene, layout, theme);
      this.buildings = this.world.entries;
      this.patchWorld();
    } else this.buildGridWorld(layout, theme);
    if (options.gfx) this.setGfx(true);
    this.layout = layout;
    // V1.9: street trees, lamps, signs and bins are interactive city props
    // (src/game/city.js), drawn by CityLifeRenderer.
    this.batchStatic();
    // Vehicle polish (in review, not approved): the STARTER proposal to draw
    // instead of the current one. None unless asked for: ?starter=retro is
    // its in-game (LOW) model, ?starter=retro-high the display model, only
    // to compare. (Each is a file of its own, fetched only then; the
    // current car is on the road until it is there.)
    this.starterDesign = null;
    if (options.starter) this.setStarterDesign(options.starter);
    setLook();
    // Approved art kit: magenta muscle car, black-and-white interceptors.
    this.player = playerCar();
    this.scene.add(this.player);
    this.police = Array.from({ length: CONFIG.policeCount }, () =>
      this.addPoliceCar(),
    );
    this.occlusion = new BuildingOcclusion(this.buildings);
    // Day / night (night.js): the day look is the scene as built.
    this.night = new NightLights(this.scene, layout);
    this.dayLook = {
      sky: new THREE.Color(theme.sky),
      hemiSky: this.hemi.color.clone(),
      hemiGround: this.hemi.groundColor.clone(),
      hemi: this.hemi.intensity,
      sun: this.sun.color.clone(),
      sunIntensity: this.sun.intensity,
      exposure: this.renderer.toneMappingExposure,
    };
    this.tod = "day";
    this.nightFlash = 0;
    // Every explosion that goes off near the player shakes the camera; the
    // links of a chain reaction each add their own kick.
    // Bigger blasts (a fuel island, a major one) hit harder and further.
    this.effects = new ExplosionEffects(this.scene, (event, scale = 1) => {
      const distance = Math.hypot(
        event.x - this.cameraRig.follow.x,
        event.z - this.cameraRig.follow.z,
      );
      const kick =
        Math.max(0, 1 - distance / (50 * Math.sqrt(scale))) *
        (0.45 + 0.15 * Math.min(event.chainDepth || 0, 2)) *
        Math.min(1.8, Math.pow(scale, 0.7));
      if (kick > 0) this.cameraRig.kick(kick);
      // At night a blast lights up the street for a moment.
      if (this.tod === "night") this.nightFlash = Math.max(this.nightFlash, Math.min(1.2, 0.35 + scale * 0.25) * Math.max(0, 1 - distance / 70));
    });
    this.trails = new VehicleTrails(this.scene);
    // Weather (test build): clear / snow / rain over the day or night look.
    this.weather = new Weather(this, { mobile, roadColor: theme.road });
    this.wreckRenderer = new WreckRenderer(this.scene);
    this.itemFx = new ItemEffects(this.scene);
    // Vehicle-exclusive items: bomb, decoy car, giant, blade (the decoy is
    // the same model as the player's MINI).
    this.abilityFx = new AbilityEffects(this.scene, (id) => (this.newModel(id) && this.starterProposal(this.newModel(id), id)) || (this.gfx.on && this.gfx.vehicle(id)) || (PLAYER_MODELS[id] || TOON_MODELS[id] || playerCar)());
    this.roadEvents = new RoadEventsRenderer(this.scene);
    this.officers = new OfficerRenderer(this.scene);
    this.cityLife = new CityLifeRenderer(this.scene);
    this.cityLife.gfx = this.gfx.on ? this.gfx : null;
    this.pickups = new PickupRenderer(this.scene);
    this.cargoFx = new CargoFx(this.scene);
    this.hiddenObjects = new HiddenObjectRenderer(this.scene);
    this.missionObjects = new MissionObjectRenderer(this.scene);
    this.checkpoints = new CheckpointRenderer(this.scene);
    // PORT CITY scenery (water, ships, gangways, quay cranes, splashes):
    // built only while the port is the map, dropped with it.
    this.port = new PortRenderer(this.scene);
    // (The pier and quay tops take the cobble texture like the streets.)
    this.gfx?.patch(this.port.material);
    this.port.setLayout(layout);
    // Past the playable edge, drawn only: the distant city round DOWNTOWN,
    // offshore vessels and a far shore round the port (no collision, no
    // shadows; instanced, rebuilt with each new map).
    this.backdrop = new BackgroundRenderer(this.scene);
    this.backdrop.setLayout(layout);
    this.targetView = new TargetRenderer(this.scene);
    if (this.gfx.on) this.targetView.setGfx(this.gfx);
    // COIN RUSH: the three coin carriers.
    this.carrierView = new CarrierRenderer(this.scene);
    if (this.gfx.on) this.carrierView.setGfx(this.gfx);
    this.destroyerView = new DestroyerRenderer(this.scene);
    this.hitFx = new HitFx(this.scene, this.cameraRig);
    // 6th round: kicks, rings and a short flash for the player's crashes,
    // building hits and collapses and chain reactions (render only).
    this.impactFx = new ImpactFx(this.cameraRig, this.hitFx);
    // "+N" over what was destroyed (shared by every map and mission).
    this.floatingScores = new FloatingScores(this.scene, this.renderer);
    if (this.gfx.on) this.destroyerView.setGfx(this.gfx);
    this.water = new WaterJets(this.scene);
    // V2.1 elevated road(s) of a generated city.
    this.overpass = new OverpassRenderer(this.scene, theme);
    this.heli = new HelicopterRenderer(this.scene);
    this.coins = new CoinRenderer(this.scene);
    this.repairs = new RepairRenderer(this.scene);
    if (options.viewTest || this.cameraRig.lookAhead) this.setViewTest(options.viewTest);
    this.chaos = new ChaosRenderer(this.scene);
    this.overpass.setLayout(layout);
    // V2.1 destructible low-rise buildings (wall cells).
    this.cells = new BuildingCellsRenderer(this.scene);
    this.cells.setLayout(layout);
    // The facility locations (gas station, court, fountain park, gas
    // depot, yard sites, storefronts, loose furniture, parked vehicles)
    // and their destruction: built per city by attachLocations(sim).
    this.locations = null;
    this.resetMetrics();
    this.follow = new THREE.Vector3(0, 0, 0);
    this.resize();
    // Rotation and browser bars: resize on every signal, and again a
    // moment later (some phones report the new size late after a turn).
    // Nothing else is touched: the run goes on as it was.
    const again = () => {
      this.resize();
      clearTimeout(this.resizeLater);
      this.resizeLater = setTimeout(() => this.resize(), 350);
    };
    window.addEventListener("resize", again);
    window.addEventListener("orientationchange", again);
    window.visualViewport?.addEventListener("resize", again);
  }
  // The downtown grid (roads, pavement blocks, parks, buildings).
  buildGridWorld(layout, theme) {
    this.box(0, -0.7, 0, 225, 1, 225, theme.grass);
    this.box(0, -0.12, 0, 216, 0.3, 216, theme.pavement);
    for (let n = -90; n <= 90; n += 30) {
      this.box(n, 0.06, 0, 11, 0.08, 216, theme.road);
      this.box(0, 0.07, n, 216, 0.08, 11, theme.road);
      // Double yellow centre line on each stretch between junctions.
      for (let m = -105; m < 105; m += 30)
        for (const s of [-0.16, 0.16]) {
          this.box(n + s, 0.13, m + 15, 0.12, 0.025, 16, theme.marking);
          this.box(m + 15, 0.14, n + s, 16, 0.025, 0.12, theme.marking);
        }
      for (let m = -90; m <= 90; m += 30) {
        for (let side of [-1, 1])
          for (let t = -3; t <= 3; t += 1.2) {
            this.box(n + t, 0.15, m + side * 7, 0.65, 0.03, 2.5, K.lineWhite);
            this.box(n + side * 7, 0.15, m + t, 2.5, 0.03, 0.65, K.lineWhite);
          }
      }
    }
    for (let x = -75; x <= 105; x += 30)
      for (let z = -75; z <= 105; z += 30)
        if (x < 100 && z < 100) {
          // Pavement block: kerb ring, slabs with joints.
          this.box(x, 0.15, z, 19, 0.4, 19, K.curb);
          this.box(x, 0.16, z, 18.4, 0.4, 18.4, K.walk);
          for (let o = -7.5; o <= 7.5; o += 1.5) {
            this.box(x + o, 0.365, z, 0.05, 0.01, 18.4, K.walkJoint);
            this.box(x, 0.366, z + o, 18.4, 0.01, 0.05, K.walkJoint);
          }
        }
    for (const p of layout.parks) {
      // Lawn with mowing stripes, edged paved paths crossing at a small
      // square. Everything here is flat: cars can drive across a park.
      this.box(p.x, 0.39, p.z, 18, 0.2, 18, K.grass);
      for (let i = -2; i <= 2; i++) this.box(p.x, 0.495, p.z + i * 3.6, 18, 0.01, 1.8, K.grassStripe);
      this.box(p.x, 0.51, p.z, 2.4, 0.04, 18, K.pave);
      this.box(p.x, 0.515, p.z, 18, 0.04, 2.4, K.pave);
      for (const s of [-1, 1]) {
        this.box(p.x + s * 1.29, 0.51, p.z - 5.25, 0.18, 0.06, 7.5, K.paveEdge);
        this.box(p.x + s * 1.29, 0.51, p.z + 5.25, 0.18, 0.06, 7.5, K.paveEdge);
        this.box(p.x - 5.25, 0.51, p.z + s * 1.29, 7.5, 0.06, 0.18, K.paveEdge);
        this.box(p.x + 5.25, 0.51, p.z + s * 1.29, 7.5, 0.06, 0.18, K.paveEdge);
      }
      this.box(p.x, 0.52, p.z, 3.0, 0.045, 3.0, 0xb8ab92);
      // V1.9: the park trees are big (solid) city props, drawn by
      // CityLifeRenderer. The bench is the park's fixed obstacle (3 x 0.8).
      const bench = parkBench(this.scene, p.x + 4, p.z - 0.15, 0, 3.0);
      bench.position.y = 0.49;
      bakeStatic(bench);
    }
    const occlusionRay = new THREE.Raycaster();
    const rayOrigin = new THREE.Vector3(),
      rayTarget = new THREE.Vector3(),
      rayDirection = new THREE.Vector3();
    for (const b of layout.buildings) {
      // Street-facing sides (away from the block centre) get shopfronts.
      const cx = Math.round((b.x - 15) / 30) * 30 + 15,
        cz = Math.round((b.z - 15) / 30) * 30 + 15;
      const seed = Math.abs(Math.round(b.x * 7 + b.z * 13 + b.h * 3));
      const group = buildingGroup(b, seed, [Math.sign(b.x - cx), Math.sign(b.z - cz)]);
      const geometry = coloredGeometry(group, { dropDown: true, flush: b });
      geometry.translate(b.x, 0, b.z);
      const geometries = [geometry];
      const mesh = new THREE.Mesh(
        mergeGeometries(geometries),
        new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, flatShading: true }),
      );
      geometries.forEach((g) => g.dispose());
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.userData.building = true;
      mesh.userData.components = [
        "body",
        "roof",
        "rooftop",
        "windows",
        "door",
        "sign",
        "balconies",
        "bands",
      ];
      mesh.geometry.computeBoundingBox();
      this.scene.add(mesh);
      mesh.updateMatrixWorld(true);
      this.buildings.push({
        mesh,
        bounds: b,
        visualBounds: mesh.geometry.boundingBox,
        opacity: 1,
        occluded: false,
        intersects(camera, target) {
          rayOrigin.set(camera.x, camera.y, camera.z);
          rayTarget.set(target.x, target.y, target.z);
          rayDirection.subVectors(rayTarget, rayOrigin);
          const distance = rayDirection.length();
          occlusionRay.set(rayOrigin, rayDirection.normalize());
          occlusionRay.far = Math.max(0, distance - 0.05);
          return occlusionRay.intersectObject(mesh, false).length > 0;
        },
      });
    }
  }
  // V2.1: a new generated city for the next run.
  setLayout(layout) {
    if (layout === this.layout) return;
    this.world?.dispose();
    // (The last city's own template pieces: kit.js.)
    ageKitCache();
    this.world = new GeneratedWorld(this.scene, layout, this.theme);
    this.buildings = this.world.entries;
    this.patchWorld();
    // (The view stops at this map's edge plus a strip of outskirts.)
    if (this.cameraRig.bounds) this.cameraRig.bounds = (layout.raster?.half ?? CITY_HALF) + 8;
    this.occlusion = new BuildingOcclusion(this.buildings);
    this.night.setLayout(layout);
    this.port.setLayout(layout);
    this.backdrop.setLayout(layout);
    this.overpass.setLayout(layout);
    this.cells.setLayout(layout);
    this.layout = layout;
    // (A new city: its materials get the weather too.)
    if (this.weather && this.weather.mode !== "clear") this.weather.set(this.weather.mode);
  }
  // Material test pass: ground and building materials get the switchable
  // surface shader; the player's car its material version.
  patchWorld() {
    this.gfx.patch(this.world?.material);
    this.gfx.patch(this.world?.buildingMaterial, { building: true });
    this.gfx.patch(this.cells?.material, { building: true });
  }
  // Weather (test build): "clear", "snow" or "rain".
  setWeather(mode) {
    this.weather.set(mode);
    // (Snow: the weather's track map shows where cars drove; the grey
    // strips are not needed.)
    this.trails.skids.snow = false;
    this.applyTimeOfDay(this.tod);
  }
  setGfx(on) {
    this.gfx.set(on);
    this.gfx.setNight(this.tod === "night");
    this.playerModelId = null; // rebuilt with (or without) materials
    this.abilityFx?.dropModels();
    // Every other car too: traffic, the coin carrier.
    this.cityLife?.setGfx(on ? this.gfx : null);
    this.targetView?.setGfx(on ? this.gfx : null);
    this.carrierView?.setGfx(on ? this.gfx : null);
    this.destroyerView?.setGfx(on ? this.gfx : null);
    // Police cars too: drop them all, the render loop builds new ones.
    this.dropPolice();
  }
  dropPolice() {
    if (!this.police) return;
    for (const m of this.police) this.scene.remove(m);
    for (const slot of this.policeVariants || []) for (const m of Object.values(slot || {})) this.scene.remove(m);
    this.police = [];
    this.policeVariants = [];
  }
  // Vehicle collection: swap the player's car model (TOON_MODELS id, or
  // the classic car).
  setPlayerModel(id) {
    // (Cartoon redesign lineup first; the earlier toy models stay available.)
    const make = PLAYER_MODELS[id] || TOON_MODELS[id] || playerCar;
    if (this.playerModelId === id) return;
    this.playerModelId = id;
    const old = this.player;
    const proposal = this.newModel(id);
    this.player = proposal ? this.starterProposal(proposal, id) : (this.gfx.on && this.gfx.vehicle(id)) || make();
    this.night.playerLamps = proposal ? this.player.children[0].userData.lamps : null;
    // (The model's own approved size, e.g. the MINI at 0.672: GIANT and any
    // other size change multiply it, never replace it.)
    this.player.userData.baseScale = this.player.scale.x || 1;
    addXray(this.player);
    if (old) {
      this.player.position.copy(old.position);
      this.player.rotation.copy(old.rotation);
      this.scene.remove(old);
      disposeCarModel(old);
    }
    this.scene.add(this.player);
  }
  // A test look (view-test.js): the vehicles' drawn size and how close the
  // picture is. Zoomed, the picture has a camera of its own, following the
  // game's (cameraRig.camera), which the rules go on using.
  setViewTest(id) {
    setLook(id);
    this.camera = look.zoom === 1 && !this.cameraRig.lookAhead ? this.cameraRig.camera : (this.zoomed ||= new THREE.PerspectiveCamera());
    this.cameraRig.viewZoom = look.zoom;
    this.safeKey = null; // (the HUD-free area read again)
    this.measureSafeArea(true);
    this.locations?.vehicles?.list.forEach((v) => this.locations.vehicles.pose(v)); // (posed only when they move)
    this.syncCamera();
  }
  syncCamera() {
    const c = this.cameraRig.camera;
    if (this.camera === c) return;
    this.camera.copy(c, false);
    this.camera.position.add(this.cameraRig.drawOffset);
    this.camera.zoom = c.zoom * look.zoom;
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld(true);
  }
  // Which of the new looks this vehicle has, if any.
  newModel(id) {
    return (this.starterDesign === "retro" ? LOW_VEHICLES.includes(id) : id === "starter") && this.starterDesign;
  }
  // The new vehicle models (render/vehicles): look only, nothing in the game
  // rules reads the model.
  starterProposal(design, id = "starter") {
    const night = this.tod === "night";
    if (design === "retro") return fitApproved(buildLow(id, { env: this.gfx.env, night }), id);
    const H = this.starterHigh; // (compared in review only)
    H.material ||= H.sculptMaterial(H.glossEnvironment(this.renderer));
    H.material.envMapIntensity = H.material.userData.env * (night ? 0.35 : 1);
    return H.buildHigh("starter", { material: H.material });
  }
  async setStarterDesign(design) {
    const want = (this.starterWanted = ["retro", "retro-high"].includes(design) ? design : null);
    if (want === this.starterDesign) return;
    try {
      await this.loadStarterDesign(want);
    } catch (error) {
      console.warn("[CHASE CITY] starter look", error);
      return;
    }
    if (this.starterWanted !== want) return; // (another one chosen meanwhile)
    this.starterDesign = want;
    this.playerModelId = null; // (rebuilt on the next frame)
  }
  async loadStarterDesign(design) {
    if (design === "retro") await Promise.all(LOW_VEHICLES.map(loadLow));
    if (design !== "retro-high") return;
    this.starterHigh ||= { ...(await import("./vehicles/high.js")) };
    await this.starterHigh.loadHigh("starter");
  }
  // Core recovery pass: the stable build's locations and all their
  // destruction run in the game, rebuilt for every new generated city.
  attachLocations(sim) {
    if (this.locations && this.locations.layout === sim.layout) return;
    this.locations?.dispose();
    this.locations = null;
    this.extraLamps = null;
    if (!sim.layout.locations) return;
    setLocations(sim.layout.locations);
    const loc = new LocationsRuntime(this.scene, sim, this, sim.layout);
    loc.layout = sim.layout;
    this.locations = loc;
    if (this.fleet) loc.setFleet(this.fleet);
    // Night: the park and yard lamps light up too.
    this.extraLamps = () => [
      ...loc.items
        .filter((it) => (it.kind === "lampPole" || it.kind === "lamp") && it.state === "stand")
        .map((it) => ({ x: it.spec.x, z: it.spec.z, y: (it.spec.y ?? 0.4) + (it.kind === "lamp" ? 3.95 : 6.4), ground: (it.spec.y ?? 0.4) - 0.2 })),
      // The elevated road's lamps (dark once their span has fallen).
      ...(this.overpass?.lampHeads?.() || []),
    ];
  }
  batchStatic() {
    const groups = new Map();
    for (const mesh of [...this.scene.children]) {
      if (!mesh.isMesh || mesh.userData.building) continue;
      mesh.updateMatrix();
      const key = mesh.material;
      const bucket = groups.get(key) || [];
      bucket.push(mesh.geometry.clone().applyMatrix4(mesh.matrix));
      groups.set(key, bucket);
      this.scene.remove(mesh);
      mesh.geometry.dispose();
    }
    for (const [material, geometries] of groups) {
      const geometry = mergeGeometries(geometries);
      const mesh = new THREE.Mesh(geometry, material);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.scene.add(mesh);
      geometries.forEach((g) => g.dispose());
    }
  }
  box(x, y, z, w, h, d, color, parent = this.scene) {
    let mat = this.materials.get(color);
    if (!mat) {
      mat = new THREE.MeshStandardMaterial({ color, roughness: 0.85 });
      this.materials.set(color, mat);
    }
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = h > 0.3;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }
  tree(x, z) {
    this.box(x, 1, z, 0.45, 2, 0.45, 0x7f4926);
    const crown = new THREE.Mesh(
      new THREE.IcosahedronGeometry(1.7, 0),
      new THREE.MeshStandardMaterial({ color: 0x168a37, flatShading: true }),
    );
    crown.position.set(x, 3, z);
    crown.scale.y = 1.25;
    crown.castShadow = true;
    this.scene.add(crown);
  }
  // The city's own cars (police, traffic) in another look (fleet/fleet.js),
  // or the current ones again: null.
  setFleet(fleet) {
    if (fleet === (this.fleet || null)) return;
    this.fleet = fleet;
    this.cityLife?.setFleet(fleet);
    this.targetView?.setFleet(fleet);
    this.carrierView?.setFleet(fleet);
    this.wreckRenderer?.setFleet(fleet);
    this.heli?.setFleet(fleet, fleet?.heli);
    this.locations?.setFleet(fleet);
    // (13th round: the boss too, once its LOW model is in.)
    this.destroyerView?.setModel(fleet && this.bossLow ? () => buildLow("boss", { env: this.gfx.env, night: this.tod === "night" }) : null);
    this.dropPolice();
  }
  addPoliceCar() {
    const car = this.fleet?.police() || (this.gfx?.on && this.gfx.police()) || cartoonPolice();
    this.scene.add(car);
    return car;
  }

  // The collapse dust effect (render/dust-link.js): C's, when finished.
  setDustEffect(effect) {
    this.dustLink.setEffect(effect);
  }
  resize() {
    const w = innerWidth,
      h = innerHeight;
    if (w === this.lastW && h === this.lastH && this.renderer.getPixelRatio() === this.lastRatio) return;
    this.lastW = w;
    this.lastH = h;
    this.lastRatio = this.renderer.getPixelRatio();
    this.renderer.setSize(w, h);
    this.cameraRig.resize(w, h);
    document.documentElement.dataset.orient = w < h ? "portrait" : "landscape";
    this.measureSafeArea(true);
  }
  // The screen area free of HUD (top bar above, durability + item slots
  // and the steering arrows below), handed to the camera so the car is
  // never drawn under them. Read from the page layout itself, so each
  // orientation's own HUD sizes count; re-read on resize and twice a
  // second (the mission card can grow a line).
  measureSafeArea(force = false) {
    if (typeof document === "undefined") return;
    const now = performance.now();
    if (!force && now - (this.safeMeasuredAt || 0) < 500) return;
    this.safeMeasuredAt = now;
    const w = innerWidth, h = innerHeight;
    const rects = (sel) =>
      [...document.querySelectorAll(sel)]
        .map((e) => e.getBoundingClientRect())
        .filter((r) => r.width > 0 && r.height > 0);
    const top = rects("#topbar > *").reduce((m, r) => Math.max(m, r.bottom), 0);
    const below = rects("#dock, #touch .steering button span");
    const bottom = below.reduce((m, r) => Math.min(m, r.top), h);
    const css = getComputedStyle(document.documentElement);
    const inset = (k) => parseFloat(css.getPropertyValue(k)) || 0;
    const rect = {
      top: Math.min(h * 0.4, top + 6),
      bottom: Math.max(h * 0.6, bottom - 6),
      left: Math.max(4, inset("--sal")),
      right: w - Math.max(4, inset("--sar")),
    };
    const key = `${w}x${h}:${Math.round(rect.top)},${Math.round(rect.bottom)},${Math.round(rect.left)},${Math.round(rect.right)}`;
    if (key === this.safeKey) return;
    this.safeKey = key;
    this.safeRect = rect;
    this.cameraRig.setSafeArea(rect, w, h);
  }
  render(sim, dt, running = sim.started && !sim.result) {
    this.lastSimChaos = !!sim.chaos;
    this.lastSimChaosRun = !!sim.chaosRun;
    this.measureSafeArea();
    const p = sim.player;
    this.lastPlayer = p;
    // The chosen car's model (vehicle collection; the classic car otherwise).
    if (this.playerModelId !== (sim.vehicleId || "starter")) this.setPlayerModel(sim.vehicleId || "starter");
    this.world?.update?.(sim, dt);
    // (Monster truck up on a wreck: lifted and tilted to its wheels, climb.js.)
    this.player.position.set(p.x, (p.y || 0) + (p.climbY || 0), p.z);
    // (GIANT: the whole truck, wheels and all, at its current size.)
    this.player.scale.setScalar((this.player.userData.baseScale || 1) * (sim.vehicleScale || 1) * look.car);
    this.player.rotation.order = "YXZ"; // yaw, then pitch and roll in the car's frame
    this.player.rotation.y = p.angle;
    // Nose up off a ramp, down for the landing (jumps.js).
    this.player.rotation.x += (jumpPitch(p) + (p.climbPitch || 0) - this.player.rotation.x) * (1 - Math.exp(-dt * 14));
    // Body roll in turns per car (an ice-cream truck sways, a supercar
    // stays flat), and a suspension bob on the bouncy ones.
    const vs = sim.vehicle?.stats || {};
    this.player.rotation.z +=
      (-(p.turn / (p.turnScale || 1)) * (vs.roll ?? 0.045) + (p.climbRoll || 0) - this.player.rotation.z) * (1 - Math.exp(-dt * 9));
    if (vs.bounce) this.player.position.y += vs.bounce * Math.abs(Math.sin(sim.elapsed * 11)) * Math.min(1, Math.hypot(p.vx, p.vz) / 18);
    for (const wheel of this.player.userData.wheels) {
      wheel.rotation.x = -sim.elapsed * p.speed;
      wheel.rotation.y = wheel.position.z < 0 ? (p.turn / (p.turnScale || 1)) * 0.15 : 0;
    }
    this.player.visible = !(
      sim.hitCooldown > 0.4 && Math.floor(sim.elapsed * 15) % 2
    );
    while (this.police.length < sim.police.length)
      this.police.push(this.addPoliceCar());
    for (let i = sim.police.length; i < this.police.length; i++)
      this.police[i].visible = false;
    sim.police.forEach((c, i) => {
      // CITY CHAOS heavy units: this slot shows the matching model (built
      // once per slot and kind, then swapped).
      const kind = c.heavy || "patrol";
      if ((this.police[i].userData.kind || "patrol") !== kind) {
        const slot = (this.policeVariants ||= [])[i] ||= { patrol: this.police[i] };
        this.police[i].visible = false;
        if (!slot[kind]) {
          slot[kind] = this.fleet?.police(kind) || (kind === "suv" ? paintToon(policeSuv(), this.gfx) : (this.gfx.on && this.gfx.model(policeArmored)) || policeArmored());
          slot[kind].userData.kind = kind;
          this.scene.add(slot[kind]);
        }
        this.police[i] = slot[kind];
      }
      const mesh = this.police[i];
      mesh.visible = c.state === "active" || c.wreckAge < CONFIG.wreckSeconds;
      // A wreck launches, flips onto its roof and lands in the exact pose the
      // persistent wreck model uses. Staged chain-reaction cars (negative
      // wreckAge) stay put until their own explosion is shown.
      const pose =
        c.state === "wreck"
          ? wreckPose(c.wreckAge)
          : { y: 0, pitch: 0, roll: 0 };
      mesh.position.set(c.x, pose.y * look.car + (c.y || 0), c.z);
      sizeVehicle(mesh);
      // Off a dirt ramp: pitched in the car's own frame (yaw first).
      const jp = c.state === "active" ? jumpPitch(c) : 0;
      mesh.rotation.order = jp ? "YXZ" : "XYZ";
      mesh.rotation.set(
        jp || pose.pitch,
        c.angle,
        c.state === "wreck" ? pose.roll : -c.turn * 0.04,
      );
      mesh.userData.red.visible =
        c.state === "active" && sirenRed(sim.elapsed, i); // (15th round: calmer, night.js)
      mesh.userData.blue.visible =
        c.state === "active" && !mesh.userData.red.visible;
      for (const wheel of mesh.userData.wheels) {
        wheel.rotation.x = -sim.elapsed * c.speed;
        wheel.rotation.y = wheel.position.z < 0 ? c.turn * 0.15 : 0;
      }
    });
    this.officers.update(sim, sim.elapsed);
    this.cityLife.update(sim.city, sim, this.camera, dt, (k) =>
      this.cameraRig.kick(k),
    );
    // Smoke that hides the player or a nearby police car turns see-through.
    this.effects.setViewers(this.camera.position, [
      p,
      ...(sim.target && sim.target.state !== "wrecked" ? [sim.target] : []),
      ...(sim.carriers || []).filter((t) => t.state !== "wrecked"),
      ...sim.police.filter(
        (c) => c.state === "active" && Math.abs(c.x - p.x) < 45 && Math.abs(c.z - p.z) < 45,
      ),
    ]);
    this.effects.update(sim.events, sim.elapsed);
    if (sim.cameraRig !== this.cameraRig || !running)
      this.cameraRig.update(p, dt);
    if (this.trailsLayout !== sim.layout) {
      this.trailsLayout = sim.layout;
      this.trails.skids.hills = (sim.layout?.mounds || []).filter((m) => m.hill);
    }
    this.trails.update(p, dt, running);
    this.weather.update(sim, dt, this.cameraRig.follow);
    this.camera.updateMatrixWorld(true);
    this.syncCamera();
    this.player.updateMatrixWorld(true);
    this.roadEvents.update(sim, this.camera);
    this.pickups.update(sim, this.camera);
    this.cargoFx.update(sim, dt, this.player, this.playerModelId, this.camera);
    this.hiddenObjects.update(sim);
    this.missionObjects.update(sim);
    this.checkpoints.update(sim);
    this.port.update(sim, dt);
    this.backdrop.update(sim, dt);
    this.chaos.update(sim, this.camera);
    this.targetView.update(sim, this.camera, (k) => this.cameraRig.kick(k));
    this.carrierView.update(sim, (k) => this.cameraRig.kick(k));
    this.destroyerView.update(sim, this.camera);
    this.hitFx.update(sim, dt, { player: this.player, destroyer: this.destroyerView.car, target: this.targetView.car });
    this.impactFx.update(sim, running ? dt : 0);
    this.floatingScores.update(sim, this.camera, this.safeRect);
    this.water.update(sim.city, sim.elapsed, this.camera);
    this.overpass.update(sim, dt);
    // Police helicopter (after the camera has moved this frame).
    this.heli.setSun(this.sun?.position);
    this.heli.update(sim, this.camera, this.tod === "night", dt);
    this.gfx.update(sim);
    this.coins.update(sim, dt, this.tod === "night");
    this.repairs.update(sim, dt);
    // (Vehicle plates kept off each other on screen: the player's HP bar
    // first, then the TARGET truck's, then the boss's.)
    separatePlates([this.repairs.hpBar, this.targetView.plate, this.destroyerView.bar], this.camera);
    this.cells.update(sim, dt);
    // A low-rise building with a hole in it: its lit windows go out.
    if (sim.buildingCells?.version !== this.cellsNightVersion) {
      this.cellsNightVersion = sim.buildingCells?.version;
      for (const c of sim.buildingCells?.broken || []) this.night.hideBuilding?.(c.building);
    }
    const spawnCameraView = spawnView(this.camera);
    for (const c of sim.police)
      if (c.spawnProof && c.state === "active") {
        const key = `${c.id}:${c.generation}`;
        if (!this.spawnFirstFrames.has(key)) {
          this.spawnFirstFrames.add(key);
          this.spawnDisplayLog.push({
            key,
            time: sim.elapsed,
            born: c.spawnedAt,
            age: sim.elapsed - c.spawnedAt,
            x: c.x,
            z: c.z,
            bodyOutside: inspectSpawn(spawnCameraView, c, c.angle, 0).outside,
            safeOutside: inspectSpawn(spawnCameraView, c, c.angle, 2).outside,
          });
        }
        if (
          !this.spawnEntryKeys.has(key) &&
          !inspectSpawn(spawnCameraView, c, c.angle, 0).outside &&
          this.cameraRig.visible(c, this.buildings)
        ) {
          this.spawnEntryKeys.add(key);
          this.spawnEntries.push({
            key,
            time: sim.elapsed,
            age: sim.elapsed - c.spawnedAt,
            x: c.x,
            z: c.z,
          });
        }
      }
    this.wreckRenderer.update(sim, this.camera);
    // Items: shield bubble, repair ring, CLEAR shockwave (and the landed
    // fragments it sweeps from the explosion, wall and facility debris).
    this.itemFx.update(sim, this.player, (x, z, r) => {
      this.effects.debris.removeNear(x, z, r);
      this.cells.removeNear(x, z, r);
      this.locations?.clearNear(x, z, r);
    });
    this.abilityFx.update(sim, this.player);
    this.lastSimForDecoy = sim;
    this.occlusion.update(this.camera.position, p, dt);
    if ((sim.timeOfDay || "day") !== this.tod) this.applyTimeOfDay(sim.timeOfDay || "day");
    if (this.tod === "night") {
      this.night.update(sim, this.buildings, this.camera, this.extraLamps);
      this.nightFlash *= Math.exp(-dt * 5);
      this.hemi.intensity = NIGHT.hemi + this.nightFlash * 1.6;
    }
    if (running) this.sampleMetrics(sim, dt);
    if (this.quality?.on) this.quality.street.frame(sim, dt); // (15th round: C's city look, render/street-look.js)
    this.quality?.frame(); // (14th round: shadows follow the drawn view)
    this.dustLink.update(sim); // (14th round: the rules' dust clouds to the effect)
    this.cameraRig.withShake(dt, sim.elapsed, () => {
      this.syncCamera(); // (with the shake)
      this.renderer.render(this.scene, this.camera);
    });
    this.syncCamera();
    this.lastMainCalls = this.renderer.info.render.calls;
  }
  // Where the player's car is on screen (debug / tests).
  playerScreen() {
    return this.lastPlayer ? this.cameraRig.playerScreen(this.lastPlayer) : null;
  }
  // V2.0: the on-screen arrow (escape gate, or the mission's next item).
  get guidanceView() {
    // (CITY CHAOS: screen-edge markers instead, see chaosMarks. CHAOS MODE:
    // the panel points at the mission's target - chaos-run.js chaosRunGuide.)
    if (this.lastSimChaosRun) return this.pickups.view;
    if (this.lastSimChaos) return null;
    return this.roadEvents.view || this.pickups.view || this.targetView.view;
  }
  get chaosMarks() {
    return this.chaos.marks;
  }
  // DECOY off screen: its HUD edge marker (render/abilities.js).
  get decoyMark() {
    return this.lastSimForDecoy ? this.abilityFx.decoyMark(this.lastSimForDecoy, this.camera) : null;
  }
  captureFrame(width, height) {
    const target = new THREE.WebGLRenderTarget(width, height);
    const previous = this.renderer.getRenderTarget();
    const pixels = new Uint8Array(width * height * 4);
    try {
      this.renderer.setRenderTarget(target);
      this.renderer.render(this.scene, this.camera);
      this.renderer.readRenderTargetPixels(target, 0, 0, width, height, pixels);
      return pixels;
    } finally {
      this.renderer.setRenderTarget(previous);
      target.dispose();
    }
  }
  resetMetrics() {
    this.spawnFirstFrames = new Set();
    this.spawnEntryKeys = new Set();
    this.spawnDisplayLog = [];
    this.spawnEntries = [];
    this.screenMetrics = {
      sampledSeconds: 0,
      policeVisibleSeconds: 0,
      visibleExplosions: 0,
      explosions: 0,
      nearestDistanceTime: 0,
      chaseSeconds: 0,
    };
    this.metricTime = 0;
    this.lastExplosionMetric = 0;
  }
  sampleMetrics(sim, dt) {
    for (const event of sim.events)
      if (event.id > this.lastExplosionMetric) {
        this.lastExplosionMetric = event.id;
        if (event.type === "item") continue;
        this.screenMetrics.explosions++;
        if (this.cameraRig.visible({ ...event, y: 2 }, this.buildings))
          this.screenMetrics.visibleExplosions++;
      }
    this.metricTime += dt;
    if (this.metricTime < 0.2) return;
    const duration = this.metricTime;
    this.metricTime = 0;
    const active = sim.police.filter((c) => c.state === "active");
    const nearest = Math.min(
      220,
      ...active.map((c) => Math.hypot(c.x - sim.player.x, c.z - sim.player.z)),
    );
    this.screenMetrics.sampledSeconds += duration;
    this.screenMetrics.nearestDistanceTime += nearest * duration;
    if (nearest < 35) this.screenMetrics.chaseSeconds += duration;
    if (active.some((c) => this.cameraRig.visible(c, this.buildings)))
      this.screenMetrics.policeVisibleSeconds += duration;
  }
  // DAY: the scene as built (bright, colourful). NIGHT: dark blue sky and
  // fog, a cool moonlight that keeps every shape readable, glowing signs,
  // and the cheap night lights (night.js). Switched only between runs.
  applyTimeOfDay(tod) {
    this.tod = tod;
    this.gfx?.setNight(tod === "night");
    const night = tod === "night", d = this.dayLook;
    const sky = night ? new THREE.Color(NIGHT.sky) : d.sky;
    this.renderer.setClearColor(sky);
    this.scene.fog.color.copy(sky);
    this.hemi.color.set(night ? NIGHT.hemiSky : d.hemiSky);
    this.hemi.groundColor.set(night ? NIGHT.hemiGround : d.hemiGround);
    this.hemi.intensity = night ? NIGHT.hemi : d.hemi;
    this.sun.color.set(night ? NIGHT.moon : d.sun);
    this.sun.intensity = night ? NIGHT.moonIntensity : d.sunIntensity;
    this.renderer.toneMappingExposure = night ? NIGHT.exposure : d.exposure;
    this.nightFlash = 0;
    this.night.setOn(night);
    this.weather?.applyLook(this);
    // Signs and textured boards glow with their own picture at night;
    // emissive parts (police light bars, lamp heads) glow harder.
    this.scene.traverse((o) => {
      const mats = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
      for (const m of mats) {
        if (!m || !("emissive" in m)) continue;
        if (m.userData.wholeCar) {
          // (vehicles/low.js: a car, not a sign; it only mirrors less sky.)
          m.envMapIntensity = m.userData.env * (night ? 0.35 : 1);
          continue;
        }
        if (m.userData.dayEmissive === undefined) m.userData.dayEmissive = m.emissiveIntensity;
        if (m.map && !m.userData.sign) m.userData.sign = true;
        if (m.userData.sign) {
          m.emissiveMap = night ? m.map : null;
          m.emissive.set(night ? 0xffffff : 0x000000);
          m.emissiveIntensity = night ? 0.75 : m.userData.dayEmissive;
          m.needsUpdate = true;
        } else if (m.emissive.getHex() !== 0) m.emissiveIntensity = m.userData.dayEmissive * (night ? 1.8 : 1);
      }
    });
  }
  reset() {
    this.dustLink.reset();
    this.quality?.street.reset();
    this.roadEvents.reset();
    this.wreckRenderer.reset();
    this.itemFx.reset();
    this.abilityFx.reset();
    this.officers.reset();
    this.cityLife.reset();
    this.pickups.reset();
    this.cargoFx.reset();
    this.hiddenObjects.reset();
    this.missionObjects.reset();
    this.checkpoints.reset();
    this.port.reset();
    this.chaos.reset();
    this.targetView.reset();
    this.carrierView.reset();
    this.destroyerView.reset();
    this.hitFx.reset();
    this.impactFx.reset();
    this.floatingScores.reset();
    this.water.reset();
    this.cameraRig.reset();
    this.trails.reset();
    this.resetMetrics();
    this.follow.set(0, 0, 8);
    this.occlusion.reset();
    this.effects.reset();
    this.player.rotation.set(0, 0, 0);
  }
}

// The player car stays visible behind buildings, facilities and the
// elevated road: its own pixels are marked in the stencil buffer, and a
// flat bright silhouette is drawn only where something nearer covers it
// (never over the car itself). The car's materials are its own copies.
const XRAY = new THREE.MeshBasicMaterial({
  color: 0xffe14a,
  transparent: true,
  opacity: 0.55,
  depthWrite: false,
  depthFunc: THREE.GreaterDepth,
  stencilWrite: true,
  stencilRef: 1,
  stencilFunc: THREE.NotEqualStencilFunc,
  stencilFail: THREE.KeepStencilOp,
  stencilZFail: THREE.KeepStencilOp,
  stencilZPass: THREE.KeepStencilOp,
});
// 10th round (continuous play): a car model taken off for another one
// (car change, material switch) kept its geometries on the GPU - and in the
// renderer's own lists - for the rest of the page's life: ~20 geometries
// more with every car change. Its geometries and the material copies
// addXray made for it are freed (the shared see-through material and the
// textures stay; a geometry shared with another model is uploaded again
// when that one is drawn).
function disposeCarModel(model) {
  model.traverse((o) => {
    o.geometry?.dispose?.();
    if (o.userData.xray) return;
    for (const m of [].concat(o.material || [])) m?.dispose?.();
  });
}
export function addXray(model) {
  const meshes = [];
  model.traverse((o) => {
    if (o.isMesh && !o.userData.xray) meshes.push(o);
  });
  for (const o of meshes) {
    const own = (m) => {
      const c = m.clone();
      c.onBeforeCompile = m.onBeforeCompile;
      c.customProgramCacheKey = m.customProgramCacheKey;
      c.stencilWrite = true;
      c.stencilRef = 1;
      c.stencilFunc = THREE.AlwaysStencilFunc;
      c.stencilZPass = THREE.ReplaceStencilOp;
      return c;
    };
    o.material = Array.isArray(o.material) ? o.material.map(own) : own(o.material);
    if ((o.material.map && !o.material.userData.wholeCar) || o.material.transparent) continue; // decals, glass: the body covers them
    const x = new THREE.Mesh(o.geometry, XRAY);
    x.userData.xray = true;
    x.renderOrder = 20;
    x.castShadow = x.receiveShadow = false;
    x.frustumCulled = o.frustumCulled;
    o.add(x);
  }
}
