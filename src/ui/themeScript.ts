export const THEME_KEY = "mosul-elab-theme";
export const TEXT_KEY = "mosul-elab-text";

/** runs before the first paint, so that a dark screen does not flash white and the text does not jump */
export const THEME_SCRIPT = `try{var t=localStorage.getItem("${THEME_KEY}")}catch(e){}document.documentElement.dataset.theme=t==="light"||t==="dark"?t:matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";try{var z=localStorage.getItem("${TEXT_KEY}");if(/^1[135][05]$/.test(z))document.documentElement.style.setProperty("--text",z/100)}catch(e){}`;
