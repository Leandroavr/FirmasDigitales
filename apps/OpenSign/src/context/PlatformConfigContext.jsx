import React, { createContext, useContext, useState, useEffect, useCallback } from "react";
import { getPlatformConfigApi } from "../constant/Utils";

export const DEFAULT_CLIENT_PLATFORM_CONFIG = {
  platformName: "Firma Digital Brascuba",
  primaryColor: "#0b3c6d",
  senderName: "Firma Digital Brascuba",
  publicUrl: typeof window !== "undefined" ? window.location.origin : "http://localhost:3000",
  logoUrl: "",
  faviconUrl: "",
  loginImageUrl: "",
  defaultExpirationDays: 15,
  defaultReminderDays: 5,
  projectCodeConfig: {
    enabled: true,
    prefix: "PRJ",
    digits: 3,
    format: "{PREFIX}{NUM}-{YEAR}",
    resetYearly: true
  },
  projectTypes: [
    { name: "Contrato", prefix: "CTR", digits: 2, format: "{PREFIX}{NUM}-{YEAR}", resetYearly: true, active: true },
    { name: "Proyecto General", prefix: "PRJ", digits: 3, format: "{PREFIX}{NUM}-{YEAR}", resetYearly: true, active: true }
  ],
  documentTypes: [
    { name: "Contrato internacional", prefix: "CRT", digits: 2, format: "{PREFIX}{NUM}", resetYearly: false, numberingEnabled: true, active: true },
    { name: "Contrato de prestación de servicios", prefix: "CPS", digits: 2, format: "{PREFIX}{NUM}", resetYearly: false, numberingEnabled: true, active: true },
    { name: "Acuerdo de confidencialidad (NDA)", prefix: "NDA", digits: 2, format: "{PREFIX}{NUM}", resetYearly: false, numberingEnabled: true, active: true },
    { name: "Poder notarial / Carta poder", prefix: "POD", digits: 2, format: "{PREFIX}{NUM}", resetYearly: false, numberingEnabled: true, active: true },
    { name: "Acta de entrega y recepción", prefix: "ACT", digits: 2, format: "{PREFIX}{NUM}", resetYearly: false, numberingEnabled: true, active: true },
    { name: "Memorando / Resolución", prefix: "RES", digits: 2, format: "{PREFIX}{NUM}", resetYearly: false, numberingEnabled: true, active: true },
    { name: "Otro", prefix: "DOC", digits: 2, format: "{PREFIX}{NUM}", resetYearly: false, numberingEnabled: true, active: true }
  ],
  projectCategories: [
    { name: "Contrato Principal", prefix: "CP", isChecklistRequired: true, active: true },
    { name: "Anexo / Suplemento", prefix: "ANX", isChecklistRequired: true, active: true },
    { name: "Dictamen Jurídico", prefix: "DJ", isChecklistRequired: true, active: true },
    { name: "Aval Financiero", prefix: "AF", isChecklistRequired: true, active: true },
    { name: "Ficha de Cliente / Proveedor", prefix: "FCP", isChecklistRequired: true, active: true },
    { name: "Otro Soporte", prefix: "OTR", isChecklistRequired: false, active: true }
  ],
  notifications: {
    projectMemberAdded: true,
    projectDocumentAdded: true,
    projectDocumentStatusChanged: true,
    project100PercentCompleted: true
  }
};

function hexToOklch(hex) {
  if (!hex || typeof hex !== "string") return null;
  let clean = hex.trim().replace(/^#/, "");
  if (clean.length === 3) {
    clean = clean
      .split("")
      .map((ch) => ch + ch)
      .join("");
  }
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return null;

  const toLinear = (v) => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
  const r = toLinear(parseInt(clean.slice(0, 2), 16) / 255);
  const g = toLinear(parseInt(clean.slice(2, 4), 16) / 255);
  const b = toLinear(parseInt(clean.slice(4, 6), 16) / 255);

  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);

  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const bOk = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;

  const C = Math.sqrt(a * a + bOk * bOk);
  const H = C < 0.0001 ? 0 : ((Math.atan2(bOk, a) * 180) / Math.PI + 360) % 360;

  return {
    css: `${(L * 100).toFixed(2)}% ${C.toFixed(4)} ${H.toFixed(2)}`,
    isLight: L >= 0.7
  };
}

export function applyBrandTheme(cfg) {
  if (typeof document === "undefined" || !cfg) return;
  const root = document.documentElement;
  const oklch = hexToOklch(cfg.primaryColor);
  if (oklch) {
    root.style.setProperty("--p", oklch.css);
    root.style.setProperty("--pc", oklch.isLight ? "18% 0.02 250" : "100% 0 0");
    root.style.setProperty("--brand-primary", cfg.primaryColor);
  }

  const iconHref = cfg.faviconUrl || cfg.logoUrl || "/favicon.png";
  const existingIcons = document.querySelectorAll("link[rel*='icon']");
  if (existingIcons.length > 0) {
    existingIcons.forEach((link) => {
      link.href = iconHref;
    });
  } else {
    const link = document.createElement("link");
    link.rel = "icon";
    link.href = iconHref;
    document.head.appendChild(link);
  }
}

const PlatformConfigContext = createContext({
  platformConfig: DEFAULT_CLIENT_PLATFORM_CONFIG,
  loadingConfig: false,
  refreshPlatformConfig: async () => {},
  applyBrandTheme: () => {}
});

export function PlatformConfigProvider({ children }) {
  const [platformConfig, setPlatformConfig] = useState(DEFAULT_CLIENT_PLATFORM_CONFIG);
  const [loadingConfig, setLoadingConfig] = useState(false);

  const refreshPlatformConfig = useCallback(async () => {
    const baseUrl = localStorage.getItem("baseUrl");
    const parseAppId = localStorage.getItem("parseAppId");
    if (!baseUrl || !parseAppId) return;

    setLoadingConfig(true);
    try {
      const res = await getPlatformConfigApi();
      if (res && typeof res === "object") {
        setPlatformConfig({
          ...DEFAULT_CLIENT_PLATFORM_CONFIG,
          ...res,
          projectCodeConfig: {
            ...DEFAULT_CLIENT_PLATFORM_CONFIG.projectCodeConfig,
            ...(res.projectCodeConfig || {})
          },
          notifications: {
            ...DEFAULT_CLIENT_PLATFORM_CONFIG.notifications,
            ...(res.notifications || {})
          },
          documentTypes:
            Array.isArray(res.documentTypes) && res.documentTypes.length > 0
              ? res.documentTypes
              : DEFAULT_CLIENT_PLATFORM_CONFIG.documentTypes,
          projectTypes:
            Array.isArray(res.projectTypes) && res.projectTypes.length > 0
              ? res.projectTypes
              : DEFAULT_CLIENT_PLATFORM_CONFIG.projectTypes,
          projectCategories:
            Array.isArray(res.projectCategories) && res.projectCategories.length > 0
              ? res.projectCategories
              : DEFAULT_CLIENT_PLATFORM_CONFIG.projectCategories
        });
      }
    } catch (err) {
      // Fallback silencioso a defaults
    } finally {
      setLoadingConfig(false);
    }
  }, []);

  useEffect(() => {
    refreshPlatformConfig();
  }, [refreshPlatformConfig]);

  useEffect(() => {
    applyBrandTheme(platformConfig);
  }, [platformConfig]);

  return (
    <PlatformConfigContext.Provider
      value={{ platformConfig, loadingConfig, refreshPlatformConfig, applyBrandTheme }}
    >
      {children}
    </PlatformConfigContext.Provider>
  );
}

export function usePlatformConfig() {
  return useContext(PlatformConfigContext);
}
