// Shows one step and one answer at a time. Without this script the page lists them all, in order.
const stepPanels = [...document.querySelectorAll(".step")];
const answers = [...document.querySelectorAll(".answer")];
const choices = [...document.querySelectorAll("a[data-answer]")];
const announcement = document.querySelector("#announcement");

/** `answerId` is the id of an answer's article, which sits inside its step's panel. */
function showAnswer(answerId) {
  const chosen = answers.find((answer) => answer.id === answerId);
  const stepPanel = chosen.closest(".step");
  for (const panel of stepPanels) {
    panel.hidden = panel !== stepPanel;
  }
  for (const answer of answers) {
    answer.hidden = answer !== chosen;
  }
  for (const choice of choices) {
    // A step's link leads to its first answer, so it is current for any answer of that step.
    const isCurrent = choice.dataset.step === undefined ? choice.dataset.answer === chosen.id : choice.dataset.step === stepPanel.id;
    if (isCurrent) {
      choice.setAttribute("aria-current", "true");
    } else {
      choice.removeAttribute("aria-current");
    }
  }
  return chosen;
}

for (const choice of choices) {
  choice.addEventListener("click", (event) => {
    event.preventDefault();
    const chosen = showAnswer(choice.dataset.answer);
    history.replaceState(null, "", `#${chosen.id}`);
    announcement.textContent = chosen.querySelector("h3").textContent;
  });
}

const FIRST_VIEW = "poll-updated";
// The address may name an answer, or a step, which stands for its first answer.
const linkedId = location.hash.slice(1);
const linked = choices.find((choice) => choice.getAttribute("href") === `#${linkedId}`);
showAnswer(linked ? linked.dataset.answer : FIRST_VIEW);
