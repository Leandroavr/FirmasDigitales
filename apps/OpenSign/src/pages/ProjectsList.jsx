import React, { useState, useEffect } from "react";
import { useNavigate } from "react-router";
import { getProjectsApi, deleteProjectApi } from "../constant/Utils";
import CreateProjectModal from "../components/projects/CreateProjectModal";
import Loader from "../primitives/Loader";

export default function ProjectsList() {
  const navigate = useNavigate();
  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingProject, setEditingProject] = useState(null);

  const fetchProjects = async () => {
    setLoading(true);
    try {
      const data = await getProjectsApi({ status: statusFilter, search });
      setProjects(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error("Error cargando proyectos:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchProjects();
  }, [statusFilter]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    fetchProjects();
  };

  const handleArchive = async (e, projectId) => {
    e.stopPropagation();
    if (!window.confirm("¿Seguro que deseas archivar este proyecto?")) return;
    try {
      await deleteProjectApi(projectId);
      fetchProjects();
    } catch (err) {
      alert("No tienes permiso para archivar este proyecto.");
    }
  };

  const getStatusBadge = (status, stats) => {
    if (status === "Completed" || (stats?.totalDocs > 0 && stats.completedDocs === stats.totalDocs)) {
      return <span className="op-badge op-badge-success op-badge-sm text-white">Completado</span>;
    }
    if (status === "Draft") {
      return <span className="op-badge op-badge-ghost op-badge-sm">Borrador</span>;
    }
    return <span className="op-badge op-badge-info op-badge-sm text-white">En Progreso</span>;
  };

  return (
    <div className="p-4 md:p-6 max-w-7xl mx-auto">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl font-bold text-base-content">Proyectos / Expedientes Contractuales</h1>
          <p className="text-sm text-base-content/60">
            Organiza cada contrato con sus documentos asociados y el seguimiento de firmas en un solo lugar.
          </p>
        </div>
        <button
          onClick={() => {
            setEditingProject(null);
            setIsModalOpen(true);
          }}
          className="op-btn op-btn-primary op-btn-sm md:op-btn-md gap-2"
        >
          <i className="fa-light fa-folder-plus"></i> Nuevo Proyecto
        </button>
      </div>

      {/* Filtros y Búsqueda */}
      <div className="flex flex-col sm:flex-row gap-3 mb-5 bg-base-100 p-3 rounded-xl border border-base-300 shadow-sm">
        <form onSubmit={handleSearchSubmit} className="flex-1 flex gap-2">
          <input
            type="text"
            className="op-input op-input-bordered op-input-sm flex-1"
            placeholder="Buscar por nombre, código de contrato o contraparte..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <button type="submit" className="op-btn op-btn-sm op-btn-outline">
            <i className="fa-light fa-magnifying-glass"></i> Buscar
          </button>
        </form>
        <select
          className="op-select op-select-bordered op-select-sm w-full sm:w-52"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
        >
          <option value="All">Todos los estados</option>
          <option value="In_Progress">En Progreso</option>
          <option value="Completed">Completados</option>
          <option value="Draft">Borradores</option>
        </select>
      </div>

      {loading ? (
        <div className="flex justify-center py-12">
          <Loader />
        </div>
      ) : projects.length === 0 ? (
        <div className="text-center py-16 bg-base-100 rounded-xl border border-base-300 shadow-sm">
          <i className="fa-light fa-folder-open text-4xl text-base-content/30 mb-3"></i>
          <h3 className="text-lg font-semibold text-base-content">No hay proyectos aún</h3>
          <p className="text-sm text-base-content/60 mb-4">
            Crea tu primer proyecto contractual para empezar a organizar documentos y firmas.
          </p>
          <button onClick={() => setIsModalOpen(true)} className="op-btn op-btn-primary op-btn-sm">
            + Crear Primer Proyecto
          </button>
        </div>
      ) : (
        <div className="overflow-x-auto bg-base-100 rounded-xl border border-base-300 shadow-sm">
          <table className="op-table op-table-zebra w-full">
            <thead>
              <tr className="bg-base-200/70 text-base-content">
                <th>Código</th>
                <th>Nombre del Proyecto</th>
                <th>Contraparte</th>
                <th>Estado</th>
                <th>Progreso de Firmas</th>
                <th>Colaboradores</th>
                <th className="text-right">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {projects.map((proj) => {
                const total = proj.stats?.totalDocs || 0;
                const completed = proj.stats?.completedDocs || 0;
                const pct = total > 0 ? Math.round((completed / total) * 100) : 0;

                return (
                  <tr
                    key={proj.objectId}
                    onClick={() => navigate(`/projects/${proj.objectId}`)}
                    className="cursor-pointer hover:bg-base-200/50 transition-colors"
                  >
                    <td className="font-mono text-xs font-semibold">
                      {proj.contractNumber || "—"}
                    </td>
                    <td>
                      <div className="font-semibold text-base-content">{proj.name}</div>
                      {proj.description && (
                        <div className="text-xs text-base-content/50 truncate max-w-xs">
                          {proj.description}
                        </div>
                      )}
                    </td>
                    <td className="text-sm">{proj.counterparty || "—"}</td>
                    <td>{getStatusBadge(proj.status, proj.stats)}</td>
                    <td className="min-w-[170px]">
                      <div className="flex items-center gap-2">
                        <progress
                          className={`op-progress w-24 ${pct === 100 && total > 0 ? "op-progress-success" : "op-progress-primary"}`}
                          value={pct}
                          max="100"
                        ></progress>
                        <span className="text-xs font-medium">
                          {completed}/{total} docs
                        </span>
                      </div>
                    </td>
                    <td>
                      <span className="op-badge op-badge-outline op-badge-sm">
                        {(proj.members || []).length} usuarios
                      </span>
                    </td>
                    <td className="text-right" onClick={(e) => e.stopPropagation()}>
                      <div className="flex justify-end gap-1">
                        <button
                          className="op-btn op-btn-xs op-btn-ghost text-primary"
                          title="Ver Expediente"
                          onClick={() => navigate(`/projects/${proj.objectId}`)}
                        >
                          <i className="fa-light fa-eye"></i>
                        </button>
                        <button
                          className="op-btn op-btn-xs op-btn-ghost"
                          title="Editar"
                          onClick={() => {
                            setEditingProject(proj);
                            setIsModalOpen(true);
                          }}
                        >
                          <i className="fa-light fa-pen"></i>
                        </button>
                        <button
                          className="op-btn op-btn-xs op-btn-ghost text-error"
                          title="Archivar"
                          onClick={(e) => handleArchive(e, proj.objectId)}
                        >
                          <i className="fa-light fa-trash"></i>
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <CreateProjectModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onSuccess={fetchProjects}
        projectToEdit={editingProject}
      />
    </div>
  );
}
