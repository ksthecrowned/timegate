'use client'

import { useState } from 'react'
import FileUpload from '@/components/ui/FileUpload'
import ConfirmModal from '@/components/ui/ConfirmModal'
import StatusBadge from '@/components/ui/StatusBadge'
import { formatApiDate } from '@/lib/date-utils'
import { lightenPhoto } from '@/lib/photo'
import { addFaceSample, deleteFace, enrollFace } from '@/lib/timegate/face'
import { FormCard, secondaryBtnClass } from '@/components/timegate/ui'
import { HttpError } from '@/lib/http'

type Props = {
  employeeId: string
  employeeName: string
  hasFaceEmbedding?: boolean
  faceEnrolledAt?: string | null
  onSuccess?: () => void
  bare?: boolean
}

export default function FaceEnrollCard({
  employeeId,
  employeeName,
  hasFaceEmbedding = false,
  faceEnrolledAt,
  onSuccess,
  bare,
}: Props) {
  const [uploadKey, setUploadKey] = useState(0)
  const [replacing, setReplacing] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [lookAlike, setLookAlike] = useState<{ name: string; photo: File } | null>(null)
  const [success, setSuccess] = useState('')
  const [error, setError] = useState('')

  const adding = hasFaceEmbedding && !replacing

  function done(message: string) {
    setSuccess(message)
    setError('')
    setReplacing(false)
    setLookAlike(null)
    setUploadKey((k) => k + 1)
    onSuccess?.()
  }

  async function run(task: () => Promise<unknown>, message: string) {
    setSuccess('')
    try {
      await task()
      done(message)
    } catch (err) {
      setLookAlike(null)
      setError(err instanceof HttpError ? err.message : 'Enregistrement impossible.')
    }
  }

  return (
    <FormCard title="Visage" bare={bare}>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <StatusBadge status={hasFaceEmbedding ? 'Enregistré' : 'Non enregistré'} />
        {hasFaceEmbedding && faceEnrolledAt ? (
          <span className="text-xs text-gray-500 dark:text-neutral-400">
            Dernière photo le {formatApiDate(faceEnrolledAt)}
          </span>
        ) : null}
      </div>
      <p className="mb-4 text-sm text-gray-600 dark:text-neutral-400">
        {adding
          ? 'La borne hésite ? Ajoutez une deuxième photo de la même personne, prise près de la borne.'
          : 'Une photo de face, sans casquette ni lunettes sombres, avec une seule personne. Demandez son accord à l’employé avant.'}
      </p>
      {success ? (
        <p className="mb-4 rounded-lg border border-teal-200 bg-teal-50 p-3 text-sm text-teal-700 dark:border-teal-800 dark:bg-teal-900/20 dark:text-teal-400">
          {success}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="mb-4 text-sm text-red-600 dark:text-red-400">
          {error}
        </p>
      ) : null}
      <FileUpload
        key={uploadKey}
        accept={{ 'image/jpeg': ['.jpg', '.jpeg'], 'image/png': ['.png'], 'image/webp': ['.webp'] }}
        hint="Glissez une photo ici, ou choisissez-la. Sur téléphone, vous pouvez la prendre directement."
        uploadHandler={async (file, onProgress) => {
          setSuccess('')
          setError('')
          onProgress(15)
          const photo = await lightenPhoto(file)
          onProgress(40)
          try {
            await (adding ? addFaceSample(employeeId, photo) : enrollFace(employeeId, photo))
          } catch (err) {
            const looksLike =
              err instanceof HttpError && err.status === 409
                ? (err.body as { looksLike?: string } | null)?.looksLike
                : undefined
            if (looksLike) setLookAlike({ name: looksLike, photo })
            throw err instanceof HttpError ? err : new Error('Envoi impossible. Vérifiez votre connexion.')
          }
          onProgress(100)
          done(adding ? 'Photo ajoutée.' : 'Visage enregistré. L’employé peut pointer à la borne.')
        }}
      />
      {hasFaceEmbedding ? (
        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            className={secondaryBtnClass}
            onClick={() => {
              setReplacing((v) => !v)
              setUploadKey((k) => k + 1)
              setSuccess('')
              setError('')
            }}
          >
            {replacing ? 'Annuler le remplacement' : 'Remplacer le visage'}
          </button>
          <button type="button" className={secondaryBtnClass} onClick={() => setConfirmDelete(true)}>
            Supprimer le visage
          </button>
        </div>
      ) : null}

      <ConfirmModal
        open={confirmDelete}
        title="Supprimer le visage ?"
        message="La photo et l’empreinte sont effacées. L’employé devra pointer autrement : code PIN, badge ou QR code."
        confirmLabel="Supprimer"
        cancelLabel="Annuler"
        onConfirm={() => {
          setConfirmDelete(false)
          void run(() => deleteFace(employeeId), 'Visage supprimé.')
        }}
        onCancel={() => setConfirmDelete(false)}
      />
      <ConfirmModal
        open={lookAlike !== null}
        title="Est-ce la bonne personne ?"
        message={`Cette photo ressemble à ${lookAlike?.name ?? ''}, déjà enregistré. Continuez seulement si ${employeeName} est bien une autre personne. La borne pourra hésiter entre les deux : donnez-leur aussi un code PIN.`}
        confirmLabel="Ce sont deux personnes"
        cancelLabel="Changer de photo"
        danger={false}
        onConfirm={() => {
          const photo = lookAlike?.photo
          if (photo) void run(() => enrollFace(employeeId, photo, true), 'Visage enregistré.')
        }}
        onCancel={() => {
          setLookAlike(null)
          setUploadKey((k) => k + 1)
        }}
      />
    </FormCard>
  )
}
