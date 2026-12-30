import { useCallback, useEffect, useState } from 'react';

export const MIN_WALLPAPER_WIDTH = 1280;
export const MIN_WALLPAPER_HEIGHT = 720;
export const MAX_WALLPAPER_WIDTH = 1920;
export const MAX_WALLPAPER_HEIGHT = 1080;

export interface IloiloWallpaperPreset {
  id: string;
  name: string;
  location: string;
  imageUrl: string;
  /** CSS gradient fallback while the HD wallpaper image decodes */
  fallbackGradient: string;
}

export const ILOILO_WALLPAPER_PRESETS: IloiloWallpaperPreset[] = [
  {
    id: 'miagao_dawn',
    name: 'Miagao Church',
    location: 'Miagao · UNESCO Heritage',
    imageUrl: 'https://commons.wikimedia.org/wiki/Special:FilePath/Miagao_Church.jpg?width=1920',
    fallbackGradient: 'linear-gradient(135deg, #bae6fd 0%, #fde68a 52%, #fdba74 100%)',
  },
  {
    id: 'gigantes_lagoon',
    name: 'Islas de Gigantes',
    location: 'Carles · Cabugao Gamay',
    imageUrl: 'https://commons.wikimedia.org/wiki/Special:FilePath/Gigantes_Island.jpg?width=1920',
    fallbackGradient: 'linear-gradient(135deg, #0ea5e9 0%, #2dd4bf 55%, #e0f2fe 100%)',
  },
  {
    id: 'iloilo_esplanade',
    name: 'Iloilo River Esplanade',
    location: 'Iloilo City · Riverside',
    imageUrl: 'https://commons.wikimedia.org/wiki/Special:FilePath/Iloilo_River_Esplanade.JPG?width=1920',
    fallbackGradient: 'linear-gradient(135deg, #c4b5fd 0%, #fda4af 50%, #5eead4 100%)',
  },
  {
    id: 'bucari_highlands',
    name: 'Bucari Pine Forest',
    location: 'Leon · Little Baguio of Iloilo',
    imageUrl: '/wallpapers/bucari-highlands.jpg',
    fallbackGradient: 'linear-gradient(135deg, #cbd5e1 0%, #86efac 52%, #0f766e 100%)',
  },
  {
    id: 'southern_coast',
    name: 'Iloilo Strait & Guimaras',
    location: 'Iloilo Coastline · Scenic Bay',
    imageUrl:
      'https://commons.wikimedia.org/wiki/Special:FilePath/Iloilo_Strait_with_Guimaras_Island_in_the_background.JPG?width=1920',
    fallbackGradient: 'linear-gradient(135deg, #7dd3fc 0%, #6ee7b7 52%, #0284c7 100%)',
  },
];

export interface UserWallpaperPreference {
  mode: 'none' | 'preset' | 'custom';
  presetId?: string;
  customDataUrl?: string;
  customName?: string;
  customWidth?: number;
  customHeight?: number;
}

const DEFAULT_WALLPAPER_PREF: UserWallpaperPreference = { mode: 'none' };

function wallpaperStorageKey(userId: string): string {
  return `iupod_user_wallpaper_v1_${userId}`;
}

function glassStorageKey(userId: string): string {
  return `iupod_glass_mode_v1_${userId}`;
}

const appearanceListeners = new Set<() => void>();
function emitAppearanceChange() {
  appearanceListeners.forEach((fn) => fn());
}

export function loadUserWallpaper(userId?: string | null): UserWallpaperPreference {
  if (typeof window === 'undefined' || !userId) return DEFAULT_WALLPAPER_PREF;
  try {
    const raw = window.localStorage.getItem(wallpaperStorageKey(userId));
    if (!raw) return DEFAULT_WALLPAPER_PREF;
    const parsed = JSON.parse(raw) as Partial<UserWallpaperPreference>;
    if (
      parsed.mode === 'preset' &&
      parsed.presetId &&
      ILOILO_WALLPAPER_PRESETS.some((p) => p.id === parsed.presetId)
    ) {
      return { mode: 'preset', presetId: parsed.presetId };
    }
    if (
      parsed.mode === 'custom' &&
      typeof parsed.customDataUrl === 'string' &&
      parsed.customDataUrl.startsWith('data:image/')
    ) {
      return {
        mode: 'custom',
        customDataUrl: parsed.customDataUrl,
        customName: parsed.customName || 'Custom Background',
        customWidth: parsed.customWidth,
        customHeight: parsed.customHeight,
      };
    }
    return DEFAULT_WALLPAPER_PREF;
  } catch {
    return DEFAULT_WALLPAPER_PREF;
  }
}

export function saveUserWallpaper(
  userId: string,
  pref: UserWallpaperPreference
): { success: boolean; error?: string } {
  if (typeof window === 'undefined') return { success: false, error: 'Browser storage unavailable.' };
  try {
    if (pref.mode === 'none') {
      window.localStorage.removeItem(wallpaperStorageKey(userId));
    } else {
      window.localStorage.setItem(wallpaperStorageKey(userId), JSON.stringify(pref));
    }
    emitAppearanceChange();
    return { success: true };
  } catch {
    return {
      success: false,
      error: 'Image is too large for browser storage. Try a slightly smaller JPEG/PNG photo.',
    };
  }
}

export function loadGlassModeEnabled(userId?: string | null): boolean {
  if (typeof window === 'undefined') return true;
  const key = userId ? glassStorageKey(userId) : 'iupod_glass_mode_v1_guest';
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === '0' || raw === 'false') return false;
    return true;
  } catch {
    return true;
  }
}

export function saveGlassModeEnabled(userId: string | null | undefined, enabled: boolean): void {
  if (typeof window === 'undefined') return;
  const key = userId ? glassStorageKey(userId) : 'iupod_glass_mode_v1_guest';
  try {
    window.localStorage.setItem(key, enabled ? '1' : '0');
    emitAppearanceChange();
  } catch {
    // non-fatal
  }
}

export function resolveWallpaperImageUrl(pref: UserWallpaperPreference): string | null {
  if (pref.mode === 'custom' && pref.customDataUrl) return pref.customDataUrl;
  if (pref.mode === 'preset' && pref.presetId) {
    return ILOILO_WALLPAPER_PRESETS.find((p) => p.id === pref.presetId)?.imageUrl || null;
  }
  return null;
}

export async function processCustomWallpaperFile(file: File): Promise<{
  success: boolean;
  dataUrl?: string;
  width?: number;
  height?: number;
  error?: string;
}> {
  if (!file.type.startsWith('image/')) {
    return { success: false, error: 'Please select a JPG, PNG, or WebP image file.' };
  }
  if (file.size > 15 * 1024 * 1024) {
    return { success: false, error: 'Image file exceeds 15 MB. Please choose a smaller image.' };
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not decode image file.'));
      el.src = objectUrl;
    });

    const origW = img.naturalWidth || img.width;
    const origH = img.naturalHeight || img.height;

    if (origW < MIN_WALLPAPER_WIDTH || origH < MIN_WALLPAPER_HEIGHT) {
      return {
        success: false,
        error: `Resolution too low (${origW}×${origH}px). Minimum required is ${MIN_WALLPAPER_WIDTH}×${MIN_WALLPAPER_HEIGHT} (HD) so the background fills your screen crisply.`,
      };
    }

    // Preserve aspect ratio while fitting within Full HD (1920x1080) max for fast 60fps rendering & local storage safety
    const scale = Math.min(1, MAX_WALLPAPER_WIDTH / origW, MAX_WALLPAPER_HEIGHT / origH);
    const outW = Math.max(MIN_WALLPAPER_WIDTH, Math.round(origW * scale));
    const outH = Math.max(MIN_WALLPAPER_HEIGHT, Math.round(origH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return { success: false, error: 'Browser canvas unavailable to optimize wallpaper.' };
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, outW, outH);

    // Progressive JPEG compression so it stays sharp and fits comfortably in localStorage
    let dataUrl = canvas.toDataURL('image/jpeg', 0.84);
    if (dataUrl.length > 1_400_000) {
      dataUrl = canvas.toDataURL('image/jpeg', 0.72);
    }
    if (dataUrl.length > 2_000_000) {
      dataUrl = canvas.toDataURL('image/jpeg', 0.6);
    }

    return {
      success: true,
      dataUrl,
      width: outW,
      height: outH,
    };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Unable to process uploaded image.',
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function useUserAppearance(userId?: string | null) {
  const [glassEnabled, setGlassState] = useState<boolean>(() => loadGlassModeEnabled(userId));
  const [wallpaper, setWallpaperState] = useState<UserWallpaperPreference>(() =>
    loadUserWallpaper(userId)
  );

  useEffect(() => {
    const sync = () => {
      setGlassState(loadGlassModeEnabled(userId));
      setWallpaperState(loadUserWallpaper(userId));
    };
    appearanceListeners.add(sync);
    sync();
    return () => {
      appearanceListeners.delete(sync);
    };
  }, [userId]);

  const setGlassEnabled = useCallback(
    (next: boolean) => {
      saveGlassModeEnabled(userId, next);
    },
    [userId]
  );

  const setWallpaper = useCallback(
    (pref: UserWallpaperPreference) => {
      if (!userId) return { success: false, error: 'Sign in first to save a workspace background.' };
      return saveUserWallpaper(userId, pref);
    },
    [userId]
  );

  return {
    glassEnabled,
    setGlassEnabled,
    wallpaper,
    setWallpaper,
    wallpaperUrl: resolveWallpaperImageUrl(wallpaper),
  };
}
