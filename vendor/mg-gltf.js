// MathGem GLTF/Draco loader bridge (ES module, dynamically imported by mathgem-assets.js).
// Uses the vendored Three.js r160 GLTFLoader + DRACOLoader with the classic global THREE build.
import { GLTFLoader } from './gltf/GLTFLoader.js';
import { DRACOLoader } from './gltf/DRACOLoader.js';
window.MathGemGLTF = { GLTFLoader, DRACOLoader, version: 'r160' };
window.dispatchEvent(new CustomEvent('mathgem-gltf-ready'));
