import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, throwError } from 'rxjs';
import { AuthService } from './auth.service';

const PUBLIC_AUTH_ENDPOINTS = ['/api/admin/login', '/api/admin/register'];

function isApiRequestUrl(url: string): boolean {
  return url.startsWith('/api/') || /^https?:\/\/[^/]+\/api(\/|$)/i.test(url);
}

function isPublicAuthEndpoint(url: string): boolean {
  return PUBLIC_AUTH_ENDPOINTS.some((endpoint) => url.includes(endpoint));
}

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const authService = inject(AuthService);
  const router = inject(Router);

  const isBackendApiRequest = isApiRequestUrl(req.url);
  const isPublicEndpoint = isPublicAuthEndpoint(req.url);
  const token = authService.getToken();

  const authReq =
    isBackendApiRequest && !isPublicEndpoint && token && !req.headers.has('Authorization')
      ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } })
      : req;

  return next(authReq).pipe(
    catchError((err: unknown) => {
      if (
        err instanceof HttpErrorResponse &&
        err.status === 401 &&
        isBackendApiRequest &&
        !isPublicEndpoint
      ) {
        authService.logout().subscribe();
        if (router.config.length > 0 && !router.url.startsWith('/login')) {
          void router.navigate(['/login'], {
            queryParams: {
              sessionExpired: '1',
              returnUrl: router.url,
            },
          });
        }
      }
      return throwError(() => err);
    })
  );
};
