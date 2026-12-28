import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { beforeAll, afterAll, beforeEach, afterEach } from 'vitest';

let mongoServer;

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create({
    replSet: { name: 'rs0', count: 1 },
  });
  const uri = mongoServer.getUri();
  await mongoose.connect(uri);
  
  // Wait for replica set to be ready
  await new Promise(resolve => setTimeout(resolve, 3000));
});

afterAll(async () => {
  await mongoose.connection.close();
  await mongoServer.stop();
});

beforeEach(async () => {
  // Clear all collections before each test
  const collections = mongoose.connection.collections;
  for (const key of Object.keys(collections)) {
    await collections[key].deleteMany({});
  }
});

afterEach(async () => {
  // Optional: additional cleanup
});