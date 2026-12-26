import { router, type Href } from 'expo-router';
import { switchHome } from './data';

const places = ['passes', 'bookings', 'access-requests', 'members', 'transfers', 'maintenance', 'posts', 'fees', 'login-changes'];

/** Opens the place a notification points to. Anything we don't know opens the list of notifications. */
export async function openLink(link: string | null) {
  const [, place, id] = /^\/([a-z-]+)\/(\d+)$/.exec(link ?? '') ?? [];
  if (place === 'units') {
    await switchHome(Number(id)).catch(() => {});
    router.navigate('/');
  } else if (place === 'profile-changes') router.push('/edit-profile');
  else if (places.includes(place)) router.push(`/${place}/${id}` as Href);
  else router.push('/notifications');
}
