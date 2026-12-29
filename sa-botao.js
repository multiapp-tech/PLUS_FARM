// Botão "Painel de Controlo": só para o SuperAdmin, confirmado na base de dados (is_admin)
(async () => {
  const nav = document.querySelector(".nav");
  if (!nav || typeof supabaseClient === "undefined") return;
  const { data: session } = await supabaseClient.auth.getSession();
  if (!session.session) return;
  const { data: isAdmin, error } = await supabaseClient.rpc("is_admin");
  if (error || isAdmin !== true) return;
  const link = document.createElement("a");
  link.id = "painel";
  link.className = "btn";
  link.href = "admin.html";
  link.style.cssText = "display:inline-flex;align-items:center;gap:.45rem;padding:.5rem .8rem;font-size:.85rem;margin-left:auto;margin-right:.6rem;box-shadow:0 0 18px -4px #3fd598aa";
  link.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#3FD598" stroke-width="2" aria-hidden="true"><rect x="3" y="3" width="8" height="10" rx="2"/><rect x="13" y="3" width="8" height="6" rx="2"/><rect x="13" y="11" width="8" height="10" rx="2"/><rect x="3" y="15" width="8" height="6" rx="2"/></svg>Painel de Controlo';
  nav.insertBefore(link, nav.children[1]);
})();
