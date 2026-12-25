// +Farm: dados de demonstração e interactividade
const $ = (s) => document.querySelector(s);
const norm = (s) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim();
const kz = (v) => v.toLocaleString("pt-PT") + " Kz";

// ---- Dados reais, carregados do Supabase no fim deste ficheiro ----
const pharmacies = []; // id = posição na lista + 1
const products = [];

// ---- Estado ----
let origin = [-8.8383, 13.2344]; // centro de Luanda
let category = "Todos";
let map, userMarker, markers = {};

const distance = ([a, b], p) => {
  const rad = (d) => d * Math.PI / 180;
  const h = Math.sin(rad(p.lat - a) / 2) ** 2 + Math.cos(rad(a)) * Math.cos(rad(p.lat)) * Math.sin(rad(p.lng - b) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
};
const isOpen = (p) => {
  const hour = Number(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hourCycle: "h23", timeZone: "Africa/Luanda" }).format(new Date()));
  return hour >= p.open && hour < p.close;
};
const hours = (p) => p.close - p.open === 24 ? "Aberta 24 horas" : `${p.open}h às ${p.close}h`;
const inArea = (p) => norm(p.area + " " + p.name).includes(norm($("#area").value));

// ---- Aparência dos mapas (usada pelos dois mapas) ----
const layer = (id, type, source, paint, extra = {}) => ({ id, type, "source-layer": source, source: "osm", paint, ...extra });
const road = (classes) => ["match", ["get", "class"], classes, true, false];
const width = (a, b) => ["interpolate", ["exponential", 1.5], ["zoom"], 10, a, 18, b];
const darkStyle = {
  version: 8,
  glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
  sources: { osm: { type: "vector", url: "https://tiles.openfreemap.org/planet" } },
  layers: [ // sem camadas de texto: o mapa fica limpo
    { id: "bg", type: "background", paint: { "background-color": "#0C1A17" } },
    layer("park", "fill", "park", { "fill-color": "#102a20" }),
    layer("water", "fill", "water", { "fill-color": "#06100e" }),
    layer("building", "fill", "building", { "fill-color": "#1b3029", "fill-outline-color": "#2c473e" }, { minzoom: 13 }),
    layer("paths", "line", "transportation", { "line-color": "#244a3c", "line-width": width(0.3, 3) }, { filter: road(["path", "track", "service"]), minzoom: 13 }),
    layer("streets", "line", "transportation", { "line-color": "#2d6b54", "line-width": width(0.5, 10) }, { filter: road(["minor", "tertiary"]), minzoom: 11 }),
    layer("main", "line", "transportation", { "line-color": "#5fb894", "line-width": width(1.2, 16) }, { filter: road(["motorway", "trunk", "primary", "secondary"]), minzoom: 5 })
  ]
};
// Nomes e pontos de referência (dados reais do OpenStreetMap). O MapLibre evita sobreposições.
const placeName = ["coalesce", ["get", "name:pt"], ["get", "name"]];
const label = (id, source, color, layout, extra = {}) => ({ id, type: "symbol", source: "osm", "source-layer": source,
  layout: { "text-field": placeName, "text-font": ["Noto Sans Regular"], "text-size": 12, ...layout },
  paint: { "text-color": color, "text-halo-color": "#0C1A17", "text-halo-width": 1.5 }, ...extra });
const kinds = { hospital: "H", clinic: "+", doctors: "+", school: "E", college: "U", university: "U", marketplace: "M", bank: "$", fuel: "C" };
const byClass = (classes, ...extra) => ["all", ["match", ["get", "class"], classes, true, false], ...extra];
const rankUpTo = (n) => ["<=", ["coalesce", ["get", "rank"], 99], n];
const border = (id, level, paint, minzoom = 0) => layer(id, "line", "boundary", paint,
  { minzoom, filter: ["all", ["==", ["get", "admin_level"], level], ["!=", ["get", "maritime"], 1]] });
const place = (id, classes, minzoom, maxzoom, size, color, ...extra) =>
  label(id, "place", color, { "text-size": size }, { minzoom, maxzoom, filter: byClass(classes, ...extra) });
const poi = (id, subclasses, minzoom) => label(id, "poi", "#A9C4B9",
  { "icon-image": ["concat", "i-", ["get", "subclass"]], "text-anchor": "top", "text-offset": [0, 1], "text-size": 11 },
  { minzoom, filter: ["match", ["get", "subclass"], subclasses, true, false] });
// A ordem importa: as últimas camadas têm prioridade quando há sobreposição
darkStyle.layers.push(
  border("provinces", 4, { "line-color": "#1F7A58", "line-opacity": 0.6, "line-dasharray": [3, 3] }, 4),
  border("countriesBorder", 2, { "line-color": "#3FD598", "line-opacity": 0.55, "line-width": 1.2 }),
  poi("poiMore", ["school", "doctors", "marketplace", "bank", "fuel"], 16),
  poi("poiMain", ["hospital", "clinic", "university", "college"], 14),
  label("streetNames", "transportation_name", "#8fb5a5", { "symbol-placement": "line", "text-size": 11 }, { minzoom: 14 }),
  label("avenueNames", "transportation_name", "#9fcbb8", { "symbol-placement": "line", "text-size": 11 },
    { minzoom: 12, maxzoom: 14, filter: byClass(["motorway", "trunk", "primary", "secondary"]) }),
  place("hoods", ["neighbourhood"], 13, 18.5, 11, "#8fb5a5"),
  place("suburbs", ["suburb", "quarter"], 11, 17, 12, "#A9C4B9"),
  place("villages", ["village"], 11, 16, 11, "#A9C4B9"),
  place("towns", ["town"], 8, 15, 12, "#cfe3da"),
  place("cities", ["city"], 6, 15, 14, "#EAF5F0"),
  place("majorCities", ["city"], 3.5, 6, 13, "#EAF5F0", rankUpTo(4)),
  place("states", ["state", "province"], 5, 9, 12, "#3FD598"),
  place("countries", ["country"], 1.5, 8, ["interpolate", ["linear"], ["zoom"], 2, 11, 6, 18], "#EAF5F0"),
  label("oceans", "water_name", "#5fb894", { "text-size": 13 }, { maxzoom: 6, filter: byClass(["ocean"]) }),
  place("continents", ["continent"], 0, 3, 15, "#3FD598")
);
function addIcon(gl, id) {
  const letter = kinds[id.slice(2)];
  if (!letter || gl.hasImage(id)) return;
  const c = document.createElement("canvas").getContext("2d");
  c.canvas.width = c.canvas.height = 36;
  c.fillStyle = "#123D30"; c.strokeStyle = "#3FD598"; c.lineWidth = 2;
  c.beginPath(); c.arc(18, 18, 16, 0, 7); c.fill(); c.stroke();
  c.fillStyle = "#EAF5F0"; c.font = "bold 18px sans-serif"; c.textAlign = "center"; c.textBaseline = "middle";
  c.fillText(letter, 18, 19);
  gl.addImage(id, c.getImageData(0, 0, 36, 36), { pixelRatio: 2 });
}
const credits = '<a href="https://openfreemap.org">OpenFreeMap</a> <a href="https://openmaptiles.org">© OpenMapTiles</a> Dados de <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';

function createMap(id, onLocate, options = {}) {
  const m = L.map(id, { minZoom: 2, maxZoom: 18, attributionControl: false, ...options }).setView([-8.8383, 13.2344], 12);
  m.on("zoomend", () => m.getContainer().classList.toggle("world", m.getZoom() < 9));
  const attribution = L.control.attribution({ prefix: false }).addTo(m);
  try {
    const gl = L.maplibreGL({ style: darkStyle }).addTo(m).getMaplibreMap();
    gl.on("styleimagemissing", (e) => addIcon(gl, e.id));
    attribution.addAttribution(credits);
  } catch { // sem WebGL ou biblioteca: mosaicos OSM escurecidos
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { className: "fallback", attribution: '<a href="https://www.openstreetmap.org/copyright">© OpenStreetMap</a>' }).addTo(m);
  }
  const control = L.control({ position: "topright" });
  control.onAdd = () => {
    const b = L.DomUtil.create("button", "locate");
    b.type = "button";
    b.textContent = "◎";
    b.setAttribute("aria-label", "Centrar na minha localização");
    L.DomEvent.disableClickPropagation(b).on(b, "click", () => onLocate(m));
    return b;
  };
  control.addTo(m);
  return m;
}

const userIcon = () => L.divIcon({ className: "me", html: "<span></span>", iconSize: [22, 22], iconAnchor: [11, 11] });
function pharmacyMarker(p, popup) {
  const icon = L.divIcon({ className: "pin", html: "<span></span>", iconSize: [34, 40], iconAnchor: [17, 40], popupAnchor: [0, -36] });
  return L.marker([p.lat, p.lng], { icon, title: p.name })
    .bindPopup(popup)
    .on("popupopen", (e) => e.target.getElement()?.classList.add("sel"))
    .on("popupclose", (e) => e.target.getElement()?.classList.remove("sel"));
}

// ---- Farmácias e mapa ----
function renderPharmacies() {
  const list = pharmacies
    .filter((p) => inArea(p) && (!$("#openOnly").checked || isOpen(p)))
    .sort((a, b) => distance(origin, a) - distance(origin, b));
  $("#pharmacies").innerHTML = list.map((p) => `
    <article class="card">
      <div class="pic" role="img" aria-label="Imagem ilustrativa">🏥</div>
      <span class="tag ${isOpen(p) ? "" : "off"}">${isOpen(p) ? "Aberta" : "Fechada"}</span>
      <h3>${p.name}</h3>
      <p>${p.area}<br>${distance(origin, p).toFixed(1)} km · ${hours(p)}</p>
      <button class="btn" data-pharmacy="${p.id}">Ver farmácia</button>
    </article>`).join("") || "<p>Nenhuma farmácia encontrada. Tente outro bairro ou retire os filtros.</p>";
  Object.entries(markers).forEach(([id, m]) =>
    list.some((p) => p.id === +id) ? m.addTo(map) : m.remove());
}

function initMap() {
  if (!window.L) { $("#map").textContent = "Não foi possível carregar o mapa. Verifique a ligação à Internet."; return; }
  map = createMap("map", locate, { scrollWheelZoom: false });
  pharmacies.forEach((p) => {
    markers[p.id] = pharmacyMarker(p, () =>
      `<h3>${p.name}</h3>${distance(origin, p).toFixed(1)} km · ${isOpen(p) ? "Aberta" : "Fechada"}<br>${p.phone}`).addTo(map);
  });
}

function locate() {
  if (!navigator.geolocation) return toast("O seu navegador não suporta GPS.");
  $("#status").textContent = "A obter a sua localização…";
  navigator.geolocation.getCurrentPosition(({ coords }) => {
    origin = [coords.latitude, coords.longitude];
    $("#status").textContent = "Farmácias ordenadas pela distância à sua localização.";
    if (map) {
      userMarker?.remove();
      userMarker = L.marker(origin, { icon: userIcon(), title: "A sua localização" }).addTo(map);
      map.setView(origin, 12);
    }
    renderPharmacies();
  }, () => {
    $("#status").textContent = "Não foi possível obter a localização. Autorize o GPS ou escreva o seu bairro.";
  }, { timeout: 10000 });
}

// ---- Medicamentos ----
function renderProducts() {
  const term = norm($("#med").value);
  const list = products
    .filter((m) => (category === "Todos" || m.cat === category) && norm(m.name).includes(term) && inArea(pharmacies[m.pid - 1]))
    .sort((a, b) => a.name.localeCompare(b.name) || a.price - b.price);
  const best = (m) => m.stock && list.filter((x) => x.name === m.name && x.stock).length > 1 &&
    m.price === Math.min(...list.filter((x) => x.name === m.name && x.stock).map((x) => x.price));
  $("#medStatus").textContent = `${list.length} ofertas encontradas` + ($("#area").value ? ` em "${$("#area").value}"` : "");
  $("#meds").innerHTML = list.map((m) => `
    <article class="card">
      <div class="pic" aria-hidden="true">${m.icon}</div>
      ${best(m) ? '<span class="tag">Melhor preço</span>' : ""}
      <h3>${m.name}</h3>
      <p>${pharmacies[m.pid - 1].name}</p>
      <span class="price">${kz(m.price)}</span>
      <div class="bar" aria-hidden="true"><i style="width:${m.price / Math.max(...list.filter((x) => x.name === m.name).map((x) => x.price)) * 100}%"></i></div>
      <span class="tag ${m.stock ? "" : "off"}">${m.stock ? "Disponível" : "Esgotado"}</span>
      <button class="btn" data-product="${products.indexOf(m)}">Ver produto</button>
    </article>`).join("") || "<p>Sem resultados. Experimente outro nome ou categoria.</p>";
}

function renderCategories() {
  $("#cats").innerHTML = ["Todos", ...new Set(products.map((m) => m.cat))]
    .map((c) => `<button class="${c === category ? "on" : ""}" data-cat="${c}" aria-pressed="${c === category}">${c}</button>`).join("");
}

// ---- Janelas e avisos ----
let timer;
function toast(message) {
  $("#toast").textContent = message;
  $("#toast").classList.add("show");
  clearTimeout(timer);
  timer = setTimeout(() => $("#toast").classList.remove("show"), 3500);
}
function openDialog(title, text, fields = []) {
  $("#dTitle").textContent = title;
  $("#dText").textContent = text;
  $("#dForm").innerHTML = fields.length
    ? fields.map(([label, type]) => `<label>${label}<input type="${type}" required></label>`).join("") + '<button class="btn">Enviar</button>'
    : "";
  $("#dialog").showModal();
}
const demo = "Demonstração: os dados não são enviados nem guardados.";
const modals = {
  entrar: ["Entrar", demo, [["E-mail", "email"], ["Palavra-passe", "password"]]],
  conta: ["Criar conta", demo, [["Nome", "text"], ["E-mail", "email"], ["Palavra-passe", "password"]]],
  farmacia: ["Registar farmácia", demo, [["Nome da farmácia", "text"], ["Município", "text"], ["Telefone", "tel"]]],
  entregas: ["Entregas ao domicílio", "Escolha o produto, indique a morada e acompanhe o entregador da farmácia ou da +Farm. Este serviço ainda não está activo."],
  social: ["Redes sociais", "As páginas oficiais da +Farm ainda não estão disponíveis."],
  termos: ["Termos e condições", "Versão de demonstração. Os termos finais devem ser redigidos com apoio jurídico antes do lançamento."],
  privacidade: ["Política de privacidade", "Esta demonstração não guarda dados pessoais. Para calcular rotas, a sua localização é enviada ao serviço OSRM. A pesquisa de locais usa o Nominatim e o mapa vem do OpenFreeMap."]
};

// ---- Eventos ----
function closeMenu() {
  $(".menu").classList.remove("open");
  $(".burger").setAttribute("aria-expanded", "false");
}
$(".burger").onclick = () => $(".burger").setAttribute("aria-expanded", $(".menu").classList.toggle("open"));

document.addEventListener("click", (e) => {
  const el = e.target.closest("[data-modal], [data-pharmacy], [data-product], [data-cat], .menu a");
  if (!el) return;
  const { modal, pharmacy, product, cat } = el.dataset;
  closeMenu();
  if (modal) openDialog(...modals[modal]);
  if (cat) { category = cat; renderCategories(); renderProducts(); }
  if (pharmacy) {
    const p = pharmacies[pharmacy - 1];
    openDialog(p.name, `${p.area}. ${hours(p)}. Telefone: ${p.phone}.`);
    if (map) { map.setView([p.lat, p.lng], 14); markers[p.id].openPopup(); }
  }
  if (product) search(products[product].name);
});

$("#heroForm").onsubmit = (e) => {
  e.preventDefault();
  search($("#heroMed").value, $("#heroLoc").value);
};
$("#dForm").onsubmit = (e) => {
  e.preventDefault();
  $("#dialog").close();
  toast("Formulário validado. Nada foi enviado; o envio real chegará com o Supabase.");
};
$("#dClose").onclick = () => $("#dialog").close();
$("#gps").onclick = locate;
$("#area").oninput = () => { renderPharmacies(); renderProducts(); };
$("#openOnly").onchange = renderPharmacies;
$("#med").oninput = renderProducts;

// ---- Arranque ----
$("#year").textContent = new Date().getFullYear();
initMap();
renderPharmacies();
renderCategories();
renderProducts();


// ======== Pesquisa geográfica de medicamentos ========
// Localidades de demonstração: pontos aproximados
const places = {
  Luanda: {
    Maianga: { Maianga: [-8.830, 13.232], Alvalade: [-8.842, 13.243] },
    Ingombota: { Ingombota: [-8.815, 13.232], Maculusso: [-8.820, 13.238] },
    Talatona: { Talatona: [-8.918, 13.184] },
    Viana: { "Vila de Viana": [-8.904, 13.371] }
  },
  Benguela: { Benguela: { Centro: [-12.578, 13.405] } },
  Huambo: { Huambo: { Centro: [-12.776, 15.739] } },
  Huíla: { Lubango: { Centro: [-14.917, 13.492] } }
};
const delivers = []; // farmácias que fazem entregas
const state = { term: "", name: "", user: null, request: 0, sort: "near", open: false, delivery: false, sel: null, offers: [], cat: "Todos", known: false, fit: false, center: false };
let rMap, rLayer, rMarkers = {};

// Futuro: substituir por uma consulta ao Supabase (apenas stock confirmado)
async function fetchOffers(term) {
  return products.filter((m) => m.stock && (state.cat === "Todos" || m.cat === state.cat) && norm(m.name).includes(norm(term)))
    .map((m) => ({ ...m, pharmacy: pharmacies[m.pid - 1] }));
}

function search(term, place = "") {
  if (!term.trim()) { toast("Escreva o nome de um medicamento."); return $("#heroMed").focus(); }
  Object.assign(state, { term: term.trim(), name: "", cat: "Todos", fit: true });
  $("#cat").value = "Todos";
  $("#pTerm").value = state.term;
  openView();
  if (!rMap && window.L) {
    rMap = createMap("rMap", () => { state.center = true; useGps(); });
    rMap.on("zoomend", () => $("#rMap").classList.toggle("far", rMap.getZoom() < 13));
    rLayer = L.layerGroup().addTo(rMap);
  }
  if (!window.L) $("#rMap").textContent = "Mapa indisponível. A lista continua a funcionar.";
  rMap?.invalidateSize();
  const typed = place && findPlace(place);
  if (typed) setUser(typed.point, `${typed.name} (ponto aproximado)`);
  else {
    if (place) toast("Localidade não reconhecida. Vamos tentar o GPS.");
    state.user ? update() : useGps();
  }
}

function findPlace(text) {
  for (const [prov, muns] of Object.entries(places))
    for (const [mun, hoods] of Object.entries(muns))
      for (const [hood, point] of Object.entries(hoods))
        if ([hood, mun, prov].some((n) => norm(n) === norm(text))) return { point, name: `${hood}, ${mun}` };
}

function setUser(point, label) {
  state.request++; // ignora respostas de GPS antigas
  state.user = point;
  state.fit = true;
  $("#rWhere").textContent = "A sua localização: " + label + ". Distâncias em linha recta.";
  const done = update();
  if (state.center && rMap) done.then(() => rMap.setView(point, 15));
  state.center = false;
}

function useGps() {
  const id = ++state.request;
  const fail = () => {
    if (id !== state.request) return;
    state.user = null;
    state.center = false;
    $("#rWhere").textContent = "GPS indisponível ou não autorizado. Indique a sua localização para ver distâncias.";
    $("#manual").open = true;
    resize(2);
    update();
  };
  update();
  if (!navigator.geolocation) return fail();
  $("#rWhere").textContent = "A aguardar a autorização do GPS…";
  navigator.geolocation.getCurrentPosition(({ coords }) => {
    if (id === state.request) setUser([coords.latitude, coords.longitude], "GPS");
  }, fail, { timeout: 10000 });
}

async function update() {
  closeCard();
  const all = await fetchOffers(state.term);
  const names = [...new Set(all.map((o) => o.name))];
  if (!names.includes(state.name)) state.name = names[0] || "";
  $("#rTitle").textContent = state.name || `Resultados para "${state.term}"`;
  $("#rNames").innerHTML = names.length > 1
    ? names.map((n) => `<button class="${n === state.name ? "on" : ""}" data-name="${n}">${n}</button>`).join("") : "";

  const radius = +$("#radius").value;
  const list = all.filter((o) => o.name === state.name)
    .map((o) => ({ ...o, km: state.user ? distance(state.user, o.pharmacy) : null }))
    .filter((o) => (o.km === null || o.km <= radius) && (!state.known || o.qty !== null) && (!state.open || isOpen(o.pharmacy)) && (!state.delivery || delivers.includes(o.pid)));
  const by = {
    near: (a, b) => (a.km ?? 0) - (b.km ?? 0),
    price: (a, b) => a.price - b.price,
    stock: (a, b) => (b.qty ?? -1) - (a.qty ?? -1)
  };
  list.sort(by[state.sort]);
  state.offers = list;
  if (!list.some((o) => o.pid === state.sel)) state.sel = list[0]?.pid ?? null;
  $("#rCount").textContent = `${list.length} farmácia(s) com disponibilidade`;
  document.querySelectorAll("#filters button").forEach((b) => {
    const on = b.dataset.sort ? b.dataset.sort === state.sort : state[b.dataset.flag];
    b.classList.toggle("on", on);
    b.setAttribute("aria-pressed", on);
  });

  $("#rList").innerHTML = list.map((o) => `
    <button class="card result" data-id="${o.pid}">
      <span class="top"><span class="badge" aria-hidden="true">✚</span><b>${o.pharmacy.name}</b></span>
      <span>${o.name}</span>
      <span>${o.pharmacy.area} · Sem avaliações</span>
      <span class="price">${kz(o.price)}</span>
      <span>${o.km === null ? "Distância por indicar" : far(o.km)} · ${isOpen(o.pharmacy) ? "Aberta" : "Fechada"}</span>
      <span>${o.qty === null ? "Disponível" : o.qty + " unidades"}</span>
    </button>`).join("") || `<div class="card"><p>${names.length
      ? "Nenhuma farmácia corresponde a estes filtros."
      : "Nenhuma farmácia registada tem este medicamento disponível. Verifique o nome."}</p>
      ${names.length && radius < 99999 ? '<button class="btn" data-expand>Aumentar o raio</button>' : ""}</div>`;

  if (!rMap) return select(state.sel);
  rLayer.clearLayers();
  rMarkers = {};
  list.forEach((o) => {
    rMarkers[o.pid] = pharmacyMarker(o.pharmacy, "").unbindPopup()
      .bindTooltip(o.pharmacy.name, { permanent: true, direction: "right", offset: [14, -22], className: "tag-name" })
      .on("click", () => select(o.pid, true)).addTo(rLayer);
  });
  if (state.user) L.marker(state.user, { icon: userIcon(), title: "A sua localização" }).addTo(rLayer);
  const points = list.map((o) => [o.pharmacy.lat, o.pharmacy.lng]);
  if (state.user) points.push(state.user);
  if (state.fit && points.length) rMap.fitBounds(points, { padding: [60, 60], maxZoom: 14 });
  state.fit = false;
  select(state.sel);
}

const far = (km) => km < 1 ? Math.round(km * 100) * 10 + " metros" : km.toFixed(1).replace(".", ",") + " km";
function select(id, move = false) {
  state.sel = id;
  document.querySelectorAll(".result").forEach((c) => {
    const on = +c.dataset.id === id;
    c.classList.toggle("sel", on);
    c.setAttribute("aria-pressed", on);
    if (on) $("#rList").scrollTo({ left: c.offsetLeft - 16, behavior: "smooth" });
  });
  Object.entries(rMarkers).forEach(([key, m]) => [m.getElement(), m.getTooltip()?.getElement()].forEach((el) => el?.classList.toggle("sel", +key === id)));
  if (move) showCard(id);
  const o = state.offers.find((x) => x.pid === id);
  const canDeliver = o && isOpen(o.pharmacy) && delivers.includes(id);
  $("#rActions").innerHTML = o ? `<button class="btn ghost" data-do="view">Ver farmácia</button>
    <button class="btn ${canDeliver ? "ghost" : ""}" data-do="buy">Comprar</button>
    ${canDeliver ? '<button class="btn" data-do="deliver">Solicitar entrega</button>' : ""}` : "";
}

function act(type) {
  const o = state.offers.find((x) => x.pid === state.sel);
  if (!o) return;
  const p = o.pharmacy, item = `${o.name}, ${kz(o.price)}, ${p.name}`;
  if (type === "view") openDialog(p.name, `${p.address}, ${p.area}. ${hours(p)}. Telefone: ${p.phone}.`);
  if (type === "buy") openDialog("Comprar", `${item}. Demonstração: não é feita nenhuma compra nem reserva.`);
  if (type === "deliver") openDialog("Solicitar entrega", `${item}. Demonstração: os dados não são enviados.`, [["Morada", "text"], ["Telefone", "tel"]]);
  if (type === "deliver") addDeliveryGps();
}

// ---- Vista de pesquisa e painel deslizante ----
const sheet = $("#sheet");
const sizes = [0.42, 0.62, 0.88];
function resize(size) {
  sheet.dataset.size = size;
  $("#resultados").style.setProperty("--sheet", sizes[size] * 100 + "%");
  setTimeout(() => rMap?.invalidateSize(), 320);
}
function openView() {
  if (!$("#resultados").hidden) return;
  $("#resultados").hidden = false;
  document.body.style.overflow = "hidden";
  history.pushState({ search: true }, "");
  resize(0);
}
addEventListener("popstate", () => {
  $("#resultados").hidden = true;
  document.body.style.overflow = "";
  state.request++;
});
$("#rClose").onclick = () => history.back();

let drag;
$("#handle").onpointerdown = (e) => {
  drag = { y: e.clientY, height: sheet.offsetHeight, moved: false };
  e.target.setPointerCapture(e.pointerId);
};
$("#handle").onpointermove = (e) => {
  if (!drag) return;
  if (Math.abs(drag.y - e.clientY) > 8) drag.moved = true;
  if (drag.moved) $("#resultados").style.setProperty("--sheet", drag.height + drag.y - e.clientY + "px");
};
$("#handle").onpointerup = $("#handle").onpointercancel = () => {
  if (!drag) return;
  const ratio = sheet.offsetHeight / $("#resultados").offsetHeight;
  if (drag.moved) resize(sizes.indexOf(sizes.reduce((a, b) => Math.abs(b - ratio) < Math.abs(a - ratio) ? b : a)));
  else resize((+sheet.dataset.size + 1) % 3);
  drag = null;
};
$("#handle").onclick = (e) => { if (e.detail === 0) resize((+sheet.dataset.size + 1) % 3); }; // teclado

$("#resultados").addEventListener("click", (e) => {
  const el = e.target.closest("button");
  if (!el) return;
  const { name, id, sort, flag, do: action } = el.dataset;
  if (name) { state.name = name; update(); }
  else if (sort) { state.sort = sort; state.sel = null; update(); }
  else if (flag) { state[flag] = !state[flag]; update(); }
  else if (el.hasAttribute("data-expand")) { $("#radius").selectedIndex++; update(); }
  else if (action) act(action);
  else if (id) select(+id, true);
});

const fill = (sel, obj) => $(sel).innerHTML = Object.keys(obj).map((k) => `<option>${k}</option>`).join("");
const fillHoods = () => fill("#bairro", places[$("#prov").value][$("#mun").value]);
const fillMuns = () => { fill("#mun", places[$("#prov").value]); fillHoods(); };
fill("#prov", places);
fillMuns();
$("#prov").onchange = fillMuns;
$("#mun").onchange = fillHoods;
$("#useManual").onclick = () => setUser(places[$("#prov").value][$("#mun").value][$("#bairro").value], `${$("#bairro").value}, ${$("#mun").value} (ponto aproximado)`);
$("#rGps").onclick = useGps;
$("#radius").onchange = update;

// ---- Cartão flutuante e rotas (OSRM) ----
let route;
function closeCard() {
  $("#info").hidden = true;
  route?.clearLayers();
}
function showCard(id) {
  const o = state.offers.find((x) => x.pid === id);
  if (!o) return;
  const p = o.pharmacy;
  $("#info").innerHTML = `<button id="infoClose" aria-label="Fechar">×</button>
    <span class="top"><span class="badge" aria-hidden="true">✚</span><b>${p.name}</b></span>
    <p>${p.address}, ${p.area}<br>${o.km === null ? "Distância por indicar" : far(o.km) + " em linha recta"} · ${isOpen(p) ? "Aberta" : "Fechada"}<br>
    ${o.name}: <b>${kz(o.price)}</b><br>${o.qty === null ? "Disponível" : o.qty + " unidades"}</p>
    <p id="routeInfo"></p><button class="btn" data-do="view">Ver detalhes</button>`;
  $("#info").hidden = false;
  $("#infoClose").onclick = closeCard;
  if (innerWidth < 900) resize(0);
  drawRoute(p);
}
async function drawRoute(p) {
  if (!rMap) return;
  route ??= L.layerGroup().addTo(rMap);
  route.clearLayers();
  const info = $("#routeInfo"), from = state.user;
  if (!from) {
    info.textContent = "Indique a sua localização para ver a rota.";
    return rMap.setView([p.lat, p.lng], 15);
  }
  info.textContent = "A calcular a rota…";
  try {
    const res = await fetch(`https://router.project-osrm.org/route/v1/driving/${from[1]},${from[0]};${p.lng},${p.lat}?overview=full&geometries=geojson`, { signal: AbortSignal.timeout(10000) });
    const best = (await res.json()).routes[0];
    if (state.sel !== p.id || $("#info").hidden || from !== state.user) return;
    route.clearLayers();
    const points = best.geometry.coordinates.map(([lng, lat]) => [lat, lng]);
    L.polyline(points, { color: "#3FD598", weight: 12, opacity: 0.25 }).addTo(route);
    L.polyline(points, { color: "#3FD598", weight: 4 }).addTo(route);
    info.textContent = `Rota de carro: ${far(best.distance / 1000)}, cerca de ${Math.max(1, Math.round(best.duration / 60))} min sem trânsito (OSRM).`;
    const wide = innerWidth >= 900;
    rMap.fitBounds(points, { paddingTopLeft: [40, wide ? 40 : Math.min(300, rMap.getSize().y / 2)], paddingBottomRight: [wide ? 340 : 40, 40] });
  } catch {
    info.textContent = "Rota indisponível neste momento.";
  }
}

// ---- Pesquisa no painel: medicamento, farmácia ou local ----
$("#cat").innerHTML = ["Todos", ...new Set(products.map((m) => m.cat))].map((c) => `<option>${c}</option>`).join("");
$("#cat").onchange = () => {
  Object.assign(state, { cat: $("#cat").value, term: "", name: "", fit: true });
  $("#pTerm").value = "";
  update();
};
$("#pSearch").onsubmit = async (e) => {
  e.preventDefault();
  const term = $("#pTerm").value.trim(), q = norm(term);
  if (!q) return;
  if (products.some((m) => norm(m.name).includes(q))) return search(term);
  closeCard();
  const p = pharmacies.find((x) => norm(x.name).includes(q));
  if (p) {
    if (state.offers.some((o) => o.pid === p.id)) return select(p.id, true);
    rMap?.setView([p.lat, p.lng], 16);
    return toast(`${p.name} (exemplo): não está nos resultados actuais.`);
  }
  try {
    const res = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=ao&q=${encodeURIComponent(term)}`);
    const [found] = await res.json();
    if (!found) return toast("Nada encontrado com esse nome.");
    rMap?.setView([+found.lat, +found.lon], 16);
    toast(found.display_name);
  } catch {
    toast("Pesquisa de locais indisponível.");
  }
};

// ---- Botão GPS do formulário de entrega ----
function addDeliveryGps() {
  const address = $("#dForm input");
  const button = document.createElement("button");
  const status = document.createElement("p");
  button.type = "button"; // não submete o formulário
  button.className = "btn ghost";
  button.textContent = "◎ Usar a minha localização (GPS)";
  status.setAttribute("aria-live", "polite");
  address.closest("label").after(button, status);
  let filled = "";

  button.onclick = () => {
    if (!navigator.geolocation) {
      status.textContent = "O seu navegador não suporta GPS. Escreva a morada.";
      return;
    }
    button.disabled = true;
    status.textContent = "A obter a sua localização…";
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      if (!status.isConnected) return; // o formulário já foi substituído
      button.disabled = false;
      const point = `${coords.latitude.toFixed(5)}, ${coords.longitude.toFixed(5)}`;
      // não apaga uma morada escrita pelo utilizador
      if (!address.value || address.value === filled) address.value = filled = `GPS: ${point}`;
      status.textContent = `Localização obtida: ${point} (precisão de cerca de ${Math.round(coords.accuracy)} m).`;
    }, () => {
      button.disabled = false;
      status.textContent = "Não foi possível obter a localização. Autorize o GPS ou escreva a morada.";
    }, { enableHighAccuracy: true, timeout: 10000 });
  };
}
// ======== Farmácias e stock reais (Supabase) ========
async function loadData() {
  const { data, error } = await supabaseClient.from("inventario")
    .select("preco, quantidade, disponivel, farmacias!inner(*), medicamentos(nome, dosagem, categorias(nome))")
    .eq("farmacias.estado", "aprovada");
  if (error) return toast("Não foi possível carregar os medicamentos: " + error.message);
  const clean = (t) => String(t ?? "").replace(/[<>"`]/g, ""); // o texto é escrito por terceiros
  const ids = new Map();
  pharmacies.length = products.length = delivers.length = 0;
  for (const row of data) {
    const f = row.farmacias, m = row.medicamentos;
    if (!ids.has(f.id)) {
      const id = pharmacies.length + 1;
      ids.set(f.id, id);
      pharmacies.push({ id, name: clean(f.nome), address: clean(f.endereco), area: clean(`${f.bairro}, ${f.municipio}, ${f.provincia}`),
        lat: f.latitude, lng: f.longitude, open: f.abre, close: f.fecha, phone: clean(f.telefone) });
      if (f.faz_entrega) delivers.push(id);
    }
    products.push({ name: clean(`${m.nome} ${m.dosagem}`).trim(), cat: clean(m.categorias?.nome || "Outros"), icon: "💊",
      pid: ids.get(f.id), price: Number(row.preco), qty: row.quantidade, stock: row.disponivel && row.quantidade !== 0 });
  }
  Object.keys(markers).forEach((k) => { markers[k].remove(); delete markers[k]; });
  if (map) pharmacies.forEach((p) => {
    markers[p.id] = pharmacyMarker(p, () => `<h3>${p.name}</h3>${distance(origin, p).toFixed(1)} km · ${isOpen(p) ? "Aberta" : "Fechada"}<br>${p.phone}`).addTo(map);
  });
  $("#cat").innerHTML = ["Todos", ...new Set(products.map((m) => m.cat))].map((c) => `<option>${c}</option>`).join("");
  renderPharmacies(); renderCategories(); renderProducts();
  if (!$("#resultados").hidden) { state.fit = true; update(); }
}
if (typeof supabaseClient !== "undefined") loadData();