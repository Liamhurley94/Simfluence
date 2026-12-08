import { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { environment } from '../../../environments/environment';
import { SupabaseService } from '../supabase/supabase.service';

/** API keys identify the app; only a signed-in user's JWT is a bearer token. */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  let origin: string;
  try {
    origin = new URL(req.url).origin;
  } catch {
    return next(req);
  }
  if (origin !== new URL(environment.supabaseUrl).origin) return next(req);

  const token = inject(SupabaseService).accessToken;
  let headers = req.headers.set('apikey', environment.supabaseAnonKey);
  headers = token
    ? headers.set('Authorization', `Bearer ${token}`)
    : headers.delete('Authorization');
  return next(req.clone({ headers }));
};
