import sendMailv3 from './sendMailv3.js';
import { getPlatformConfigInternal } from './platformConfig.js';

function getPublicBaseUrl(cfg = null) {
  const url = cfg?.publicUrl || process.env.PUBLIC_URL || 'http://localhost:3000';
  return String(url).replace(/\/+$/, '');
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function getProjectEmailMeta(doc, publicUrl = getPublicBaseUrl()) {
  if (!doc) return { hasProject: false, projectLabel: '', projectCode: '', projectName: '', projectUrl: '', documentCategory: '' };
  const isParseObj = typeof doc.get === 'function';
  const proj = isParseObj ? doc.get('project') : doc.project;
  const documentCategory = isParseObj ? doc.get('documentCategory') || '' : doc.documentCategory || '';
  if (!proj) {
    return { hasProject: false, projectLabel: '', projectCode: '', projectName: '', projectUrl: '', documentCategory };
  }
  const isProjParse = typeof proj.get === 'function';
  const projId = isProjParse ? proj.id : proj.objectId;
  const projectName = (isProjParse ? proj.get('name') : proj.name) || '';
  const projectCode = (isProjParse ? proj.get('contractNumber') : proj.contractNumber) || '';
  if (!projId && !projectName) {
    return { hasProject: false, projectLabel: '', projectCode: '', projectName: '', projectUrl: '', documentCategory };
  }
  const projectLabel = `${projectCode ? `[${projectCode}] ` : ''}${projectName || 'Expediente'}`;
  const projectUrl = projId ? `${publicUrl}/projects/${projId}` : '';
  return { hasProject: true, projectLabel, projectCode, projectName, projectUrl, documentCategory };
}

export function buildProjectInfoEmailRows(doc, publicUrl = getPublicBaseUrl()) {
  const meta = getProjectEmailMeta(doc, publicUrl);
  if (!meta.hasProject) return '';
  const projHtml = meta.projectUrl
    ? `<a href='${meta.projectUrl}' target='_blank' style='color:#0b3c6d;font-weight:700;text-decoration:underline;'>${escapeHtml(meta.projectLabel)}</a>`
    : `<span style='font-weight:700;color:#0f172a;'>${escapeHtml(meta.projectLabel)}</span>`;
  let rows = `<tr><td style='padding:6px 0;width:130px;font-weight:600;color:#64748b;vertical-align:top;'>Proyecto:</td><td style='padding:6px 0;'>${projHtml}</td></tr>`;
  if (meta.documentCategory) {
    rows += `<tr><td style='padding:6px 0;width:130px;font-weight:600;color:#64748b;vertical-align:top;'>Categoría:</td><td style='padding:6px 0;font-weight:600;color:#0f172a;'>${escapeHtml(meta.documentCategory)}</td></tr>`;
  }
  return rows;
}

function buildProjectEmailLayout({
  title,
  headerColor = '#0b3c6d',
  platformName = process.env.PLATFORM_EMAIL_NAME || 'Firma Digital Brascuba',
  greeting = 'Estimado(a) usuario(a),',
  introHtml,
  sectionTitle = 'Detalles del Expediente',
  infoRowsHtml,
  ctaText,
  ctaUrl,
}) {
  return (
    "<html><head><meta http-equiv='Content-Type' content='text/html;charset=UTF-8' /></head>" +
    "<body style='margin:0;padding:0;background-color:#f4f6f9;font-family:-apple-system,BlinkMacSystemFont,\"Segoe UI\",Roboto,Helvetica,Arial,sans-serif;'>" +
    "<div style='background-color:#f4f6f9;padding:25px 15px;'>" +
    "<div style='background-color:#ffffff;border-radius:8px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,0.08);max-width:600px;margin:0 auto;border:1px solid #e5e7eb;'>" +
    `<div style='padding:20px 24px;background-color:${headerColor};'>` +
    `<h2 style='font-size:18px;margin:0;color:#ffffff;font-weight:600;letter-spacing:0.3px;'>${escapeHtml(title)}</h2>` +
    '</div>' +
    "<div style='padding:24px;color:#334155;font-size:14px;line-height:1.6;'>" +
    `<p style='margin-top:0;margin-bottom:14px;font-size:15px;color:#1e293b;'>${escapeHtml(greeting)}</p>` +
    `<p style='margin-top:0;margin-bottom:20px;'>${introHtml}</p>` +
    "<div style='background-color:#f8fafc;border:1px solid #e2e8f0;border-left:4px solid " +
    headerColor +
    ";border-radius:6px;padding:16px 18px;margin:20px 0;'>" +
    `<div style='font-size:11px;font-weight:700;color:${headerColor};text-transform:uppercase;letter-spacing:0.8px;margin-bottom:12px;border-bottom:1px solid #e2e8f0;padding-bottom:6px;'>${escapeHtml(sectionTitle)}</div>` +
    "<table style='width:100%;border-collapse:collapse;font-size:13px;color:#334155;'>" +
    infoRowsHtml +
    '</table>' +
    '</div>' +
    (ctaUrl
      ? `<div style='margin:28px 0 12px 0;text-align:center;'><a target='_blank' href='${ctaUrl}' style='display:inline-block;padding:12px 28px;background-color:${headerColor};color:#ffffff;text-decoration:none;border-radius:6px;font-weight:600;font-size:14px;'>${escapeHtml(ctaText || 'Ver Proyecto')}</a></div>`
      : '') +
    '</div></div>' +
    `<div><p style='padding:16px;color:#94a3b8;font-size:12px;text-align:center;margin:0;'>Mensaje automático generado por ${escapeHtml(platformName)}.</p></div>` +
    '</div></body></html>'
  );
}

async function sendEmailSafe({ to, subject, html }) {
  if (!to) return;
  try {
    await sendMailv3({
      params: {
        recipient: to,
        subject,
        html,
      },
    });
  } catch (err) {
    console.warn(`[ProjectNotifications] Error enviando correo a ${to}:`, err?.message || err);
  }
}

async function resolveUsersByIds(userIds = []) {
  const uniqueIds = [...new Set(userIds.filter(Boolean))];
  if (uniqueIds.length === 0) return {};

  const pointers = uniqueIds.map((id) => ({
    __type: 'Pointer',
    className: '_User',
    objectId: id,
  }));

  const extQ = new Parse.Query('contracts_Users');
  extQ.containedIn('UserId', pointers);
  extQ.notEqualTo('IsDisabled', true);
  extQ.select(['UserId', 'Name', 'Email']);
  const extList = await extQ.find({ useMasterKey: true });

  const map = {};
  extList.forEach((eu) => {
    const uid = eu.get('UserId')?.id;
    const email = (eu.get('Email') || '').trim();
    if (uid && email) {
      map[uid] = {
        userId: uid,
        name: eu.get('Name') || email,
        email,
      };
    }
  });

  // Fallback a _User para IDs faltantes
  const missingIds = uniqueIds.filter((id) => !map[id]);
  if (missingIds.length > 0) {
    const userQ = new Parse.Query('_User');
    userQ.containedIn('objectId', missingIds);
    userQ.select(['name', 'email', 'username']);
    const users = await userQ.find({ useMasterKey: true });
    users.forEach((u) => {
      const email = (u.get('email') || '').trim();
      if (email) {
        map[u.id] = {
          userId: u.id,
          name: u.get('name') || email,
          email,
        };
      }
    });
  }

  return map;
}

export async function notifyProjectMembersAdded({ project, addedUserIds = [], actorUserId }) {
  try {
    const cfg = await getPlatformConfigInternal();
    if (cfg?.notifications?.projectMemberAdded === false) return;

    const targets = addedUserIds.filter((id) => id && id !== actorUserId);
    if (targets.length === 0) return;

    const usersMap = await resolveUsersByIds([...targets, actorUserId].filter(Boolean));
    const actorName = usersMap[actorUserId]?.name || 'Un usuario';
    const projName = project.get('name') || 'Proyecto';
    const contractNumber = project.get('contractNumber') || '';
    const counterparty = project.get('counterparty') || '';
    const projLabel = `${contractNumber ? `[${contractNumber}] ` : ''}${projName}`;
    const projectUrl = `${getPublicBaseUrl(cfg)}/projects/${project.id}`;
    const platformName = cfg?.platformName || process.env.PLATFORM_EMAIL_NAME || 'Firma Digital Brascuba';
    const headerColor = cfg?.primaryColor || '#0b3c6d';

    const infoRowsHtml =
      `<tr><td style='padding:6px 0;width:130px;font-weight:600;color:#64748b;'>Proyecto:</td><td style='padding:6px 0;font-weight:700;color:#0f172a;'>${escapeHtml(projLabel)}</td></tr>` +
      (counterparty
        ? `<tr><td style='padding:6px 0;font-weight:600;color:#64748b;'>Contraparte:</td><td style='padding:6px 0;color:#334155;'>${escapeHtml(counterparty)}</td></tr>`
        : '') +
      `<tr><td style='padding:6px 0;font-weight:600;color:#64748b;'>Asignado por:</td><td style='padding:6px 0;color:#334155;'>${escapeHtml(actorName)}</td></tr>`;

    for (const uid of targets) {
      const targetUser = usersMap[uid];
      if (!targetUser?.email) continue;
      const html = buildProjectEmailLayout({
        title: 'Asignación a Proyecto Contractual',
        headerColor,
        platformName,
        greeting: `Hola ${targetUser.name},`,
        introHtml: `<strong>${escapeHtml(actorName)}</strong> te ha agregado como colaborador en el siguiente expediente contractual. Ya puedes consultar sus documentos y subir archivos para firma.`,
        infoRowsHtml,
        ctaText: 'Abrir Expediente',
        ctaUrl: projectUrl,
      });
      await sendEmailSafe({
        to: targetUser.email,
        subject: `[${platformName}] Te agregaron al proyecto ${projLabel}`,
        html,
      });
    }
  } catch (err) {
    console.warn('[ProjectNotifications] notifyProjectMembersAdded error:', err?.message || err);
  }
}

export async function notifyProjectDocumentAdded({ doc, project, actorUserId }) {
  try {
    const cfg = await getPlatformConfigInternal();
    if (cfg?.notifications?.projectDocumentAdded === false) return;

    const ownerId = project.get('CreatedBy')?.id;
    if (!ownerId || ownerId === actorUserId) return;

    const usersMap = await resolveUsersByIds([ownerId, actorUserId].filter(Boolean));
    const owner = usersMap[ownerId];
    if (!owner?.email) return;

    const actorName = usersMap[actorUserId]?.name || 'Un colaborador';
    const docName = doc.get('Name') || 'Documento';
    const docCode = doc.get('documentCode') || '';
    const docCategory = doc.get('documentCategory') || 'General';
    const projName = project.get('name') || 'Proyecto';
    const contractNumber = project.get('contractNumber') || '';
    const projLabel = `${contractNumber ? `[${contractNumber}] ` : ''}${projName}`;
    const projectUrl = `${getPublicBaseUrl(cfg)}/projects/${project.id}`;
    const platformName = cfg?.platformName || process.env.PLATFORM_EMAIL_NAME || 'Firma Digital Brascuba';
    const headerColor = cfg?.primaryColor || '#0b3c6d';

    const infoRowsHtml =
      `<tr><td style='padding:6px 0;width:130px;font-weight:600;color:#64748b;'>Proyecto:</td><td style='padding:6px 0;font-weight:700;color:#0f172a;'>${escapeHtml(projLabel)}</td></tr>` +
      `<tr><td style='padding:6px 0;font-weight:600;color:#64748b;'>Documento:</td><td style='padding:6px 0;font-weight:600;color:#0f172a;'>${docCode ? `[${escapeHtml(docCode)}] ` : ''}${escapeHtml(docName)}</td></tr>` +
      `<tr><td style='padding:6px 0;font-weight:600;color:#64748b;'>Categoría:</td><td style='padding:6px 0;color:#334155;'>${escapeHtml(docCategory)}</td></tr>` +
      `<tr><td style='padding:6px 0;font-weight:600;color:#64748b;'>Subido por:</td><td style='padding:6px 0;color:#334155;'>${escapeHtml(actorName)}</td></tr>`;

    const html = buildProjectEmailLayout({
      title: 'Nuevo Documento en tu Proyecto',
      headerColor,
      platformName,
      greeting: `Hola ${owner.name},`,
      introHtml: `<strong>${escapeHtml(actorName)}</strong> ha agregado un nuevo documento al expediente contractual que administras.`,
      infoRowsHtml,
      ctaText: 'Ver Expediente',
      ctaUrl: projectUrl,
    });

    await sendEmailSafe({
      to: owner.email,
      subject: `[${platformName}] Nuevo documento en ${projLabel}: "${docName}"`,
      html,
    });
  } catch (err) {
    console.warn('[ProjectNotifications] notifyProjectDocumentAdded error:', err?.message || err);
  }
}

export async function notifyProjectDocumentStatusChanged({ doc, project, eventType, declineReason = '' }) {
  try {
    const cfg = await getPlatformConfigInternal();
    if (cfg?.notifications?.projectDocumentStatusChanged === false) return;

    const ownerId = project.get('CreatedBy')?.id;
    if (!ownerId) return;

    const usersMap = await resolveUsersByIds([ownerId]);
    const owner = usersMap[ownerId];
    if (!owner?.email) return;

    const docName = doc.get('Name') || 'Documento';
    const docCode = doc.get('documentCode') || '';
    const docCategory = doc.get('documentCategory') || 'General';
    const projName = project.get('name') || 'Proyecto';
    const contractNumber = project.get('contractNumber') || '';
    const projLabel = `${contractNumber ? `[${contractNumber}] ` : ''}${projName}`;
    const projectUrl = `${getPublicBaseUrl(cfg)}/projects/${project.id}`;
    const platformName = cfg?.platformName || process.env.PLATFORM_EMAIL_NAME || 'Firma Digital Brascuba';

    const isDeclined = eventType === 'declined';
    const headerColor = isDeclined ? '#b91c1c' : '#047857';
    const title = isDeclined
      ? 'Documento Rechazado en Proyecto'
      : 'Documento Firmado Completo en Proyecto';
    const introHtml = isDeclined
      ? `Uno de los documentos de tu expediente contractual fue <strong>rechazado</strong>.`
      : `Uno de los documentos de tu expediente contractual ha completado todas sus firmas.`;

    const infoRowsHtml =
      `<tr><td style='padding:6px 0;width:130px;font-weight:600;color:#64748b;'>Proyecto:</td><td style='padding:6px 0;font-weight:700;color:#0f172a;'>${escapeHtml(projLabel)}</td></tr>` +
      `<tr><td style='padding:6px 0;font-weight:600;color:#64748b;'>Documento:</td><td style='padding:6px 0;font-weight:600;color:#0f172a;'>${docCode ? `[${escapeHtml(docCode)}] ` : ''}${escapeHtml(docName)}</td></tr>` +
      `<tr><td style='padding:6px 0;font-weight:600;color:#64748b;'>Categoría:</td><td style='padding:6px 0;color:#334155;'>${escapeHtml(docCategory)}</td></tr>` +
      (isDeclined && declineReason
        ? `<tr><td style='padding:6px 0;font-weight:600;color:#64748b;'>Motivo:</td><td style='padding:6px 0;color:#991b1b;'>${escapeHtml(declineReason)}</td></tr>`
        : '');

    const html = buildProjectEmailLayout({
      title,
      headerColor,
      platformName,
      greeting: `Hola ${owner.name},`,
      introHtml,
      infoRowsHtml,
      ctaText: 'Revisar Expediente',
      ctaUrl: projectUrl,
    });

    await sendEmailSafe({
      to: owner.email,
      subject: `[${platformName}] ${isDeclined ? 'Rechazado' : 'Firmado'} en ${projLabel}: "${docName}"`,
      html,
    });
  } catch (err) {
    console.warn('[ProjectNotifications] notifyProjectDocumentStatusChanged error:', err?.message || err);
  }
}

export async function notifyProject100PercentCompleted({ project, totalDocs }) {
  try {
    const cfg = await getPlatformConfigInternal();
    if (cfg?.notifications?.project100PercentCompleted === false) return;

    const ownerId = project.get('CreatedBy')?.id;
    const memberIds = (project.get('members') || []).map((m) => m.id).filter(Boolean);
    const allIds = [...new Set([ownerId, ...memberIds].filter(Boolean))];
    if (allIds.length === 0) return;

    const usersMap = await resolveUsersByIds(allIds);
    const projName = project.get('name') || 'Proyecto';
    const contractNumber = project.get('contractNumber') || '';
    const counterparty = project.get('counterparty') || '';
    const projLabel = `${contractNumber ? `[${contractNumber}] ` : ''}${projName}`;
    const projectUrl = `${getPublicBaseUrl(cfg)}/projects/${project.id}`;
    const platformName = cfg?.platformName || process.env.PLATFORM_EMAIL_NAME || 'Firma Digital Brascuba';

    const infoRowsHtml =
      `<tr><td style='padding:6px 0;width:130px;font-weight:600;color:#64748b;'>Proyecto:</td><td style='padding:6px 0;font-weight:700;color:#0f172a;'>${escapeHtml(projLabel)}</td></tr>` +
      (counterparty
        ? `<tr><td style='padding:6px 0;font-weight:600;color:#64748b;'>Contraparte:</td><td style='padding:6px 0;color:#334155;'>${escapeHtml(counterparty)}</td></tr>`
        : '') +
      `<tr><td style='padding:6px 0;font-weight:600;color:#64748b;'>Progreso:</td><td style='padding:6px 0;font-weight:700;color:#047857;'>${totalDocs}/${totalDocs} documentos firmados (100%)</td></tr>`;

    for (const uid of allIds) {
      const target = usersMap[uid];
      if (!target?.email) continue;
      const html = buildProjectEmailLayout({
        title: 'Expediente Contractual Completado al 100%',
        headerColor: '#047857',
        platformName,
        greeting: `Hola ${target.name},`,
        introHtml: `Todos los documentos del expediente contractual <strong>${escapeHtml(projLabel)}</strong> han sido firmados. Ya puedes descargar el paquete completo en formato .zip.`,
        infoRowsHtml,
        ctaText: 'Descargar Expediente',
        ctaUrl: projectUrl,
      });
      await sendEmailSafe({
        to: target.email,
        subject: `[${platformName}] Expediente al 100%: ${projLabel}`,
        html,
      });
    }
  } catch (err) {
    console.warn('[ProjectNotifications] notifyProject100PercentCompleted error:', err?.message || err);
  }
}
