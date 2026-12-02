import { SERVICE_GROUPS, rand } from "./services-data.js";

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const rows = (items) =>
  items.map((i) => `<li><span>${esc(i.name)}</span><span class="dots"></span><span class="amt">${rand(i.price)}</span></li>`).join("");

{
  const main = SERVICE_GROUPS.filter((g) => g.image);
  const other = SERVICE_GROUPS.filter((g) => !g.image);

  document.getElementById("heroFacts").innerHTML = main
    .map((g) => `<li>${esc(g.name)} from ${rand(Math.min(...g.items.filter((i) => !i.id.includes("refill")).map((i) => i.price)))}</li>`)
    .join("");

  document.getElementById("svcGrid").innerHTML = main
    .map(
      (g) => `
      <article class="svc-card">
        <img src="${g.image}" alt="${esc(g.name)} lash set" loading="lazy">
        <div class="svc-body">
          <h3>${esc(g.name)}</h3>
          <p class="muted">${esc(g.blurb)}</p>
          <ul class="price-rows">${rows(g.items)}</ul>
          <a class="btn btn-primary btn-sm" href="booking.html#${g.id}">Book ${esc(g.name.toLowerCase())}</a>
        </div>
      </article>`
    )
    .join("");

  document.getElementById("extraRow").innerHTML = other
    .map((g) => `<strong>${esc(g.blurb)}</strong><ul class="price-rows">${rows(g.items)}</ul>`)
    .join("");

  // Gallery arrows
  const gal = document.getElementById("gallery");
  const step = (dir) => {
    const fig = gal.querySelector("figure");
    gal.scrollBy({ left: dir * (fig ? fig.offsetWidth + 16 : 300), behavior: "smooth" });
  };
  document.getElementById("galPrev").addEventListener("click", () => step(-1));
  document.getElementById("galNext").addEventListener("click", () => step(1));
  gal.addEventListener("keydown", (e) => {
    if (e.key === "ArrowLeft") step(-1);
    if (e.key === "ArrowRight") step(1);
  });

  // Video: pause button, respect reduced motion, keep both videos in step
  const vids = [...document.querySelectorAll(".hero video")];
  const btn = document.getElementById("videoToggle");
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const pauseIcon = '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M7 5h4v14H7zM13 5h4v14h-4z"/></svg>';
  const playIcon = '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>';
  const setPlaying = (on) => {
    vids.forEach((v) => {
      if (on) {
        const p = v.play();
        if (p) p.catch(() => {});
      } else v.pause();
    });
    btn.innerHTML = on ? pauseIcon : playIcon;
    btn.setAttribute("aria-label", on ? "Pause video" : "Play video");
  };
  if (reduce) setPlaying(false);
  btn.addEventListener("click", () => setPlaying(vids[0].paused));
}
