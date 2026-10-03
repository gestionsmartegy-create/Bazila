import type { MemoryCatalogRepo } from '../catalog/repo.js';
import { normalize, type ProductRecord } from '../catalog/repo.js';
import type { UsersRepo } from '../users/repo.js';
import type { MarketPrice, ProducerRepo, ProductDraftInput, ProductPatch } from './repo.js';

export class MemoryProducerRepo implements ProducerRepo {
  constructor(
    private readonly catalog: MemoryCatalogRepo,
    private readonly users: UsersRepo,
    public prices: MarketPrice[] = [],
  ) {}
  async listByProducer(producerId: string) {
    return this.catalog.products
      .filter((p) => p.producerId === producerId)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }
  async findOwned(id: string, producerId: string) {
    return this.catalog.products.find((p) => p.id === id && p.producerId === producerId) ?? null;
  }
  async createDraft(producerId: string, input: ProductDraftInput) {
    const u = await this.users.findById(producerId);
    const p: ProductRecord = {
      id: `p${this.catalog.products.length + 1}`,
      producerId,
      name: input.name,
      searchName: normalize(input.name),
      category: input.category,
      description: null,
      pricePerKg: 0,
      quantityKg: 0,
      minOrderKg: 1,
      deliveryAvailable: true,
      pickupAvailable: true,
      deliveryDelay: '24–48h',
      photoKeys: [],
      status: 'draft',
      ratingAvgX10: null,
      ratingCount: 0,
      createdAt: new Date(),
      producer: {
        id: producerId,
        firstName: u?.firstName ?? null,
        lastName: u?.lastName ?? null,
        region: (u?.region as ProductRecord['producer']['region']) ?? null,
        commune: u?.commune ?? null,
        isCertified: false,
        isVerified: u?.kycStatus === 'approved',
        memberSince: u?.createdAt ?? new Date(),
        avatarKey: u?.avatarKey ?? null,
      },
    };
    this.catalog.products.push(p);
    return p;
  }
  async update(id: string, producerId: string, patch: ProductPatch) {
    const p = await this.findOwned(id, producerId);
    if (!p) return null;
    Object.assign(p, patch);
    if (patch.name) p.searchName = normalize(patch.name);
    return p;
  }
  async listMarketPrices() {
    return this.prices;
  }
}
