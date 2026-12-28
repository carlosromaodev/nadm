import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { PrismaClient } from '@prisma/client';
import { AppModule } from '@/app.module';
import { PrismaService } from '@/core/database/prisma.service';
import { DomainExceptionFilter } from '@/core/http/domain-exception.filter';
import { SocialMetricsGateway } from '@/modules/social/application/ports/social-metrics.gateway';
import { FakeSocialMetricsGateway } from '@/modules/social/infra/fake-social-metrics.gateway';
import { BUYER_ID, CREATOR_ID, seedFixtures } from './helpers/fixtures';
import { closeOwnerPrisma, resetDatabase } from './helpers/test-app';

describe('alcance social · Postgres e autorização HTTP', () => {
  let app: INestApplication, prisma: PrismaClient, profileId: string;
  const gateway = new FakeSocialMetricsGateway({ instagram: 1200n, facebook: 300n, tiktok: 0n });
  beforeAll(async () => {
    // Esta bateria nunca limpa uma base de desenvolvimento/produção.
    const database = new URL(process.env.DATABASE_URL!).pathname;
    if (!/^\/nadm_social_qa_\d+_\d+$/.test(database)) throw new Error('Usa npm run test:integrations:social: exige base descartável.');
    const module = await Test.createTestingModule({ imports: [AppModule] }).overrideProvider(SocialMetricsGateway).useValue(gateway).compile();
    app = module.createNestApplication(); app.setGlobalPrefix('api'); app.useGlobalFilters(new DomainExceptionFilter());
    await app.init(); prisma = app.get(PrismaService);
  });
  afterAll(async () => { await app?.close(); await closeOwnerPrisma(); });
  beforeEach(async () => { await resetDatabase(); profileId = (await seedFixtures(prisma)).creatorProfileId; gateway.calls.length = 0; });
  const refresh = (handle = '@criador', user = CREATOR_ID) => request(app.getHttpServer()).post('/api/profiles/me/social-accounts/instagram/refresh').set('X-Dev-User', user).send({ handle });
  it('consulta a disponibilidade antes de ter conta, sem expor configuração ou criar snapshots', async () => {
    await request(app.getHttpServer()).get('/api/social/capabilities').expect(200).expect(({ body }) => expect(body).toEqual({
      available: true, supportedPlatforms: ['instagram', 'tiktok', 'facebook'],
    }));
    expect(gateway.calls).toHaveLength(0); expect(await prisma.socialAccount.count()).toBe(0);
  });
  it('reserva concorrente faz só um trigger e acompanha até guardar seguidores', async () => {
    const responses = await Promise.all(Array.from({ length: 8 }, () => refresh()));
    expect(responses.every(response => response.status === 201)).toBe(true);
    expect(gateway.calls).toHaveLength(1); expect(await prisma.socialAccount.count()).toBe(1);
    const completed = await request(app.getHttpServer()).post('/api/profiles/me/social-accounts/instagram/poll').set('X-Dev-User', CREATOR_ID).expect(201);
    expect(completed.body).toMatchObject({ status: 'READY', followers: '1200', handle: 'criador' });
    const publicData = await request(app.getHttpServer()).get('/api/profiles/nelsonbeats/social-accounts').expect(200);
    expect(publicData.body.accounts[0]).toMatchObject({ followers: '1200' });
    for (const key of ['snapshotId', 'requestId', 'profileId', 'id', 'errorCode']) expect(publicData.body.accounts[0]).not.toHaveProperty(key);
  });
  it('reutiliza entre utilizadores apenas a medição pública recente do mesmo @', async () => {
    await refresh().expect(201);
    await request(app.getHttpServer()).post('/api/profiles/me/social-accounts/instagram/poll').set('X-Dev-User', CREATOR_ID).expect(201);

    const cached = await refresh('@criador', BUYER_ID).expect(201);
    expect(cached.body).toMatchObject({ status: 'READY', followers: '1200', handle: 'criador' });
    expect(gateway.calls).toHaveLength(1);
    const rows = await prisma.socialAccount.findMany({ where: { platform: 'instagram', handle: 'criador' } });
    expect(rows).toHaveLength(2);
    expect(new Set(rows.map(row => row.userId))).toEqual(new Set([CREATOR_ID, BUYER_ID]));
  });
  it('não permite outra pessoa nem contagens fornecidas pelo cliente', async () => {
    await request(app.getHttpServer()).post('/api/profiles/me/social-accounts/instagram/refresh').set('X-Dev-User', BUYER_ID).send({ handle: '@criador', userId: CREATOR_ID }).expect(400);
    await request(app.getHttpServer()).post('/api/profiles/me/social-accounts/instagram/refresh').send({ handle: '@criador' }).expect(401);
    await request(app.getHttpServer()).post('/api/profiles/me/social-accounts/instagram/refresh').set('X-Dev-User', CREATOR_ID).send({ handle: '@criador', followers: 99999 }).expect(400);
    expect(gateway.calls).toHaveLength(0);
  });
  it('permite trocar ou remover o @ sem reutilizar a contagem da conta anterior', async () => {
    await refresh().expect(201); await refresh('@outra.conta').expect(201);
    await request(app.getHttpServer()).delete('/api/profiles/me/social-accounts/instagram').set('X-Dev-User', CREATOR_ID).expect(200);
    await refresh('@outra.conta').expect(201);
    const publicData = await request(app.getHttpServer()).get('/api/profiles/nelsonbeats/social-accounts').expect(200);
    expect(publicData.body.accounts[0]).toMatchObject({ handle: 'outra.conta', status: 'PENDING', followers: null });
    expect(gateway.calls).toHaveLength(3);
  });
  it('ocultar o perfil esconde também as redes', async () => {
    await refresh().expect(201);
    await prisma.profile.update({ where: { id: profileId }, data: { settings: { publicVisible: false } } });
    await request(app.getHttpServer()).get('/api/profiles/nelsonbeats/social-accounts').expect(404);
    await request(app.getHttpServer()).get('/api/profiles/me/social-accounts').set('X-Dev-User', CREATOR_ID).expect(200);
  });
  it('a base de dados recusa contagens negativas e linhas sem data correspondente', async () => {
    await expect(prisma.socialAccount.create({ data: { profileId, userId: CREATOR_ID, platform: 'instagram', followers: -1n, collectedAt: new Date() } })).rejects.toThrow();
    await expect(prisma.socialAccount.create({ data: { profileId, userId: CREATOR_ID, platform: 'instagram', followers: 1n } })).rejects.toThrow();
  });
  it('verifica SMS, consulta Instagram sem perfil e conserva a mesma consulta depois de publicar', async () => {
    const challenge = await request(app.getHttpServer()).post('/api/registration/sms').send({ phone: '923444555' }).expect(201);
    expect(challenge.body).toMatchObject({ simulated: true, demoCode: expect.stringMatching(/^\d{6}$/) });
    const registration = { challengeId: challenge.body.challengeId, code: challenge.body.demoCode, displayName: 'Ana', role: 'CREATOR' };
    const verified = await request(app.getHttpServer()).post('/api/registration/accounts').send(registration).expect(201);
    const user = verified.body.userId;
    expect(verified.body.phoneVerified).toBe(false);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: user } })).verificationLevel).toBe('NONE');
    await request(app.getHttpServer()).post('/api/registration/accounts').send(registration).expect(422);
    await refresh('@novo.perfil', user).expect(201);
    expect(await prisma.profile.count({ where: { userId: user } })).toBe(0);
    const completed = await request(app.getHttpServer()).post('/api/profiles/me/social-accounts/instagram/poll').set('X-Dev-User', user).expect(201);
    expect(completed.body.followers).toBe('1200');
    await request(app.getHttpServer()).get('/api/profiles/novoperfil/social-accounts').expect(404);
    await request(app.getHttpServer()).post('/api/profiles').set('X-Dev-User', user).send({ handle: 'novoperfil', displayName: 'Ana' }).expect(201);
    const published = await request(app.getHttpServer()).get('/api/profiles/novoperfil/social-accounts').expect(200);
    expect(published.body.accounts[0].followers).toBe('1200');
    await refresh('@novo.perfil', user).expect(201);
    expect(gateway.calls).toHaveLength(1);
    await request(app.getHttpServer()).get('/api/profiles/me/social-accounts').set('X-Dev-User', BUYER_ID).expect(200).expect(({ body }) => expect(body.accounts).toEqual([]));
    await request(app.getHttpServer()).patch('/api/registration/account').set('X-Dev-User', user).send({ displayName: 'Ana Kiala' }).expect(200);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: user } })).displayName).toBe('Ana Kiala');
  });
  it('reserva um único SMS mesmo com pedidos concorrentes, e não aceita flags de verificação', async () => {
    const responses = await Promise.all(Array.from({ length: 5 }, () => request(app.getHttpServer()).post('/api/registration/sms').send({ phone: '923444555' })));
    expect(responses.filter(response => response.status === 201)).toHaveLength(1);
    expect(responses.filter(response => response.status === 422)).toHaveLength(4);
    expect(await prisma.phoneRegistration.count()).toBe(1);
    const challenge = responses.find(response => response.status === 201)!.body;
    await request(app.getHttpServer()).post('/api/registration/accounts').send({ challengeId: challenge.challengeId, code: challenge.demoCode, displayName: 'Ana', role: 'BUYER', phoneVerified: true }).expect(400);
    await request(app.getHttpServer()).patch('/api/registration/account').send({ displayName: 'Ana' }).expect(401);
  });
});
