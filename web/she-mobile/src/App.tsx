import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { setMockOffline, useAutoReplay, useHashRoute, useOnline, useOutboxItems } from "./app/hooks";
import { MOCK_USERS } from "./app/identity";
import { useCurrentUser, useServices } from "./app/services";
import { LANGUAGE_STORAGE_KEY } from "./i18n";
import { EquipmentDetail } from "./screens/EquipmentDetail";
import { GasTestForm } from "./screens/GasTestForm";
import { LotoForm } from "./screens/LotoForm";
import { NewPermit } from "./screens/NewPermit";
import { OutboxScreen } from "./screens/OutboxScreen";
import { PermitDetail } from "./screens/PermitDetail";
import { PermitList } from "./screens/PermitList";
import { ScanScreen } from "./screens/ScanScreen";

function Screen({ route, navigate }: { route: string[]; navigate: (path: string) => void }) {
  const openPermit = useCallback((permitNo: string) => navigate(`/permits/${permitNo}`), [navigate]);
  const openEquipment = useCallback((id: string) => navigate(`/equipment/${id}`), [navigate]);
  const [section, id, sub] = route;
  if (section === "permits" && id && sub === "gas-test") return <GasTestForm permitNo={id} navigate={navigate} />;
  if (section === "permits" && id && sub === "loto") return <LotoForm permitNo={id} navigate={navigate} />;
  if (section === "permits" && id) return <PermitDetail permitNo={id} navigate={navigate} />;
  if (section === "new") return <NewPermit key={id ?? "new"} initialEquipment={id} navigate={navigate} />;
  if (section === "scan") return <ScanScreen onFound={openEquipment} />;
  if (section === "equipment" && id) return <EquipmentDetail equipmentId={id} navigate={navigate} />;
  if (section === "outbox") return <OutboxScreen />;
  return <PermitList onOpen={openPermit} />;
}

export default function App() {
  const { t, i18n } = useTranslation();
  const { config, session, identity, mock } = useServices();
  const user = useCurrentUser();
  const [route, navigate] = useHashRoute();
  const online = useOnline();
  const outboxItems = useOutboxItems();
  const pending = outboxItems.filter((item) => item.status === "PENDING").length;
  const failed = outboxItems.length - pending;
  useAutoReplay(online);
  const section = route[0] ?? "permits";
  const mockRole = Object.entries(MOCK_USERS).find(([, candidate]) => candidate.username === user.username)?.[0] ?? "ADMIN";

  const changeLanguage = (language: string) => {
    void i18n.changeLanguage(language);
    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, language);
    document.documentElement.lang = language;
  };

  return (
    <div className="app">
      <header className="appbar">
        <div className="appbar__row">
          {section !== "permits" ? (
            <button type="button" className="icon-button" onClick={() => window.history.back()} aria-label={t("app.back")}>
              ‹
            </button>
          ) : (
            <span className="brand-mark" aria-hidden="true">
              ⛑
            </span>
          )}
          <strong className="appbar__title">{t("app.title")}</strong>
          <span className={`net net--${online ? "on" : "off"}`} role="status">
            <span className="net__dot" aria-hidden="true" />
            {online ? t("app.online") : t("app.offline")}
          </span>
          <button type="button" className={`pending-badge ${pending + failed > 0 ? "pending-badge--active" : ""} ${failed > 0 ? "pending-badge--failed" : ""}`} onClick={() => navigate("/outbox")} aria-label={`${t("nav.outbox")} ${pending}`}>
            ⇅ <span className="num">{pending}</span>
            {failed > 0 && <span className="num"> · !{failed}</span>}
          </button>
        </div>
        <div className="appbar__row appbar__row--sub">
          {mock ? (
            <>
              <span className="chip chip--mock">{t("app.mock")}</span>
              <label className="inline-select">
                <span className="sr-only">{t("app.role")}</span>
                <select value={mockRole} onChange={(event) => identity.set(MOCK_USERS[event.target.value])}>
                  {Object.keys(MOCK_USERS).map((role) => (
                    <option key={role} value={role}>
                      {MOCK_USERS[role].username} · {role}
                    </option>
                  ))}
                </select>
              </label>
              <label className="toggle">
                <input type="checkbox" checked={mock.offline} onChange={(event) => setMockOffline(mock, event.target.checked)} />
                {t("app.simulateOffline")}
              </label>
            </>
          ) : (
            <span className="user">
              {user.displayName} · <span className="muted">{user.roles.join(", ")}</span>
            </span>
          )}
          <label className="inline-select inline-select--end">
            <span className="sr-only">{t("app.language")}</span>
            <select value={i18n.language} onChange={(event) => changeLanguage(event.target.value)}>
              <option value="ko">한국어</option>
              <option value="en">EN</option>
            </select>
          </label>
          {config.authEnabled && !mock && (
            <button type="button" className="button button--ghost" onClick={() => void session.logout()}>
              {t("app.logout")}
            </button>
          )}
        </div>
        {!online && <p className="offline-strip">{t("app.cachedData")}</p>}
      </header>
      <main className="content">
        <Screen route={route} navigate={navigate} />
      </main>
      <nav className="tabbar" aria-label="primary">
        {(
          [
            ["permits", "/permits", "☰", t("nav.permits")],
            ["new", "/new", "＋", t("nav.newPermit")],
            ["scan", "/scan", "⌗", t("nav.scan")],
            ["outbox", "/outbox", "⇅", t("nav.outbox")]
          ] as const
        ).map(([key, path, icon, label]) => (
          <button key={key} type="button" className={section === key || (key === "scan" && section === "equipment") ? "tab tab--active" : "tab"} onClick={() => navigate(path)} aria-current={section === key ? "page" : undefined}>
            <span aria-hidden="true">{icon}</span>
            <span>{label}</span>
            {key === "outbox" && pending > 0 && <span className="tab__badge">{pending}</span>}
          </button>
        ))}
      </nav>
    </div>
  );
}
