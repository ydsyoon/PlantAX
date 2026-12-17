import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { I18nextProvider } from "react-i18next";
import App from "./App";
import { ServicesContext } from "./app/services";
import { createServices } from "./app/createServices";
import { createDevSession, startOidcSession } from "./auth/auth";
import { getConfig } from "./config/runtimeConfig";
import { createI18n, initialLanguage } from "./i18n";
import "./styles.css";

async function bootstrap() {
  const config = getConfig();
  const language = initialLanguage(window.localStorage);
  const i18n = createI18n(language);
  document.documentElement.lang = language;
  const container = document.getElementById("root");
  if (!container) {
    return;
  }
  const root = createRoot(container);
  const useOidc = config.authEnabled && !config.mock;
  if (useOidc) {
    root.render(<p className="splash">{i18n.t("app.signingIn")}</p>);
  }
  const session = useOidc ? await startOidcSession(config) : createDevSession(config);
  if (!session) {
    return;
  }
  const services = createServices(config, session);
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false } }
  });
  root.render(
    <I18nextProvider i18n={i18n}>
        <QueryClientProvider client={queryClient}>
          <ServicesContext.Provider value={services}>
            <App />
          </ServicesContext.Provider>
        </QueryClientProvider>
    </I18nextProvider>
  );
}

void bootstrap();
