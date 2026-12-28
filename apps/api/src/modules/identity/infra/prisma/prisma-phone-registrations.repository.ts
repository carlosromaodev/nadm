import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '@/core/database/prisma.service';
import { clientFrom } from '@/core/database/prisma-transaction';
import type { TxContext } from '@/shared/application/transaction';
import { PhoneRegistrationsRepository, type PhoneRegistration } from '../../application/ports/phone-registration.repository';
@Injectable()
export class PrismaPhoneRegistrationsRepository extends PhoneRegistrationsRepository {
  constructor(private readonly prisma: PrismaService) { super(); }
  async lock(key: string, tx: TxContext) {
    // A função devolve void: executeRaw não tenta desserializar esse tipo no Prisma.
    await clientFrom(this.prisma, tx).$executeRaw(Prisma.sql`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`);
  }
  async find(id: string, tx: TxContext) {
    return await clientFrom(this.prisma, tx).phoneRegistration.findUnique({ where: { id } }) as PhoneRegistration | null;
  }
  async recent(phone: string, ipHash: string, since: Date, tx: TxContext) {
    return await clientFrom(this.prisma, tx).phoneRegistration.findMany({ where: { createdAt: { gte: since }, OR: [{ phone }, { ipHash }] } }) as PhoneRegistration[];
  }
  async supersede(phone: string, tx: TxContext) {
    await clientFrom(this.prisma, tx).phoneRegistration.updateMany({ where: { phone, status: { in: ['PENDING', 'SENT'] } }, data: { status: 'SUPERSEDED' } });
  }
  async save(row: PhoneRegistration, tx?: TxContext) {
    await clientFrom(this.prisma, tx).phoneRegistration.upsert({ where: { id: row.id }, create: row, update: row });
  }
  async markSent(id: string, status: 'SENT' | 'FAILED') {
    await this.prisma.phoneRegistration.updateMany({ where: { id, status: 'PENDING' }, data: { status } });
  }
}
