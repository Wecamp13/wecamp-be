// The subset of a multer memory-storage file the media service needs. Typing
// it locally avoids depending on the Express.Multer global namespace.
export interface UploadedImageFile {
  fieldname: string;
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}
