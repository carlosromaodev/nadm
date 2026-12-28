import { SocialMetricsGateway, type LookupResult, type LookupStart } from '../application/ports/social-metrics.gateway';
import type { SocialPlatform } from '../domain/social-account';
/** Sem contagens inventadas no desenvolvimento. Os testes podem fornecer fixtures. */
export class FakeSocialMetricsGateway extends SocialMetricsGateway {
  readonly available: boolean;
  readonly key = 'fake';
  readonly calls: string[] = [];
  constructor(private readonly fixtures: Partial<Record<SocialPlatform, bigint>> = {}) {
    super(); this.available = Object.keys(fixtures).length > 0;
  }
  /** Só sabe contar o que lhe deram: dizer o contrário enganava as capacidades. */
  supports(platform: SocialPlatform): boolean { return this.fixtures[platform] !== undefined; }
  async start(platform: SocialPlatform, url: string): Promise<LookupStart> { this.calls.push(url); return { snapshotId: `fake_${platform}` }; }
  async poll(platform: SocialPlatform): Promise<LookupResult> {
    const followers = this.fixtures[platform];
    return followers === undefined ? { status: 'FAILED', errorCode: 'NOT_CONFIGURED' } : { status: 'READY', followers };
  }
}
