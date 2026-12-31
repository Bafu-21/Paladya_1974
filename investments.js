// Doğrudan kamu yatırımları: maliyet hemen hazineden düşer, her proje aylık gelir getirir.
import { state } from './state.js';

export const MAX_PROJECTS = 5;
export const INVESTMENTS = [
  { id: 'industry', name: 'Sanayi', cost: 120, income: 9, cat: 'economy', status: () => `Sanayi düzeyi %${Math.round(state.macro.industry)}` },
  { id: 'agriculture', name: 'Tarım', cost: 80, income: 5, cat: 'economy', status: () => `Çiftçi memnuniyeti %${state.voters.farmers?.happiness ?? '—'}` },
  { id: 'energy', name: 'Enerji', cost: 150, income: 11, cat: 'economy', status: () => `Enerji maliyeti ${Math.round(state.macro.energyCost)}/100 (düşük olması iyi)` },
  { id: 'transport', name: 'Ulaşım', cost: 100, income: 7, cat: 'transport', status: () => `Trafik sorunu ${Math.round(state.macro.traffic ?? 46)}/100` },
  { id: 'services', name: 'Hizmetler', cost: 70, income: 4, cat: 'economy', status: () => `İşsizlik %${Number(state.macro.unemployment).toFixed(1)}` }
];

export const projectCount = id => state.investments?.[id] || 0;

export function investmentIncomes() {
  return INVESTMENTS.filter(v => projectCount(v.id)).map(v => ({
    id: `_inv_${v.id}`, policyId: null, label: `${v.name} yatırımları (${projectCount(v.id)} proje)`, cat: v.cat, amount: v.income * projectCount(v.id)
  }));
}

export const investmentIncomeTotal = () => investmentIncomes().reduce((a, r) => a + r.amount, 0);

export function invest(id) {
  const v = INVESTMENTS.find(x => x.id === id);
  if (!v || projectCount(id) >= MAX_PROJECTS || state.macro.treasury < v.cost) return false;
  state.investments ||= {};
  state.investments[id] = projectCount(id) + 1;
  state.macro.treasury = Math.round(state.macro.treasury - v.cost);
  return true;
}
