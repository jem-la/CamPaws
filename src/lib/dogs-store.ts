import { useEffect, useState, useSyncExternalStore } from 'react';

import { api, apiBaseUrl, type DogProfileDto, type DogProfileRequestDto } from '@/lib/api';

// Shared list of dogs for every screen. Like auth-store, it's a small hand-rolled store:
// screens read it with a hook, and any change notifies them all so they re-render together.
export type PettingPolicy = 'ask' | 'yes' | 'no';

export type Dog = {
  id: string;
  name: string;
  // The first photo is the profile photo.
  photos: string[];
  furColor?: string;
  temperament?: string;
  petting: PettingPolicy;
  campusVisits?: string;
  location?: string;
  about?: string;
  likes: number;
  addedBy?: string;
  // undefined for unclaimed sample dogs
  ownerId?: number;
  latitude?: number;
  longitude?: number;
};

// `photos` may hold local URIs that still need uploading.
export type DogInput = Pick<
  Dog,
  'name' | 'photos' | 'furColor' | 'temperament' | 'petting' | 'campusVisits' | 'location' | 'about' | 'latitude' | 'longitude'
>;

export const TEMPERAMENTS = ['Friendly', 'Playful', 'Calm', 'Shy', 'Energetic', 'Protective'];
export const CAMPUS_VISITS = ['Every day', 'Most weekdays', 'Weekends', 'A few times a month', 'Rarely'];
export const PETTING_LABELS: Record<PettingPolicy, string> = {
  ask: 'Ask first',
  yes: 'Yes',
  no: 'No',
};

type State = {
  dogs: Dog[];
  liked: string[];
  status: 'idle' | 'loading' | 'ready' | 'error';
  error?: string;
};

const EMPTY: State = { dogs: [], liked: [], status: 'idle' };
let state: State = EMPTY;

export function resetDogsState() {
  inFlight = null;
  setState({ ...EMPTY });
}

const listeners = new Set<() => void>();
const setState = (next: Partial<State>) => {
  state = { ...state, ...next };
  listeners.forEach((l) => l());
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

// Small helpers: norm compares text loosely, opt turns blank strings into undefined.
const norm = (v?: string) => (v ?? '').trim().toLowerCase();
const opt = (v?: string | null) => (v && v.trim() ? v.trim() : undefined);

// Photos uploaded from another device are saved with that device's address (e.g. localhost), so point them at our server.
function reachablePhoto(url: string): string {
  const own = /^https?:\/\/[^/]+(\/api\/photos\/[^/?#]+)$/i.exec(url);
  return own ? `${apiBaseUrl()}${own[1]}` : url;
}

// Converts what the server sends into the shape the screens use.
function fromDto(d: DogProfileDto): Dog {
  return {
    id: String(d.dogId),
    name: d.name,
    photos: (d.photoUrls?.length ? d.photoUrls : d.photoUrl ? [d.photoUrl] : []).map(reachablePhoto),
    furColor: opt(d.furColor),
    temperament: opt(d.temperament),
    petting: d.pettingPolicy ?? (d.canBePetted ? 'yes' : 'ask'),
    campusVisits: opt(d.campusFrequency),
    location: opt(d.location),
    about: opt(d.about),
    likes: d.likeCount,
    addedBy: opt(d.addedBy),
    ownerId: d.ownerId ?? undefined,
    latitude: d.latitude ?? undefined,
    longitude: d.longitude ?? undefined,
  };
}

// The reverse of fromDto: uploads any local photos first, then builds the body to send.
async function toRequest(input: DogInput): Promise<DogProfileRequestDto> {
  // Upload sequentially so a slow connection isn't hit with five large uploads at once.
  const photoUrls: string[] = [];
  for (const uri of input.photos) photoUrls.push(await api.uploadPhoto(uri));
  return {
    name: input.name.trim(),
    photoUrls,
    furColor: opt(input.furColor),
    temperament: opt(input.temperament),
    campusFrequency: opt(input.campusVisits),
    location: opt(input.location),
    about: opt(input.about),
    pettingPolicy: input.petting,
    canBePetted: input.petting === 'yes',
    ...(input.latitude !== undefined && input.longitude !== undefined
      ? { latitude: input.latitude, longitude: input.longitude }
      : {}),
  };
}

// Replace a dog if we already have it, otherwise add it (new dogs go to the front when asked).
function upsert(dog: Dog, { prepend = false } = {}) {
  const exists = state.dogs.some((d) => d.id === dog.id);
  setState({
    dogs: exists
      ? state.dogs.map((d) => (d.id === dog.id ? dog : d))
      : prepend
        ? [dog, ...state.dogs]
        : [...state.dogs, dog],
  });
}

// Quick checks before sending. The backend repeats these, so this is only for fast feedback.
export function validateDog(input: DogInput): string | null {
  if (input.photos.length === 0) return 'Add at least one photo of the dog.';
  if (!input.name.trim()) return 'Give the dog a name.';
  if (input.name.trim().length > 80) return 'Dog name must be at most 80 characters.';
  return null;
}

// If a refresh is already running, callers share it instead of starting a second request.
let inFlight: Promise<void> | null = null;

export function refreshDogs(): Promise<void> {
  if (inFlight) return inFlight;
  setState({ status: 'loading', error: undefined });
  inFlight = Promise.all([api.listDogs(), api.likedDogIds().catch(() => [] as number[])])
    .then(([list, liked]) => setState({ dogs: list.map(fromDto).reverse(), liked: liked.map(String), status: 'ready' }))
    .catch((e: Error) => setState({ status: 'error', error: e.message }))
    .finally(() => {
      inFlight = null;
    });
  return inFlight;
}

export async function fetchDog(id: string): Promise<Dog> {
  const dog = fromDto(await api.getDog(id));
  upsert(dog);
  return dog;
}

export async function findDuplicates(input: DogInput, ignoreId?: string): Promise<Dog[]> {
  const list = await api.findDuplicates(input.name.trim(), opt(input.furColor), ignoreId);
  return list.map(fromDto);
}

export async function findPhotoMatch(photos: string[]): Promise<{ dog: Dog; similarity: number } | undefined> {
  let best: { dog: Dog; similarity: number } | undefined;
  for (const uri of photos) {
    if (/^https?:\/\//i.test(uri)) continue; // already saved
    const [top] = await api.matchDogPhoto(uri);
    if (top && (!best || top.similarity > best.similarity)) best = { dog: fromDto(top.dog), similarity: top.similarity };
  }
  return best;
}

export async function createDog(input: DogInput): Promise<Dog> {
  const error = validateDog(input);
  if (error) throw new Error(error);
  const body = await toRequest(input);
  const dog = fromDto(await api.createDog(body));
  upsert(dog, { prepend: true });
  return dog;
}

export async function updateDog(id: string, input: DogInput): Promise<Dog> {
  const error = validateDog(input);
  if (error) throw new Error(error);
  const dog = fromDto(await api.updateDog(id, await toRequest(input)));
  upsert(dog);
  return dog;
}

export async function deleteDog(id: string): Promise<void> {
  await api.deleteDog(id);
  setState({ dogs: state.dogs.filter((d) => d.id !== id), liked: state.liked.filter((x) => x !== id) });
}

export async function toggleLike(id: string): Promise<void> {
  const before = state.dogs.find((d) => d.id === id);
  const wasLiked = state.liked.includes(id);
  const apply = (liked: boolean, likes: number) => {
    if (before) upsert({ ...before, likes });
    setState({ liked: liked ? [...new Set([...state.liked, id])] : state.liked.filter((x) => x !== id) });
  };
  if (before) apply(!wasLiked, Math.max(0, before.likes + (wasLiked ? -1 : 1)));
  try {
    upsert(fromDto(await (wasLiked ? api.unlikeDog(id) : api.likeDog(id))));
  } catch (e) {
    if (before) apply(wasLiked, before.likes);
    throw e;
  }
}

export function useLiked(id: string): boolean {
  return useDogsState().liked.includes(id);
}

export function rankByLikes(dogs: Dog[]): Dog[] {
  return [...dogs].sort((a, b) => b.likes - a.likes || Number(a.id) - Number(b.id));
}

export function useDogsState(): State {
  return useSyncExternalStore(subscribe, () => state, () => state);
}

export function useDogs(): Dog[] {
  return useDogsState().dogs;
}

export function useDog(id: string | undefined): { dog?: Dog; error?: string } {
  const { dogs } = useDogsState();
  const dog = dogs.find((d) => d.id === id);
  const [error, setError] = useState<string | undefined>(undefined);
  useEffect(() => {
    if (!id || dog) return;
    let cancelled = false;
    fetchDog(id).catch((e: Error) => {
      if (!cancelled) setError(e.message);
    });
    return () => {
      cancelled = true;
    };
  }, [id, dog, setError]);
  return { dog, error };
}

const SWATCHES: [string, string][] = [
  ['white', '#f6efe6'],
  ['cream', '#f3e3c6'],
  ['tan', '#c58c59'],
  ['golden', '#d9a441'],
  ['gold', '#d9a441'],
  ['brown', '#7a4e2d'],
  ['chocolate', '#5a3620'],
  ['red', '#b5562f'],
  ['black', '#2b2626'],
  ['gray', '#8d8a8c'],
  ['grey', '#8d8a8c'],
  ['silver', '#bfc2c6'],
  ['brindle', '#6b4a2e'],
  ['blue', '#6f7d8c'],
];

export function furSwatches(furColor?: string): string[] {
  const text = norm(furColor);
  if (!text) return [];
  return SWATCHES.map(([word, hex]) => ({ hex, at: text.search(new RegExp(`\\b${word}\\b`)) }))
    .filter((s) => s.at >= 0)
    .sort((a, b) => a.at - b.at)
    .map((s) => s.hex)
    .filter((hex, i, arr) => arr.indexOf(hex) === i)
    .slice(0, 2);
}

const TINTS = ['#f7e6da', '#f4e8d2', '#e9edf0', '#e6efe3', '#f1e4ee'];
export function dogTint(dog: Pick<Dog, 'id'>): string {
  let h = 0;
  for (const c of dog.id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return TINTS[h % TINTS.length];
}
