import React, { useState, useEffect } from "react";
import { useParams, useNavigate } from "react-router";
import Parse from "parse";
import axios from "axios";
import JSZip from "jszip";
import { saveAs } from "file-saver";
import {
  getProjectByIdApi,
  purgeDocumentApi,
  getUnassignedDocumentsApi,
  assignDocumentToProjectApi,
  getSignedUrl
} from "../constant/Utils";
import CreateProjectModal from "../components/projects/CreateProjectModal";
import DeleteProjectModal from "../components/projects/DeleteProjectModal";
import Loader from "../primitives/Loader";
import { usePlatformConfig, getCategoriesForProjectType } from "../context/PlatformConfigContext";

const FALLBACK_STANDARD_CATEGORIES = [
  "Contrato Principal",
  "Dictamen Jurídico",
  "Aval Financiero"
];

function sanitizeFilename(str) {
  return (str || "documento")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9._-]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

export default function ProjectDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { platformConfig } = usePlatformConfig();
  const [project, setProject] = useState(null);

  const projectCategoriesList =
    Array.isArray(project?.projectCategories) && project.projectCategories.length > 0
      ? project.projectCategories.filter((c) => c.active !== false)
      : getCategoriesForProjectType(project?.projectType || "", platformConfig).filter(
          (c) => c.active !== false
        );

  const checklistCategories = projectCategoriesList
    .filter((c) => c.isRequired === true || c.isChecklistRequired === true)
    .map((c) => c.name);
  const modalCategories =
    projectCategoriesList.length > 0
      ? projectCategoriesList.map((c) => c.name)
      : [...FALLBACK_STANDARD_CATEGORIES, "Otro Soporte"];

  const activeDocTypes = (platformConfig?.documentTypes || []).filter((dt) => dt.active !== false);
  const [unlinkDocType, setUnlinkDocType] = useState(
    activeDocTypes[0]?.name || "Contrato internacional"
  );
  const [documents, setDocuments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [isAddDocOpen, setIsAddDocOpen] = useState(false);
  const [addDocTab, setAddDocTab] = useState("new"); // 'new' | 'existing'
  const [docCategory, setDocCategory] = useState("Contrato Principal");

  const [unassignedDocs, setUnassignedDocs] = useState([]);
  const [loadingUnassigned, setLoadingUnassigned] = useState(false);
  const [selectedExistingDocId, setSelectedExistingDocId] = useState("");
  const [linkingDoc, setLinkingDoc] = useState(false);

  const [openingDocId, setOpeningDocId] = useState(null);
  const [downloadingDocId, setDownloadingDocId] = useState(null);
  const [purgingDocId, setPurgingDocId] = useState(null);
  const [downloadingZip, setDownloadingZip] = useState(false);
  const [feedback, setFeedback] = useState(null); // { type: "success" | "error", message: string }
  const [docConfirmModal, setDocConfirmModal] = useState(null); // { mode: "delete" | "unlink", doc }
  const [confirmingDocAction, setConfirmingDocAction] = useState(false);

  const showFeedback = (type, message) => {
    setFeedback({ type, message });
    if (type === "success") {
      setTimeout(() => {
        setFeedback((prev) => (prev?.message === message ? null : prev));
      }, 4500);
    }
  };

  const fetchDetail = async () => {
    setLoading(true);
    setError("");
    try {
      const data = await getProjectByIdApi(id);
      setProject(data.project);
      setDocuments(data.documents || []);
    } catch (err) {
      setError(err?.response?.data?.error || "No se pudo cargar el proyecto.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDetail();
  }, [id]);

  const openAddDocModal = async () => {
    setAddDocTab("new");
    setSelectedExistingDocId("");
    if (modalCategories.length > 0 && !modalCategories.includes(docCategory)) {
      setDocCategory(modalCategories[0]);
    }
    setIsAddDocOpen(true);
  };

  const loadUnassignedDocs = async () => {
    setLoadingUnassigned(true);
    try {
      const list = await getUnassignedDocumentsApi();
      setUnassignedDocs(Array.isArray(list) ? list : []);
    } catch (err) {
      console.error("Error cargando documentos sin asignar:", err);
      setUnassignedDocs([]);
    } finally {
      setLoadingUnassigned(false);
    }
  };

  const handleSwitchTab = (tab) => {
    setAddDocTab(tab);
    if (tab === "existing") {
      loadUnassignedDocs();
    }
  };

  const handleDeleteDraftDoc = (doc) => {
    setDocConfirmModal({ mode: "delete", doc });
  };

  const handleUnlinkDoc = (doc) => {
    setDocConfirmModal({ mode: "unlink", doc });
  };

  const handleConfirmDocAction = async () => {
    if (!docConfirmModal || confirmingDocAction) return;
    const { mode, doc } = docConfirmModal;
    setConfirmingDocAction(true);
    if (mode === "delete") setPurgingDocId(doc.objectId);
    try {
      if (mode === "delete") {
        await purgeDocumentApi(doc.objectId);
        showFeedback("success", `Documento "${doc.Name || "Sin título"}" eliminado definitivamente.`);
      } else {
        await assignDocumentToProjectApi({
          documentId: doc.objectId,
          projectId: null,
          documentType: doc.previousDocumentType ? undefined : unlinkDocType
        });
        showFeedback("success", `Documento "${doc.Name || "Sin título"}" desasociado del proyecto.`);
      }
      setDocConfirmModal(null);
      fetchDetail();
    } catch (err) {
      const fallbackMsg =
        mode === "delete"
          ? "No se pudo eliminar el documento."
          : "No tienes permiso para desasociar este documento.";
      showFeedback("error", err?.response?.data?.error || fallbackMsg);
      setDocConfirmModal(null);
    } finally {
      setConfirmingDocAction(false);
      setPurgingDocId(null);
    }
  };

  const handleLinkExistingDoc = async (e) => {
    e.preventDefault();
    if (!selectedExistingDocId) return;
    setLinkingDoc(true);
    try {
      await assignDocumentToProjectApi({
        documentId: selectedExistingDocId,
        projectId: id,
        documentCategory: docCategory
      });
      setIsAddDocOpen(false);
      showFeedback("success", "Documento vinculado al expediente correctamente.");
      fetchDetail();
    } catch (err) {
      showFeedback("error", err?.response?.data?.error || "Error al vincular el documento.");
    } finally {
      setLinkingDoc(false);
    }
  };

  const handleUploadAction = (flowType) => {
    setIsAddDocOpen(false);
    const route = flowType === "request" ? "/form/8mZzFxbG1z" : "/form/sHAnZphf69";
    navigate(route, {
      state: {
        projectId: id,
        projectName: project?.name,
        documentCategory: docCategory
      }
    });
  };

  const resolvePdfUrl = async (doc) => {
    const rawUrl = doc.SignedUrl || doc.URL;
    if (!rawUrl) return null;
    try {
      const signed = await getSignedUrl(rawUrl, doc.objectId);
      return signed || rawUrl;
    } catch {
      return rawUrl;
    }
  };

  const handlePreviewPdf = async (doc) => {
    setOpeningDocId(doc.objectId);
    try {
      const url = await resolvePdfUrl(doc);
      if (url) window.open(url, "_blank", "noreferrer");
    } finally {
      setOpeningDocId(null);
    }
  };

  const handleDownloadSinglePdf = async (doc) => {
    setDownloadingDocId(doc.objectId);
    try {
      const url = await resolvePdfUrl(doc);
      if (!url) return;
      const response = await axios.get(url, { responseType: "blob" });
      const filename = `${sanitizeFilename(doc.Name || "documento")}.pdf`;
      saveAs(response.data, filename);
    } catch (err) {
      showFeedback("error", "No se pudo descargar el PDF.");
    } finally {
      setDownloadingDocId(null);
    }
  };

  const handleDownloadZip = async () => {
    if (downloadingZip) return;
    const reqCats = checklistCategories;
    const doneCats = new Set(
      documents.filter((d) => d.IsCompleted === true).map((d) => d.documentCategory).filter(Boolean)
    );
    if (reqCats.some((cat) => !doneCats.has(cat))) return;
    const signedDocs = documents.filter((d) => d.IsCompleted && (d.SignedUrl || d.URL));
    if (signedDocs.length === 0) return;
    setDownloadingZip(true);
    try {
      const zip = new JSZip();
      const prefix = sanitizeFilename(project?.contractNumber || project?.name || "Expediente");
      const usedNames = {};

      for (const doc of signedDocs) {
        const url = await resolvePdfUrl(doc);
        if (!url) continue;
        const resp = await axios.get(url, { responseType: "arraybuffer" });
        const cat = sanitizeFilename(doc.documentCategory || "General");
        const docName = sanitizeFilename(doc.Name || doc.objectId);
        let entryName = `${prefix}_${cat}_${docName}.pdf`;
        if (usedNames[entryName]) {
          usedNames[entryName] += 1;
          entryName = `${prefix}_${cat}_${docName}_${usedNames[entryName]}.pdf`;
        } else {
          usedNames[entryName] = 1;
        }
        zip.file(entryName, resp.data);
      }

      const content = await zip.generateAsync({ type: "blob" });
      saveAs(content, `${prefix}_Expediente.zip`);
    } catch (err) {
      console.error("Error generando ZIP:", err);
      showFeedback("error", "Ocurrió un error al generar el archivo ZIP del expediente.");
    } finally {
      setDownloadingZip(false);
    }
  };

  const getLocalUserInfo = () => {
    let localUserId = Parse.User.current()?.id || "";
    let localEmail = (Parse.User.current()?.get("email") || "").toLowerCase().trim();
    try {
      const ext = JSON.parse(localStorage.getItem("Extand_Class") || "[]");
      if (!localUserId && ext?.[0]?.UserId?.objectId) localUserId = ext[0].UserId.objectId;
      if (!localEmail && ext?.[0]?.Email) localEmail = ext[0].Email.toLowerCase().trim();
    } catch {}
    return {
      userId: project?.currentUserId || localUserId,
      email: project?.currentUserEmail || localEmail
    };
  };

  const isCurrentUserDocCreator = (doc) => {
    if (doc.isDocCreator === true) return true;
    const { userId, email } = getLocalUserInfo();
    const createdById =
      typeof doc.CreatedBy === "string" ? doc.CreatedBy : doc.CreatedBy?.objectId;
    const extUserUid =
      typeof doc.ExtUserPtr?.UserId === "string"
        ? doc.ExtUserPtr.UserId
        : doc.ExtUserPtr?.UserId?.objectId;
    if (userId && (createdById === userId || extUserUid === userId)) return true;

    const docEmail = (
      doc.ExtUserPtr?.Email ||
      doc.CreatedBy?.email ||
      doc.SenderMail ||
      ""
    )
      .toLowerCase()
      .trim();
    return Boolean(email && docEmail && email === docEmail);
  };

  const getDocStatus = (doc) => {
    if (doc.IsCompleted) return "completed";
    if (doc.IsDeclined) return "declined";
    const placeholders = doc.Placeholders;
    const hasPlaceholders = Array.isArray(placeholders) && placeholders.length > 0;
    if (!hasPlaceholders || !doc.SignedUrl || doc.IsSent === false) return "draft";
    return "pending";
  };

  const isDocDraft = (doc) => getDocStatus(doc) === "draft";

  const getPendingSignerForCurrentUser = (doc) => {
    if (getDocStatus(doc) !== "pending") return null;
    const signers = doc.Signers || [];
    if (signers.length === 0) return null;

    const { email: myEmail } = getLocalUserInfo();
    const myContactIds = new Set(project?.currentUserContactIds || []);
    const signedIds = new Set(
      (doc.AuditTrail || [])
        .filter((a) => a.Activity === "Signed")
        .map((a) => a.UserPtr?.objectId)
        .filter(Boolean)
    );

    return signers.find((s) => {
      const matchesMe =
        myContactIds.has(s.objectId) ||
        (myEmail && (s.Email || "").toLowerCase().trim() === myEmail);
      const alreadySigned = signedIds.has(s.objectId);
      return matchesMe && !alreadySigned;
    });
  };

  const getDocStatusBadge = (doc) => {
    const status = getDocStatus(doc);
    if (status === "completed") {
      return (
        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-emerald-100 text-emerald-800 border border-emerald-300">
          Firmado
        </span>
      );
    }
    if (status === "declined") {
      return (
        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-red-100 text-red-800 border border-red-300">
          Rechazado
        </span>
      );
    }
    if (status === "draft") {
      return (
        <span
          title={doc.IsSent === false ? doc.EmailError || "Envío de correo fallido; pendiente de reintentar" : ""}
          className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-700 border border-slate-300"
        >
          {doc.IsSent === false && (
            <i className="fa-solid fa-triangle-exclamation text-amber-600 text-[10px]"></i>
          )}
          Borrador
        </span>
      );
    }
    return (
      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-amber-100 text-amber-800 border border-amber-300">
        Pendiente de Firma
      </span>
    );
  };

  const renderSignersProgress = (doc) => {
    const signers = doc.Signers || [];
    if (signers.length === 0) {
      return <span className="text-xs text-slate-500">Firma propia / Sin destinatarios</span>;
    }
    const signedIds = new Set(
      (doc.AuditTrail || [])
        .filter((a) => a.Activity === "Signed")
        .map((a) => a.UserPtr?.objectId)
        .filter(Boolean)
    );
    return (
      <div className="flex flex-col gap-0.5">
        {signers.map((s) => {
          const isSigned = doc.IsCompleted || signedIds.has(s.objectId);
          return (
            <div key={s.objectId} className="flex items-center gap-1.5 text-xs text-slate-700">
              <i
                className={`fa-solid ${
                  isSigned ? "fa-circle-check text-emerald-600" : "fa-clock text-amber-600"
                } text-[11px]`}
              ></i>
              <span className="truncate max-w-[180px]" title={s.Email}>
                {s.Name || s.Email}
              </span>
            </div>
          );
        })}
      </div>
    );
  };

  if (loading) {
    return (
      <div className="flex justify-center py-16">
        <Loader />
      </div>
    );
  }

  if (error || !project) {
    return (
      <div className="p-6 max-w-4xl mx-auto">
        <div className="op-alert op-alert-error mb-4 text-white">
          <span>{error || "Proyecto no encontrado."}</span>
        </div>
        <button onClick={() => navigate("/projects")} className="op-btn op-btn-sm op-btn-outline">
          ← Volver a Proyectos
        </button>
      </div>
    );
  }

  const totalDocs = documents.length;
  const completedDocs = documents.filter((d) => d.IsCompleted).length;
  const pct = totalDocs > 0 ? Math.round((completedDocs / totalDocs) * 100) : 0;
  const canManage = project.canManage || project.isOwner;
  const completedCategories = new Set(
    documents.filter((d) => d.IsCompleted === true).map((d) => d.documentCategory).filter(Boolean)
  );
  const uploadedCategories = new Set(
    documents.map((d) => d.documentCategory).filter(Boolean)
  );
  const missingRequiredCategories = checklistCategories.filter(
    (cat) => !completedCategories.has(cat)
  );
  const canDownloadZip =
    completedDocs > 0 && missingRequiredCategories.length === 0;
  const zipDisabledReason =
    missingRequiredCategories.length > 0
      ? `Faltan documentos completados en categorías obligatorias: ${missingRequiredCategories.join(", ")}`
      : completedDocs === 0
      ? "Disponible cuando haya al menos un documento firmado"
      : downloadingZip
      ? "Generando expediente ZIP..."
      : "Descargar todos los documentos firmados en .zip";

  return (
    <div className="p-4 md:p-6 max-w-7xl mx-auto space-y-5">
      {/* Navegación superior */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          onClick={() => navigate("/projects")}
          className="op-btn op-btn-sm op-btn-ghost text-slate-700 hover:bg-slate-200 hover:text-slate-900 gap-1"
        >
          <i className="fa-light fa-arrow-left"></i> Volver a Proyectos
        </button>
        <div className="flex flex-wrap gap-2">
          <span
            className={!canDownloadZip || downloadingZip ? "inline-block cursor-not-allowed" : "inline-block"}
            title={zipDisabledReason}
          >
            <button
              onClick={handleDownloadZip}
              disabled={!canDownloadZip || downloadingZip}
              title={zipDisabledReason}
              className="op-btn op-btn-sm bg-white text-slate-700 border border-slate-300 hover:bg-slate-100 hover:text-slate-900 disabled:bg-slate-200/80 disabled:text-slate-500 disabled:border-slate-300 disabled:opacity-100 disabled:pointer-events-auto disabled:cursor-not-allowed gap-1.5"
            >
              <i className="fa-light fa-file-zipper"></i>
              {downloadingZip ? "Generando ZIP..." : "Descargar expediente (.zip)"}
            </button>
          </span>

          {canManage && (
            <>
              <button
                onClick={() => setIsEditOpen(true)}
                className="op-btn op-btn-sm bg-white text-slate-700 border border-slate-300 hover:bg-slate-100 hover:text-slate-900 gap-1"
              >
                <i className="fa-light fa-pen"></i> Editar Proyecto
              </button>
              <button
                onClick={() => setIsDeleteOpen(true)}
                className="op-btn op-btn-sm rounded-full bg-red-50 text-red-700 border border-red-200 hover:bg-red-600 hover:text-white hover:border-red-600 gap-1"
              >
                <i className="fa-light fa-trash"></i> Eliminar Proyecto
              </button>
            </>
          )}
          <button
            onClick={openAddDocModal}
            className="op-btn op-btn-sm op-btn-primary text-white gap-1"
          >
            <i className="fa-light fa-file-plus"></i> Agregar Documento
          </button>
        </div>
      </div>

      {/* Alerta inline de éxito / error */}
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

      {/* Cabecera del Expediente */}
      <div className="bg-base-100 rounded-xl border border-base-300 p-5 shadow-sm">
        <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              {project.contractNumber && (
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-md font-mono text-xs font-semibold bg-slate-800 text-white">
                  {project.contractNumber}
                </span>
              )}
              <h1 className="text-xl md:text-2xl font-bold text-base-content">{project.name}</h1>
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-700">
              {project.counterparty && (
                <span>
                  <strong>Contraparte:</strong> {project.counterparty}
                </span>
              )}
              <span className="text-xs text-slate-500">
                <i className="fa-light fa-calendar mr-1"></i>
                Creado el{" "}
                {project.createdAt ? new Date(project.createdAt).toLocaleDateString() : "—"}
              </span>
            </div>
            {project.description && (
              <p className="text-sm text-slate-600 pt-1">{project.description}</p>
            )}
          </div>

          <div className="flex flex-col items-start md:items-end gap-2">
            <span
              title="El estado se actualiza automáticamente al completarse las categorías obligatorias"
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border ${
                project.status === "Completed"
                  ? "bg-emerald-100 text-emerald-800 border-emerald-300"
                  : project.status === "Draft"
                  ? "bg-slate-100 text-slate-700 border-slate-300"
                  : "bg-blue-100 text-blue-800 border-blue-300"
              }`}
            >
              <i
                className={`fa-solid ${
                  project.status === "Completed"
                    ? "fa-circle-check text-emerald-600"
                    : "fa-clock text-blue-600"
                } text-[11px]`}
              ></i>
              {project.status === "Completed"
                ? "Completado"
                : project.status === "Draft"
                ? "Borrador"
                : "En Progreso"}
            </span>
            <div className="flex items-center gap-2 text-xs text-base-content/70">
              <progress
                className={`op-progress w-28 ${
                  pct === 100 && totalDocs > 0 ? "op-progress-success" : "op-progress-primary"
                }`}
                value={pct}
                max="100"
              ></progress>
              <span>
                {completedDocs}/{totalDocs} firmados ({pct}%)
              </span>
            </div>
          </div>
        </div>

        {/* Colaboradores */}
        <div className="mt-4 pt-4 border-t border-base-200 flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-base-content/60 uppercase tracking-wider">
            Colaboradores:
          </span>
          {(project.members || []).map((m) => {
            const isProjOwner = m.objectId === project.CreatedBy?.objectId;
            return (
              <span
                key={m.objectId}
                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium border ${
                  isProjOwner
                    ? "bg-blue-50 text-blue-800 border-blue-200"
                    : "bg-slate-100 text-slate-700 border-slate-200"
                }`}
              >
                <i
                  className={`fa-light ${
                    isProjOwner ? "fa-crown text-blue-600" : "fa-user text-slate-500"
                  } text-[11px]`}
                ></i>
                <span>{m.displayName || m.name || m.email || "Usuario"}</span>
                {isProjOwner && (
                  <span className="text-[10px] font-semibold uppercase tracking-wide bg-blue-100 text-blue-800 px-1.5 rounded">
                    Propietario
                  </span>
                )}
              </span>
            );
          })}
        </div>
      </div>

      {/* Checklist visual de categorías obligatorias */}
      <div className="bg-base-100 rounded-xl border border-base-300 px-4 py-3 shadow-sm flex flex-wrap items-center gap-2">
        <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider mr-1">
          Categorías obligatorias:
        </span>
        {checklistCategories.length === 0 ? (
          <span className="text-xs text-slate-500">
            Este tipo de proyecto no tiene categorías obligatorias configuradas.
          </span>
        ) : (
          checklistCategories.map((cat) => {
            const isCompletedCat = completedCategories.has(cat);
            const isUploadedPending = !isCompletedCat && uploadedCategories.has(cat);
            return (
              <span
                key={cat}
                title={
                  isCompletedCat
                    ? "Documento firmado y completado"
                    : isUploadedPending
                    ? "Documento cargado, pendiente de completar firmas"
                    : "Falta subir y firmar un documento en esta categoría"
                }
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border ${
                  isCompletedCat
                    ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                    : isUploadedPending
                    ? "bg-amber-50 text-amber-800 border-amber-200"
                    : "bg-slate-100 text-slate-500 border-slate-200"
                }`}
              >
                <i
                  className={`fa-solid ${
                    isCompletedCat
                      ? "fa-circle-check text-emerald-600"
                      : isUploadedPending
                      ? "fa-clock text-amber-500"
                      : "fa-circle text-slate-300"
                  } text-[11px]`}
                ></i>
                {cat}
              </span>
            );
          })
        )}
      </div>

      {/* Matriz de Documentos del Expediente */}
      <div className="bg-base-100 rounded-xl border border-base-300 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-base-300 flex justify-between items-center">
          <h2 className="font-bold text-base-content">Documentos del Expediente ({totalDocs})</h2>
        </div>

        {documents.length === 0 ? (
          <div className="text-center py-12">
            <i className="fa-light fa-files text-3xl text-base-content/30 mb-2"></i>
            <p className="text-sm text-base-content/60 mb-3">
              Aún no se han subido documentos a este proyecto.
            </p>
            <button onClick={openAddDocModal} className="op-btn op-btn-sm op-btn-primary text-white">
              + Agregar primer documento
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="op-table op-table-zebra w-full">
              <thead>
                <tr className="bg-base-200/70 text-slate-700">
                  <th className="min-w-[200px]">Documento</th>
                  <th className="whitespace-nowrap">Categoría</th>
                  <th>Subido por</th>
                  <th>Firmantes</th>
                  <th className="whitespace-nowrap">Estado</th>
                  <th className="whitespace-nowrap">Fecha</th>
                  <th className="text-right whitespace-nowrap">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {documents.map((doc) => {
                  const status = getDocStatus(doc);
                  const draft = status === "draft";
                  const isDocCreator = isCurrentUserDocCreator(doc);
                  const canEditDraft = draft && (isDocCreator || project.isSuperAdmin);
                  const canDeleteDoc = (draft && isDocCreator) || project.isSuperAdmin;
                  const hasSigners = Array.isArray(doc.Signers) && doc.Signers.length > 0;
                  const pendingSigner = getPendingSignerForCurrentUser(doc);

                  return (
                    <tr key={doc.objectId}>
                      <td className="font-medium text-slate-800 min-w-[200px]">
                        <div className="flex items-center gap-2 flex-wrap">
                          {doc.documentCode && (
                            <span className="font-mono text-[11px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">
                              {doc.documentCode}
                            </span>
                          )}
                          <span>{doc.Name || "Sin título"}</span>
                        </div>
                      </td>
                      <td className="whitespace-nowrap">
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-700 border border-slate-300">
                          {doc.documentCategory || "General"}
                        </span>
                      </td>
                      <td className="text-sm text-slate-700">
                        {doc.ExtUserPtr?.Name || doc.CreatedBy?.name || doc.CreatedBy?.email || "Usuario"}
                      </td>
                      <td>{renderSignersProgress(doc)}</td>
                      <td className="whitespace-nowrap">{getDocStatusBadge(doc)}</td>
                      <td className="text-xs text-slate-500 whitespace-nowrap">
                        {doc.createdAt ? new Date(doc.createdAt).toLocaleDateString() : "—"}
                      </td>
                      <td className="text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1.5">
                          {canEditDraft && (
                            <button
                              onClick={() =>
                                navigate(
                                  hasSigners
                                    ? `/placeHolderSign/${doc.objectId}`
                                    : `/signaturePdf/${doc.objectId}`
                                )
                              }
                              className="op-btn op-btn-xs op-btn-primary text-white gap-1"
                              title={hasSigners ? "Continuar / Configurar firmas" : "Abrir para firmar"}
                            >
                              <i className="fa-light fa-pen-to-square"></i>
                              {hasSigners ? "Continuar" : "Firmar"}
                            </button>
                          )}

                          {pendingSigner && (
                            <button
                              onClick={() =>
                                navigate(`/load/recipientSignPdf/${doc.objectId}/${pendingSigner.objectId}`)
                              }
                              className="op-btn op-btn-xs bg-emerald-600 hover:bg-emerald-700 text-white border-none gap-1"
                              title="Firmar documento ahora"
                            >
                              <i className="fa-light fa-signature"></i> Firmar
                            </button>
                          )}

                          {(doc.SignedUrl || doc.URL) && (
                            <>
                              <button
                                onClick={() => handlePreviewPdf(doc)}
                                disabled={openingDocId === doc.objectId}
                                className="op-btn op-btn-xs op-btn-ghost text-blue-600 hover:bg-blue-50"
                                title="Ver PDF"
                              >
                                {openingDocId === doc.objectId ? (
                                  <span className="text-xs">...</span>
                                ) : (
                                  <i className="fa-light fa-eye"></i>
                                )}
                              </button>
                              <button
                                onClick={() => handleDownloadSinglePdf(doc)}
                                disabled={downloadingDocId === doc.objectId}
                                className="op-btn op-btn-xs op-btn-ghost text-slate-700 hover:bg-slate-200"
                                title="Descargar archivo PDF"
                              >
                                <i className="fa-light fa-download"></i>
                              </button>
                            </>
                          )}

                          {canManage && (
                            <button
                              onClick={() => handleUnlinkDoc(doc)}
                              className="op-btn op-btn-xs op-btn-ghost text-slate-500 hover:bg-slate-200 hover:text-slate-800"
                              title="Desasociar del proyecto (sin borrar documento)"
                            >
                              <i className="fa-light fa-link-slash"></i>
                            </button>
                          )}

                          {canDeleteDoc && (
                            <button
                              onClick={() => handleDeleteDraftDoc(doc)}
                              disabled={purgingDocId === doc.objectId}
                              className="op-btn op-btn-xs op-btn-ghost text-red-600 hover:bg-red-50"
                              title={draft ? "Eliminar borrador" : "Depurar documento (Superadmin)"}
                            >
                              <i className="fa-light fa-trash"></i>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal para agregar o vincular documento */}
      {isAddDocOpen && (
        <div className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/50 p-4">
          <div className="bg-base-100 rounded-xl shadow-xl w-full max-w-lg p-6 border border-base-300 space-y-4">
            <div className="flex justify-between items-center">
              <h3 className="font-bold text-lg text-slate-800">Agregar Documento al Proyecto</h3>
              <button
                onClick={() => setIsAddDocOpen(false)}
                className="op-btn op-btn-sm op-btn-circle op-btn-ghost text-slate-600"
              >
                ✕
              </button>
            </div>

            {/* Pestañas del Modal */}
            <div className="flex gap-2 border-b border-base-200 pb-2">
              <button
                type="button"
                onClick={() => handleSwitchTab("new")}
                className={`op-btn op-btn-xs ${
                  addDocTab === "new"
                    ? "op-btn-primary text-white"
                    : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                }`}
              >
                Subir nuevo documento
              </button>
              <button
                type="button"
                onClick={() => handleSwitchTab("existing")}
                className={`op-btn op-btn-xs ${
                  addDocTab === "existing"
                    ? "op-btn-primary text-white"
                    : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                }`}
              >
                Vincular documento existente
              </button>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Categoría del Documento
              </label>
              <select
                className="op-select op-select-bordered op-select-sm w-full text-slate-700"
                value={docCategory}
                onChange={(e) => setDocCategory(e.target.value)}
              >
                {modalCategories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            {addDocTab === "new" ? (
              <div className="grid grid-cols-1 gap-2 pt-2">
                <button
                  onClick={() => handleUploadAction("request")}
                  className="op-btn op-btn-primary op-btn-sm text-white justify-start gap-2"
                >
                  <i className="fa-light fa-paper-plane"></i> Solicitar Firmas (Enviar a firmantes)
                </button>
                <button
                  onClick={() => handleUploadAction("self")}
                  className="op-btn op-btn-sm bg-white text-slate-700 border border-slate-300 hover:bg-slate-100 hover:text-slate-900 justify-start gap-2"
                >
                  <i className="fa-light fa-signature"></i> Firma tú mismo (Subir y firmar ahora)
                </button>
              </div>
            ) : (
              <form onSubmit={handleLinkExistingDoc} className="space-y-3 pt-1">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Selecciona un documento sin proyecto asignado
                  </label>
                  {loadingUnassigned ? (
                    <p className="text-xs text-slate-500 py-2">Cargando documentos...</p>
                  ) : unassignedDocs.length === 0 ? (
                    <p className="text-xs text-slate-500 py-2 bg-slate-50 p-2 rounded border border-slate-200">
                      No tienes documentos disponibles sin proyecto asignado.
                    </p>
                  ) : (
                    <select
                      className="op-select op-select-bordered op-select-sm w-full text-slate-700"
                      value={selectedExistingDocId}
                      onChange={(e) => setSelectedExistingDocId(e.target.value)}
                      required
                    >
                      <option value="">-- Seleccionar documento --</option>
                      {unassignedDocs.map((d) => (
                        <option key={d.objectId} value={d.objectId}>
                          {d.Name || "Sin título"} (
                          {d.IsCompleted ? "Firmado" : d.IsDeclined ? "Rechazado" : "En proceso / Borrador"}
                          )
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                <div className="flex justify-end gap-2 pt-2 border-t border-base-200">
                  <button
                    type="button"
                    onClick={() => setIsAddDocOpen(false)}
                    className="op-btn op-btn-sm op-btn-ghost text-slate-700"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={!selectedExistingDocId || linkingDoc}
                    className="op-btn op-btn-sm op-btn-primary text-white"
                  >
                    {linkingDoc ? "Vinculando..." : "Vincular al Proyecto"}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      <CreateProjectModal
        isOpen={isEditOpen}
        onClose={() => setIsEditOpen(false)}
        onSuccess={fetchDetail}
        projectToEdit={project}
      />

      <DeleteProjectModal
        isOpen={isDeleteOpen}
        project={project}
        onClose={() => setIsDeleteOpen(false)}
        onDeleted={() => navigate("/projects")}
      />

      {/* Modal de confirmación para eliminar o desasociar documento */}
      {docConfirmModal && (
        <div className="fixed inset-0 z-[1050] flex items-center justify-center bg-black/50 p-4">
          <div className="bg-base-100 rounded-xl shadow-2xl w-full max-w-md p-6 border border-base-300 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div
                className={`flex items-center gap-2 ${
                  docConfirmModal.mode === "delete" ? "text-red-600" : "text-slate-800"
                }`}
              >
                <i
                  className={`fa-solid ${
                    docConfirmModal.mode === "delete"
                      ? "fa-triangle-exclamation"
                      : "fa-link-slash"
                  } text-lg`}
                ></i>
                <h3 className="text-lg font-bold">
                  {docConfirmModal.mode === "delete"
                    ? "Eliminar Documento Definitivamente"
                    : "Desasociar Documento del Proyecto"}
                </h3>
              </div>
              <button
                type="button"
                disabled={confirmingDocAction}
                onClick={() => setDocConfirmModal(null)}
                className="op-btn op-btn-xs op-btn-circle op-btn-ghost text-slate-500"
              >
                ✕
              </button>
            </div>

            {docConfirmModal.mode === "delete" ? (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 space-y-1">
                <p>
                  Estás a punto de eliminar{" "}
                  <strong>"{docConfirmModal.doc?.Name || "Sin título"}"</strong>.
                </p>
                <p>
                  Esta acción eliminará el registro de la base de datos y su archivo PDF físico del
                  almacenamiento en disco de forma irreversible.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700 space-y-1">
                  <p>
                    ¿Desasociar <strong>"{docConfirmModal.doc?.Name || "Sin título"}"</strong> de este
                    proyecto?
                  </p>
                  {docConfirmModal.doc?.previousDocumentType ? (
                    <p>
                      El documento recuperará su tipo estándar anterior (
                      <strong>{docConfirmModal.doc.previousDocumentType}</strong>) y su código
                      correspondiente.
                    </p>
                  ) : (
                    <p>
                      Como este documento se creó dentro del proyecto, debes asignarle un Tipo de
                      Documento estándar para moverlo fuera del expediente.
                    </p>
                  )}
                </div>

                {!docConfirmModal.doc?.previousDocumentType && (
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Tipo de Documento Estándar <span className="text-red-500">*</span>
                    </label>
                    <select
                      className="op-select op-select-bordered op-select-sm w-full text-slate-700"
                      value={unlinkDocType}
                      onChange={(e) => setUnlinkDocType(e.target.value)}
                    >
                      {activeDocTypes.length > 0 ? (
                        activeDocTypes.map((dt) => (
                          <option key={dt.name} value={dt.name}>
                            {dt.name} {dt.prefix ? `(${dt.prefix})` : ""}
                          </option>
                        ))
                      ) : (
                        <option value="Contrato internacional">Contrato internacional</option>
                      )}
                    </select>
                  </div>
                )}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2 border-t border-base-200">
              <button
                type="button"
                disabled={confirmingDocAction}
                onClick={() => setDocConfirmModal(null)}
                className="op-btn op-btn-sm op-btn-ghost text-slate-700"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={confirmingDocAction}
                onClick={handleConfirmDocAction}
                className={`op-btn op-btn-sm text-white border-none ${
                  docConfirmModal.mode === "delete"
                    ? "bg-red-600 hover:bg-red-700"
                    : "op-btn-primary"
                }`}
              >
                {confirmingDocAction
                  ? docConfirmModal.mode === "delete"
                    ? "Eliminando..."
                    : "Desasociando..."
                  : docConfirmModal.mode === "delete"
                  ? "Eliminar Definitivamente"
                  : "Desasociar"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
