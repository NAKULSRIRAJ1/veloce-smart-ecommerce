import { Suspense, lazy } from 'react';
import { Outlet } from 'react-router-dom';
import Navbar from '../components/Navbar';
import Footer from '../components/Footer';
import { VoiceProvider } from '../context/VoiceContext';

const FloatingVoiceAssistant = lazy(() => import('../components/voice/VoiceAssistant'));

export default function CustomerLayout() {
  return (
    <VoiceProvider>
      <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
        <Navbar />
        <main style={{ flex: 1 }}>
          <Outlet />
        </main>
        <Footer />
        <Suspense fallback={null}>
          <FloatingVoiceAssistant />
        </Suspense>
      </div>
    </VoiceProvider>
  );
}
