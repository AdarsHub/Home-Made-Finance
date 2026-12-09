import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { provideRouter, Router } from '@angular/router';
import { of } from 'rxjs';
import { App } from './app';
import { routes } from './app.routes';
import { AuthService } from './auth/auth.service';
import { provideRouter } from '@angular/router';
import { App } from './app';
import { routes } from './app.routes';

describe('App', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideRouter(routes),
        {
          provide: AuthService,
          useValue: {
            adminUser: signal({ username: 'test-admin', role: 'admin' }),
            checkSession: () => of(true),
            logout: () => of(void 0),
          },
        },
      ],
    })
      .compileComponents();
      providers: [provideRouter(routes), provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();
  });

  it('should create the app', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    expect(app).toBeTruthy();
  });

  it('should render the application sidebar', async () => {
  it('should render router outlet', async () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    await TestBed.inject(Router).navigateByUrl('/dashboard');
    await fixture.whenStable();
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('.brand-name')?.textContent).toContain('InterestFlow');
  });

  it('should navigate each menu link while rendering the sidebar only once', async () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/dashboard');
    await fixture.whenStable();

    const compiled = fixture.nativeElement as HTMLElement;
    const links = Array.from(compiled.querySelectorAll<HTMLAnchorElement>('.navigation a'));

    expect(links).toHaveLength(7);
    expect(compiled.querySelectorAll('app-sidebar')).toHaveLength(1);

    for (const link of links) {
      link.click();
      await fixture.whenStable();

      expect(router.url).toBe(link.getAttribute('href'));
      expect(compiled.querySelectorAll('app-sidebar')).toHaveLength(1);
      const expectedTitle = link.textContent?.trim() === 'Dashboard'
        ? 'Dashboard overview'
        : link.textContent?.trim();
      expect(compiled.querySelector('main h1')?.textContent?.trim()).toBe(expectedTitle);
    }
    expect(compiled.querySelector('router-outlet')).toBeTruthy();
  });
});
