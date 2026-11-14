/**
 * Capacitor Camera helper for CRM media workflows.
 * No-ops / returns null in browsers — existing <input type="file"> remains primary.
 */
"use client";

export type CapturedPhotoFile = {
  file: File;
  dataUrl?: string;
};

function isNativeCapacitor(): boolean {
  if (typeof window === "undefined") return false;
  const cap = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } })
    .Capacitor;
  try {
    return !!cap?.isNativePlatform?.();
  } catch {
    return false;
  }
}

function dataUrlToFile(dataUrl: string, filename: string): File {
  const [meta, b64] = dataUrl.split(",");
  const mime = /data:([^;]+)/.exec(meta)?.[1] || "image/jpeg";
  const bin = atob(b64 || "");
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new File([bytes], filename, { type: mime });
}

/**
 * Open device camera (native) or return null so callers fall back to file input.
 */
export async function capturePhotoForUpload(opts?: {
  quality?: number;
  source?: "camera" | "photos" | "prompt";
}): Promise<CapturedPhotoFile | null> {
  if (!isNativeCapacitor()) return null;
  try {
    const { Camera, CameraResultType, CameraSource } = await import(
      "@capacitor/camera"
    );
    const source =
      opts?.source === "photos"
        ? CameraSource.Photos
        : opts?.source === "prompt"
          ? CameraSource.Prompt
          : CameraSource.Camera;
    const photo = await Camera.getPhoto({
      quality: opts?.quality ?? 85,
      resultType: CameraResultType.DataUrl,
      source,
      correctOrientation: true,
    });
    if (!photo.dataUrl) return null;
    const file = dataUrlToFile(
      photo.dataUrl,
      `mm-capture-${Date.now()}.jpg`
    );
    return { file, dataUrl: photo.dataUrl };
  } catch {
    return null;
  }
}

export function canUseNativeCamera(): boolean {
  return isNativeCapacitor();
}
