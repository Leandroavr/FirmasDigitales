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
  { id: "projectCats", label: "Categorías de Proyectos", icon: "fa-light fa-folder-tree" },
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

  const handleSaveConfig = async (e) => {
    e?.preventDefault?.();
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

  const handleUpdateSequence = async (seqItem) => {
    setSavingSeqKey(seqItem.seqKey);
    try {
      await updateSequenceApi({
        seqKey: seqItem.seqKey,
        lastNumber: seqItem.lastNumber
      });
      showFeedback("success", `Consecutivo "${seqItem.seqKey}" actualizado a ${seqItem.lastNumber}.`);
      loadSequences();
    } catch (err) {
      showFeedback("error", err?.response?.data?.error || "Error al actualizar consecutivo.");
    } finally {
      setSavingSeqKey(null);
    }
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
          active: true
        }
      ]
    }));
  };

  const removeDocType = (index) => {
    setForm((prev) => ({
      ...prev,
      documentTypes: (prev.documentTypes || []).filter((_, i) => i !== index)
    }));
  };

  // Project Categories helpers
  const updateProjCat = (index, field, value) => {
    setForm((prev) => {
      const next = [...(prev.projectCategories || [])];
      next[index] = { ...next[index], [field]: value };
      return { ...prev, projectCategories: next };
    });
  };

  const addProjCat = () => {
    setForm((prev) => ({
      ...prev,
      projectCategories: [
        ...(prev.projectCategories || []),
        { name: "Nueva categoría", isChecklistRequired: false, active: true }
      ]
    }));
  };

  const removeProjCat = (index) => {
    setForm((prev) => ({
      ...prev,
      projectCategories: (prev.projectCategories || []).filter((_, i) => i !== index)
    }));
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
                    <th>Reinicio Anual</th>
                    <th>Activo</th>
                    <th className="text-right">Quitar</th>
                  </tr>
                </thead>
                <tbody>
                  {(form.documentTypes || []).map((dt, idx) => (
                    <tr key={idx}>
                      <td>
                        <input
                          type="text"
                          className="op-input op-input-bordered op-input-xs w-full min-w-[200px]"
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
                          className="op-input op-input-bordered op-input-xs w-16"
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
                          <option value="{PREFIX}{NUM}">{`{PREFIX}{NUM} (ej. CRT01)`}</option>
                          <option value="{PREFIX}-{NUM}">{`{PREFIX}-{NUM} (ej. CRT-01)`}</option>
                          <option value="{PREFIX}-{YEAR}-{NUM}">{`{PREFIX}-{YEAR}-{NUM} (ej. CRT-2026-01)`}</option>
                        </select>
                      </td>
                      <td className="text-center">
                        <input
                          type="checkbox"
                          className="op-checkbox op-checkbox-xs op-checkbox-primary"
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
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-bold text-base text-slate-800">
                  Categorías de Documentos en Proyectos
                </h2>
                <p className="text-xs text-slate-500">
                  Controla las categorías disponibles al subir documentos a un expediente y cuáles forman parte del checklist visual.
                </p>
              </div>
              <button
                type="button"
                onClick={addProjCat}
                className="op-btn op-btn-sm op-btn-primary text-white gap-1"
              >
                <i className="fa-light fa-plus"></i> Agregar Categoría
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="op-table op-table-zebra w-full">
                <thead>
                  <tr className="bg-base-200/70 text-slate-700">
                    <th>Nombre de la Categoría</th>
                    <th className="text-center">Incluir en Checklist de Cobertura</th>
                    <th className="text-center">Activa</th>
                    <th className="text-right">Quitar</th>
                  </tr>
                </thead>
                <tbody>
                  {(form.projectCategories || []).map((cat, idx) => (
                    <tr key={idx}>
                      <td>
                        <input
                          type="text"
                          className="op-input op-input-bordered op-input-xs w-full max-w-sm"
                          value={cat.name}
                          onChange={(e) => updateProjCat(idx, "name", e.target.value)}
                        />
                      </td>
                      <td className="text-center">
                        <input
                          type="checkbox"
                          className="op-checkbox op-checkbox-xs op-checkbox-primary"
                          checked={Boolean(cat.isChecklistRequired)}
                          onChange={(e) =>
                            updateProjCat(idx, "isChecklistRequired", e.target.checked)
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
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {activeTab === "sequences" && (
          <div className="space-y-5">
            {/* Configuración de Prefijo automático para Proyectos */}
            <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-bold text-sm text-slate-800">
                    Autogeneración de Código en Proyectos
                  </h3>
                  <p className="text-xs text-slate-500">
                    Si al crear un proyecto se deja vacío el Nº de Contrato, se asignará automáticamente el siguiente consecutivo.
                  </p>
                </div>
                <label className="flex items-center gap-2 cursor-pointer text-xs font-medium">
                  <input
                    type="checkbox"
                    className="op-checkbox op-checkbox-xs op-checkbox-primary"
                    checked={form.projectCodeConfig?.enabled !== false}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        projectCodeConfig: { ...form.projectCodeConfig, enabled: e.target.checked }
                      })
                    }
                  />
                  <span>Habilitado</span>
                </label>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Prefijo</label>
                  <input
                    type="text"
                    className="op-input op-input-bordered op-input-xs w-full font-mono uppercase"
                    value={form.projectCodeConfig?.prefix || "PRJ"}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        projectCodeConfig: {
                          ...form.projectCodeConfig,
                          prefix: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "")
                        }
                      })
                    }
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Dígitos</label>
                  <input
                    type="number"
                    min={1}
                    max={6}
                    className="op-input op-input-bordered op-input-xs w-full"
                    value={form.projectCodeConfig?.digits ?? 3}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        projectCodeConfig: {
                          ...form.projectCodeConfig,
                          digits: parseInt(e.target.value, 10) || 3
                        }
                      })
                    }
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Formato</label>
                  <select
                    className="op-select op-select-bordered op-select-xs w-full"
                    value={form.projectCodeConfig?.format || "{PREFIX}-{YEAR}-{NUM}"}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        projectCodeConfig: { ...form.projectCodeConfig, format: e.target.value }
                      })
                    }
                  >
                    <option value="{PREFIX}-{YEAR}-{NUM}">{`{PREFIX}-{YEAR}-{NUM}`}</option>
                    <option value="{PREFIX}{NUM}">{`{PREFIX}{NUM}`}</option>
                    <option value="{PREFIX}-{NUM}">{`{PREFIX}-{NUM}`}</option>
                  </select>
                </div>
                <div className="flex items-end pb-1">
                  <label className="flex items-center gap-2 cursor-pointer text-xs">
                    <input
                      type="checkbox"
                      className="op-checkbox op-checkbox-xs op-checkbox-primary"
                      checked={Boolean(form.projectCodeConfig?.resetYearly)}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          projectCodeConfig: {
                            ...form.projectCodeConfig,
                            resetYearly: e.target.checked
                          }
                        })
                      }
                    />
                    <span>Reiniciar cada año</span>
                  </label>
                </div>
              </div>
            </div>

            {/* Tabla de contadores actuales en BD */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <h3 className="font-bold text-sm text-slate-800">
                  Contadores Actuales en Base de Datos
                </h3>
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
                        <th>Próximo Código</th>
                        <th>Último Nº Usado</th>
                        <th className="text-right">Ajustar</th>
                      </tr>
                    </thead>
                    <tbody>
                      {sequences.map((seq, idx) => (
                        <tr key={seq.seqKey + idx}>
                          <td className="font-medium text-sm">{seq.label}</td>
                          <td className="font-mono text-xs text-slate-500">{seq.seqKey}</td>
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
                            <button
                              type="button"
                              disabled={savingSeqKey === seq.seqKey}
                              onClick={() => handleUpdateSequence(seq)}
                              className="op-btn op-btn-xs op-btn-outline text-slate-700 border-slate-300"
                            >
                              {savingSeqKey === seq.seqKey ? "..." : "Fijar Nº"}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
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
    </div>
  );
}
