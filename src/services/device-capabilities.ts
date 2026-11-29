export interface DeviceCapabilities {
  webgpu: "available" | "not-detected";
  webAssembly: boolean;
  workers: boolean;
  storageEstimate: { usage?: number; quota?: number } | null;
  modelInstalled: false;
  inferenceActive: false;
}

export async function detectDeviceCapabilities(): Promise<DeviceCapabilities> {
  let storageEstimate: DeviceCapabilities["storageEstimate"] = null;
  try {
    if (navigator.storage?.estimate) {
      const estimate = await navigator.storage.estimate();
      storageEstimate = { usage: estimate.usage, quota: estimate.quota };
    }
  } catch {
    storageEstimate = null;
  }

  return {
    webgpu: "gpu" in navigator ? "available" : "not-detected",
    webAssembly: typeof WebAssembly === "object",
    workers: typeof Worker === "function",
    storageEstimate,
    modelInstalled: false,
    inferenceActive: false,
  };
}
