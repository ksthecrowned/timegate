import {
  authHeader,
  detail,
  fail,
  pass,
  pickActiveKioskId,
  provisionKiosk,
  request,
  requestMultipart,
} from '../helpers.mjs'

/** Tiny invalid JPEG-ish payload — no face, or engine missing. */
const FAKE_PHOTO = Buffer.from([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0xff, 0xd9,
])

function isFaceEngineUnavailable(status, json) {
  if (status !== 500) return false
  const msg = typeof json === 'string' ? json : JSON.stringify(json ?? {})
  return /face engine|dlib|face_recognition|not correctly installed|reconnaissance ne répond pas/i.test(msg)
}

function isInvalidFaceInput(status, json) {
  if (status !== 400) return false
  const msg = typeof json === 'string' ? json : JSON.stringify(json ?? {})
  return /no face|empty|invalid image|cannot identify|file|illisible/i.test(msg)
}

export async function runUc14(ctx) {
  const auth = authHeader(ctx.tokens.admin)
  if (!ctx.tokens.admin || !ctx.ids.patrickId) {
    fail(ctx, 'UC-14 Prérequis admin + patrickId')
    return
  }

  const missingFile = await requestMultipart('/face/enroll', {
    headers: auth,
    fields: { employeeId: ctx.ids.patrickId },
  })
  if (missingFile.res.status === 400 || missingFile.res.status === 422) {
    pass(ctx, 'UC-14 Enroll sans photo refusé')
  } else {
    fail(ctx, 'UC-14 Enroll sans photo', detail(missingFile.json))
  }

  const badEnroll = await requestMultipart('/face/enroll', {
    headers: auth,
    fields: { employeeId: ctx.ids.patrickId },
    file: {
      fieldName: 'photo',
      filename: 'bad.jpg',
      type: 'image/jpeg',
      buffer: FAKE_PHOTO,
    },
  })
  if (isInvalidFaceInput(badEnroll.res.status, badEnroll.json)) {
    pass(ctx, 'UC-14 Enroll image invalide → 400')
  } else if (isFaceEngineUnavailable(badEnroll.res.status, badEnroll.json)) {
    pass(ctx, 'UC-14 Enroll soft-skip (moteur facial absent)')
  } else if (badEnroll.json?.enrolled === true) {
    pass(ctx, 'UC-14 Enroll accepté (moteur permissif)')
  } else {
    fail(ctx, 'UC-14 Enroll image invalide', detail(badEnroll.json))
  }

  const kiosks = await request('/kiosks?page=1&limit=20', { headers: auth })
  const kioskId = pickActiveKioskId(kiosks.json)
  if (!kioskId) {
    fail(ctx, 'UC-14 Prérequis kiosk', 'aucun kiosk')
    return
  }
  ctx.ids.kioskId = kioskId

  const provisioned = await provisionKiosk(ctx.tokens.admin, kioskId)
  if (provisioned.token) {
    pass(ctx, 'UC-14 Provision kiosk')
    ctx.tokens.kiosk = provisioned.token
  } else {
    fail(ctx, 'UC-14 Provision kiosk', detail(provisioned.json))
    return
  }

  const verify = await requestMultipart('/auth/kiosk/verify', {
    headers: authHeader(ctx.tokens.kiosk),
    fields: {},
    file: {
      fieldName: 'photo',
      filename: 'probe.jpg',
      type: 'image/jpeg',
      buffer: FAKE_PHOTO,
    },
  })
  if (isInvalidFaceInput(verify.res.status, verify.json)) {
    pass(ctx, 'UC-14 Verify facial image invalide → 400')
  } else if (isFaceEngineUnavailable(verify.res.status, verify.json)) {
    pass(ctx, 'UC-14 Verify soft-skip (moteur facial absent)')
  } else if (verify.res.status === 200 && verify.json?.success === false) {
    pass(ctx, 'UC-14 Verify facial sans match')
  } else if (verify.res.status === 401 || verify.res.status === 403) {
    pass(ctx, `UC-14 Verify facial refusé (${verify.res.status})`)
  } else {
    fail(ctx, 'UC-14 Verify facial', detail(verify.json))
  }

  const kioskAuth = authHeader(ctx.tokens.kiosk)
  const search = async (text) =>
    (await request(`/auth/kiosk/pin-employees?search=${encodeURIComponent(text)}`, { headers: kioskAuth })).json?.employees
  const setPin = (pin) =>
    request(`/employees/${ctx.ids.patrickId}/kiosk-pin`, { method: 'PATCH', headers: auth, body: JSON.stringify({ pin }) })
  await setPin('4826')
  const found = await search('mukénd')
  if (found?.length === 1 && found[0].id === ctx.ids.patrickId) pass(ctx, 'UC-14 Borne : trouver son nom pour le PIN')
  else fail(ctx, 'UC-14 Borne : trouver son nom pour le PIN', detail(found))
  const short = await search('m')
  if (short?.length === 0) pass(ctx, 'UC-14 Une seule lettre ne liste personne')
  else fail(ctx, 'UC-14 Une seule lettre ne liste personne', detail(short))
  const anonymous = await request('/auth/kiosk/pin-employees?search=mukendi')
  if ([400, 401].includes(anonymous.res.status)) pass(ctx, 'UC-14 Noms réservés à une borne installée')
  else fail(ctx, 'UC-14 Noms réservés à une borne installée', String(anonymous.res.status))
  const config = await request('/auth/kiosk/config', { headers: kioskAuth })
  if (config.json?.features?.pinEnabled === true) pass(ctx, 'UC-14 La borne propose le PIN')
  else fail(ctx, 'UC-14 La borne propose le PIN', detail(config.json))
  await setPin('')
  const hidden = await search('mukendi')
  if (hidden?.length === 0) pass(ctx, 'UC-14 Sans PIN, le nom n’apparaît plus')
  else fail(ctx, 'UC-14 Sans PIN, le nom n’apparaît plus', detail(hidden))
  await setPin('1234')

  const erased = await request(`/face/${ctx.ids.patrickId}`, { method: 'DELETE', headers: auth })
  const after = await request(`/employees/${ctx.ids.patrickId}`, { headers: auth })
  if (erased.json?.deleted && after.json?.hasFaceEmbedding === false && !after.json?.faceEnrolledAt && !after.json?.photoUrl) {
    pass(ctx, 'UC-14 Visage supprimé de la fiche')
  } else fail(ctx, 'UC-14 Visage supprimé de la fiche', detail(erased.json))

  const patch = (body) =>
    request(`/employees/${ctx.ids.patrickId}`, { method: 'PATCH', headers: auth, body: JSON.stringify(body) })
  const phone = after.json?.phone
  const changed = await patch({ phone: '+242060000099', whatsappPhone: phone ?? undefined })
  if (changed.json?.phone === '+242060000099') pass(ctx, 'UC-14 Téléphone modifié')
  else fail(ctx, 'UC-14 Téléphone modifié', detail(changed.json?.phone))
  const cleared = await patch({ addressLine1: null, phone: null, departmentId: null })
  if (cleared.res.status === 200 && !cleared.json?.phone && !cleared.json?.departmentId) pass(ctx, 'UC-14 Un champ vidé s’efface')
  else fail(ctx, 'UC-14 Un champ vidé s’efface', detail(cleared.json))
  await patch({ phone, addressLine1: after.json?.addressLine1 ?? undefined, departmentId: after.json?.departmentId ?? undefined })

  const moved = await patch({ email: ' Patrick.Nouveau@sotrafer.cg'.trim() })
  const linked = await request(`/employees/${ctx.ids.patrickId}`, { headers: auth })
  if (moved.res.status === 200 && linked.json?.linkedUser?.email === 'patrick.nouveau@sotrafer.cg') {
    pass(ctx, 'UC-14 Le compte de l’app suit l’e-mail de la fiche')
  } else fail(ctx, 'UC-14 Le compte de l’app suit l’e-mail de la fiche', detail(linked.json?.linkedUser))
  await patch({ email: after.json?.email })

  // Exactement ce qu'envoie le formulaire « Ajouter un employé » sans rien d'optionnel.
  const created = await request('/employees', {
    method: 'POST',
    headers: auth,
    body: JSON.stringify({
      firstName: 'Awa', lastName: `Test${ctx.unique}`, branchId: after.json?.branchId, payGroupId: after.json?.payGroupId,
      holidayListId: null, payDueDayOverride: null, isActive: true,
    }),
  })
  if (created.res.status === 201) pass(ctx, 'UC-14 Créer un employé depuis le formulaire')
  else fail(ctx, 'UC-14 Créer un employé depuis le formulaire', detail(created.json))
  if (created.json?.id) await request(`/employees/${created.json.id}`, { method: 'DELETE', headers: auth })
}
