import * as acct from '../lib/account.js';

export const store = {
  get: (k, d) => { try { return JSON.parse(localStorage.getItem('md.' + k)) ?? d; } catch { return mem[k] ?? d; } },
  set: (k, v) => {
    try { localStorage.setItem('md.' + k, JSON.stringify(v)); } catch { mem[k] = v; }
    if (k === 'records' || acct.SYNC_KEYS.includes(k)) {
      if (k !== 'records') { try { const st = JSON.parse(localStorage.getItem('md.kvStamp')) || {}; st[k] = Date.now(); localStorage.setItem('md.kvStamp', JSON.stringify(st)); } catch {} }
      syncSoon();
    }
  },
};
// 로그인 + Pro일 때만 잠시 뒤 클라우드와 맞춰요 (계정 서버를 설정하지 않으면 아무 일도 안 해요)
export let syncT = null, syncing = false;
export function syncSoon() { if (!acct.configured || !acct.currentUser() || !acct.isPro() || syncing) return; clearTimeout(syncT); syncT = setTimeout(runSync, 1500); }
export async function runSync() { syncing = true; try { await acct.sync(store); localStorage.setItem('md.lastSync', JSON.stringify(Date.now())); } catch (e) { console.warn('sync', e); } finally { syncing = false; } }
export const mem = {};
