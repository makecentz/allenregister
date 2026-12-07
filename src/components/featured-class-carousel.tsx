"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

type Slide = { slug: string; title: string; image: string };

export function FeaturedClassCarousel({ slides }: { slides: Slide[] }) {
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const count = slides.length;
  const activeIndex = index % count;

  useEffect(() => {
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const syncPreference = () => setPlaying(!preference.matches);
    syncPreference();
    preference.addEventListener("change", syncPreference);
    return () => preference.removeEventListener("change", syncPreference);
  }, []);

  useEffect(() => {
    if (!playing || hovered || focused || count < 2) return;
    const timer = window.setInterval(() => setIndex((current) => (current + 1) % count), 6500);
    return () => window.clearInterval(timer);
  }, [count, playing, hovered, focused]);

  function move(direction: number) {
    setPlaying(false);
    setIndex((current) => (current + direction + count) % count);
  }

  return (
    <section
      aria-label="Featured classes"
      aria-roledescription="carousel"
      className="featured-classes"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false);
      }}
    >
      <div className="featured-classes-stage" aria-live={playing && !hovered && !focused ? "off" : "polite"}>
        {slides.map((slide, position) => (
          <article
            aria-hidden={position !== activeIndex}
            className={position === activeIndex ? "featured-class-slide is-active" : "featured-class-slide"}
            inert={position !== activeIndex}
            key={slide.slug}
          >
            {/* Catalog images can come from outside the optimized image host allowlist. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={slide.image} alt="" fetchPriority={position === 0 ? "high" : "auto"} />
            <div className="featured-class-copy">
              <h2>{slide.title}</h2>
              <Link className="button button-primary" href={`/classes/${slide.slug}`}>View class</Link>
            </div>
          </article>
        ))}
      </div>
      {count > 1 && (
        <div className="featured-class-controls">
          <button type="button" onClick={() => move(-1)}>Previous</button>
          <span aria-label={`Slide ${activeIndex + 1} of ${count}`}>{activeIndex + 1} / {count}</span>
          <button type="button" onClick={() => move(1)}>Next</button>
          <button type="button" onClick={() => setPlaying(!playing)}>{playing ? "Pause" : "Play"}</button>
        </div>
      )}
    </section>
  );
}
