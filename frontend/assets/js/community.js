
for (const form of document.querySelectorAll("[data-community-form]")) {
  const submit = form.querySelector("button[type=submit]");
  const status = form.querySelector(".form-status");
  const confirmation = form.nextElementSibling;
  const course = form.elements.namedItem("course");
  const otherCourse = form.elements.namedItem("other_course");

  function updateCourse() {
    const other = course.value === "Outro";
    otherCourse.closest("[data-other-course]").hidden = !other;
    otherCourse.disabled = !other;
    otherCourse.required = other;
  }

  if (course) {
    form.elements.namedItem("graduation_year").addEventListener("input", (event) => {
      event.target.setCustomValidity("");
    });
    course.addEventListener("change", updateCourse);
    updateCourse();
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (submit.disabled) return;

    const payload = Object.fromEntries(new FormData(form));
    if (course) {
      const year = form.elements.namedItem("graduation_year");
      payload.graduation_year = Number(year.value);
      if (payload.graduation_year < 1900 || payload.graduation_year > new Date().getFullYear()) {
        year.setCustomValidity("Informe um ano de formatura válido.");
        year.reportValidity();
        return;
      }
      for (const checkbox of form.querySelectorAll("input[type=checkbox]")) {
        payload[checkbox.name] = checkbox.checked;
      }
    }

    status.textContent = "";
    submit.disabled = true;
    const label = submit.textContent;
    submit.textContent = "Enviando…";
    try {
      const response = await fetch(form.dataset.communityForm, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (response.status === 422) {
        status.textContent = "Confira os dados preenchidos e tente novamente.";
      } else if (response.status === 429) {
        status.textContent = "Muitas tentativas. Aguarde um minuto e tente novamente.";
      } else if (response.status === 204) {
        form.reset();
        if (course) updateCourse();
        form.hidden = true;
        confirmation.hidden = false;
        confirmation.focus();
      } else {
        throw new Error("Envio indisponível");
      }
    } catch {
      status.textContent = "O envio não pôde ser confirmado. Tente novamente em instantes.";
    } finally {
      submit.disabled = false;
      submit.textContent = label;
    }
  });
  submit.disabled = false;
}
