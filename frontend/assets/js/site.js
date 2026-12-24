(() => {
  const menuToggle = document.getElementById("menuToggle");
  const mainNav = document.getElementById("mainNav");

  if (menuToggle && mainNav) {
    menuToggle.addEventListener("click", () => {
      const open = mainNav.classList.toggle("open");
      menuToggle.setAttribute("aria-expanded", String(open));
      document.body.classList.toggle("nav-open", open);
    });

    mainNav.querySelectorAll("a").forEach((link) => {
      link.addEventListener("click", () => {
        mainNav.classList.remove("open");
        menuToggle.setAttribute("aria-expanded", "false");
        document.body.classList.remove("nav-open");
      });
    });
  }

  for (const card of document.querySelectorAll("[data-support-card]")) {
    card.insertAdjacentHTML("afterbegin", `
      <h2>Ajude a criar oportunidades que continuam por gerações</h2>
      <p>Contribua uma vez ou apoie o Fundo todos os meses com uma doação recorrente.</p>
    `);
  }

  const touchImpactPhotos = matchMedia("(hover: none)");
  for (const photo of document.querySelectorAll(".impact-photo")) {
    photo.addEventListener("click", () => {
      if (touchImpactPhotos.matches) photo.focus({ preventScroll: true });
    });
  }
})();


for (const sequence of document.querySelectorAll("[data-sequence]")) {
  const panels = [...sequence.querySelectorAll("[data-sequence-panel]")];
  const controls = [...sequence.querySelectorAll("[data-show]")];
  const steps = sequence.querySelector(".sequence-steps");
  const count = sequence.querySelector(".sequence-count");
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  let current = 0;

  function show(index) {
    current = (index + panels.length) % panels.length;
    for (const [position, panel] of panels.entries()) {
      const active = position === current;
      panel.inert = !active;
      panel.setAttribute("aria-hidden", String(!active));
      panel.classList.toggle("is-active", active);
    }
    for (const control of controls) {
      const position = Number(control.dataset.show);
      control.setAttribute("aria-pressed", String(position === current));
      if (count) control.toggleAttribute("data-complete", position < current);
    }
    if (count) {
      count.textContent = [current + 1, panels.length].map((value) => String(value).padStart(2, "0")).join(" / ");
    }
    for (const line of sequence.querySelectorAll("[data-stage]")) {
      line.classList.toggle("is-active", line.dataset.stage.split(" ").includes(String(current)));
    }
  }

  function updateRotation() {
    sequence.toggleAttribute("data-rotating", !motion.matches);
    sequence.toggleAttribute("data-paused", document.hidden || sequence.matches(":hover, :focus-within"));
  }

  for (const control of controls) {
    const select = () => show(Number(control.dataset.show));
    control.addEventListener("click", select);
    if (control.matches(".cycle-node")) {
      control.setAttribute("tabindex", "0");
      control.addEventListener("pointerenter", (event) => {
        if (event.pointerType === "mouse") select();
      });
      control.addEventListener("keydown", (event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          select();
        }
      });
    }
  }
  for (const button of sequence.querySelectorAll("[data-change]")) {
    button.addEventListener("click", () => show(current + Number(button.dataset.change)));
  }
  steps.addEventListener("animationend", () => show(current + 1));
  for (const event of ["pointerenter", "pointerleave", "focusin", "focusout"]) {
    sequence.addEventListener(event, () => requestAnimationFrame(updateRotation));
  }
  document.addEventListener("visibilitychange", updateRotation);
  motion.addEventListener("change", updateRotation);
  sequence.querySelector(".sequence-controls").hidden = false;
  sequence.dataset.ready = "";
  show(0);
  updateRotation();
}
