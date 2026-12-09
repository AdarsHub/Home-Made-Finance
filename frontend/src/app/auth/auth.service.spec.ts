import { HttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom, of } from 'rxjs';
import { AuthService } from './auth.service';

const testCredentials = { username: 'test-admin', password: 'unit-test-password' };

describe('AuthService', () => {
  let authService: AuthService;

  beforeEach(() => {
    sessionStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        AuthService,
        {
          provide: HttpClient,
          useValue: {
            get: () => of(testCredentials),
          },
        },
      ],
    });
    authService = TestBed.inject(AuthService);
  });

  it('authenticates the local demo credentials for the current browser session', async () => {
    const result = await firstValueFrom(
      authService.login(testCredentials.username, testCredentials.password),
    );

    expect(result).toEqual({
      authenticated: true,
      user: { username: testCredentials.username, role: 'admin' },
    });
    await expect(firstValueFrom(authService.checkSession())).resolves.toBe(true);

    await firstValueFrom(authService.logout());
    await expect(firstValueFrom(authService.checkSession())).resolves.toBe(false);
  });

  it('rejects credentials that do not match the local demo config', async () => {
    await expect(
      firstValueFrom(authService.login(testCredentials.username, 'wrong')),
    ).resolves.toEqual({ authenticated: false, reason: 'invalid-credentials' });
  });
});
