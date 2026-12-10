import React, { useState, useEffect } from "react";
import { createProjectApi, updateProjectApi, getProjectUsersApi } from "../../constant/Utils";
import { usePlatformConfig } from "../../context/PlatformConfigContext";

export default function CreateProjectModal({ isOpen, onClose, onSuccess, projectToEdit = null }) {
  const { platformConfig } = usePlatformConfig();
  const activeProjectTypes = (platformConfig?.projectTypes || []).filter((pt) => pt.active !== false);
  const defaultProjType = activeProjectTypes[0]?.name || "Contrato";

  const [name, setName] = useState("");
  const [projectType, setProjectType] = useState(defaultProjType);
  const [contractNumber, setContractNumber] = useState("");
  const [counterparty, setCounterparty] = useState("");
  const [description, setDescription] = useState("");
  const [selectedMembers, setSelectedMembers] = useState([]);
  const [orgUsers, setOrgUsers] = useState([]);
  const [userSearch, setUserSearch] = useState("");
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (isOpen) {
      if (projectToEdit) {
        setName(projectToEdit.name || "");
        setProjectType(projectToEdit.projectType || defaultProjType);
        setContractNumber(projectToEdit.contractNumber || "");
        setCounterparty(projectToEdit.counterparty || "");
        setDescription(projectToEdit.description || "");
        setSelectedMembers((projectToEdit.members || []).map((m) => m.objectId));
      } else {
        setName("");
        setProjectType(defaultProjType);
        setContractNumber("");
        setCounterparty("");
        setDescription("");
        setSelectedMembers([]);
      }
      setUserSearch("");
      setError("");
      fetchUsers();
    }
  }, [isOpen, projectToEdit]);

  const fetchUsers = async () => {
    setLoadingUsers(true);
    try {
      const list = await getProjectUsersApi();
      setOrgUsers(Array.isArray(list) ? list : []);
    } catch (err) {
      console.error("Error cargando usuarios del proyecto:", err);
      setOrgUsers([]);
    } finally {
      setLoadingUsers(false);
    }
  };

  const toggleMember = (userId) => {
    setSelectedMembers((prev) =>
      prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId]
    );
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!name.trim()) {
      setError("El nombre del proyecto/contrato es obligatorio.");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const payload = {
        name,
        projectType,
        counterparty,
        description,
        members: selectedMembers
      };
      if (projectToEdit) {
        await updateProjectApi({ ...payload, projectId: projectToEdit.objectId });
      } else {
        await createProjectApi(payload);
      }
      onSuccess();
      onClose();
    } catch (err) {
      setError(err?.response?.data?.error || "Error al guardar el proyecto.");
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen) return null;

  const filteredUsers = orgUsers.filter((u) => {
    if (!userSearch.trim()) return true;
    const q = userSearch.toLowerCase();
    return (
      (u.name || "").toLowerCase().includes(q) ||
      (u.email || "").toLowerCase().includes(q) ||
      (u.department || "").toLowerCase().includes(q)
    );
  });

  return (
    <div className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/50 p-4">
      <div className="bg-base-100 rounded-xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto p-6 border border-base-300">
        <div className="flex justify-between items-center mb-4 pb-2 border-b border-base-200">
          <h3 className="text-lg font-bold text-base-content">
            {projectToEdit ? "Editar Proyecto / Contrato" : "Nuevo Proyecto / Contrato"}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="op-btn op-btn-sm op-btn-circle op-btn-ghost"
          >
            ✕
          </button>
        </div>

        {error && (
          <div className="op-alert op-alert-error text-sm mb-4 py-2">
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium mb-1">
              Nombre del Proyecto / Contrato <span className="text-error">*</span>
            </label>
            <input
              type="text"
              className="op-input op-input-bordered w-full op-input-sm"
              placeholder="Ej: Suministro de Materia Prima - Proveedor X"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium mb-1">Tipo de Proyecto</label>
              <select
                className="op-select op-select-bordered w-full op-select-sm"
                value={projectType}
                onChange={(e) => setProjectType(e.target.value)}
                disabled={Boolean(projectToEdit)}
              >
                {activeProjectTypes.length > 0 ? (
                  activeProjectTypes.map((pt) => (
                    <option key={pt.name} value={pt.name}>
                      {pt.name} ({pt.prefix})
                    </option>
                  ))
                ) : (
                  <option value="Contrato">Contrato (CTR)</option>
                )}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Código / Nº Contrato</label>
              <input
                type="text"
                className="op-input op-input-bordered w-full op-input-sm bg-base-200/70 text-slate-500 font-mono cursor-not-allowed"
                value={projectToEdit ? contractNumber : "Generado automáticamente por el sistema"}
                readOnly
                disabled
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium mb-1">Contraparte / Tercero</label>
            <input
              type="text"
              className="op-input op-input-bordered w-full op-input-sm"
              placeholder="Ej: Empresa ABC S.A."
              value={counterparty}
              onChange={(e) => setCounterparty(e.target.value)}
            />
          </div>

          <div>
            <label className="block text-sm font-medium mb-1">Descripción / Observaciones</label>
            <textarea
              className="op-textarea op-textarea-bordered w-full op-textarea-sm"
              rows={2}
              placeholder="Detalles breves del expediente..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-sm font-medium">
                Colaboradores ({selectedMembers.length} seleccionados)
              </label>
              <input
                type="text"
                className="op-input op-input-bordered op-input-xs w-44"
                placeholder="Filtrar usuario..."
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
              />
            </div>
            <div className="border border-base-300 rounded-lg max-h-40 overflow-y-auto p-2 space-y-1 bg-base-200/30">
              {loadingUsers ? (
                <p className="text-xs text-base-content/60 p-2">Cargando usuarios...</p>
              ) : filteredUsers.length === 0 ? (
                <p className="text-xs text-base-content/60 p-2">No se encontraron usuarios.</p>
              ) : (
                filteredUsers.map((u) => (
                  <label
                    key={u.userId}
                    className="flex items-center gap-2 cursor-pointer hover:bg-base-200 p-1.5 rounded text-sm"
                  >
                    <input
                      type="checkbox"
                      className="op-checkbox op-checkbox-xs op-checkbox-primary"
                      checked={selectedMembers.includes(u.userId)}
                      onChange={() => toggleMember(u.userId)}
                    />
                    <div className="flex-1 min-w-0">
                      <div className="font-medium text-xs truncate">{u.name}</div>
                      <div className="text-[11px] text-base-content/60 truncate">
                        {u.email}
                        {u.department ? ` · ${u.department}` : ""}
                      </div>
                    </div>
                  </label>
                ))
              )}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-base-300">
            <button type="button" onClick={onClose} className="op-btn op-btn-sm op-btn-ghost">
              Cancelar
            </button>
            <button type="submit" disabled={loading} className="op-btn op-btn-sm op-btn-primary text-white">
              {loading ? "Guardando..." : projectToEdit ? "Guardar Cambios" : "Crear Proyecto"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
