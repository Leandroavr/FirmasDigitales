import axios from 'axios';
import { MongoClient } from 'mongodb';
import { cloudServerUrl, serverAppId } from '../../Utils.js';

export const DEFAULT_PLATFORM_CONFIG = {
  platformName: 'Firma Digital Brascuba',
  primaryColor: '#0b3c6d',
  senderName: 'Firma Digital Brascuba',
  publicUrl: process.env.PUBLIC_URL || 'http://localhost:3000',
  logoUrl: '',
  faviconUrl: '',
  loginImageUrl: '',
  defaultExpirationDays: 15,
  defaultReminderDays: 5,
  projectCodeConfig: {
    enabled: true,
    prefix: 'PRJ',
    digits: 3,
    format: '{PREFIX}-{YEAR}-{NUM}',
    resetYearly: true,
  },
  documentTypes: [
    { name: 'Contrato internacional', prefix: 'CRT', digits: 2, format: '{PREFIX}{NUM}', resetYearly: false, active: true },
    { name: 'Contrato de prestación de servicios', prefix: 'CPS', digits: 2, format: '{PREFIX}{NUM}', resetYearly: false, active: true },
    { name: 'Acuerdo de confidencialidad (NDA)', prefix: 'NDA', digits: 2, format: '{PREFIX}{NUM}', resetYearly: false, active: true },
    { name: 'Poder notarial / Carta poder', prefix: 'POD', digits: 2, format: '{PREFIX}{NUM}', resetYearly: false, active: true },
    { name: 'Acta de entrega y recepción', prefix: 'ACT', digits: 2, format: '{PREFIX}{NUM}', resetYearly: false, active: true },
    { name: 'Memorando / Resolución', prefix: 'RES', digits: 2, format: '{PREFIX}{NUM}', resetYearly: false, active: true },
    { name: 'Otro', prefix: 'DOC', digits: 2, format: '{PREFIX}{NUM}', resetYearly: false, active: true },
  ],
  projectCategories: [
    { name: 'Contrato Principal', isChecklistRequired: true, active: true },
    { name: 'Anexo / Suplemento', isChecklistRequired: true, active: true },
    { name: 'Dictamen Jurídico', isChecklistRequired: true, active: true },
    { name: 'Aval Financiero', isChecklistRequired: true, active: true },
    { name: 'Ficha de Cliente / Proveedor', isChecklistRequired: true, active: true },
    { name: 'Otro Soporte', isChecklistRequired: false, active: true },
  ],
  notifications: {
    projectMemberAdded: true,
    projectDocumentAdded: true,
    projectDocumentStatusChanged: true,
    project100PercentCompleted: true,
  },
};

let cachedConfig = null;
let cacheTimestamp = 0;
const CACHE_TTL_MS = 30000;

let mongoClientPromise = null;
async function getMongoDb() {
  const uri = process.env.DATABASE_URI || process.env.MONGODB_URI || 'mongodb://localhost:27017/dev';
  if (!mongoClientPromise) {
    const client = new MongoClient(uri);
    mongoClientPromise = client.connect().catch((err) => {
      mongoClientPromise = null;
      throw err;
    });
  }
  const client = await mongoClientPromise;
  return client.db();
}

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

async function assertAdminOrSuperAdmin(user) {
  const email = (user?.email || '').toLowerCase().trim();
  if (email === 'admin@brascuba.cu') return true;
  const callerExt = await new Parse.Query('contracts_Users')
    .equalTo('UserId', { __type: 'Pointer', className: '_User', objectId: user.objectId })
    .select(['Email', 'isSuperAdmin', 'UserRole'])
    .first({ useMasterKey: true });

  const role = callerExt?.get('UserRole');
  const isSuper =
    (callerExt?.get('Email') || '').toLowerCase().trim() === 'admin@brascuba.cu' ||
    callerExt?.get('isSuperAdmin') === true;

  if (isSuper || role === 'contracts_Admin') {
    return true;
  }
  throw new Parse.Error(
    Parse.Error.OPERATION_FORBIDDEN,
    'Solo el Superadmin o Administrador General puede modificar la configuración de la plataforma.'
  );
}

export async function getPlatformConfigInternal() {
  const now = Date.now();
  if (cachedConfig && now - cacheTimestamp < CACHE_TTL_MS) {
    return cachedConfig;
  }
  try {
    const q = new Parse.Query('contracts_PlatformConfig');
    const doc = await q.first({ useMasterKey: true });
    if (doc) {
      const json = doc.toJSON();
      cachedConfig = {
        ...DEFAULT_PLATFORM_CONFIG,
        ...json,
        projectCodeConfig: {
          ...DEFAULT_PLATFORM_CONFIG.projectCodeConfig,
          ...(json.projectCodeConfig || {}),
        },
        notifications: {
          ...DEFAULT_PLATFORM_CONFIG.notifications,
          ...(json.notifications || {}),
        },
        documentTypes:
          Array.isArray(json.documentTypes) && json.documentTypes.length > 0
            ? json.documentTypes
            : DEFAULT_PLATFORM_CONFIG.documentTypes,
        projectCategories:
          Array.isArray(json.projectCategories) && json.projectCategories.length > 0
            ? json.projectCategories
            : DEFAULT_PLATFORM_CONFIG.projectCategories,
      };
      cacheTimestamp = now;
      return cachedConfig;
    }
  } catch (err) {
    console.warn('[PlatformConfig] Error leyendo configuración, usando defaults:', err?.message);
  }
  cachedConfig = { ...DEFAULT_PLATFORM_CONFIG };
  cacheTimestamp = now;
  return cachedConfig;
}

export async function getPlatformConfig() {
  return await getPlatformConfigInternal();
}

export async function updatePlatformConfig(request) {
  const user = await getAuthenticatedUser(request);
  await assertAdminOrSuperAdmin(user);

  const {
    platformName,
    primaryColor,
    senderName,
    publicUrl,
    logoUrl,
    faviconUrl,
    loginImageUrl,
    defaultExpirationDays,
    defaultReminderDays,
    projectCodeConfig,
    documentTypes,
    projectCategories,
    notifications,
  } = request.params || {};

  const q = new Parse.Query('contracts_PlatformConfig');
  let configObj = await q.first({ useMasterKey: true });
  if (!configObj) {
    const Cls = Parse.Object.extend('contracts_PlatformConfig');
    configObj = new Cls();
  }

  if (platformName !== undefined) configObj.set('platformName', String(platformName).trim() || DEFAULT_PLATFORM_CONFIG.platformName);
  if (primaryColor !== undefined) configObj.set('primaryColor', String(primaryColor).trim() || '#0b3c6d');
  if (senderName !== undefined) configObj.set('senderName', String(senderName).trim() || DEFAULT_PLATFORM_CONFIG.senderName);
  if (publicUrl !== undefined) configObj.set('publicUrl', String(publicUrl).trim());
  if (logoUrl !== undefined) configObj.set('logoUrl', String(logoUrl || '').trim());
  if (faviconUrl !== undefined) configObj.set('faviconUrl', String(faviconUrl || '').trim());
  if (loginImageUrl !== undefined) configObj.set('loginImageUrl', String(loginImageUrl || '').trim());
  if (defaultExpirationDays !== undefined) configObj.set('defaultExpirationDays', Math.max(1, parseInt(defaultExpirationDays, 10) || 15));
  if (defaultReminderDays !== undefined) configObj.set('defaultReminderDays', Math.max(1, parseInt(defaultReminderDays, 10) || 5));
  if (projectCodeConfig && typeof projectCodeConfig === 'object') configObj.set('projectCodeConfig', projectCodeConfig);
  if (Array.isArray(documentTypes)) configObj.set('documentTypes', documentTypes);
  if (Array.isArray(projectCategories)) configObj.set('projectCategories', projectCategories);
  if (notifications && typeof notifications === 'object') configObj.set('notifications', notifications);

  configObj.set('UpdatedBy', {
    __type: 'Pointer',
    className: '_User',
    objectId: user.objectId,
  });

  await configObj.save(null, { useMasterKey: true });
  cachedConfig = null;
  cacheTimestamp = 0;
  return await getPlatformConfigInternal();
}

function buildSequenceKey(prefix, resetYearly) {
  const cleanPrefix = (prefix || 'DOC').toUpperCase().replace(/[^A-Z0-9]/g, '') || 'DOC';
  if (resetYearly) {
    const year = new Date().getFullYear();
    return `${cleanPrefix}_${year}`;
  }
  return cleanPrefix;
}

function formatSequenceCode({ prefix, num, digits = 2, format = '{PREFIX}{NUM}' }) {
  const cleanPrefix = (prefix || 'DOC').toUpperCase().replace(/[^A-Z0-9]/g, '') || 'DOC';
  const year = String(new Date().getFullYear());
  const padded = String(num).padStart(Math.max(1, parseInt(digits, 10) || 2), '0');
  return (format || '{PREFIX}{NUM}')
    .replace(/\{PREFIX\}/g, cleanPrefix)
    .replace(/\{YEAR\}/g, year)
    .replace(/\{NUM\}/g, padded);
}

async function incrementAtomicSequence({ prefix, digits, format, resetYearly }) {
  const seqKey = buildSequenceKey(prefix, resetYearly);
  const db = await getMongoDb();
  const res = await db.collection('contracts_Sequence').findOneAndUpdate(
    { _id: seqKey },
    {
      $inc: { lastNumber: 1 },
      $set: {
        prefix: (prefix || 'DOC').toUpperCase(),
        resetYearly: Boolean(resetYearly),
        updatedAt: new Date(),
      },
      $setOnInsert: {
        createdAt: new Date(),
      },
    },
    { upsert: true, returnDocument: 'after' }
  );
  const doc = res?.value || res;
  const nextNum = doc?.lastNumber || 1;
  return formatSequenceCode({ prefix, num: nextNum, digits, format });
}

export async function generateNextDocumentCode(documentType) {
  try {
    const cfg = await getPlatformConfigInternal();
    const list = cfg.documentTypes || [];
    const matched =
      list.find((dt) => dt.name?.toLowerCase() === (documentType || '').toLowerCase()) ||
      list.find((dt) => dt.name === 'Otro') ||
      { prefix: 'DOC', digits: 2, format: '{PREFIX}{NUM}', resetYearly: false };

    return await incrementAtomicSequence({
      prefix: matched.prefix || 'DOC',
      digits: matched.digits || 2,
      format: matched.format || '{PREFIX}{NUM}',
      resetYearly: Boolean(matched.resetYearly),
    });
  } catch (err) {
    console.warn('[PlatformConfig] Error generando documentCode:', err?.message);
    return null;
  }
}

export async function generateNextProjectCode() {
  try {
    const cfg = await getPlatformConfigInternal();
    const pCfg = cfg.projectCodeConfig || DEFAULT_PLATFORM_CONFIG.projectCodeConfig;
    if (pCfg.enabled === false) return '';
    return await incrementAtomicSequence({
      prefix: pCfg.prefix || 'PRJ',
      digits: pCfg.digits || 3,
      format: pCfg.format || '{PREFIX}-{YEAR}-{NUM}',
      resetYearly: Boolean(pCfg.resetYearly),
    });
  } catch (err) {
    console.warn('[PlatformConfig] Error generando projectCode:', err?.message);
    return '';
  }
}

export async function getSequences(request) {
  const user = await getAuthenticatedUser(request);
  await assertAdminOrSuperAdmin(user);

  const cfg = await getPlatformConfigInternal();
  const db = await getMongoDb();
  const dbSeqs = await db.collection('contracts_Sequence').find({}).toArray();
  const seqMap = {};
  dbSeqs.forEach((s) => {
    seqMap[s._id] = s.lastNumber || 0;
  });

  const items = [];
  const pCfg = cfg.projectCodeConfig || DEFAULT_PLATFORM_CONFIG.projectCodeConfig;
  const projKey = buildSequenceKey(pCfg.prefix || 'PRJ', Boolean(pCfg.resetYearly));
  const projLast = seqMap[projKey] || 0;
  items.push({
    seqKey: projKey,
    label: 'Proyectos / Expedientes',
    prefix: pCfg.prefix || 'PRJ',
    digits: pCfg.digits || 3,
    format: pCfg.format || '{PREFIX}-{YEAR}-{NUM}',
    resetYearly: Boolean(pCfg.resetYearly),
    lastNumber: projLast,
    nextPreview: formatSequenceCode({
      prefix: pCfg.prefix || 'PRJ',
      num: projLast + 1,
      digits: pCfg.digits || 3,
      format: pCfg.format || '{PREFIX}-{YEAR}-{NUM}',
    }),
  });

  (cfg.documentTypes || []).forEach((dt) => {
    const key = buildSequenceKey(dt.prefix || 'DOC', Boolean(dt.resetYearly));
    const last = seqMap[key] || 0;
    items.push({
      seqKey: key,
      label: dt.name,
      prefix: dt.prefix || 'DOC',
      digits: dt.digits || 2,
      format: dt.format || '{PREFIX}{NUM}',
      resetYearly: Boolean(dt.resetYearly),
      lastNumber: last,
      nextPreview: formatSequenceCode({
        prefix: dt.prefix || 'DOC',
        num: last + 1,
        digits: dt.digits || 2,
        format: dt.format || '{PREFIX}{NUM}',
      }),
    });
  });

  return items;
}

export async function updateSequence(request) {
  const user = await getAuthenticatedUser(request);
  await assertAdminOrSuperAdmin(user);

  const { seqKey, lastNumber } = request.params || {};
  if (!seqKey) {
    throw new Parse.Error(Parse.Error.VALIDATION_ERROR, 'seqKey es requerido.');
  }
  const num = Math.max(0, parseInt(lastNumber, 10) || 0);
  const db = await getMongoDb();
  await db.collection('contracts_Sequence').updateOne(
    { _id: seqKey },
    {
      $set: { lastNumber: num, updatedAt: new Date() },
      $setOnInsert: { createdAt: new Date() },
    },
    { upsert: true }
  );
  return { success: true, seqKey, lastNumber: num };
}
