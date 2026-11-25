import axios from 'axios';
import { cloudServerUrl, serverAppId } from '../../Utils.js';
import { isUserAdmin } from '../adminHelper.js';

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

export async function getProjectUsers(request) {
  const user = await getAuthenticatedUser(request);
  const callerExt = await new Parse.Query('contracts_Users')
    .equalTo('UserId', { __type: 'Pointer', className: '_User', objectId: user.objectId })
    .first({ useMasterKey: true });

  const isCallerSuperAdmin =
    user.email === 'admin@brascuba.cu' ||
    callerExt?.get('Email') === 'admin@brascuba.cu' ||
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
      const email = (u.get('Email') || '').toLowerCase();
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
  const { name, contractNumber, counterparty, description, members } = request.params;

  if (!name || !name.trim()) {
    throw new Parse.Error(Parse.Error.VALIDATION_ERROR, 'El nombre del proyecto es obligatorio.');
  }

  const Project = Parse.Object.extend('contracts_Project');
  const project = new Project();

  project.set('name', name.trim());
  project.set('contractNumber', contractNumber ? contractNumber.trim() : '');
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
  return saved.toJSON();
}

export async function getProjects(request) {
  const user = await getAuthenticatedUser(request);
  const { status, search, limit = 50, skip = 0 } = request.params;
  const isAdmin = await isUserAdmin(user.email, user.objectId);

  const baseConditions = [];

  if (!isAdmin) {
    const userPointer = {
      __type: 'Pointer',
      className: '_User',
      objectId: user.objectId,
    };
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

  let finalQuery;
  if (baseConditions.length === 0) {
    finalQuery = new Parse.Query('contracts_Project');
  } else if (baseConditions.length === 1) {
    finalQuery = baseConditions[0];
  } else {
    finalQuery = Parse.Query.and(...baseConditions);
  }

  finalQuery.notEqualTo('IsArchive', true);
  if (status && status !== 'All') {
    finalQuery.equalTo('status', status);
  }

  finalQuery.include('CreatedBy');
  finalQuery.include('members');
  finalQuery.descending('createdAt');
  finalQuery.limit(limit);
  finalQuery.skip(skip);

  const projects = await finalQuery.find({ useMasterKey: true });
  return await attachProjectStats(projects);
}

async function attachProjectStats(projects) {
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
  docQuery.select(['project', 'IsCompleted', 'IsDeclined']);
  docQuery.limit(5000);
  const docs = await docQuery.find({ useMasterKey: true });

  const statsMap = {};
  docs.forEach((doc) => {
    const projId = doc.get('project')?.id;
    if (!projId) return;
    if (!statsMap[projId]) {
      statsMap[projId] = { totalDocs: 0, completedDocs: 0, declinedDocs: 0 };
    }
    statsMap[projId].totalDocs += 1;
    if (doc.get('IsCompleted') === true) statsMap[projId].completedDocs += 1;
    if (doc.get('IsDeclined') === true) statsMap[projId].declinedDocs += 1;
  });

  return projects.map((p) => {
    const json = p.toJSON();
    const st = statsMap[p.id] || { totalDocs: 0, completedDocs: 0, declinedDocs: 0 };
    return {
      ...json,
      stats: st,
    };
  });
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

  // Enriquecer nombres de miembros desde contracts_Users para tener siempre el nombre completo
  const memberUserIds = (project.get('members') || []).map((m) => ({
    __type: 'Pointer',
    className: '_User',
    objectId: m.id,
  }));

  const extUsersMap = {};
  if (memberUserIds.length > 0) {
    const extQ = new Parse.Query('contracts_Users');
    extQ.containedIn('UserId', memberUserIds);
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

  const projectJson = project.toJSON();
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
    documents: docs.map((d) => d.toJSON()),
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

  const isAdmin = await isUserAdmin(user.email, user.objectId);
  const isOwner = project.get('CreatedBy')?.id === user.objectId;

  if (!isAdmin && !isOwner) {
    throw new Parse.Error(Parse.Error.OPERATION_FORBIDDEN, 'Solo el creador o un administrador puede editar el proyecto.');
  }

  if (name !== undefined && name.trim()) project.set('name', name.trim());
  if (contractNumber !== undefined) project.set('contractNumber', contractNumber.trim());
  if (counterparty !== undefined) project.set('counterparty', counterparty.trim());
  if (description !== undefined) project.set('description', description.trim());
  if (status !== undefined) project.set('status', status);

  if (Array.isArray(members)) {
    const ownerId = project.get('CreatedBy')?.id || user.objectId;
    const memberIds = [...new Set([ownerId, ...members.filter(Boolean)])];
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

  const isAdmin = await isUserAdmin(user.email, user.objectId);
  const isOwner = project.get('CreatedBy')?.id === user.objectId;

  if (!isAdmin && !isOwner) {
    throw new Parse.Error(Parse.Error.OPERATION_FORBIDDEN, 'No tienes permiso para archivar este proyecto.');
  }

  project.set('IsArchive', true);
  await project.save(null, { useMasterKey: true });
  return { success: true };
}

export async function assignDocumentToProject(request) {
  const user = await getAuthenticatedUser(request);
  const { documentId, projectId, documentCategory } = request.params;

  if (!documentId) {
    throw new Parse.Error(Parse.Error.VALIDATION_ERROR, 'documentId es requerido.');
  }

  const doc = await new Parse.Query('contracts_Document').get(documentId, { useMasterKey: true });
  if (!doc) {
    throw new Parse.Error(Parse.Error.OBJECT_NOT_FOUND, 'Documento no encontrado.');
  }

  const isAdmin = await isUserAdmin(user.email, user.objectId);
  const isDocOwner = doc.get('CreatedBy')?.id === user.objectId;
  if (!isAdmin && !isDocOwner) {
    throw new Parse.Error(Parse.Error.OPERATION_FORBIDDEN, 'No tienes permiso para mover este documento.');
  }

  if (projectId) {
    doc.set('project', {
      __type: 'Pointer',
      className: 'contracts_Project',
      objectId: projectId,
    });
    if (documentCategory) doc.set('documentCategory', documentCategory);
  } else {
    doc.unset('project');
    doc.unset('documentCategory');
  }

  await doc.save(null, { useMasterKey: true });
  return { success: true };
}
