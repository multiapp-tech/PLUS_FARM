// +Farm: porta de entrada (login, registo e recuperação)
(() => {
  const $ = (s) => document.querySelector(s);
  const form = $("#authForm");
  const here = location.origin + location.pathname; // este login.html
  const recovering = new URLSearchParams(location.search).has("recuperar");
  const linkError = location.hash.includes("error"); // ligação de e-mail expirada ou inválida
  const enter = () => location.replace("index.html");

  if (typeof supabaseClient === "undefined") {
    $("#message").textContent = "Sem ligação ao serviço de autenticação. Verifique a Internet e recarregue.";
    return;
  }

  const field = (label, name, type, complete) =>
    `<label>${label}<input name="${name}" type="${type}" autocomplete="${complete}" ${complete === "new-password" ? 'minlength="8"' : ""} required></label>`;
  const link = (view, text) => `<button type="button" class="link" data-view="${view}">${text}</button>`;
  const email = field("E-mail", "email", "email", "email");

  const views = {
    entrar: { title: "Entrar", text: "Aceda à sua conta +Farm.", button: "Entrar",
      fields: email + field("Palavra-passe", "password", "password", "current-password"),
      links: link("conta", "Criar conta (Registar)") + link("recuperar", "Esqueci-me da palavra-passe") },
    conta: { title: "Criar conta", text: "Registe-se na +Farm. Guardamos o seu nome e e-mail no Supabase.", button: "Registar",
      fields: field("Nome", "nome", "text", "name") + email + field("Palavra-passe (mínimo 8 caracteres)", "password", "password", "new-password"),
      links: link("entrar", "Já tenho conta") },
    recuperar: { title: "Recuperar palavra-passe", text: "Enviamos uma ligação para o seu e-mail.", button: "Enviar ligação",
      fields: email, links: link("entrar", "Voltar ao login") },
    nova: { title: "Nova palavra-passe", text: "Defina a nova palavra-passe.", button: "Guardar",
      fields: field("Nova palavra-passe (mínimo 8 caracteres)", "password", "password", "new-password"), links: "" }
  };
  const errors = {
    invalid_credentials: "E-mail ou palavra-passe incorrectos.",
    email_not_confirmed: "Confirme primeiro o seu e-mail.",
    weak_password: "Escolha uma palavra-passe mais forte.",
    user_already_exists: "Já existe uma conta com este e-mail.",
    same_password: "Escolha uma palavra-passe diferente da anterior.",
    over_email_send_rate_limit: "Foram pedidos demasiados e-mails. Tente mais tarde."
  };
  let view;

  function show(name, message) {
    view = name;
    const v = views[name];
    $("#title").textContent = v.title;
    $("#message").textContent = message || v.text;
    form.innerHTML = v.fields + `<button class="btn">${v.button}</button>`;
    $("#links").innerHTML = v.links;
  }

  const auth = supabaseClient.auth;
  const actions = {
    entrar: ({ email, password }) => auth.signInWithPassword({ email, password }),
    conta: ({ nome, email, password }) => auth.signUp({ email, password, options: { data: { nome }, emailRedirectTo: here } }),
    recuperar: ({ email }) => auth.resetPasswordForEmail(email, { redirectTo: here + "?recuperar=1" }),
    nova: ({ password }) => auth.updateUser({ password })
  };

  form.onsubmit = async (e) => {
    e.preventDefault();
    const button = form.querySelector("button"), current = view;
    button.disabled = true;
    try {
      const { data, error } = await actions[current](Object.fromEntries(new FormData(form)));
      if (error) throw error;
      if (current === "entrar" || current === "nova" || data?.session) return enter();
      show("entrar", current === "conta" ? "Verifique o seu e-mail para confirmar a conta." : "Se o e-mail estiver registado, receberá uma ligação.");
    } catch (error) {
      $("#message").textContent = errors[error.code] || "Não foi possível concluir: " + error.message;
      button.disabled = false;
    }
  };
  $("#links").onclick = (e) => e.target.dataset.view && show(e.target.dataset.view);

  auth.getSession().then(({ data }) => {
    if (data.session) return recovering ? show("nova") : enter();
    show("entrar", recovering || linkError ? "A ligação expirou ou é inválida. Peça uma nova." : "");
  }).catch(() => show("entrar", "Não foi possível verificar a sessão. Tente entrar novamente."));
})();