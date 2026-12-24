export default function reportJson(id, currentUserId, isAdmin = false, bossUserId = null) {
  const commanKeys = [
    'IsSignyourself',
    'URL',
    'Name',
    'documentCode',
    'Note',
    'SignedUrl',
    'AuditTrail',
    'Folder.Name',
    'project.name',
    'project.contractNumber',
    'documentCategory',
    'ExtUserPtr.Name',
    'ExtUserPtr.Email',
    'ExtUserPtr.DownloadFilenameFormat',
    'ExtUserPtr.Company',
    'ExtUserPtr.Phone',
    'Signers.Name',
    'Signers.Email',
    'Signers.Phone',
    'Placeholders',
    'TemplateId',
    'DocumentType',
    'TemplateId.DocumentType',
    'ExpiryDate',
    'SenderName',
    'SenderMail',
    'IsDeclined',
    'IsCompleted',
    'IsRevoked',
    'IsArchive',
    'CreatedBy',
  ];
  const inProgressKeys = [
    ...commanKeys,
    'AuditTrail.UserPtr',
    'SendMail',
    'RequestBody',
    'RequestSubject',
    'EmailEditorType',
    'ExtUserPtr.TenantId.RequestBody',
    'ExtUserPtr.TenantId.RequestSubject',
    'ExtUserPtr.TenantId.EmailEditorType',
    'DocSentAt',
  ];
  const filterKeys = [
    'TimeToCompleteDays',
    'AllowModifications',
    'IsEnableOTP',
    'IsTourEnabled',
    'NotifyOnSignatures',
    'RedirectUrl',
    'SendinOrder',
  ];
  const needYourSignKeys = [...commanKeys, 'Signers.UserId'];
  const userOrSigner = [
    { CreatedBy: { __type: 'Pointer', className: '_User', objectId: currentUserId } },
    {
      Signers: {
        $inQuery: {
          where: { UserId: { __type: 'Pointer', className: '_User', objectId: currentUserId } },
          className: 'contracts_Contactbook',
        },
      },
    },
  ];
  const effectiveBossId = bossUserId || currentUserId;
  const bossOrSigner = [
    { CreatedBy: { __type: 'Pointer', className: '_User', objectId: effectiveBossId } },
    {
      Signers: {
        $inQuery: {
          where: { UserId: { __type: 'Pointer', className: '_User', objectId: effectiveBossId } },
          className: 'contracts_Contactbook',
        },
      },
    },
  ];
  switch (id) {
    // Reportes del Jefe Inmediato (Supervisión y Gestión para Secretaria)
    case 'boss_need_your_sign':
      return {
        reportName: 'Firmas pendientes del Jefe',
        params: {
          Type: { $ne: 'Folder' },
          IsCompleted: { $ne: true },
          IsDeclined: { $ne: true },
          IsArchive: { $ne: true },
          IsSent: { $ne: false },
          SignedUrl: { $ne: null },
          ExpiryDate: { $gt: { __type: 'Date', iso: new Date().toISOString() } },
          Placeholders: { $ne: null },
          Signers: {
            $inQuery: {
              where: { UserId: { __type: 'Pointer', className: '_User', objectId: effectiveBossId } },
              className: 'contracts_Contactbook',
            },
          },
        },
        keys: [...needYourSignKeys, ...filterKeys],
      };
    case 'boss_delegated':
      return {
        reportName: 'Documentos por preparar',
        params: {
          Type: { $ne: 'Folder' },
          IsCompleted: { $ne: true },
          IsDeclined: { $ne: true },
          IsArchive: { $ne: true },
          $or: [
            { DelegationStatus: 'PENDING_PREPARATION' },
            { Status: 'Delegated' },
            { CreatedBy: { __type: 'Pointer', className: '_User', objectId: effectiveBossId }, SignedUrl: { $exists: false } },
          ],
        },
        keys: [...commanKeys, ...filterKeys, 'DelegationStatus', 'Status'],
      };
    case 'boss_in_progress':
      return {
        reportName: 'In-progress documents (Jefe)',
        params: {
          Type: { $ne: 'Folder' },
          SignedUrl: { $ne: null },
          Placeholders: { $ne: null },
          IsCompleted: { $ne: true },
          IsDeclined: { $ne: true },
          IsArchive: { $ne: true },
          IsSent: { $ne: false },
          $or: bossOrSigner,
          ExpiryDate: { $gt: { __type: 'Date', iso: new Date().toISOString() } },
        },
        keys: [...inProgressKeys, ...filterKeys],
      };
    case 'boss_completed':
      return {
        reportName: 'Completed Documents (Jefe)',
        params: {
          Type: { $ne: 'Folder' },
          IsCompleted: true,
          IsDeclined: { $ne: true },
          IsArchive: { $ne: true },
          $or: bossOrSigner,
        },
        keys: [...commanKeys, ...filterKeys, 'IsCompleted'],
      };
    case 'boss_declined':
      return {
        reportName: 'Declined Documents (Jefe)',
        params: {
          Type: null,
          IsArchive: { $ne: true },
          IsDeclined: true,
          $or: bossOrSigner,
        },
        keys: [...commanKeys, 'DeclineReason'],
      };
    case 'boss_expired':
      return {
        reportName: 'Expired Documents (Jefe)',
        params: {
          IsCompleted: { $ne: true },
          IsDeclined: { $ne: true },
          IsArchive: { $ne: true },
          Type: { $ne: 'Folder' },
          SignedUrl: { $ne: null },
          ExpiryDate: { $lt: { __type: 'Date', iso: new Date().toISOString() } },
          $or: bossOrSigner,
        },
        keys: [...commanKeys, ...filterKeys],
      };
    // draft documents report
    case 'ByHuevtCFY':
      return {
        reportName: 'Draft Documents',
        params: {
          Type: { $ne: 'Folder' },
          IsCompleted: { $ne: true },
          IsDeclined: { $ne: true },
          IsArchive: { $ne: true },
          $or: [{ SignedUrl: { $exists: false } }, { IsSent: false }],
          CreatedBy: { __type: 'Pointer', className: '_User', objectId: currentUserId },
          HiddenForUsers: { $ne: currentUserId },
        },
        keys: [...commanKeys, ...filterKeys],
      };
    // Need your sign report
    case '4Hhwbp482K':
      return {
        reportName: 'Need your sign',
        params: {
          Type: { $ne: 'Folder' },
          IsCompleted: { $ne: true },
          IsDeclined: { $ne: true },
          IsArchive: { $ne: true },
          IsSent: { $ne: false },
          SignedUrl: { $ne: null },
          ExpiryDate: { $gt: { __type: 'Date', iso: new Date().toISOString() } },
          Placeholders: { $ne: null },
          Signers: {
            $inQuery: {
              where: { UserId: { __type: 'Pointer', className: '_User', objectId: currentUserId } },
              className: 'contracts_Contactbook',
            },
          },
          HiddenForUsers: { $ne: currentUserId },
        },
        keys: [...needYourSignKeys, ...filterKeys],
      };
    // In progress report (Mis documentos)
    case '1MwEuxLEkF':
      return {
        reportName: 'In-progress documents',
        params: {
          Type: { $ne: 'Folder' },
          SignedUrl: { $ne: null },
          Placeholders: { $ne: null },
          IsCompleted: { $ne: true },
          IsDeclined: { $ne: true },
          IsArchive: { $ne: true },
          IsSent: { $ne: false },
          $or: userOrSigner,
          ExpiryDate: { $gt: { __type: 'Date', iso: new Date().toISOString() } },
          HiddenForUsers: { $ne: currentUserId },
        },
        keys: [...inProgressKeys, ...filterKeys],
      };
    // completed documents report (Mis documentos)
    case 'kQUoW4hUXz':
      return {
        reportName: 'Completed Documents',
        params: {
          Type: { $ne: 'Folder' },
          IsCompleted: true,
          IsDeclined: { $ne: true },
          IsArchive: { $ne: true },
          $or: userOrSigner,
          HiddenForUsers: { $ne: currentUserId },
        },
        keys: [...commanKeys, ...filterKeys, 'IsCompleted'],
      };
    //  declined documents report (Mis documentos)
    case 'UPr2Fm5WY3':
      return {
        reportName: 'Declined Documents',
        params: {
          Type: null,
          IsArchive: { $ne: true },
          IsDeclined: true,
          $or: userOrSigner,
          HiddenForUsers: { $ne: currentUserId },
        },
        keys: [...commanKeys, 'DeclineReason'],
      };
    //  Expired Documents report (Mis documentos)
    case 'zNqBHXHsYH':
      return {
        reportName: 'Expired Documents',
        params: {
          IsCompleted: { $ne: true },
          IsDeclined: { $ne: true },
          IsArchive: { $ne: true },
          Type: { $ne: 'Folder' },
          SignedUrl: { $ne: null },
          ExpiryDate: { $lt: { __type: 'Date', iso: new Date().toISOString() } },
          $or: userOrSigner,
          HiddenForUsers: { $ne: currentUserId },
        },
        keys: [...commanKeys, ...filterKeys],
      };
    // Documentos de otros usuarios (Solo para administradores)
    case 'other_in_progress':
      if (!isAdmin) return null;
      return {
        reportName: 'In-progress documents',
        params: {
          Type: { $ne: 'Folder' },
          SignedUrl: { $ne: null },
          Placeholders: { $ne: null },
          IsCompleted: { $ne: true },
          IsDeclined: { $ne: true },
          IsArchive: { $ne: true },
          IsSent: { $ne: false },
          CreatedBy: { $ne: { __type: 'Pointer', className: '_User', objectId: currentUserId } },
          ExpiryDate: { $gt: { __type: 'Date', iso: new Date().toISOString() } },
        },
        keys: [...inProgressKeys, ...filterKeys],
      };
    case 'other_completed':
      if (!isAdmin) return null;
      return {
        reportName: 'Completed Documents',
        params: {
          Type: { $ne: 'Folder' },
          IsCompleted: true,
          IsDeclined: { $ne: true },
          IsArchive: { $ne: true },
          CreatedBy: { $ne: { __type: 'Pointer', className: '_User', objectId: currentUserId } },
        },
        keys: [...commanKeys, ...filterKeys, 'IsCompleted'],
      };
    case 'other_drafts':
      if (!isAdmin) return null;
      return {
        reportName: 'Draft Documents',
        params: {
          Type: { $ne: 'Folder' },
          IsCompleted: { $ne: true },
          IsDeclined: { $ne: true },
          IsArchive: { $ne: true },
          $or: [{ SignedUrl: { $exists: false } }, { IsSent: false }],
          CreatedBy: { $ne: { __type: 'Pointer', className: '_User', objectId: currentUserId } },
        },
        keys: [...commanKeys, ...filterKeys],
      };
    case 'other_declined':
      if (!isAdmin) return null;
      return {
        reportName: 'Declined Documents',
        params: {
          Type: null,
          IsArchive: { $ne: true },
          IsDeclined: true,
          CreatedBy: { $ne: { __type: 'Pointer', className: '_User', objectId: currentUserId } },
        },
        keys: [...commanKeys, 'DeclineReason'],
      };
    case 'other_expired':
      if (!isAdmin) return null;
      return {
        reportName: 'Expired Documents',
        params: {
          IsCompleted: { $ne: true },
          IsDeclined: { $ne: true },
          IsArchive: { $ne: true },
          Type: { $ne: 'Folder' },
          SignedUrl: { $ne: null },
          ExpiryDate: { $lt: { __type: 'Date', iso: new Date().toISOString() } },
          CreatedBy: { $ne: { __type: 'Pointer', className: '_User', objectId: currentUserId } },
        },
        keys: [...commanKeys, ...filterKeys],
      };
    //  Recently sent for signatures report show on dashboard
    case 'd9k3UfYHBc':
      return {
        reportName: 'Recently sent for signatures',
        params: {
          Type: { $ne: 'Folder' },
          SignedUrl: { $ne: null },
          Placeholders: { $ne: null },
          IsCompleted: { $ne: true },
          IsDeclined: { $ne: true },
          IsArchive: { $ne: true },
          IsSent: { $ne: false },
          ...(isAdmin ? {} : { CreatedBy: { __type: 'Pointer', className: '_User', objectId: currentUserId } }),
          ExpiryDate: { $gt: { __type: 'Date', iso: new Date().toISOString() } },
        },
        keys: inProgressKeys,
      };
    //  Recent signature requests report show on dashboard
    case '5Go51Q7T8r':
      return {
        reportName: 'Recent signature requests',
        params: {
          Type: { $ne: 'Folder' },
          SignedUrl: { $ne: null },
          IsCompleted: { $ne: true },
          IsDeclined: { $ne: true },
          IsArchive: { $ne: true },
          IsSent: { $ne: false },
          ExpiryDate: { $gt: { __type: 'Date', iso: new Date().toISOString() } },
          Placeholders: { $ne: null },
          Signers: {
            $inQuery: {
              where: { UserId: { __type: 'Pointer', className: '_User', objectId: currentUserId } },
              className: 'contracts_Contactbook',
            },
          },
        },
        keys: needYourSignKeys,
      };
    // Drafts report show on dashboard
    case 'kC5mfynCi4':
      return {
        reportName: 'Drafts',
        params: {
          Type: { $ne: 'Folder' },
          IsCompleted: { $ne: true },
          IsDeclined: { $ne: true },
          IsArchive: { $ne: true },
          $or: [{ SignedUrl: { $exists: false } }, { IsSent: false }],
          CreatedBy: { __type: 'Pointer', className: '_User', objectId: currentUserId },
        },
        keys: commanKeys,
      };
    // contact book report
    case 'contacts':
      return {
        reportName: 'Contactbook',
        reportClass: 'contracts_Contactbook',
        params: {
          CreatedBy: { __type: 'Pointer', className: '_User', objectId: currentUserId },
          IsDeleted: { $ne: true },
        },
        keys: ['Name', 'Email', 'Phone', 'JobTitle', 'Company'],
      };
    // Templates report
    case '6TeaPr321t':
      return {
        reportName: 'Templates',
        reportClass: 'contracts_Template',
        params: { Type: { $ne: 'Folder' }, IsArchive: { $ne: true } },
        keys: [
          ...commanKeys,
          ...filterKeys,
          'IsPublic',
          'SharedWith.Name',
          'SendinOrder',
          'SignatureType',
          'NotifyOnSignatures',
        ],
      };
    default:
      return null;
  }
}

// Escape regex special characters. Copied from filterDocs.js
function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Applies searchTerm rules; combines existing access $or with search $or using $and.
 */
export function applySearch({ reportId, baseWhere, searchTerm }) {
  if (!searchTerm) return baseWhere;

  const escaped = escapeRegExp(searchTerm);
  const nameMatch = { Name: { $regex: `.*${escaped}.*`, $options: 'i' } };
  const emailMatch = { Email: { $regex: `.*${escaped}.*`, $options: 'i' } };

  if (reportId === 'contacts') {
    return { ...baseWhere, $or: [nameMatch, emailMatch] };
  }

  const searchOr = [
    nameMatch,
    { documentCode: { $regex: `.*${escaped}.*`, $options: 'i' } },
    { Signers: { $inQuery: { className: 'contracts_Contactbook', where: emailMatch } } },
  ];

  // If baseWhere already has an access-control $or, combine using $and
  if (baseWhere.$or) {
    const { $or: accessOr, ...rest } = baseWhere;
    return { ...rest, $and: [{ $or: accessOr }, { $or: searchOr }] };
  }

  return { ...baseWhere, $or: searchOr };
}
