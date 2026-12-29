import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  ForbiddenException,
  NotFoundException,
  Param,
  ParseFilePipeBuilder,
  Post,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FastifyFileInterceptor } from '../common/upload/fastify-file.interceptor';
import { UploadedBinaryFile } from '../common/upload/uploaded-binary-file.decorator';
import type { UploadedFile as UploadedBinary } from '../common/upload/uploaded-file';
import { ConfigService } from '@nestjs/config';
import { Employee, EmployeeStatus, Prisma, TimeGateUserRole } from '@prisma/client';
import { CurrentUser, JwtUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { OperationalAccessGuard } from '../common/guards/operational-access.guard';
import { requireCompanyId } from '../common/utils/company-scope.util';
import { DocIdPipe } from '../common/pipes/doc-id.pipe';
import { PrismaService } from '../prisma/prisma.service';
import { generateDocId } from '../common/utils/doc-id.util';
import { resolveFaceVerifyThreshold, SAME_PERSON_MIN_SIMILARITY } from './face-match.util';
import { FaceEmbeddingService } from './face-embedding.service';
import { CloudflareR2Service } from '../storage/cloudflare-r2.service';

@Controller('face')
@UseGuards(JwtAuthGuard, RolesGuard, OperationalAccessGuard)
export class FaceController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly embedding: FaceEmbeddingService,
    private readonly storage: CloudflareR2Service,
    private readonly config: ConfigService,
  ) {}

  @Post('enroll')
  @Roles(TimeGateUserRole.ADMIN)
  @UseInterceptors(FastifyFileInterceptor('photo', { limits: { fileSize: 12 * 1024 * 1024 } }))
  async enroll(
    @CurrentUser() user: JwtUser,
    @Body('employeeId', DocIdPipe) employeeId: string,
    @UploadedBinaryFile(
      new ParseFilePipeBuilder()
        .addMaxSizeValidator({ maxSize: 12 * 1024 * 1024 })
        .build({ fileIsRequired: true }),
    )
    file: UploadedBinary,
    @Body('confirmDifferent') confirmDifferent?: string,
  ) {
    const employee = await this.requireEmployee(user, employeeId);
    const vector = await this.embedding.embedForEnrollment(file.buffer);
    await this.assertNotSomeoneElse(employee, vector, confirmDifferent === 'true');
    const photoUrl = await this.storage.uploadEmployeePhoto({
      organizationId: employee.companyId,
      employeeId: employee.id,
      contentType: file.mimetype,
      buffer: file.buffer,
    });
    const updated = await this.prisma.employee.update({
      where: { id: employeeId },
      data: {
        faceEmbedding: vector,
        faceEnrolledAt: new Date(),
        // Nouveau visage : l'ancienne photo ne doit pas rester sur la fiche.
        faceEnrollmentPhoto: photoUrl,
      },
      select: { id: true, firstName: true, lastName: true, employeeName: true, faceEnrollmentPhoto: true },
    });
    if (employee.faceEnrollmentPhoto) {
      await this.storage.deleteByPublicUrl(employee.faceEnrollmentPhoto);
    }
    await this.audit(user, employee, 'FACE_ENROLLED');
    return {
      employee: {
        id: updated.id,
        firstName: updated.firstName ?? updated.employeeName,
        lastName: updated.lastName ?? '',
        photoUrl: updated.faceEnrollmentPhoto,
      },
      enrolled: true,
    };
  }

  @Post('add-face')
  @Roles(TimeGateUserRole.ADMIN)
  @UseInterceptors(FastifyFileInterceptor('photo', { limits: { fileSize: 12 * 1024 * 1024 } }))
  async addFace(
    @CurrentUser() user: JwtUser,
    @Body('employeeId', DocIdPipe) employeeId: string,
    @UploadedBinaryFile(
      new ParseFilePipeBuilder()
        .addMaxSizeValidator({ maxSize: 12 * 1024 * 1024 })
        .build({ fileIsRequired: true }),
    )
    file: UploadedBinary,
  ) {
    const employee = await this.requireEmployee(user, employeeId);
    const current = this.toVector(employee.faceEmbedding);
    if (!current) throw new BadRequestException('Aucun visage n’est enregistré pour cet employé');
    const incoming = await this.embedding.embedForEnrollment(file.buffer);
    // Mélanger deux personnes donnerait une fiche qui reconnaît les deux.
    if (this.embedding.cosineSimilarity(current, incoming) < SAME_PERSON_MIN_SIMILARITY) {
      throw new BadRequestException(
        'Cette photo ne ressemble pas au visage enregistré. Vérifiez la personne, ou remplacez le visage.',
      );
    }
    const merged = this.embedding.mergeEmbeddings(current, incoming);
    const updated = await this.prisma.employee.update({
      where: { id: employeeId },
      data: { faceEmbedding: merged, faceEnrolledAt: new Date() },
      select: { id: true, firstName: true, lastName: true, employeeName: true },
    });
    return {
      employee: {
        id: updated.id,
        firstName: updated.firstName ?? updated.employeeName,
        lastName: updated.lastName ?? '',
      },
      updatedEmbedding: true,
    };
  }

  /** À la demande de l'employé, à son départ, ou s'il choisit une autre façon de pointer. */
  @Delete(':employeeId')
  @Roles(TimeGateUserRole.ADMIN)
  async remove(@CurrentUser() user: JwtUser, @Param('employeeId', DocIdPipe) employeeId: string) {
    const employee = await this.requireEmployee(user, employeeId);
    await this.prisma.employee.update({
      where: { id: employee.id },
      data: { faceEmbedding: Prisma.DbNull, faceEnrolledAt: null, faceEnrollmentPhoto: null },
    });
    if (employee.faceEnrollmentPhoto) {
      await this.storage.deleteByPublicUrl(employee.faceEnrollmentPhoto);
    }
    await this.audit(user, employee, 'FACE_DELETED');
    return { id: employee.id, deleted: true };
  }

  private async requireEmployee(user: JwtUser, employeeId: string) {
    const employee = await this.prisma.employee.findUnique({ where: { id: employeeId } });
    if (!employee) throw new NotFoundException('Employé introuvable');
    if (employee.companyId !== requireCompanyId(user)) {
      throw new ForbiddenException('Cet employé appartient à une autre organisation');
    }
    return employee;
  }

  /**
   * Le même visage sur deux fiches bloque les deux à la borne. Des jumeaux ou de vrais sosies
   * restent possibles : l'administrateur confirme alors (`confirmDifferent`).
   */
  private async assertNotSomeoneElse(employee: Employee, vector: number[], confirmed: boolean) {
    if (confirmed) return;
    const threshold = resolveFaceVerifyThreshold(this.config.get('FACE_VERIFY_THRESHOLD'));
    const others = await this.prisma.employee.findMany({
      where: {
        companyId: employee.companyId,
        status: EmployeeStatus.ACTIVE,
        id: { not: employee.id },
        faceEmbedding: { not: Prisma.DbNull },
      },
      select: { id: true, employeeName: true, faceEmbedding: true },
    });
    let closest: { name: string; similarity: number } | null = null;
    for (const other of others) {
      const enrolled = this.toVector(other.faceEmbedding);
      if (!enrolled) continue;
      const similarity = this.embedding.cosineSimilarity(vector, enrolled);
      if (!closest || similarity > closest.similarity) closest = { name: other.employeeName, similarity };
    }
    if (closest && closest.similarity >= threshold) {
      throw new ConflictException({
        message: `Ce visage ressemble à celui de ${closest.name}, déjà enregistré.`,
        looksLike: closest.name,
      });
    }
  }

  private audit(user: JwtUser, employee: Employee, action: string) {
    return this.prisma.timeGateAuditLog.create({
      data: {
        id: generateDocId('AUD'),
        userId: user.sub,
        companyId: employee.companyId,
        action,
        entity: 'Employee',
        entityId: employee.id,
      },
    });
  }

  private toVector(value: unknown): number[] | null {
    if (!Array.isArray(value)) return null;
    const vector = value.filter((v): v is number => typeof v === 'number');
    return vector.length ? vector : null;
  }
}
