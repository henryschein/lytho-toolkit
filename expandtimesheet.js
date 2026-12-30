(function clickShowButtonUntilGone() {
  const span = Array.from(document.querySelectorAll('.mds-c-button__text'))
    .find(el => el.textContent.includes('Show'));

  if (span) {
    const button = span.closest('button');
    if (button) {
      button.click();
      console.log('Clicked "Show" button...');
      setTimeout(clickShowButtonUntilGone, 500);
    }
  } else {
    console.log('No "Show" button found — done.');
  }
})();