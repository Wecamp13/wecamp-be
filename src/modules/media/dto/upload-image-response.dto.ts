import { ApiProperty } from '@nestjs/swagger';

export interface ImageKitUploadResult {
  url?: string;
  fileId?: string;
  filePath?: string;
  name?: string;
  size?: number;
  width?: number;
  height?: number;
  fileType?: string;
}

export class UploadImageResponseDto {
  @ApiProperty({
    example:
      'https://ik.imagekit.io/your_imagekit_id/booking-hotel/hotels/example.jpg',
  })
  url!: string;

  @ApiProperty({ example: 'imagekit-file-id', nullable: true })
  fileId?: string | null;

  @ApiProperty({
    example: '/booking-hotel/hotels/example.jpg',
    nullable: true,
  })
  filePath?: string | null;

  @ApiProperty({ example: 'example.jpg', nullable: true })
  name?: string | null;

  @ApiProperty({ example: 123456, nullable: true })
  size?: number | null;

  @ApiProperty({ example: 1200, nullable: true })
  width?: number | null;

  @ApiProperty({ example: 800, nullable: true })
  height?: number | null;

  @ApiProperty({ example: 'image', nullable: true })
  fileType?: string | null;

  static fromImageKit(result: ImageKitUploadResult): UploadImageResponseDto {
    if (!result.url) {
      throw new Error('ImageKit response is missing the file url');
    }

    return {
      url: result.url,
      fileId: result.fileId ?? null,
      filePath: result.filePath ?? null,
      name: result.name ?? null,
      size: result.size ?? null,
      width: result.width ?? null,
      height: result.height ?? null,
      fileType: result.fileType ?? null,
    };
  }
}
