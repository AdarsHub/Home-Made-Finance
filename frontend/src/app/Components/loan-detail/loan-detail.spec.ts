import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { LoanApiService } from '../../services/loan-api.service';
import { AttachmentUploadPairComponent } from '../shared/attachment-upload-pair';
import { LoanDetailComponent } from './loan-detail';

describe('LoanDetailComponent & Attachment Upload', () => {
  let fixture: ComponentFixture<LoanDetailComponent>;
  let component: LoanDetailComponent;
  let httpMock: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [LoanDetailComponent, AttachmentUploadPairComponent],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { paramMap: convertToParamMap({ id: 'l-ravi' }) } },
        },
      ],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(LoanDetailComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('loads loan details, renewal history, attachments, and records interest payment with photos', () => {
    const req = httpMock.expectOne('http://localhost:3000/api/loans/l-ravi');
    req.flush({
      loan: {
        id: 'l-ravi',
        loanCode: 'LN-1001',
        customerId: 'c1',
        purpose: 'Shop stock',
        principal: 10000,
        outstandingPrincipal: 10000,
        capitalizedInterest: 0,
        principalPaid: 0,
        interestPaid: 1000,
        outstandingInterest: 1000,
        totalPayable: 11000,
        totalOutstanding: 11000,
        dailyInterest: 100,
        monthlyInterest: 3000,
        periodInterest: 1000,
        chargeableDays: 10,
        startDate: '2026-12-10',
        expectedRecoveryDate: '2026-12-20',
        lastInterestCalcDate: '2026-12-10',
        lastPaymentDate: null,
        nextDueDate: '2026-12-20',
        expectedDueDate: '2026-12-20',
        daysRemaining: 10,
        dueAlertLevel: 'upcoming',
        dueStatusLabel: 'Upcoming',
        status: 'active',
        interestRuleLabel: '₹1,000 per 10 days',
        interestConfig: {
          method: 'daily_period',
          ratePercent: 0,
          periodDays: 10,
          periodAmount: 1000,
          customRule: null,
          customAmount: 0,
          principalBasis: 'original_principal',
          allowCapitalizationCompound: false,
        },
        repaymentConfig: {
          collectionMode: 'mandatory_periodic',
          interestMandatory: true,
          allowPrincipalInstallments: true,
          defaultAllocation: 'interest_first',
          renewalAllowed: true,
        },
        renewalAllowed: true,
        notes: '',
        createdAt: '',
      },
      customer: {
        id: 'c1',
        customerCode: 'CUST-1',
        name: 'Ravi',
        phone: '9876543210',
        address: 'Hyderabad',
      },
      risk: {
        riskLevel: 'normal',
        activeLoanCount: 1,
        totalActiveOutstandingPrincipal: 10000,
        totalActiveOutstandingPrincipalPaise: 1000000,
        threshold: 150000,
        excessAmount: 0,
        bannerMessage: null,
      },
      dueEntries: [],
      renewals: [
        {
          id: 'ren-1',
          loanId: 'l-ravi',
          loanCode: 'LN-1001',
          customerId: 'c1',
          transactionId: 'tx-2',
          originalLoanDate: '2026-12-10',
          previousDueDate: '2026-12-20',
          previousExpectedRecoveryDate: '2026-12-20',
          renewalDate: '2026-12-20',
          newExpectedRecoveryDate: '2026-12-30',
          newNextDueDate: '2026-12-30',
          previousInterestRuleLabel: '₹1,000 per 10 days',
          newInterestRuleLabel: '₹1,000 per 10 days',
          interestReceived: 1000,
          principalAdjustment: 0,
          notes: 'Extended 10 days',
          adminName: 'Test Admin',
          adminEmail: 'admin@test.com',
          createdAt: '2026-12-20T00:00:00Z',
        },
      ],
      transactions: [
        {
          id: 'tx-1',
          receiptNumber: 'RCPT-1001',
          loanId: 'l-ravi',
          loanCode: 'LN-1001',
          customerId: 'c1',
          type: 'repayment',
          paymentDate: '2026-12-20',
          paymentMethod: 'upi',
          calculatedInterest: 1000,
          adjustedInterest: 1000,
          discount: 0,
          additionalCharge: 0,
          roundingDelta: 0,
          finalInterestPayable: 1000,
          amountPaid: 1000,
          allocationMode: 'interest_first',
          interestAllocated: 1000,
          principalAllocated: 0,
          outstandingPrincipalAfter: 10000,
          outstandingInterestAfter: 0,
          adjustmentReason: '',
          paymentPhoto: {
            id: 'att-1',
            loanId: 'l-ravi',
            loanCode: 'LN-1001',
            transactionId: 'tx-1',
            customerId: 'c1',
            category: 'payment_photo',
            originalName: 'cash.jpg',
            mimeType: 'image/jpeg',
            sizeBytes: 2048,
            viewUrl: '/api/attachments/att-1',
            downloadUrl: '/api/attachments/att-1/download',
            uploadedByAdminName: 'Test Admin',
            uploadedByAdminEmail: 'admin@test.com',
            createdAt: '2026-12-20T00:00:00Z',
          },
          transactionProof: null,
          adminName: 'Test Admin',
          adminEmail: 'admin@test.com',
          notes: 'Interest collected',
          createdAt: '2026-12-20T00:00:00Z',
        },
      ],
      auditLogs: [],
    });

    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('LN-1001');
    expect(el.textContent).toContain('Renew Loan');
    expect(el.textContent).toContain('View Attachments');

    // Submit interest payment with multipart FormData photo
    const fakePhoto = new File([new Uint8Array([0xff, 0xd8, 0xff])], 'payment.jpg', {
      type: 'image/jpeg',
    });
    component.intAmountPaid.set(1000);
    component.intPaymentMethod.set('upi');
    component.intPaymentPhoto.set(fakePhoto);
    component.collectInterestPayment();

    const payReq = httpMock.expectOne('http://localhost:3000/api/loans/l-ravi/interest/mark-paid');
    expect(payReq.request.method).toBe('POST');
    expect(payReq.request.body instanceof FormData).toBe(true);
    payReq.flush({
      message: 'Interest marked as paid.',
      loan: {
        ...component.loan()!,
        outstandingInterest: 0,
      },
      transaction: component.transactions()[0],
    });

    // Reload loan after successful payment
    httpMock.expectOne('http://localhost:3000/api/loans/l-ravi').flush({
      loan: component.loan(),
      customer: component.customer(),
      risk: {
        riskLevel: 'normal',
        activeLoanCount: 1,
        totalActiveOutstandingPrincipal: 10000,
        totalActiveOutstandingPrincipalPaise: 1000000,
        threshold: 150000,
        excessAmount: 0,
        bannerMessage: null,
      },
      dueEntries: [],
      renewals: [],
      transactions: [],
      auditLogs: [],
    });
  });

  it('validates image file extension, MIME type, and 5MB size limit in AttachmentUploadPairComponent', () => {
    httpMock.expectOne('http://localhost:3000/api/loans/l-ravi').flush({
      loan: null,
      customer: null,
      risk: {
        riskLevel: 'normal',
        activeLoanCount: 0,
        totalActiveOutstandingPrincipal: 0,
        totalActiveOutstandingPrincipalPaise: 0,
        threshold: 150000,
        excessAmount: 0,
        bannerMessage: null,
      },
      dueEntries: [],
      renewals: [],
      transactions: [],
      auditLogs: [],
    });

    const uploaderFixture = TestBed.createComponent(AttachmentUploadPairComponent);
    const uploader = uploaderFixture.componentInstance;

    const badFile = new File([new Uint8Array([1, 2, 3])], 'doc.pdf', { type: 'application/pdf' });
    expect(uploader.validateFile(badFile)).toContain('JPG, JPEG, PNG, and WEBP');

    const tooLargeFile = new File([new Uint8Array(5 * 1024 * 1024 + 10)], 'huge.png', {
      type: 'image/png',
    });
    expect(uploader.validateFile(tooLargeFile)).toContain('5 MB');

    const goodWebp = new File([new Uint8Array([1, 2, 3, 4])], 'proof.webp', {
      type: 'image/webp',
    });
    expect(uploader.validateFile(goodWebp)).toBeNull();
  });

  it('sends FormData with optional attachments when renewing a loan via LoanApiService', () => {
    httpMock.expectOne('http://localhost:3000/api/loans/l-ravi').flush({
      loan: null,
      customer: null,
      risk: {
        riskLevel: 'normal',
        activeLoanCount: 0,
        totalActiveOutstandingPrincipal: 0,
        totalActiveOutstandingPrincipalPaise: 0,
        threshold: 150000,
        excessAmount: 0,
        bannerMessage: null,
      },
      dueEntries: [],
      renewals: [],
      transactions: [],
      auditLogs: [],
    });

    const api = TestBed.inject(LoanApiService);
    const proof = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], 'upi.png', {
      type: 'image/png',
    });

    api
      .renewLoan(
        'l-ravi',
        {
          renewalDate: '2026-12-20',
          newExpectedRecoveryDate: '2026-12-30',
          interestPaid: 1000,
          paymentMethod: 'upi',
          newInterestConfig: {
            method: 'daily_period',
            periodDays: 10,
            periodAmount: 1000,
            principalBasis: 'original_principal',
          },
        },
        { transactionProof: proof }
      )
      .subscribe();

    const renewReq = httpMock.expectOne('http://localhost:3000/api/loans/l-ravi/renew');
    expect(renewReq.request.method).toBe('POST');
    expect(renewReq.request.body instanceof FormData).toBe(true);
    renewReq.flush({ message: 'ok', loan: {}, transaction: {}, renewal: {} });
  });

  it('recalculates accrued interest when payment date changes and resets partial mode + keeps sections visible after submit', () => {
    const initialLoan = {
      id: 'l-ravi',
      loanCode: 'LN-2026-20K',
      customerId: 'c1',
      purpose: 'Working capital',
      principal: 20000,
      outstandingPrincipal: 20000,
      capitalizedInterest: 0,
      principalPaid: 0,
      interestPaid: 0,
      outstandingInterest: 800,
      totalPayable: 20800,
      totalOutstanding: 20800,
      dailyInterest: 12.9,
      monthlyInterest: 400,
      chargeableDays: 61,
      startDate: '2026-10-11',
      expectedRecoveryDate: null,
      lastInterestCalcDate: '2026-10-11',
      interestPaidThroughDate: '2026-10-11',
      lastPaymentDate: null,
      nextDueDate: '2026-11-11',
      expectedDueDate: '2026-11-11',
      daysRemaining: -30,
      dueAlertLevel: 'overdue',
      dueStatusLabel: 'Overdue',
      status: 'overdue',
      interestRuleLabel: '2% / month (Original principal)',
      interestConfig: {
        method: 'monthly',
        ratePercent: 2,
        periodDays: 1,
        periodAmount: 0,
        customRule: null,
        customAmount: 0,
        principalBasis: 'original_principal',
        allowCapitalizationCompound: false,
      },
      repaymentConfig: {
        collectionMode: 'mandatory_monthly',
        interestMandatory: true,
        allowPrincipalInstallments: true,
        defaultAllocation: 'interest_first',
        renewalAllowed: true,
      },
      renewalAllowed: true,
      notes: '',
      createdAt: '',
    };

    httpMock.expectOne('http://localhost:3000/api/loans/l-ravi').flush({
      loan: initialLoan,
      customer: { id: 'c1', customerCode: 'CUST-1', name: 'Ravi', phone: '9876543210', address: 'Hyd' },
      risk: {
        riskLevel: 'normal',
        activeLoanCount: 1,
        totalActiveOutstandingPrincipal: 20000,
        totalActiveOutstandingPrincipalPaise: 2000000,
        threshold: 150000,
        excessAmount: 0,
        bannerMessage: null,
      },
      dueEntries: [],
      renewals: [],
      transactions: [],
      auditLogs: [],
    });
    fixture.detectChanges();

    // Changing payment date triggers live recalculation via preview endpoint
    component.onPaymentDateChange('2026-12-15');
    const prevReq = httpMock.expectOne('http://localhost:3000/api/loans/l-ravi/payments/preview');
    expect(prevReq.request.body).toEqual({ paymentDate: '2026-12-15', amountPaid: 0 });
    prevReq.flush({ preview: { calculatedTotalInterestDue: 851.61, chargeableDays: 65 } });
    fixture.detectChanges();
    expect(component.effectiveInterestDue()).toBe(851.61);
    expect(component.intAmountPaid()).toBe(851.61);

    // Submit partial payment of 400 -> mode must reset immediately to 'full' with remaining balance 400, and cards stay visible
    component.onInterestModeChange('partial');
    component.intAmountPaid.set(400);
    component.collectInterestPayment();

    const markReq = httpMock.expectOne('http://localhost:3000/api/loans/l-ravi/interest/mark-paid');
    const afterPartialLoan = {
      ...initialLoan,
      interestPaid: 400,
      outstandingInterest: 400,
      totalPayable: 20400,
      totalOutstanding: 20400,
      lastInterestCalcDate: '2026-12-11',
      interestPaidThroughDate: '2026-11-11',
      nextDueDate: '2026-12-11',
      expectedDueDate: '2026-12-11',
    };
    markReq.flush({
      message: 'Partial interest payment recorded.',
      loan: afterPartialLoan,
      transaction: {
        id: 'tx-p1',
        receiptNumber: 'RCPT-1',
        loanId: 'l-ravi',
        loanCode: 'LN-2026-20K',
        customerId: 'c1',
        type: 'repayment',
        paymentDate: '2026-12-15',
        calculatedInterest: 851.61,
        adjustedInterest: 851.61,
        discount: 0,
        additionalCharge: 0,
        roundingDelta: 0,
        finalInterestPayable: 851.61,
        amountPaid: 400,
        allocationMode: 'interest_first',
        interestAllocated: 400,
        principalAllocated: 0,
        outstandingPrincipalAfter: 20000,
        outstandingInterestAfter: 400,
        adjustmentReason: '',
        adminName: 'Admin',
        adminEmail: '',
        notes: '',
        createdAt: '',
      },
    });
    fixture.detectChanges();

    expect(component.interestMode()).toBe('full');
    expect(component.intAmountPaid()).toBe(400);
    const html = (fixture.nativeElement as HTMLElement).textContent || '';
    expect(html).toContain('Principal Repayment & Settlement');
    expect(html).toContain('Loan Lifecycle & Terms');
    expect(html).toContain('Paid through: 2026-11-11');

    // Silent background reload completes cleanly
    httpMock.expectOne('http://localhost:3000/api/loans/l-ravi').flush({
      loan: afterPartialLoan,
      customer: component.customer(),
      risk: {
        riskLevel: 'normal',
        activeLoanCount: 1,
        totalActiveOutstandingPrincipal: 20000,
        totalActiveOutstandingPrincipalPaise: 2000000,
        threshold: 150000,
        excessAmount: 0,
        bannerMessage: null,
      },
      dueEntries: [],
      renewals: [],
      transactions: [],
      auditLogs: [],
    });
  });
});
