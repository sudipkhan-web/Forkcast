/**
 * Shows a notification on the device, asking for permission first if it was never asked.
 *
 * Chrome on Android throws on `new Notification()` and only allows the service worker's
 * showNotification(), which also works on desktop. Safari on iPhone has no `Notification` at all
 * until the app is added to the Home Screen.
 *
 * Never throws: a missing device notification must not stop the code around it.
 */
export async function showDeviceNotification(title: string, body: string, tag?: string): Promise<void> {
  try {
    if (typeof window === 'undefined' || !('Notification' in window) || !('serviceWorker' in navigator)) return;
    const permission = Notification.permission === 'default'
      ? await Notification.requestPermission()
      : Notification.permission;
    if (permission !== 'granted') return;
    const registration = await navigator.serviceWorker.ready;
    await registration.showNotification(title, {
      body,
      icon: '/icon-192.png',
      badge: '/icon-192.png',
      ...(tag ? { tag } : {}),
    });
  } catch (err) {
    console.warn('Could not show a device notification:', err);
  }
}
