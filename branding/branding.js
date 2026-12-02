/* =============================================================================
   lintasjbACS — penyesuaian UI saat runtime
   - Mengganti seluruh teks "GenieACS" pada document.title menjadi brand.
   - Memastikan logo header memakai logo lintasjbACS.
   Tagline halaman login diatur lewat CSS (branding.css.template).
   ============================================================================= */
(function () {
  "use strict";

  var brand = (window.LINTASJB_BRAND && window.LINTASJB_BRAND.name) || "lintasjbACS";

  function brandTitle(value) {
    return String(value == null ? "" : value).replace(/GenieACS/g, brand);
  }

  // Patch document.title agar perubahan judul oleh SPA ikut di-brand.
  try {
    var desc = Object.getOwnPropertyDescriptor(Document.prototype, "title");
    if (desc && desc.set && desc.get) {
      Object.defineProperty(document, "title", {
        configurable: true,
        enumerable: desc.enumerable,
        get: function () {
          return desc.get.call(document);
        },
        set: function (value) {
          desc.set.call(document, brandTitle(value));
        },
      });
    }
  } catch (err) {
    /* tidak fatal */
  }

  document.title = brandTitle(document.title);

  function enhance() {
    var logo = document.querySelector("#header > .logo > img");
    if (logo) {
      logo.setAttribute("alt", brand);
      var src = logo.getAttribute("src") || "";
      if (src.indexOf("logo-") === 0 || src === "logo.svg") {
        logo.setAttribute("src", "/branding/logo.svg");
      }
    }

  }

  var scheduled = false;
  function scheduleEnhance() {
    if (scheduled) return;
    scheduled = true;
    (window.requestAnimationFrame || window.setTimeout)(function () {
      scheduled = false;
      try {
        enhance();
      } catch (err) {
        /* abaikan */
      }
    }, 16);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", scheduleEnhance);
  } else {
    scheduleEnhance();
  }

  try {
    var observer = new MutationObserver(scheduleEnhance);
    observer.observe(document.documentElement, { childList: true, subtree: true });
  } catch (err) {
    window.setTimeout(enhance, 800);
  }
})();
