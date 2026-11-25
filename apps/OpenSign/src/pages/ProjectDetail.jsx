import React, { useState, useEffect } from "react";
import { useParams, useNavigate } from "react-router";
import { getProjectByIdApi, updateProjectApi, getSignedUrl } from "../constant/Utils";
import CreateProjectModal from "../components/projects/CreateProjectModal";
import Loader from "../primitives/Loader";

export default function ProjectDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [project, setProject] = useState(null);
  const [documents, setDocuments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [isAddDocOpen, setIsAddDocOpen] = useState(false);
  const [docCategory, setDocCategory] = useState("Contrato Principal");
  const [openingDocId, setOpeningDocId] = useState(null);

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

  const handleStatusChange = async (newStatus) => {
    try {
      await updateProjectApi({ projectId: id, status: newStatus });
      fetchDetail();
    } catch (err) {
      alert("Error al actualizar el estado.");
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

  const handleOpenPdf = async (doc) => {
    const rawUrl = doc.SignedUrl || doc.URL;
    if (!rawUrl) return;
    setOpeningDocId(doc.objectId);
    try {
      const signed = await getSignedUrl(rawUrl, doc.objectId);
      window.open(signed || rawUrl, "_blank", "noreferrer");
    } catch {
      window.open(rawUrl, "_blank", "noreferrer");
    } finally {
      setOpeningDocId(null);
    }
  };

  const getDocStatusBadge = (doc) => {
    if (doc.IsCompleted) {
      return <span className="op-badge op-badge-success op-badge-sm text-white">Firmado</span>;
    }
    if (doc.IsDeclined) {
      return <span className="op-badge op-badge-error op-badge-sm text-white">Rechazado</span>;
    }
    if (!doc.Placeholders || doc.Placeholders.length === 0) {
      return <span className="op-badge op-badge-ghost op-badge-sm">Sin campos de firma</span>;
    }
    return <span className="op-badge op-badge-warning op-badge-sm">Pendiente de Firma</span>;
  };

  const renderSignersProgress = (doc) => {
    const signers = doc.Signers || [];
    if (signers.length === 0) {
      return <span className="text-xs text-base-content/50">Firma propia / Sin destinatarios</span>;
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
            <div key={s.objectId} className="flex items-center gap-1.5 text-xs">
              <i
                className={`fa-solid ${
                  isSigned ? "fa-circle-check text-success" : "fa-clock text-warning"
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
        <div className="op-alert op-alert-error mb-4">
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

  return (
    <div className="p-4 md:p-6 max-w-7xl mx-auto space-y-6">
      {/* Navegación superior */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button onClick={() => navigate("/projects")} className="op-btn op-btn-sm op-btn-ghost gap-1">
          <i className="fa-light fa-arrow-left"></i> Volver a Proyectos
        </button>
        <div className="flex gap-2">
          <button onClick={() => setIsEditOpen(true)} className="op-btn op-btn-sm op-btn-outline gap-1">
            <i className="fa-light fa-pen"></i> Editar Proyecto
          </button>
          <button onClick={() => setIsAddDocOpen(true)} className="op-btn op-btn-sm op-btn-primary gap-1">
            <i className="fa-light fa-file-plus"></i> Agregar Documento
          </button>
        </div>
      </div>

      {/* Cabecera del Expediente */}
      <div className="bg-base-100 rounded-xl border border-base-300 p-5 shadow-sm">
        <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              {project.contractNumber && (
                <span className="op-badge op-badge-neutral font-mono text-xs">
                  {project.contractNumber}
                </span>
              )}
              <h1 className="text-xl md:text-2xl font-bold text-base-content">{project.name}</h1>
            </div>
            {project.counterparty && (
              <p className="text-sm text-base-content/70">
                <strong>Contraparte:</strong> {project.counterparty}
              </p>
            )}
            {project.description && (
              <p className="text-sm text-base-content/60">{project.description}</p>
            )}
          </div>

          <div className="flex flex-col items-start md:items-end gap-2">
            <select
              className="op-select op-select-bordered op-select-sm"
              value={project.status || "In_Progress"}
              onChange={(e) => handleStatusChange(e.target.value)}
            >
              <option value="Draft">Estado: Borrador</option>
              <option value="In_Progress">Estado: En Progreso</option>
              <option value="Completed">Estado: Completado</option>
            </select>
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
          {(project.members || []).map((m) => (
            <span key={m.objectId} className="op-badge op-badge-ghost op-badge-sm gap-1">
              <i className="fa-light fa-user text-xs"></i>
              {m.displayName || m.name || m.email || "Usuario"}
            </span>
          ))}
        </div>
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
            <button onClick={() => setIsAddDocOpen(true)} className="op-btn op-btn-sm op-btn-primary">
              + Subir primer documento
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="op-table op-table-zebra w-full">
              <thead>
                <tr className="bg-base-200/70">
                  <th>Documento</th>
                  <th>Categoría</th>
                  <th>Subido por</th>
                  <th>Firmantes</th>
                  <th>Estado</th>
                  <th>Fecha</th>
                  <th className="text-right">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {documents.map((doc) => {
                  const needsPlaceholders =
                    !doc.IsCompleted &&
                    !doc.IsDeclined &&
                    doc.Signers?.length > 0 &&
                    (!doc.Placeholders || doc.Placeholders.length === 0);

                  return (
                    <tr key={doc.objectId}>
                      <td className="font-medium">{doc.Name || "Sin título"}</td>
                      <td>
                        <span className="op-badge op-badge-outline op-badge-sm">
                          {doc.documentCategory || "General"}
                        </span>
                      </td>
                      <td className="text-sm">
                        {doc.ExtUserPtr?.Name || doc.CreatedBy?.name || doc.CreatedBy?.email || "Usuario"}
                      </td>
                      <td>{renderSignersProgress(doc)}</td>
                      <td>{getDocStatusBadge(doc)}</td>
                      <td className="text-xs text-base-content/60">
                        {doc.createdAt ? new Date(doc.createdAt).toLocaleDateString() : "—"}
                      </td>
                      <td className="text-right">
                        <div className="flex justify-end gap-1">
                          {needsPlaceholders && (
                            <button
                              onClick={() => navigate(`/placeHolderSign/${doc.objectId}`)}
                              className="op-btn op-btn-xs op-btn-outline op-btn-primary"
                              title="Colocar campos de firma"
                            >
                              Configurar firmas
                            </button>
                          )}
                          {(doc.SignedUrl || doc.URL) && (
                            <button
                              onClick={() => handleOpenPdf(doc)}
                              disabled={openingDocId === doc.objectId}
                              className="op-btn op-btn-xs op-btn-ghost text-primary"
                              title="Ver / Descargar PDF"
                            >
                              <i className="fa-light fa-download"></i>{" "}
                              {openingDocId === doc.objectId ? "Abriendo..." : "Ver PDF"}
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

      {/* Modal para elegir cómo agregar documento */}
      {isAddDocOpen && (
        <div className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/50 p-4">
          <div className="bg-base-100 rounded-xl shadow-xl w-full max-w-md p-6 border border-base-300 space-y-4">
            <div className="flex justify-between items-center">
              <h3 className="font-bold text-lg">Agregar Documento al Proyecto</h3>
              <button
                onClick={() => setIsAddDocOpen(false)}
                className="op-btn op-btn-sm op-btn-circle op-btn-ghost"
              >
                ✕
              </button>
            </div>

            <div>
              <label className="block text-sm font-medium mb-1">Categoría del Documento</label>
              <select
                className="op-select op-select-bordered op-select-sm w-full"
                value={docCategory}
                onChange={(e) => setDocCategory(e.target.value)}
              >
                <option value="Contrato Principal">Contrato Principal</option>
                <option value="Anexo / Suplemento">Anexo / Suplemento</option>
                <option value="Dictamen Jurídico">Dictamen Jurídico</option>
                <option value="Aval Financiero">Aval Financiero</option>
                <option value="Ficha de Cliente / Proveedor">Ficha de Cliente / Proveedor</option>
                <option value="Otro Soporte">Otro Soporte</option>
              </select>
            </div>

            <div className="grid grid-cols-1 gap-2 pt-2">
              <button
                onClick={() => handleUploadAction("request")}
                className="op-btn op-btn-primary op-btn-sm justify-start gap-2"
              >
                <i className="fa-light fa-paper-plane"></i> Solicitar Firmas (Enviar a firmantes)
              </button>
              <button
                onClick={() => handleUploadAction("self")}
                className="op-btn op-btn-outline op-btn-sm justify-start gap-2"
              >
                <i className="fa-light fa-signature"></i> Firma tú mismo (Subir y firmar ahora)
              </button>
            </div>
          </div>
        </div>
      )}

      <CreateProjectModal
        isOpen={isEditOpen}
        onClose={() => setIsEditOpen(false)}
        onSuccess={fetchDetail}
        projectToEdit={project}
      />
    </div>
  );
}
