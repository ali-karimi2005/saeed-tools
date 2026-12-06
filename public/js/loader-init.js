try {
  if (!sessionStorage.getItem("st-loaded")) {
    document.documentElement.classList.add("loading-screen-active");
  }
} catch (e) {}
