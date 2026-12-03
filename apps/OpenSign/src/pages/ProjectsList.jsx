import React, { useState, useEffect } from "react";
import { useNavigate } from "react-router";
import { getProjectsApi } from "../constant/Utils";
import CreateProjectModal from "../components/projects/CreateProjectModal";
import DeleteProjectModal from "../components/projects/DeleteProjectModal";
import Loader from "../primitives/Loader";

const PAGE_SIZE = 15;

export default function ProjectsList() {
  const navigate = useNavigate();
  const [projects, setProjects] = useState([]);
  const [counts, setCounts] = useState({ all: 0, Draft: 0, In_Progress: 0, Completed: 0 });
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [onlyMine, setOnlyMine] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingProject, setEditingProject] = useState(null);
  const [projectToDelete, setProjectToDelete] = useState(null);

  const fetchProjects = async (targetPage = page) => {
    setLoading(true);
    try {
      const res = await getProjectsApi({
        status: statusFilter,
        search,
        onlyMine,
        page: targetPage,
        limit: PAGE_SIZE
      });
      if (Array.isArray(res)) {
        setProjects(res);
      } else if (res && Array.isArray(res.projects)) {
        setProjects(res.projects);
        setCounts(res.counts || { all: 0, Draft: 0, In_Progress: 0, Completed: 0 });
        setTotal(res.total || 0);
        setTotalPages(res.totalPages || 1);
        setPage(res.page || targetPage);
      } else {
        setProjects([]);
      }
    } catch (err) {
      console.error("Error cargando proyectos:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setPage(1);
    fetchProjects(1);
  }, [statusFilter, onlyMine]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    setPage(1);
    fetchProjects(1);
  };

  const getStatusBadge = (status, stats) => {
    if (status === "Completed" || (stats?.totalDocs > 0 && stats.completedDocs === stats.totalDocs)) {
      return (
        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-emerald-100 text-emerald-800 border border-emerald-300">
          Completado
        </span>
      );
    }
    if (status === "Draft") {
      return (
        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-700 border border-slate-300">
          Borrador
        </span>
      );
    }
    return (
      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-blue-100 text-blue-800 border border-blue-300">
        En Progreso
      </span>
    );
  };

  const tabs = [
    { key: "All", label: "Todos", count: counts.all },
    { key: "In_Progress", label: "En Progreso", count: counts.In_Progress },
    { key: "Draft", label: "Borradores", count: counts.Draft },
    { key: "Completed", label: "Completados", count: counts.Completed }
  ];

  return (
    <div className="p-4 md:p-6 max-w-7xl mx-auto">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-5">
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
          className="op-btn op-btn-primary op-btn-sm md:op-btn-md text-white gap-2"
        >
          <i className="fa-light fa-folder-plus"></i> Nuevo Proyecto
        </button>
      </div>

      {/* Pestañas rápidas por estado + Toggle Solo mis proyectos */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="flex flex-wrap items-center gap-1.5">
          {tabs.map((tab) => {
            const active = statusFilter === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setStatusFilter(tab.key)}
                className={`op-btn op-btn-xs md:op-btn-sm gap-1.5 ${
                  active
                    ? "op-btn-primary text-white"
                    : "bg-base-100 text-slate-700 border border-base-300 hover:bg-base-200"
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`px-1.5 py-0.2 rounded-full text-[11px] font-semibold ${
                    active ? "bg-white/20 text-white" : "bg-slate-200 text-slate-700"
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        <label className="flex items-center gap-2 cursor-pointer text-xs md:text-sm font-medium text-slate-700 bg-base-100 px-3 py-1.5 rounded-lg border border-base-300">
          <input
            type="checkbox"
            className="op-checkbox op-checkbox-xs op-checkbox-primary"
            checked={onlyMine}
            onChange={(e) => setOnlyMine(e.target.checked)}
          />
          <span>Solo mis proyectos</span>
        </label>
      </div>

      {/* Buscador */}
      <div className="flex flex-col sm:flex-row gap-3 mb-5 bg-base-100 p-3 rounded-xl border border-base-300 shadow-sm">
        <form onSubmit={handleSearchSubmit} className="flex-1 flex gap-2">
          <input
            type="text"
            className="op-input op-input-bordered op-input-sm flex-1 text-slate-800"
            placeholder="Buscar por nombre, código de contrato o contraparte..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <button
            type="submit"
            className="op-btn op-btn-sm op-btn-outline text-slate-700 border-slate-300 hover:bg-slate-100 gap-1"
          >
            <i className="fa-light fa-magnifying-glass"></i> Buscar
          </button>
        </form>
      </div>

      {loading ? (
        <div className="flex justify-center py-12">
          <Loader />
        </div>
      ) : projects.length === 0 ? (
        <div className="text-center py-16 bg-base-100 rounded-xl border border-base-300 shadow-sm">
          <i className="fa-light fa-folder-open text-4xl text-base-content/30 mb-3"></i>
          <h3 className="text-lg font-semibold text-base-content">No hay proyectos para mostrar</h3>
          <p className="text-sm text-base-content/60 mb-4">
            Crea un proyecto contractual o ajusta los filtros de búsqueda.
          </p>
          <button
            onClick={() => {
              setEditingProject(null);
              setIsModalOpen(true);
            }}
            className="op-btn op-btn-primary op-btn-sm text-white"
          >
            + Crear Proyecto
          </button>
        </div>
      ) : (
        <div className="bg-base-100 rounded-xl border border-base-300 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="op-table op-table-zebra w-full">
              <thead>
                <tr className="bg-base-200/70 text-slate-700">
                  <th>Código</th>
                  <th>Nombre del Proyecto</th>
                  <th>Contraparte</th>
                  <th>Propietario</th>
                  <th>Fecha</th>
                  <th>Estado</th>
                  <th>Progreso de Firmas</th>
                  <th>Colaboradores</th>
                  <th className="text-right">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {projects.map((proj) => {
                  const totalDocs = proj.stats?.totalDocs || 0;
                  const completedDocs = proj.stats?.completedDocs || 0;
                  const pct = totalDocs > 0 ? Math.round((completedDocs / totalDocs) * 100) : 0;

                  return (
                    <tr
                      key={proj.objectId}
                      onClick={() => navigate(`/projects/${proj.objectId}`)}
                      className="cursor-pointer hover:bg-base-200/50 transition-colors"
                    >
                      <td className="font-mono text-xs font-semibold">
                        <span className="text-blue-700 hover:underline">
                          {proj.contractNumber || "—"}
                        </span>
                      </td>
                      <td>
                        <div className="font-semibold text-slate-900 hover:text-blue-700 hover:underline">
                          {proj.name}
                        </div>
                        {proj.description && (
                          <div className="text-xs text-slate-500 truncate max-w-xs">
                            {proj.description}
                          </div>
                        )}
                      </td>
                      <td className="text-sm text-slate-700">{proj.counterparty || "—"}</td>
                      <td className="text-sm text-slate-700">{proj.ownerName || "Usuario"}</td>
                      <td className="text-xs text-slate-500 whitespace-nowrap">
                        {proj.createdAt ? new Date(proj.createdAt).toLocaleDateString() : "—"}
                      </td>
                      <td>{getStatusBadge(proj.status, proj.stats)}</td>
                      <td className="min-w-[160px]">
                        <div className="flex items-center gap-2">
                          <progress
                            className={`op-progress w-20 ${
                              pct === 100 && totalDocs > 0 ? "op-progress-success" : "op-progress-primary"
                            }`}
                            value={pct}
                            max="100"
                          ></progress>
                          <span className="text-xs font-medium text-slate-700">
                            {completedDocs}/{totalDocs} docs
                          </span>
                        </div>
                      </td>
                      <td>
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-700 border border-slate-200">
                          {(proj.members || []).length} usuarios
                        </span>
                      </td>
                      <td className="text-right" onClick={(e) => e.stopPropagation()}>
                        <div className="flex justify-end gap-1">
                          <div className="op-tooltip op-tooltip-left" data-tip="Ver expediente">
                            <button
                              className="op-btn op-btn-xs op-btn-ghost text-blue-600 hover:bg-blue-50"
                              title="Ver expediente"
                              onClick={() => navigate(`/projects/${proj.objectId}`)}
                            >
                              <i className="fa-light fa-eye"></i>
                            </button>
                          </div>
                          {(proj.canManage || proj.isOwner) && (
                            <>
                              <div className="op-tooltip op-tooltip-left" data-tip="Editar proyecto">
                                <button
                                  className="op-btn op-btn-xs op-btn-ghost text-slate-700 hover:bg-slate-200"
                                  title="Editar proyecto"
                                  onClick={() => {
                                    setEditingProject(proj);
                                    setIsModalOpen(true);
                                  }}
                                >
                                  <i className="fa-light fa-pen"></i>
                                </button>
                              </div>
                              <div
                                className="op-tooltip op-tooltip-left"
                                data-tip="Eliminar proyecto definitivamente"
                              >
                                <button
                                  className="op-btn op-btn-xs op-btn-ghost text-red-600 hover:bg-red-50"
                                  title="Eliminar proyecto definitivamente"
                                  onClick={() => setProjectToDelete(proj)}
                                >
                                  <i className="fa-light fa-trash"></i>
                                </button>
                              </div>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Paginación */}
          {totalPages > 1 && (
            <div className="flex items-center justify-between px-4 py-3 border-t border-base-300 bg-base-200/30 text-xs text-slate-600">
              <span>
                Mostrando página <strong>{page}</strong> de <strong>{totalPages}</strong> ({total} proyectos)
              </span>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => fetchProjects(page - 1)}
                  className="op-btn op-btn-xs op-btn-outline text-slate-700 border-slate-300"
                >
                  ← Anterior
                </button>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => fetchProjects(page + 1)}
                  className="op-btn op-btn-xs op-btn-outline text-slate-700 border-slate-300"
                >
                  Siguiente →
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      <CreateProjectModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onSuccess={() => fetchProjects(page)}
        projectToEdit={editingProject}
      />

      <DeleteProjectModal
        isOpen={Boolean(projectToDelete)}
        project={projectToDelete}
        onClose={() => setProjectToDelete(null)}
        onDeleted={() => fetchProjects(1)}
      />
    </div>
  );
}
