import { CommonModule, isPlatformBrowser } from '@angular/common';
import { Component, OnInit, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LoanApiService, LoanRecord } from '../../services/loan-api.service';
import { computeDynamicDueStatus } from '../../utils/loan-calculator.util';

@Component({
  imports: [CommonModule, RouterLink],
  selector: 'app-reports',
  styleUrl: './reports.scss',
  templateUrl: './reports.html',
})
export class Reports implements OnInit {
  private readonly loanApi = inject(LoanApiService, { optional: true });
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  readonly loans = signal<LoanRecord[]>([]);
  readonly loading = signal(false);
  readonly errorMessage = signal('');

  ngOnInit(): void {
    if (this.isBrowser && this.loanApi) {
      this.loadLoans();
    }
  }

  loadLoans(): void {
    if (!this.loanApi) return;
    this.loading.set(true);
    this.errorMessage.set('');
    this.loanApi.getLoans().subscribe({
      next: (res) => {
        this.loading.set(false);
        this.loans.set(res.loans);
      },
      error: (err) => {
        this.loading.set(false);
        this.errorMessage.set(err?.error?.message || 'Failed to load portfolio report.');
      },
    });
  }

  readonly classifiedLoans = computed(() =>
    this.loans().map((loan) => {
      const due = computeDynamicDueStatus({
        status: loan.status,
        expectedDueDate: loan.expectedDueDate ?? loan.nextDueDate,
        outstandingInterest: loan.outstandingInterest,
        totalOutstanding: loan.totalOutstanding ?? loan.totalPayable,
      });
      const label = loan.dueStatusLabel ?? due.dueStatusLabel;
      const bucket: 'on_track' | 'due_soon' | 'overdue' =
        label === 'Overdue' || loan.status === 'overdue'
          ? 'overdue'
          : label === 'Due Soon' || label === 'Due Today'
            ? 'due_soon'
            : 'on_track';
      return {
        loan,
        due,
        label,
        bucket,
        initials: this.initialsFor(loan.customerName),
      };
    })
  );

  readonly totalPrincipal = computed(() =>
    this.loans()
      .filter((loan) => loan.status !== 'closed')
      .reduce((total, loan) => total + loan.outstandingPrincipal, 0)
  );

  readonly onTrackCount = computed(
    () => this.classifiedLoans().filter((item) => item.bucket === 'on_track').length
  );

  readonly dueSoonCount = computed(
    () => this.classifiedLoans().filter((item) => item.bucket === 'due_soon').length
  );

  readonly overdueCount = computed(
    () => this.classifiedLoans().filter((item) => item.bucket === 'overdue').length
  );

  readonly attentionLoans = computed(() =>
    this.classifiedLoans().filter((item) => item.bucket !== 'on_track')
  );

  readonly averageProgress = computed(() => {
    const all = this.loans();
    if (!all.length) return 0;
    const sum = all.reduce((total, loan) => {
      if (loan.status === 'closed' || loan.principal <= 0) return total + 100;
      const pct = Math.round((loan.principalPaid / loan.principal) * 100);
      return total + Math.min(100, Math.max(0, pct));
    }, 0);
    return Math.round(sum / all.length);
  });

  readonly statusBreakdown = computed(() => [
    { label: 'On track', count: this.onTrackCount(), className: 'on-track' },
    { label: 'Due soon', count: this.dueSoonCount(), className: 'due-soon' },
    { label: 'Overdue', count: this.overdueCount(), className: 'overdue' },
  ]);

  readonly donutSegments = computed(() => {
    const total = this.loans().length;
    if (!total) return [];

    let cumulative = 0;
    return this.statusBreakdown()
      .filter((item) => item.count > 0)
      .map((item) => {
        const percent = (item.count / total) * 100;
        const segment = {
          className: item.className,
          dashArray: `${percent} ${100 - percent}`,
          dashOffset: -cumulative,
        };
        cumulative += percent;
        return segment;
      });
  });

  private initialsFor(name?: string): string {
    const parts = (name ?? 'CU').trim().split(/\s+/).filter(Boolean);
    return parts.slice(0, 2).map((p) => p[0].toUpperCase()).join('') || 'CU';
  }
}
