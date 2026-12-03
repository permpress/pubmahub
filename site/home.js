// Shows one step and one answer at a time. Without this script the page lists them all, in order.
const stepPanels = [...document.querySelectorAll(".step")];
const answers = [...document.querySelectorAll(".answer")];
const answerLinks = [...document.querySelectorAll("a[data-answer]")];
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
  for (const link of answerLinks) {
    // A step's link leads to its first answer, so it is current for any answer of that step.
    const isStepTab = link.dataset.step !== undefined;
    const isCurrent = isStepTab ? link.dataset.step === stepPanel.id : link.dataset.answer === chosen.id;
    if (isCurrent) {
      link.setAttribute("aria-current", "true");
    } else {
      link.removeAttribute("aria-current");
    }
  }
  return chosen;
}

for (const link of answerLinks) {
  link.addEventListener("click", (event) => {
    // A modified click asks the browser for a new tab or window.
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return;
    }
    event.preventDefault();
    const chosen = showAnswer(link.dataset.answer);
    history.replaceState(null, "", `#${chosen.id}`);
    announce(chosen);
  });
}

function announce(answer) {
  const step = answer.closest(".step").querySelector("h2").textContent;
  announcement.textContent = "";
  // Set in a later frame, so that choosing the same answer again is announced again.
  requestAnimationFrame(() => {
    announcement.textContent = `${step} ${answer.querySelector("h3").textContent}`;
  });
}

// Shown when the address names nothing: polling, the step most readers repeat.
const DEFAULT_ANSWER_ID = document.querySelector('a[data-step="poll"]').dataset.answer;
// The address may name an answer, or a step, which stands for its first answer.
function linkedAnswerId() {
  return answerLinks.find((link) => link.getAttribute("href") === location.hash)?.dataset.answer;
}

addEventListener("hashchange", () => {
  const answerId = linkedAnswerId();
  if (!answerId) {
    return;
  }
  const chosen = showAnswer(answerId);
  // The browser tried to scroll while the answer was still hidden.
  chosen.scrollIntoView();
  announce(chosen);
});
showAnswer(linkedAnswerId() ?? DEFAULT_ANSWER_ID);
