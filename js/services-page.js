import { SERVICE_GROUPS, rand } from "./services-data.js";

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const HEAD = { classic: "Natural and defined", hybrid: "Soft, wispy texture", volume: "Full and fluffy" };
const EXTRA = {
  classic: "Best for a first set, for work, or if you love a natural look that still reads as “done”.",
  hybrid: "The in-between: a mix of single lashes and light fans gives texture and a wispy, fluffy finish.",
  volume: "For a bold, full lash line. Light handmade fans keep it comfortable even though it looks dramatic."
};

{
  const html = SERVICE_GROUPS.map((g, i) => {
    const list = `<ul class="price-rows">${g.items
      .map((it) => `<li><span>${esc(it.name)}</span><span class="dots"></span><span class="amt">${rand(it.price)}</span></li>`)
      .join("")}</ul>`;
    if (!g.image) {
      return `<div class="extra-row" id="${g.id}" style="margin-top:clamp(3rem,6vw,5rem)"><div><h3 style="margin:0">${esc(g.name)}</h3><p class="muted" style="margin:0">${esc(g.blurb)}</p></div>${list}</div>`;
    }
    return `
    <div class="detail ${i % 2 ? "flip" : ""}" id="${g.id}">
      <div class="detail-img"><img src="${g.image}" alt="${esc(g.name)} lash set" loading="lazy"></div>
      <div>
        <span class="eyebrow">${esc(g.name)} lashes</span>
        <h2>${esc(HEAD[g.id] || g.name)}</h2>
        <p class="lead">${esc(g.blurb)} ${esc(EXTRA[g.id] || "")} The cat-eye version lengthens the outer corners for a lifted, winged shape.</p>
        ${list}
        <a class="btn btn-primary" href="booking.html#${g.id}">Book ${esc(g.name.toLowerCase())}</a>
      </div>
    </div>`;
  }).join("");
  document.getElementById("details").innerHTML = html;
}
