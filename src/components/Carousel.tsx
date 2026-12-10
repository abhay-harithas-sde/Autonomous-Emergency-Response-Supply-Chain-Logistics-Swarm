import React, { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';

interface CarouselProps<T> {
  items: T[];
  renderItem: (item: T, index: number, isActive: boolean) => React.ReactNode;
  keyExtractor: (item: T) => string;
  title?: React.ReactNode;
  autoPlayMs?: number;
  cardsPerView?: 1 | 2 | 3;
  className?: string;
}

/** Responsive horizontal card carousel with optional auto-play and manual stepping controls. */
export function Carousel<T>({
  items,
  renderItem,
  keyExtractor,
  title,
  autoPlayMs = 0,
  cardsPerView = 2,
  className = '',
}: CarouselProps<T>) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [autoPlay, setAutoPlay] = useState(autoPlayMs > 0);
  const trackRef = useRef<HTMLDivElement | null>(null);

  const maxIndex = Math.max(0, items.length - cardsPerView);
  const clampedIndex = Math.min(activeIndex, maxIndex);

  useEffect(() => {
    if (!autoPlay || autoPlayMs <= 0 || maxIndex === 0) return;
    const id = window.setInterval(() => {
      setActiveIndex((prev) => (prev >= maxIndex ? 0 : prev + 1));
    }, autoPlayMs);
    return () => window.clearInterval(id);
  }, [autoPlay, autoPlayMs, maxIndex]);

  const goTo = (idx: number) => {
    const clamped = Math.max(0, Math.min(maxIndex, idx));
    setActiveIndex(clamped);
    if (trackRef.current) {
      const child = trackRef.current.children[clamped] as HTMLElement | undefined;
      if (child) {
        trackRef.current.scrollTo({
          left: child.offsetLeft,
          behavior: 'smooth',
        });
      }
    }
  };

  useEffect(() => {
    if (trackRef.current) {
      const child = trackRef.current.children[clampedIndex] as HTMLElement | undefined;
      if (child) {
        trackRef.current.scrollTo({
          left: child.offsetLeft,
          behavior: 'smooth',
        });
      }
    }
  }, [clampedIndex]);

  const basisClass =
    cardsPerView === 1
      ? 'w-full'
      : cardsPerView === 3
        ? 'w-full sm:w-[calc(50%-0.375rem)] xl:w-[calc(33.333%-0.5rem)]'
        : 'w-full sm:w-[calc(50%-0.375rem)]';

  return (
    <div className={`flex flex-col gap-2 ${className}`}>
      {/* Header & Controls */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">{title}</div>

        <div className="flex items-center gap-1.5 shrink-0">
          {autoPlayMs > 0 && (
            <button
              type="button"
              onClick={() => setAutoPlay((p) => !p)}
              title={autoPlay ? 'Pause Carousel Autoplay' : 'Start Carousel Autoplay'}
              className="p-1 rounded-md bg-slate-900 border border-slate-800 text-slate-400 hover:text-cyan-300 cursor-pointer"
            >
              {autoPlay ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
            </button>
          )}
          <span className="text-[10px] font-mono text-slate-400 px-1">
            {items.length === 0 ? 0 : clampedIndex + 1}/{Math.max(1, maxIndex + 1)}
          </span>
          <button
            type="button"
            onClick={() => goTo(clampedIndex <= 0 ? maxIndex : clampedIndex - 1)}
            disabled={items.length <= cardsPerView}
            aria-label="Previous slide"
            className="p-1 rounded-md bg-slate-900 border border-slate-700/80 text-slate-300 hover:bg-slate-800 hover:text-white disabled:opacity-40 cursor-pointer"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => goTo(clampedIndex >= maxIndex ? 0 : clampedIndex + 1)}
            disabled={items.length <= cardsPerView}
            aria-label="Next slide"
            className="p-1 rounded-md bg-slate-900 border border-slate-700/80 text-slate-300 hover:bg-slate-800 hover:text-white disabled:opacity-40 cursor-pointer"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Scroll-Snap Track */}
      <div
        ref={trackRef}
        className="flex gap-3 overflow-x-auto snap-x snap-mandatory scroll-smooth pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {items.map((item, idx) => (
          <div
            key={keyExtractor(item)}
            className={`shrink-0 snap-start ${basisClass}`}
          >
            {renderItem(item, idx, idx === clampedIndex)}
          </div>
        ))}
      </div>

      {/* Pagination Dots */}
      {maxIndex > 0 && (
        <div className="flex items-center justify-center gap-1.5">
          {Array.from({ length: maxIndex + 1 }).map((_, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => goTo(idx)}
              aria-label={`Slide ${idx + 1}`}
              className={`h-1.5 rounded-full transition-all cursor-pointer ${
                idx === clampedIndex
                  ? 'w-5 bg-cyan-400'
                  : 'w-1.5 bg-slate-700 hover:bg-slate-500'
              }`}
            />
          ))}
        </div>
      )}
    </div>
  );
}
