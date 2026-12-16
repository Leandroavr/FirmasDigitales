import axios from 'axios';
import { cloudServerUrl, serverAppId } from '../../Utils.js';
import { isUserAdmin } from '../adminHelper.js';
import deleteDocumentPermanent from './deleteDocumentPermanent.js';
import {
  notifyProjectMembersAdded,
  notifyProjectDocumentAdded,
  notifyProject100PercentCompleted,
} from './projectNotifications.js';
import {
  generateNextProjectCode,
  generateNextDocumentCode,
  buildProjectDocumentCode,
  getPlatformConfigInternal,
  getCategoriesForProjectType,
} from './platformConfig.js';

async function getAuthenticatedUser(request) {
  const sessionToken = request.headers['sessiontoken'] || request.headers['x-parse-session-token'];
  if (!sessionToken) {
    throw new Parse.Error(Parse.Error.INVALID_SESSION_TOKEN, 'Sesión no válida.');
  }
  const userRes = await axios.get(`${cloudServerUrl}/users/me`, {
    headers: {
      'X-Parse-Application-Id': serverAppId,
      'X-Parse-Session-Token': sessionToken,
    },
  });
  if (!userRes.data || !userRes.data.objectId) {
    throw new Parse.Error(Parse.Error.INVALID_SESSION_TOKEN, 'Usuario no autenticado.');
  }
  return userRes.data;
}

async function isSuperAdminUser(user) {
  const email = (user?.email || '').toLowerCase().trim();
  if (email === 'admin@brascuba.cu') return true;
  if (!user?.objectId) return false;
  const callerExt = await new Parse.Query('contracts_Users')
    .equalTo('UserId', { __type: 'Pointer', className: '_User', objectId: user.objectId })
    .select(['Email', 'isSuperAdmin'])
    .first({ useMasterKey: true });
  return (
    (callerExt?.get('Email') || '').toLowerCase().trim() === 'admin@brascuba.cu' ||
    callerExt?.get('isSuperAdmin') === true
  );
}

export async function getProjectUsers(request) {
  const user = await getAuthenticatedUser(request);
  const callerExt = await new Parse.Query('contracts_Users')
    .equalTo('UserId', { __type: 'Pointer', className: '_User', objectId: user.objectId })
    .first({ useMasterKey: true });

  const isCallerSuperAdmin =
    (user.email || '').toLowerCase().trim() === 'admin@brascuba.cu' ||
    (callerExt?.get('Email') || '').toLowerCase().trim() === 'admin@brascuba.cu' ||
    callerExt?.get('isSuperAdmin') === true;

  const query = new Parse.Query('contracts_Users');
  query.notEqualTo('IsDisabled', true);
  if (callerExt?.get('TenantId')) {
    query.equalTo('TenantId', callerExt.get('TenantId'));
  }
  query.include('UserId');
  query.ascending('Name');
  query.limit(500);

  const users = await query.find({ useMasterKey: true });
  return users
    .filter((u) => {
      if (!u.get('UserId')) return false;
      const email = (u.get('Email') || '').toLowerCase().trim();
      const isSuper = email === 'admin@brascuba.cu' || u.get('isSuperAdmin') === true;
      if (isSuper && !isCallerSuperAdmin) return false;
      return true;
    })
    .map((u) => ({
      userId: u.get('UserId').id,
      extUserId: u.id,
      name: u.get('Name') || u.get('Email') || 'Usuario',
      email: u.get('Email') || '',
      jobTitle: u.get('JobTitle') || '',
      department: u.get('Department') || '',
    }));
}

export async function createProject(request) {
  const user = await getAuthenticatedUser(request);
  const { name, contractNumber, projectType, counterparty, description, members } = request.params;

  if (!name || !name.trim()) {
    throw new Parse.Error(Parse.Error.VALIDATION_ERROR, 'El nombre del proyecto es obligatorio.');
  }

  const Project = Parse.Object.extend('contracts_Project');
  const project = new Project();

  project.set('name', name.trim());
  if (projectType) {
    project.set('projectType', String(projectType).trim());
  }
  const finalContractNumber = await generateNextProjectCode(projectType || '');
  project.set('contractNumber', finalContractNumber);
  project.set('counterparty', counterparty ? counterparty.trim() : '');
  project.set('description', description ? description.trim() : '');
  project.set('status', 'In_Progress');
  project.set('IsArchive', false);

  const ownerPointer = {
    __type: 'Pointer',
    className: '_User',
    objectId: user.objectId,
  };
  project.set('CreatedBy', ownerPointer);

  const memberIds = Array.isArray(members)
    ? [...new Set([user.objectId, ...members.filter(Boolean)])]
    : [user.objectId];

  project.set(
    'members',
    memberIds.map((id) => ({
      __type: 'Pointer',
      className: '_User',
      objectId: id,
    }))
  );

  const saved = await project.save(null, { useMasterKey: true });
  notifyProjectMembersAdded({
    project: saved,
    addedUserIds: memberIds,
    actorUserId: user.objectId,
  }).catch(() => {});
  return saved.toJSON();
}

function buildProjectsBaseQuery({ isAdmin, userObjectId, onlyMine, search }) {
  const baseConditions = [];
  const userPointer = {
    __type: 'Pointer',
    className: '_User',
    objectId: userObjectId,
  };

  if (onlyMine) {
    baseConditions.push(new Parse.Query('contracts_Project').equalTo('CreatedBy', userPointer));
  } else if (!isAdmin) {
    const qOwner = new Parse.Query('contracts_Project').equalTo('CreatedBy', userPointer);
    const qMember = new Parse.Query('contracts_Project').equalTo('members', userPointer);
    baseConditions.push(Parse.Query.or(qOwner, qMember));
  }

  if (search && search.trim()) {
    const regex = new RegExp(search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    const qName = new Parse.Query('contracts_Project').matches('name', regex);
    const qCode = new Parse.Query('contracts_Project').matches('contractNumber', regex);
    const qCounter = new Parse.Query('contracts_Project').matches('counterparty', regex);
    baseConditions.push(Parse.Query.or(qName, qCode, qCounter));
  }

  let q;
  if (baseConditions.length === 0) {
    q = new Parse.Query('contracts_Project');
  } else if (baseConditions.length === 1) {
    q = baseConditions[0];
  } else {
    q = Parse.Query.and(...baseConditions);
  }
  q.notEqualTo('IsArchive', true);
  return q;
}

export async function getProjects(request) {
  const user = await getAuthenticatedUser(request);
  const {
    status = 'All',
    search = '',
    onlyMine = false,
    page,
    limit = 20,
    skip = 0,
  } = request.params || {};

  const isAdmin = await isUserAdmin(user.email, user.objectId);
  const isSuperAdmin = await isSuperAdminUser(user);
  const isPaginated = page !== undefined && page !== null;
  const pageNum = isPaginated ? Math.max(1, parseInt(page, 10) || 1) : 1;
  const limitNum = Math.max(1, Math.min(100, parseInt(limit, 10) || 20));
  const skipNum = isPaginated ? (pageNum - 1) * limitNum : parseInt(skip, 10) || 0;

  const finalQuery = buildProjectsBaseQuery({
    isAdmin,
    userObjectId: user.objectId,
    onlyMine: Boolean(onlyMine),
    search,
  });

  if (status && status !== 'All') {
    finalQuery.equalTo('status', status);
  }

  finalQuery.include('CreatedBy');
  finalQuery.include('members');
  finalQuery.descending('createdAt');
  finalQuery.limit(limitNum);
  finalQuery.skip(skipNum);

  const projects = await finalQuery.find({ useMasterKey: true });
  const enriched = await attachProjectStats(projects, user.objectId, isSuperAdmin);

  if (!isPaginated) {
    return enriched;
  }

  // Conteos totales y por estado para pestañas y paginación
  const countFilterOpts = {
    isAdmin,
    userObjectId: user.objectId,
    onlyMine: Boolean(onlyMine),
    search,
  };

  const qAll = buildProjectsBaseQuery(countFilterOpts);
  const qDraft = buildProjectsBaseQuery(countFilterOpts).equalTo('status', 'Draft');
  const qInProgress = buildProjectsBaseQuery(countFilterOpts).equalTo('status', 'In_Progress');
  const qCompleted = buildProjectsBaseQuery(countFilterOpts).equalTo('status', 'Completed');
  const qFilteredTotal = buildProjectsBaseQuery(countFilterOpts);
  if (status && status !== 'All') {
    qFilteredTotal.equalTo('status', status);
  }

  const [allCount, draftCount, inProgressCount, completedCount, total] = await Promise.all([
    qAll.count({ useMasterKey: true }),
    qDraft.count({ useMasterKey: true }),
    qInProgress.count({ useMasterKey: true }),
    qCompleted.count({ useMasterKey: true }),
    qFilteredTotal.count({ useMasterKey: true }),
  ]);

  return {
    projects: enriched,
    total,
    page: pageNum,
    limit: limitNum,
    totalPages: Math.max(1, Math.ceil(total / limitNum)),
    counts: {
      all: allCount,
      Draft: draftCount,
      In_Progress: inProgressCount,
      Completed: completedCount,
    },
  };
}

async function attachProjectStats(projects, currentUserId, isSuperAdmin = false) {
  if (!projects || projects.length === 0) return [];

  const projectPointers = projects.map((p) => ({
    __type: 'Pointer',
    className: 'contracts_Project',
    objectId: p.id,
  }));

  const docQuery = new Parse.Query('contracts_Document');
  docQuery.containedIn('project', projectPointers);
  docQuery.notEqualTo('IsArchive', true);
  docQuery.notEqualTo('IsPurged', true);
  docQuery.select(['project', 'IsCompleted', 'IsDeclined', 'documentCategory']);
  docQuery.limit(5000);

  // Resolver nombres reales de propietarios desde contracts_Users
  const ownerIds = [...new Set(projects.map((p) => p.get('CreatedBy')?.id).filter(Boolean))];
  const ownerExtQuery =
    ownerIds.length > 0
      ? new Parse.Query('contracts_Users')
          .containedIn(
            'UserId',
            ownerIds.map((id) => ({ __type: 'Pointer', className: '_User', objectId: id }))
          )
          .select(['UserId', 'Name', 'Email'])
      : null;

  const [docs, ownerExtList, cfg] = await Promise.all([
    docQuery.find({ useMasterKey: true }),
    ownerExtQuery ? ownerExtQuery.find({ useMasterKey: true }) : Promise.resolve([]),
    getPlatformConfigInternal(),
  ]);

  const ownerNameMap = {};
  ownerExtList.forEach((eu) => {
    const uid = eu.get('UserId')?.id;
    if (uid) {
      ownerNameMap[uid] = eu.get('Name') || eu.get('Email');
    }
  });

  const statsMap = {};
  docs.forEach((doc) => {
    const projId = doc.get('project')?.id;
    if (!projId) return;
    if (!statsMap[projId]) {
      statsMap[projId] = { totalDocs: 0, completedDocs: 0, declinedDocs: 0, completedCats: new Set() };
    }
    statsMap[projId].totalDocs += 1;
    if (doc.get('IsCompleted') === true) {
      statsMap[projId].completedDocs += 1;
      const cat = doc.get('documentCategory');
      if (cat) statsMap[projId].completedCats.add(cat);
    }
    if (doc.get('IsDeclined') === true) statsMap[projId].declinedDocs += 1;
  });

  return projects.map((p) => {
    const json = p.toJSON();
    const st = statsMap[p.id] || { totalDocs: 0, completedDocs: 0, declinedDocs: 0, completedCats: new Set() };
    const activeCats = getCategoriesForProjectType(p.get('projectType') || '', cfg).filter(
      (c) => c.active !== false
    );
    const reqCats = activeCats.filter((c) => c.isRequired === true);
    const computedCompleted =
      reqCats.length > 0
        ? st.completedDocs > 0 && reqCats.every((c) => st.completedCats.has(c.name))
        : st.totalDocs > 0 && st.completedDocs === st.totalDocs;
    const computedStatus = computedCompleted ? 'Completed' : 'In_Progress';

    const ownerId = p.get('CreatedBy')?.id;
    const isOwner = ownerId === currentUserId;
    const ownerName =
      ownerNameMap[ownerId] ||
      json.CreatedBy?.name ||
      json.CreatedBy?.email ||
      json.CreatedBy?.username ||
      'Usuario';
    return {
      ...json,
      status: computedStatus,
      ownerName,
      isOwner,
      canManage: isOwner || isSuperAdmin,
      stats: st,
    };
  });
}

export async function syncProjectCompletionStatus(projectId, { triggerNotifications = true } = {}) {
  if (!projectId) return null;
  const project = await new Parse.Query('contracts_Project').get(projectId, { useMasterKey: true }).catch(() => null);
  if (!project || project.get('IsArchive')) return null;

  const cfg = await getPlatformConfigInternal();
  const activeCategories = getCategoriesForProjectType(project.get('projectType') || '', cfg).filter(
    (c) => c.active !== false
  );
  const requiredCategories = activeCategories.filter((c) => c.isRequired === true);

  const docsQ = new Parse.Query('contracts_Document');
  docsQ.equalTo('project', {
    __type: 'Pointer',
    className: 'contracts_Project',
    objectId: projectId,
  });
  docsQ.notEqualTo('IsArchive', true);
  docsQ.notEqualTo('IsPurged', true);
  docsQ.select(['IsCompleted', 'documentCategory']);
  docsQ.limit(1000);
  const docs = await docsQ.find({ useMasterKey: true });

  const hasAnyCompleted = docs.some((d) => d.get('IsCompleted') === true);
  const completedCategorySet = new Set(
    docs
      .filter((d) => d.get('IsCompleted') === true)
      .map((d) => d.get('documentCategory'))
      .filter(Boolean)
  );

  const missingRequiredCategories = requiredCategories
    .filter((c) => !completedCategorySet.has(c.name))
    .map((c) => c.name);

  const isComplete =
    requiredCategories.length > 0
      ? missingRequiredCategories.length === 0 && hasAnyCompleted
      : docs.length > 0 && docs.every((d) => d.get('IsCompleted') === true);

  const nextStatus = isComplete ? 'Completed' : 'In_Progress';
  const prevStatus = project.get('status') || 'In_Progress';
  if (prevStatus !== nextStatus) {
    project.set('status', nextStatus);
    await project.save(null, { useMasterKey: true });
    if (triggerNotifications && nextStatus === 'Completed') {
      notifyProject100PercentCompleted({ project, totalDocs: docs.length }).catch(() => {});
    }
  }

  return {
    status: nextStatus,
    projectCategories: activeCategories,
    requiredCategories: requiredCategories.map((c) => c.name),
    missingRequiredCategories,
    completedCategories: Array.from(completedCategorySet),
    canDownloadZip: isComplete && hasAnyCompleted,
  };
}

export async function getProjectById(request) {
  const user = await getAuthenticatedUser(request);
  const { projectId } = request.params;
  if (!projectId) {
    throw new Parse.Error(Parse.Error.VALIDATION_ERROR, 'projectId es requerido.');
  }

  const query = new Parse.Query('contracts_Project');
  query.include('CreatedBy');
  query.include('members');
  const project = await query.get(projectId, { useMasterKey: true });

  if (!project) {
    throw new Parse.Error(Parse.Error.OBJECT_NOT_FOUND, 'Proyecto no encontrado.');
  }

  const isAdmin = await isUserAdmin(user.email, user.objectId);
  const isOwner = project.get('CreatedBy')?.id === user.objectId;
  const isMember = (project.get('members') || []).some((m) => m.id === user.objectId);

  if (!isAdmin && !isOwner && !isMember) {
    throw new Parse.Error(Parse.Error.OPERATION_FORBIDDEN, 'No tienes permiso para ver este proyecto.');
  }

  const ownerId = project.get('CreatedBy')?.id;
  const userIdsToResolve = [
    ...new Set([ownerId, ...(project.get('members') || []).map((m) => m.id)].filter(Boolean)),
  ];

  const extUsersMap = {};
  if (userIdsToResolve.length > 0) {
    const extQ = new Parse.Query('contracts_Users');
    extQ.containedIn(
      'UserId',
      userIdsToResolve.map((uid) => ({ __type: 'Pointer', className: '_User', objectId: uid }))
    );
    extQ.select(['UserId', 'Name', 'Email', 'Department', 'JobTitle']);
    const extRes = await extQ.find({ useMasterKey: true });
    extRes.forEach((eu) => {
      const uid = eu.get('UserId')?.id;
      if (uid) {
        extUsersMap[uid] = {
          name: eu.get('Name'),
          email: eu.get('Email'),
          department: eu.get('Department'),
          jobTitle: eu.get('JobTitle'),
        };
      }
    });
  }

  // ContactBook IDs asociados al usuario actual para habilitar botón directo "Firmar"
  const userEmailLower = (user.email || '').toLowerCase().trim();
  const cbByUser = new Parse.Query('contracts_Contactbook').equalTo('UserId', {
    __type: 'Pointer',
    className: '_User',
    objectId: user.objectId,
  });
  const cbQueries = [cbByUser];
  if (userEmailLower) {
    cbQueries.push(new Parse.Query('contracts_Contactbook').equalTo('Email', userEmailLower));
    if (user.email && user.email !== userEmailLower) {
      cbQueries.push(new Parse.Query('contracts_Contactbook').equalTo('Email', user.email));
    }
  }
  const contactMatches = await Parse.Query.or(...cbQueries)
    .select(['objectId', 'Email'])
    .limit(50)
    .find({ useMasterKey: true });

  const currentUserContactIds = contactMatches.map((c) => c.id);

  const syncInfo = await syncProjectCompletionStatus(projectId, { triggerNotifications: false });

  const projectJson = project.toJSON();
  const isSuperAdmin = await isSuperAdminUser(user);
  projectJson.status = syncInfo?.status || projectJson.status || 'In_Progress';
  projectJson.projectCategories = syncInfo?.projectCategories || [];
  projectJson.requiredCategories = syncInfo?.requiredCategories || [];
  projectJson.missingRequiredCategories = syncInfo?.missingRequiredCategories || [];
  projectJson.completedCategories = syncInfo?.completedCategories || [];
  projectJson.canDownloadZip = Boolean(syncInfo?.canDownloadZip);
  projectJson.isOwner = isOwner;
  projectJson.canManage = isOwner || isSuperAdmin;
  projectJson.isSuperAdmin = isSuperAdmin;
  projectJson.currentUserId = user.objectId;
  projectJson.currentUserEmail = userEmailLower;
  projectJson.currentUserContactIds = currentUserContactIds;
  projectJson.ownerName =
    extUsersMap[ownerId]?.name ||
    projectJson.CreatedBy?.name ||
    projectJson.CreatedBy?.email ||
    'Usuario';

  projectJson.members = (projectJson.members || []).map((m) => ({
    ...m,
    displayName: extUsersMap[m.objectId]?.name || m.name || m.email || m.username || 'Usuario',
    department: extUsersMap[m.objectId]?.department || '',
  }));

  const docQuery = new Parse.Query('contracts_Document');
  docQuery.equalTo('project', {
    __type: 'Pointer',
    className: 'contracts_Project',
    objectId: projectId,
  });
  docQuery.notEqualTo('IsArchive', true);
  docQuery.notEqualTo('IsPurged', true);
  docQuery.include('CreatedBy');
  docQuery.include('Signers');
  docQuery.include('ExtUserPtr');
  docQuery.descending('createdAt');
  docQuery.limit(1000);

  const docs = await docQuery.find({ useMasterKey: true });

  return {
    project: projectJson,
    documents: docs.map((d) => {
      const dj = d.toJSON();
      const docOwnerId = d.get('CreatedBy')?.id || d.get('ExtUserPtr')?.get('UserId')?.id;
      return {
        ...dj,
        isDocCreator: Boolean(docOwnerId && docOwnerId === user.objectId),
      };
    }),
  };
}

export async function updateProject(request) {
  const user = await getAuthenticatedUser(request);
  const { projectId, name, contractNumber, counterparty, description, status, members } = request.params;

  if (!projectId) {
    throw new Parse.Error(Parse.Error.VALIDATION_ERROR, 'projectId es requerido.');
  }

  const query = new Parse.Query('contracts_Project');
  const project = await query.get(projectId, { useMasterKey: true });
  if (!project) {
    throw new Parse.Error(Parse.Error.OBJECT_NOT_FOUND, 'Proyecto no encontrado.');
  }

  const isOwner = project.get('CreatedBy')?.id === user.objectId;
  const isSuperAdmin = await isSuperAdminUser(user);

  if (!isOwner && !isSuperAdmin) {
    throw new Parse.Error(Parse.Error.OPERATION_FORBIDDEN, 'Solo el propietario del proyecto o el Superadmin puede editarlo.');
  }

  if (name !== undefined && name.trim()) project.set('name', name.trim());
  if (counterparty !== undefined) project.set('counterparty', counterparty.trim());
  if (description !== undefined) project.set('description', description.trim());
  // El estado del proyecto se gestiona únicamente de forma automática según categorías obligatorias.

  let newlyAddedMembers = [];
  if (Array.isArray(members)) {
    const prevMemberIds = new Set((project.get('members') || []).map((m) => m.id));
    const ownerId = project.get('CreatedBy')?.id || user.objectId;
    const memberIds = [...new Set([ownerId, ...members.filter(Boolean)])];
    newlyAddedMembers = memberIds.filter((id) => !prevMemberIds.has(id));
    project.set(
      'members',
      memberIds.map((id) => ({
        __type: 'Pointer',
        className: '_User',
        objectId: id,
      }))
    );
  }

  const saved = await project.save(null, { useMasterKey: true });
  if (newlyAddedMembers.length > 0) {
    notifyProjectMembersAdded({
      project: saved,
      addedUserIds: newlyAddedMembers,
      actorUserId: user.objectId,
    }).catch(() => {});
  }
  return saved.toJSON();
}

export async function deleteProject(request) {
  const user = await getAuthenticatedUser(request);
  const { projectId } = request.params;

  const query = new Parse.Query('contracts_Project');
  const project = await query.get(projectId, { useMasterKey: true });
  if (!project) {
    throw new Parse.Error(Parse.Error.OBJECT_NOT_FOUND, 'Proyecto no encontrado.');
  }

  const isOwner = project.get('CreatedBy')?.id === user.objectId;
  const isSuperAdmin = await isSuperAdminUser(user);
  if (!isOwner && !isSuperAdmin) {
    throw new Parse.Error(
      Parse.Error.OPERATION_FORBIDDEN,
      'Solo el propietario del proyecto o el Superadmin puede eliminarlo.'
    );
  }

  const docQuery = new Parse.Query('contracts_Document');
  docQuery.equalTo('project', {
    __type: 'Pointer',
    className: 'contracts_Project',
    objectId: projectId,
  });
  docQuery.limit(1000);
  const projectDocs = await docQuery.find({ useMasterKey: true });

  let purgedDocsCount = 0;
  for (const doc of projectDocs) {
    try {
      if (!doc.get('IsArchive')) {
        doc.set('IsArchive', true);
        await doc.save(null, { useMasterKey: true });
      }
      await deleteDocumentPermanent({
        params: { docId: doc.id },
        master: true,
      });
      purgedDocsCount += 1;
    } catch (docErr) {
      console.error(`[deleteProject] Error depurando documento ${doc.id}:`, docErr.message);
    }
  }

  await project.destroy({ useMasterKey: true });
  return { success: true, purgedDocsCount };
}

export async function getUnassignedDocuments(request) {
  const user = await getAuthenticatedUser(request);
  const isSuperAdmin = await isSuperAdminUser(user);

  const query = new Parse.Query('contracts_Document');
  if (!isSuperAdmin) {
    query.equalTo('CreatedBy', {
      __type: 'Pointer',
      className: '_User',
      objectId: user.objectId,
    });
  }
  query.doesNotExist('project');
  query.notEqualTo('Type', 'Folder');
  query.notEqualTo('IsArchive', true);
  query.notEqualTo('IsPurged', true);
  query.select(['Name', 'DocumentType', 'IsCompleted', 'IsDeclined', 'URL', 'SignedUrl', 'createdAt', 'CreatedBy']);
  query.descending('createdAt');
  query.limit(100);

  const docs = await query.find({ useMasterKey: true });
  return docs.map((d) => d.toJSON());
}

export async function assignDocumentToProject(request) {
  const user = await getAuthenticatedUser(request);
  const { documentId, projectId, documentCategory, documentType } = request.params;

  if (!documentId) {
    throw new Parse.Error(Parse.Error.VALIDATION_ERROR, 'documentId es requerido.');
  }

  const doc = await new Parse.Query('contracts_Document').get(documentId, { useMasterKey: true });
  if (!doc) {
    throw new Parse.Error(Parse.Error.OBJECT_NOT_FOUND, 'Documento no encontrado.');
  }

  const isSuperAdmin = await isSuperAdminUser(user);
  const isDocOwner = doc.get('CreatedBy')?.id === user.objectId;

  let isProjectOwner = false;
  const currentProjPtr = doc.get('project');
  if (currentProjPtr?.id) {
    const currentProj = await new Parse.Query('contracts_Project')
      .select(['CreatedBy'])
      .get(currentProjPtr.id, { useMasterKey: true })
      .catch(() => null);
    isProjectOwner = currentProj?.get('CreatedBy')?.id === user.objectId;
  }

  if (!isSuperAdmin && !isDocOwner && !isProjectOwner) {
    throw new Parse.Error(Parse.Error.OPERATION_FORBIDDEN, 'No tienes permiso para mover o desvincular este documento.');
  }

  if (projectId) {
    // Validar que el usuario tenga acceso al proyecto destino
    const targetProj = await new Parse.Query('contracts_Project')
      .get(projectId, { useMasterKey: true });
    if (!targetProj) {
      throw new Parse.Error(Parse.Error.OBJECT_NOT_FOUND, 'Proyecto destino no encontrado.');
    }
    const isTargetOwner = targetProj.get('CreatedBy')?.id === user.objectId;
    const isTargetMember = (targetProj.get('members') || []).some((m) => m.id === user.objectId);
    if (!isSuperAdmin && !isTargetOwner && !isTargetMember) {
      throw new Parse.Error(Parse.Error.OPERATION_FORBIDDEN, 'No eres colaborador de este proyecto.');
    }

    // Guardar el tipo y código previo si venía de documentos estándar
    if (!currentProjPtr?.id) {
      const prevDocType = doc.get('DocumentType');
      const prevDocCode = doc.get('documentCode');
      if (prevDocType) {
        doc.set('previousDocumentType', prevDocType);
      }
      if (prevDocCode) {
        doc.set('previousDocumentCode', prevDocCode);
      }
    }

    doc.set('project', {
      __type: 'Pointer',
      className: 'contracts_Project',
      objectId: projectId,
    });
    doc.unset('Folder');
    doc.unset('DocumentType');
    const finalCat = documentCategory || doc.get('documentCategory') || 'Contrato Principal';
    doc.set('documentCategory', finalCat);

    const projDocCode = await buildProjectDocumentCode({
      projectContractNumber: targetProj.get('contractNumber') || '',
      categoryName: finalCat,
      projectType: targetProj.get('projectType') || '',
    });
    if (projDocCode) {
      doc.set('documentCode', projDocCode);
    } else {
      doc.unset('documentCode');
    }

    await doc.save(null, { useMasterKey: true });
    await syncProjectCompletionStatus(projectId, { triggerNotifications: true });
    if (currentProjPtr?.id && currentProjPtr.id !== projectId) {
      await syncProjectCompletionStatus(currentProjPtr.id, { triggerNotifications: false });
    }
    notifyProjectDocumentAdded({
      doc,
      project: targetProj,
      actorUserId: user.objectId,
    }).catch(() => {});
    return { success: true };
  } else {
    const prevType = doc.get('previousDocumentType');
    const prevCode = doc.get('previousDocumentCode');
    const finalDocType = prevType || (documentType ? String(documentType).trim() : '');

    if (!finalDocType) {
      throw new Parse.Error(
        Parse.Error.VALIDATION_ERROR,
        'Este documento no tenía tipo estándar previo. Debes seleccionar un Tipo de Documento para desvincularlo.'
      );
    }

    doc.unset('project');
    doc.unset('documentCategory');
    doc.unset('previousDocumentType');
    doc.unset('previousDocumentCode');
    doc.set('DocumentType', finalDocType);

    if (prevType && prevCode) {
      doc.set('documentCode', prevCode);
    } else {
      const generatedCode = await generateNextDocumentCode(finalDocType);
      if (generatedCode) {
        doc.set('documentCode', generatedCode);
      } else {
        doc.unset('documentCode');
      }
    }

    await doc.save(null, { useMasterKey: true });
    if (currentProjPtr?.id) {
      await syncProjectCompletionStatus(currentProjPtr.id, { triggerNotifications: false });
    }
    return { success: true };
  }
}
