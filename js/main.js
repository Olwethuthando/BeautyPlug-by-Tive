import { initStore } from "./store.js";

{
  const toggle = document.querySelector(".menu-toggle");
  const nav = document.getElementById("siteNav");
  if (toggle && nav) {
    toggle.addEventListener("click", () => {
      const open = nav.classList.toggle("open");
      toggle.setAttribute("aria-expanded", String(open));
    });
  }
  const page = document.body.dataset.page;
  document.querySelectorAll(`[data-nav="${page}"]`).forEach((a) => a.classList.add("active"));
  const yr = document.getElementById("yr");
  if (yr) yr.textContent = new Date().getFullYear();

  initStore().then((s) => {
    if (s.mode === "demo") document.getElementById("previewBar")?.classList.remove("hidden");
  });
}
