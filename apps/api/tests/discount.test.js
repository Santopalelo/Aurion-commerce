import request from 'supertest';
import app from '../src/app.js';
import User from '../src/models/auth/User.model.js';
import Store from '../src/models/tenant/Store.model.js';
import Discount from '../src/models/marketing/Discount.model.js';
import Role from '../src/models/auth/Role.model.js';
import { generateAccessToken } from '../src/utils/generateToken.js';
import { PERMISSIONS } from '../src/utils/permissions.js';

describe('Discount Controller', () => {
  let user;
  let store;
  let accessToken;

  beforeEach(async () => {
    user = await User.create({
      firstName: 'Discount',
      lastName: 'Owner',
      email: 'discountowner@example.com',
      password: 'Password123',
    });
    store = await Store.create({
      name: 'Discount Store',
      slug: 'discount-store',
      owner: user._id,
      currency: 'USD',
      currencySymbol: '$',
      language: 'en',
      timezone: 'UTC',
      status: 'active',
      plan: 'free',
    });

    // Create Owner role with all permissions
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

    // Add user to store with Owner role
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

  describe('POST /api/v1/discounts', () => {
    it('should create a percentage discount', async () => {
      const res = await request(app)
        .post('/api/v1/discounts')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          code: 'SAVE20',
          title: 'Save 20%',
          type: 'percentage',
          value: 20,
        })
        .expect(201);

      expect(res.body.success).toBe(true);
      expect(res.body.data.discount.type).toBe('percentage');
      expect(res.body.data.discount.value).toBe(20);
    });

    it('should create a fixed amount discount', async () => {
      const res = await request(app)
        .post('/api/v1/discounts')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          code: 'SAVE10',
          title: 'Save $10',
          type: 'fixed_amount',
          value: 10,
        })
        .expect(201);

      expect(res.body.success).toBe(true);
      expect(res.body.data.discount.type).toBe('fixed_amount');
    });

    it('should create a free shipping discount', async () => {
      const res = await request(app)
        .post('/api/v1/discounts')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          code: 'FREESHIP',
          title: 'Free Shipping',
          type: 'free_shipping',
        })
        .expect(201);

      expect(res.body.success).toBe(true);
      expect(res.body.data.discount.type).toBe('free_shipping');
    });

    it('should create a buy_x_get_y discount', async () => {
      const res = await request(app)
        .post('/api/v1/discounts')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          code: 'BUY2GET1',
          title: 'Buy 2 Get 1 Free',
          type: 'buy_x_get_y',
          buyXGetY: {
            buyQuantity: 2,
            getQuantity: 1,
            getDiscountType: 'free',
            getDiscountValue: 100,
          },
        })
        .expect(201);

      expect(res.body.success).toBe(true);
      expect(res.body.data.discount.type).toBe('buy_x_get_y');
      expect(res.body.data.discount.buyXGetY.buyQuantity).toBe(2);
      expect(res.body.data.discount.buyXGetY.getQuantity).toBe(1);
    });

    it('should create discount with conditions', async () => {
      const res = await request(app)
        .post('/api/v1/discounts')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          code: 'VIP15',
          type: 'percentage',
          value: 15,
          conditions: {
            minimumOrderAmount: 100,
            minimumQuantity: 2,
            appliesTo: 'specific_products',
            customerEligibility: 'specific_customers',
          },
        })
        .expect(201);

      expect(res.body.success).toBe(true);
      expect(res.body.data.discount.conditions.minimumOrderAmount).toBe(100);
      expect(res.body.data.discount.conditions.appliesTo).toBe('specific_products');
      expect(res.body.data.discount.conditions.customerEligibility).toBe('specific_customers');
    });

    it('should reject duplicate code', async () => {
      await request(app)
        .post('/api/v1/discounts')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ code: 'DUPLICATE', type: 'percentage', value: 10 })
        .expect(201);

      const res = await request(app)
        .post('/api/v1/discounts')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ code: 'DUPLICATE', type: 'fixed_amount', value: 5 })
        .expect(409);

      expect(res.body.success).toBe(false);
      expect(res.body.error).toBe('DUPLICATE_CODE');
    });

    it('should require authentication', async () => {
      const res = await request(app)
        .post('/api/v1/discounts')
        .send({ code: 'TEST', type: 'percentage', value: 10 })
        .expect(401);

      expect(res.body.success).toBe(false);
    });
  });

  describe('GET /api/v1/discounts', () => {
    beforeEach(async () => {
      await Discount.create([
        { store: store._id, code: 'DISC1', type: 'percentage', value: 10, isActive: true },
        { store: store._id, code: 'DISC2', type: 'fixed_amount', value: 5, isActive: false },
        { store: store._id, code: 'DISC3', type: 'free_shipping', isActive: true },
      ]);
    });

    it('should list all discounts', async () => {
      const res = await request(app)
        .get('/api/v1/discounts')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.length).toBe(3);
    });

    it('should filter by isActive', async () => {
      const res = await request(app)
        .get('/api/v1/discounts?isActive=true')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      expect(res.body.data.length).toBe(2);
      expect(res.body.data.every(d => d.isActive)).toBe(true);
    });
  });

  describe('PUT /api/v1/discounts/:id', () => {
    let discount;

    beforeEach(async () => {
      discount = await Discount.create({
        store: store._id,
        code: 'UPDATEME',
        type: 'percentage',
        value: 10,
      });
    });

    it('should update discount', async () => {
      const res = await request(app)
        .put(`/api/v1/discounts/${discount._id}`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ value: 25, title: 'Updated Discount' })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.discount.value).toBe(25);
      expect(res.body.data.discount.title).toBe('Updated Discount');
    });

    it('should update buy_x_get_y fields', async () => {
      const res = await request(app)
        .put(`/api/v1/discounts/${discount._id}`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          type: 'buy_x_get_y',
          buyXGetY: {
            buyQuantity: 3,
            getQuantity: 1,
            getDiscountType: 'percentage',
            getDiscountValue: 50,
          },
        })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.discount.type).toBe('buy_x_get_y');
      expect(res.body.data.discount.buyXGetY.buyQuantity).toBe(3);
    });
  });

  describe('DELETE /api/v1/discounts/:id', () => {
    let discount;

    beforeEach(async () => {
      discount = await Discount.create({
        store: store._id,
        code: 'DELETEME',
        type: 'percentage',
        value: 10,
      });
    });

    it('should delete discount', async () => {
      const res = await request(app)
        .delete(`/api/v1/discounts/${discount._id}`)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      expect(res.body.success).toBe(true);

      const deleted = await Discount.findById(discount._id);
      expect(deleted).toBeNull();
    });
  });
});