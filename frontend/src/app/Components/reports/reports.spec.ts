import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Reports } from './reports';

describe('Reports', () => {
  let component: Reports;
  let fixture: ComponentFixture<Reports>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Reports],
      providers: [provideRouter([])],
    }).compileComponents();

    fixture = TestBed.createComponent(Reports);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('summarizes the shared sample loan portfolio', () => {
    expect(component.totalPrincipal).toBe(190000);
    expect(component.onTrackCount).toBe(2);
    expect(component.dueSoonCount).toBe(1);
    expect(component.overdueCount).toBe(1);
    expect(component.averageProgress).toBe(54);
  });

  it('only renders loans that need follow-up', () => {
    const items = (fixture.nativeElement as HTMLElement).querySelectorAll('.follow-up-item');
    expect(items).toHaveLength(2);
  });
});
