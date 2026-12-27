/// <reference lib="webworker" />
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching'
import { NavigationRoute, registerRoute } from 'workbox-routing'
import type { Arrival } from './lib/alerts'
import { onPing, tidy } from './lib/live'

// The app's background helper. It keeps a copy of the app so it opens with no internet,
// and it wakes up when a purchase comes in while the app is closed.

declare const self: ServiceWorkerGlobalScope & { __WB_MANIFEST: { url: string; revision: string | null }[] }

precacheAndRoute(self.__WB_MANIFEST)
cleanupOutdatedCaches()
registerRoute(new NavigationRoute(createHandlerBoundToURL('index.html')))
self.addEventListener('install', () => void self.skipWaiting())
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()))

const windows = () => self.clients.matchAll({ type: 'window', includeUncontrolled: true })

self.addEventListener('push', (e) => {
  e.waitUntil((async () => {
    let message: Arrival | null = null
    try { message = e.data?.json() as Arrival } catch { /* not one of ours */ }
    const { title, body, tag, outcome, saved } = message?.id
      ? await onPing(message)
      : { title: 'Money Tracker', body: 'Open to see what\u2019s left.', tag: 'plain', outcome: null, saved: false }
    // iPhones turn pings off for good if one arrives without showing something, so this always shows.
    // If the phone refuses, the purchase is already saved, so carry on and tell the app.
    await self.registration.showNotification(title, { body, tag, icon: 'icon-192.png', badge: 'icon-192.png' }).catch(() => null)
    for (const w of await windows()) w.postMessage({ type: 'arrived', outcomes: outcome ? [outcome] : [] })
    if (saved && message) await tidy(message).catch(() => null)
  })())
})

self.addEventListener('notificationclick', (e) => {
  e.notification.close()
  e.waitUntil((async () => {
    const [open] = await windows()
    await (open ? open.focus() : self.clients.openWindow(self.registration.scope))
  })())
})
