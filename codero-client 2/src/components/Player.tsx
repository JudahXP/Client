import { useEffect, useRef, useState } from 'react';
import { IdleAnimation, SkinViewer } from 'skinview3d';
import { safeSkinName } from '../lib/format';

export type ViewerSize = 'large' | 'card' | 'tiny';

const DIMENSIONS: Record<ViewerSize, { w: number; h: number; zoom: number }> = {
  large: { w: 320, h: 520, zoom: 0.34 },
  card: { w: 180, h: 240, zoom: 0.3 },
  tiny: { w: 64, h: 64, zoom: 0.24 },
};

/** A player head avatar sourced from mc-heads.net with a local fallback. */
export function PlayerHead({ username, className = '' }: { username: string; className?: string }) {
  return (
    <img
      className={className}
      src={`https://mc-heads.net/avatar/${safeSkinName(username || 'Player')}/64`}
      alt=""
      loading="lazy"
      onError={(e) => {
        e.currentTarget.onerror = null;
        e.currentTarget.src = '/default-steve-full.png';
      }}
    />
  );
}

/** Flat Steve render used as a fallback when there is no signed-in skin. */
export function FlatPlayer({ className = '' }: { className?: string }) {
  return <img className={className} src="/default-steve-full.png" alt="" />;
}

/** Artwork shown for empty skin pickers. */
export function AddSkinArt() {
  return <img src="/default-skin-add.png" alt="Add skin" style={{ width: 96, height: 140, objectFit: 'contain' }} />;
}

/**
 * A 3D skin viewer. The WebGL context is built lazily once the element is
 * near the viewport so large skin grids never spin up dozens of contexts at
 * the same time.
 */
export function SkinViewer3D({
  skinUrl,
  capeUrl,
  model = 'classic',
  size = 'card',
  className = '',
}: {
  skinUrl: string;
  capeUrl?: string;
  model?: 'classic' | 'slim';
  size?: ViewerSize;
  className?: string;
}) {
  const holderRef = useRef<HTMLDivElement | null>(null);
  const viewerRef = useRef<SkinViewer | null>(null);
  const [mounted, setMounted] = useState(false);
  const resolvedModel = model === 'slim' ? 'slim' : 'default';
  const dims = DIMENSIONS[size];

  useEffect(() => {
    const holder = holderRef.current;
    if (!holder) return;
    if (typeof IntersectionObserver === 'undefined') {
      setMounted(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setMounted(true);
          observer.disconnect();
        }
      },
      { rootMargin: '280px' }
    );
    observer.observe(holder);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!mounted) return;
    const holder = holderRef.current;
    if (!holder) return;
    holder.replaceChildren();
    const canvas = document.createElement('canvas');
    canvas.className = 'skinview-canvas';
    holder.appendChild(canvas);

    let viewer: SkinViewer | null = null;
    try {
      viewer = new SkinViewer({
        canvas,
        width: dims.w,
        height: dims.h,
        skin: skinUrl,
        model: resolvedModel,
        cape: capeUrl || undefined,
        enableControls: false,
        zoom: dims.zoom,
        fov: 40,
        background: undefined,
        animation: new IdleAnimation(),
      });
      viewerRef.current = viewer;
      viewer.autoRotate = false;
      viewer.playerWrapper.rotation.y = -0.12;
      viewer.playerObject.skin.head.rotation.y = 0.1;
      viewer.playerObject.skin.head.rotation.x = -0.04;
      viewer.playerObject.skin.leftArm.rotation.z = 0.06;
      viewer.playerObject.skin.rightArm.rotation.z = -0.06;
      viewer.playerObject.skin.leftLeg.rotation.x = -0.05;
      viewer.playerObject.skin.rightLeg.rotation.x = 0.05;
      viewer.playerObject.backEquipment = capeUrl ? 'cape' : null;
    } catch (err) {
      console.warn('Skin viewer failed', err);
      const img = document.createElement('img');
      img.className = 'skin-fallback-render';
      img.src = '/default-steve-full.png';
      img.style.width = '100%';
      img.style.height = '100%';
      img.style.objectFit = 'contain';
      holder.replaceChildren(img);
    }

    return () => {
      try {
        viewer?.dispose();
      } catch {
        /* ignore */
      }
      if (viewerRef.current === viewer) viewerRef.current = null;
      holder.replaceChildren();
    };
  }, [mounted, skinUrl, capeUrl, resolvedModel, dims.w, dims.h, dims.zoom]);

  return <div className={`skinview-holder ${size} ${className}`} ref={holderRef} />;
}

/** A 3D preview for a Minecraft username. */
export function PlayerRender({ username }: { username: string }) {
  const clean = safeSkinName(username || 'Player');
  return <SkinViewer3D skinUrl={`https://mc-heads.net/skin/${clean}`} model="classic" size="card" />;
}

/** A saved-skin card preview with a flat texture fallback behind the 3D view. */
export function SkinCanvas({
  src,
  model = 'classic',
}: {
  src: string;
  model?: 'classic' | 'slim';
}) {
  return (
    <div className="skin-card__preview">
      <SkinViewer3D skinUrl={src} model={model} size="card" />
    </div>
  );
}
