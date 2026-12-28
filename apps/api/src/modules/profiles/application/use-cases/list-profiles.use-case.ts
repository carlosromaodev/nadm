import { Injectable } from '@nestjs/common';
import { TransactionRunner } from '@/shared/application/transaction';
import { Clock } from '@/core/clock/clock';
import { derivedAvailability } from '../../domain/availability';
import { AvailabilityRepository } from '../ports/availability.repository';
import { OffersRepository, ProfilesRepository } from '../ports/profiles.repository';

@Injectable()
export class ListProfilesUseCase {
  constructor(
    private readonly transactions: TransactionRunner,
    private readonly profiles: ProfilesRepository,
    private readonly offers: OffersRepository,
    private readonly availability: AvailabilityRepository,
    private readonly clock: Clock,
  ) {}

  async execute(query = '') {
    return this.transactions.run(async (tx) => {
      const profiles = await this.profiles.listPublished(query.trim().slice(0, 80), tx);
      const now = this.clock.now();
      return Promise.all(profiles.map(async (profile) => ({
        // The discovery card and the public profile use the same read-only rule.
        profile: { ...profile, availabilityStatus: derivedAvailability(profile, await this.availability.hasBookableSlots(profile.id, now, tx)) },
        offers: await this.offers.listActiveByProfile(profile.id, tx),
      })));
    });
  }
}
