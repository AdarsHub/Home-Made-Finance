import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ActiveLoans } from './active-loans';

describe('ActiveLoans', () => {
  let component: ActiveLoans;
  let fixture: ComponentFixture<ActiveLoans>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ActiveLoans],
      providers: [provideRouter([])],
    }).compileComponents();

    fixture = TestBed.createComponent(ActiveLoans);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('shows a portfolio summary and the demo loan list', () => {
    expect(component.activeLoans.length).toBe(4);
    expect(component.totalPrincipal).toBe(190000);
    expect(fixture.nativeElement.textContent).toContain('Loan portfolio');
    expect(fixture.nativeElement.textContent).toContain('Vijay Kumar');
  });

  it('filters loans by borrower, purpose, and status', () => {
    component.searchTerm = 'business';
    expect(component.filteredLoans.map((loan) => loan.borrower)).toEqual(['Suresh Gupta']);

    component.searchTerm = '';
    component.statusFilter = 'Overdue';
    expect(component.filteredLoans.map((loan) => loan.borrower)).toEqual(['Aman Singh']);
  });

  it('shows no results when no loans match the filters', () => {
    component.searchTerm = 'not a borrower';
    fixture.detectChanges();

    expect(component.filteredLoans).toEqual([]);
    expect(fixture.nativeElement.textContent).toContain('No matching loans');
  });
});
