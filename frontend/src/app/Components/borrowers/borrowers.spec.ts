import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AuthService } from '../../auth/auth.service';
import { Borrowers } from './borrowers';

describe('Borrowers', () => {
  let component: Borrowers;
  let fixture: ComponentFixture<Borrowers>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Borrowers],
      providers: [
        provideRouter([]),
        {
          provide: AuthService,
          useValue: { adminUser: signal({ username: 'admin', role: 'admin' }) },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(Borrowers);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('uses the active loan data to show borrower accounts', () => {
    expect(component.borrowers.length).toBe(4);
    expect(component.totalPrincipal).toBe(190000);
    expect(fixture.nativeElement.textContent).toContain('Borrowers / Lenders');
  });

  it('filters borrowers by their loan purpose and status', () => {
    component.searchTerm = 'education';
    expect(component.filteredBorrowers.map((borrower) => borrower.borrower)).toEqual(['Aman Singh']);

    component.searchTerm = '';
    component.statusFilter = 'Due soon';
    expect(component.filteredBorrowers.map((borrower) => borrower.borrower)).toEqual(['Suresh Gupta']);
  });
});
