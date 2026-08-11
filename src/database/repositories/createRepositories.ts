import { SQLiteBindParams, SQLiteDatabase } from 'expo-sqlite';

import { getDatabase } from '../client';
import { SqliteProductionProfileSystemRepository } from './SqliteProductionProfileSystemRepository';
import { SqliteTemplateRepository } from './SqliteTemplateRepository';
import { FirestoreActivityLogRepository } from './FirestoreActivityLogRepository';
import { FirestoreCashTransactionRepository } from './FirestoreCashTransactionRepository';
import { FirestoreCustomerRepository } from './FirestoreCustomerRepository';
import { FirestoreDesignRepository } from './FirestoreDesignRepository';
import { FirestoreJobRepository } from './FirestoreJobRepository';
import { FirestorePaymentRepository } from './FirestorePaymentRepository';
import { FirestoreQuoteRepository } from './FirestoreQuoteRepository';
import { FirestoreStockRepository } from './FirestoreStockRepository';

function createDatabaseAdapter(database: SQLiteDatabase) {
  return {
    execAsync(sql: string) {
      return database.execAsync(sql);
    },
    runAsync(sql: string, params: unknown[] = []) {
      return database.runAsync(sql, params as SQLiteBindParams);
    },
    getFirstAsync<T>(sql: string, params: unknown[] = []) {
      return database.getFirstAsync<T>(sql, params as SQLiteBindParams);
    },
    getAllAsync<T>(sql: string, params: unknown[] = []) {
      return database.getAllAsync<T>(sql, params as SQLiteBindParams);
    },
  };
}

export async function createDesignRepository() {
  return new FirestoreDesignRepository();
}

export async function createActivityLogRepository() {
  return new FirestoreActivityLogRepository();
}

export async function createCashTransactionRepository() {
  return new FirestoreCashTransactionRepository();
}

export async function createJobRepository() {
  return new FirestoreJobRepository();
}

export async function createStockRepository() {
  return new FirestoreStockRepository();
}

export async function createCustomerRepository() {
  return new FirestoreCustomerRepository();
}

export async function createTemplateRepository() {
  return new SqliteTemplateRepository(createDatabaseAdapter(await getDatabase()));
}

export async function createQuoteRepository() {
  return new FirestoreQuoteRepository();
}

export async function createPaymentRepository() {
  return new FirestorePaymentRepository();
}

export async function createProductionProfileSystemRepository() {
  return new SqliteProductionProfileSystemRepository(createDatabaseAdapter(await getDatabase()));
}
