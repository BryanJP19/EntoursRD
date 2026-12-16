import { useState } from 'react';
import { useNavigate } from 'react-router';
import { Heart } from 'lucide-react';
import { ApiError } from '../../lib/api';
import { authApi } from '../../lib/auth';

/**
 * Guarda un tour en "Mi cuenta → Favoritos". No consulta la sesión al cargar la página:
 * solo al hacer clic. Sin sesión, lleva a "Entrar" y vuelve al tour.
 */
export function FavoriteButton({ tourId, slug }: { tourId: string; slug: string }) {
  const nav = useNavigate();
  const [state, setState] = useState<'idle' | 'busy' | 'saved'>('idle');
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    setState('busy');
    setError(null);
    try {
      await authApi(`/account/favorites/${tourId}`, { method: 'PUT' });
      setState('saved');
    } catch (e) {
      setState('idle');
      if (e instanceof ApiError && e.status === 401) nav(`/entrar?next=${encodeURIComponent(`/tours/${slug}`)}`);
      else setError(e instanceof Error ? e.message : 'No se pudo guardar.');
    }
  };
  return (
    <div className="mt-2 text-center">
      <button
        type="button"
        onClick={save}
        disabled={state !== 'idle'}
        className="inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold text-ink/70 transition hover:bg-ink/5 disabled:cursor-default"
      >
        <Heart className={`size-4 ${state === 'saved' ? 'fill-brand-500 text-brand-500' : ''}`} />
        {state === 'saved' ? 'Guardado en tus favoritos' : 'Guardar en favoritos'}
      </button>
      {error && <p className="text-sm text-red-600" role="alert">{error}</p>}
    </div>
  );
}
