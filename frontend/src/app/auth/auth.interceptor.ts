import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, throwError } from 'rxjs';
import { AuthService } from './auth.service';

const BACKEND_API_PREFIX = 'http://localhost:3000/api/';
const PUBLIC_AUTH_ENDPOINTS = ['/api/admin/login', '/api/admin/register', '/api/admin/me'];

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const authService = inject(AuthService);
  const router = inject(Router);

  const isBackendApiRequest =
    req.url.startsWith(BACKEND_API_PREFIX) || req.url.startsWith('/api/');
  const token = authService.getToken();

  const authReq =
    isBackendApiRequest && token && !req.headers.has('Authorization')
      ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } })
      : req;

  return next(authReq).pipe(
    catchError((err: unknown) => {
      if (
        err instanceof HttpErrorResponse &&
        err.status === 401 &&
        isBackendApiRequest &&
        !PUBLIC_AUTH_ENDPOINTS.some((endpoint) => req.url.includes(endpoint))
      ) {
        authService.logout().subscribe();
        if (router.config.length > 0 && !router.url.startsWith('/login')) {
          void router.navigate(['/login'], { queryParams: { returnUrl: router.url } });
        }
      }
      return throwError(() => err);
    }),
  );
};
