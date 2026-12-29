// 합성 주문 전용. 같은 장비의 프로세스들이 하나의 임시 DB를 다시 열어 상태를 대조한다.
import { lstatSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { DAY, fields, requireValue, validateOffer, validateOrderId, validateOwner, verifyCallback } from './protocol.mjs';

const identity = ['orderId', 'buyerId', 'academyId', 'offerId', 'amount', 'currency', 'days', 'issuedAt'];
const optional = ['paymentKey', 'confirmKey', 'cancelKey', 'startsAt', 'endsAt', 'canceledAt'];
// rehearsal.mjs가 실제로 커밋하는 전이만 허용한다. 종결된 주문은 다시 열지 않는다.
const nextStates = {
  READY: ['CONFIRMING'], CONFIRMING: ['PAID', 'FAILED', 'CANCELED', 'REVIEW'],
  PAID: ['VERIFYING', 'CANCELING'], VERIFYING: ['PAID', 'CANCELED', 'REVIEW'],
  CANCELING: ['CANCELED', 'REVIEW'], CANCELED: [], FAILED: [], REVIEW: []
};
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const instant = n => Number.isSafeInteger(n) && Number.isFinite(new Date(n).getTime());

function validate(row, orderId) {
  requireValue(row && typeof row === 'object', 'INVALID_RECORD');
  fields(row, [...identity, 'status', 'revision', ...optional.filter(k => Object.hasOwn(row, k))], 'INVALID_RECORD');
  requireValue(row.orderId === orderId, 'INVALID_ORDER_ID');
  const { buyerId, academyId, offerId, amount, days, currency, status, paymentKey, startsAt, endsAt } = row;
  validateOwner({ role: 'owner', buyerId, academyId });
  validateOffer({ offerId, amount, currency, days });
  requireValue(instant(row.issuedAt) && instant(row.issuedAt + days * DAY) &&
    typeof status === 'string' && Object.hasOwn(nextStates, status) &&
    Number.isSafeInteger(row.revision) && row.revision > 0, 'INVALID_RECORD');
  if (status === 'READY') {
    requireValue(!optional.some(key => Object.hasOwn(row, key)), 'INVALID_RECORD');
    return;
  }
  verifyCallback({ orderId, amount, paymentKey });
  requireValue(typeof row.confirmKey === 'string' && uuid.test(row.confirmKey), 'INVALID_RECORD');
  if ('cancelKey' in row || status === 'CANCELING') {
    requireValue(['CANCELING', 'CANCELED', 'REVIEW'].includes(status) &&
      typeof row.cancelKey === 'string' && uuid.test(row.cancelKey) &&
      row.confirmKey !== row.cancelKey, 'INVALID_RECORD');
  }
  if ('startsAt' in row || 'endsAt' in row || ['PAID', 'VERIFYING', 'CANCELING'].includes(status)) {
    requireValue(!['CONFIRMING', 'FAILED'].includes(status) && instant(startsAt) && instant(endsAt) &&
      startsAt >= Math.floor(row.issuedAt / 1000) * 1000 && endsAt === startsAt + days * DAY, 'INVALID_RECORD');
  }
  requireValue(status === 'CANCELED' ? instant(row.canceledAt) &&
    row.canceledAt >= (startsAt ?? Math.floor(row.issuedAt / 1000) * 1000) : !('canceledAt' in row), 'INVALID_RECORD');
}

// 경로를 생략하면 새 임시 폴더를 만든다. 재시작은 이전에 반환한 directory로만 한다.
export function createSimulationStore(directory) {
  const root = resolve(tmpdir());
  const fresh = directory === undefined;
  requireValue(arguments.length <= 1 && !/^[/\\]{2}/.test(root), 'OFFLINE_ONLY');
  if (fresh) directory = mkdtempSync(join(root, 'md-toss-sim-'));
  requireValue(typeof directory === 'string' && directory === resolve(directory) && dirname(directory) === root &&
    /^md-toss-sim-[A-Za-z0-9]{6}$/.test(basename(directory)) &&
    lstatSync(directory, {throwIfNoEntry:false})?.isDirectory(), 'OFFLINE_ONLY');
  const file = join(directory, 'orders.sqlite');
  const stat = lstatSync(file, {throwIfNoEntry:false});
  requireValue(fresh ? !stat : stat?.isFile() && stat.nlink === 1, 'INVALID_SIMULATION');

  const db = new DatabaseSync(file);
  let read, bound, write;
  try {
    db.exec('PRAGMA busy_timeout=5000; PRAGMA synchronous=FULL;');
    if (fresh) {
      db.exec("CREATE TABLE simulated_orders (" +
        "order_id TEXT PRIMARY KEY, payment_key TEXT UNIQUE, body TEXT NOT NULL CHECK(json_valid(body))," +
        "CHECK(json_extract(body,'$.orderId') IS order_id)," +
        "CHECK(json_extract(body,'$.paymentKey') IS payment_key)) STRICT;");
    }
    read = db.prepare('SELECT body FROM simulated_orders WHERE order_id=?');
    bound = db.prepare('SELECT order_id FROM simulated_orders WHERE payment_key=?');
    write = db.prepare('INSERT INTO simulated_orders (order_id,payment_key,body) VALUES (?,?,?) ' +
      'ON CONFLICT(order_id) DO UPDATE SET payment_key=excluded.payment_key,body=excluded.body');
  } catch (error) {
    db.close();
    throw error;
  }

  let busy = false, closed = false;
  return Object.freeze({
    directory,
    async transaction(orderId, update) {
      validateOrderId(orderId);
      requireValue(!closed && !busy && typeof update === 'function', 'INVALID_TRANSACTION');
      // 읽은 후에 잠그면 다른 프로세스도 같은 READY 상태에서 출발할 수 있다.
      db.exec('BEGIN IMMEDIATE');
      busy = true;
      let active = true;
      try {
        const saved = read.get(orderId);
        const current = saved && JSON.parse(saved.body);
        if (current) validate(current, orderId);
        const result = update(structuredClone(current), row => {
          requireValue(active, 'TRANSACTION_ENDED');
          validate(row, orderId);
          if (current) {
            requireValue(identity.every(k => current[k] === row[k]), 'ORDER_MISMATCH');
            requireValue(!current.paymentKey || current.paymentKey === row.paymentKey, 'PAYMENT_MISMATCH');
            requireValue(optional.every(k => !(k in current) || current[k] === row[k]), 'ORDER_MISMATCH');
            requireValue(nextStates[current.status].includes(row.status), 'INVALID_TRANSITION');
          } else {
            requireValue(row.status === 'READY', 'INVALID_RECORD');
          }
          requireValue(row.revision === (current?.revision ?? 0) + 1, 'INVALID_REVISION');
          if (row.paymentKey) {
            const prior = bound.get(row.paymentKey);
            requireValue(!prior || prior.order_id === orderId, 'PAYMENT_ALREADY_BOUND');
          }
          write.run(orderId, row.paymentKey ?? null, JSON.stringify(row));
          active = false;
        });
        if (result instanceof Promise) result.catch(() => {});
        requireValue(!result?.then, 'ASYNC_TRANSACTION');
        db.exec('COMMIT');
        return result;
      } catch (error) {
        // 일부 디스크 오류는 SQLite가 이미 거래를 중단한다. 원래 오류를 보존한다.
        try { db.exec('ROLLBACK'); } catch {
          db.close();
          closed = true;
        }
        throw error;
      } finally {
        active = busy = false;
      }
    },
    close() {
      requireValue(!busy, 'TRANSACTION_ACTIVE');
      if (!closed) db.close();
      closed = true;
    }
  });
}
