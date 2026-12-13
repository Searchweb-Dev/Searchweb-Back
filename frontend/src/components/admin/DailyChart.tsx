'use client';

import { useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { cn } from '@/lib/utils';
import { HelpTip } from '@/components/ui/HelpTip';
import { FOCUS_RING, TEXT_MUTED } from '@/components/ui/notice';
import { useElementWidth } from '@/lib/hooks/useElementWidth';
import type { AccessState } from '@/lib/types/admin';
import { CHART, SURFACE } from './tokens';
import { dateWithWeekday, formatCount, hhmm, mmdd } from './format';

/**
 * 일별 차트 (기술 설계 8.7절, 인계서 v1.2 §3.5). 라이브러리 없이 SVG.
 * - kind 'bar'(신규 가입·저장) / 'line'(접속자). 접속자 4상태는 서버 access.state 를 그대로 쓴다.
 * - "기록 시작" 점선: 기간 안에 NOT_COLLECTED 가 있고 그 뒤에 다른 상태가 올 때만, 마지막 NOT_COLLECTED 칸 오른쪽 끝.
 */
export interface ChartPoint {
  date: string;
  value: number | null;
  state?: AccessState;
}

export const CHART_H = 170;
export const PAD = { left: 26, right: 6, top: 16, bottom: 20 } as const;

export function niceMax(max: number): number {
  if (max <= 4) return 4;
  const pow = Math.pow(10, Math.floor(Math.log10(max)));
  for (const m of [1, 2, 5, 10]) {
    if (m * pow >= max) return m * pow;
  }
  return 10 * pow;
}

export function axisLabelIndexes(n: number): number[] {
  if (n <= 7) return Array.from({ length: n }, (_, i) => i);
  const step = n <= 31 ? 7 : 15;
  const out: number[] = [];
  for (let i = 0; i < n - 1; i += step) {
    if (n - 1 - i >= step / 2 || i === 0) out.push(i);
  }
  out.push(n - 1);
  return out;
}

/** "기록 시작" 점선 x (없으면 null): 마지막 NOT_COLLECTED 칸의 오른쪽 끝. 전부 미수집이거나 미수집이 없으면 null. */
export function recordStartX(states: Array<AccessState | undefined>, plotLeft: number, slotW: number): number | null {
  let last = -1;
  states.forEach((s, i) => {
    if (s === 'NOT_COLLECTED') last = i;
  });
  if (last < 0 || last === states.length - 1) return null;
  return plotLeft + slotW * (last + 1);
}

function valueText(kind: 'bar' | 'line', p: ChartPoint, unit: string, ctx: { today: string; asOf: string | null; r: string | null }): string {
  if (kind === 'line') {
    switch (p.state) {
      case 'NOT_COLLECTED':
        return '미수집 — 접속 기록 시작 전';
      case 'PARTIAL':
        return `${formatCount(p.value ?? 0)}${unit} · 부분 수집(${ctx.r ? hhmm(ctx.r) : ''} 이후만)`;
      case 'ZERO':
        return `0${unit}`;
      default:
        break;
    }
  }
  const base = `${formatCount(p.value ?? 0)}${unit}`;
  if (p.date === ctx.today && ctx.asOf) return `${base} · 오늘(${hhmm(ctx.asOf)}까지)`;
  return base;
}

export function DailyChart({ title, help, helpAlign, kind, label, unit, points, today, asOf, collectionStartedAt, testId }: {
  title: string; help: React.ReactNode; helpAlign?: 'start' | 'end'; kind: 'bar' | 'line'; label: string; unit: string;
  points: ChartPoint[]; today: string; asOf: string | null; collectionStartedAt: string | null; testId?: string;
}) {
  const [ref, measured] = useElementWidth<HTMLDivElement>();
  const width = measured && measured > 0 ? measured : 400;
  const [active, setActive] = useState<number | null>(null);
  const patternId = useId().replace(/:/g, '');
  const n = points.length;
  const plotW = Math.max(10, width - PAD.left - PAD.right);
  const plotH = CHART_H - PAD.top - PAD.bottom;
  const slotW = plotW / Math.max(1, n);
  const baseY = PAD.top + plotH;
  const max = useMemo(() => niceMax(Math.max(0, ...points.map((p) => p.value ?? 0))), [points]);
  const y = (v: number) => baseY - (v / max) * plotH;
  const cx = (i: number) => PAD.left + slotW * (i + 0.5);
  const small = n <= 31;

  const states = points.map((p) => p.state);
  let ncStart = -1;
  let ncEnd = -1;
  states.forEach((s, i) => {
    if (s === 'NOT_COLLECTED') {
      if (ncStart < 0) ncStart = i;
      ncEnd = i;
    }
  });
  const startX = kind === 'line' ? recordStartX(states, PAD.left, slotW) : null;

  const onKey = (e: KeyboardEvent<SVGSVGElement>) => {
    if (n === 0) return;
    const cur = active ?? n - 1;
    let next = cur;
    if (e.key === 'ArrowLeft') next = Math.max(0, cur - 1);
    else if (e.key === 'ArrowRight') next = Math.min(n - 1, cur + 1);
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = n - 1;
    else if (e.key === 'Escape') {
      setActive(null);
      return;
    } else return;
    e.preventDefault();
    setActive(next);
  };

  const onMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left - PAD.left;
    const i = Math.floor(x / slotW);
    setActive(i >= 0 && i < n ? i : null);
  };

  // 선 구간(미수집 제외). 부분 수집이 끼면 점선.
  const segments: Array<{ d: string; dashed: boolean }> = [];
  if (kind === 'line') {
    for (let i = 1; i < n; i++) {
      const a = points[i - 1];
      const b = points[i];
      if (a.state === 'NOT_COLLECTED' || b.state === 'NOT_COLLECTED') continue;
      segments.push({
        d: `M${cx(i - 1)},${y(a.value ?? 0)}L${cx(i)},${y(b.value ?? 0)}`,
        dashed: a.state === 'PARTIAL' || b.state === 'PARTIAL',
      });
    }
  }

  const tipIndex = active;
  const tipCenter = tipIndex === null ? 0 : cx(tipIndex);
  const tipRef = useRef<HTMLDivElement>(null);
  // 툴팁을 차트 폭 안으로 밀어 넣는다(인계서 §3.5): 실제 툴팁 폭을 재서 왼쪽 위치를 0 ~ (폭 − 툴팁 폭) 사이로 제한.
  useLayoutEffect(() => {
    const el = tipRef.current;
    if (!el) return;
    const w = el.offsetWidth;
    el.style.left = `${Math.max(0, Math.min(tipCenter - w / 2, width - w))}px`;
  });
  const ctx = { today, asOf, r: collectionStartedAt };

  return (
    <div className={cn(SURFACE, 'min-w-0 px-3.5 pb-2.5 pt-3')} data-testid={testId}>
      <div className="mb-3 flex h-[18px] items-center gap-1.5">
        <h3 className="text-[12.5px] font-bold leading-[18px] text-text-main">{title}</h3>
        <HelpTip content={help} align={helpAlign} />
      </div>
      <div ref={ref} className="relative">
        <svg
          role="img"
          aria-label={`${title} 차트`}
          tabIndex={0}
          width={width}
          height={CHART_H}
          className={cn('block rounded-[6px] focus-visible:outline-offset-4', FOCUS_RING)}
          onMouseMove={onMove}
          onMouseLeave={() => setActive(null)}
          onFocus={() => setActive(n - 1)}
          onBlur={() => setActive(null)}
          onKeyDown={onKey}
          data-testid={testId && `${testId}-svg`}
        >
          <defs>
            <pattern id={patternId} patternUnits="userSpaceOnUse" width="6" height="6" patternTransform="rotate(45)">
              <line x1="0" y1="0" x2="0" y2="6" strokeWidth="2" className={CHART.hatchStroke} />
            </pattern>
          </defs>
          {[0, max / 2, max].map((v) => (
            <g key={v}>
              <line x1={PAD.left} x2={PAD.left + plotW} y1={y(v)} y2={y(v)} strokeWidth="1" className={CHART.grid} />
              <text x={PAD.left - 4} y={y(v) + 3} textAnchor="end" fontSize="9.5" className="fill-[#6b6b74] dark:fill-[#8b9ab0] tabular-nums">
                {formatCount(v)}
              </text>
            </g>
          ))}
          {active !== null && (
            <rect x={PAD.left + slotW * active} y={PAD.top} width={slotW} height={plotH} className={CHART.band} />
          )}
          {kind === 'line' && ncStart >= 0 && (
            <g data-testid={testId && `${testId}-not-collected`}>
              <rect x={PAD.left + slotW * ncStart} y={PAD.top} width={slotW * (ncEnd - ncStart + 1)} height={plotH} className={CHART.none} />
              <rect x={PAD.left + slotW * ncStart} y={PAD.top} width={slotW * (ncEnd - ncStart + 1)} height={plotH} fill={`url(#${patternId})`} />
              {slotW * (ncEnd - ncStart + 1) >= 36 && (
                <text x={PAD.left + slotW * (ncStart + (ncEnd - ncStart + 1) / 2)} y={PAD.top + plotH / 2 + 3} textAnchor="middle" fontSize="10" fontWeight="600" className="fill-[#63636b] dark:fill-[#94a3b8]">
                  미수집
                </text>
              )}
            </g>
          )}
          {startX !== null && (
            <g data-testid={testId && `${testId}-record-start`} data-x={startX}>
              <line x1={startX} x2={startX} y1={PAD.top} y2={baseY} strokeDasharray="3 3" strokeWidth="1" className="stroke-[#63636b] dark:stroke-[#94a3b8]" />
              <text x={startX + 4} y={PAD.top - 6} fontSize="9.5" className="fill-[#63636b] dark:fill-[#94a3b8]">기록 시작</text>
            </g>
          )}
          {kind === 'bar' && points.map((p, i) => {
            const v = p.value ?? 0;
            const bw = Math.max(1.5, Math.min(18, slotW * (n > 31 ? 0.7 : 0.62)));
            const h = v === 0 ? 2 : Math.max(2, baseY - y(v));
            return (
              <rect key={p.date} x={cx(i) - bw / 2} y={baseY - h} width={bw} height={h} rx={Math.min(2, bw / 2)} className={v === 0 ? CHART.hatch : CHART.main} />
            );
          })}
          {kind === 'line' && segments.map((s, i) => (
            <path key={i} d={s.d} fill="none" strokeWidth="2" strokeDasharray={s.dashed ? '4 3' : undefined} className={CHART.stroke} />
          ))}
          {kind === 'line' && points.map((p, i) => {
            if (p.state === 'NOT_COLLECTED') return null;
            if (p.state === 'ZERO') {
              return (
                <g key={p.date} data-state="ZERO">
                  <circle cx={cx(i)} cy={baseY} r="3.5" strokeWidth="1.6" className={cn('fill-white dark:fill-card-dark', CHART.stroke)} />
                  {small && <text x={cx(i)} y={baseY - 7} textAnchor="middle" fontSize="9" className="fill-[#63636b] dark:fill-[#94a3b8]">0</text>}
                </g>
              );
            }
            if (p.state === 'PARTIAL') {
              return (
                <g key={p.date} data-state="PARTIAL">
                  <circle cx={cx(i)} cy={y(p.value ?? 0)} r="4" strokeWidth="1.6" strokeDasharray="2 2" className={cn('fill-white dark:fill-card-dark', CHART.stroke)} />
                  <text x={cx(i)} y={y(p.value ?? 0) - 8} textAnchor="middle" fontSize="9" className="fill-[#63636b] dark:fill-[#94a3b8]">부분</text>
                </g>
              );
            }
            return small ? <circle key={p.date} data-state="NORMAL" cx={cx(i)} cy={y(p.value ?? 0)} r="2.4" className={CHART.main} /> : null;
          })}
          {axisLabelIndexes(n).map((i) => (
            <text
              key={i}
              x={i === 0 ? PAD.left : i === n - 1 ? PAD.left + plotW : cx(i)}
              y={CHART_H - 6}
              textAnchor={i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle'}
              fontSize="9.5"
              className="fill-[#6b6b74] dark:fill-[#8b9ab0] tabular-nums"
            >
              {mmdd(points[i].date)}
            </text>
          ))}
        </svg>
        {tipIndex !== null && points[tipIndex] && (
          <div
            ref={tipRef}
            role="tooltip"
            data-testid={testId && `${testId}-tip`}
            className="pointer-events-none absolute z-popover whitespace-nowrap rounded-sm bg-gray-900 px-2 py-1.5 text-[11px] leading-4 text-gray-50 shadow-[0_6px_20px_rgba(0,0,0,0.25)] dark:bg-slate-50 dark:text-slate-900"
            style={{ top: 0 }}
          >
            <div className="font-bold">{dateWithWeekday(points[tipIndex].date)}</div>
            <div>{label} · {valueText(kind, points[tipIndex], unit, ctx)}</div>
          </div>
        )}
      </div>
    </div>
  );
}

/** 일별 접속자 ⓘ 안의 4상태 범례 (인계서 v1.2 §3.5). */
export function AccessLegend() {
  const row = 'flex items-center gap-2';
  return (
    <div className={cn('mt-2 flex flex-col gap-1 text-[11px] leading-4', TEXT_MUTED)}>
      <span className={row}>
        <svg width="16" height="12" aria-hidden="true"><line x1="0" y1="6" x2="16" y2="6" strokeWidth="2" className={CHART.stroke} /><circle cx="8" cy="6" r="2.4" className={CHART.main} /></svg>
        정상
      </span>
      <span className={row}>
        <svg width="16" height="12" aria-hidden="true"><circle cx="8" cy="6" r="3.5" strokeWidth="1.6" className={cn('fill-white dark:fill-card-dark', CHART.stroke)} /></svg>
        0명
      </span>
      <span className={row}>
        <svg width="16" height="12" aria-hidden="true"><circle cx="8" cy="6" r="4" strokeWidth="1.6" strokeDasharray="2 2" className={cn('fill-white dark:fill-card-dark', CHART.stroke)} /></svg>
        부분 수집
      </span>
      <span className={row}>
        <svg width="16" height="12" aria-hidden="true"><rect width="16" height="12" className={CHART.hatch} /></svg>
        미수집(기록 시작 전)
      </span>
    </div>
  );
}
