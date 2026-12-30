// JavaScript Document

document.getElementById("expand-timesheet").addEventListener("click", async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  chrome.scripting.executeScript({
    target: { tabId: tab.id },
    files: ["expandtimesheet.js"]
  });
  window.close();
});

document.getElementById("open-projects").addEventListener("click", async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  chrome.scripting.executeScript({
    target: { tabId: tab.id },
    files: ["opennewtab.js"]
  });
  window.close();
});

document.getElementById("complete-archive").addEventListener("click", async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  chrome.scripting.executeScript({
    target: { tabId: tab.id },
    files: ["completearchive.js"]
  });
  window.close();
});
