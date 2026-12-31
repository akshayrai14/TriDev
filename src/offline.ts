/**
 * Registers the build's service worker (src/serviceWorker.js), which keeps the
 * scripts, props, skies and textures on the device so a return visit does not
 * wait on the network.
 */
export async function keepOffline(): Promise<void> {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  try {
    await navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`);
    const registration = await navigator.serviceWorker.ready;
    const remember = (entries: PerformanceEntry[]) => {
      const urls = entries
        .filter(entry => !(entry as PerformanceResourceTiming).workerStart && entry.name.startsWith(location.origin + '/'))
        .map(entry => entry.name);
      if (urls.length) registration.active?.postMessage({ type: 'remember', urls });
    };
    remember(performance.getEntriesByType('resource'));
    // Downloads already in flight at takeover only appear in Resource Timing when they finish.
    if ('PerformanceObserver' in window) {
      new PerformanceObserver(list => remember(list.getEntries())).observe({ entryTypes: ['resource'] });
    }
  } catch (error) {
    console.warn('Offline caching is unavailable, so the walk will stream from the network.', error);
  }
}
