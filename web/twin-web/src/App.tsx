import { useCallback, useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useLive, useServices } from "./app/services";
import { DETECTOR_IDS, EQUIPMENT_IDS } from "./domain/tags";
import { LANGUAGE_STORAGE_KEY } from "./i18n";
import { useLiveConnection } from "./live/useLiveConnection";
import type { ViewCommand } from "./scene/sceneLogic";
import { PlantScene } from "./scene/PlantScene";
import { EquipmentPanel } from "./ui/EquipmentPanel";
import { EventFeed } from "./ui/EventFeed";
import { PerfHud } from "./ui/PerfHud";
import { perfStore } from "./ui/perfStore";
import { nextTourIndex, shouldAutoRotate, shouldShowStats, shouldStartTour, TOUR_STOPS } from "./ui/uiLogic";
import { WhatIfPanel } from "./ui/WhatIfPanel";

function ConnectionChip() {
  const { t } = useTranslation();
  const connection = useLive((state) => state.connection);
  return (
    <span className={`chip chip--conn conn-${connection}`} role="status">
      <span className="dot" aria-hidden="true" />
      {t(`connection.${connection}`)}
    </span>
  );
}

export default function App() {
  useLiveConnection();
  const { t, i18n } = useTranslation();
  const { api, config, session, liveStore } = useServices();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showLabels, setShowLabels] = useState(true);
  const [showHeatmap, setShowHeatmap] = useState(false);
  const [xray, setXray] = useState(false);
  const [autoRotate, setAutoRotate] = useState(() => shouldAutoRotate(window.location.search));
  const [touring, setTouring] = useState(() => shouldStartTour(window.location.search));
  const [tourIndex, setTourIndex] = useState(0);
  const [showWhatIf, setShowWhatIf] = useState(true);
  const [viewCommand, setViewCommand] = useState<ViewCommand | null>(null);
  const [modelSource, setModelSource] = useState<"gltf" | "procedural" | null>(null);
  const [statsEnabled] = useState(() => shouldShowStats(import.meta.env.DEV, window.location.search));

  const equipment = useQuery({ queryKey: ["equipment"], queryFn: api.equipment, refetchInterval: 10_000 });
  const detectors = useQuery({ queryKey: ["gas-detectors"], queryFn: api.gasDetectors, refetchInterval: 15_000 });

  const select = useCallback((id: string | null) => setSelectedId(id), []);
  const closePanel = useCallback(() => setSelectedId(null), []);
  const focusOn = useCallback((id: string) => {
    setSelectedId(id);
    setViewCommand((previous) => ({ kind: "focus", targetId: id, nonce: (previous?.nonce ?? 0) + 1 }));
  }, []);
  const resetView = useCallback(() => {
    setViewCommand((previous) => ({ kind: "reset", nonce: (previous?.nonce ?? 0) + 1 }));
  }, []);
  const focus = (id: string) => {
    setTouring(false);
    focusOn(id);
  };
  const goToTourStop = useCallback(
    (index: number) => {
      setTourIndex(index);
      const stop = TOUR_STOPS[index];
      if (stop.targetId) {
        focusOn(stop.targetId);
      } else {
        setSelectedId(null);
        resetView();
      }
    },
    [focusOn, resetView]
  );
  const toggleTour = () => {
    if (touring) {
      setTouring(false);
      return;
    }
    setTouring(true);
    goToTourStop(0);
  };

  useEffect(() => {
    if (!touring) {
      return;
    }
    const timer = window.setTimeout(() => goToTourStop(nextTourIndex(tourIndex)), TOUR_STOPS[tourIndex].dwellMs);
    return () => window.clearTimeout(timer);
  }, [touring, tourIndex, goToTourStop]);
  const changeLanguage = (language: string) => {
    void i18n.changeLanguage(language);
    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, language);
    document.documentElement.lang = language;
  };

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <span className="brand__mark" aria-hidden="true">
            ◆
          </span>
          <div>
            <h1>{t("app.title")}</h1>
            <p className="muted small">{t("app.subtitle")}</p>
          </div>
        </div>
        <div className="topbar__status">
          {config.mock && <span className="chip chip--mock">{t("app.mockBadge")}</span>}
          <ConnectionChip />
          {modelSource && <span className="chip">{t(`app.model.${modelSource}`)}</span>}
          <label className="select">
            <span className="sr-only">{t("toolbar.language")}</span>
            <select value={i18n.language} onChange={(event) => changeLanguage(event.target.value)}>
              <option value="ko">한국어</option>
              <option value="en">English</option>
            </select>
          </label>
          <span className="user" title={session.user.roles.join(", ")}>
            {session.user.displayName}
            <span className="muted small"> · {session.user.roles.join(", ")}</span>
          </span>
          {config.authEnabled && !config.mock && (
            <button type="button" className="button" onClick={() => void session.logout()}>
              {t("toolbar.logout")}
            </button>
          )}
        </div>
      </header>

      <nav className="toolbar" aria-label={t("toolbar.equipment")}>
        <div className="toolbar__group" role="group" aria-label={t("toolbar.equipment")}>
          {[...EQUIPMENT_IDS, ...DETECTOR_IDS].map((id) => (
            <button key={id} type="button" className={`button ${selectedId === id ? "button--active" : ""}`} aria-pressed={selectedId === id} onClick={() => focus(id)}>
              {id}
            </button>
          ))}
        </div>
        <div className="toolbar__group">
          <button type="button" className={`button ${showLabels ? "button--active" : ""}`} aria-pressed={showLabels} onClick={() => setShowLabels((value) => !value)}>
            {t("toolbar.labels")}
          </button>
          <button type="button" className={`button ${showHeatmap ? "button--active" : ""}`} aria-pressed={showHeatmap} onClick={() => setShowHeatmap((value) => !value)}>
            {t("toolbar.heatmap")}
          </button>
          {showHeatmap && (
            <button type="button" className="button" onClick={() => liveStore.dispatch({ type: "resetAlarmCounts" })}>
              {t("toolbar.resetCounts")}
            </button>
          )}
          <button type="button" className={`button ${xray ? "button--active" : ""}`} aria-pressed={xray} onClick={() => setXray((value) => !value)}>
            {t("toolbar.xray")}
          </button>
          <button type="button" className={`button ${autoRotate ? "button--active" : ""}`} aria-pressed={autoRotate} onClick={() => setAutoRotate((value) => !value)}>
            {t("toolbar.autoRotate")}
          </button>
          <button type="button" className={`button ${touring ? "button--active" : ""}`} aria-pressed={touring} onClick={toggleTour}>
            {t("toolbar.tour")}
          </button>
          <button type="button" className={`button ${showWhatIf ? "button--active" : ""}`} aria-pressed={showWhatIf} onClick={() => setShowWhatIf((value) => !value)}>
            {t("toolbar.whatIf")}
          </button>
          <button
            type="button"
            className="button"
            onClick={() => {
              setTouring(false);
              resetView();
            }}
          >
            {t("toolbar.resetView")}
          </button>
        </div>
      </nav>

      <main className="stage">
        <div className="canvas-wrap">
          <PlantScene
            selectedId={selectedId}
            onSelect={select}
            equipment={equipment.data}
            detectors={detectors.data}
            showLabels={showLabels}
            showHeatmap={showHeatmap}
            xray={xray}
            autoRotate={autoRotate || touring}
            viewCommand={viewCommand}
            onPerfSample={statsEnabled ? perfStore.dispatch : undefined}
            onModelSource={setModelSource}
          />
        </div>
        {showWhatIf && (
          <div className="left-dock">
            <WhatIfPanel />
          </div>
        )}
        <div className="bottom-dock">
          <EventFeed />
        </div>
        {statsEnabled && <PerfHud />}
        {selectedId && <EquipmentPanel equipmentId={selectedId} equipment={equipment.data} detectors={detectors.data} onClose={closePanel} />}
      </main>
    </div>
  );
}
