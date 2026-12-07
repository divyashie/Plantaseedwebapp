import React, { useEffect, useState } from 'react';

/**
 * Interactive 3D view of a plant (a .glb exported from Blender).
 * Drag to turn it, pinch/scroll to zoom, and on phones "View in your room"
 * places it in the customer's space with AR (Android Scene Viewer / iOS Quick Look).
 * The <model-viewer> library is only downloaded when a 3D view is opened.
 */

// <model-viewer> is a web component: tell React's JSX about it (used here and in garden/GardenTour)
declare module 'react' {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace JSX {
    interface IntrinsicElements {
      'model-viewer': React.DetailedHTMLProps<React.HTMLAttributes<HTMLElement>, HTMLElement> & Record<string, unknown>;
    }
  }
}

let loader: Promise<unknown> | null = null;
export const loadViewer = () => (loader ??= import('@google/model-viewer'));

export default function PlantModel({ src, poster, alt }: { src: string; poster: string; alt: string }) {
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let on = true;
    loadViewer().then(() => on && setReady(true)).catch(() => on && setFailed(true));
    return () => { on = false; };
  }, []);

  if (failed || !ready) {
    return <img className="ps-model-poster" src={poster} alt={alt} />;
  }

  return (
    <model-viewer
      class="ps-model"
      src={src}
      poster={poster}
      alt={alt}
      camera-controls=""
      touch-action="pan-y"
      auto-rotate=""
      auto-rotate-delay="1200"
      rotation-per-second="20deg"
      interaction-prompt="auto"
      camera-orbit="25deg 72deg auto"
      min-camera-orbit="auto 20deg auto"
      max-camera-orbit="auto 95deg auto"
      shadow-intensity="1"
      shadow-softness="0.9"
      exposure="0.85"
      tone-mapping="neutral"
      environment-image="neutral"
      ar=""
      ar-modes="webxr scene-viewer quick-look"
      ar-scale="fixed"
    >
      <button slot="ar-button" className="ps-model-ar" type="button">
        View in your room
      </button>
      <div slot="progress-bar" className="ps-model-progress" />
    </model-viewer>
  );
}
