import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { provideRouter } from '@angular/router';
import { AuthService } from '../../auth/auth.service';
import { Settings } from './settings';

describe('Settings', () => {
  let component: Settings;
  let fixture: ComponentFixture<Settings>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Settings],
      providers: [
        provideRouter([]),
        {
          provide: AuthService,
          useValue: { adminUser: signal({ username: 'test-admin', role: 'admin' }) },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(Settings);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('displays the signed-in user and demo preference defaults', () => {
    const page = fixture.nativeElement as HTMLElement;
    expect(page.querySelector('.account-details strong')?.textContent?.trim()).toBe('test-admin');
    expect(component.defaultFrequency).toBe('monthly');
    expect(component.defaultRate).toBe(2);
  });

  it('clearly reports that saved preferences only apply to the current session', () => {
    component.savePreferences();
    fixture.detectChanges();
    expect(component.saveMessage).toContain('not saved to a backend');
  });
});
