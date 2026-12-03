import React, { useState, useEffect } from "react";
import { deleteProjectApi } from "../../constant/Utils";

export default function DeleteProjectModal({ isOpen, project, onClose, onDeleted }) {
  const [confirmText, setConfirmText] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState("");

  const expectedKeyword = (project?.contractNumber || project?.name || "").trim();

  useEffect(() => {
    if (isOpen) {
      setConfirmText("");
      setError("");
      setDeleting(false);
    }
  }, [isOpen, project]);

  if (!isOpen || !project) return null;

  const isMatched = confirmText.trim() === expectedKeyword && expectedKeyword.length > 0;

  const handleConfirmDelete = async (e) => {
    e.preventDefault();
    if (!isMatched) return;
    setDeleting(true);
    setError("");
    try {
      await deleteProjectApi(project.objectId);
      onDeleted();
      onClose();
    } catch (err) {
      setError(err?.response?.data?.error || "No tienes permiso para eliminar este proyecto.");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[1050] flex items-center justify-center bg-black/60 p-4">
      <div className="bg-base-100 rounded-xl shadow-2xl w-full max-w-md p-6 border border-red-200 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2 text-red-600">
            <i className="fa-solid fa-triangle-exclamation text-xl"></i>
            <h3 className="text-lg font-bold">Eliminar Proyecto Definitivamente</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="op-btn op-btn-xs op-btn-circle op-btn-ghost text-slate-500"
          >
            ✕
          </button>
        </div>

        <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 space-y-1.5">
          <p className="font-semibold">Esta acción es irreversible y realizará una depuración total:</p>
          <ul className="list-disc pl-4 space-y-0.5">
            <li>Se eliminará el proyecto <strong>{project.name}</strong>.</li>
            <li>Se purgarán de la base de datos todos los documentos asociados al expediente.</li>
            <li>Se eliminarán físicamente del almacenamiento los archivos PDF vinculados.</li>
          </ul>
        </div>

        {error && (
          <div className="op-alert op-alert-error text-xs text-white py-2">
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleConfirmDelete} className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Para confirmar, escribe exactamente{" "}
              <span className="font-mono font-bold text-slate-900 bg-slate-100 px-1.5 py-0.5 rounded">
                {expectedKeyword}
              </span>
            </label>
            <input
              type="text"
              className="op-input op-input-bordered op-input-sm w-full text-slate-800"
              placeholder={expectedKeyword}
              value={confirmText}
              onChange={(e) => setConfirmText(e.target.value)}
              autoFocus
            />
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-base-200">
            <button type="button" onClick={onClose} className="op-btn op-btn-sm op-btn-ghost text-slate-700">
              Cancelar
            </button>
            <button
              type="submit"
              disabled={!isMatched || deleting}
              className="op-btn op-btn-sm bg-red-600 hover:bg-red-700 text-white border-none disabled:opacity-40"
            >
              {deleting ? "Eliminando..." : "Eliminar Definitivamente"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
