// A press before the page is ready is kept, and answered when it is.
document.addEventListener('click', (event) => {
  const button = event.target.closest && event.target.closest('[data-answer]');
  if (button && !window.ready) window.early = button.dataset.answer;
});
