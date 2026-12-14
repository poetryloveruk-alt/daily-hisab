import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const isSupabaseConfigured = Boolean(
  url && anonKey && !url.includes('your-project-ref') && !anonKey.includes('your-anon'),
);

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(url as string, anonKey as string)
  : null;

/** Upload a photo to the private "photos" bucket under the user's folder. Returns storage path. */
export async function uploadPhoto(file: File, folder: string): Promise<string> {
  if (!supabase) throw new Error('Supabase is not configured');
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) throw new Error('Not signed in');
  const ext = (file.name.split('.').pop() || 'jpg').toLowerCase();
  const path = `${auth.user.id}/${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const { error } = await supabase.storage.from('photos').upload(path, file, {
    cacheControl: '3600',
    upsert: false,
  });
  if (error) throw error;
  return path;
}

/** Signed URL for a private photo path (valid 1 hour). */
export async function photoSignedUrl(path: string | null): Promise<string | null> {
  if (!supabase || !path) return null;
  if (path.startsWith('http')) return path;
  const { data, error } = await supabase.storage.from('photos').createSignedUrl(path, 3600);
  if (error) return null;
  return data.signedUrl;
}
