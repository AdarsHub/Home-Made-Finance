import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { AuthService } from '../../../auth/auth.service';
import { Sidebar } from './sidebar';

describe('Sidebar', () => {
  let component: Sidebar;
  let fixture: ComponentFixture<Sidebar>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Sidebar],
      providers: [
        provideRouter([]),
        {
          provide: AuthService,
          useValue: { adminUser: signal({ username: 'admin', role: 'admin' }), logout: () => of(void 0) },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(Sidebar);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('should render all navigation links and toggle the mobile menu', () => {
    const links = fixture.nativeElement.querySelectorAll('nav a');

    expect(links.length).toBe(7);
    expect(fixture.nativeElement.textContent).toContain('InterestFlow');

    fixture.nativeElement.querySelector('.mobile-menu-toggle').click();
    fixture.detectChanges();

    expect(component.isMobileMenuOpen).toBe(true);
    expect(fixture.nativeElement.querySelector('.sidebar').className).toContain('is-open');
  });

  it('shows the sign-out action from the profile menu', () => {
    const menuToggle = fixture.nativeElement.querySelector(
      '.profile-menu-toggle',
    ) as HTMLButtonElement;
    const profileLink = fixture.nativeElement.querySelector('.profile-link') as HTMLAnchorElement;

    expect(profileLink.getAttribute('href')).toBe('/profile');
    expect(fixture.nativeElement.querySelector('.profile-actions')).toBeNull();
    menuToggle.click();
    fixture.detectChanges();

    expect(menuToggle.getAttribute('aria-expanded')).toBe('true');
    expect(fixture.nativeElement.querySelector('.profile-actions a')).toBeNull();
    expect(fixture.nativeElement.querySelector('.profile-actions button').textContent).toContain('Sign out');
  });

  it('toggles between light and dark theme for eye comfort', () => {
    const themeBtn = fixture.nativeElement.querySelector('.theme-toggle') as HTMLButtonElement;
    expect(themeBtn).toBeTruthy();
    expect(themeBtn.textContent).toContain('Dark');

    themeBtn.click();
    fixture.detectChanges();

    expect(component.themeService.isDark()).toBe(true);
    expect(themeBtn.textContent).toContain('Light');
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');

    component.themeService.setTheme('light');
  });
});
