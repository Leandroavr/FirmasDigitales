import React, { useState, useEffect } from "react";
import {
  updatePlatformConfigApi,
  getSequencesApi,
  updateSequenceApi
} from "../constant/Utils";
import { usePlatformConfig } from "../context/PlatformConfigContext";
import Loader from "../primitives/Loader";

const TABS = [
  { id: "brand", label: "Identidad y Marca", icon: "fa-light fa-palette" },
  { id: "docTypes", label: "Tipos de Documentos", icon: "fa-light fa-file-lines" },
  { id: "projectCats", label: "Tipos y Categorías de Proyectos", icon: "fa-light fa-folder-tree" },
  { id: "sequences", label: "Prefijos y Consecutivos", icon: "fa-light fa-hashtag" },
  { id: "operations", label: "Operación y Correos", icon: "fa-light fa-bell" }
];

export default function PlatformAdminSettings() {
  const { platformConfig, refreshPlatformConfig, applyBrandTheme } = usePlatformConfig();
  const [activeTab, setActiveTab] = useState("brand");
  const [form, setForm] = useState(null);
  const [sequences, setSequences] = useState([]);
  const [loadingSeqs, setLoadingSeqs] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savingSeqKey, setSavingSeqKey] = useState(null);
  const [feedback, setFeedback] = useState(null);
  const [confirmModal, setConfirmModal] = useState(null); // { title, message, confirmLabel, onConfirm }
  const [selectedProjTypeIdx, setSelectedProjTypeIdx] = useState(0);

  useEffect(() => {
    setForm(JSON.parse(JSON.stringify(platformConfig)));
  }, [platformConfig]);

  const loadSequences = async () => {
    setLoadingSeqs(true);
    try {
      const list = await getSequencesApi();
      setSequences(Array.isArray(list) ? list : []);
    } catch (err) {
      console.error("Error cargando consecutivos:", err);
    } finally {
      setLoadingSeqs(false);
    }
  };

  useEffect(() => {
    if (activeTab === "sequences") {
      loadSequences();
    }
  }, [activeTab]);

  const showFeedback = (type, message) => {
    setFeedback({ type, message });
    if (type === "success") {
      setTimeout(() => {
        setFeedback((prev) => (prev?.message === message ? null : prev));
      }, 4500);
    }
  };

  const executeSaveConfig = async () => {
    if (!form) return;
    setSaving(true);
    try {
      await updatePlatformConfigApi({
        platformName: form.platformName,
        primaryColor: form.primaryColor,
        senderName: form.senderName,
        publicUrl: form.publicUrl,
        logoUrl: form.logoUrl || "",
        faviconUrl: form.faviconUrl || "",
        loginImageUrl: form.loginImageUrl || "",
        defaultExpirationDays: form.defaultExpirationDays,
        defaultReminderDays: form.defaultReminderDays,
        projectCodeConfig: form.projectCodeConfig,
        projectTypes: form.projectTypes,
        documentTypes: form.documentTypes,
        projectCategories: form.projectCategories,
        notifications: form.notifications
      });
      await refreshPlatformConfig();
      showFeedback("success", "Configuración guardada y aplicada correctamente.");
      if (activeTab === "sequences") {
        loadSequences();
      }
    } catch (err) {
      showFeedback(
        "error",
        err?.response?.data?.error || "Solo el Administrador General o Superadmin puede guardar cambios."
      );
    } finally {
      setSaving(false);
    }
  };

  const handleSaveConfig = (e) => {
    e?.preventDefault?.();
    if (!form) return;
    setConfirmModal({
      title: "Guardar configuración",
      message: "¿Confirmas aplicar estos cambios en toda la plataforma?",
      confirmLabel: "Confirmar y guardar",
      onConfirm: executeSaveConfig
    });
  };

  const executeUpdateSequence = async (seqItem, overrideLastNumber = null) => {
    const targetVal = overrideLastNumber !== null ? overrideLastNumber : seqItem.lastNumber;
    setSavingSeqKey(seqItem.seqKey);
    try {
      await updateSequenceApi({
        seqKey: seqItem.seqKey,
        lastNumber: targetVal
      });
      showFeedback("success", `Consecutivo "${seqItem.seqKey}" actualizado a ${targetVal}.`);
      loadSequences();
    } catch (err) {
      showFeedback("error", err?.response?.data?.error || "Error al actualizar consecutivo.");
    } finally {
      setSavingSeqKey(null);
    }
  };

  const handleUpdateSequence = (seqItem) => {
    setConfirmModal({
      title: "Ajustar consecutivo",
      message: `¿Confirmas fijar el último número de "${seqItem.seqKey}" en ${seqItem.lastNumber}?`,
      confirmLabel: "Confirmar ajuste",
      onConfirm: () => executeUpdateSequence(seqItem)
    });
  };

  const handleResetSequence = (seqItem) => {
    setConfirmModal({
      title: "Reiniciar secuencia",
      message: `¿Confirmas reiniciar a 0 el contador de "${seqItem.seqKey}"? El próximo código volverá a 1.`,
      confirmLabel: "Reiniciar a 0",
      onConfirm: () => executeUpdateSequence(seqItem, 0)
    });
  };

  const handleImageUpload = (field, file, maxDim = 512) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      showFeedback("error", "El archivo seleccionado debe ser una imagen (PNG, JPG, SVG, WEBP o ICO).");
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      showFeedback("error", "La imagen no puede superar los 2 MB.");
      return;
    }

    const reader = new FileReader();
    reader.onload = (ev) => {
      const dataUrl = ev.target?.result;
      if (typeof dataUrl !== "string") return;

      // Mantener SVG o ICO sin rasterizar
      if (file.type === "image/svg+xml" || file.type === "image/x-icon" || file.type === "image/vnd.microsoft.icon") {
        setForm((prev) => {
          const updated = { ...prev, [field]: dataUrl };
          if (field === "faviconUrl" || field === "logoUrl") applyBrandTheme(updated);
          return updated;
        });
        return;
      }

      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, w, h);
        const outputType = file.type === "image/jpeg" ? "image/jpeg" : "image/png";
        const optimized = canvas.toDataURL(outputType, 0.88);
        setForm((prev) => {
          const updated = { ...prev, [field]: optimized };
          if (field === "faviconUrl" || field === "logoUrl") applyBrandTheme(updated);
          return updated;
        });
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  };

  // Document Types helpers
  const updateDocType = (index, field, value) => {
    setForm((prev) => {
      const next = [...(prev.documentTypes || [])];
      next[index] = { ...next[index], [field]: value };
      return { ...prev, documentTypes: next };
    });
  };

  const addDocType = () => {
    setForm((prev) => ({
      ...prev,
      documentTypes: [
        ...(prev.documentTypes || []),
        {
          name: "Nuevo tipo de documento",
          prefix: "DOC",
          digits: 2,
          format: "{PREFIX}{NUM}",
          resetYearly: false,
          numberingEnabled: true,
          active: true
        }
      ]
    }));
  };

  const removeDocType = (index) => {
    const item = form?.documentTypes?.[index];
    setConfirmModal({
      title: "Quitar tipo de documento",
      message: `¿Confirmas quitar "${item?.name || "este tipo"}" del catálogo?`,
      confirmLabel: "Quitar",
      onConfirm: () =>
        setForm((prev) => ({
          ...prev,
          documentTypes: (prev.documentTypes || []).filter((_, i) => i !== index)
        }))
    });
  };

  // Project Types helpers
  const updateProjType = (index, field, value) => {
    setForm((prev) => {
      const next = [...(prev.projectTypes || [])];
      next[index] = { ...next[index], [field]: value };
      return { ...prev, projectTypes: next };
    });
  };

  const addProjType = () => {
    setForm((prev) => {
      const nextList = [
        ...(prev.projectTypes || []),
        {
          name: "Nuevo tipo de proyecto",
          prefix: "PRJ",
          digits: 2,
          format: "{PREFIX}{NUM}-{YEAR}",
          resetYearly: true,
          active: true,
          categories: [
            { name: "Documento Principal", prefix: "DP", isRequired: true, active: true },
            { name: "Anexo / Soporte", prefix: "ANX", isRequired: false, active: true }
          ]
        }
      ];
      setSelectedProjTypeIdx(nextList.length - 1);
      return { ...prev, projectTypes: nextList };
    });
  };

  const removeProjType = (index) => {
    const item = form?.projectTypes?.[index];
    setConfirmModal({
      title: "Quitar tipo de proyecto",
      message: `¿Confirmas quitar el tipo de proyecto "${item?.name || "este tipo"}" y sus categorías?`,
      confirmLabel: "Quitar",
      onConfirm: () => {
        setForm((prev) => ({
          ...prev,
          projectTypes: (prev.projectTypes || []).filter((_, i) => i !== index)
        }));
        setSelectedProjTypeIdx(0);
      }
    });
  };

  // Per-Project-Type Categories helpers
  const safeProjTypeIdx =
    form?.projectTypes?.length > 0
      ? Math.min(selectedProjTypeIdx, form.projectTypes.length - 1)
      : 0;
  const currentProjectType = form?.projectTypes?.[safeProjTypeIdx] || null;
  const currentTypeCategories = currentProjectType?.categories || [];

  const updateProjCat = (catIndex, field, value) => {
    setForm((prev) => {
      const pTypes = [...(prev.projectTypes || [])];
      const target = pTypes[safeProjTypeIdx];
      if (!target) return prev;
      const cats = [...(target.categories || [])];
      cats[catIndex] = { ...cats[catIndex], [field]: value };
      pTypes[safeProjTypeIdx] = { ...target, categories: cats };
      return { ...prev, projectTypes: pTypes };
    });
  };

  const addProjCat = () => {
    setForm((prev) => {
      const pTypes = [...(prev.projectTypes || [])];
      const target = pTypes[safeProjTypeIdx];
      if (!target) return prev;
      const cats = [
        ...(target.categories || []),
        { name: "Nueva categoría", prefix: "CAT", isRequired: false, active: true }
      ];
      pTypes[safeProjTypeIdx] = { ...target, categories: cats };
      return { ...prev, projectTypes: pTypes };
    });
  };

  const removeProjCat = (catIndex) => {
    const item = currentTypeCategories[catIndex];
    setConfirmModal({
      title: "Quitar categoría",
      message: `¿Confirmas quitar la categoría "${item?.name || "esta categoría"}" de "${currentProjectType?.name || "este tipo"}"?`,
      confirmLabel: "Quitar",
      onConfirm: () =>
        setForm((prev) => {
          const pTypes = [...(prev.projectTypes || [])];
          const target = pTypes[safeProjTypeIdx];
          if (!target) return prev;
          const cats = (target.categories || []).filter((_, i) => i !== catIndex);
          pTypes[safeProjTypeIdx] = { ...target, categories: cats };
          return { ...prev, projectTypes: pTypes };
        })
    });
  };

  if (!form) {
    return (
      <div className="flex justify-center py-16">
        <Loader />
      </div>
    );
  }

  return (
    <div className="p-4 md:p-6 max-w-7xl mx-auto space-y-5">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-base-content">
            Configuración General de la Plataforma
          </h1>
          <p className="text-sm text-base-content/60">
            Administra la identidad corporativa, tipos de documentos, categorías de proyectos, prefijos automáticos y notificaciones.
          </p>
        </div>
        <button
          type="button"
          disabled={saving}
          onClick={handleSaveConfig}
          className="op-btn op-btn-primary op-btn-sm md:op-btn-md text-white gap-2"
        >
          <i className="fa-light fa-floppy-disk"></i>
          {saving ? "Guardando..." : "Guardar Configuración"}
        </button>
      </div>

      {feedback && (
        <div
          className={`op-alert shadow-sm text-sm flex items-center justify-between py-2.5 px-4 rounded-xl border ${
            feedback.type === "error"
              ? "bg-red-50 border-red-200 text-red-800"
              : "bg-emerald-50 border-emerald-200 text-emerald-800"
          }`}
        >
          <div className="flex items-center gap-2">
            <i
              className={`fa-solid ${
                feedback.type === "error"
                  ? "fa-circle-exclamation text-red-600"
                  : "fa-circle-check text-emerald-600"
              }`}
            ></i>
            <span>{feedback.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="op-btn op-btn-xs op-btn-circle op-btn-ghost"
          >
            ✕
          </button>
        </div>
      )}

      {/* Pestañas */}
      <div className="flex flex-wrap gap-1.5 border-b border-base-300 pb-2">
        {TABS.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`op-btn op-btn-xs md:op-btn-sm gap-1.5 ${
                active
                  ? "op-btn-primary text-white"
                  : "bg-base-100 text-slate-700 border border-base-300 hover:bg-base-200"
              }`}
            >
              <i className={tab.icon}></i>
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Contenido de cada pestaña */}
      <div className="bg-base-100 rounded-xl border border-base-300 p-5 shadow-sm">
        {activeTab === "brand" && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Nombre de la Plataforma
              </label>
              <input
                type="text"
                className="op-input op-input-bordered op-input-sm w-full"
                value={form.platformName || ""}
                onChange={(e) => setForm({ ...form, platformName: e.target.value })}
              />
              <p className="text-xs text-slate-500 mt-1">
                Se muestra en correos, avisos y títulos del sistema.
              </p>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Nombre del Remitente en Correos
              </label>
              <input
                type="text"
                className="op-input op-input-bordered op-input-sm w-full"
                value={form.senderName || ""}
                onChange={(e) => setForm({ ...form, senderName: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Color Corporativo Principal (Hex)
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  className="h-8 w-12 rounded border border-base-300 cursor-pointer"
                  value={form.primaryColor || "#0b3c6d"}
                  onChange={(e) => {
                    const color = e.target.value;
                    setForm((prev) => {
                      const next = { ...prev, primaryColor: color };
                      applyBrandTheme(next);
                      return next;
                    });
                  }}
                />
                <input
                  type="text"
                  className="op-input op-input-bordered op-input-sm flex-1 font-mono"
                  value={form.primaryColor || "#0b3c6d"}
                  onChange={(e) => {
                    const color = e.target.value;
                    setForm((prev) => {
                      const next = { ...prev, primaryColor: color };
                      if (/^#[0-9a-fA-F]{6}$/.test(color.trim())) {
                        applyBrandTheme(next);
                      }
                      return next;
                    });
                  }}
                />
              </div>
              <p className="text-xs text-slate-500 mt-1">
                Se aplica en botones principales, pestañas activas y correos.
              </p>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                URL Pública de la Plataforma
              </label>
              <input
                type="text"
                className="op-input op-input-bordered op-input-sm w-full font-mono"
                value={form.publicUrl || ""}
                onChange={(e) => setForm({ ...form, publicUrl: e.target.value })}
                placeholder="https://firmas.miempresa.com"
              />
            </div>

            {/* Imágenes de Marca: Logo, Favicon y Foto de Login */}
            <div className="md:col-span-2 pt-3 border-t border-base-200">
              <h3 className="font-semibold text-sm text-slate-800 mb-3">
                Identidad Visual (Logos e Imagen de Inicio de Sesión)
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {/* Logo Header */}
                <div className="rounded-xl border border-base-300 p-3 bg-base-200/40 flex flex-col justify-between gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Logo Principal (Barra superior y Login)
                    </label>
                    <p className="text-[11px] text-slate-500 mb-2">
                      Se muestra en la esquina superior izquierda y en la cabecera del login.
                    </p>
                    <div className="h-20 rounded-lg bg-white border border-base-300 flex items-center justify-center p-2 overflow-hidden">
                      {form.logoUrl ? (
                        <img src={form.logoUrl} alt="Logo" className="max-h-full max-w-full object-contain" />
                      ) : (
                        <span className="text-xs text-slate-400">Logo predeterminado</span>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="op-btn op-btn-xs op-btn-primary text-white cursor-pointer">
                      <i className="fa-light fa-upload mr-1"></i> Subir Logo
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/svg+xml,image/webp"
                        className="hidden"
                        onChange={(e) => handleImageUpload("logoUrl", e.target.files?.[0], 420)}
                      />
                    </label>
                    {form.logoUrl && (
                      <button
                        type="button"
                        onClick={() => {
                          const next = { ...form, logoUrl: "" };
                          setForm(next);
                          applyBrandTheme(next);
                        }}
                        className="op-btn op-btn-xs op-btn-ghost text-red-600"
                      >
                        Restaurar
                      </button>
                    )}
                  </div>
                </div>

                {/* Favicon */}
                <div className="rounded-xl border border-base-300 p-3 bg-base-200/40 flex flex-col justify-between gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Icono de Pestaña / URL (Favicon)
                    </label>
                    <p className="text-[11px] text-slate-500 mb-2">
                      Icono pequeño en la pestaña del navegador. Si está vacío, usará el Logo Principal.
                    </p>
                    <div className="h-20 rounded-lg bg-white border border-base-300 flex items-center justify-center p-2 overflow-hidden">
                      {form.faviconUrl ? (
                        <img src={form.faviconUrl} alt="Favicon" className="h-10 w-10 object-contain" />
                      ) : (
                        <span className="text-xs text-slate-400">Predeterminado / Logo</span>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="op-btn op-btn-xs op-btn-primary text-white cursor-pointer">
                      <i className="fa-light fa-upload mr-1"></i> Subir Icono
                      <input
                        type="file"
                        accept="image/png,image/x-icon,image/svg+xml,image/webp"
                        className="hidden"
                        onChange={(e) => handleImageUpload("faviconUrl", e.target.files?.[0], 128)}
                      />
                    </label>
                    {form.faviconUrl && (
                      <button
                        type="button"
                        onClick={() => {
                          const next = { ...form, faviconUrl: "" };
                          setForm(next);
                          applyBrandTheme(next);
                        }}
                        className="op-btn op-btn-xs op-btn-ghost text-red-600"
                      >
                        Restaurar
                      </button>
                    )}
                  </div>
                </div>

                {/* Foto Login */}
                <div className="rounded-xl border border-base-300 p-3 bg-base-200/40 flex flex-col justify-between gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Imagen de Pantalla de Login
                    </label>
                    <p className="text-[11px] text-slate-500 mb-2">
                      Ilustración o fotografía mostrada junto al formulario de inicio de sesión.
                    </p>
                    <div className="h-20 rounded-lg bg-white border border-base-300 flex items-center justify-center p-1 overflow-hidden">
                      {form.loginImageUrl ? (
                        <img src={form.loginImageUrl} alt="Login" className="max-h-full max-w-full object-contain rounded" />
                      ) : (
                        <span className="text-xs text-slate-400">Imagen predeterminada</span>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="op-btn op-btn-xs op-btn-primary text-white cursor-pointer">
                      <i className="fa-light fa-upload mr-1"></i> Subir Foto
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="hidden"
                        onChange={(e) => handleImageUpload("loginImageUrl", e.target.files?.[0], 960)}
                      />
                    </label>
                    {form.loginImageUrl && (
                      <button
                        type="button"
                        onClick={() => setForm({ ...form, loginImageUrl: "" })}
                        className="op-btn op-btn-xs op-btn-ghost text-red-600"
                      >
                        Restaurar
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {activeTab === "docTypes" && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-bold text-base text-slate-800">
                  Catálogo de Tipos de Documentos y Prefijos
                </h2>
                <p className="text-xs text-slate-500">
                  Define los tipos visibles al solicitar firmas y el prefijo automático asignado a cada documento (ej. CRT01).
                </p>
              </div>
              <button
                type="button"
                onClick={addDocType}
                className="op-btn op-btn-sm op-btn-primary text-white gap-1"
              >
                <i className="fa-light fa-plus"></i> Agregar Tipo
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="op-table op-table-zebra w-full">
                <thead>
                  <tr className="bg-base-200/70 text-slate-700">
                    <th>Nombre del Tipo</th>
                    <th>Prefijo</th>
                    <th>Dígitos</th>
                    <th>Formato</th>
                    <th className="text-center">Numeración</th>
                    <th className="text-center">Reinicio Anual</th>
                    <th className="text-center">Activo</th>
                    <th className="text-right">Quitar</th>
                  </tr>
                </thead>
                <tbody>
                  {(form.documentTypes || []).map((dt, idx) => (
                    <tr key={idx}>
                      <td>
                        <input
                          type="text"
                          className="op-input op-input-bordered op-input-xs w-full min-w-[180px]"
                          value={dt.name}
                          onChange={(e) => updateDocType(idx, "name", e.target.value)}
                        />
                      </td>
                      <td>
                        <input
                          type="text"
                          className="op-input op-input-bordered op-input-xs w-20 font-mono uppercase"
                          value={dt.prefix}
                          maxLength={8}
                          onChange={(e) =>
                            updateDocType(
                              idx,
                              "prefix",
                              e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "")
                            )
                          }
                        />
                      </td>
                      <td>
                        <input
                          type="number"
                          min={1}
                          max={6}
                          disabled={dt.numberingEnabled === false}
                          className="op-input op-input-bordered op-input-xs w-16 disabled:opacity-40"
                          value={dt.digits ?? 2}
                          onChange={(e) =>
                            updateDocType(idx, "digits", parseInt(e.target.value, 10) || 2)
                          }
                        />
                      </td>
                      <td>
                        <select
                          className="op-select op-select-bordered op-select-xs"
                          value={dt.format || "{PREFIX}{NUM}"}
                          onChange={(e) => updateDocType(idx, "format", e.target.value)}
                        >
                          <option value="{PREFIX}{NUM}">{`PRE## (ej. CRT01)`}</option>
                          <option value="{PREFIX}-{NUM}">{`PRE-## (ej. CRT-01)`}</option>
                          <option value="{PREFIX}{NUM}-{YEAR}">{`PRE##-yy (ej. CRT01-26)`}</option>
                          <option value="{PREFIX}-{YEAR}-{NUM}">{`PRE-yy-## (ej. CRT-26-01)`}</option>
                        </select>
                      </td>
                      <td className="text-center">
                        <input
                          type="checkbox"
                          title="Activar o pausar secuencia numérica para este tipo"
                          className="op-checkbox op-checkbox-xs op-checkbox-primary"
                          checked={dt.numberingEnabled !== false}
                          onChange={(e) => updateDocType(idx, "numberingEnabled", e.target.checked)}
                        />
                      </td>
                      <td className="text-center">
                        <input
                          type="checkbox"
                          disabled={dt.numberingEnabled === false}
                          className="op-checkbox op-checkbox-xs op-checkbox-primary disabled:opacity-40"
                          checked={Boolean(dt.resetYearly)}
                          onChange={(e) => updateDocType(idx, "resetYearly", e.target.checked)}
                        />
                      </td>
                      <td className="text-center">
                        <input
                          type="checkbox"
                          className="op-checkbox op-checkbox-xs op-checkbox-primary"
                          checked={dt.active !== false}
                          onChange={(e) => updateDocType(idx, "active", e.target.checked)}
                        />
                      </td>
                      <td className="text-right">
                        <button
                          type="button"
                          onClick={() => removeDocType(idx)}
                          className="op-btn op-btn-xs op-btn-ghost text-red-600 hover:bg-red-50"
                          title="Eliminar tipo"
                        >
                          <i className="fa-light fa-trash"></i>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {activeTab === "projectCats" && (
          <div className="space-y-8">
            {/* Tipos de Proyectos (con numeración obligatoria) */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="font-bold text-base text-slate-800">
                    Tipos de Proyectos y Prefijos (Numeración Obligatoria)
                  </h2>
                  <p className="text-xs text-slate-500">
                    Define los tipos de expedientes que se pueden crear y su formato de código automático (ej. CTR02-26).
                  </p>
                </div>
                <button
                  type="button"
                  onClick={addProjType}
                  className="op-btn op-btn-sm op-btn-primary text-white gap-1"
                >
                  <i className="fa-light fa-plus"></i> Agregar Tipo
                </button>
              </div>

              <div className="overflow-x-auto">
                <table className="op-table op-table-zebra w-full">
                  <thead>
                    <tr className="bg-base-200/70 text-slate-700">
                      <th>Nombre del Tipo de Proyecto</th>
                      <th>Prefijo</th>
                      <th>Dígitos</th>
                      <th>Formato</th>
                      <th className="text-center">Reinicio Anual</th>
                      <th className="text-center">Activo</th>
                      <th className="text-center">Categorías</th>
                      <th className="text-right">Quitar</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(form.projectTypes || []).map((pt, idx) => {
                      const isSelected = idx === safeProjTypeIdx;
                      return (
                      <tr key={idx} className={isSelected ? "bg-blue-50/70" : ""}>
                        <td>
                          <input
                            type="text"
                            className="op-input op-input-bordered op-input-xs w-full min-w-[180px]"
                            value={pt.name}
                            onChange={(e) => updateProjType(idx, "name", e.target.value)}
                          />
                        </td>
                        <td>
                          <input
                            type="text"
                            className="op-input op-input-bordered op-input-xs w-20 font-mono uppercase"
                            value={pt.prefix}
                            maxLength={8}
                            onChange={(e) =>
                              updateProjType(
                                idx,
                                "prefix",
                                e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "")
                              )
                            }
                          />
                        </td>
                        <td>
                          <input
                            type="number"
                            min={1}
                            max={6}
                            className="op-input op-input-bordered op-input-xs w-16"
                            value={pt.digits ?? 2}
                            onChange={(e) =>
                              updateProjType(idx, "digits", parseInt(e.target.value, 10) || 2)
                            }
                          />
                        </td>
                        <td>
                          <select
                            className="op-select op-select-bordered op-select-xs"
                            value={pt.format || "{PREFIX}{NUM}-{YEAR}"}
                            onChange={(e) => updateProjType(idx, "format", e.target.value)}
                          >
                            <option value="{PREFIX}{NUM}-{YEAR}">{`PRE##-yy (ej. CTR02-26)`}</option>
                            <option value="{PREFIX}-{YEAR}-{NUM}">{`PRE-yy-## (ej. CTR-26-02)`}</option>
                            <option value="{PREFIX}{NUM}">{`PRE## (ej. CTR02)`}</option>
                            <option value="{PREFIX}-{NUM}">{`PRE-## (ej. CTR-02)`}</option>
                          </select>
                        </td>
                        <td className="text-center">
                          <input
                            type="checkbox"
                            className="op-checkbox op-checkbox-xs op-checkbox-primary"
                            checked={pt.resetYearly !== false}
                            onChange={(e) => updateProjType(idx, "resetYearly", e.target.checked)}
                          />
                        </td>
                        <td className="text-center">
                          <input
                            type="checkbox"
                            className="op-checkbox op-checkbox-xs op-checkbox-primary"
                            checked={pt.active !== false}
                            onChange={(e) => updateProjType(idx, "active", e.target.checked)}
                          />
                        </td>
                        <td className="text-center">
                          <button
                            type="button"
                            onClick={() => setSelectedProjTypeIdx(idx)}
                            className={`op-btn op-btn-xs ${
                              isSelected
                                ? "op-btn-primary text-white"
                                : "bg-white text-slate-700 border border-slate-300 hover:bg-slate-100"
                            }`}
                          >
                            Configurar ({(pt.categories || []).length})
                          </button>
                        </td>
                        <td className="text-right">
                          <button
                            type="button"
                            onClick={() => removeProjType(idx)}
                            className="op-btn op-btn-xs op-btn-ghost text-red-600 hover:bg-red-50"
                            title="Eliminar tipo de proyecto"
                          >
                            <i className="fa-light fa-trash"></i>
                          </button>
                        </td>
                      </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Categorías Propias del Tipo de Proyecto Seleccionado */}
            <div className="space-y-3 pt-4 border-t border-base-200">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="font-bold text-base text-slate-800">
                    Categorías propias de: <span className="text-primary">{currentProjectType?.name || "—"}</span>
                  </h2>
                  <p className="text-xs text-slate-500">
                    Cada tipo de proyecto tiene sus propias categorías (ej. {currentProjectType?.prefix || "CTR"}02-26-MC). Las marcadas como <strong>Obligatoria</strong> se muestran en el checklist y deben estar firmadas para completar el proyecto y habilitar el .zip.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={!currentProjectType}
                  onClick={addProjCat}
                  className="op-btn op-btn-sm op-btn-primary text-white gap-1 shrink-0"
                >
                  <i className="fa-light fa-plus"></i> Agregar Categoría
                </button>
              </div>

              {(form.projectTypes || []).length > 1 && (
                <div className="flex flex-wrap gap-1.5">
                  {(form.projectTypes || []).map((pt, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setSelectedProjTypeIdx(idx)}
                      className={`px-3 py-1 rounded-full text-xs font-medium border transition-colors ${
                        idx === safeProjTypeIdx
                          ? "bg-primary text-white border-primary"
                          : "bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200"
                      }`}
                    >
                      {pt.name} ({pt.prefix}) · {(pt.categories || []).length} cat.
                    </button>
                  ))}
                </div>
              )}

              <div className="overflow-x-auto">
                <table className="op-table op-table-zebra w-full">
                  <thead>
                    <tr className="bg-base-200/70 text-slate-700">
                      <th>Nombre de la Categoría</th>
                      <th>Prefijo</th>
                      <th className="text-center">Obligatoria para Completar</th>
                      <th className="text-center">Activa</th>
                      <th className="text-right">Quitar</th>
                    </tr>
                  </thead>
                  <tbody>
                    {currentTypeCategories.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="text-center py-6 text-xs text-slate-500">
                          Este tipo de proyecto aún no tiene categorías. Pulsa &quot;+ Agregar Categoría&quot;.
                        </td>
                      </tr>
                    ) : (
                      currentTypeCategories.map((cat, idx) => (
                        <tr key={idx}>
                          <td>
                            <input
                              type="text"
                              className="op-input op-input-bordered op-input-xs w-full max-w-sm"
                              value={cat.name}
                              onChange={(e) => updateProjCat(idx, "name", e.target.value)}
                            />
                          </td>
                          <td>
                            <input
                              type="text"
                              className="op-input op-input-bordered op-input-xs w-20 font-mono uppercase"
                              value={cat.prefix || ""}
                              maxLength={8}
                              placeholder="CP"
                              onChange={(e) =>
                                updateProjCat(
                                  idx,
                                  "prefix",
                                  e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "")
                                )
                              }
                            />
                          </td>
                          <td className="text-center">
                            <input
                              type="checkbox"
                              title="Obligatoria en el checklist para habilitar ZIP y completar proyecto"
                              className="op-checkbox op-checkbox-xs op-checkbox-primary"
                              checked={Boolean(cat.isRequired ?? cat.isChecklistRequired)}
                              onChange={(e) =>
                                updateProjCat(idx, "isRequired", e.target.checked)
                              }
                            />
                          </td>
                          <td className="text-center">
                            <input
                              type="checkbox"
                              className="op-checkbox op-checkbox-xs op-checkbox-primary"
                              checked={cat.active !== false}
                              onChange={(e) => updateProjCat(idx, "active", e.target.checked)}
                            />
                          </td>
                          <td className="text-right">
                            <button
                              type="button"
                              onClick={() => removeProjCat(idx)}
                              className="op-btn op-btn-xs op-btn-ghost text-red-600 hover:bg-red-50"
                              title="Eliminar categoría"
                            >
                              <i className="fa-light fa-trash"></i>
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {activeTab === "sequences" && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-bold text-base text-slate-800">
                  Contadores Actuales en Base de Datos
                </h3>
                <p className="text-xs text-slate-500">
                  Administra los consecutivos de proyectos y tipos de documentos. Si desactivas la numeración de un tipo, su contador queda en pausa y continúa por donde estaba al reactivarla.
                </p>
              </div>
              <button
                type="button"
                onClick={loadSequences}
                className="op-btn op-btn-xs op-btn-ghost text-slate-600 gap-1"
              >
                <i className="fa-light fa-rotate"></i> Actualizar
              </button>
            </div>
            {loadingSeqs ? (
              <p className="text-xs text-slate-500 py-4">Cargando consecutivos...</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="op-table op-table-zebra w-full">
                  <thead>
                    <tr className="bg-base-200/70 text-slate-700">
                      <th>Concepto</th>
                      <th>Clave Interna</th>
                      <th>Estado</th>
                      <th>Próximo Código</th>
                      <th>Último Nº Usado</th>
                      <th className="text-right">Acciones</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sequences.map((seq, idx) => (
                      <tr key={seq.seqKey + idx}>
                        <td className="font-medium text-sm">{seq.label}</td>
                        <td className="font-mono text-xs text-slate-500">{seq.seqKey}</td>
                        <td>
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium ${
                              seq.numberingEnabled !== false
                                ? "bg-emerald-100 text-emerald-800"
                                : "bg-slate-100 text-slate-600"
                            }`}
                          >
                            {seq.numberingEnabled !== false ? "Activa" : "Pausada"}
                          </span>
                        </td>
                        <td>
                          <span className="inline-flex items-center px-2 py-0.5 rounded font-mono text-xs font-semibold bg-blue-50 text-blue-800 border border-blue-200">
                            {seq.nextPreview}
                          </span>
                        </td>
                        <td>
                          <input
                            type="number"
                            min={0}
                            className="op-input op-input-bordered op-input-xs w-24 font-mono"
                            value={seq.lastNumber}
                            onChange={(e) => {
                              const val = parseInt(e.target.value, 10) || 0;
                              setSequences((prev) =>
                                prev.map((item, i) =>
                                  i === idx ? { ...item, lastNumber: val } : item
                                )
                              );
                            }}
                          />
                        </td>
                        <td className="text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              disabled={savingSeqKey === seq.seqKey}
                              onClick={() => handleUpdateSequence(seq)}
                              className="op-btn op-btn-xs op-btn-outline text-slate-700 border-slate-300"
                            >
                              {savingSeqKey === seq.seqKey ? "..." : "Fijar Nº"}
                            </button>
                            <button
                              type="button"
                              disabled={savingSeqKey === seq.seqKey}
                              onClick={() => handleResetSequence(seq)}
                              className="op-btn op-btn-xs bg-red-50 text-red-700 border border-red-200 hover:bg-red-600 hover:text-white"
                              title="Reiniciar secuencia a 0"
                            >
                              Reiniciar
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {activeTab === "operations" && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Días de Expiración por Defecto
                </label>
                <input
                  type="number"
                  min={1}
                  max={365}
                  className="op-input op-input-bordered op-input-sm w-full"
                  value={form.defaultExpirationDays ?? 15}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      defaultExpirationDays: parseInt(e.target.value, 10) || 15
                    })
                  }
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Frecuencia de Recordatorio por Defecto (días)
                </label>
                <input
                  type="number"
                  min={1}
                  max={90}
                  className="op-input op-input-bordered op-input-sm w-full"
                  value={form.defaultReminderDays ?? 5}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      defaultReminderDays: parseInt(e.target.value, 10) || 5
                    })
                  }
                />
              </div>
            </div>

            <div className="border-t border-base-200 pt-4 space-y-2.5">
              <h3 className="font-bold text-sm text-slate-800">
                Notificaciones Automáticas del Módulo de Proyectos
              </h3>
              {[
                {
                  key: "projectMemberAdded",
                  label: "Notificar por correo cuando se agrega a un colaborador a un proyecto"
                },
                {
                  key: "projectDocumentAdded",
                  label: "Notificar al propietario del proyecto cuando un colaborador sube/vincula un documento"
                },
                {
                  key: "projectDocumentStatusChanged",
                  label: "Notificar al propietario del proyecto cuando un documento es firmado completo o rechazado"
                },
                {
                  key: "project100PercentCompleted",
                  label: "Notificar al equipo cuando el expediente alcanza el 100% de documentos firmados"
                }
              ].map((item) => (
                <label
                  key={item.key}
                  className="flex items-center gap-2.5 cursor-pointer p-2 rounded-lg hover:bg-base-200/50 text-sm text-slate-700"
                >
                  <input
                    type="checkbox"
                    className="op-checkbox op-checkbox-xs op-checkbox-primary"
                    checked={form.notifications?.[item.key] !== false}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        notifications: {
                          ...(form.notifications || {}),
                          [item.key]: e.target.checked
                        }
                      })
                    }
                  />
                  <span>{item.label}</span>
                </label>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Modal de Doble Confirmación para Cambios */}
      {confirmModal && (
        <div className="op-modal op-modal-open">
          <div className="op-modal-box max-w-sm">
            <h3 className="font-bold text-base text-slate-800">{confirmModal.title}</h3>
            <p className="py-3 text-sm text-slate-600">{confirmModal.message}</p>
            <div className="op-modal-action mt-2">
              <button
                type="button"
                onClick={() => setConfirmModal(null)}
                className="op-btn op-btn-sm op-btn-ghost text-slate-700"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={async () => {
                  const fn = confirmModal.onConfirm;
                  setConfirmModal(null);
                  if (fn) await fn();
                }}
                className="op-btn op-btn-sm op-btn-primary text-white"
              >
                {confirmModal.confirmLabel || "Confirmar"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
