// +Farm: autenticação com Supabase (usa o supabaseClient de supabase.js)
(() => {
  // Porta de entrada: sem sessão, vai para login.html
  const toLogin = () => location.replace("login.html" + location.search + location.hash);
  if (typeof supabaseClient === "undefined") return toLogin();
  const guard = () => supabaseClient.auth.getSession().then(({ data }) =>
    data.session ? document.querySelector("#gate")?.remove() : toLogin());
  guard();
  addEventListener("pageshow", (e) => e.persisted && guard()); // botão "voltar" após sair

  const siteUrl = location.origin + location.pathname;
  const dialog = document.querySelector("#dialog");
  const form = document.querySelector("#dForm");
  const loginButtons = document.querySelectorAll('.menu [data-modal="entrar"], .menu [data-modal="conta"]');

  const logout = document.createElement("button");
  logout.type = "button";
  logout.className = "btn ghost";
  logout.textContent = "Sair";
  logout.hidden = true;
  document.querySelector(".menu").append(logout);

  // Ligação ao painel, visível apenas para o administrador
  supabaseClient.auth.getSession().then(async ({ data }) => {
    if (!data.session) return;
    const { data: profile } = await supabaseClient.from("perfis").select("tipo").eq("id", data.session.user.id).single();
    if (profile?.tipo !== "admin") return;
    const link = document.createElement("a");
    link.href = "admin.html";
    link.textContent = "Administração";
    document.querySelector(".menu").append(link);
  });

  const messages = {
    invalid_credentials: "E-mail ou palavra-passe incorrectos.",
    email_not_confirmed: "Confirme primeiro o seu e-mail.",
    weak_password: "Escolha uma palavra-passe mais forte.",
    user_already_exists: "Já existe uma conta com este e-mail.",
    same_password: "Escolha uma palavra-passe diferente da anterior.",
    over_email_send_rate_limit: "Foram pedidos demasiados e-mails. Tente mais tarde."
  };

  const field = (label, name, type, complete) =>
    `<label>${label}<input name="${name}" type="${type}" autocomplete="${complete}" ${name === "password" && complete === "new-password" ? 'minlength="8"' : ""} required></label>`;

  const views = {
    entrar: ["Entrar", "Aceda à sua conta +Farm.", "Entrar",
      field("E-mail", "email", "email", "email") + field("Palavra-passe", "password", "password", "current-password")],
    conta: ["Criar conta", "Crie a sua conta +Farm.", "Criar conta",
      field("Nome", "nome", "text", "name") + field("E-mail", "email", "email", "email") + field("Palavra-passe (mínimo 8 caracteres)", "password", "password", "new-password")],
    recuperar: ["Recuperar palavra-passe", "Enviamos uma ligação para o seu e-mail.", "Enviar ligação",
      field("E-mail", "email", "email", "email")],
    nova: ["Nova palavra-passe", "Defina a nova palavra-passe.", "Guardar",
      field("Nova palavra-passe (mínimo 8 caracteres)", "password", "password", "new-password")]
  };

  function show(mode) {
    const [title, text, action, fields] = views[mode];
    openFields(title, text);
    form.innerHTML = `<input type="hidden" name="auth" value="${mode}">${fields}<button class="btn">${action}</button>` +
      (mode === "entrar" ? '<button type="button" class="btn ghost" data-forgot>Esqueci-me da palavra-passe</button>' : "");
  }

  function openFields(title, text) {
    document.querySelector("#dTitle").textContent = title;
    document.querySelector("#dText").textContent = text;
    if (!dialog.open) dialog.showModal();
  }

  const actions = {
    entrar: async ({ email, password }) => {
      const { error } = await supabaseClient.auth.signInWithPassword({ email, password });
      if (error) throw error;
      return "Sessão iniciada.";
    },
    conta: async ({ nome, email, password }) => {
      const { data, error } = await supabaseClient.auth.signUp({ email, password, options: { data: { nome }, emailRedirectTo: siteUrl } });
      if (error) throw error;
      return data.session ? "Conta criada." : "Verifique o seu e-mail para confirmar a conta.";
    },
    recuperar: async ({ email }) => {
      const { error } = await supabaseClient.auth.resetPasswordForEmail(email, { redirectTo: siteUrl + "?recuperar=1" });
      if (error) throw error;
      return "Se o e-mail estiver registado, receberá uma ligação.";
    },
    nova: async ({ password }) => {
      const { error } = await supabaseClient.auth.updateUser({ password });
      if (error) throw error;
      history.replaceState(null, "", siteUrl);
      return "Palavra-passe actualizada.";
    }
  };

  // Intercepta só os formulários de autenticação; os restantes continuam como antes
  dialog.addEventListener("submit", async (e) => {
    const mode = form.elements.auth?.value;
    if (!mode) return;
    e.preventDefault();
    e.stopPropagation();
    const button = e.submitter || form.querySelector("button");
    const values = Object.fromEntries(new FormData(form));
    button.disabled = true;
    try {
      const message = await actions[mode](values);
      dialog.close();
      toast(message);
    } catch (error) {
      document.querySelector("#dText").textContent = messages[error.code] || "Não foi possível concluir: " + error.message;
    } finally {
      button.disabled = false;
    }
  }, true);

  // Corre depois do script.js, que abre a janela
  document.addEventListener("click", (e) => {
    if (e.target.closest("[data-forgot]")) return show("recuperar");
    const mode = e.target.closest("[data-modal]")?.dataset.modal;
    if (mode === "entrar" || mode === "conta") show(mode);
  });

  logout.onclick = async () => {
    const { error } = await supabaseClient.auth.signOut();
    toast(error ? "Não foi possível terminar a sessão." : "Sessão terminada.");
  };

  function paint(session) {
    loginButtons.forEach((b) => (b.hidden = !!session));
    logout.hidden = !session;
    logout.title = session?.user.email || "";
  }
  supabaseClient.auth.onAuthStateChange((event, session) => {
    if (event === "SIGNED_OUT") return location.replace("login.html");
    paint(session);
  });

  // Regresso a partir do e-mail de recuperação
  if (new URLSearchParams(location.search).has("recuperar")) {
    supabaseClient.auth.getSession().then(({ data }) =>
      data.session ? show("nova") : toast("A ligação expirou. Peça uma nova."));
  }

  modals.privacidade[1] = "Os dados da sua conta (nome e e-mail) são guardados no Supabase. Para calcular rotas, a localização é enviada ao serviço OSRM. A pesquisa de locais usa o Nominatim e o mapa vem do OpenFreeMap.";
})();