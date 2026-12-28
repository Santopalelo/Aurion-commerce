import request from 'supertest';
import app from '../src/app.js';
import User from '../src/models/auth/User.model.js';
import Store from '../src/models/tenant/Store.model.js';
import Role from '../src/models/auth/Role.model.js';
import { generateAccessToken } from '../src/utils/generateToken.js';
import { PERMISSIONS } from '../src/utils/permissions.js';

describe('Store Controller', () => {
  let user;
  let accessToken;

  beforeEach(async () => {
    user = await User.create({
      firstName: 'Store',
      lastName: 'Owner',
      email: 'storeowner@example.com',
      password: 'Password123',
    });
    accessToken = generateAccessToken(user._id);
  });

  describe('POST /api/v1/stores', () => {
    const validStore = {
      name: 'Test Store',
      description: 'A test store',
      currency: 'USD',
      language: 'en',
      timezone: 'UTC',
      business: {
        type: 'retail',
        category: 'fashion',
      },
      contact: {
        email: 'store@test.com',
        phone: '+1234567890',
      },
    };

    it('should create a new store', async () => {
      const res = await request(app)
        .post('/api/v1/stores')
        .set('Authorization', `Bearer ${accessToken}`)
        .send(validStore)
        .expect(201);

      expect(res.body.success).toBe(true);
      expect(res.body.data.store).toBeDefined();
      expect(res.body.data.store.name).toBe(validStore.name);
      expect(res.body.data.store.slug).toBeDefined();
      expect(res.body.data.store.orderPrefix).toBeDefined();
      expect(res.body.data.ownerRole).toBeDefined();
    });

    it('should generate unique slug from name', async () => {
      const res = await request(app)
        .post('/api/v1/stores')
        .set('Authorization', `Bearer ${accessToken}`)
        .send(validStore)
        .expect(201);

      expect(res.body.data.store.slug).toBe('test-store');
    });

    it('should generate order prefix', async () => {
      const res = await request(app)
        .post('/api/v1/stores')
        .set('Authorization', `Bearer ${accessToken}`)
        .send(validStore)
        .expect(201);

      expect(res.body.data.store.orderPrefix).toBeDefined();
      expect(res.body.data.store.orderPrefix.length).toBeGreaterThanOrEqual(3);
    });

    it('should allow custom order prefix', async () => {
      const res = await request(app)
        .post('/api/v1/stores')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ ...validStore, orderPrefix: 'TST' })
        .expect(201);

      expect(res.body.data.store.orderPrefix).toBe('TST');
    });

    it('should reject duplicate store for free plan', async () => {
      await request(app)
        .post('/api/v1/stores')
        .set('Authorization', `Bearer ${accessToken}`)
        .send(validStore)
        .expect(201);

      const res = await request(app)
        .post('/api/v1/stores')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ ...validStore, name: 'Another Store' })
        .expect(409);

      expect(res.body.success).toBe(false);
      expect(res.body.error).toBe('STORE_LIMIT_REACHED');
    });

    it('should require authentication', async () => {
      const res = await request(app)
        .post('/api/v1/stores')
        .send(validStore)
        .expect(401);

      expect(res.body.success).toBe(false);
    });

    it('should validate required fields', async () => {
      const res = await request(app)
        .post('/api/v1/stores')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({})
        .expect(400);

      expect(res.body.success).toBe(false);
      expect(res.body.error).toBe('VALIDATION_ERROR');
    });
  });

  describe('GET /api/v1/stores/my-store', () => {
    let store;

    beforeEach(async () => {
      store = await Store.create({
        name: 'Test Store',
        slug: 'test-store',
        owner: user._id,
        currency: 'USD',
        currencySymbol: '$',
        language: 'en',
        timezone: 'UTC',
        status: 'active',
        plan: 'free',
      });

      // Create Owner role
      const ownerRole = await Role.create({
        name: 'Owner',
        slug: 'owner',
        description: 'Full access to all store features and settings',
        store: store._id,
        isSystem: true,
        systemRoleType: 'owner',
        permissions: Object.values(PERMISSIONS),
        createdBy: user._id,
      });

      await User.findByIdAndUpdate(user._id, {
        $push: {
          storeAccess: {
            store: store._id,
            role: ownerRole._id,
            status: 'active',
            joinedAt: new Date(),
          },
        },
      });

      // Update accessToken with storeId
      accessToken = generateAccessToken(user._id, store._id);
    });

    it('should return current user store', async () => {
      const res = await request(app)
        .get('/api/v1/stores/my-store')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.store).toBeDefined();
    });
  });

  describe('PUT /api/v1/stores/my-store', () => {
    let store;

    beforeEach(async () => {
      store = await Store.create({
        name: 'Test Store',
        slug: 'test-store',
        owner: user._id,
        currency: 'USD',
        currencySymbol: '$',
        language: 'en',
        timezone: 'UTC',
        status: 'active',
        plan: 'free',
      });

      // Create Owner role
      const ownerRole = await Role.create({
        name: 'Owner',
        slug: 'owner',
        description: 'Full access to all store features and settings',
        store: store._id,
        isSystem: true,
        systemRoleType: 'owner',
        permissions: Object.values(PERMISSIONS),
        createdBy: user._id,
      });

      await User.findByIdAndUpdate(user._id, {
        $push: {
          storeAccess: {
            store: store._id,
            role: ownerRole._id,
            status: 'active',
            joinedAt: new Date(),
          },
        },
      });

      accessToken = generateAccessToken(user._id, store._id);
    });

    it('should update store details', async () => {
      const res = await request(app)
        .put('/api/v1/stores/my-store')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ name: 'Updated Store', description: 'New description' })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.store.name).toBe('Updated Store');
    });

    it('should update order prefix', async () => {
      const res = await request(app)
        .put('/api/v1/stores/my-store')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ orderPrefix: 'UPD' })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.store.orderPrefix).toBe('UPD');
    });
  });

  describe('GET /api/v1/stores/check-slug/:slug', () => {
    it('should check slug availability', async () => {
      const res = await request(app)
        .get('/api/v1/stores/check-slug/available-slug')
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.available).toBe(true);
    });

    it('should reject invalid slug format', async () => {
      const res = await request(app)
        .get('/api/v1/stores/check-slug/invalid slug!')
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.available).toBe(false);
    });
  });
});