import { http } from '@/lib/http'

export type FaceEnrollResult = {
  employee: {
    id: string
    firstName: string
    lastName: string
    photoUrl?: string | null
  }
  enrolled?: boolean
  updatedEmbedding?: boolean
}

export function enrollFace(
  employeeId: string,
  photo: File,
  confirmDifferent = false,
): Promise<FaceEnrollResult> {
  const body = new FormData()
  body.append('employeeId', employeeId)
  if (confirmDifferent) body.append('confirmDifferent', 'true')
  body.append('photo', photo)
  return http.post<FaceEnrollResult>('/face/enroll', body)
}

export function addFaceSample(employeeId: string, photo: File): Promise<FaceEnrollResult> {
  const body = new FormData()
  body.append('employeeId', employeeId)
  body.append('photo', photo)
  return http.post<FaceEnrollResult>('/face/add-face', body)
}

export function deleteFace(employeeId: string): Promise<{ id: string; deleted: boolean }> {
  return http.delete<{ id: string; deleted: boolean }>(`/face/${employeeId}`)
}
