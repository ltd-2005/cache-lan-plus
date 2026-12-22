// Only in the Android app: sharing and saving the result card, which a browser does by itself and an Android WebView does not.
(() => {
  const app = window.AndroidApp; if (!app) return;
  const base64 = blob => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result.slice(r.result.indexOf(',') + 1)); r.onerror = no; r.readAsDataURL(blob); });
  navigator.canShare = d => !!(d && d.files && d.files.length === 1);
  navigator.share = async d => app.share(await base64(d.files[0]), d.text || '');
  document.addEventListener('click', e => {
    const a = e.target.closest && e.target.closest('a[download]'); if (!a || !a.href.startsWith('blob:')) return;
    e.preventDefault(); fetch(a.href).then(r => r.blob()).then(base64).then(b => app.save(b));
  }, true);
})();
