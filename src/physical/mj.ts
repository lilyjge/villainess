import load from '@mujoco/mujoco'
const binary =
  typeof document === 'undefined' ? null : document.getElementById('mujoco-wasm')?.textContent
export const mj = await load(
  binary ? { wasmBinary: Uint8Array.from(atob(binary), (c) => c.charCodeAt(0)) } : {},
)
