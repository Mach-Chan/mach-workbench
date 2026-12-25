// Set the grid before the parser reaches <main>. Never wait for the snapshot.
(() => {
  // The same synchronous static script runs once before the CSS and once
  // at the grid. Resolve the preference before the first paint.
  if (!document.getElementById("app")) {
    const root=document.documentElement, system=matchMedia("(prefers-color-scheme: dark)");
    const normalize=value=>["dark","light","system"].includes(value)?value:"system";
    let choice="system";
    try { choice=normalize(localStorage.getItem("mach.theme") || localStorage.getItem("mach.colorScheme")); } catch {}
    function apply(){
      const mode=choice==="system"?(system.matches?"dark":"light"):choice;
      root.dataset.machTheme=mode;
      const picker=document.getElementById("mach-appearance");
      if(picker)picker.value=choice;
    }
    apply();
    system.addEventListener("change",apply);
    window.addEventListener("storage",e=>{if(e.key==="mach.theme"){choice=normalize(e.newValue);apply();}});
    document.addEventListener("DOMContentLoaded",()=>{
      apply();
      document.getElementById("mach-appearance")?.addEventListener("change",e=>{
        choice=normalize(e.target.value);
        apply();
        try {localStorage.setItem("mach.theme",choice);} catch {e.target.title="仅本页生效，浏览器未能保存外观";}
      });
    });
    return;
  }
  const [path, query] = location.hash.slice(1).split("?");
  const parts = path.split("/").filter(Boolean).map(s => { try { return decodeURIComponent(s); } catch { return ""; } });
  const view = parts[0], app = document.getElementById("app");
  if (parts[view === "dept" ? 2 : 1]) app.classList.add("with-detail", "initial-detail");
  // In the office a question lies over the list beside the room, from the first frame on.
  if (view === "office") {
    let flat = new URLSearchParams(query).get("view");
    try { flat = flat || localStorage.getItem("mach.visual"); } catch {}
    app.classList.add("office-route");
    app.classList.toggle("room-stays", flat !== "flow" && matchMedia("(min-width:950px)").matches);
  }
  try { app.classList.toggle("read-wide", localStorage.getItem("mach.office.wide.v1") === "1"); } catch {}
  if (["progress", "done", "submissions", "subs"].includes(view) ||
      (view === "work" && parts[1] && new URLSearchParams(query).get("mode") === "board")) app.classList.add("board-split");
  try {
    if (localStorage.getItem("mach.navFolded") === "1") app.classList.add("nav-folded");
  } catch {} // storage may be disabled
  if (history.state?.detailFolded === true) app.classList.add("detail-folded");
})();
