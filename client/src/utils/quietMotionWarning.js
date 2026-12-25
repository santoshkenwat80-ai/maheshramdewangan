if (typeof window !== "undefined" && typeof console !== "undefined") {
  const originalWarn = console.warn.bind(console);
  console.warn = (...args) => {
    const first = args[0];
    if (typeof first === "string" && first.includes("You have Reduced Motion enabled on your device")) {
      return;
    }
    originalWarn(...args);
  };
}
