import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { SweepSocialLookupsUseCase } from '../application/use-cases/sweep-social-lookups.use-case';

export const SOCIAL_LOOKUP_SWEEP_MS = Symbol('SOCIAL_LOOKUP_SWEEP_MS');

/**
 * O quarto agendador do sistema, com a mesma forma dos outros três: um
 * intervalo, uma passagem, sem estado próprio, e `0` para o desligar.
 *
 * O intervalo é curto porque é ele que decide quanto tempo um criador espera
 * pelo seu número — e porque acompanhar um snapshot já pago não custa nada.
 */
@Injectable()
export class SocialLookupScheduler implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(SocialLookupScheduler.name);
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    private readonly sweep: SweepSocialLookupsUseCase,
    @Inject(SOCIAL_LOOKUP_SWEEP_MS) private readonly intervalMs: number,
  ) {}

  onApplicationBootstrap(): void {
    if (this.intervalMs <= 0) {
      this.logger.log('Acompanhamento de consultas sociais desligado (intervalo 0).');
      return;
    }

    this.timer = setInterval(() => void this.run(), this.intervalMs);
    this.timer.unref();
  }

  onApplicationShutdown(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  private async run(): Promise<void> {
    if (this.running) return;

    this.running = true;

    try {
      const resultado = await this.sweep.execute();

      if (resultado.expired > 0) {
        this.logger.warn(`Consultas sociais expiradas: ${resultado.expired}.`);
      }
    } catch (error) {
      this.logger.error('O acompanhamento de consultas sociais falhou inteiro', error as Error);
    } finally {
      this.running = false;
    }
  }
}
