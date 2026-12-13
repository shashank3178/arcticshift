"use client";

import { useLayoutEffect, useRef, useState } from 'react';
import { BRAND_MARKS } from '@/components/ArcticShiftVortex/brandMarks';

type Endpoint = {
  name: string;
  logo: string;
  logoColor: string;
  flowColor: string;
};

type FlowSegment = {
  id: string;
  d: string;
  color: string;
  side: 'source' | 'destination';
  index: number;
};

type FlowGeometry = {
  width: number;
  height: number;
  segments: FlowSegment[];
};

const sources: Endpoint[] = [
  { name: 'PostgreSQL', logo: 'postgresql', logoColor: '#4169e1', flowColor: '#4778e8' },
  { name: 'MySQL', logo: 'mysql', logoColor: '#4479a1', flowColor: '#159c9a' },
  { name: 'MongoDB', logo: 'mongodb', logoColor: '#47a248', flowColor: '#e05b55' },
];

const destinations: Endpoint[] = [
  { name: 'Snowflake', logo: 'snowflake', logoColor: '#29b5e8', flowColor: '#4778e8' },
  { name: 'BigQuery', logo: 'googlebigquery', logoColor: '#4285f4', flowColor: '#159c9a' },
  { name: 'Databricks', logo: 'databricks', logoColor: '#ff3621', flowColor: '#e05b55' },
];

function ConnectorMark({ endpoint }: { endpoint: Endpoint }) {
  const mark = BRAND_MARKS[endpoint.logo];

  return (
    <span className="flex h-8 w-8 shrink-0 items-center justify-center">
      {mark ? (
        <svg viewBox="0 0 24 24" aria-hidden="true" className="h-[25px] w-[25px]" fill={endpoint.logoColor}>
          <path d={mark.path} />
        </svg>
      ) : (
        <img
          src={`https://cdn.simpleicons.org/${endpoint.logo}/${endpoint.logoColor.replace('#', '')}`}
          alt=""
          className="h-[25px] w-[25px] object-contain"
        />
      )}
    </span>
  );
}

function EndpointCard({
  endpoint,
  cardRef,
}: {
  endpoint: Endpoint;
  cardRef: (node: HTMLDivElement | null) => void;
}) {
  return (
    <div
      ref={cardRef}
      className="relative z-10 flex h-[58px] min-w-[164px] items-center gap-3 rounded-xl border border-white/90 bg-white/75 px-3.5 shadow-[0_5px_16px_-12px_rgba(39,35,83,.32),inset_0_1px_0_rgba(255,255,255,.95)] backdrop-blur-xl"
    >
      <ConnectorMark endpoint={endpoint} />
      <span className="whitespace-nowrap text-[13px] font-semibold tracking-[-.01em] text-[#30303b]">
        {endpoint.name}
      </span>
    </div>
  );
}

function curvePath(startX: number, startY: number, endX: number, endY: number) {
  const distance = Math.max(0, endX - startX);
  const handle = Math.min(120, Math.max(28, distance * 0.46));
  return `M ${startX} ${startY} C ${startX + handle} ${startY}, ${endX - handle} ${endY}, ${endX} ${endY}`;
}

export default function MigrationFlow() {
  const canvasRef = useRef<HTMLDivElement | null>(null);
  const sourceRefs = useRef<Array<HTMLDivElement | null>>([]);
  const destinationRefs = useRef<Array<HTMLDivElement | null>>([]);
  const hubRef = useRef<HTMLDivElement | null>(null);
  const airbyteRef = useRef<HTMLDivElement | null>(null);
  const [geometry, setGeometry] = useState<FlowGeometry | null>(null);

  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let frame = 0;
    let disposed = false;

    const measure = () => {
      if (disposed) return;
      const canvasRect = canvas.getBoundingClientRect();
      const hub = hubRef.current;
      const airbyte = airbyteRef.current;
      if (!canvasRect.width || !canvasRect.height || !hub || !airbyte) return;

      const hubRect = hub.getBoundingClientRect();
      const hubLeft = hubRect.left - canvasRect.left;
      const hubRight = hubRect.right - canvasRect.left;
      const hubTop = hubRect.top - canvasRect.top;
      const airbyteRect = airbyte.getBoundingClientRect();
      const airbyteX = airbyteRect.left + airbyteRect.width / 2 - canvasRect.left;
      const airbyteY = airbyteRect.bottom - canvasRect.top;
      const hubCenterX = hubRect.left + hubRect.width / 2 - canvasRect.left;
      const hubCenterY = hubRect.top - canvasRect.top;
      const segments: FlowSegment[] = [];
      segments.push({ id: 'airbyte-link', d: `M ${airbyteX} ${airbyteY} C ${airbyteX} ${airbyteY + 34}, ${hubCenterX} ${hubCenterY - 42}, ${hubCenterX} ${hubCenterY}`, color: '#7767c8', side: 'source', index: 0 });

      sources.forEach((source, index) => {
        const sourceCard = sourceRefs.current[index];
        const destinationCard = destinationRefs.current[index];
        if (!sourceCard || !destinationCard) return;

        const sourceRect = sourceCard.getBoundingClientRect();
        const destinationRect = destinationCard.getBoundingClientRect();
        const tunnelOffsets = [-7, 0, 7];
        const laneY = hubTop + hubRect.height / 2 + tunnelOffsets[sources.length - 1 - index];
        const exitY = hubTop + hubRect.height / 2 + tunnelOffsets[sources.length - 1 - index];
        const sourceX = sourceRect.right - canvasRect.left;
        const sourceY = sourceRect.top + sourceRect.height / 2 - canvasRect.top;
        const destinationX = destinationRect.left - canvasRect.left;
        const destinationY = destinationRect.top + destinationRect.height / 2 - canvasRect.top;

        segments.push({
          id: `source-${index}`,
          d: curvePath(sourceX, sourceY, hubLeft, laneY),
          color: source.flowColor,
          side: 'source',
          index,
        });
        segments.push({
          id: `destination-${index}`,
          d: curvePath(hubRight, exitY, destinationX, destinationY),
          color: source.flowColor,
          side: 'destination',
          index,
        });
      });

      setGeometry({
        width: canvasRect.width,
        height: canvasRect.height,
        segments,
      });
    };

    const scheduleMeasure = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };

    measure();

    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(scheduleMeasure) : null;
    observer?.observe(canvas);
    [airbyteRef.current, hubRef.current, ...sourceRefs.current, ...destinationRefs.current].forEach((node) => {
      if (node) observer?.observe(node);
    });

    window.addEventListener('resize', scheduleMeasure);
    document.fonts?.ready.then(scheduleMeasure);

    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      observer?.disconnect();
      window.removeEventListener('resize', scheduleMeasure);
    };
  }, []);

  return (
    <section
      aria-label="ArcticShift migration architecture"
      className="relative overflow-hidden rounded-[22px] border border-[#d8d5e7] bg-[#eeedf5] px-4 py-6 text-[#181824] shadow-[0_16px_42px_-34px_rgba(39,35,83,.3)] sm:px-7 sm:py-8 lg:px-9"
    >
      <div
        className="pointer-events-none absolute inset-0 opacity-60"
        style={{
          backgroundImage:
            'radial-gradient(circle at 50% 48%, rgba(124,103,220,.11), transparent 42%), linear-gradient(rgba(98,88,145,.032) 1px, transparent 1px), linear-gradient(90deg, rgba(98,88,145,.032) 1px, transparent 1px)',
          backgroundSize: 'auto, 28px 28px, 28px 28px',
        }}
      />

      <div className="relative mx-auto max-w-[1120px]">
        <div ref={canvasRef} className="relative">
        <div ref={airbyteRef} className="relative z-10 mx-auto mb-6 flex w-fit items-center gap-3 rounded-full border border-white/90 bg-white/75 px-4 py-2 shadow-[0_5px_16px_-12px_rgba(39,35,83,.28)] backdrop-blur-xl">
          <img src="https://cdn.simpleicons.org/airbyte/7767C8" alt="Airbyte" className="h-5 w-5 object-contain" />
          <span className="text-xs font-semibold tracking-tight text-[#29263d]">Airbyte Cloud / Self-Managed</span>
          <span className="hidden rounded-full bg-[#f0edfb] px-2 py-1 font-mono text-[9px] font-semibold tracking-wider text-[#7565c4] sm:inline">CONTROL PLANE</span>
        </div>
          {geometry && (
            <svg
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 z-0 hidden h-full w-full overflow-visible lg:block"
              width={geometry.width}
              height={geometry.height}
              viewBox={`0 0 ${geometry.width} ${geometry.height}`}
            >
              <defs>
                <filter id="arctic-flow-glow" x="-60%" y="-100%" width="220%" height="300%">
                  <feGaussianBlur stdDeviation="2.2" />
                </filter>
              </defs>

              {geometry.segments.map((segment) => {
                const phase = segment.index * 0.34 + (segment.side === 'destination' ? 2.2 : 0);
                const duration = segment.id === 'airbyte-link' ? '3.8s' : '4.8s';
                return (
                  <g key={segment.id}>
                    <path d={segment.d} fill="none" stroke={segment.color} strokeWidth="5.5" strokeLinecap="round" opacity=".12" filter="url(#arctic-flow-glow)" />
                    <path d={segment.d} fill="none" stroke={segment.color} strokeWidth={segment.id === 'airbyte-link' ? 2.2 : 1.6} strokeLinecap="round" opacity={segment.id === 'airbyte-link' ? .88 : .72} />
                    <path d={segment.d} fill="none" stroke="#fff" strokeWidth="1" strokeLinecap="round" strokeDasharray={segment.id === 'airbyte-link' ? '3 16' : '2 22'} opacity=".68">
                      <animate attributeName="stroke-dashoffset" from="0" to="-96" dur="3.8s" begin={`${phase}s`} repeatCount="indefinite" />
                    </path>

                    {[0, 1].map((particle) => {
                      const begin = phase + particle * 2.4;
                      return (
                        <g key={particle}>
                          <circle r="6" fill={segment.color} opacity=".32" filter="url(#arctic-flow-glow)">
                            <animateMotion path={segment.d} dur={duration} begin={`${begin}s`} repeatCount="indefinite" />
                            <animate attributeName="opacity" values="0;.32;.32;0" keyTimes="0;.08;.9;1" dur={duration} begin={`${begin}s`} repeatCount="indefinite" />
                          </circle>
                          <circle r="2.15" fill="#fff" opacity=".98">
                            <animateMotion path={segment.d} dur={duration} begin={`${begin}s`} repeatCount="indefinite" />
                            <animate attributeName="opacity" values="0;.98;.98;0" keyTimes="0;.08;.9;1" dur={duration} begin={`${begin}s`} repeatCount="indefinite" />
                          </circle>
                        </g>
                      );
                    })}
                  </g>
                );
              })}
            </svg>
          )}

          <div className="relative z-10 grid grid-cols-1 items-center gap-4 md:grid-cols-3 lg:min-h-[330px] lg:grid-cols-[minmax(0,1fr)_230px_minmax(0,1fr)] lg:gap-8">
            <div className="grid grid-cols-1 justify-items-center gap-3 md:col-span-3 md:grid-cols-3 md:gap-4 lg:col-span-1 lg:grid-cols-1 lg:justify-items-start lg:gap-6">
              {sources.map((endpoint, index) => (
                <EndpointCard
                  key={endpoint.name}
                  endpoint={endpoint}
                  cardRef={(node) => { sourceRefs.current[index] = node; }}
                />
              ))}
            </div>

            <div className="mx-auto h-6 w-px bg-gradient-to-b from-[#4778e8]/45 via-[#8b78d6]/55 to-[#159c9a]/45 md:col-span-3 lg:hidden" />

            <div
              ref={hubRef}
              className="relative z-10 mx-auto flex min-h-[214px] w-full max-w-[230px] flex-col items-center justify-center rounded-[22px] border border-white/95 bg-white/70 px-5 py-5 text-center shadow-[0_12px_28px_-22px_rgba(48,40,100,.34),inset_0_1px_0_rgba(255,255,255,.98)] backdrop-blur-2xl md:col-span-3 lg:col-span-1"
            >
              <div className="pointer-events-none absolute inset-x-6 top-0 h-px bg-gradient-to-r from-transparent via-white to-transparent" />
              <div className="flex h-[76px] w-[76px] items-center justify-center rounded-full border border-white bg-white/80 p-4 shadow-[0_5px_18px_-12px_rgba(118,101,200,.36)]">
                <img src="/arcticshift-icon-color.svg" alt="ArcticShift" className="h-full w-full object-contain" />
              </div>
              <div className="mt-3 text-lg font-extrabold tracking-tight text-[#17152a]">ArcticShift</div>
              <div className="mt-1 font-mono text-[9px] font-bold tracking-[.16em] text-[#6657a5]">ORCHESTRATION</div>
              <p className="mt-2 max-w-[180px] text-[11px] leading-4 text-[#666477]">
                Configure and observe migrations while Airbyte executes each sync.
              </p>
            </div>

            <div className="mx-auto h-6 w-px bg-gradient-to-b from-[#159c9a]/45 via-[#8b78d6]/55 to-[#e05b55]/45 md:col-span-3 lg:hidden" />

            <div className="grid grid-cols-1 justify-items-center gap-3 md:col-span-3 md:grid-cols-3 md:gap-4 lg:col-span-1 lg:grid-cols-1 lg:justify-items-end lg:gap-6">
              {destinations.map((endpoint, index) => (
                <EndpointCard
                  key={endpoint.name}
                  endpoint={endpoint}
                  cardRef={(node) => { destinationRefs.current[index] = node; }}
                />
              ))}
            </div>
          </div>
        </div>

        <p className="mt-5 text-center text-[10px] leading-5 text-[#777483]">
          Illustrative migration routes · Airbyte handles data movement; ArcticShift coordinates and observes the workflow.
        </p>
      </div>
    </section>
  );
}
