"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import gsap from "gsap";
import { DrawSVGPlugin } from "gsap/DrawSVGPlugin";

// ============================================================================
// STRINGS CONSTANTS (Refactored to top of file for Amharic translation)
// ============================================================================
const STRINGS = {
  tokenKey: "__jaba_first_time_token__",
  companyName: "JABA",
  companySuffix: "OPERATIONS",
  subtitle: "INTELLIGENT PRODUCTION & INVENTORY SYSTEM",
  // tagline: "Precision Batching • Live Stock Invariants • Profit Realization",
  tagline: "Freshness in Every Bite",
  enterButton: "Enter System",
  skipButton: "Skip Intro",
  redirectingText: "Loading Operations Command Center...",
};

export default function IntroPage() {
  const router = useRouter();
  const [animateLogo, setAnimateLogo] = useState(false);
  const [animateText, setAnimateText] = useState(false);
  const [drawComplete, setDrawComplete] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  // const pathsRef = useRef<SVGSVGElement>(null);
  const svgWrapperRef = useRef<HTMLDivElement>(null);

  gsap.registerPlugin(DrawSVGPlugin);

  const proceedToHome = () => {
    try {
      localStorage.setItem(STRINGS.tokenKey, "true");
    } catch {
      // ignore
    }
    router.replace("/home");
  };

  useEffect(() => {
    // 1. Keep a generous safety fallback in case the SVG fails to load
    const fallbackRedirectId = setTimeout(() => {
      proceedToHome();
    }, 12000);
    
    fetch("/jaba-logo.svg")
      .then((res) => res.text())
      .then((svgMarkup) => {
        if (!svgWrapperRef.current) return;
        svgWrapperRef.current.innerHTML = svgMarkup;
    
        const svgEl = svgWrapperRef.current.querySelector("svg");
        svgEl?.setAttribute(
          "class",
          "h-54 w-auto md:h-96 //drop-shadow-[0_0_35px_rgba(245,158,11,0.35)]"
        );
    
        const shapes = svgWrapperRef.current.querySelectorAll(
          "path, polyline, line, polygon, circle, rect, ellipse"
        );
    
        shapes.forEach((el) => {
          const shape = el as SVGGeometryElement;
          const computed = window.getComputedStyle(shape);
          const origFill = shape.getAttribute("fill") || computed.fill;
          const origStroke = shape.getAttribute("stroke") || computed.stroke;
    
          shape.dataset.origFill = origFill !== "none" ? origFill : "transparent";
          shape.dataset.origStroke = origStroke && origStroke !== "none" ? origStroke : "#f59e0b";
    
          gsap.set(shape, {
            fill: "transparent",
            stroke: shape.dataset.origStroke,
            strokeWidth: 2.5, // shape.getAttribute("stroke-width") || 1.5,
          });
        });
    
        setAnimateLogo(true);
	const animateTextTimeoutId = setTimeout(() => {
	  setAnimateText(true);
	}, 1000);
    
        // 2. Natural per-path drawing speed (e.g., 1.8s draw + 0.02s stagger per path)
        gsap.fromTo(
          shapes,
          { drawSVG: "0%" },
          {
            drawSVG: "100%",
            duration: 4,
            ease: "power2.inOut",
            stagger: 0.02, // Plays each path naturally in sequence without dragging forever
            onComplete: () => {
              setDrawComplete(true);
    
              // 3. Fade in original colors
              shapes.forEach((el) => {
                const shape = el as SVGGeometryElement;
                gsap.to(shape, {
                  fill: shape.dataset.origFill,
                  duration: 1.0,
                  ease: "power2.out",
                });
              });
    
              // 4. Redirect 1.5s AFTER the fill finishes so users actually see the final logo
              clearTimeout(fallbackRedirectId);
	      clearTimeout(animateTextTimeoutId);
              setTimeout(() => {
                proceedToHome();
              }, 1500);
            },
          }
        );
      })
      .catch(() => {
        proceedToHome();
      });
  }, []);

  return (
    <div
      ref={containerRef}
      className="relative flex h-screen w-screen flex-col items-center justify-center overflow-hidden bg-[#09090b] text-white select-none"
    >
      {/* Background radial glow */}
      {/* <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(245,158,11,0.12)_0,transparent_70%)]" />

      {/* Main Animated Intro Cluster */}
      <div
        className={`relative z-10 flex flex-col items-center justify-center gap-6 transition-all duration-1500 ease-out ${
          animateLogo ? "scale-100 opacity-100" : "scale-150 opacity-0"
        }`}
      >
        {/* Custom JABA Monogram SVG */}
	<div ref={svgWrapperRef} className="relative flex items-center justify-center"/>

        {/* Brand Text Reveal (Inspired by ALYA expand animation) */}
        <div
          className={`overflow-hidden transition-all duration-1200 delay-1000 ease-in-out text-center ${
            animateText ? "max-h-48 opacity-100 blur-0" : "max-h-0 opacity-0 blur-md"
          }`}
        >
          <div className="flex items-center justify-center gap-3">
            <h1 className="text-4xl font-extrabold tracking-widest //text-amber-500 md:text-6xl //drop-shadow-[0_2px_15px_rgba(245,158,11,0.5)]">
              {STRINGS.companyName}
            </h1>
	    {/* <span className="text-xl font-light tracking-wider text-zinc-400 md:text-3xl pt-1">
              {STRINGS.companySuffix}
            </span> */}
          </div>

	  {/* <p className="mt-2 text-xs font-semibold tracking-widest text-amber-400/90 uppercase md:text-sm">
            {STRINGS.subtitle}
          </p> */}
          <p className="mt-1 italic text-base text-zinc-400 tracking-wider">
            {STRINGS.tagline}
          </p>
        </div>

        {/* Action Controls & Countdown Bar */}
        <div
          className={`flex flex-col items-center gap-3 transition-opacity duration-700 delay-2000 ${
            drawComplete ? "opacity-100" : "opacity-0 pointer-events-none"
          }`}
        >
	{/* <div className="flex items-center gap-4">
            <button
              onClick={proceedToHome}
              className="group flex cursor-pointer items-center gap-2 rounded-full border border-amber-500/60 bg-amber-500/10 px-6 py-2.5 text-sm font-semibold text-amber-400 shadow-[0_0_20px_rgba(245,158,11,0.2)] transition-all hover:scale-105 hover:bg-amber-500 hover:text-black"
            >
              <span>{STRINGS.enterButton}</span>
              <span className="transition-transform group-hover:translate-x-1">→</span>
            </button>
            <button
              onClick={proceedToHome}
              className="cursor-pointer text-xs text-zinc-400 hover:text-zinc-200 transition-colors"
            >
              {STRINGS.skipButton}
            </button>
          </div> */}

          <p className="text-[10px] text-zinc-500 tracking-wider animate-pulse">
            {STRINGS.redirectingText}
          </p>
        </div>
      </div>

      {/* Modern subtle footer accent */}
      {/* <div className="absolute bottom-6 flex items-center gap-2 text-[10px] tracking-widest text-zinc-600 uppercase">
        <span>EST. 2026</span>
        <span>•</span>
        <span>ETHIOPIAN ROASTERY & INVENTORY SYSTEM</span>
      </div> */}
    </div>
  );
}
