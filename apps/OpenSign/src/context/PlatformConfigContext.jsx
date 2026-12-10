import React, { createContext, useContext, useState, useEffect, useCallback } from "react";
import { getPlatformConfigApi } from "../constant/Utils";

export const DEFAULT_CLIENT_PLATFORM_CONFIG = {
  platformName: "Firma Digital Brascuba",
  primaryColor: "#0b3c6d",
  senderName: "Firma Digital Brascuba",
  publicUrl: typeof window !== "undefined" ? window.location.origin : "http://localhost:3000",
  defaultExpirationDays: 15,
  defaultReminderDays: 5,
  projectCodeConfig: {
    enabled: true,
    prefix: "PRJ",
    digits: 3,
    format: "{PREFIX}-{YEAR}-{NUM}",
    resetYearly: true
  },
  documentTypes: [
    { name: "Contrato internacional", prefix: "CRT", digits: 2, format: "{PREFIX}{NUM}", resetYearly: false, active: true },
    { name: "Contrato de prestación de servicios", prefix: "CPS", digits: 2, format: "{PREFIX}{NUM}", resetYearly: false, active: true },
    { name: "Acuerdo de confidencialidad (NDA)", prefix: "NDA", digits: 2, format: "{PREFIX}{NUM}", resetYearly: false, active: true },
    { name: "Poder notarial / Carta poder", prefix: "POD", digits: 2, format: "{PREFIX}{NUM}", resetYearly: false, active: true },
    { name: "Acta de entrega y recepción", prefix: "ACT", digits: 2, format: "{PREFIX}{NUM}", resetYearly: false, active: true },
    { name: "Memorando / Resolución", prefix: "RES", digits: 2, format: "{PREFIX}{NUM}", resetYearly: false, active: true },
    { name: "Otro", prefix: "DOC", digits: 2, format: "{PREFIX}{NUM}", resetYearly: false, active: true }
  ],
  projectCategories: [
    { name: "Contrato Principal", isChecklistRequired: true, active: true },
    { name: "Anexo / Suplemento", isChecklistRequired: true, active: true },
    { name: "Dictamen Jurídico", isChecklistRequired: true, active: true },
    { name: "Aval Financiero", isChecklistRequired: true, active: true },
    { name: "Ficha de Cliente / Proveedor", isChecklistRequired: true, active: true },
    { name: "Otro Soporte", isChecklistRequired: false, active: true }
  ],
  notifications: {
    projectMemberAdded: true,
    projectDocumentAdded: true,
    projectDocumentStatusChanged: true,
    project100PercentCompleted: true
  }
};

const PlatformConfigContext = createContext({
  platformConfig: DEFAULT_CLIENT_PLATFORM_CONFIG,
  loadingConfig: false,
  refreshPlatformConfig: async () => {}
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

  return (
    <PlatformConfigContext.Provider
      value={{ platformConfig, loadingConfig, refreshPlatformConfig }}
    >
      {children}
    </PlatformConfigContext.Provider>
  );
}

export function usePlatformConfig() {
  return useContext(PlatformConfigContext);
}
