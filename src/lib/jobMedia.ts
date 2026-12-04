// Shared helpers for the job ticket pages (/ticket/ and /jobs/admin/) and the
// public before-and-after gallery.
import { uploadFile } from '@/lib/uploader';

export const CATEGORY_LABELS: Record<string, string> = {
  driveway: 'Driveway repair',
  clearing: 'Land clearing',
  mulching: 'Forestry mulching',
  'fence-line': 'Fence line clearing',
  excavation: 'Excavation',
  other: 'Other work',
};
// Driveway work leads every list (positioning: "the driveway repair guys").
export const CATEGORY_ORDER = ['driveway', 'clearing', 'mulching', 'fence-line', 'excavation', 'other'];

export const imgUrl = (id: string) => `/api/dispatch/img/${id}`;
export const videoUrl = (id: string) => `/api/media/${id}`;

export type Media = {
  id: string;
  kind: 'photo' | 'video';
  label: string;
  caption: string;
  takenAt: string;
  at: string;
  by: string;
};

export type FleetItem = { id: string; name: string; kind: 'truck' | 'trailer' | 'machine' | 'attachment' | 'tool' };
export type Material = { id: string; item: string; qty: string; unit: string; supplier: string; cost: string; receipt: string; by: string; at: string };

const MAX_SIDE = 2000;

// Shrink a phone photo to at most 2000 px so it sends fast on one bar of signal
// and stays under the 4 MB limit. Falls back to the original file.
export async function shrinkPhoto(file: File): Promise<Blob> {
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', 0.85));
    if (blob) return blob;
  } catch {
    /* send as is */
  }
  return file;
}

// Upload one photo; returns its id. `auth` is either {t: ticket token} or {adminKey}.
export async function uploadPhoto(file: File, auth: { t?: string; adminKey?: string }): Promise<string> {
  const body = await shrinkPhoto(file);
  const qs = auth.t ? `?t=${encodeURIComponent(auth.t)}` : '';
  let last = '';
  for (let i = 0; i < 4; i++) {
    try {
      const res = await fetch(`/api/dispatch/upload${qs}`, {
        method: 'POST',
        headers: auth.adminKey ? { 'x-admin-key': auth.adminKey } : {},
        body,
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) return data.id as string;
      last = data.error || `Error ${res.status}`;
      if (res.status < 500) break;
    } catch (e) {
      last = (e as Error).message;
    }
    await new Promise((r) => setTimeout(r, 1000 * 2 ** i));
  }
  throw new Error(last || 'Upload failed');
}

// Upload a photo or a video (videos go in pieces through /api/upload).
export async function uploadMedia(
  file: File,
  auth: { t?: string; adminKey?: string },
  onProgress: (p: number) => void,
): Promise<{ id: string; kind: 'photo' | 'video' }> {
  const isVideo = file.type.startsWith('video/') || /\.(mov|mp4|m4v|3gp|webm)$/i.test(file.name);
  if (isVideo) return { id: await uploadFile(file, 'job', onProgress), kind: 'video' };
  const id = await uploadPhoto(file, auth);
  onProgress(1);
  return { id, kind: 'photo' };
}

export const fmtTime = (iso?: string) =>
  iso
    ? new Date(iso).toLocaleString('en-US', {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
        timeZone: 'America/New_York',
      })
    : '';
