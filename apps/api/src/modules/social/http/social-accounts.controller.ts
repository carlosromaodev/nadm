import { Body, Controller, Delete, Get, Param, Post } from '@nestjs/common';
import { z } from 'zod';
import { CurrentUser } from '@/core/auth/current-user.decorator';
import type { AuthenticatedUser } from '@/core/auth/auth-context';
import { Public } from '@/core/auth/public.decorator';
import { ZodValidationPipe } from '@/core/http/zod-validation.pipe';
import { DisconnectSocialAccountUseCase, GetSocialCapabilitiesUseCase, ListSocialAccountsUseCase, PollSocialLookupUseCase, RequestSocialLookupUseCase } from '../application/use-cases/social-accounts.use-case';
import { SOCIAL_PLATFORMS, type SocialAccount, type SocialPlatform } from '../domain/social-account';
const platformSchema = z.enum(SOCIAL_PLATFORMS);
export const socialLookupSchema = z.object({ handle: z.string().trim().min(1).max(51) }).strict();
export function presentSocialAccount(account: SocialAccount, privateFields = false) {
  return { platform: account.platform, handle: account.handle, profileUrl: account.profileUrl, status: account.status,
    followers: account.followers?.toString() ?? null, collectedAt: account.collectedAt?.toISOString() ?? null,
    ...(privateFields ? { errorCode: account.errorCode } : {}) };
}
@Controller()
export class SocialAccountsController {
  constructor(private readonly list: ListSocialAccountsUseCase, private readonly request: RequestSocialLookupUseCase,
    private readonly poll: PollSocialLookupUseCase, private readonly disconnect: DisconnectSocialAccountUseCase,
    private readonly capabilities: GetSocialCapabilitiesUseCase) {}
  @Public()
  @Get('social/capabilities')
  availability() { return this.capabilities.execute(); }
  @Get('profiles/me/social-accounts')
  async mine(@CurrentUser() auth: AuthenticatedUser) {
    const result = await this.list.execute({ actorUserId: auth.userId });
    return {
      available: result.available,
      supportedPlatforms: result.supportedPlatforms,
      accounts: result.accounts.map(account => presentSocialAccount(account, true)),
    };
  }
  @Public()
  @Get('profiles/:handle/social-accounts')
  async publicAccounts(@Param('handle') handle: string) {
    const result = await this.list.execute({ handle });
    return { accounts: result.accounts.map(account => presentSocialAccount(account)) };
  }
  @Post('profiles/me/social-accounts/:platform/refresh')
  async refresh(@CurrentUser() auth: AuthenticatedUser, @Param('platform', new ZodValidationPipe(platformSchema)) platform: SocialPlatform,
    @Body(new ZodValidationPipe(socialLookupSchema)) body: z.infer<typeof socialLookupSchema>) {
    return presentSocialAccount(await this.request.execute(auth.userId, platform, body.handle), true);
  }
  @Post('profiles/me/social-accounts/:platform/poll')
  async progress(@CurrentUser() auth: AuthenticatedUser, @Param('platform', new ZodValidationPipe(platformSchema)) platform: SocialPlatform) {
    return presentSocialAccount(await this.poll.execute(auth.userId, platform), true);
  }
  @Delete('profiles/me/social-accounts/:platform')
  async remove(@CurrentUser() auth: AuthenticatedUser, @Param('platform', new ZodValidationPipe(platformSchema)) platform: SocialPlatform) {
    await this.disconnect.execute(auth.userId, platform); return { removed: true };
  }
}
