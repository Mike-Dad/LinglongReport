import { CalendarDays, ArrowRightLeft, TrendingUp, Clock } from 'lucide-react';

export const SCENARIOS = [
  { id: 'query',   name: '期间查询', icon: CalendarDays },
  { id: 'compare', name: '期间对比', icon: ArrowRightLeft },
  { id: 'trend',   name: '期间趋势', icon: TrendingUp },
  { id: 'time',    name: '时段查询', icon: Clock },
];
