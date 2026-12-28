import request from 'supertest';
import app from '../src/app.js';
import mongoose from 'mongoose';
import User from '../src/models/auth/User.model.js';
import Store from '../src/models/tenant/Store.model.js';
import Order from '../src/models/orders/Order.model.js';
import Product from '../src/models/catalog/Product.model.js';
import Role from '../src/models/auth/Role.model.js';
import { generateAccessToken } from '../src/utils/generateToken.js';
import { PERMISSIONS } from '../src/utils/permissions.js';

describe('Order Controller', () => {
  let user;
  let store;
  let accessToken;

  beforeEach(async () => {
    user = await User.create({
      firstName: 'Order',
      lastName: 'Owner',
      email: 'orderowner@example.com',
      password: 'Password123',
    });
    store = await Store.create({
      name: 'Order Store',
      slug: 'order-store',
      owner: user._id,
      currency: 'USD',
      currencySymbol: '$',
      language: 'en',
      timezone: 'UTC',
      status: 'active',
      plan: 'free',
      orderPrefix: 'ORD',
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

  const validOrderData = (overrides = {}) => ({
    store: store._id,
    orderNumber: 'ORD-00001',
    customerSnapshot: {
      firstName: 'John',
      lastName: 'Doe',
      email: 'john@example.com',
      phone: '+1234567890',
    },
    isGuestOrder: false,
    items: [
      {
        title: 'Product 1',
        quantity: 2,
        price: 50,
        totalPrice: 100,
      },
    ],
    pricing: {
      subtotal: 100,
      discountAmount: 0,
      shippingCost: 5,
      taxAmount: 8,
      total: 113,
      currency: 'USD',
    },
    shippingAddress: {
      firstName: 'John',
      lastName: 'Doe',
      line1: '123 Main St',
      line2: '',
      city: 'New York',
      state: 'NY',
      country: 'US',
      zipCode: '10001',
      phone: '+1234567890',
    },
    billingAddress: {
      sameAsShipping: true,
    },
    status: 'delivered', // valid enum
    paymentStatus: 'paid',
    fulfillmentStatus: 'fulfilled',
    ...overrides,
  });

  describe('GET /api/v1/orders/stats/overview', () => {
    beforeEach(async () => {
      const now = new Date();
      const sixDaysAgo = new Date(now.getTime() - 6 * 24 * 60 * 60 * 1000);
      
      await Order.create([
        validOrderData({
          orderNumber: 'ORD-00001',
          createdAt: sixDaysAgo,
        }),
        validOrderData({
          orderNumber: 'ORD-00002',
          items: [{ title: 'Product 2', quantity: 1, price: 75, totalPrice: 75 }],
          pricing: { subtotal: 75, discountAmount: 0, shippingCost: 5, taxAmount: 6, total: 86, currency: 'USD' },
          createdAt: now,
        }),
      ]);
    });

    it('should return order stats for 30d period', async () => {
      const res = await request(app)
        .get('/api/v1/orders/stats/overview?period=30d')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.stats.totalOrders).toBe(2);
      expect(res.body.data.stats.totalRevenue).toBe(199);
      expect(res.body.data.stats.averageOrderValue).toBeCloseTo(99.5);
    });

    it('should return order stats for 7d period', async () => {
      const res = await request(app)
        .get('/api/v1/orders/stats/overview?period=7d')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.stats.totalOrders).toBe(2);
    });
  });

  describe('GET /api/v1/orders', () => {
    beforeEach(async () => {
      await Order.create([
        validOrderData({
          orderNumber: 'ORD-00001',
          paymentStatus: 'paid',
          status: 'delivered',
        }),
        validOrderData({
          orderNumber: 'ORD-00002',
          items: [{ title: 'Product 2', quantity: 2, price: 30, totalPrice: 60 }],
          pricing: { subtotal: 60, discountAmount: 0, shippingCost: 5, taxAmount: 4.8, total: 69.8, currency: 'USD' },
          paymentStatus: 'pending',
          status: 'pending',
        }),
      ]);
    });

    it('should list orders with pagination', async () => {
      const res = await request(app)
        .get('/api/v1/orders?page=1&limit=10')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.length).toBe(2);
      expect(res.body.meta.total).toBe(2);
    });

    it('should filter by status', async () => {
      const res = await request(app)
        .get('/api/v1/orders?status=delivered')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      expect(res.body.data.length).toBe(1);
      expect(res.body.data[0].status).toBe('delivered');
    });

    it('should filter by paymentStatus', async () => {
      const res = await request(app)
        .get('/api/v1/orders?paymentStatus=pending')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      expect(res.body.data.length).toBe(1);
      expect(res.body.data[0].paymentStatus).toBe('pending');
    });
  });

  describe('GET /api/v1/orders/:id', () => {
    let order;

    beforeEach(async () => {
      order = await Order.create(validOrderData());
    });

    it('should return single order', async () => {
      const res = await request(app)
        .get(`/api/v1/orders/${order._id}`)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.order.orderNumber).toBe('ORD-00001');
    });

    it('should return 404 for non-existent order', async () => {
      const fakeId = new mongoose.Types.ObjectId();
      const res = await request(app)
        .get(`/api/v1/orders/${fakeId}`)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(404);

      expect(res.body.success).toBe(false);
      expect(res.body.error).toBe('ORDER_NOT_FOUND');
    });
  });

  describe('PUT /api/v1/orders/:id/status', () => {
    let order;

    beforeEach(async () => {
      order = await Order.create(validOrderData({ status: 'pending' }));
    });

    it('should update order status', async () => {
      const res = await request(app)
        .put(`/api/v1/orders/${order._id}/status`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ status: 'processing', note: 'Started processing' })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.order.status).toBe('processing');
    });

    it('should add status to history', async () => {
      const res = await request(app)
        .put(`/api/v1/orders/${order._id}/status`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ status: 'shipped' })
        .expect(200);

      expect(res.body.data.order.statusHistory.length).toBeGreaterThan(0);
      expect(res.body.data.order.statusHistory[res.body.data.order.statusHistory.length - 1].to).toBe('shipped');
    });
  });
});