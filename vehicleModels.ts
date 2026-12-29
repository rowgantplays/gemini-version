// three.js loader for the three vehicles. Files go in /public/models/
// Models are in metres, front = +Z, wheels at y = 0.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

export type VehicleKind = 'taxi' | 'scooter' | 'auto';
// If a vehicle drives backwards or sideways, set this to Math.PI or ±Math.PI / 2
const YAW_OFFSET = 0;

const loader = new GLTFLoader();
const cache = new Map<VehicleKind, Promise<THREE.Group>>();

export function loadVehicle(kind: VehicleKind): Promise<THREE.Group> {
  let base = cache.get(kind);
  if (!base) {
    base = loader.loadAsync(`/models/${kind}.glb`).then((g) => g.scene);
    base.catch(() => cache.delete(kind));
    cache.set(kind, base);
  }
  return base.then((scene) => {
    const wrapper = new THREE.Group();
    const model = scene.clone(true); // shares geometry and textures
    model.rotation.y = YAW_OFFSET;
    wrapper.add(model);
    return wrapper;
  });
}
