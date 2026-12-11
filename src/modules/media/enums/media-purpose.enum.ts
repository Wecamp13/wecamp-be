export enum MediaPurpose {
  AVATAR = 'AVATAR',
  AVATAR_PET = 'AVATAR_PET',
  CLINIC_IMAGE = 'CLINIC_IMAGE',
}

export const MEDIA_PURPOSE_FOLDERS: Record<MediaPurpose, string> = {
  [MediaPurpose.AVATAR]: 'petcare/avatars',
  [MediaPurpose.AVATAR_PET]: 'petcare/pets',
  [MediaPurpose.CLINIC_IMAGE]: 'petcare/clinics',
};
