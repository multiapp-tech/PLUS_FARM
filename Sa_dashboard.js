// Dashboard com dados reais (função painel_estatisticas)
let charts = [];
views.dashboard = async () => {
  say("A carregar…");
  const { data, error } = await supabaseClient.rpc("painel_estatisticas");
  if (location.hash && location.hash !== "#dashboard") return;
  if (error) return say("Não foi possível carregar: " + error.message);
  say("Actualizado às " + new Date().toLocaleTimeString("pt-PT"));
  const names = ["Utilizadores", "Farmácias", "Encomendas", "Actividade"];
  $("#content").innerHTML = `<div class="stats">${Object.entries(data.totais).map(([label, value]) =>
    {
    // cada cartão abre a respectiva lista
    const to = [["Farmácias", "farmacias"], ["Clientes", "clientes"], ["Utilizadores", "utilizadores"], ["Documentos", "documentos"], ["Entregadores", "entregadores"]].find(([k]) => label.startsWith(k));
    const inside = `<span>${label}${to ? " →" : ""}</span><b>${value === null ? "Sem dados" : Number(value).toLocaleString("pt-PT")}</b>`;
    return to ? `<a class="card" href="#${to[1]}">${inside}</a>` : `<div class="card">${inside}</div>`;
  }).join("")}</div>
    <button class="btn" id="refresh">Actualizar</button>
    <div class="charts">${names.map((n, i) => `<div class="card"><h3>${n} por mês</h3><canvas id="c${i}"></canvas></div>`).join("")}</div>`;
  $("#refresh").onclick = views.dashboard;
  charts.forEach((c) => c.destroy());
  if (!window.Chart) return;
  Chart.defaults.color = "#A9C4B9";
  charts = names.map((n, i) => new Chart($("#c" + i), {
    type: i % 2 ? "bar" : "line",
    data: { labels: data.meses.map((m) => m.mes), datasets: [{ label: n, data: data.meses.map((m) => m[n]),
      borderColor: "#3FD598", backgroundColor: "#1F7A58", tension: 0.3 }] },
    options: { plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, ticks: { precision: 0 } } } }
  }));
};