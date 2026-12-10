import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { NewLoan } from './new-loan';

describe('NewLoan', () => {
  let component: NewLoan;
  let fixture: ComponentFixture<NewLoan>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [NewLoan],
      providers: [provideRouter([])],
    }).compileComponents();

    fixture = TestBed.createComponent(NewLoan);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('calculates the simple-interest repayment estimate', () => {
    expect(component.estimatedInterest).toBe(6000);
    expect(component.totalRepayment).toBe(56000);
    expect(component.monthlyPayment).toBeCloseTo(9333.33, 2);
  });

  it('allows a valid loan preview without profile or identity documents', () => {
    const form = fixture.nativeElement.querySelector('form') as HTMLFormElement;
    const fill = (name: string, value: string) => {
      const field = form.querySelector<HTMLInputElement | HTMLTextAreaElement>(
        `[name="${name}"]`,
      )!;
      field.value = value;
      field.dispatchEvent(new Event('input'));
    };

    fill('borrowerName', 'Test Borrower');
    fill('borrowerPhone', '9876543210');
    fill('alternatePhone', '9876543211');
    fill('email', 'borrower@example.com');
    fill('address', '123 Test Street');
    const agreement = form.querySelector<HTMLInputElement>('[name="loanTermsAgreed"]')!;
    agreement.checked = true;
    agreement.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    form.dispatchEvent(new Event('submit'));
    fixture.detectChanges();

    expect(component.previewReady()).toBe(true);
    expect(fixture.nativeElement.textContent).toContain('This demo does not save loan records.');
  });

  it('keeps borrower details and terms agreement required while making document uploads optional', () => {
    const form = fixture.nativeElement.querySelector('form') as HTMLFormElement;
    const requiredFields = form.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(
      '[name="borrowerName"], [name="borrowerPhone"], [name="alternatePhone"], [name="email"], [name="address"]',
    );
    const requiredUploads = form.querySelectorAll<HTMLInputElement>('input[type="file"]');
    const agreement = form.querySelector<HTMLInputElement>('[name="loanTermsAgreed"]');

    expect(requiredFields.length).toBe(5);
    expect(Array.from(requiredFields).every((field) => field.required)).toBe(true);
    expect(requiredUploads.length).toBe(3);
    expect(Array.from(requiredUploads).every((field) => !field.required)).toBe(true);
    expect(agreement?.type).toBe('checkbox');
    expect(agreement?.required).toBe(true);
    expect(form.querySelector('[name="notes"]')).toBeNull();
  });

  it('does not allow a preview until the loan terms are agreed to', () => {
    const form = fixture.nativeElement.querySelector('form') as HTMLFormElement;
    const fill = (name: string, value: string) => {
      const field = form.querySelector<HTMLInputElement | HTMLTextAreaElement>(
        `[name="${name}"]`,
      )!;
      field.value = value;
      field.dispatchEvent(new Event('input'));
    };

    fill('borrowerName', 'Test Borrower');
    fill('borrowerPhone', '9876543210');
    fill('alternatePhone', '9876543211');
    fill('email', 'borrower@example.com');
    fill('address', '123 Test Street');
    form.dispatchEvent(new Event('submit'));
    fixture.detectChanges();

    expect(component.previewReady()).toBe(false);
    expect(fixture.nativeElement.textContent).toContain('Sample terms for this demo only');
  });

  it('calculates interest using the selected rate frequency', () => {
    component.startDate = '2026-01-01';
    component.rateFrequency = 'weekly';
    expect(component.termDays).toBe(181);
    expect(component.interestPeriods).toBeCloseTo(181 / 7);
    expect(component.estimatedInterest).toBeCloseTo((50000 * 0.02 * 181) / 7);

    component.rateFrequency = 'daily';
    expect(component.interestPeriods).toBe(181);
    expect(component.estimatedInterest).toBe(181000);

    component.rateFrequency = 'monthly';
    expect(component.interestPeriods).toBe(6);
    expect(component.estimatedInterest).toBe(6000);
  });

  it('clamps a month-end start date to the last day of the target month', () => {
    component.startDate = '2026-01-31';
    component.termMonths = 1;
    expect(component.termDays).toBe(28);
  });

  it('returns zero interest periods for an invalid start date', () => {
    component.startDate = 'invalid';
    component.rateFrequency = 'daily';
    expect(component.interestPeriods).toBe(0);
    expect(component.estimatedInterest).toBe(0);
  });

  it('accepts allowed PAN documents and rejects unsupported file types', () => {
    const panInput = fixture.nativeElement.querySelector(
      '[aria-label="Upload PAN card"]',
    ) as HTMLInputElement;
    const validFile = new File(['demo'], 'pan-card.pdf', { type: 'application/pdf' });
    Object.defineProperty(panInput, 'files', { configurable: true, value: [validFile] });
    panInput.dispatchEvent(new Event('change'));
    fixture.detectChanges();

    expect(component.panCardFile).toBe(validFile);
    expect(component.panCardFileName()).toBe('pan-card.pdf');

    const invalidFile = new File(['demo'], 'pan-card.txt', { type: 'text/plain' });
    Object.defineProperty(panInput, 'files', { configurable: true, value: [invalidFile] });
    panInput.dispatchEvent(new Event('change'));
    fixture.detectChanges();

    expect(component.panCardFile).toBe(validFile);
    expect(component.panCardFileError()).toContain('supported document file type');
  });

  it('shows inline validation messages when invalid loan fields are submitted', () => {
    const form = fixture.nativeElement.querySelector('form') as HTMLFormElement;
    const phone = form.querySelector<HTMLInputElement>('[name="borrowerPhone"]')!;
    phone.value = '123';
    phone.dispatchEvent(new Event('input'));
    phone.dispatchEvent(new Event('blur'));
    form.dispatchEvent(new Event('submit'));
    fixture.detectChanges();

    expect(component.previewReady()).toBe(false);
    expect(fixture.nativeElement.textContent).toContain('Borrower name is required.');
    expect(fixture.nativeElement.textContent).toContain('Enter a valid 10–15 digit phone number.');
  });
});
