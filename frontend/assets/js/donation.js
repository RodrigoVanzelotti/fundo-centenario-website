(() => {
  "use strict";

  const config = window.FUNDO_CONFIG || {};
  const apiBase = String(config.apiBaseUrl || "").replace(/\/$/, "");
  const pollInterval = Number(config?.donation?.pollIntervalMs || 2500);
  const storageKey = "fundoCentenarioDonationSessionV2";

  const $ = (selector) => document.querySelector(selector);
  const $$ = (selector) => [...document.querySelectorAll(selector)];

  const form = $("#donationQuestionnaire");
  const detailsStage = $("#detailsStage");
  const submitButton = form.querySelector("button[type='submit']");
  const monthlyFrequency = $("#monthlyFrequency");
  const methodNote = $("#paymentMethodNote");
  let availableMethods = [];
  let currentStage = "form";
  let creatingIntent = false;
  const paymentStage = $("#paymentStage");
  const successStage = $("#successStage");
  const formStatus = $("#formStatus");
  const customAmount = $("#customAmount");
  const amountButtons = $$(".amount-button");
  const methodOptions = $$("#paymentMethodOptions .payment-method-option");
  const redirectPaymentView = $("#redirectPaymentView");
  const redirectButton = $("#redirectButton");
  const paymentStatusMessage = $("#paymentStatusMessage");
  const restartButton = $("#restartContribution");

  const defaultAmount = Number(config.donation?.defaultAmount || 100);
  let presetAmount = defaultAmount;
  let activeSession = readSession();
  let pollTimer = null;
  let polling = false;
  let redirectTimer = null;

  function formatBRL(value) {
    return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(value);
  }

  function setFormError(message) {
    if (!message) {
      formStatus.hidden = true;
      formStatus.textContent = "";
      return;
    }
    formStatus.hidden = false;
    formStatus.textContent = message;
  }

  function readSession() {
    try {
      return JSON.parse(sessionStorage.getItem(storageKey) || "null");
    } catch {
      return null;
    }
  }

  function writeSession(data) {
    activeSession = { ...(activeSession || {}), ...data };
    sessionStorage.setItem(storageKey, JSON.stringify(activeSession));
  }

  function clearSession() {
    activeSession = null;
    sessionStorage.removeItem(storageKey);
  }

  function normalizeTaxId(value) {
    return value.trim().replace(/[./-]/g, "").replace(/[a-z]/g, (letter) => letter.toUpperCase());
  }

  function taxIdCharacters(value) {
    return normalizeTaxId(value).replace(/[^A-Z0-9]/g, "").slice(0, 14);
  }

  function formatTaxId(value) {
    const characters = taxIdCharacters(value);
    if (characters.length <= 11) {
      return characters
        .replace(/^(.{3})(?=.)/, "$1.")
        .replace(/^(.{3}\..{3})(?=.)/, "$1.")
        .replace(/^(.{3}\..{3}\..{3})(?=.)/, "$1-");
    }
    return characters
      .replace(/^(.{2})(.{3})(.{3})(.{4})/, "$1.$2.$3/$4")
      .replace(/(\/.{4})(?=.)/, "$1-");
  }

  function validCpf(cpf) {
    if (!/^\d{11}$/.test(cpf) || /^(\d)\1{10}$/.test(cpf)) return false;
    const calc = (base, factor) => {
      let total = 0;
      for (const char of base) total += Number(char) * factor--;
      const digit = (total * 10) % 11;
      return digit === 10 ? 0 : digit;
    };
    const first = calc(cpf.slice(0, 9), 10);
    const second = calc(cpf.slice(0, 9) + first, 11);
    return cpf.endsWith(`${first}${second}`);
  }

  function validTaxId(value) {
    const taxId = normalizeTaxId(value);
    if (taxId.length === 11) return validCpf(taxId);
    if (!/^[A-Z0-9]{12}\d{2}$/.test(taxId) || /^(\d)\1{13}$/.test(taxId)) return false;
    const digit = (base) => {
      let total = 0;
      for (let i = 0; i < base.length; i++) {
        total += (base.charCodeAt(i) - 48) * (2 + (base.length - 1 - i) % 8);
      }
      const remainder = total % 11;
      return remainder < 2 ? 0 : 11 - remainder;
    };
    const base = taxId.slice(0, 12);
    const first = digit(base);
    return taxId.endsWith(`${first}${digit(base + first)}`);
  }

  function chooseAmount(value) {
    presetAmount = Number(value);
    customAmount.value = "";
    updateAmountButtons();
  }

  function updateAmountButtons() {
    amountButtons.forEach((button) => {
      const selected = customAmount.value === "" && !customAmount.validity.badInput && Number(button.dataset.amount) === presetAmount;
      button.classList.toggle("active", selected);
      button.setAttribute("aria-pressed", String(selected));
    });
    updateTotal();
  }

  function selectedMethod() {
    return monthlyFrequency.checked ? "card_recurring" : form.elements.method.value;
  }

  function selectedProgram() {
    return form?.elements?.program?.value || "geral";
  }

  function questionnaire() {
    return {
      name: $("#donorName").value.trim(),
      email: $("#donorEmail").value.trim(),
      cpf: normalizeTaxId($("#donorCpf").value),
      engineering_course: $("#donorCourse").value || null,
      graduation_year: Number($("#graduationYear").value) || null,
      graduation_institution: $("#graduationInstitution").value.trim() || null,
      communication_opt_in: $("#communicationOptIn").checked,
      anonymous: $("#anonymousDonation").checked,
    };
  }

  function amountCents() {
    const value = customAmount.value === "" ? presetAmount : Number(customAmount.value);
    return Math.round(value * 100);
  }

  function updateTotal() {
    const amount = amountCents();
    const frequency = monthlyFrequency.checked ? " por mês" : "";
    $("#donationTotal").textContent = amount >= 100 && amount <= 99999999 && customAmount.validity.valid
      ? `${formatBRL(amount / 100)}${frequency}`
      : "";
  }

  function validateQuestionnaire() {
    if (!form.reportValidity()) {
      const messages = {
        donorName: "Informe seu nome completo para continuar.",
        donorEmail: "Informe um e-mail válido para continuar.",
        donorCpf: "Informe seu CPF ou CNPJ para continuar.",
        graduationYear: "Informe o ano de formação com quatro dígitos.",
        privacyAcknowledgement: "Confirme que você leu a informação sobre o uso dos seus dados.",
      };
      return messages[form.querySelector("input:invalid")?.id] || "Revise os campos obrigatórios antes de continuar.";
    }
    if ($("#donorName").value.trim().length < 3) {
      $("#donorName").focus();
      return "Informe seu nome completo para continuar.";
    }
    if (!validTaxId($("#donorCpf").value)) {
      $("#donorCpf").focus();
      return "Informe um CPF ou CNPJ válido.";
    }
    const method = selectedMethod();
    if (!availableMethods.includes(method)) return "Escolha uma forma de pagamento.";
    const amount = amountCents();
    if (amount < 100 || amount > 99999999) return "Informe um valor entre R$ 1,00 e R$ 999.999,99.";
    if (method === "boleto" && (amount < 500 || amount > 4999999)) {
      return "Para boleto, informe um valor entre R$ 5,00 e R$ 49.999,99.";
    }
    return null;
  }

  function showStage(stage) {
    currentStage = stage;
    if (stage !== "payment" && redirectTimer) {
      window.clearTimeout(redirectTimer);
      redirectTimer = null;
    }
    detailsStage.hidden = stage !== "form";
    paymentStage.hidden = stage !== "payment";
    successStage.hidden = stage !== "done";
    const visibleStage = stage === "form" ? detailsStage : stage === "payment" ? paymentStage : successStage;
    visibleStage.querySelector("h2, #contributionAmountTitle")?.focus({ preventScroll: true });
    window.scrollTo({ top: Math.max(0, $("#contribuir").offsetTop - 90), behavior: "smooth" });
  }

  async function api(path, options = {}) {
    const response = await fetch(`${apiBase}${path}`, {
      ...options,
      headers: {
        "Content-Type": "application/json",
        ...(options.headers || {}),
      },
    });
    let payload = null;
    try {
      payload = await response.json();
    } catch {
      payload = {};
    }
    if (!response.ok) {
      const detail = Array.isArray(payload.detail)
        ? payload.detail.map((item) => item.msg).join(" ")
        : payload.detail;
      throw new Error(detail || "Não foi possível concluir a operação.");
    }
    return payload;
  }

  function updatePaymentMethods() {
    const monthly = monthlyFrequency.checked;
    methodOptions.forEach((option) => {
      const radio = option.querySelector("input");
      const method = monthly && radio.value === "card" ? "card_recurring" : radio.value;
      radio.disabled = !availableMethods.includes(method);
      if (monthly || radio.disabled) radio.checked = !radio.disabled && radio.value === "card";
      option.hidden = radio.disabled;
    });
    const available = form.querySelector("input[name='method']:not(:disabled)");
    if (available && !form.querySelector("input[name='method']:checked:not(:disabled)")) available.checked = true;
    submitButton.disabled = creatingIntent || !available;
    methodNote.textContent = selectedMethod() === "boleto" ? "Boleto disponível de R$ 5,00 a R$ 49.999,99." : "";
    updateTotal();
  }

  async function loadPaymentOptions() {
    submitButton.disabled = true;
    try {
      const options = await api("/api/donations/options");
      if (!Array.isArray(options.methods)) throw new Error();
      availableMethods = options.methods;
      monthlyFrequency.disabled = !availableMethods.includes("card_recurring");
      $("#monthlyOption").hidden = monthlyFrequency.disabled;
      if (monthlyFrequency.disabled) monthlyFrequency.checked = false;
      updatePaymentMethods();
      if (submitButton.disabled) throw new Error();
    } catch {
      setFormError("Não foi possível carregar as formas de contribuição. Recarregue a página para tentar novamente.");
    }
  }

  async function createIntent() {
    const donor = questionnaire();
    const payload = {
      donor,
      program: selectedProgram(),
      method: selectedMethod(),
      amount_cents: amountCents(),
    };

    const fingerprint = JSON.stringify([payload.amount_cents, payload.method, payload.program]);
    if (activeSession?.fingerprint !== fingerprint) clearSession();
    const idempotencyKey = activeSession?.idempotency_key || crypto.randomUUID();
    writeSession({ donor, fingerprint, idempotency_key: idempotencyKey });

    const response = await api("/api/donations/intents", {
      method: "POST",
      headers: { "X-Idempotency-Key": idempotencyKey },
      body: JSON.stringify(payload),
    });

    writeSession({
      donor,
      program: payload.program,
      method: payload.method,
      amount_cents: payload.amount_cents,
      donation_id: response.donation_id,
      status_token: response.status_token,
      program_label: response.program_label,
      payment: response,
      saved_at: Date.now(),
    });

    showStage("payment");
    renderPayment(response);
    startPolling();
  }

  function renderPayment(response) {
    redirectPaymentView.hidden = false;
    redirectButton.href = response.redirect_url || "#";
    const boleto = response.method === "boleto";
    const monthlyCard = response.method === "card_recurring";
    redirectButton.target = boleto ? "_blank" : "_self";
    redirectButton.textContent = boleto ? "Emitir boleto na Stripe (nova aba)" : "Continuar na Stripe";
    $("#paymentStageTitle").textContent = monthlyCard ? "Autorize sua contribuição mensal no checkout seguro." : "Finalize o pagamento no checkout seguro da Stripe.";
    const paymentCopy = {
      card_recurring: `Sua contribuição de ${formatBRL(response.amount_cents / 100)} será cobrada todo mês.`,
      pix: "O QR Code e o código Pix serão exibidos na Stripe.",
      card: "Os dados do cartão serão preenchidos na Stripe.",
      boleto: "Emita e pague o boleto da Stripe. Mantenha esta aba aberta para acompanhar a confirmação.",
    };
    $("#paymentStageCopy").textContent = paymentCopy[response.method];
    $("#redirectTitle").textContent = boleto ? "Boleto bancário" : "Checkout da Stripe";
    $("#redirectCopy").textContent = boleto
      ? "Na Stripe, você pode copiar o código de barras ou baixar o boleto."
      : "Use o botão abaixo se o checkout não abrir automaticamente.";
    if (response.redirect_url && !boleto) {
      redirectTimer = setTimeout(() => {
        redirectTimer = null;
        if (currentStage === "payment" && !document.hidden && !redirectPaymentView.hidden) window.location.assign(response.redirect_url);
      }, 1200);
    }
  }

  async function getStatus() {
    if (!activeSession?.donation_id || !activeSession?.status_token) return null;
    return api(`/api/donations/${encodeURIComponent(activeSession.donation_id)}/status`, {
      method: "GET",
      headers: { "X-Donation-Token": activeSession.status_token },
    });
  }

  async function finalizeIfNecessary(statusData) {
    if (statusData.persisted || !activeSession?.donor) return statusData;
    return api(`/api/donations/${encodeURIComponent(activeSession.donation_id)}/finalize`, {
      method: "POST",
      headers: { "X-Donation-Token": activeSession.status_token },
      body: JSON.stringify({ donor: activeSession.donor }),
    });
  }

  function firstName(name) {
    return String(name || "").trim().split(/\s+/)[0] || "";
  }

  async function showSuccess(statusData) {
    const finalStatus = await finalizeIfNecessary(statusData);
    stopPolling();
    const donorFirstName = firstName(activeSession?.donor?.name);
    $("#successTitle").textContent = donorFirstName
      ? `Muito obrigado, ${donorFirstName}! Sua contribuição foi confirmada.`
      : "Muito obrigado! Sua contribuição foi confirmada.";
    $("#successMessage").textContent = `Seu apoio ao ${finalStatus.program_label} ajuda o Fundo Centenário a transformar recursos em oportunidades para a comunidade da Escola de Engenharia.`;
    $("#successAmount").textContent = formatBRL(finalStatus.amount_cents / 100);
    $("#successProgram").textContent = finalStatus.program_label;
    showStage("done");
    clearSession();
    const cleanUrl = new URL(window.location.href);
    cleanUrl.searchParams.delete("donation_id");
    history.replaceState({}, "", cleanUrl.pathname + cleanUrl.hash);
  }

  async function pollOnce() {
    if (polling) return;
    polling = true;
    try {
      const statusData = await getStatus();
      if (!statusData) return;
      paymentStatusMessage.textContent = statusData.message;
      if (statusData.status === "paid") {
        await showSuccess(statusData);
      } else if (statusData.status === "awaiting_boleto") {
        redirectPaymentView.hidden = true;
        $("#paymentStageTitle").textContent = "Seu boleto foi emitido.";
        $("#paymentStageCopy").textContent = "Pague o boleto até o vencimento. Acompanhe a confirmação nesta aba.";
      } else if (statusData.status === "failed") {
        stopPolling();
        redirectPaymentView.hidden = true;
        restartButton.hidden = false;
        $("#paymentWaitTitle").textContent = "Pagamento não concluído";
      }
    } catch (error) {
      paymentStatusMessage.textContent = error.message || "Não foi possível consultar o pagamento agora. Tentaremos novamente.";
    } finally {
      polling = false;
    }
  }

  function startPolling() {
    stopPolling();
    pollOnce();
    pollTimer = window.setInterval(pollOnce, pollInterval);
  }

  function stopPolling() {
    if (pollTimer) window.clearInterval(pollTimer);
    pollTimer = null;
  }

  async function restoreReturnFlow() {
    const url = new URL(window.location.href);
    const donationId = url.searchParams.get("donation_id");
    if (!donationId && !activeSession?.donation_id) return false;
    if (!activeSession?.status_token || (donationId && activeSession.donation_id !== donationId)) {
      setFormError("O Stripe retornou ao site, mas esta sessão não possui os dados necessários para consultar a contribuição. Se o pagamento foi concluído, entre em contato com o Fundo informando a referência exibida pela Stripe.");
      url.searchParams.delete("donation_id");
      history.replaceState({}, "", url.pathname + url.search + url.hash);
      return false;
    }
    const { donor, amount_cents, program, method } = activeSession;
    if (donor?.name && donor.email && donor.cpf && amount_cents && program && method) {
      const amount = amount_cents / 100;
      if (amountButtons.some((button) => Number(button.dataset.amount) === amount)) chooseAmount(amount);
      else customAmount.value = String(amount);
      updateAmountButtons();
      monthlyFrequency.checked = method === "card_recurring";
      methodOptions.forEach((option) => {
        const radio = option.querySelector("input");
        radio.checked = radio.value === (method === "card_recurring" ? "card" : method);
      });
      $$("input[name='program']").forEach((radio) => { radio.checked = radio.value === program; });
      $("#donorName").value = donor.name;
      $("#donorEmail").value = donor.email;
      $("#donorCpf").value = formatTaxId(donor.cpf);
      $("#donorCourse").value = donor.engineering_course || "";
      $("#graduationYear").value = donor.graduation_year ?? "";
      $("#graduationInstitution").value = donor.graduation_institution ?? "";
      $("#privacyAcknowledgement").checked = true;
      $("#communicationOptIn").checked = Boolean(donor.communication_opt_in);
      $("#anonymousDonation").checked = Boolean(donor.anonymous);
    }
    showStage("payment");
    redirectPaymentView.hidden = true;
    $("#paymentStageTitle").textContent = "Verificando sua contribuição...";
    $("#paymentStageCopy").textContent = "Estamos consultando a confirmação recebida da Stripe.";
    if (!donationId && activeSession.payment) {
      renderPayment({ ...activeSession.payment, redirect_url: null });
      if (activeSession.payment.redirect_url) {
        redirectPaymentView.hidden = false;
        redirectButton.href = activeSession.payment.redirect_url;
      }
    }
    await pollOnce();
    if (!successStage.hidden || !restartButton.hidden) return true;
    startPolling();
    return true;
  }

  ["input", "click", "reset"].forEach((type) => {
    form.addEventListener(type, () => setFormError(""));
  });

  $("#dismissFormError").addEventListener("click", () => {
    setFormError("");
    const focusTarget = submitButton.disabled ? $("#contributionAmountTitle") : submitButton;
    focusTarget.focus({ preventScroll: true });
  });

  window.addEventListener("pageshow", (event) => {
    if (event.persisted) setFormError("");
  });

  form?.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (submitButton.disabled || currentStage !== "form") return;
    setFormError("");
    const validationError = validateQuestionnaire();
    if (validationError) {
      setFormError(validationError);
      return;
    }
    creatingIntent = true;
    submitButton.disabled = true;
    submitButton.textContent = "Preparando pagamento...";
    try {
      await createIntent();
    } catch (error) {
      setFormError(error.message || "Não foi possível iniciar a contribuição.");
    } finally {
      creatingIntent = false;
      updatePaymentMethods();
      submitButton.textContent = "Continuar para pagamento";
    }
  });

  form.addEventListener("change", (event) => {
    if (event.target.name === "method" && event.target.value !== "card") monthlyFrequency.checked = false;
    if (event.target.name === "frequency" || event.target.name === "method") updatePaymentMethods();
    setFormError("");
  });

  restartButton.addEventListener("click", () => {
    stopPolling();
    clearSession();
    restartButton.hidden = true;
    $("#paymentWaitTitle").textContent = "Aguardando confirmação";
    showStage("form");
    loadPaymentOptions();
  });

  $("#donorCpf")?.addEventListener("input", (event) => {
    const input = event.target;
    const formatted = formatTaxId(input.value);
    if (formatted === input.value) return;

    let charactersBeforeCursor = taxIdCharacters(input.value.slice(0, input.selectionStart)).length;
    let cursor = 0;
    while (charactersBeforeCursor > 0 && cursor < formatted.length) {
      if (/[A-Z0-9]/.test(formatted[cursor])) charactersBeforeCursor--;
      cursor++;
    }
    if (event.inputType === "deleteContentForward" && /[./-]/.test(formatted.charAt(cursor))) cursor++;
    input.value = formatted;
    input.setSelectionRange(cursor, cursor);
  });

  amountButtons.forEach((button) => {
    button.addEventListener("click", () => chooseAmount(button.dataset.amount));
  });

  customAmount.addEventListener("input", updateAmountButtons);

  redirectButton?.addEventListener("click", (event) => {
    if (!redirectButton.href || redirectButton.getAttribute("href") === "#") event.preventDefault();
  });

  if (!amountButtons.some((button) => Number(button.dataset.amount) === defaultAmount)) customAmount.value = String(defaultAmount);
  updateAmountButtons();
  setFormError("");
  restoreReturnFlow().then((restored) => {
    if (!restored) loadPaymentOptions();
  });
})();
