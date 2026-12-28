import { Body, Controller, Patch, Post, Req } from '@nestjs/common';
import { CurrentUser } from '@/core/auth/current-user.decorator';
import type { AuthenticatedUser } from '@/core/auth/auth-context';
import type { Request } from 'express';
import { z } from 'zod';
import { Public } from '@/core/auth/public.decorator';
import { ZodValidationPipe } from '@/core/http/zod-validation.pipe';
import { CompletePhoneRegistrationUseCase, RequestRegistrationSmsUseCase, UpdateRegistrationNameUseCase } from '../application/use-cases/phone-registration.use-case';
export const requestRegistrationSmsSchema = z.object({ phone: z.string().trim().min(9).max(20) }).strict();
export const completePhoneRegistrationSchema = z.object({ challengeId: z.string().uuid(), code: z.string().regex(/^\d{6}$/),
  displayName: z.string().trim().min(2).max(80), role: z.enum(['BUYER', 'CREATOR']) }).strict();
const registrationNameSchema = z.object({ displayName: z.string().trim().min(2).max(80) }).strict();
@Controller('registration')
export class PhoneRegistrationController {
  constructor(private readonly requestSms: RequestRegistrationSmsUseCase, private readonly complete: CompletePhoneRegistrationUseCase, private readonly updateName: UpdateRegistrationNameUseCase) {}
  @Patch('account')
  rename(@CurrentUser() auth: AuthenticatedUser, @Body(new ZodValidationPipe(registrationNameSchema)) body: z.infer<typeof registrationNameSchema>) {
    return this.updateName.execute(auth.userId, body.displayName);
  }
  @Public()
  @Post('sms')
  request(@Body(new ZodValidationPipe(requestRegistrationSmsSchema)) body: z.infer<typeof requestRegistrationSmsSchema>, @Req() req: Request) {
    return this.requestSms.execute({ phone: body.phone, ip: req.ip ?? req.socket.remoteAddress ?? 'unknown' });
  }
  @Public()
  @Post('accounts')
  create(@Body(new ZodValidationPipe(completePhoneRegistrationSchema)) body: z.infer<typeof completePhoneRegistrationSchema>) {
    return this.complete.execute(body);
  }
}
