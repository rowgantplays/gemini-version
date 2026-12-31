const link = (el, url, newTab) => {
  el.href = url;
  if (newTab) { el.target = "_blank"; el.rel = "noopener"; }
};
document.querySelectorAll(".js-play").forEach(a => link(a, CONFIG.GAME_URL, true));
document.querySelectorAll(".js-apk").forEach(a => {
  if (CONFIG.APK_URL) link(a, CONFIG.APK_URL);
  else { a.textContent = "Android download coming soon"; a.setAttribute("aria-disabled", "true"); }
});
if (CONFIG.CONTACT_EMAIL) { const m = document.getElementById("mail"); link(m, "mailto:" + CONFIG.CONTACT_EMAIL); m.textContent = CONFIG.CONTACT_EMAIL; }
if (CONFIG.PRIVACY_URL) { const p = document.getElementById("privacy"); link(p, CONFIG.PRIVACY_URL); p.textContent = "Privacy policy"; }
