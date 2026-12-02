import { Component, Suspense, lazy, useEffect, useState } from 'react';
import { Sparkles } from 'lucide-react';
import CartFallback3D from './CartFallback3D';

const ShoppingCart3DScene = lazy(() => import('./ShoppingCart3DScene'));

class WebGLErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback;
    }
    return this.props.children;
  }
}

function detect3DCapability() {
  if (typeof window === 'undefined') return { useWebGL: false, reducedMotion: true };

  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || false;
  if (reducedMotion) return { useWebGL: false, reducedMotion: true };

  // Lightweight fallback on low-powered narrow mobile hardware
  const isSmallLowPower =
    window.innerWidth <= 480 && (navigator.hardwareConcurrency || 4) <= 2;
  if (isSmallLowPower) return { useWebGL: false, reducedMotion: false };

  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    return { useWebGL: Boolean(gl), reducedMotion: false };
  } catch {
    return { useWebGL: false, reducedMotion: false };
  }
}

export default function Auth3DStage({ mode = 'login', transitioning = false }) {
  const [capabilities, setCapabilities] = useState({ useWebGL: false, reducedMotion: false });

  useEffect(() => {
    setCapabilities(detect3DCapability());
    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    const onChange = () => setCapabilities(detect3DCapability());
    mq?.addEventListener?.('change', onChange);
    return () => mq?.removeEventListener?.('change', onChange);
  }, []);

  const fallbackNode = <CartFallback3D mode={mode} transitioning={transitioning} />;

  return (
    <div className={`auth-3d-panel ${transitioning ? 'is-transitioning' : ''}`}>
      {/* Depth-of-field studio glow layers */}
      <div className="auth-3d-orb orb-1" aria-hidden="true" />
      <div className="auth-3d-orb orb-2" aria-hidden="true" />
      <div className="auth-3d-vignette" aria-hidden="true" />

      {/* Cinematic light sweep / motion trail on authenticated success */}
      <div className={`auth-light-sweep ${transitioning ? 'active' : ''}`} aria-hidden="true" />

      <div className="auth-3d-badge">
        <Sparkles size={13} />
        <span>
          {mode === 'register'
            ? 'Curated 3D Cart Preview'
            : 'Interactive 3D Commerce'}
        </span>
      </div>

      <div className="auth-3d-canvas-wrap">
        {capabilities.useWebGL ? (
          <WebGLErrorBoundary fallback={fallbackNode}>
            <Suspense fallback={fallbackNode}>
              <ShoppingCart3DScene mode={mode} transitioning={transitioning} />
            </Suspense>
          </WebGLErrorBoundary>
        ) : (
          fallbackNode
        )}
      </div>

      <div className="auth-3d-caption">
        <h3>
          {transitioning
            ? 'Entering Veloce Storefront...'
            : mode === 'register'
              ? 'Your smart shopping journey starts here.'
              : 'Curated tech & lifestyle, tailored to you.'}
        </h3>
        <p>
          {transitioning
            ? 'Loading your personalized recommendations and live catalog.'
            : 'Hybrid TF-IDF + collaborative intelligence meets seamless checkout.'}
        </p>
      </div>
    </div>
  );
}
