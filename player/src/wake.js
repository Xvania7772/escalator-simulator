// Экран не гаснет, пока открыта живая сцена или «Вечер с альбомом» и играет музыка
let wake = null, no = false, want = false;
export async function keepAwake(on) {
  want = !!on;
  if (want && !wake && !no && navigator.wakeLock) {
    wake = 1;
    try { wake = await navigator.wakeLock.request('screen'); wake.addEventListener('release', () => { wake = null; }); if (!want) keepAwake(false); }
    catch (e) { wake = null; no = true; }
  } else if (!want && wake && wake.release) { const w = wake; wake = null; w.release().catch(() => {}); }
}
