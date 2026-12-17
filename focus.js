(() => {
  const link = document.querySelector(".focus-link");
  const status = document.querySelector(".focus-feedback");
  if (!link || !status) return;

  // Keep old shared links working with the same introduction and anchor.
  const url = new URL(location.href);
  if (["fab", "equipment", "all"].includes(url.searchParams.get("role"))) {
    url.searchParams.delete("role");
    history.replaceState(history.state, "", url);
  }

  link.addEventListener("click", async event => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    try {
      await navigator.clipboard.writeText(link.href);
      status.textContent = "링크를 복사했어요.";
    } catch {
      status.textContent = "링크를 길게 누르거나 우클릭해 복사하세요.";
    }
  });
})();
