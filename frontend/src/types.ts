export type Strategy = 'quick' | 'classic' | 'slow';
export type Side = 'buy' | 'sell';
export interface Tick {
  time: string;
  priceCents: number;
  fastCents: number | null;
  slowCents: number | null;
  signal: { side: Side; status: 'queued' | 'at_target' | 'expired' } | null;
  fill: { side: Side; shares: number; signalTime: string } | null;
  rejectedForCash: boolean;
  cashCents: number;
  shares: number;
  equityCents: number;
}
export interface Replay {
  symbol: string;
  company: string;
  sessionDate: string;
  timeZone: string;
  intervalMinutes: number;
  synthetic: boolean;
  fastWindow: number;
  slowWindow: number;
  initialCashCents: number;
  lotSize: number;
  ticks: Tick[];
}
const usd = new Intl.NumberFormat('en-US', {style: 'currency', currency: 'USD'});
export const money = (cents: number) => usd.format(cents / 100);
export const signedMoney = (cents: number) => (cents > 0 ? '+' : '') + money(cents);
