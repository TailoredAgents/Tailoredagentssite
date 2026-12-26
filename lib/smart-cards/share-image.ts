// Caller checks the active card first. Only resolved, public artwork inputs belong
// in the key. Logo, portrait files and layouts are fixed for a production build.
type Artwork = { bytes: ArrayBuffer; headers: Headers };
const images = new Map<string, Promise<Artwork>>();
const maxEntries = 12;
const maxBytesPerImage = 1024 * 1024;

export async function shareImage(
  layout: 'card' | 'insurance' | 'freight',
  profile: { slug: string; display_name: string; title?: string | null },
  render: () => Promise<Response>,
) {
  const key = JSON.stringify([layout, profile.slug, profile.display_name, layout === 'card' && profile.title]);
  let pending = images.get(key);
  if (!pending) {
    // Concurrent requests for one profile share the expensive render, never a consumed stream.
    pending = render().then(async response => {
      if (!response.ok || response.headers.get('content-type') !== 'image/png') {
        throw new Error('Share image render failed');
      }
      return { bytes: await response.arrayBuffer(), headers: response.headers };
    });
    if (images.size >= maxEntries) images.delete(images.keys().next().value!);
  } else {
    images.delete(key);
  }
  images.set(key, pending);
  try {
    const { bytes, headers } = await pending;
    if (bytes.byteLength > maxBytesPerImage && images.get(key) === pending) images.delete(key);
    return new Response(bytes, { headers });
  } catch (error) {
    if (images.get(key) === pending) images.delete(key);
    throw error;
  }
}
