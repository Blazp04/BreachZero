import { useCallback, useState } from "react";
import { Route, Routes } from "react-router-dom";
import { Shell } from "./components/Shell";
import { Splash } from "./components/Splash";
import Audits from "./pages/Audits";
import Monitor from "./pages/Monitor";
import NewAudit from "./pages/NewAudit";
import Overview from "./pages/Overview";
import Run from "./pages/Run";
import Settings from "./pages/Settings";
import { Empty } from "./components/ui";

export default function App() {
  // index.html marks the document with bz-boot when the start-up splash should play.
  const [intro, setIntro] = useState(() => document.documentElement.classList.contains("bz-boot"));
  const done = useCallback(() => {
    setIntro(false);
    try {
      sessionStorage.setItem("bz-intro-seen", "1");
    } catch {
      /* private mode: the splash simply plays again next time */
    }
  }, []);
  return (
    <>
      {intro && <Splash onDone={done} />}
      <Shell>
        <Routes>
          <Route path="/" element={<Overview />} />
          <Route path="/audits" element={<Audits />} />
          <Route path="/audits/new" element={<NewAudit />} />
          <Route path="/audits/:id" element={<Run />} />
          <Route path="/monitoring" element={<Monitor />} />
          <Route path="/monitoring/:id" element={<Monitor />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="*" element={<Empty title="Page not found">There is nothing at this address.</Empty>} />
        </Routes>
      </Shell>
    </>
  );
}
